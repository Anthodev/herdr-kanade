// The strip: one icon for each mod of the column, the plate that slides to the one shown, half a plate for the one
// below, "…" for those without room, and the button of all the mods. An icon can be dragged to another place.
import { div } from "gpui-kit";
import { SAY, bar } from "./bar.js";
import { button, tool } from "./float.js";
import { icon } from "./icon.js";
import { hold, slide } from "./motion.js";
import { rowHeight } from "./row.js";
import { sizes, zoom } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").NativeElement} El @typedef {import("gpui-kit").Context} Context @typedef {import("./bar.js").State} State @typedef {import("./float.js").MenuSpec} MenuSpec */
/** `text`: what it says about itself. `state`: its mark, null when there is none to show. @typedef {{ id: string, name: string, icon: import("./icon.js").Glyph, text?: string, state: State | null }} Slot */

/** px: before the first icon, what the button of the mods takes at the end; a press that moves this far is a drag. */
const LEFT = 10, ENDS = 56, FAR = 5;
/** ms after a drag in which the click it ends with is not one. */
const DROPPED = 150;
/** ms, as in float.js, which leaves it to us for a menu opened at a point. */
const SAME_PRESS = 300;

/** Which icons have room. One that hides others takes a place too. Pure. @param {string[]} ids @param {number} width the column's, in px @param {number} [slot] @returns {{ shown: string[], more: string[] }} */
export function fit(ids, width, slot = sizes().slot) {
  const room = Math.max(1, Math.floor((width - ENDS) / slot));
  return ids.length <= room ? { shown: ids, more: [] } : { shown: ids.slice(0, room - 1), more: ids.slice(room - 1) };
}

/** The order with one of them at another place. Pure. @param {string[]} ids @param {string} id @param {number} to */
export function moved(ids, id, to) {
  const rest = ids.filter(x => x !== id);
  return [...rest.slice(0, to), id, ...rest.slice(to)];
}

/** The mod an arrow goes to, round the ends; the one below is not on the way. Pure. @param {string[]} ids @param {string | null} page @param {string | null} low @param {string} key @returns {string | null} */
export function beside(ids, page, low, key) {
  const up = ids.filter(id => id !== low), i = up.indexOf(page ?? "");
  /** @type {Record<string, string | undefined>} */ const to = { left: up[i - 1] ?? up.at(-1), right: up[i + 1] ?? up[0], home: up[0], end: up.at(-1) };
  return to[key] ?? null;
}

export class Strip {
  /**
   * In init().
   * @param {{ floats: import("./float.js").Floats, pick(id: string, e: import("gpui-kit").ClickEvent, cx: Context): void, menu(id: string): MenuSpec, mods(): MenuSpec, more(ids: () => string[]): MenuSpec, reorder(ids: string[]): void, up(): boolean }} o `up`: menus open above
   */
  constructor(o) {
    this.o = o; this.floats = o.floats;
    /** @type {{ id: string, from: number, left: number, x: number, order: string[], on: boolean } | null} */ this.hand = null;
    /** What was drawn last. @type {string[]} */ this.ids = [];
    /** Those without room. @type {string[]} */ this.hidden = [];
    this.width = 0; this.droppedAt = 0;
  }

  /** @param {Context} cx @param {boolean} [byKeys] */
  openMods(cx, byKeys = false) { this.open(cx, "mods", this.o.mods(), this.width - 14 - sizes().float.mods, byKeys); }
  /** @param {Context} cx @param {boolean} [byKeys] */
  openMore(cx, byKeys = false) { const s = sizes(); this.open(cx, "more", this.o.more(() => this.hidden), LEFT + fit(this.ids, this.width).shown.length * s.slot, byKeys); }
  /** From the strip, not from the icon: that one moves when it is asked to. @param {string} id @param {Context} cx @param {{ x: number, y: number }} [at] in the icon; without it, by the keyboard */
  openMenu(id, cx, at) {
    const { shown } = fit(this.ids, this.width), i = shown.indexOf(id), left = LEFT + (i < 0 ? shown.length : i) * sizes().slot;
    if (at && !this.o.up()) this.floats.open(cx, "icon", this.o.menu(id), { x: left + at.x, y: at.y }); else this.open(cx, "icon", this.o.menu(id), left, !at);
  }
  /** Under its button; above it when the strip is at the foot of the window, or the menu would be pushed over what was pressed. @param {Context} cx @param {string} slot @param {MenuSpec} spec @param {number} x @param {boolean} byKeys */
  open(cx, slot, spec, x, byKeys) {
    const { closed } = this.floats;
    // The press that closed it, on its own button.
    if (!byKeys && slot !== "icon" && closed.slot === slot && Date.now() - closed.when < SAME_PRESS) return;
    this.floats.open(cx, slot, spec, { x, y: this.o.up() ? -tall(spec) - 4 : sizes().row + 4 }, byKeys);
  }

