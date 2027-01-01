// A row: fixed targets at rest and under the pointer. List drives the actual enter and exit.
import assert from "node:assert/strict";
import { test } from "node:test";
import { byId, host, makeCx, texts, tree } from "./lib-stubs.mjs";
import { mix } from "../lib/color.js";
const { midName, row } = await import("../lib/row.js");
const { MS } = await import("../lib/motion.js");
const { sizesOf } = await import("../lib/sizes.js");
const { textWidth } = await import("../lib/text.js");
const CROSS_OUT = { duration: MS.cross, delay: 0, easing: "ease-out" }, CROSS_IN = { duration: MS.cross, delay: MS.crossDelay, easing: "ease-out" };

const at = (el, id, o = {}) => row(el, { id, width: 320, ...o });
const flowOf = (el, text) => [...tree(el)].find(e => e.set.text_right && e.kids.includes(text));

test("the hover detail crossfades with the detail at rest on explicit targets, in place of it", () => {
  const el = at({ key: "q", name: "Claude Code", detail: "100% left · wk 78%", hoverDetail: "5h: 1h30 · wk: 2d4h", hoverDetailOn: false, act() {}, unfold() {} }, "q");
  const rest = byId(el, "q/detail"), under = byId(el, "q/hover-detail"), base = byId(el, "q/a"), offer = byId(el, "q/b");
  assert.ok(rest && under && base && offer, "the two details on their own layers; the chevron keeps its two");
  // Explicit targets: outgoing now (220 ms ease-out), incoming after 120 ms (220 ms ease-out) — 340 ms in all — a redraw with targets changed is what the host transitions (.hover changes are instant), no loop and no timer.
  assert.equal(MS.cross, 220); assert.equal(MS.crossDelay, 120); assert.equal(MS.crossDelay + MS.cross, 340); assert.equal(MS.fade, 150, "the generic fade stands");
  assert.equal(rest.set.opacity, 1); assert.equal(under.set.opacity, 0); assert.equal(rest.hovered, null); assert.equal(under.hovered, null, "no .hover swap on the detail layers");
  assert.deepEqual(rest.moves.opacity, CROSS_IN, "at rest the detail is incoming: it waits 120 ms, then fades 220 ms ease-out");
  assert.deepEqual(under.moves.opacity, CROSS_OUT, "at rest the hover detail is outgoing: it goes at once, 220 ms ease-out");
  // The caller redraws on the actual enter (its onHover): same ids, targets changed — and the same way back on leave.
  const entered = at({ key: "q", name: "Claude Code", detail: "100% left · wk 78%", hoverDetail: "5h: 1h30 · wk: 2d4h", hoverDetailOn: true, act() {}, unfold() {} }, "q");
  assert.equal(byId(entered, "q/detail").set.opacity, 0); assert.equal(byId(entered, "q/hover-detail").set.opacity, 1);
  assert.deepEqual(byId(entered, "q/hover-detail").moves.opacity, CROSS_IN, "entered: the incoming layer waits 120 ms, then fades 220 ms ease-out");
  assert.deepEqual(byId(entered, "q/detail").moves.opacity, CROSS_OUT, "entered: the outgoing layer goes at once, 220 ms ease-out");
  assert.equal(rest.moves.loop, undefined); assert.equal(under.moves.loop, undefined);
  assert.deepEqual(base.moves.opacity, CROSS_IN); assert.deepEqual(offer.moves.opacity, CROSS_OUT);
  assert.deepEqual(byId(entered, "q/b").moves.opacity, CROSS_IN, "the chevron follows the resets");
  assert.ok(texts(under).includes("5h: 1h30 · wk: 2d4h"), "the offer says the resets");
  assert.ok(!texts(rest).includes("5h: 1h30 · wk: 2d4h"));
  assert.equal(texts(el).filter(t => t === "5h: 1h30 · wk: 2d4h").length, 1);
  assert.ok(texts(el).includes("100% left · wk 78%"), "the detail at rest is still there");
  assert.ok(texts(rest).includes("100% left · wk 78%"), "on its own layer, so the hover detail replaces it wholly")
  const places = [...tree(el)].filter(e => e.set.text_right && e.kids.includes("100% left · wk 78%"));
  assert.equal(places.length, 2); assert.ok(places.some(e => e.set.opacity === 0), "its place in the flow is kept, unseen");
  assert.equal(byId(el, "q/hit").set.tooltip, undefined, "nothing is cut at this width");
  assert.equal(byId(el, "q/hit").set.accessibility_label, "Claude Code, 100% left · wk 78%, 5h: 1h30 · wk: 2d4h, folded");
});

test("a peek adds a line below the name, never moving the icon, fold, status or action", () => {
  const spec = { key: "t", name: "First", title: "First, /long/path", act() {}, front: true, icon: "bot", unfold() {}, state: "working", acts: [{ id: "x", name: "Close", icon: "x", act() {} }] };
  const closed = at(spec, "t");
  const open = at({ ...spec, peek: { icon: "git-branch", text: "topic", extra: "main" } }, "t");
  assert.equal(open.set.h, 50);
  for (const id of ["t/bar", "t/fold", "t/act/x"]) assert.equal(byId(open, id).set.top, byId(closed, id).set.top);
  const nameTop = el => el.kids.find(e => texts(e).includes("First")).set.top;
  assert.equal(nameTop(open), nameTop(closed));
  const mark = [...tree(open)].find(e => e.tag === "svg" && e.path.endsWith("git-branch.svg"));
  const text = [...tree(open)].find(e => e.kids.includes("topic · main"));
  assert.equal(text.set.text_size, 12);
  assert.equal(text.set.text_color, mark.set.text_color);
  assert.equal(text.set.truncate, true);
  assert.equal(byId(closed, "t/hit").set.tooltip, spec.title);
  assert.equal(byId(closed, "t/row").on.on_hover, undefined, "plain rows stay native-only");
});

test("a peek: a 12px branch icon left-aligned with the actual name (level and grip included), 6px before muted text, the suffix only when it fits after that inset", () => {
  const MUTED = "#020202";
  const paint = { muted: MUTED, dim: "#010101", foreground: "#030303", chrome: "#040404", selected: "#050505", background: "#060606", popover: "#070707", raised: "#080808" };
  const peekAt = (spec, o = {}) => row(spec, { id: "p", width: 320, paint, ...o });
  const geoOf = el => {
    const line = byId(el, "p/peek"), [iconBox, textBox] = line.kids;
    return { el, line, iconBox, textBox, hit: byId(el, "p/hit"), svg: [...tree(line)].find(e => e.tag === "svg") };
  };
  const nameAt = (el, left) => [...tree(el)].find(e => e.set.left === left && e.kids.some(k => k && typeof k === "object" && k.kids?.includes("Agent")));
  const base = { key: "p", name: "Agent", title: "Agent, topic", act() {}, peek: { icon: "git-branch", text: "topic", extra: "main" } };
  // Plain: the name starts at 46. The hit target starts at the 12px inset, so inside it the name's
  // column is at 34; `icon(..., { size: 12 })` centres the 12px drawing in a 16px wrapper (2px in),
  // so the wrapper starts 2px before that column for the drawing's left edge to land on it.
  let g = geoOf(peekAt(base));
  assert.ok(g.svg.path.endsWith("git-branch.svg"));
  assert.equal(g.svg.set.size, 12);
  assert.equal(g.svg.set.text_color, MUTED, "the icon is muted");
  assert.equal(g.textBox.set.text_color, MUTED, "the text is muted");
  assert.equal(g.textBox.kids[0], "topic · main");
  assert.equal(g.iconBox.set.left, 32, "46 - 12 (the hit inset) - 2 (the wrapper's centring)");
  assert.equal(g.svg.set.left, 2, "the 12px drawing centred in the 16px wrapper");
  assert.equal(g.hit.set.left + g.iconBox.set.left + g.svg.set.left, 46, "the visible icon starts where the name starts");
  assert.equal(g.hit.set.left + g.textBox.set.left, 46 + 12 + 6, "the text stands 6px after the visible icon: 12px wide, then the gap");
  assert.equal(g.line.set.tooltip, "Agent, topic", "the tooltip still moves to the peek line");
  assert.equal(g.hit.set.tooltip, undefined);
  assert.equal(typeof g.hit.on.on_click, "function", "the hit target is preserved");
  assert.ok(nameAt(g.el, 46), "the name itself starts at 46");
  // Nested: the hit target carries the level indent (2 * 26), and the icon still lands on the name.
  g = geoOf(peekAt({ ...base, lv: 2 }));
  assert.equal(g.hit.set.left, 12 + 2 * 26);
  assert.equal(g.hit.set.left + g.iconBox.set.left + g.svg.set.left, 46 + 2 * 26, "nested, the icon still starts where the name starts");
  assert.equal(g.hit.set.left + g.textBox.set.left, 46 + 2 * 26 + 12 + 6);
  assert.ok(nameAt(g.el, 46 + 2 * 26));
  // With a grip, the name starts 18px further on (after the grip), and the peek follows it.
  g = geoOf(peekAt({ ...base, grip: true }));
  assert.equal(g.hit.set.left + g.iconBox.set.left + g.svg.set.left, 46 + 18, "with a grip, the icon starts where the gripped name starts");
  assert.equal(g.hit.set.left + g.textBox.set.left, 46 + 18 + 12 + 6);
  assert.ok(nameAt(g.el, 46 + 18));
  // The suffix fit is measured from the text's new start, not from the name: at width 200 the room
  // from the name is 134px, so "topic · main-one" (16 chars at the guessed 7.44px = 119px) fitted
  // from the name, but only 116px remain after the 12px icon and its 6px gap.
  const tight = peekAt({ ...base, peek: { icon: "git-branch", text: "topic", extra: "main-one" } }, { width: 200 });
  assert.ok(texts(tight).includes("topic"), "the text alone stands");
  assert.ok(!texts(tight).includes("topic · main-one"), "the suffix is dropped when it no longer fits");
  assert.ok(texts(peekAt(base, { width: 200 })).includes("topic · main"), "a suffix that still fits after the inset is kept");
});

