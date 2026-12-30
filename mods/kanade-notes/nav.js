// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The keyboard in a mod: one focus for the whole view, and a cursor the script keeps. The arrows go from row to
// row across its lists; the ring shows only when the keyboard moved it.
import { focused, run } from "herdr";
import { ACTION, LIST, bindKeys, unbound } from "./keys.js";
import { isBlock, stops } from "./list.js";
import { afterLayout, onSize } from "./motion.js";
import { beside } from "./segment.js";
import { zoom } from "./sizes.js";

/** @typedef {import("gpui-kit").NativeElement} El @typedef {import("gpui-kit").Context} Context @typedef {import("./list.js").List} List */

/** @typedef {{ x: number, y: number, width: number, height: number }} Box in window px */
/** Where the element of an event is. @param {{ position: { x: number, y: number }, local_position?: { x: number, y: number }, bounds?: { width: number, height: number } }} e @returns {Box | null} */
const boxOf = ({ position: at, local_position: from, bounds }) => from && bounds ? { x: at.x - from.x, y: at.y - from.y, width: bounds.width, height: bounds.height } : null;
/** @param {{ x: number, y: number }} point @param {Box} box */
const within = ({ x, y }, box) => x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height;

/** Gives the keyboard back to the terminal in front. */
export function toTerminal() {
  const pane = focused()?.pane;
  if (pane) run("pane.focus", { pane });
}

export class Nav {
  /**
   * In init().
   * @param {import("gpui-kit").AsyncContext} cx @param {() => List[]} lists top to bottom, those on screen
   * @param {{ floats?: import("./float.js").Floats | null, fields?: import("./fields.js").Fields | null, width?: number, height?: number, leave?: (cx: Context) => void, first?: (e: import("gpui-kit").KeyEvent, cx: Context) => boolean }} [o]
   * `width`, `height`: supposed until the first layout. `leave`: what Escape does; by default the terminal gets the keyboard back.
   * `first`: sees each key before the lists, true when it used it.
   */
  constructor(cx, lists, { floats = null, fields = null, width = 272, height = 600, leave = () => toTerminal(), first = () => false } = {}) {
    this.lists = lists; this.floats = floats; this.fields = fields; this.leave = leave; this.first = first;
    this.handle = cx.focus_handle();
    /** @type {{ list: string, key: string, n: number } | null} */ this.cursor = null;
    this.keyboard = false;
    /** The root's size, in px at zoom 1. */ this.width = width; this.height = height;
    /** The pointer is over the view: nothing may appear or go above it. */ this.inside = false;
    /** Something else took the keyboard. */ this.left = false;
    /** Where the view was last, in window px: only the pointer's events say it. @type {Box | null} */ this.box = null;
    if (floats) floats.nav = this;
    if (fields) fields.nav = this;
  }

  /** Every row the keyboard stops on, in order. @returns {{ list: List, key: string }[]} */
  stops() {
    return this.lists().flatMap(list => { list.nav = this; return list.items.filter(stops).map(item => ({ list, key: item.key })); });
  }

  /** A row that went leaves the cursor to the one in its place. Pass the new items before set() if the ring affects their height.
   * @param {List} list @param {List["items"]} [items] */
  at(list, items = list.items) {
    const { cursor } = this;
    if (!cursor || cursor.list !== list.id) return null;
    const n = items.findIndex(item => item.key === cursor.key);
    if (n < 0) {
      const next = items.slice(cursor.n).find(stops) ?? items.slice(0, cursor.n).reverse().find(stops);
      if (!next) return null;
      this.cursor = { list: list.id, key: next.key, n: items.indexOf(next) };
    } else cursor.n = n;
    return { key: /** @type {{ key: string }} */ (this.cursor).key, ring: this.keyboard && this.handle.is_focused() && !this.fields?.active() && !this.floats?.isOpen() };
  }

  /** The pointer chose a row. @param {List} list @param {string} key @param {Context} cx */
  point(list, key, cx) {
    const same = this.cursor?.list === list.id && this.cursor.key === key;
    this.left = false;
    if (same && !this.keyboard) return;
    this.cursor = { list: list.id, key, n: Math.max(0, list.items.findIndex(item => item.key === key)) };
    this.keyboard = false;
    cx.notify();
  }

  /** The keyboard comes here: on a row, else on the current one, else on the first. Then `cx.notify()`. @param {string} [key] */
  focus(key) {
    const all = this.stops(), front = all.find(({ list, key }) => list.item(key)?.front);
    const to = all.find(stop => stop.key === key) ?? all.find(stop => this.cursor && stop.key === this.cursor.key && stop.list.id === this.cursor.list) ?? front ?? all[0];
    this.handle.focus(); this.keyboard = true; this.left = false;
    if (to) this.go(to);
  }

  /** @param {{ list: List, key: string }} to */
  go({ list, key }) {
    this.cursor = { list: list.id, key, n: list.items.findIndex(item => item.key === key) };
    this.keyboard = true;
    list.reveal(key);
  }

  /** The row the cursor is on. */
  now() {
    const { cursor } = this, list = cursor && this.lists().find(l => l.id === cursor.list);
    if (!cursor || !list) return null;
    list.nav = this;
    this.at(list);
    const item = this.cursor && list.item(this.cursor.key);
    return item ? { list, item } : null;
  }

