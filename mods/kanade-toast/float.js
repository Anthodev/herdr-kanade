// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// What floats over the rest from a mod: menus and small panels, drawn in the mod and never cut by its block. One at
// a time for a view. It holds the same list as everything else, in a view of its own: moving in it draws only it.
import { View, div } from "gpui-kit";
import { Input, Popup } from "gpui-base";
import { Signal, listen } from "./bus.js";
import { UNSEEN } from "./color.js";
import { icon } from "./icon.js";
import { ACTION, LIST, PANEL } from "./keys.js";
import { List, stops } from "./list.js";
import { MS, afterLayout, fade, reveal, slide } from "./motion.js";
import { Nav, toTerminal } from "./nav.js";
import { sizes, windowSize } from "./sizes.js";
import { palette, skin } from "./theme.js";

/** @typedef {import("gpui-kit").NativeElement} El @typedef {import("gpui-kit").Context} Context */
/**
 * What the rows of a menu can use. `opened`: what flip() unfolded. `go`: does it, then the menu closes. All that a row
 * was given runs in the view that opened the menu: its `cx.notify()` draws that view.
 * `query`: trimmed, lower-case text from the optional search field.
 * @typedef {{ query?: string, opened: Record<string, boolean>, flip(key: string, cx: Context): void, go(f: (cx: Context) => void): (cx: Context) => void, close(cx: Context): void }} MenuCtx
 */
/** `search`: retained by the owner, which calls floats.refresh on change. @typedef {{ label: string, width?: number, search?: import("gpui-base").InputState, rows(m: MenuCtx): (import("./list.js").Item | null | undefined | false)[] }} MenuSpec */
/**
 * A panel drawn by its owner, in a view of its own: a `cx.notify()` in it draws the panel, `floats.call()` runs in the owner and
 * draws both. `lists`: those the arrows go through, made with `run: f => floats.call(f)`. `key`: sees each key first, true when it
 * used it, "tab" and "shift-tab" too, even from a field; else Escape closes. `opened`: once on screen, to give the keyboard to a field.
 * @typedef {{ width: number, label: string, draw(cx: Context): El, lists?(): List[], key?(e: import("gpui-kit").KeyEvent, cx: Context): boolean, opened?(cx: Context): void }} Custom
 */
/** @typedef {{ slot: string, spec: MenuSpec | null, custom: Custom | null, at: { x: number, y: number } | null, byKeys: boolean, had: boolean, seen: boolean, closing: boolean, view: import("gpui-kit").Entity, opened: Record<string, boolean> }} Open */

const PAD = 6, BELOW = 4, EDGE = 8;
/** The press that closes a menu is also the start of a click on the button that opened it. */
const SAME_PRESS = 300;
const UNDER = /** @type {const} */ ({ left: "top_left", right: "top_right" });

/** The ground of what floats: `popover`, round, with the only shadow there is. @param {El} el @returns {El} */
export const plateOf = el => el.bg(palette().popover).rounded(sizes().radius.float).shadow_lg();