test("the wider of the two details is kept, so hovering moves nothing", () => {
  const plain = at({ key: "b", name: "Claude Code", detail: "62% left", act() {} }, "b");
  const over = at({ key: "o", name: "Claude Code", detail: "62% left", hoverDetail: "5h: 1h30 · wk: 2d4h", act() {} }, "o");
  const short = at({ key: "s", name: "Claude Code", detail: "62% left", hoverDetail: "wk: 2d4h", act() {} }, "s");
  assert.ok(flowOf(over, "62% left").set.min_w > flowOf(plain, "62% left").set.min_w, "a longer hover detail takes its room at rest already");
  assert.equal(flowOf(short, "62% left").set.min_w, flowOf(plain, "62% left").set.min_w, "a shorter one takes no more than the detail");
  const only = at({ key: "w", name: "Claude Code", hoverDetail: "wk: 2d4h", act() {} }, "w");
  assert.ok(flowOf(only, "").set.min_w > 0, "room is kept even with no detail at rest");
  assert.ok(texts(byId(only, "w/hover-detail")).includes("wk: 2d4h"));
});

test("the keyboard sees the hover detail too; while a row is dragged, it doesn't swap", () => {
  const spec = { key: "q", name: "Claude Code", detail: "62% left", hoverDetail: "5h: 1h30", hoverDetailOn: false, act() {} };
  const ring = at(spec, "r", { ring: true });
  assert.equal(byId(ring, "r/detail").set.opacity, 0); assert.equal(byId(ring, "r/hover-detail").set.opacity, 1, "as for the actions, the ring forces the offer");
  assert.ok(texts(byId(ring, "r/hover-detail")).includes("5h: 1h30"));
  assert.equal(byId(ring, "r/hover-detail").moves.opacity, undefined, "keyboard offers are immediate");
  assert.equal(byId(ring, "r/detail").moves.opacity, undefined);
  const quiet = at(spec, "d", { quiet: true });
  assert.equal(byId(quiet, "d/hover-detail"), undefined); assert.ok(!texts(quiet).includes("5h: 1h30"), "no offer while something is dragged");
  assert.equal(byId(quiet, "d/detail").moves.opacity, undefined, "quiet: no crossfade");
  assert.ok(texts(quiet).includes("62% left"));
});

test("with Motion off the two details swap at once on their explicit targets, at the same room; being dragged, they don't swap", () => {
  const spec = { key: "q", name: "Claude Code", detail: "62% left", hoverDetail: "5h: 1h30", hoverDetailOn: true, act() {} };
  const plain = at(spec, "n");
  assert.deepEqual([byId(plain, "n/detail").set.opacity, byId(plain, "n/hover-detail").set.opacity], [0, 1], "entered: the targets are the hover detail's");
  assert.deepEqual(byId(plain, "n/hover-detail").moves.opacity, CROSS_IN, "entered, Motion on: incoming waits 120 ms, then 220 ms ease-out");
  assert.deepEqual(byId(plain, "n/detail").moves.opacity, CROSS_OUT, "entered, Motion on: outgoing at once, 220 ms ease-out");
  host.options = { motion: false };
  try {
    const el = at(spec, "s"), rest = byId(el, "s/detail"), under = byId(el, "s/hover-detail");
    assert.ok(rest && under);
    assert.deepEqual([rest.moves.opacity, under.moves.opacity], [undefined, undefined], "no transition: the changed targets stand at once");
    assert.deepEqual([rest.set.opacity, under.set.opacity], [0, 1]);
    const left = at({ ...spec, hoverDetailOn: false }, "t"), leftRest = byId(left, "t/detail"), leftUnder = byId(left, "t/hover-detail");
    assert.deepEqual([leftRest.moves.opacity, leftUnder.moves.opacity], [undefined, undefined], "leaving, Motion off: the delayed incoming crossfade stands at once too");
    assert.deepEqual([leftRest.set.opacity, leftUnder.set.opacity], [1, 0]);
    assert.equal(flowOf(el, "62% left").set.min_w, flowOf(plain, "62% left").set.min_w, "the room kept is the same with Motion off");
  } finally { host.options = {}; }
  const quiet = at(spec, "d", { quiet: true });
  assert.equal(byId(quiet, "d/hover-detail"), undefined); assert.equal(byId(quiet, "d/detail").set.opacity, 1, "dragging elsewhere: the detail at rest, targets or not");
  assert.ok(texts(quiet).includes("62% left")); assert.ok(!texts(quiet).includes("5h: 1h30"));
  const legacy = at({ key: "q", name: "Claude Code", detail: "62% left", hoverDetail: "5h: 1h30", act() {} }, "l");
  assert.equal(byId(legacy, "l/hover-detail").hovered.set.opacity, 1, "without a caller saying hoverDetailOn, the native hover swap stands");
  assert.deepEqual([byId(legacy, "l/detail").moves.opacity, byId(legacy, "l/hover-detail").moves.opacity], [undefined, undefined], "standalone native hover never transitions");
});

test("actions under the pointer still win over a hover detail", () => {
  const el = at({ key: "a", name: "main", detail: "12 min", hoverDetail: "full in 1h30", acts: [{ id: "x", icon: "x", name: "X", act() {} }], act() {} }, "a");
  assert.ok(!texts(el).includes("full in 1h30"));
  assert.equal(texts(el).filter(t => t === "12 min").length, 2, "at rest, and under the actions");
  assert.ok(byId(el, "a/act/x"));
});

test("a hover detail in runs is coloured in the offer, and read whole", () => {
  const el = at({ key: "r", name: "main", detail: "62% left", hoverDetail: [{ text: "+104", tone: "added" }, { text: " full" }], act() {} }, "r");
  const piece = [...tree(byId(el, "r/hover-detail"))].find(e => e.kids.includes("+104"));
  assert.ok(piece?.set.text_color, "the added run is coloured");
  assert.equal(byId(el, "r/hit").set.accessibility_label, "main, 62% left, +104 full");
});

test("a cut row gives its hover detail whole in the tooltip; an explicit title still wins", () => {
  const spec = { key: "n", name: "a-very-long-provider-name", detail: "62% left", hoverDetail: "5h: 1h30 · wk: 2d4h", act() {} };
  const cut = row(spec, { id: "n", width: 170 });
  assert.equal(byId(cut, "n/hit").set.tooltip, "a-very-long-provider-name, 62% left, 5h: 1h30 · wk: 2d4h");
  const titled = at({ ...spec, title: "Given whole" }, "t");
  assert.equal(byId(titled, "t/hit").set.tooltip, "Given whole");
});

