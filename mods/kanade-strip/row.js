// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The one row of every zone. From the ground up: tint, target, what it says at rest (A), what it offers under the
// pointer (B), its name, its mark, its gauge, the ring of the keyboard. A and B are as large as the row and neither
// stops the pointer. List gives both explicit opacity targets on entry and exit, with no script per frame.
// List draws it. Alone, it has no second press, no editing and no dragging: use a List of one row for those.
import { div } from "gpui-kit";
import { bar, hadState, SAY } from "./bar.js";
import { contrast, mix, veil } from "./color.js";
import { gauge, gauges } from "./gauge.js";
import { icon } from "./icon.js";
import { MS, moving, reveal, shift, slideBadge } from "./motion.js";
import { segment } from "./segment.js";
import { sizes, zoom } from "./sizes.js";
import { textWidth } from "./text.js";
import { palette, skin } from "./theme.js";

/** @typedef {import("gpui-kit").NativeElement} El @typedef {import("gpui-kit").Context} Context */
/** @typedef {import("./theme.js").Zone} Zone @typedef {import("./theme.js").Palette} Palette @typedef {import("./sizes.js").Sizes} Sizes */
/** `sure`: asks for a second press, in these words. `on`: a toggle and its state. @typedef {{ id: string, icon: string, name: string, sure?: string, on?: boolean, act(cx: Context): void }} Act */
/** What a row is being renamed to. `value` is read when the field opens, and again after Enter. @typedef {{ value: string, hint?: string, label: string } & import("./fields.js").Writing} Edit */
/** `over`: the row in hand is above (or below) the middle of `key`: reorder the items at once. `end(false)`: put them back. @typedef {{ start(cx: Context): void, over(key: string, below: boolean, cx: Context): void, end(ok: boolean, cx: Context): void }} Drag */
/** One run of a detail. `tone` "added" is drawn in `done`, "removed" in `blocked`; a run without one keeps the detail's ink. `w` (px) is the run's column: it is drawn right-aligned in at least that width, so numbers line up in a column across rows; an empty run with a `w` reserves its column and says nothing. The widths count only when they fit the room kept for the detail: a narrow panel wastes nothing on them. @typedef {{ text: string, tone?: "added" | "removed", w?: number }} DetailPart */
/** A detail: plain, or runs whose joined text is the detail. @typedef {string | DetailPart[]} Detail */
/**
 * @typedef {object} RowSpec
 * @property {string} key stable: motion, focus and editing follow it
 * @property {0 | 1 | 2 | 3} [lv] steps in
 * @property {number} [h] its height, when it isn't the usual one @property {number} [gap] room above it
 * @property {import("./icon.js").Glyph} [icon] @property {string} name @property {Detail} [detail] @property {boolean} [quietDetail] on a front row, the detail keeps its ordinary ink @property {boolean} [dimDetail] the detail (and `desc`) darker than `dim` at rest, in the nav only — by the darkest share of `dim` toward chrome still at 4.5:1 on chrome, or on a `softFront` ground; the detail is drawn 1px smaller, measured at that size, and restored to `dim` under the pointer and on the ring, standing before hover actions on the offer layer when the actual name leaves room for it; on the plate, a blocked tint or raised ground it falls back to that ground's ordinary ink, so it stays readable there @property {boolean} [softFront] a faint front ground behind a row that is not front itself — the parent of the current row: weaker than the plate, and the blocked tint, the plate, hover and the ring all still win over it @property {Detail} [hoverDetail] detail under the pointer, in place of `detail`; the wider of the two is kept, so nothing moves, and List crossfades them. The actions still win. @property {boolean} [hoverDetailOn] standalone row: explicit hover target instead of native hover @property {import("./icon.js").Glyph} [trail] a muted drawing at the right at rest, in place of a detail; the actions take its place under the pointer or on the ring, and its room is kept. Not drawn with a detail or a hover detail. @property {string} [desc] a second line, quieter
 * @property {boolean} [head] heavier: a title @property {number} [weight] a name weight short of `head` (550), measured as heavy above the regular weight @property {boolean} [keepExt] a long name is cut in the middle, its extension kept visible; the whole name stays in the tooltip. Files only, for now. @property {"front" | "rest" | "low"} [ink] @property {boolean} [gone] struck through @property {boolean} [dim] dim and italic at rest — in the nav, name and left icon a step darker on chrome; hovered, focused or current, ordinary ink again
 * @property {import("./bar.js").State | null} [state] null: none now, but it can come; undefined: this row never has one
 * @property {import("./gauge.js").Gauge | null} [gauge] @property {import("./gauge.js").Gauge[] | null} [gauges]
 * @property {boolean} [front] the current row, on the plate
 * @property {boolean} [check] a box to tick, and whether it is @property {boolean} [open]
 * @property {(cx: Context) => void} [act] @property {(cx: Context) => void} [unfold] @property {(cx: Context) => void} [middle] the middle press on the row: stopped there, with no selection or drag behind it; nothing while the row is being written, dead or far
 * @property {import("./float.js").MenuSpec | (() => import("./float.js").MenuSpec)} [menu] right click, Menu key, Shift F10
 * @property {Act[]} [acts] three at most, in place of the detail
 * @property {{ icon: string, count: number, name: string, hovered?: boolean, act(cx: Context): void }} [badge] a persistent button between the name and the detail: with a detail it precedes the wider of the branch and the actions and stays put on the offer; with none it stands at the detail's right margin at rest and shifts left with its count, ahead of the actions at their ordinary inset, under the pointer (List tracks it; standalone rows supply `hovered`) and on the ring
 * @property {boolean} [aside] actions beside the detail, which stays (settings) @property {boolean} [pin] actions always seen (heads)
 * @property {Record<string, (cx: Context) => void>} [keys] by keystroke: "space", "delete", "f2", "n"
 * @property {(by: -1 | 1, cx: Context) => void} [move] Alt and an arrow
 * @property {Drag} [drag] @property {boolean} [drop] makes room for a row being dragged
 * @property {boolean} [cancelOnMove] ignore a click past the drag threshold even without reordering
 * @property {boolean} [grip] the drag grip (six dots) before the name, always seen; the name starts after it, so only its room shrinks
 * @property {{ elbow?: { at: number, last?: boolean }, through?: number[] }} [guides] tree-guide lines in the indent, by level: a level's line stands on its bar gutter (`x.bar + lv·x.level`). `through` levels pass straight down the row; `elbow` is this row's own corner at level `at` — the line runs through the row (├) or stops at its arm (└, `last`) — and its arm runs from the corner to 2 px before this row's bar. 1 px in the `border` role, saying and taking nothing; not drawn in a rail
 * @property {Edit | null} [edit] @property {import("./segment.js").Seg | null} [seg]
 * @property {number[]} [marks] which letters of the name were found, in order
 * @property {string} [say] read aloud in place of the name @property {string} [title] tooltip; without it, a text cut short is given whole
 * @property {(inside: boolean, cx: Context) => void} [onHover] watch the whole row, including its actions and current plate
 * @property {{ icon: import("./icon.js").Glyph, text: string, extra?: string }} [peek] an unfolded line; its optional suffix only when it fits. The tooltip moves here.
 * @property {RowSpec["peek"] | null} [closedPeek] the same drawing, clipped as its slot closes; null primes an empty layer. Neither takes room or a tooltip.
 * @property {number} [end] more room at the right
 */