class Plate extends View {
  /** Set in init(). @type {Floats} */ floats = /** @type {any} */ (null);
  /** @type {() => Open | null} */ open = () => null;
  /** @type {List} */ list = /** @type {any} */ (null);
  /** @type {Nav} */ nav = /** @type {any} */ (null);
  query = "";
  drawn = false;
  /** @param {any} props @param {import("gpui-kit").AsyncContext} cx */
  init({ floats, open }, cx) {
    this.floats = floats; this.open = open;
    this.list = new List({ id: "menu", zone: "float", run: f => this.floats.call(f) });
    this.nav = new Nav(cx, () => {
      const open = this.open();
      if (open?.custom) return open.custom.lists?.() ?? [];
      // Don't let typing (including Space) or bound Alt-arrows act on a hovered row.
      return open?.spec?.search && !this.nav.handle.is_focused() && !this.list.hand?.on ? [] : [this.list];
    }, { leave: cx => this.floats.close(cx), first: (e, cx) => this.key(e, cx) });
    this.list.nav = this.nav; // Pointer tracking works even when the keyboard belongs to search.
  }
  /** @param {import("gpui-kit").KeyEvent} e @param {Context} cx */
  key(e, cx) {
    const open = this.open(), spec = open?.spec, key = e.keystroke;
    if (!spec?.search) return Boolean(open?.custom?.key?.(e, cx));
    const { search } = spec;
    const { nav, list } = this, browsing = nav.handle.is_focused(), tab = key === "tab" || key === "shift-tab";
    if (list.hand?.on) return true;
    if (key === "escape" && search.value()) { search.set_value(""); search.focus(); return true; }
    if (!browsing && (tab || key === "down")) {
      // Change, Tab and Enter can arrive before the next frame. Never select
      // an old row, or skip an unseen empty-state message to the footer.
      this.setRows(spec, true);
      const first = list.items.find(stops);
      if (first && (this.drawn || first === list.items[0])) { nav.handle.focus(); nav.go({ list, key: first.key }); }
      return true;
    }
    if (browsing && (tab || (key === "up" && nav.cursor?.key === list.items.find(stops)?.key))) { search.focus(); return true; }
    return !browsing && key === "enter";
  }
  /** @param {Context} cx */
  render(cx) {
    const open = this.open(), { floats } = this;
    if (!open) return div();
    const s = sizes(), on = open.seen && !open.closing, width = open.spec?.width ?? open.custom?.width ?? s.float.menu, most = (windowSize()?.height ?? 900) - 2 * EDGE - 2 * PAD;
    const body = open.spec ? this.rows(cx, open.spec, width, most) : div().w(width).max_h(most + 2 * PAD).child(open.custom?.draw(cx) ?? div());
    const plate = fade(plateOf(div().relative().w(width).overflow_hidden().opacity(on ? 1 : 0)).role(open.spec ? "menu" : "dialog").accessibility_label(open.spec?.label ?? open.custom?.label ?? ""));
    const root = this.nav.attach(plate.child(body)).on_mouse_down_out((_e, cx) => floats.close(cx, true));
    if (open.custom || open.spec?.search) {
      const tab = (/** @type {string} */ keystroke) => (/** @type {unknown} */ _e, /** @type {Context} */ cx) => { if (this.key({ key: "tab", keystroke, is_held: false, modifiers: { shift: keystroke !== "tab", control: false, alt: false, platform: false, function: false } }, cx)) cx.notify(); };
      root.key_context(`${LIST} ${PANEL}`).on_action(ACTION.next, tab("tab")).on_action(ACTION.before, tab("shift-tab"));
    }
    return open.seen ? root : root.child(afterLayout("born", cx => {
      if (open !== this.open() || open.closing) return;
      open.seen = true;
      if (open.spec?.search) open.spec.search.focus();
      else { this.nav.focus(); this.nav.keyboard = open.byKeys; }
      if (open.custom?.opened) floats.call(open.custom.opened);
      cx.notify();
    }));
  }
  /** @param {MenuSpec} spec @param {boolean} [entering] from the field, before the next drawing */
  setRows(spec, entering = false) {
    const query = spec.search?.value().trim().toLowerCase() ?? "";
    if (entering && query === this.query) return;
    this.drawn = !entering;
    const { list, floats } = this, open = /** @type {Open} */ (this.open());
    if (query !== this.query) {
      this.query = query;
      this.nav.cursor = null;
      list.drop(); list.still(); list.scrollTo(0);
    }
    list.set(spec.rows({
      query, opened: open.opened, close: cx => floats.close(cx), go: f => cx => { floats.close(cx); f(cx); },
      flip: key => { open.opened[key] = !open.opened[key]; },
    }));
  }
  /** @param {Context} cx @param {MenuSpec} spec @param {number} width @param {number} most */
  rows(cx, spec, width, most) {
    const { list } = this, { search } = spec;
    this.setRows(spec);
    const s = sizes(), head = search ? s.head : 0, height = Math.max(0, Math.min(list.height, most - head));
    const body = div().id("rows").w(width).py(PAD).h(head + height + 2 * PAD).overflow_hidden();
    if (search) {
      const p = palette(), field = div().relative().h(head)
        .child(div().absolute().left(s.x.icon).top((head - 16) / 2).child(icon("search", { ink: p.dim })))
        .child(div().id("menu-search").absolute().left(s.x.name).right(s.x.end + s.act).top((head - s.line) / 2).accessibility_label(`Search ${spec.label}`)
          .child(Input.new(search).w_full().h(s.line).p(0).border(0).rounded(0).bg(UNSEEN).text_size(s.text).line_height(`${s.line}px`).text_color(p.foreground)));
      if (search.value()) field.child(div().absolute().right(s.x.inset).top((head - s.act) / 2).child(tool({ id: "clear-search", icon: "x", name: "Clear search", size: s.act, zone: "float",
        act: cx => { search.set_value(""); search.focus(); cx.notify(); } })));
      body.child(field);
    }
    return slide(body.child(list.scroll(cx, { width, height })), "height");
  }
}