  /** What a key does; true when it did something. @param {import("gpui-kit").KeyEvent} e @param {Context} cx @returns {boolean} */
  key(e, cx) {
    // What is typed in a row belongs to its field.
    if (this.fields?.active()) return false;
    const held = this.lists().find(list => list.hand?.on), { keystroke } = e;
    if (held) { if (keystroke === "escape") held.letGo(false, cx); return true; }
    if (this.first(e, cx)) { cx.notify(); return true; }
    const was = this.keyboard;
    // Before: Escape puts it out again.
    this.keyboard = true;
    const done = this.step(keystroke, Boolean(e.is_held), cx);
    if (done) cx.notify(); else this.keyboard = was;
    return done;
  }

  /** @param {string} keystroke @param {boolean} again held down @param {Context} cx */
  step(keystroke, again, cx) {
    const now = this.now(), all = this.stops(), i = now ? all.findIndex(stop => stop.list === now.list && stop.key === now.item.key) : -1;
    const own = now?.item.keys;
    if (now && own && Object.hasOwn(own, keystroke)) { if (!again) now.list.run(own[keystroke], cx); return true; }
    const moves = { up: i < 0 ? all.length - 1 : i - 1, down: i + 1, home: 0, end: all.length - 1, pageup: Math.max(0, i - 10), pagedown: Math.min(all.length - 1, i + 10) };
    if (Object.hasOwn(moves, keystroke)) {
      const to = all[moves[/** @type {keyof typeof moves} */ (keystroke)]];
      if (to) this.go(to);
      return true;
    }
    if (keystroke === "escape") { this.keyboard = false; this.leave(cx); return true; }
    if (!now || i < 0) return false;
    const { list, item } = now;
    // The first arrow only shows where the keyboard is.
    if (keystroke === "enter") { if (!again && item.act) list.run(item.act, cx); return Boolean(item.act); }
    if (isBlock(item)) return false;
    if (keystroke === "alt-up" || keystroke === "alt-down") return this.shift(keystroke === "alt-up" ? -1 : 1, cx);
    if (keystroke === "menu" || keystroke === "shift-f10") { list.menu(cx, item.key, true); return Boolean(item.menu); }
    if (keystroke === "space" && item.check !== undefined && item.act) { if (!again) list.run(item.act, cx); return true; }
    if (keystroke === "left" || keystroke === "right") {
      if (item.seg) { const { seg } = item, value = beside(seg, keystroke === "left" ? -1 : 1); if (value !== null) list.run(cx => seg.set(value, cx), cx); return true; }
      if (item.unfold && Boolean(item.open) === (keystroke === "left")) { list.run(item.unfold, cx); return true; }
      return Boolean(item.unfold);
    }
    return false;
  }

  /** Alt and an arrow. @param {-1 | 1} by @param {Context} cx */
  shift(by, cx) {
    const now = this.now();
    if (!now || isBlock(now.item) || !now.item.move || this.fields?.active()) return false;
    const { move } = now.item;
    now.list.run(cx => move(by, cx), cx);
    now.list.reveal(now.item.key);
    this.keyboard = true;
    cx.notify();
    return true;
  }

  /** The pointer came or went. @param {boolean} inside @param {Context} cx */
  over(inside, cx) { if (inside !== this.inside) { this.inside = inside; cx.notify(); } }

  /** The view is drawn anew: shown again, or moved to another half. A pointer that rests there says nothing. @param {Context} cx */
  shown(cx) {
    this.fields?.moved();
    // Its size is told right after.
    cx.timer.after(0, cx => {
      const { box } = this, pointer = globalThis.window?.mouse_position?.();
      // Of another size, it isn't where it was.
      const same = box && Math.abs(box.width / zoom() - this.width) < 1 && Math.abs(box.height / zoom() - this.height) < 1;
      this.over(Boolean(same && pointer && within(pointer, box)), cx);
    });
  }

  /**
   * Makes `el` the root of the view: focus, keys, size. It gives it its id. Call it last in render().
   * @param {El} el @returns {El}
   */
  attach(el) {
    for (const list of this.lists()) list.nav = this;
    const wait = unbound();
    const root = onSize(el.id("kanade-root"), (size, cx) => { if (size.width !== this.width || size.height !== this.height) { this.width = size.width; this.height = size.height; cx.notify(); } })
      .track_focus(this.handle).key_context(LIST)
      .on_key_down((e, cx) => { if (this.key(e, cx)) cx.stop_propagation(); })
      .on_action(ACTION.up, (_e, cx) => { this.shift(-1, cx); }).on_action(ACTION.down, (_e, cx) => { this.shift(1, cx); })
      .on_action(ACTION.rename, (_e, cx) => { if (!this.fields?.active() && this.step("f2", false, cx)) { this.keyboard = true; cx.notify(); } })
      .on_hover((inside, cx) => this.over(inside, cx))
      .on_mouse_down_out((e, cx) => { this.left = true; this.box = boxOf(e) ?? this.box; if (this.keyboard) { this.keyboard = false; cx.notify(); } })
      .child(afterLayout("kanade-shown", cx => this.shown(cx)));
    // Once a key was pressed, Herdr doesn't say that the pointer leaves: while it is here, its moves are watched.
    if (this.inside) root.on_window_mouse_move((e, cx) => { this.box = boxOf(e); if (this.box && !within(e.position, this.box)) this.over(false, cx); });
    return wait ? root.child(afterLayout(wait, bindKeys)) : root;
  }
}