test("a grip stands before the name, always: on neither hover layer, in no rail, and the name starts after it", () => {
  const spec = { key: "g", name: "Files", detail: "62% left", icon: "folder", grip: true, act() {}, unfold() {} };
  const el = at(spec, "g"), grips = [...tree(el)].filter(e => e.tag === "svg" && e.path?.includes("grip-vertical"));
  assert.equal(grips.length, 1); assert.ok(byId(el, "g/grip"), "its own place, found by id");
  assert.equal(byId(el, "g/grip").set.left, 42, "20 (the icon) + 22");
  assert.equal(byId(byId(el, "g/a"), "g/grip"), undefined, "not on the layer the chevron replaces");
  assert.equal(byId(byId(el, "g/b"), "g/grip"), undefined, "nor on the layer that replaces it");
  assert.ok(byId(at(spec, "d", { quiet: true }), "d/grip"), "seen while another row is dragged");
  assert.ok(byId(at(spec, "r", { ring: true }), "r/grip"), "seen at the keyboard");
  assert.equal([...tree(at({ ...spec, grip: false }, "n"))].filter(e => e.tag === "svg" && typeof e.path === "string" && e.path.includes("grip-vertical")).length, 0, "opt-in only");
  assert.equal(byId(row(spec, { id: "rail", width: 56, rail: true }), "rail/grip"), undefined, "no room in a rail");
  const box = [...tree(el)].find(e => e.set.left === 64 && e.kids.some(k => k && typeof k === "object" && k.kids?.includes("Files")));
  assert.ok(box, "the name starts at 46 + 18, after the grip");
  const plain = at({ ...spec, grip: false }, "p");
  assert.equal(byId(el, "g/hit").set.accessibility_label, byId(plain, "p/hit").set.accessibility_label, "the grip says nothing");
  assert.equal(flowOf(el, "62% left").set.min_w, flowOf(plain, "62% left").set.min_w, "the detail keeps its room");
  assert.ok(texts(el).includes("Files")); assert.ok(texts(el).includes("62% left"));
});

test("a grip never squeezes a long name out of its tooltip", () => {
  const spec = { key: "n", name: "a-very-long-provider-name", detail: "62% left", grip: true, act() {} };
  assert.equal(byId(row(spec, { id: "n", width: 170 }), "n/hit").set.tooltip, "a-very-long-provider-name, 62% left");
});

/* ---------- a dim row: italic and dim at rest, ordinary ink under the pointer or on the plate ---------- */

const PAINT = { dim: "#404040", muted: "#020202", foreground: "#030303", accent: "#040404", tint: "#050505", raised: "#060606", input: "#070707", done: "#080808", blocked: "#090909", chrome: "#0a0a0a", hover: "#0b0b0b", selected: "#0c0c0c", popover: "#0d0d0d", popover_hover: "#0e0e0e" };
/** The darkened rest ink of a dim nav row: name and left icon only. */
const DARK = mix(PAINT.dim, PAINT.chrome, 0.19);
const dimAt = (/** @type {any} */ spec, /** @type {any} */ o = {}) => row(spec, { id: "x", width: 320, paint: PAINT, ...o });
const nameOf = (/** @type {any} */ el, /** @type {string} */ name) => [...tree(el)].find(e => e.kids.includes(name));
const svgsOf = (/** @type {any} */ el) => [...tree(el)].filter(e => e.tag === "svg");
const DIM = { key: "x", name: "app.log", icon: "file-text", dim: true, act() {} };

test("a dim nav row: italic, darker name and icon at rest, ordinary ink under the pointer, nothing read aloud by the row itself", () => {
  const el = dimAt(DIM);
  assert.equal(el.set.text_color, DARK, "the row ink at rest is darkened, one step toward chrome: the low name inherits it");
  const name = nameOf(el, "app.log");
  assert.equal(name.set.italic, true); assert.equal(name.set.text_color, undefined, "the name carries no ink of its own: darkened at rest, muted under the whole-row hover");
  assert.equal(texts(el).filter(t => t === "app.log").length, 1, "one name only, no lit copy");
  const inks = svgsOf(el).map(e => e.set.text_color);
  assert.deepEqual(inks, [DARK, PAINT.muted], "the icon lit in the offer layer, the same drawing");
  assert.equal(svgsOf(byId(el, "x/a"))[0].set.text_color, DARK); assert.equal(svgsOf(byId(el, "x/b"))[0].set.text_color, PAINT.muted);
  assert.equal(byId(el, "x/a").hovered.set.opacity, 0); assert.equal(byId(el, "x/b").hovered.set.opacity, 1, "the layers swap on the whole row, no redraw");
  assert.equal(el.hovered.set.text_color, PAINT.muted, "the name inherits muted under the pointer");
  assert.equal(byId(el, "x/hit").set.accessibility_label, "app.log", "dim says nothing: the caller gives the status in `say`");
});

test("a dim row on the plate is current again: foreground name, lit icon, still italic", () => {
  const focused = dimAt({ ...DIM, ink: "low" }, { ring: true });
  assert.equal(nameOf(focused, "app.log").set.text_color, PAINT.muted, "keyboard focus restores ordinary contrast");
  const front = dimAt({ ...DIM, front: true });
  const name = nameOf(front, "app.log");
  assert.equal(name.set.text_color, PAINT.foreground); assert.equal(name.set.italic, true);
  assert.deepEqual(svgsOf(front).map(e => e.set.text_color), [PAINT.foreground]); assert.equal(front.hovered, null, "no hover on the current row");
  assert.equal(byId(front, "x/hit").set.accessibility_label, "app.log, current");
  const here = dimAt({ ...DIM, front: true }, { here: true });
  assert.deepEqual(svgsOf(here).map(e => e.set.text_color), [PAINT.accent], "here, a current row keeps the accent icon, as any other");
});

test("a dim row with a chevron: the chevron replaces the dim icon, in ordinary ink", () => {
  const el = dimAt({ ...DIM, unfold() {}, open: false });
  assert.equal(svgsOf(byId(el, "x/a")).at(-1).set.text_color, DARK, "the left glyph is darkened on the base layer");
  assert.equal(el.set.text_color, DARK); assert.equal(nameOf(el, "app.log").set.text_color, undefined, "the name inherits the darkened row ink, beside the chevron in the offer"); assert.equal(texts(el).filter(t => t === "app.log").length, 1, "one name only");
  const chevron = svgsOf(byId(el, "x/fold"));
  assert.equal(chevron.length, 1); assert.ok(chevron[0].path.includes("chevron-right")); assert.equal(chevron[0].set.text_color, PAINT.muted);
  assert.equal(el.hovered.set.text_color, PAINT.muted);
});

test("a dim row being passed over while another is dragged, or dead: dim stays, one icon only", () => {
  for (const o of [{ quiet: true }, { dead: true }]) {
    const el = dimAt(DIM, o);
    assert.equal(nameOf(el, "app.log").set.italic, true, "the shape cue stays");
    assert.equal(el.set.text_color, DARK); assert.equal(nameOf(el, "app.log").set.text_color, undefined, "darkened at rest through the row ink, with no offer to restore it");
    assert.deepEqual(svgsOf(el).map(e => e.set.text_color), [DARK]);
    assert.equal(el.hovered, null); assert.equal(byId(el, "x/b"), undefined);
  }
});

test("found letters in a dim name stay italic, found or not", () => {
  const el = dimAt({ ...DIM, marks: [0, 1, 2] });
  const hit = nameOf(el, "app"), rest = nameOf(el, ".log");
  assert.equal(hit.set.italic, true); assert.equal(hit.set.text_color, PAINT.accent);
  assert.equal(rest.set.italic, true); assert.equal(rest.set.text_color, undefined, "the rest inherits the name's darkened ink");
});