export class Floats {
  /** In init(). @param {import("gpui-kit").AsyncContext} cx @param {{ onClose?: (cx: Context) => void }} [o] */
  constructor(cx, { onClose = () => {} } = {}) {
    this.onClose = onClose;
    /** Set by Nav: who gets the keyboard back. @type {Nav | null} */ this.nav = null;
    /** @type {Open | null} */ this.current = null;
    this.closed = { slot: "", when: 0 }; this.draws = 0;
    /** What to do in the view that owns this. @type {Signal<(cx: any) => void>} */ this.calls = new Signal();
    listen(cx, this.calls, (f, cx) => {
      f(cx);
      const view = this.current?.view;
      if (view) cx.notify(view);
      cx.notify();
    });
  }

  /** Runs `f` in the view that owns this, then draws both. @param {(cx: any) => void} f */
  call(f) { this.calls.send(f); }

  /**
   * Opens a menu under the element that holds slot(slot), or at a point of that element. Not from render().
   * Asked again by the press that just closed it, it stays closed.
   * @param {Context} cx @param {string} slot @param {MenuSpec} spec @param {{ x: number, y: number }} [at] @param {boolean} [byKeys] show where the keyboard is
   */
  open(cx, slot, spec, at, byKeys = false) { this.show(cx, slot, { spec, custom: null, at: at ?? null, byKeys }); }
  /** A panel of your own drawing. @param {Context} cx @param {string} slot @param {Custom} custom @param {{ x: number, y: number }} [at] */
  custom(cx, slot, custom, at) { this.show(cx, slot, { spec: null, custom, at: at ?? null, byKeys: Boolean(this.nav?.keyboard && this.nav.handle.is_focused()) }); }

  /** @param {Context} cx @param {string} slot @param {{ spec: MenuSpec | null, custom: Custom | null, at: { x: number, y: number } | null, byKeys: boolean }} o */
  show(cx, slot, o) {
    if (!o.byKeys && this.closed.slot === slot && Date.now() - this.closed.when < SAME_PRESS && !o.at) return;
    o.spec?.search?.set_value("");
    const had = this.current && !this.current.closing ? this.current.had : Boolean(this.nav?.handle.is_focused());
    /** @type {any} */ const open = { slot, ...o, had, seen: false, closing: false, opened: {} };
    open.view = /** @type {any} */ (cx).new(Plate, { floats: this, open: () => this.current === open ? open : null });
    this.current = open;
    this.call(() => {});
  }

  /** `quiet`: a press elsewhere closed it, and already chose who has the keyboard. @param {Context} cx @param {boolean} [quiet] */
  close(cx, quiet = false) {
    const open = this.current;
    if (!open || open.closing) return;
    open.closing = true;
    this.closed = { slot: open.slot, when: Date.now() };
    if (!quiet) this.back(open);
    this.call(cx => { this.onClose(cx); cx.timer.after(MS.fade + 10, (/** @type {any} */ cx) => { if (this.current === open) { this.current = null; cx.notify(); } }); });
  }

  /** @param {Open} open */
  back(open) {
    if (open.had && this.nav) { this.nav.handle.focus(); this.nav.keyboard = open.byKeys; } else toTerminal();
  }

  /** What opened it is gone. @param {string} slot */
  forget(slot) {
    if (this.current?.slot !== slot) return;
    const open = this.current;
    this.current = null;
    if (!open.closing) this.back(open);
  }

  /** @param {string} [slot] any one, without it */
  isOpen(slot) { return Boolean(this.current && !this.current.closing && (slot === undefined || this.current.slot === slot)); }
  /** Draws it again: what it shows changed by itself. @param {Context} cx */
  refresh(cx) { if (this.current) cx.notify(this.current.view); }