/** @typedef {{ visibleAt: number | null, blocked: string | null }} ActionPress */
/**
 * What List adds. Alone, `id` and `width` are enough.
 * @typedef {object} RowOptions
 * @property {string} id @property {number} width @property {Zone} [zone] @property {import("./float.js").Floats | null} [floats] @property {import("./fields.js").Fields | null} [fields]
 * @property {boolean} [ring] the keyboard is on it @property {string | null} [armed] the action waiting for its second press @property {boolean} [lifted] in the hand
 * @property {ActionPress} [actionPress] the list's pointer state, kept across redraws between press and click
 * @property {boolean} [hovered] the pointer is over this offer @property {RowSpec["onHover"]} [onHover] reports entry and exit to List
 * @property {boolean} [here] this list shows where the person is: the icon of its current row is in accent @property {boolean} [rail] icon and mark only
 * @property {boolean} [quiet] no hover: something is being dragged @property {boolean} [still] its mark doesn't breathe @property {boolean} [far] out of sight: it looks the same, with nothing for the pointer @property {boolean} [dead] on its way out
 * @property {(f: (cx: Context) => void, cx: Context) => void} [run] calls what the row was given
 * @property {(e: import("gpui-kit").MouseButtonEvent, cx: Context) => void} [press] @property {(act: Act, cx: Context) => void} [arm]
 * @property {(e: import("gpui-kit").MouseMoveEvent, cx: Context) => void} [aim] @property {() => boolean} [dropped] this click is only the end of a drag
 * @property {Palette} [paint] @property {Sizes} [s] @property {ReturnType<typeof skin>} [look]
 */

const LINE = 20, GAP = 12, MOST = 0.62;
/** A grip's 16 px box starts 22 px past the icon's place; the name starts 6 px after the box (18 px past its usual place). */
const GRIP_AT = 22, GRIP_SHIFT = 18;
/** A trail drawing's box, at the right: the room it keeps, inside the actions' room when those replace it. */
const TRAIL = 16;
/** The most `dimDetail` may darken `dim` toward chrome, and where a `softFront` ground stands from chrome toward the plate. The darkening share itself is picked from the palette (see `dimmedDetail`). */
const DIM_DETAIL_MAX = 22, SOFT_FRONT = 0.4;
/** Before hover actions on the offer layer: the room a restored detail keeps from the first action. */
const OFFER_GAP = 8;

/**
 * The darkest ink a `dimDetail` detail may take on `ground`: `dim` toward chrome in 1% steps, at most `DIM_DETAIL_MAX` percent, stopping at the last step still at 4.5:1 on that ground. Picked by contrast from the palette alone, so it needs no theme name and no colour of its own: on chrome it is 19% in Mocha and 22% in Dark, on a `softFront` ground 14% and 17% — the lighter ground asks for a lighter step back. A ground where even `dim` fails keeps `dim`: the ordinary ink, as on the plate and a tint.
 * @param {Palette} p @param {import("./color.js").Color} ground @returns {import("./color.js").Color}
 */