test("a dim row: the darkening is name and icon only, in the nav at rest — the detail keeps dim, and no other ground is darkened", () => {
  const detailed = dimAt({ ...DIM, detail: "ignored" });
  assert.equal(detailed.set.text_color, DARK, "the row ink the low name inherits");
  assert.equal(nameOf(detailed, "app.log").set.text_color, undefined, "the name carries no ink of its own");
  assert.equal(texts(detailed).filter(t => t === "app.log").length, 1, "one name only");
  const detail = nameOf(detailed, "ignored");
  assert.equal(detail.set.text_color, PAINT.dim, "the detail is pinned to dim, undarkened"); assert.equal(detail.hovered, null, "and not brightened on hover either: its ink is its own");
  const described = dimAt({ ...DIM, desc: "second line" });
  assert.equal(described.set.text_color, DARK); assert.equal(nameOf(described, "second line").set.text_color, PAINT.dim, "the desc is pinned to dim too");
  assert.equal(svgsOf(byId(detailed, "x/a"))[0].set.text_color, DARK, "the left icon is darkened with the name");
  // Every other ground keeps the ordinary ink: a float's popover, the raised ground of a row in hand,
  // the plate while writing, a blocked row's tint, a struck row, the chosen accent.
  const floated = dimAt(DIM, { zone: "float" });
  assert.equal(nameOf(floated, "app.log").set.text_color, undefined, "in a float the name inherits dim");
  assert.equal(svgsOf(byId(floated, "x/a"))[0].set.text_color, PAINT.dim);
  const lifted = dimAt(DIM, { lifted: true, quiet: true });
  assert.equal(lifted.set.text_color, PAINT.muted, "raised rows already lift the detail ink");
  assert.equal(nameOf(lifted, "app.log").set.text_color, undefined); assert.deepEqual(svgsOf(lifted).map(e => e.set.text_color), [PAINT.muted]);
  const writing = dimAt({ ...DIM, edit: { value: "app.log", label: "Name" } }, { fields: { active: () => "x", element: () => ({}) } });
  assert.deepEqual(svgsOf(writing).map(e => e.set.text_color), [PAINT.dim], "while writing, on the plate, the icon is not darkened");
  for (const spec of [{ ...DIM, state: "blocked" }, { ...DIM, gone: true }]) {
    const el = dimAt(spec);
    assert.equal(nameOf(el, "app.log").set.text_color, undefined, "not darkened");
    assert.equal(svgsOf(byId(el, "x/a"))?.[0]?.set.text_color ?? svgsOf(el)[0].set.text_color, PAINT.dim);
  }
  const chosen = dimAt({ ...DIM, state: "chosen" });
  assert.ok(svgsOf(chosen).length > 0 && svgsOf(chosen).every(e => e.set.text_color === PAINT.accent), "a chosen row keeps the accent icon, on both layers");
  assert.equal(nameOf(chosen, "app.log").set.text_color, undefined);
});

test("ordinary rows are untouched: a low row stays dim and unlit under the pointer in the nav zone", () => {
  const low = dimAt({ key: "x", name: "app.log", icon: "file-text", ink: "low", act() {} });
  const name = nameOf(low, "app.log");
  assert.equal(name.set.italic, undefined); assert.equal(name.set.text_color, undefined, "low still inherits dim");
  assert.deepEqual(svgsOf(low).map(e => e.set.text_color), [PAINT.dim], "one dim icon, no lit copy");
  assert.equal(low.hovered, null); assert.equal(byId(low, "x/a"), undefined); assert.equal(byId(low, "x/b"), undefined);
  const rest = dimAt({ key: "x", name: "app.log", icon: "file-text", act() {} });
  assert.equal(nameOf(rest, "app.log").set.italic, undefined); assert.equal(nameOf(rest, "app.log").set.text_color, PAINT.muted);
  assert.deepEqual(svgsOf(rest).map(e => e.set.text_color), [PAINT.muted]); assert.equal(rest.hovered, null);
});

/* ---------- a trail: a muted drawing at the right at rest, in place of a detail ---------- */

const eyeOf = (/** @type {any} */ el) => svgsOf(el).filter(e => e.path.includes("eye-off"));
const TRAIL = { key: "x", name: "app.log", icon: "file-text", dim: true, trail: "eye-off", act() {} };

test("a trail with no actions stands in the flow at rest, muted, saying nothing; a chevron swapping the left icon leaves it", () => {
  const el = dimAt({ ...TRAIL, icon: "folder", name: "tmp", unfold() {}, open: false });
  assert.equal(eyeOf(el).length, 1); assert.equal(eyeOf(el)[0].set.text_color, PAINT.muted, "muted, not the dim ink of the name");
  assert.ok(byId(el, "x/trail"));
  assert.equal(byId(byId(el, "x/a"), "x/trail"), undefined, "in neither layer: the chevron's swap does not take it away");
  assert.equal(byId(byId(el, "x/b"), "x/trail"), undefined);
  assert.equal(svgsOf(byId(el, "x/a")).at(-1).set.text_color, DARK, "the left glyph is still darkened on the base layer");
  const chevron = svgsOf(byId(el, "x/fold"));
  assert.ok(chevron[0].path.includes("chevron-right")); assert.equal(chevron[0].set.text_color, PAINT.muted);
  assert.equal(nameOf(el, "tmp").set.italic, true, "the dim shape cue is kept with the trail");
  assert.equal(byId(el, "x/hit").set.accessibility_label, "tmp, folded", "the trail says nothing: the caller gives the status in `say`");
  const plain = dimAt({ key: "x", name: "app.log", icon: "file-text", trail: "eye-off", act() {} });
  assert.equal(eyeOf(plain).length, 1); assert.equal(eyeOf(plain)[0].set.text_color, PAINT.muted);
  assert.equal(nameOf(plain, "app.log").set.italic, undefined, "a trail is not tied to dim rows");
  assert.equal(nameOf(plain, "app.log").set.text_color, PAINT.muted);
});

test("a trail's room is kept at rest, so a name it would crowd gives the whole name in the tooltip", () => {
  // 10 letters at the guessed 8.06px each: it fits the 94px without a trail at width 160, not the 66px left with one.
  const spec = { key: "x", name: "abcdefghij", icon: "file-text", trail: "eye-off", act() {} };
  assert.equal(byId(row(spec, { id: "x", width: 160, paint: PAINT }), "x/hit").set.tooltip, "abcdefghij");
  const bare = { ...spec }; delete bare.trail;
  assert.equal(byId(row(bare, { id: "x", width: 160, paint: PAINT }), "x/hit").set.tooltip, undefined, "without the trail nothing is cut");
});

test("a trail with hover actions is on the base layer: the actions take its place under the pointer, on the ring, and its room is the actions'", () => {
  const one = [{ id: "look", icon: "at-sign", name: "Look", act() {} }];
  const spec = { ...TRAIL, acts: one };
  const el = dimAt(spec);
  assert.equal(eyeOf(el).length, 1); assert.equal(eyeOf(el)[0].set.text_color, PAINT.muted);
  assert.ok(byId(byId(el, "x/a"), "x/trail"), "on the layer that goes");
  assert.equal(byId(byId(el, "x/b"), "x/trail"), undefined);
  assert.equal(byId(el, "x/a").hovered.set.opacity, 0); assert.equal(byId(el, "x/b").hovered.set.opacity, 1, "the layers swap on the whole row, no redraw");
  assert.ok(byId(byId(el, "x/b"), "x/act/look"), "the action stands in the offer, where the trail stood");
  assert.deepEqual(svgsOf(byId(el, "x/a")).map(e => [e.path.split("/").at(-1), e.set.text_color]), [["file-text.svg", DARK], ["eye-off.svg", PAINT.muted]], "the original left glyph stays, darkened; the trail is the second drawing, not darkened");
  assert.equal(flowOf(el, "").set.min_w, 16, "one action alone reserves only 10px: the trail widens the kept room to its own box");
  assert.equal(flowOf(dimAt({ ...TRAIL, trail: undefined, acts: one }), "").set.min_w, 10, "the same row without a trail");
  const three = dimAt({ ...TRAIL, acts: [...one, { id: "edit", icon: "square-pen", name: "Edit", act() {} }, { id: "open", icon: "external-link", name: "Open", act() {} }] });
  assert.equal(flowOf(three, "").set.min_w, 62, "three actions already keep 62px: a trail reuses it instead of pushing the name further");
  assert.ok(byId(byId(three, "x/a"), "x/trail"));
  const ring = dimAt(spec, { ring: true });
  assert.equal(byId(ring, "x/a").set.opacity, 0); assert.equal(byId(ring, "x/b").set.opacity, 1, "the ring forces the offer, as for a detail");
  assert.ok(byId(byId(ring, "x/a"), "x/trail")); assert.ok(byId(byId(ring, "x/b"), "x/act/look"));
  const quiet = dimAt(spec, { quiet: true });
  assert.equal(byId(quiet, "x/b"), undefined, "no offer while something is dragged");
  assert.ok(byId(byId(quiet, "x/a"), "x/trail"), "the trail stays, on the base layer, as a detail does");
});