  /**
   * As wide as its block. `ids` in order; `ring`: the keyboard is here.
   * @param {{ slots: Slot[], page: string | null, low: string | null, width: number, ring: boolean, hidden: State | null }} o `hidden`: the mark of what has no room @returns {El}
   */
  draw({ slots, page, low, width, ring, hidden }) {
    const s = sizes(), p = palette(), h = s.row, ids = slots.map(slot => slot.id), { hand } = this;
    if (hand && !ids.includes(hand.id)) this.hand = null;
    const { shown, more } = fit(ids, width), order = this.hand?.on ? this.hand.order : shown, place = (/** @type {number} */ i) => LEFT + i * s.slot;
    this.ids = ids; this.width = width; this.hidden = more;
    if (!more.length) this.floats.forget("more");
    const el = div().id("strip").relative().w_full().h(h), size = Math.min(s.tool, h - 2);
    if (!ids.length) return this.empty(el, ring, h);
    const tabs = div().id("strip/tabs").absolute().inset_0().role("tab_list").accessibility_label("What this column shows");
    const away = page !== null && more.includes(page), at = away ? shown.length : order.indexOf(page ?? "");
    if (at >= 0 && !(this.hand?.on && this.hand.id === page)) tabs.child(slide(div().id("strip/plate").absolute().top(1).h(h - 2).left(place(at) + 1).w(s.slot - 2).rounded(s.radius.row).bg(p.selected), "left"));
    for (const slot of slots) if (shown.includes(slot.id)) tabs.child(this.icon(slot, { left: place(order.indexOf(slot.id)), here: slot.id === page, half: slot.id === low, ring: ring && slot.id === page, h }));
    el.child(tabs);
    if (more.length) el.child(this.more(more.length, { left: place(shown.length), on: away, half: low !== null && more.includes(low), ring: ring && away, h, state: hidden }));
    el.child(this.mods(h, size)).children(this.slots());
    if (this.hand) el.on_window_mouse_move((e, cx) => this.carry(e, cx)).on_window_mouse_up("left", (_e, cx) => this.letGo(true, cx));
    return el;
  }

  /** @param {number} h @param {number} size */
  mods(h, size) {
    const box = div().absolute().right(14).top((h - size) / 2).rounded(sizes().radius.row);
    if (this.floats.isOpen("mods")) box.bg(palette().selected);
    return box.child(tool({ id: "all", icon: "blocks", name: "Mods", size, act: cx => this.openMods(cx) }));
  }

  /** No mod is on. @param {El} el @param {boolean} ring @param {number} h */
  empty(el, ring, h) {
    const s = sizes(), p = palette(), press = button({ id: "choose", icon: "plus", label: "Choose mods", act: cx => this.openMods(cx) });
    if (ring) press.child(div().absolute().inset_0().rounded(s.radius.row).border(2).border_color(p.accent));
    return el.child(div().absolute().left(s.x.name).right(14).top(0).h(h).flex().items_center().gap(12)
      .child(div().min_w(0).flex_1().truncate().text_size(s.text).line_height("20px").text_color(p.muted).child("Every mod is off.")).child(press)).children(this.slots());
  }
  /** They hang from the strip itself, which stays whatever the menu does to the icons. */
  slots() { return ["icon", "more", "mods"].map(slot => this.floats.slot(slot)); }

  /** @param {Slot} slot @param {{ left: number, here: boolean, half: boolean, ring: boolean, h: number }} o @returns {El} */
  icon({ id, name, icon: glyph, text, state }, { left, here, half, ring, h }) {
    const s = sizes(), p = palette(), key = `strip/${id}`, r = s.radius.row, held = this.hand?.on && this.hand.id === id, words = [name, text, half && "below"].filter(Boolean).join(", ");
    const one = div().id(key).absolute().top(0).left(held ? this.hand?.x ?? left : left).w(s.slot).h(h).role("tab").aria_selected(here).accessibility_label([words, state && SAY[state]].filter(Boolean).join(", "))
      .on_mouse_down("left", (e, cx) => this.press(id, left, e, cx))
      .on_mouse_down("right", (e, cx) => { cx.stop_propagation(); const at = e.local_position, z = zoom(); this.openMenu(id, cx, { x: (at?.x ?? 0) / z, y: (at?.y ?? 0) / z }); })
      .on_click((e, cx) => { cx.stop_propagation(); if (Date.now() - this.droppedAt > DROPPED) this.o.pick(id, e, cx); });
    (held ? hold : slide)(one, "left");
    if (!this.hand?.on) one.tooltip(words);
    const ink = here ? p.accent : half || held ? p.foreground : p.muted, plain = !here && !held && !this.hand?.on;
    if (held) one.child(div().absolute().top(1).bottom(1).left(1).right(1).rounded(r).bg(here ? p.selected : p.raised));
    const lit = plain ? div().id(`${key}/lit`).absolute().inset_0().opacity(0).hover(e => e.opacity(1)).child(div().absolute().top(1).bottom(1).left(1).right(1).rounded(r).bg(p.hover)) : null;
    if (lit) one.child(lit);
    // The lower half's: the foot of a plate.
    if (half) one.child(foot());
    one.child(face(glyph, ink, s.slot, h));
    if (plain) one.child(face(glyph, p.foreground, s.slot, h).id(`${key}/ink`).absolute().inset_0().opacity(0).hover(e => e.opacity(1)));
    one.child(bar(state, { id: `${key}/bar`, h, left: 3, paint: p, s }));
    if (ring) one.child(div().absolute().top(1).bottom(1).left(1).right(1).rounded(r).border(2).border_color(p.accent));
    return one;
  }