  /**
   * To put inside the element that opens it (row() and tool() do): nothing while it is closed.
   * @param {string} slot @param {"left" | "right"} [align] the side it hangs from
   * @returns {El}
   */
  slot(slot, align = "left") {
    const open = this.current;
    if (open?.slot !== slot) return div();
    // Herdr's data may have changed what it says: drawn with its owner, right after it.
    const again = afterLayout(`again${this.draws = (this.draws + 1) % 1000}`, cx => { if (this.current === open) cx.notify(open.view); });
    const popup = Popup.new(`${slot}/popup`, div()).absolute().size(1).anchor(UNDER[align]).content(div().pt(open.at ? 0 : BELOW).child(open.view).child(again));
    if (open.at) return popup.left(open.at.x).top(open.at.y);
    return align === "right" ? popup.right(0).bottom(0) : popup.left(0).bottom(0);
  }
}

/**
 * A square button with an icon alone: in a head, in a strip. Its name is its tooltip. Pressing it doesn't take the keyboard.
 * @param {{ id: string, icon: import("./icon.js").Glyph, name: string, act(cx: Context): void, on?: boolean, floats?: Floats, align?: "left" | "right", size?: number, zone?: import("./theme.js").Zone, ring?: boolean, hovered?: boolean | "forced" }} o
 * `floats`: it opens one, under the slot `id`. `hovered`: only revealed over its parent, with an inert face at rest.
 * @returns {El}
 */
export function tool({ id, icon: glyph, name, act, on, floats, align = "left", size = sizes().tool, zone = "nav", ring = false, hovered }) {
  const s = sizes(), p = palette(), k = skin(zone, p), pressed = on || floats?.isOpen(id), r = s.radius.row;
  const face = (/** @type {import("./color.js").Color} */ ink) => div().absolute().inset_0().flex().items_center().justify_center().child(icon(glyph, { ink }));
  const el = div().id(id).relative().size(size).flex_none().rounded(r);
  if (hovered !== undefined) {
    reveal(el, Boolean(hovered), hovered === "forced");
    if (!hovered) return el.child(face(p.dim));
  }
  el.role("button").accessibility_label(name).tooltip(name)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); act(cx); });
  if (pressed) el.bg(zone === "float" ? p.raised : k.front === "#00000000" ? p.raised : k.front).child(face(on ? p.accent : p.foreground));
  else el.child(face(p.dim).id(`${id}/rest`).hover(e => e.opacity(0))).child(face(p.foreground).id(`${id}/lit`).rounded(r).opacity(0).hover(e => e.opacity(1).bg(zone === "sheet" ? p.raised : k.hover)));
  if (ring) el.child(div().absolute().inset_0().rounded(r).border(2).border_color(p.accent));
  return floats ? el.child(floats.slot(id, align)) : el;
}

/**
 * A button with words. `sure`: the words of the second press it asks for, and then it needs `arms`. `quiet`: no ground until hovered.
 * @param {{ id: string, icon?: import("./icon.js").Glyph, label: string, sure?: string, arms?: import("./arm.js").Arms, act(cx: Context): void, quiet?: boolean, off?: boolean, zone?: import("./theme.js").Zone }} o @returns {El}
 */
export function button({ id, icon: glyph, label, sure, arms, act, quiet = false, off = false, zone = "nav" }) {
  const s = sizes(), p = palette(), armed = Boolean(sure && arms?.is(id)), text = armed ? sure ?? label : label, ink = off ? p.dim : quiet && !armed ? p.muted : p.foreground;
  const el = div().id(id).relative().h(s.act).flex_none().px(10).rounded(s.radius.row).flex().items_center().gap(6).role("button").accessibility_label(text)
    .text_size(s.small).line_height("20px").text_color(ink).on_mouse_down("left", (_e, cx) => cx.stop_propagation());
  if (!quiet || armed) el.bg(p.raised);
  if (glyph) el.child(icon(armed ? "check" : glyph, { size: 14, ink }));
  if (armed) el.child(div().absolute().inset_0().rounded(s.radius.row).border(1).border_color(p.accent));
  el.child(text);
  if (off) return el;
  return el.hover(e => e.bg(quiet ? skin(zone, p).hover : p.border)).on_click((_e, cx) => { cx.stop_propagation(); if (!sure || !arms || arms.press(id, cx)) act(cx); });
}