test("a trail is never drawn with a detail, a hover detail, pinned actions, or in a rail: nothing collides at the right", () => {
  const withDetail = dimAt({ ...TRAIL, detail: "broken link" });
  assert.equal(eyeOf(withDetail).length, 0); assert.ok(texts(withDetail).includes("broken link")); assert.equal(byId(withDetail, "x/trail"), undefined);
  const runs = dimAt({ ...TRAIL, detail: [{ text: "+2", tone: "added" }], acts: [{ id: "look", icon: "at-sign", name: "Look", act() {} }] });
  assert.equal(eyeOf(runs).length, 0, "the counts keep the right side, under the actions as before");
  assert.ok(texts(runs).includes("+2"));
  const over = dimAt({ ...TRAIL, hoverDetail: "5h: 1h30" });
  assert.equal(eyeOf(over).length, 0); assert.ok(texts(byId(over, "x/hover-detail")).includes("5h: 1h30"));
  const pinned = dimAt({ ...TRAIL, pin: true, acts: [{ id: "look", icon: "at-sign", name: "Look", act() {} }] });
  assert.equal(eyeOf(pinned).length, 0, "pinned actions are always at the right: no room is left for a trail");
  assert.ok(byId(pinned, "x/act/look"));
  const rail = row(TRAIL, { id: "x", width: 56, paint: PAINT, rail: true });
  assert.equal(eyeOf(rail).length, 0); assert.equal(byId(rail, "x/trail"), undefined);
});

test("in a rail, no hover detail: the tooltip is the detail at rest, plain", () => {
  const el = row({ key: "r", name: "Claude Code", detail: "62% left", hoverDetail: "5h: 1h30", icon: "bot", act() {} }, { id: "r", width: 56, rail: true });
  assert.ok(!texts(el).includes("5h: 1h30"));
  assert.equal(byId(el, "r/hit").set.tooltip, "Claude Code, 62% left");
});

/* ---------- columns in a detail, a name cut in the middle, and a name's weight: opt-ins only ---------- */

test("midName keeps the extension: a name that fits, without one, a dotfile and a room too small stay whole", () => {
  assert.equal(midName("short.ts", 500, 13), "short.ts");
  assert.equal(midName("authentication.test.ts", 120, 13), "authentica….ts");
  assert.equal(midName("src/authentication.test.ts", 120, 13), "src/authen….ts");
  assert.equal(midName("a-very-long-name-without-extension", 80, 13), "a-very-long-name-without-extension");
  assert.equal(midName(".a-very-long-dotfile-name", 80, 13), ".a-very-long-dotfile-name");
  assert.equal(midName("trailing-dot.", 80, 13), "trailing-dot.");
  assert.equal(midName("authentication.test.ts", 30, 13), "authentication.test.ts", "under three letters of head beside the extension, the ordinary cut stands");
  // A long head: the longest fitting cut, found without measuring every length (a letter 8.06px here, the ellipsis 13.65px: 20 + … + .ts is 199px, 21 letters is not).
  assert.equal(midName(`${"x".repeat(500)}.ts`, 200, 13), `${"x".repeat(20)}….ts`);
  assert.equal(midName(`${"x".repeat(500)}.ts`, 65, 13), `${"x".repeat(3)}….ts`, "three letters of head fit beside .ts (62px), four (70px) do not");
  assert.equal(midName(`${"x".repeat(500)}.ts`, 61, 13), `${"x".repeat(500)}.ts`, "one letter fewer of room and no cut stands");
});

test("keepExt is opt-in: the cut name stands in the row, the whole name in the tooltip, and rows without it are untouched", () => {
  const spec = { key: "f", name: "authentication.test.ts", icon: "file-text", keepExt: true, act() {} };
  const el = row(spec, { id: "f", width: 200 });
  assert.ok(texts(el).includes("authenticat….ts"), "cut in the middle, .ts kept");
  assert.equal(byId(el, "f/hit").set.tooltip, "authentication.test.ts", "what is cut is given whole");
  const plain = row({ ...spec, keepExt: undefined }, { id: "p", width: 200 });
  assert.ok(texts(plain).includes("authentication.test.ts")); assert.ok(!texts(plain).some(t => t.includes("…")));
});

test("a name's weight short of a title: drawn, measured heavy, and only when asked", () => {
  const weighted = at({ key: "w", name: "src", icon: "folder", weight: 500, act() {} }, "w");
  assert.equal(nameOf(weighted, "src").set.font_weight, 500);
  const plain = at({ key: "p", name: "src", icon: "folder", act() {} }, "p");
  assert.equal(nameOf(plain, "src").set.font_weight, undefined);
  const titled = at({ key: "t", name: "src", icon: "folder", head: true, weight: 500, act() {} }, "t");
  assert.equal(nameOf(titled, "src").set.font_weight, 550, "a title stays 550");
});

const COLS = [{ text: "+5", tone: "added", w: 40 }, { text: "", tone: "removed", w: 30 }];
test("detail columns: each run stands right-aligned in its width, an empty run reserves its column and says nothing", () => {
  const el = at({ key: "c", name: "a.js", detail: COLS, act() {} }, "c");
  const plus = [...tree(el)].find(e => e.kids.includes("+5"));
  assert.deepEqual([plus.set.min_w, plus.set.text_right], [40, true]);
  const blank = [...tree(el)].find(e => e.set.min_w === 30);
  assert.ok(blank, "the missing side's column is reserved"); assert.deepEqual(blank.kids, [""]);
  assert.ok([...tree(el)].some(e => e.set.min_w === 70), "both columns together are the room kept for the detail");
  assert.equal(byId(el, "c/hit").set.accessibility_label, "a.js, +5", "the reserved column is not read");
  const bare = at({ key: "b", name: "a.js", detail: [{ text: "+5", tone: "added" }], act() {} }, "b");
  assert.equal([...tree(bare)].find(e => e.kids.includes("+5")).set.min_w, 0, "without column widths, a run as it comes");
});

test("detail columns under the pointer: kept on the layer the actions replace, and the actions keep their targets", () => {
  const acts = [{ id: "look", icon: "eye", name: "Quick look", act() {} }];
  const el = at({ key: "c", name: "a.js", detail: COLS, acts, act() {} }, "c");
  const plus = [...tree(byId(el, "c/a"))].find(e => e.kids.includes("+5"));
  assert.deepEqual([plus.set.min_w, plus.set.text_right], [40, true], "the columns stand where the actions will cover them");
  assert.ok(byId(byId(el, "c/b"), "c/act/look"), "the hover action is still there to press");
  assert.ok(byId(el, "c/hit"), "the whole row is still the press target");
});

test("detail columns: a plus alone keeps the separator, so it ends where a two-sided plus ends, and no word changes", () => {
  const both = at({ key: "b", name: "a.js", detail: [{ text: "+5", tone: "added", w: 40 }, { text: " " }, { text: "−3", tone: "removed", w: 30 }], act() {} }, "b");
  const plusOnly = at({ key: "p", name: "a.js", detail: [{ text: "+5", tone: "added", w: 40 }, { text: " " }, { text: "", tone: "removed", w: 30 }], act() {} }, "p");
  const bare = at({ key: "n", name: "a.js", detail: [{ text: "+5", tone: "added", w: 40 }, { text: "", tone: "removed", w: 30 }], act() {} }, "n");
  const kept = el => Math.max(...[...tree(el)].map(e => e.set.min_w).filter(w => typeof w === "number"));
  assert.equal(kept(plusOnly), kept(both), "the room kept is the same: plus, separator and the removed column");
  assert.ok(kept(plusOnly) > kept(bare), "more than the two columns alone: the separator's width is in it");
  assert.equal(byId(plusOnly, "p/hit").set.accessibility_label.trimEnd(), "a.js, +5", "the separator at the end adds no word");
  assert.equal(byId(both, "b/hit").set.accessibility_label, "a.js, +5 −3");
});

test("a front row with quietDetail: the detail keeps its ordinary ink, the name keeps the front ink", () => {
  const front = dimAt({ key: "x", name: "a.js", front: true, detail: "62% left" });
  assert.equal(front.set.text_color, PAINT.muted, "a front row's detail ink");
  const quiet = dimAt({ key: "x", name: "a.js", front: true, quietDetail: true, detail: "62% left" });
  assert.equal(quiet.set.text_color, PAINT.dim, "quietDetail keeps the ordinary detail ink on a front row");
  assert.equal(nameOf(quiet, "a.js").set.text_color, PAINT.foreground, "the name is still the front ink");
});