function dimmedDetail(p, ground) {
  for (let percent = DIM_DETAIL_MAX; percent >= 0; percent--) {
    const ink = mix(p.dim, p.chrome, percent / 100);
    if (contrast(ink, ground) >= 4.5) return ink;
  }
  return p.dim;
}

/** The alpha of a colour, opaque when it carries none. @param {string} c @returns {number} */
const alphaOf = c => c.length > 7 ? Number.parseInt(c.slice(7, 9), 16) || 0 : 255;

/**
 * The `softFront` ground, drawn over chrome. A translucent plate keeps its own RGB with its alpha scaled by `SOFT_FRONT`: mixing chrome into the colour or its alpha would count chrome twice, once in this ground and once beneath it. An opaque plate keeps the old mix from chrome, exactly.
 * @param {Palette} p @returns {import("./color.js").Color}
 */
function softGroundOf(p) {
  const alpha = alphaOf(p.selected);
  return alpha >= 255 ? mix(p.chrome, p.selected, SOFT_FRONT) : veil(p.selected, Math.round(alpha * SOFT_FRONT).toString(16).padStart(2, "0"));
}

/** How high a row is. @param {Pick<RowSpec, "h" | "desc" | "peek">} spec @param {Sizes} s */
export const rowHeight = (spec, s) => spec.h ?? s.row + (spec.peek ? s.line : spec.desc ? s.desc : 0);

/** A name cut around the letters found. @param {string} name @param {number[]} marks @returns {{ text: string, hit: boolean }[]} */
export function pieces(name, marks) {
  const out = [], at = new Set(marks);
  let from = 0;
  for (let i = 1; i <= name.length; i++) if (i === name.length || at.has(i) !== at.has(from)) { out.push({ text: name.slice(from, i), hit: at.has(from) }); from = i; }
  return out;
}

/** The id a row's menu is opened under. @param {string} id @returns {string} */
export const menuSlot = id => `${id}/menu`;

/** The plain text of a detail: its runs joined, signs included. @param {Detail | undefined} detail @returns {string} */
export const detailWords = detail => Array.isArray(detail) ? detail.map(part => part.text).join("") : detail ?? "";

/**
 * A name cut in the middle, its extension kept: `authentica….ts` instead of a tail cut that loses it. The name as it is
 * when it fits, when it has no extension to keep (none, a dotfile, a trailing dot, a very long suffix), or when even
 * three letters of its head would not fit beside the extension: the ordinary truncation then does the work.
 * @param {string} name @param {number} room px for the name @param {number} size @param {boolean} [heavy]
 */
export function midName(name, room, size, heavy = false) {
  const slash = name.lastIndexOf("/"), base = name.slice(slash + 1), dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return name;
  const ext = base.slice(dot);
  if (ext.length > 16 || textWidth(name, size, { heavy }) <= room) return name;
  const head = [...name.slice(0, slash + 1 + dot)];
  // Widths only grow with the head kept, so the longest that fits is found by halving, not by measuring every cut.
  let lo = 3, hi = head.length, best = "";
  while (lo <= hi) { const n = (lo + hi) >> 1, cut = `${head.slice(0, n).join("")}…${ext}`; if (textWidth(cut, size, { heavy }) <= room) { best = cut; lo = n + 1; } else hi = n - 1; }
  return best || name;
}

/** @param {RowSpec} spec */
export const menuOf = spec => typeof spec.menu === "function" ? spec.menu() : spec.menu;

/** What is read aloud. @param {RowSpec} spec */
const words = spec => {
  const detail = detailWords(spec.detail), over = detailWords(spec.hoverDetail);
  return [spec.say ?? spec.name, spec.state && SAY[spec.state], spec.say ? "" : detail, spec.say ? "" : over !== detail && over ? over : "", spec.check === undefined ? "" : spec.check ? "checked" : "not checked",
    spec.unfold && (spec.open ? "unfolded" : "folded"), spec.front && "current"].filter(Boolean).join(", ");
};