  /** @param {number} count @param {{ left: number, on: boolean, half: boolean, ring: boolean, h: number, state: State | null }} o @returns {El} */
  more(count, { left, on, half, ring, h, state }) {
    const s = sizes(), p = palette(), r = s.radius.row, words = `${count} more`, open = this.floats.isOpen("more");
    const el = div().id("strip/more").absolute().top(0).left(left).w(s.slot).h(h).role("button").accessibility_label([words, state && SAY[state]].filter(Boolean).join(", ")).tooltip(words)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.openMore(cx); });
    if (open && !on) el.child(div().absolute().top(1).bottom(1).left(1).right(1).rounded(r).bg(p.selected));
    if (half) el.child(foot());
    el.child(face("ellipsis", on || open ? p.foreground : p.muted, s.slot, h));
    if (!on && !open) el.child(div().id("strip/more/lit").absolute().inset_0().opacity(0).hover(e => e.opacity(1)).child(div().absolute().top(1).bottom(1).left(1).right(1).rounded(r).bg(p.hover)).child(face("ellipsis", p.foreground, s.slot, h)));
    el.child(bar(state, { id: "strip/more/bar", h, left: 3, paint: p, s }));
    if (ring) el.child(div().absolute().top(1).bottom(1).left(1).right(1).rounded(r).border(2).border_color(p.accent));
    return el;
  }

  /* ---------- the pointer ---------- */

  /** @param {string} id @param {number} left @param {import("gpui-kit").MouseButtonEvent} e @param {Context} cx */
  press(id, left, e, cx) {
    // Else the window would move, and the keyboard come here.
    cx.stop_propagation();
    this.hand = { id, from: e.position.x / zoom(), left, x: left, order: [], on: false };
    cx.notify();
  }
  /** @param {import("gpui-kit").MouseMoveEvent} e @param {Context} cx */
  carry(e, cx) {
    const { hand } = this, s = sizes();
    if (!hand) return;
    // Released outside the window.
    if (e.pressed_button !== "left") { this.letGo(true, cx); return; }
    const by = e.position.x / zoom() - hand.from, { shown } = fit(this.ids, this.width);
    if (!hand.on) {
      if (Math.abs(by) < FAR || shown.length < 2) return;
      hand.on = true; hand.order = shown;
      this.floats.close(cx, true);
    }
    hand.x = Math.max(LEFT, Math.min(hand.left + by, LEFT + (shown.length - 1) * s.slot));
    hand.order = moved(shown, hand.id, Math.round((hand.x - LEFT) / s.slot));
    cx.notify();
  }
  /** @param {boolean} ok false: back where it was @param {Context} cx */
  letGo(ok, cx) {
    const { hand } = this;
    if (!hand) return;
    this.hand = null;
    if (hand.on) {
      this.droppedAt = Date.now();
      const { shown, more } = fit(this.ids, this.width);
      if (ok && hand.order.join() !== shown.join()) this.o.reorder([...hand.order, ...more]);
    }
    cx.notify();
  }
}

/** @param {import("./icon.js").Glyph} glyph @param {import("./color.js").Color} ink @param {number} w @param {number} h @returns {El} */
const face = (glyph, ink, w, h) => div().absolute().inset_0().child(div().absolute().left((w - 16) / 2).top((h - 16) / 2).child(icon(glyph, { ink })));
/** The foot of a plate: what stands in the lower half. @returns {El} */
const foot = () => div().absolute().left(1).right(1).bottom(1).h(11).rounded_t(2).rounded_b(sizes().radius.row).bg(palette().raised);

/** How high a menu is when it opens, with its margins (float.js), in px. @param {MenuSpec} spec */
export function tall(spec) {
  const s = sizes(), nothing = () => {}, rows = spec.rows({ opened: {}, flip: nothing, close: nothing, go: f => f });
  return rows.reduce((sum, row) => sum + (row ? (row.gap ?? 0) + ("draw" in row ? row.h ?? 0 : rowHeight(row, s)) : 0), 12 + (spec.search ? s.head : 0));
}