test("dimDetail and softFront are opt-in, nav-only, and give way to the plate, a tint and raised ground", () => {
  // A palette with the headroom of the real themes: `dim` there darkens 19% toward chrome on chrome, 14% on the soft ground (visual-roles checks both themes).
  const REAL = { ...PAINT, dim: "#8f95b0", chrome: "#11111b", selected: "#26273a", hover: "#1a1a27", muted: "#a6adc8", foreground: "#cdd6f4" };
  const darker = mix(REAL.dim, REAL.chrome, 0.19), softDarker = mix(REAL.dim, REAL.chrome, 0.14), soft = mix(REAL.chrome, REAL.selected, 0.4);
  const spec = { key: "x", name: "a.js", detail: "62% left", icon: "file-text", dimDetail: true, quietDetail: true, act() {} };
  const el = dimAt(spec, { paint: REAL });
  assert.equal(el.set.text_color, darker, "the row ink at rest is the darkened detail ink: only the detail inherits it");
  assert.equal(flowOf(el, "62% left").set.text_color, undefined, "the detail is not pinned: it inherits the darkened row ink at rest");
  assert.equal(flowOf(el, "62% left").set.text_size, 11, "the detail is 1px under the ordinary detail size");
  assert.equal(nameOf(el, "a.js").set.text_color, REAL.muted, "the name keeps its own ordinary ink: never darkened by dimDetail");
  assert.equal(el.hovered.set.text_color, REAL.dim, "whole-row hover restores the ordinary detail ink through the row");
  assert.equal(dimAt(spec, { paint: REAL, ring: true }).set.text_color, REAL.dim, "keyboard focus (the ring) restores it too, at rest on the row ink");
  assert.equal(flowOf(dimAt(spec, { paint: REAL, ring: true }), "62% left").set.text_size, 11, "the smaller size is the same on the ring: nothing moves");
  assert.ok(flowOf(el, "62% left").set.min_w < flowOf(dimAt({ ...spec, dimDetail: undefined }, { paint: REAL }), "62% left").set.min_w, "the room kept for the detail is measured at the smaller size");
  assert.equal(dimAt({ ...spec, dimDetail: undefined }, { paint: REAL }).set.text_color, REAL.dim);
  assert.equal(flowOf(dimAt({ ...spec, dimDetail: undefined }, { paint: REAL }), "62% left").set.text_size, 12, "without the opt-in the detail keeps its ordinary size");
  assert.equal(flowOf(dimAt(spec, { zone: "float", paint: REAL }), "62% left").set.text_size, 12, "in a float, ordinary size");
  assert.equal(dimAt(spec, { zone: "float", paint: REAL }).set.text_color, REAL.dim, "in a float, no darkening");
  assert.equal(flowOf(dimAt({ ...spec, front: true }, { paint: REAL }), "62% left").set.text_size, 11, "on the plate the size is the same, so nothing moves");
  assert.equal(dimAt({ ...spec, front: true }, { paint: REAL }).set.text_color, REAL.dim, "on the plate, ordinary ink (quietDetail)");
  assert.equal(dimAt({ ...spec, state: "blocked" }, { paint: REAL }).set.text_color, REAL.dim, "on a tint, ordinary ink");
  assert.equal(dimAt(spec, { paint: REAL, lifted: true, quiet: true }).set.text_color, REAL.muted, "raised, ordinary front detail ink");
  assert.equal(nameOf(dimAt({ ...spec, desc: "second line" }, { paint: REAL }), "second line").set.text_color, undefined, "a desc inherits the darkened row ink with the detail, and the restore with it");
  assert.equal(nameOf(dimAt({ ...spec, desc: "second line" }, { paint: REAL }), "second line").set.text_size, 12, "a desc keeps its ordinary size: only the detail shrinks");
  const softEl = dimAt({ ...spec, softFront: true, state: "chosen" }, { paint: REAL }), groundEl = byId(softEl, "x/soft");
  assert.ok(groundEl); assert.equal(groundEl.set.bg, soft); assert.deepEqual([groundEl.set.left, groundEl.set.top], [12, 1]);
  assert.equal(softEl.set.text_color, softDarker, "on the soft ground the detail darkens only to the softer share");
  assert.ok(byId(softEl, "x/bar"), "the bar is still drawn");
  assert.equal(byId(softEl, "x/ground").hovered.set.bg, REAL.hover, "hover still covers it");
  assert.equal(byId(dimAt(spec, { paint: REAL }), "x/soft"), undefined, "opt-in only");
  assert.equal(byId(dimAt({ ...spec, softFront: true, front: true }, { paint: REAL }), "x/soft"), undefined, "the plate wins");
  assert.equal(byId(dimAt({ ...spec, softFront: true, state: "blocked" }, { paint: REAL }), "x/soft"), undefined, "the tint wins");
  assert.equal(byId(dimAt({ ...spec, softFront: true }, { zone: "float", paint: REAL }), "x/soft"), undefined, "in a float, no soft ground");
});

test("a softFront ground on glass is the plate at SOFT_FRONT of its alpha over chrome, with no chrome mixed in; an opaque plate stays the plain mix", () => {
  const softBgOf = paint => byId(dimAt({ key: "x", name: "app", icon: "house", softFront: true, act() {} }, { paint }), "x/soft")?.set.bg;
  // The Mocha glass plate: alpha 0x60 (96) at 40% is 38 (0x26), the plate RGB unchanged.
  assert.equal(softBgOf({ ...PAINT, chrome: "#11111bb3", selected: "#50588860" }), "#50588826", "the soft parent is the plate RGB at 40% of its alpha, drawn over chrome");
  assert.equal(softBgOf({ ...PAINT, chrome: "#11111b", selected: "#50588860" }), "#50588826", "an opaque chrome changes nothing: chrome is not mixed into colour or alpha, so it is never counted twice");
  assert.equal(softBgOf({ ...PAINT, chrome: "#11111bb3", selected: "#26273acc" }), "#26273a52", "alpha 0xcc (204) at 40% is 82 (0x52)");
  assert.equal(softBgOf({ ...PAINT, chrome: "#11111bb3", selected: "#50588810" }), "#50588806", "a small scaled alpha is padded to two digits");
  const opaque = { ...PAINT, chrome: "#11111b", selected: "#26273a" };
  assert.equal(softBgOf(opaque), mix(opaque.chrome, opaque.selected, 0.4), "an opaque plate: exactly the old mix from chrome, no alpha suffix");
  assert.equal(softBgOf({ ...PAINT, chrome: "#11111bb3", selected: "#26273a" }), mix(opaque.chrome, opaque.selected, 0.4), "an opaque plate over a translucent chrome keeps that same mix");
  assert.equal(softBgOf({ ...PAINT, chrome: "#11111bff", selected: "#26273aff" }), mix(opaque.chrome, opaque.selected, 0.4), "explicit ff alphas are opaque too");
});