/** @param {RowSpec} spec @param {RowOptions} o @returns {El} */
export function row(spec, o) {
  const { id, width, zone = "nav", floats = null, fields = null, ring = false, armed = null, lifted = false, here = false, rail = false, quiet = false, still = false, dead = false, far = false } = o;
  const s = o.s ?? sizes(), p = o.paint ?? palette(), k = o.look ?? skin(zone, p), run = o.run ?? ((f, cx) => f(cx));
  const x = (rail ? 0 : spec.lv ?? 0) * s.x.level, h = rowHeight(spec, s), mid = (spec.desc || spec.peek) && !rail ? s.row / 2 : h / 2;
  const writing = Boolean(spec.edit && fields?.active() === id);
  const grip = Boolean(spec.grip) && !rail && !writing;
  const left = s.x.name + x + (grip ? GRIP_SHIFT : 0), blocked = spec.state === "blocked", front = Boolean(spec.front);
  const el = div().id(`${id}/row`).relative().w_full().h(h);
  if (!rail && !dead && !far && !quiet && !writing && (o.onHover || spec.onHover)) {
    el.on_hover((inside, cx) => { o.onHover?.(inside, cx); spec.onHover?.(inside, cx); });
  }

  // The state's ground gives way to the plate: a row both blocked and current still looks current.
  if (blocked || (spec.state !== undefined && hadState(`${id}/bar`))) {
    el.child(shift(div().id(`${id}/tint`).absolute().left(s.x.inset + x).right(s.x.inset).top(1).bottom(1).rounded(s.radius.row).bg(p.tint).opacity(blocked && !front && zone !== "float" ? 1 : 0), "opacity"));
  }
  // A parent of the current row, itself not current: a ground weaker than the plate, under the hit target, so hover still covers it whole and the fan ring and bar are untouched. A blocked tint or the plate itself takes over instead.
  const softGround = spec.softFront && zone === "nav" && !front && !blocked ? softGroundOf(p) : null;
  if (softGround) el.child(div().id(`${id}/soft`).absolute().left(s.x.inset + x).right(s.x.inset).top(1).bottom(1).rounded(s.radius.row).bg(softGround));

  const acts = writing || rail || dead ? [] : (spec.acts ?? []).slice(0, 3), n = acts.length, pinned = Boolean(spec.pin) && n > 0;
  const candidate = writing || rail || dead || far ? undefined : spec.badge;
  // Read, for what List gives an unfold but is being written: the icon stays.
  const folds = Boolean(spec.unfold) && !writing && !rail && !dead && !far;
  const acting = n > 0 && !far, swap = acting && !pinned && !spec.aside, forced = ring || armed !== null;
  const seg = spec.seg && !rail && !dead ? segment(spec.seg, { id: `${id}/seg`, label: spec.name, max: Math.floor((width - left) * 0.68), paint: p }) : null;
  const hover = !quiet && !front && !writing && !dead && !far && (spec.act || spec.unfold || spec.menu || n || seg);
  // A desktop behind glass can be bright. Don't darken the palette's dim ink against an unknown backdrop.
  const dimmed = Boolean(spec.dim), solid = p.chrome.length === 7 || p.chrome.endsWith("ff");
  const low = (!front && (dimmed ? !ring : spec.ink === "low")) || spec.gone;
  const ink = spec.ink === "front" || front || writing || blocked ? p.foreground : p.muted;
  const detailInk = (front && !spec.quietDetail) || lifted || (zone === "float" && writing) ? k.detailFront : k.detail;
  // A `dimDetail` detail stands on chrome or a `softFront` ground at rest: darker than `dim` there, by the share that ground still reads at 4.5:1. On the plate, a blocked tint or raised ground that ink would read too low, so it keeps that ground's ordinary ink instead; the name is never darkened by it. Under the pointer and on the ring it is restored below, over whatever ground then covers it.
  const dimDetailInk = Boolean(spec.dimDetail) && zone === "nav" && !dimmed && !front && !lifted && !writing && !blocked && !spec.gone && !forced ? solid ? dimmedDetail(p, softGround ?? p.chrome) : p.dim : null;
  // A dim row in the nav stands on chrome at rest: name and left icon alone take one step toward that ground. The detail and the trail keep theirs, and so does every other ground — hover, the plate, raised, a tint, a float — where the mix would read too low.
  const dimRest = dimmed && zone === "nav" && !front && !ring && !lifted && !writing && !blocked && !spec.gone && spec.state !== "chosen" ? solid ? mix(p.dim, p.chrome, 0.19) : p.dim : null;
  const iconInk = (front && here) || spec.state === "chosen" ? p.accent : low ? dimRest ?? detailInk : ink;
  /** The ink of the icon in the offer: a dim row takes ordinary ink there, as its name does under the pointer. */
  const overInk = dimmed && !front && spec.state !== "chosen" ? p.muted : iconInk;
  // Details and low names inherit from the whole row, not just the pixels under the pointer. A darkened dim row darkens that inheritance — its low name with it — and pins its detail and desc to `detailInk` below, so name and left icon alone darken; the whole-row hover still lifts the name to ordinary ink. A `dimDetail` row is the inverse: the row ink itself is the darkened detail ink, the detail and desc are left unpinned to inherit it, and the name keeps its own ink above (a low name is pinned back to `detailInk` in `content`), so only the detail darkens. Whole-row hover then restores it to `dim`, as the ring already does by clearing `dimDetailInk`.
  el.text_color(dimRest ?? dimDetailInk ?? detailInk);
  if (dimDetailInk && hover) el.hover(e => e.text_color(p.dim));
  else if ((zone === "float" || dimmed) && hover) el.hover(e => e.text_color(p.muted));

  const actionRight = seg ? 14 + seg.width + 10 : 14 + (spec.end ?? 0), strip = actionRight + n * s.act;
  const badgeWidth = candidate ? 16 + 2 + Math.ceil(textWidth(String(candidate.count), s.small)) + 8 : 0;
  const detail = writing || rail || seg ? "" : detailWords(spec.detail);
  const endRight = s.x.end + (spec.end ?? 0);
  // The room kept for the badge is the offer's, the wider place it takes: the name stops before it in both places, and never moves.
  // On narrow nested rows keep the fold target clear; the menu and keyboard still offer the action.
  const badgeRoom = strip + badgeWidth + OFFER_GAP;
  const badge = width - left - badgeRoom >= s.small ? candidate : undefined;
  const badgeAtEnd = Boolean(badge && swap && !detail && !seg), badgeSwap = Boolean(badge && swap && detail);
  const hovered = o.hovered ?? spec.hoverDetailOn ?? badge?.hovered;
  const offered = forced || (!quiet && Boolean(hovered));
  const offerRight = strip + OFFER_GAP;
  let right = endRight;
  if (pinned) right = 26 + n * s.act + (spec.end ?? 0);
  if (seg) right = 14 + seg.width + GAP + (n ? n * s.act + 10 : 0);
  if (badge && !badgeSwap) right = badgeRoom;
  const room = Math.max(0, width - left - right), size = s.text, heavy = Boolean(spec.head) || (spec.weight ?? 400) > 400;
  const nameWidth = textWidth(spec.name, size, { heavy });
  // An empty run with a column width is kept: it reserves its column and says nothing.
  const runs = writing || rail || seg || !Array.isArray(spec.detail) ? [] : spec.detail.filter(part => part.text || part.w);
  const over = writing || rail || seg || dead || far || swap ? "" : detailWords(spec.hoverDetail);
  const overRuns = !over || !Array.isArray(spec.hoverDetail) ? [] : spec.hoverDetail.filter(part => part.text || part.w);
  const least = n > 0 && !pinned && !spec.aside && !badge ? Math.max(0, n * s.act - 16) : 0;
  // A trail is a rest detail drawn as an icon: only where the right side is otherwise empty. Pinned or beside actions never take its place, so it is not drawn with them either.
  const trail = Boolean(spec.trail) && !writing && !rail && !dead && !far && !seg && !detail && !over && !pinned && !(spec.aside && n), trailSwap = trail && swap;
  const most = (room - (badgeSwap ? badgeWidth + 2 * OFFER_GAP : 0)) * MOST;
  // A `dimDetail` detail is drawn 1px smaller than an ordinary detail, in every ground it falls back to (plate, tint, raised, ring), so its measured room never changes when its ink does. Measured below at that size, as drawn.
  const detailSize = Boolean(spec.dimDetail) && zone === "nav" && !dimmed ? s.small - 1 : s.small;
  /** The width of a detail, and its column widths when they fit where a detail may stand: past that room they are dropped, so a narrow panel spends its width on the name. @param {DetailPart[]} list @param {string} words */
  const wantedOf = (list, words) => {
    const plain = textWidth(words, detailSize);
    if (!list.some(part => part.w)) return { width: plain, cols: null };
    const cols = list.map(part => Math.max(part.w ?? 0, textWidth(part.text, detailSize))), width = cols.reduce((a, b) => a + b, 0);
    return width <= most ? { width, cols } : { width: plain, cols: null };
  };
  const det = wantedOf(runs, detail), hov = wantedOf(overRuns, over);
  const wanted = detail ? det.width : 0, overWanted = over ? hov.width : 0, detailWidth = detail || least || over ? Math.max(least, Math.min(most, Math.max(wanted, overWanted))) : 0, beside = spec.aside && n && !seg && !badge ? n * s.act + 4 : 0;
  /** The room kept at the right: a trail reuses the actions' room (`least`, inside `detailWidth`) rather than adding to it, and takes its own when nothing replaces it. */
  const reserved = trail ? Math.max(detailWidth, TRAIL) : detailWidth;
  const badgeRight = badgeSwap ? Math.max(strip, right + Math.ceil(detailWidth) + OFFER_GAP) : strip;
  const nameRight = badgeSwap ? badgeRight + badgeWidth + OFFER_GAP : right;
  const nameRoom = badgeSwap ? width - left - nameRight : room - (reserved ? reserved + GAP : 0) - (beside ? beside + GAP : 0);
  // On a `dimDetail` row without a badge whose actions take the detail's place under the pointer or on the ring (a space's + and …), the restored detail stands before those actions on the offer layer — only when the actual name, measured as drawn, leaves it room beside them. `reserved` above is untouched, so the name is never permanently crowded for a hover-only showing; where it does not fit, the actions alone stand as before. The actions keep their right inset and targets either way.
  const offerDetail = !badge && Boolean(spec.dimDetail) && zone === "nav" && !dimmed && !lifted && !writing && !spec.gone && swap && detail && wanted > 0 && nameWidth + GAP + wanted + offerRight <= width - left;

  el.child(target());
  if (!rail) el.child(content());
  // A and B: the icon and the chevron, the detail and the actions.
  const chevron = folds, base = div().id(`${id}/a`).absolute().inset_0(), offer = div().id(`${id}/b`).absolute().inset_0();
  // A dim row with no chevron swaps its icon for the same drawing in ordinary ink, on the same two layers.
  const lit = dimmed && !front && !chevron && Boolean(spec.icon) && (hover || forced);
  if (spec.icon) { if (chevron || lit) base.child(ownIcon()); else el.child(ownIcon()); }
  // A detail the actions replace: on the base layer, unseen under the pointer, as before.
  if (swap && detail) base.child(detailAt(detail, runs, det.cols));
  if (trailSwap) base.child(trailAt());
  if (chevron) offer.child(fold());
  if (lit) offer.child(ownIcon(overInk));
  if (offerDetail) offer.child(offerDetailAt(detail, runs, det.cols));
  if (acting && !pinned) offer.child(actions());
  if (chevron || lit || swap || (acting && spec.aside)) swapLayers(base, offer);
  if (over) {
    const atRest = div().id(`${id}/detail`).absolute().inset_0(), under = div().id(`${id}/hover-detail`).absolute().inset_0().child(detailAt(over, overRuns, hov.cols));
    if (detail) atRest.child(detailAt(detail, runs, det.cols));
    swapLayers(atRest, under);
  }
  if (grip) el.child(gripMark());
  if (!rail && spec.guides) el.child(guidesMark());
  if (spec.state !== undefined) el.child(bar(spec.state, { id: `${id}/bar`, h: spec.peek ? s.row : h, left: s.x.bar + x, still, far, paint: p, s }));
  if (!rail && (spec.gauge || spec.gauges?.length)) {
    const o = { id: `${id}/gauge`, width: Math.max(0, width - left - s.x.end), notch: front ? k.front === "#00000000" ? k.notch : k.front : k.notch, paint: p };
    el.child(div().absolute().left(left).bottom(2).child(spec.gauges?.length ? gauges(spec.gauges, o) : gauge(/** @type {import("./gauge.js").Gauge} */ (spec.gauge), o)));
  }
  if (spec.desc && !rail) {
    const desc = div().absolute().left(left).right(s.x.end).top(s.row - 2).h(16).truncate().text_size(s.small).line_height("16px").child(spec.desc);
    if (dimRest) desc.text_color(detailInk); // a dimDetail desc inherits the row ink with its detail: darkened at rest, restored under the pointer and on the ring
    el.child(desc);
  }
  if (badge) {
    // The target stays clear of the actions. Only its drawing can cross their strip.
    const color = front ? p.foreground : p.muted;
    const button = div().id(`${id}/badge`).absolute().right(badgeRight).top(mid - s.act / 2).w(badgeWidth).h(s.act).rounded(s.radius.row)
      .role("button").accessibility_label(badge.name).tooltip(badge.name)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); run(cx => badge.act(cx), cx); })
      .hover(e => e.bg(front && zone === "float" ? k.base : p.raised));
    const face = badgeAtEnd ? div().id(`${id}/badge/face`).absolute().top(0).left(offered ? 0 : strip - endRight).w(badgeWidth).h(s.act) : button;
    if (badgeAtEnd && !forced && !quiet) slideBadge(face, offered);
    face.flex().items_center().justify_center().gap(2)
      .child(icon(badge.icon, { size: 15, ink: color }))
      .child(div().text_size(s.small).line_height(`${LINE}px`).text_color(color).whitespace_nowrap().child(String(badge.count)));
    if (badgeAtEnd) button.child(face);
    el.child(button);
  }
  if (pinned) el.child(actions());
  if (seg) el.child(div().absolute().right(14).top(mid - s.seg / 2).child(seg.el));
  if (ring && !writing) el.child(div().absolute().left(s.x.inset + x).right(s.x.inset).top(1).bottom(1).rounded(s.radius.row).border(2).border_color(p.accent));
  return el;

  /** Standalone rows without a pointer owner and ink-only swaps keep their native hover.
   * @param {El} rest @param {El} under */
  function swapLayers(rest, under) {
    if (hovered === undefined && !forced && !quiet) {
      rest.hover(e => e.opacity(0));
      under.opacity(0).hover(e => e.opacity(1));
    } else {
      reveal(rest, !offered, forced || quiet);
      reveal(under, offered, forced || quiet);
    }
    el.child(rest);
    if (!quiet || forced) el.child(under);
  }

  /** What is pressed: the whole row. Its ground stops 1 px before each edge, the press doesn't: after a scroll the pointer is anywhere, between two rows too. */
  function target() {
    const hit = div().id(`${id}/hit`).absolute().left(s.x.inset + x).right(s.x.inset).top(0).bottom(0);
    const ground = () => div().absolute().left(0).right(0).top(1).bottom(1).rounded(s.radius.row);
    if (lifted) hit.child(ground().bg(p.raised)); else if (writing) hit.child(ground().bg(k.front));
    if (dead || far) return hit;
    hit.role(spec.check === undefined ? "button" : "check_box").accessibility_label(words(spec)).aria_selected(front);
    if (hover) hit.child(ground().id(`${id}/ground`).hover(e => e.bg(k.hover)));
    const cut = nameWidth > nameRoom || wanted > most || overWanted > most, tip = spec.title ?? (rail || cut ? [spec.name, detailWords(spec.detail), over && over !== detailWords(spec.detail) ? over : ""].filter(Boolean).join(", ") : "");
    const peek = spec.peek ?? (spec.closedPeek !== undefined && moving() ? spec.closedPeek : undefined);
    if (peek !== undefined && !rail && !writing && !quiet) {
      // Keep the layer even before a late repository answer: the first opacity never animates.
      const line = div().id(`${id}/peek`).absolute().left(0).right(0).top(s.row).h(s.line);
      if (peek) {
        // Inside the same hit target: the tooltip won't cover this line while the pointer is over the name.
        // The line stands under the name: `left` is its own place (the level indent and a grip are in it),
        // and this line is inside the hit target, `s.x.inset + x` from the row's left, so both places are
        // shifted back by that. A smaller icon is centred in the 16px wrapper `icon` returns, so the wrapper
        // starts half the difference before the name's place for the drawing itself to start on it.
        const { icon: glyph, text, extra } = peek, both = extra ? `${text} · ${extra}` : "";
        const atName = left - (s.x.inset + x), iconW = 12, gap = 6;
        const shown = both && textWidth(both, s.small) <= room - iconW - gap ? both : text;
        line.child(div().absolute().left(atName - (16 - iconW) / 2).top(-1).child(icon(glyph, { ink: p.muted, size: iconW })))
          .child(div().absolute().left(atName + iconW + gap).right(s.x.end - s.x.inset).top(-1).h(16).truncate().text_size(s.small).line_height("16px").text_color(p.muted).child(shown));
      }
      if (tip) (spec.peek ? line : hit).tooltip(tip);
      hit.child(reveal(line, Boolean(spec.peek), forced));
    } else if (tip && !writing && !quiet) hit.tooltip(tip);
    if (o.press && !writing) hit.on_mouse_down("left", o.press);
    if (spec.middle && !writing) hit.on_mouse_down("middle", (_e, cx) => { cx.stop_propagation(); run(/** @type {(cx: Context) => void} */ (spec.middle), cx); });
    if (o.aim) hit.on_mouse_move(o.aim);
    if (spec.act && !writing) hit.on_click((_e, cx) => { if (!o.dropped?.()) run(/** @type {(cx: Context) => void} */ (spec.act), cx); });
    if (floats && spec.menu) {
      const slot = menuSlot(id);
      hit.on_mouse_down("right", (e, cx) => {
        const at = e.local_position, z = zoom();
        cx.stop_propagation();
        o.press?.(e, cx);
        floats.open(cx, slot, /** @type {any} */ (menuOf(spec)), at ? { x: at.x / z, y: at.y / z } : undefined);
      }).child(floats.slot(slot));
    }
    return hit;
  }

  /** The name, and the detail or the room it needs. */
  function content() {
    const box = div().absolute().left(left).right(nameRight).top(mid - LINE / 2).h(LINE).flex().items_center().gap(GAP);
    if (writing && spec.edit && fields) return box.child(fields.element(id, { width: room, size, line: LINE, label: spec.edit.label }));
    const name = div().min_w(0).text_size(size).line_height(`${LINE}px`);
    if (!low) name.text_color(ink); else if (dimDetailInk) name.text_color(detailInk); // a low name would inherit the darkened detail ink: pin it back, so only the detail darkens
    if (spec.marks?.length) name.flex().overflow_hidden().children(marked(spec.name, spec.marks)); else name.truncate().child(spec.keepExt ? midName(spec.name, nameRoom, size, heavy) : spec.name);
    if (spec.head) name.font_weight(550); else if (spec.weight) name.font_weight(spec.weight);
    if (dimmed) name.italic();
    if (spec.gone) name.line_through();
    name.flex_1();
    box.child(name);
    if (beside) box.child(div().w(beside).flex_none());
    if (!badgeSwap && (detail || least || over)) box.child(detailText(detail, runs, det.cols).min_w(reserved).opacity(swap || over ? 0 : 1));
    // Not replaced by the actions: the trail itself stands in the flow, so a chevron swapping the left icon leaves it be.
    if (trail && !trailSwap) box.child(trailMark());
    return box;
  }

  /** An element has one ink: a piece for each. @param {string} name @param {number[]} marks */
  function marked(name, marks) {
    // A space at the end of a piece would be lost.
    return pieces(name.replace(/ /g, "\u00a0"), marks).map(({ text, hit }, i, all) => {
      const piece = div().whitespace_nowrap().child(text);
      if (dimmed) piece.italic();
      if (hit) piece.text_color(p.accent).font_weight(600);
      return i === all.length - 1 ? piece.min_w(0).truncate() : piece.flex_none();
    });
  }

  /** At the same place, on the layer that goes when the actions come. @param {string} text @param {DetailPart[]} list @param {number[] | null} cols */
  function detailAt(text, list, cols) {
    return div().absolute().left(left).right(right).top(mid - LINE / 2).h(LINE).flex().items_center().justify_end().child(detailText(text, list, cols).min_w(least));
  }
  /** The detail on the offer layer, ending before the actions it stands beside: right-aligned at `offerRight`, its own width only, so where it fits it moves nothing at rest. @param {string} text @param {DetailPart[]} list @param {number[] | null} cols */
  function offerDetailAt(text, list, cols) {
    return div().absolute().left(left).right(offerRight).top(mid - LINE / 2).h(LINE).flex().items_center().justify_end().child(detailText(text, list, cols));
  }
  /** @param {string} text @param {DetailPart[]} list @param {number[] | null} cols the column widths kept, or null: the runs as they come */
  function detailText(text, list, cols) {
    const box = div().flex_none().max_w(badgeSwap ? Math.min(most, badgeRight - right) : most).text_right().text_size(detailSize).line_height(`${LINE}px`);
    // On a darkened dim row the detail is pinned to its own ink: the row's inheritance is the name's, not the detail's, on hover either. A `dimDetail` detail is not pinned: it inherits the row ink — darkened at rest, `dim` under the pointer and on the ring — so only it darkens, and only at rest. Runs with a tone keep their own ink either way.
    if (dimRest) box.text_color(detailInk);
    if (!list.some(part => part.tone) && !cols) return box.truncate().child(text);
    // As in `marked`: a space at the end of a piece would be lost, so runs are joined with no-break ones; the plain detail above keeps the spaces it is measured and read by.
    // A column run stands right-aligned in its width, empty ones included: the numbers of every row end at the same places.
    if (cols) box.justify_end();
    return box.flex().overflow_hidden().children(list.map((part, i, all) => {
      const piece = div().whitespace_nowrap().child(part.text.replace(/ /g, "\u00a0"));
      if (part.tone === "added") piece.text_color(p.done); else if (part.tone === "removed") piece.text_color(p.blocked);
      if (cols) return piece.text_right().min_w(cols[i]).flex_none();
      return i === all.length - 1 ? piece.min_w(0).truncate() : piece.flex_none();
    }));
  }

  /** The trail in the flow, where the detail would stand. Muted, and it says nothing: what it means is the caller's to say. */
  function trailMark() {
    return div().id(`${id}/trail`).w(TRAIL).flex_none().flex().items_center().justify_center().child(icon(/** @type {any} */ (spec.trail), { ink: p.muted }));
  }

  /** The trail on the base layer, at the same right edge as in the flow: the actions on the offer layer take its place under the pointer or on the ring. */
  function trailAt() {
    return div().id(`${id}/trail`).absolute().right(right).top(mid - 8).child(icon(/** @type {any} */ (spec.trail), { ink: p.muted }));
  }

  /** The tree guides: 1 px lines in the `border` role in the indent. Neither layer, no press and nothing read aloud: the hit target above them is the row's, untouched. */
  function guidesMark() {
    const { elbow, through = [] } = spec.guides ?? {}, box = div().id(`${id}/guides`).absolute().inset_0(), at = (/** @type {number} */ lv) => s.x.bar + lv * s.x.level;
    for (const lv of through) box.child(div().absolute().left(at(lv)).top(0).w(1).h(h).bg(p.border));
    if (elbow) {
      const corner = at(elbow.at), end = s.x.bar + x - 2;
      box.child(div().absolute().left(corner).top(0).w(1).h(elbow.last ? h / 2 : h).bg(p.border));
      if (end > corner) box.child(div().absolute().left(corner).top(h / 2).w(end - corner).h(1).bg(p.border));
    }
    return box;
  }

  /** Between the icon and the name, on neither hover layer: seen all the time, chevron or not. It takes no press: the whole row is the drag. */
  function gripMark() {
    return div().id(`${id}/grip`).absolute().left(s.x.icon + x + GRIP_AT).top(mid - 8).child(icon("grip-vertical", { ink: detailInk }));
  }

  /** @param {import("./color.js").Color} [ink] */
  function ownIcon(ink = iconInk) {
    return div().absolute().left(s.x.icon + x).top(mid - 8).child(icon(/** @type {any} */ (spec.icon), { ink }));
  }

  /** Left of the name, over the icon: its place is kept all the time. */
  function fold() {
    return div().id(`${id}/fold`).absolute().left(s.x.inset + x).top(1).h(s.row - 2 + (mid - s.row / 2) * 2).w(32).rounded(s.radius.row)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); run(/** @type {any} */ (spec.unfold), cx); })
      .child(div().absolute().left(s.x.icon - s.x.inset).top(mid - 9).child(icon(spec.open ? "chevron-down" : "chevron-right", { ink: overInk })));
  }

  function actions() {
    const at = beside && !pinned ? s.x.end + (spec.end ?? 0) + detailWidth + 4 : actionRight;
    const buttons = div().absolute().right(at).top(mid - s.act / 2).h(s.act).flex();
    if (badgeAtEnd) buttons.id(`${id}/actions`);
    // Only the sliding badge crosses the strip. Start the delay on its first offered draw, not on every redraw.
    const press = o.actionPress ?? { visibleAt: null, blocked: null };
    const wait = badgeAtEnd && hovered !== undefined && !forced && moving();
    if (badgeAtEnd && hovered) press.visibleAt ??= wait ? Date.now() + MS.crossDelay : 0;
    return buttons.children(acts.map(act => {
      const sure = armed === act.id, name = sure ? act.sure ?? act.name : act.name, on = sure || act.on;
      const target = `${id}/act/${act.id}`;
      const button = div().id(target).relative().size(s.act).flex_none().rounded(s.radius.row).flex().items_center().justify_center()
        .role("button").accessibility_label(name).tooltip(name)
        .on_mouse_down("left", (_e, cx) => {
          cx.stop_propagation();
          press.blocked = wait && (!offered || Date.now() < (press.visibleAt ?? Infinity)) ? target : null;
        })
        .on_click((_e, cx) => {
          cx.stop_propagation();
          if (press.blocked === target) { press.blocked = null; return; }
          if (act.sure && o.arm) o.arm(act, cx); else run(cx => act.act(cx), cx);
        })
        // On a plate of the same colour, the button is hollow instead.
        .hover(e => e.bg(front && zone === "float" ? k.base : p.raised))
        .child(icon(sure ? "check" : act.icon, { size: 15, ink: act.on && !sure ? p.accent : on || front ? p.foreground : p.muted }));
      if (on) button.bg(p.raised);
      if (sure) button.child(div().absolute().inset_0().rounded(s.radius.row).border(1).border_color(p.input));
      return button;
    }));
  }
}
