// Rows at computed places, for S1. A row is born closed at the foot of the one before it, opens
// once that has been laid out, and a row that goes closes before it is dropped.
import { div } from "gpui-kit";
import { layoutOptions } from "herdr";

export const SLIDE = 200, FADE = 150, GONE = 260;
export const moving = () => layoutOptions().motion !== false;
const ease = (/** @type {number} */ duration) => ({ duration, easing: "ease-out" });
export const slide = (/** @type {any} */ el, /** @type {string[]} */ ...props) => moving() ? props.reduce((e, p) => e.transition(p, ease(SLIDE)), el) : el;
export const fade = (/** @type {any} */ el) => moving() ? el.transition("opacity", ease(FADE)) : el;

/** An unseen child: `fn` runs once, after the first layout that has it. A new id runs it again.
 *  @param {string} id @param {(cx: any) => void} fn */
export const afterLayout = (id, fn) => div().id(id).absolute().top(0).left(0).size(0).on_size_change((_s, cx) => fn(cx));

/** @typedef {{ key: string, h: number, [k: string]: any }} Item */
/** @typedef {{ item: Item, y: number, h: number, on: boolean, until?: number }} Slot */

export class List {
  constructor(/** @type {string} */ id) { this.id = id; this.gen = 0; this.first = true; this.height = 0; /** @type {Map<string, Slot>} */ this.slots = new Map(); }

  /** @param {Item[]} items */
  set(items) {
    const now = Date.now(), next = new Map(), still = this.first || !moving();
    let y = 0, born = false, foot = 0;
    for (const item of items) {
      const old = this.slots.get(item.key), back = old && old.until === undefined;
      if (old || still) { foot = y + item.h; next.set(item.key, { item, y, h: item.h, on: back ? old.on : true }); }
      // At the foot of the last row already there: several new rows open from the same line.
      else { next.set(item.key, { item, y, h: item.h, on: false, foot }); born = true; }
      y += item.h;
    }
    // A row that goes closes where the rows around it close up.
    if (!still) for (const [key, s] of this.slots) if (!next.has(key) && !(s.until < now)) {
      const before = this.order?.slice(0, this.order.indexOf(key)).reverse().find(k => next.has(k) && items.some(i => i.key === k));
      const at = before ? next.get(before) : null;
      next.set(key, { ...s, y: at ? at.y + at.h : 0, on: false, until: s.until ?? now + GONE, gone: true });
    }
    this.slots = next; this.order = items.map(i => i.key); this.height = y; this.first = false;
    if (born) this.gen++;
    this.born = born;
  }

  /** @param {any} cx @param {(item: Item, slot: any) => any} row @param {(what: string) => void} log */
  draw(cx, row, log) {
    const leaving = [...this.slots.values()].some(s => s.gone);
    // One wait for all that goes, not one for each redraw.
    if (leaving && !this.sweep) {
      this.sweep = true;
      cx.timer.after(GONE + 20, cx => { this.sweep = false; log("sweep"); cx.notify(); });
    }
    const gen = this.gen;
    return div().id(this.id).relative().w_full().h(this.height)
      .children([...this.slots.values()].map(s => slide(fade(
        div().id(`${this.id}/${s.item.key}`).absolute().left(0).right(0).overflow_hidden()
          .top(s.on || s.gone ? s.y : s.foot).h(s.on ? s.h : 0).opacity(s.on ? 1 : 0)), "top", "height").child(row(s.item, s))))
      .when(this.born, el => el.child(afterLayout(`${this.id}/born-${gen}`, cx => {
        log(`opened gen=${gen}`);
        for (const s of this.slots.values()) if (!s.gone) s.on = true;
        this.born = false; cx.notify();
      })));
  }
}