test("a dimDetail row with hover actions: the brighter detail stands before the actions under the pointer and on the ring, when the actual name leaves room; the room kept at rest is unchanged", () => {
  const REAL = { ...PAINT, dim: "#8f95b0", chrome: "#11111b", selected: "#26273a", hover: "#1a1a27", muted: "#a6adc8", foreground: "#cdd6f4" };
  const acts = [{ id: "new", icon: "plus", name: "New terminal here", act() {} }, { id: "more", icon: "ellipsis", name: "More", act() {} }];
  const spec = { key: "x", name: "app", detail: "trial", icon: "house", dimDetail: true, quietDetail: true, act() {}, acts };
  const el = dimAt(spec, { paint: REAL });
  const offer = byId(el, "x/b"), base = byId(el, "x/a");
  assert.ok(base && offer);
  assert.ok(texts(base).includes("trial"), "at rest the branch is on the base layer, darkened");
  assert.ok(texts(offer).includes("trial"), "under the pointer the branch is on the offer layer, restored, before the actions");
  assert.equal(texts(offer).filter(t => t === "trial").length, 1);
  assert.ok(byId(offer, "x/act/new") && byId(offer, "x/act/more"), "the actions and their targets are preserved, at the right edge");
  const branchBox = [...tree(offer)].find(e => e.set.right === 74 && texts(e).includes("trial"));
  assert.ok(branchBox, "the branch ends 8px before the actions: 14 (right inset) + 2*26 (actions) + 8");
  assert.equal([...tree(offer)].find(e => e.set.right === 14 && e.kids.some(k => k && typeof k === "object" && k.set?.id?.startsWith("x/act/")))?.set.right, 14, "the actions keep their own right inset");
  assert.equal(el.hovered.set.text_color, REAL.dim, "the whole-row hover restores the branch ink");
  assert.equal(flowOf(el, "trial").set.min_w, 36, "the room kept at rest is the actions' least room (2*26-16), not branch+actions: the name is not permanently crowded");
  const ring = dimAt(spec, { paint: REAL, ring: true });
  assert.ok(texts(byId(ring, "x/b")).includes("trial"), "on the ring the branch stands before the actions too");
  assert.ok(byId(byId(ring, "x/b"), "x/act/new")); assert.equal(ring.set.text_color, REAL.dim, "on the ring the row ink is the restored detail ink");
  const armed = dimAt(spec, { paint: REAL, armed: "new" });
  assert.ok(texts(byId(armed, "x/b")).includes("trial"), "an armed action forces the offer too, with the branch before it");
  assert.equal(armed.set.text_color, REAL.dim, "and the forced offer is restored even without the pointer on the row");
  const crowded = dimAt({ ...spec, name: "a-very-long-workspace-name" }, { paint: REAL });
  assert.ok(!texts(byId(crowded, "x/b")).includes("trial"), "where the long name leaves no room, the actions alone stand, as before");
  assert.ok(byId(byId(crowded, "x/b"), "x/act/new") && byId(byId(crowded, "x/b"), "x/act/more"), "their targets are untouched");
  assert.equal(flowOf(crowded, "trial").set.min_w, 36, "and the room kept at rest is the same either way");
  const plain = dimAt({ key: "x", name: "app", detail: "trial", icon: "house", act() {}, acts }, { paint: REAL });
  assert.ok(!texts(byId(plain, "x/b")).includes("trial"), "without dimDetail, the actions still take the detail's place wholly");
});

const SPACE = {
  key: "x", name: "app", detail: "trial", dimDetail: true, icon: "house", unfold() {},
  acts: [{ id: "new", icon: "plus", name: "New terminal here", act() {} }, { id: "more", icon: "ellipsis", name: "More", act() {} }],
  badge: { icon: "bot", count: 12, name: "Show 12 agents", act() {} },
};

test("a space badge precedes the right-aligned branch and stays put when + and … replace it", () => {
  for (const density of ["normal", "compact"]) for (const active of [false, true]) for (const open of [false, true]) {
    const s = sizesOf(density), opts = { s, width: 272 };
    const spec = { ...SPACE, detail: "develop", head: active, softFront: active, open };
    const el = dimAt(spec, opts), plain = dimAt({ ...spec, badge: undefined }, opts);
    const branchBox = row => byId(row, "x/a").kids.find(k => texts(k).includes(spec.detail));
    const badge = byId(el, "x/badge"), base = byId(el, "x/a"), offer = byId(el, "x/b");
    assert.ok(el.kids.includes(badge), "outside both hover layers");
    assert.equal(badge.set.opacity, undefined); assert.equal(badge.hovered.set.opacity, undefined);
    assert.deepEqual(texts(badge), ["12"]);
    assert.ok(svgsOf(badge)[0].path.endsWith("/bot.svg"));
    assert.equal(svgsOf(badge)[0].set.text_color, PAINT.muted);
    assert.equal(nameOf(badge, "12").set.text_color, PAINT.muted);
    assert.equal(branchBox(el).set.right, s.x.end);
    assert.equal(branchBox(el).set.right, branchBox(plain).set.right);
    assert.equal(branchBox(el).set.justify_end, true);
    assert.equal(badge.set.right, s.x.end + Math.ceil(textWidth(spec.detail, s.small - 1)) + 8);
    assert.ok(flowOf(base, spec.detail).set.max_w <= badge.set.right - s.x.end, "branch stops before the badge");
    assert.ok(el.kids.some(k => k.set.right === badge.set.right + badge.set.w + 8 && texts(k).includes(spec.name)), "name stops before the badge");
    assert.equal(base.hovered.set.opacity, 0); assert.equal(offer.hovered.set.opacity, 1);
    const ring = dimAt(spec, { ...opts, ring: true });
    assert.equal(byId(ring, "x/a").set.opacity, 0); assert.equal(byId(ring, "x/b").set.opacity, 1);
    for (const layer of [offer, byId(ring, "x/b")]) {
      assert.ok(!texts(layer).includes(spec.detail), "actions replace the branch, not the badge");
      const strip = layer.kids.find(k => k.kids?.includes(byId(layer, "x/act/new")));
      assert.deepEqual(strip.kids.map(k => [k.set.id, k.set.size]), [["x/act/new", s.act], ["x/act/more", s.act]]);
      assert.equal(strip.set.right, 14); assert.ok(badge.set.right >= 14 + 2 * s.act);
      assert.equal(badge.set.h, s.act); assert.equal(badge.set.top, strip.set.top);
    }
    assert.equal(byId(ring, "x/badge").set.right, badge.set.right);
  }
});

test("a short branch: the badge leaves just enough room for both actions", () => {
  for (const density of ["normal", "compact"]) {
    const s = sizesOf(density), el = dimAt({ ...SPACE, detail: "a" }, { s });
    assert.equal(byId(el, "x/badge").set.right, 14 + 2 * s.act);
    assert.deepEqual(texts(byId(el, "x/a")), ["a"]);
    assert.deepEqual(texts(byId(el, "x/b")), []);
  }
});

test("no branch: robot and count slide together from the right margin and back; badge and action targets never move or overlap", t => {
  t.mock.timers.enable({ apis: ["Date"], now: 10_000 });
  for (const density of ["normal", "compact"]) {
    const s = sizesOf(density), opts = { s, width: 272 }, cx = makeCx(), called = [];
    const acts = SPACE.acts.map(a => ({ ...a, act: c => called.push([a.id, c]) }));
    const draw = (hovered, ring = false) => dimAt({ ...SPACE, detail: "", acts, badge: { ...SPACE.badge, hovered, act: c => called.push(["badge", c]) } },
      { ...opts, ring, press: assert.fail, run: (f, c) => { called.push("run"); f(c); } });
    const short = dimAt({ ...SPACE, detail: "a" }, opts);
    for (const [el, offered, ring] of [[draw(false), false], [draw(true), true], [draw(false), false], [draw(false, true), true, true]]) {
      const badge = byId(el, "x/badge"), face = byId(badge, "x/badge/face"), offer = byId(el, "x/b");
      const strip = offer.kids.find(k => k.kids?.includes(byId(offer, "x/act/new")));
      assert.deepEqual(texts(el).filter(t => t === "12"), ["12"], "one count, not a copy on each layer");
      assert.ok(el.kids.includes(badge) && face);
      assert.deepEqual(texts(face), ["12"]); assert.ok(svgsOf(face)[0].path.endsWith("/bot.svg"));
      assert.deepEqual(face.on, {}, "the moving drawing never takes a click");
      assert.equal(face.set.left, offered ? 0 : badge.set.right - s.x.end, "at rest its right edge is the detail margin");
      const back = { duration: MS.slide, delay: MS.cross, easing: "ease-out" };
      assert.deepEqual(face.moves, ring ? {} : { left: offered ? MS.slide : back }, "return only after the actions fade; keyboard focus is immediate");
      assert.deepEqual([face.set.w, face.set.h], [badge.set.w, badge.set.h]);
      assert.equal(badge.set.right, byId(short, "x/badge").set.right, "the target stands where a short branch puts it");
      assert.equal(badge.set.right, strip.set.right + 2 * s.act);
      assert.equal(strip.set.right, 14); assert.equal(strip.set.top, badge.set.top);
      assert.deepEqual(strip.kids.map(k => [k.set.id, k.set.size]), [["x/act/new", s.act], ["x/act/more", s.act]]);
      assert.equal(offer.set.opacity, offered ? 1 : 0);
      assert.equal(strip.set.opacity, undefined, "no child opacity cuts the parent fade short");
      assert.deepEqual(offer.moves.opacity, ring ? undefined : offered ? CROSS_IN : CROSS_OUT);
      assert.deepEqual(strip.moves, {}, "only the offer layer fades");
      assert.ok(el.kids.some(k => k.set.right === badge.set.right + badge.set.w + 8 && texts(k).includes(SPACE.name)), "the name never grows into the track");
      for (const button of [badge, ...strip.kids]) {
        assert.deepEqual(button.moves, {});
        assert.equal(button.set.role, "button");
        button.on["on_mouse_down:left"]({}, cx); button.on.on_click({}, cx);
      }
      const expected = ["run", ["badge", cx]];
      if (ring) expected.push("run", ["new", cx], "run", ["more", cx]);
      assert.deepEqual(called.splice(0), expected, "only the ring makes the actions immediately clickable");
    }
    assert.equal(cx.stopped, 24);
  }
});

test("no branch: dragging suppresses the offer and Motion off changes both targets immediately, including keyboard focus", () => {
  const spec = { ...SPACE, detail: "", badge: { ...SPACE.badge, hovered: true } }, s = sizesOf("normal");
  const quiet = dimAt(spec, { quiet: true });
  assert.equal(byId(quiet, "x/badge/face").set.left, 14 + 2 * s.act - s.x.end);
  assert.equal(byId(quiet, "x/b"), undefined);
  host.options = { motion: false };
  try {
    for (const [hovered, ring] of [[false, false], [true, false], [false, true]]) {
      const el = dimAt({ ...spec, badge: { ...spec.badge, hovered } }, { ring });
      const face = byId(el, "x/badge/face"), offer = byId(el, "x/b");
      assert.equal(face.set.left, hovered || ring ? 0 : 14 + 2 * s.act - s.x.end);
      assert.equal(offer.set.opacity, hovered || ring ? 1 : 0);
      assert.deepEqual(face.moves, {}); assert.deepEqual(offer.moves, {});
    }
  } finally { host.options = {}; }
});

test("no branch, a long name: the name is cut before the shifted badge and given whole in the tooltip; too narrow, the badge is dropped and the actions keep their right inset", () => {
  const name = "a-very-long-workspace-name", spec = { ...SPACE, name, detail: "" }, s = sizesOf("normal");
  const el = dimAt(spec, { width: 272 }), badge = byId(el, "x/badge");
  assert.ok(el.kids.some(k => k.set.right === badge.set.right + badge.set.w + 8 && texts(k).includes(name)), "the name stops 8px before the shifted badge");
  assert.equal(byId(el, "x/hit").set.tooltip, name, "what the shifted badge crowds out is said whole");
  const narrow = dimAt({ ...SPACE, detail: "" }, { width: 46 + 14 + 2 * s.act + badge.set.w + 8 + s.small - 1 });
  assert.equal(byId(narrow, "x/badge"), undefined, "no room for the name beside badge and actions");
  const strip = byId(narrow, "x/b").kids.find(k => k.kids?.includes(byId(byId(narrow, "x/b"), "x/act/new")));
  assert.equal(strip.set.right, 14, "without the badge the actions stand at their ordinary right inset");
  assert.equal(byId(narrow, "x/hit").set.tooltip, undefined, "the short name is not cut");
});
test("a long branch shares the action strip, leaving room for the badge and name on a narrow row", () => {
  const name = "a-very-long-workspace-name", spec = { ...SPACE, name, detail: "a-very-long-branch-name" };
  const small = dimAt(spec, { width: 200 }), large = dimAt({ ...spec, badge: { ...SPACE.badge, count: 123 } }, { width: 200 });
  assert.ok(byId(large, "x/badge").set.w > byId(small, "x/badge").set.w);
  assert.equal(byId(dimAt({ ...spec, lv: 1 }, { width: 150 }), "x/badge"), undefined, "leave the fold target clear");
  for (const el of [small, large]) {
    const badge = byId(el, "x/badge"), offer = byId(el, "x/b");
    assert.ok(byId(offer, "x/act/new") && byId(offer, "x/act/more"));
    assert.ok(!texts(offer).includes(spec.detail), "a crowded branch never runs under the button");
    assert.equal(byId(el, "x/hit").set.tooltip, `${name}, ${spec.detail}`);
    const room = 200 - 46 - 20 - badge.set.w - 2 * 8;
    const branch = flowOf(byId(el, "x/a"), spec.detail);
    assert.equal(branch.set.max_w, room * 0.62, "the actions are not counted twice");
    assert.equal(badge.set.right, 20 + Math.ceil(branch.set.max_w) + 8);
    assert.ok(200 - badge.set.right - badge.set.w - 8 - 46 >= 12, "room for the name");
  }
});

test("badge: named, stopped before selection or dragging, run in the caller's context; absent while writing or in a rail", () => {
  const cx = makeCx(), called = [];
  const spec = { ...SPACE, act: assert.fail, badge: { ...SPACE.badge, act: c => called.push(c) } };
  const el = dimAt(spec, { press: assert.fail, run: (f, c) => { called.push("run"); f(c); } }), badge = byId(el, "x/badge");
  assert.equal(badge.set.role, "button");
  assert.equal(badge.set.accessibility_label, SPACE.badge.name); assert.equal(badge.set.tooltip, SPACE.badge.name);
  badge.on["on_mouse_down:left"]({}, cx);
  assert.equal(cx.stopped, 1); assert.deepEqual(called, []);
  badge.on.on_click({}, cx);
  assert.equal(cx.stopped, 2); assert.deepEqual(called, ["run", cx]);
  const editing = { ...spec, edit: { label: "Space name", value: "app" } };
  assert.equal(byId(dimAt(editing, { fields: { active: () => "x", element: () => ({}) } }), "x/badge"), undefined);
  for (const o of [{ rail: true }, { far: true }, { dead: true }]) assert.equal(byId(dimAt(spec, o), "x/badge"), undefined);
});

test("detail columns on a narrow panel: wider than the room kept for a detail, they count for nothing and the name keeps its width", () => {
  const el = row({ key: "c", name: "a.js", detail: COLS, act() {} }, { id: "c", width: 160 });
  const plus = [...tree(el)].find(e => e.kids.includes("+5"));
  assert.equal(plus.set.min_w, undefined); assert.equal(plus.set.flex_none, true, "the run as it comes, no reserved column");
  assert.ok(texts(el).includes("a.js"));
  assert.equal(byId(el, "c/hit").set.accessibility_label, "a.js, +5");
});

test("middle: a press stopped on the hit target, run like an act, with no selection behind it — nothing while writing, dead or far", () => {
  const seen = [], pressed = [], calls = [];
  const press = e => pressed.push(e);
  const spec = { key: "m", name: "Tab", act(cx) { seen.push(["act", cx]); }, middle(cx) { seen.push(["middle", cx]); } };
  const el = row(spec, { id: "m", width: 320, press, run: (f, cx) => { calls.push(f); f(cx); } });
  const hit = byId(el, "m/hit"), down = hit.on["on_mouse_down:middle"];
  assert.equal(typeof down, "function", "the middle press stands on the whole row's hit target");
  assert.equal(hit.on["on_mouse_down:left"], press, "the left press is unchanged beside it");
  const cx = makeCx();
  down({ button: "middle" }, cx);
  assert.deepEqual(seen.map(([what]) => what), ["middle"], "the middle press, and nothing else");
  assert.equal(seen[0][1], cx, "it gets the event's cx");
  assert.equal(cx.stopped, 1, "propagation stopped there");
  assert.equal(calls.length, 1, "run like act and unfold, in the caller's context");
  assert.deepEqual(pressed, [], "no press behind it: no selection, no drag");
  hit.on.on_click({}, cx);
  assert.deepEqual(seen.map(([what]) => what), ["middle", "act"]); assert.equal(seen[1][1], cx, "the left click still answers as before");
  const bare = row({ key: "m", name: "Tab", act() {} }, { id: "m", width: 320 });
  assert.equal(byId(bare, "m/hit").on["on_mouse_down:middle"], undefined, "opt-in only: a row without it never had it");
  const writing = row({ ...spec, edit: { value: "Tab", label: "Name" } }, { id: "m", width: 320, fields: { active: () => "m", element: () => ({}) } });
  assert.equal(byId(writing, "m/hit").on["on_mouse_down:middle"], undefined, "nothing while the name is being written");
  for (const o of [{ dead: true }, { far: true }]) {
    const gone = row(spec, { id: "m", width: 320, ...o });
    assert.equal(byId(gone, "m/hit").on["on_mouse_down:middle"], undefined, "nothing on a dead or far row");
  }
});
