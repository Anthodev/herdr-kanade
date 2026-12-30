// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Writing in place. The text lives here, outside of what is drawn: any number of drawings change nothing to it,
// nor to its cursor, nor to who has the keyboard. One field at a time for a view.
import { div } from "gpui-kit";
import { Input, InputState, Textarea, TextareaState } from "gpui-base";
import { UNSEEN } from "./color.js";
import { ACTION, TEXT } from "./keys.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").NativeElement} El @typedef {import("gpui-kit").Context} Context */
/**
 * @typedef {object} Writing
 * @property {(text: string | null, stay: boolean, cx: Context) => void} save null: given up. `stay`: with Enter, the next one can follow
 * @property {(text: string, cx: Context) => void} [typed]
 * @property {(cx: Context) => void} [back] Backspace in an empty field
 */
/** @typedef {{ id: string, multi: boolean, on: Writing, state: import("gpui-base").InputState | import("gpui-base").TextareaState }} Field */

const ROWS = 5000, CARET = 10;
// The rest of a click, when it is what took the keyboard: nothing may move between its press and its release.
const CLICK = 400;
/** ms between the keyboard lost and the view drawn elsewhere, when that is why. */
const MOVED = 250;

export class Fields {
  constructor() {
    /** @type {Field | null} */ this.field = null;
    /** Enter was pressed and the field is still wanted: List then gives it its next value. */ this.sent = false;
    this.leaving = 0; this.turn = 0;
    /** Set by Nav: told when the keyboard goes elsewhere, so that nobody takes it back. @type {import("./nav.js").Nav | null} */ this.nav = null;
    /** When the keyboard was lost, and when the view was last drawn anew. */ this.lost = 0; this.anew = 0;
  }

  /** The field being written in, or null. */
  active() { return this.field?.id ?? null; }
  /** @param {string} id */
  value(id) { return this.field?.id === id ? this.field.state.value() : ""; }

  /**
   * Opens a field, takes the keyboard and selects its text. Not from render().
   * @param {Context} cx @param {string} id @param {{ value?: string, hint?: string, multi?: boolean }} o @param {Writing} on
   */
  begin(cx, id, { value = "", hint = "", multi = false }, on) {
    if (this.field) this.finish(cx, false);
    const state = multi ? TextareaState.new({ value, placeholder: hint }) : InputState.new({ value, placeholder: hint });
    if (multi) /** @type {import("gpui-base").TextareaState} */ (state).set_auto_grow(1, ROWS);
    const field = this.field = { id, multi, on, state };
    this.sent = false; this.leaving = 0;
    if (this.nav) this.nav.left = false;
    state.on("change", (_e, cx) => { field.on.typed?.(state.value(), cx); cx.notify(); });
    state.on("submit", (_e, cx) => { if (!multi) { this.sent = true; field.on.save(state.value(), true, cx); cx.notify(); } });
    state.on("focus", () => { this.leaving = 0; if (this.nav) this.nav.left = false; });
    state.on("blur", (_e, cx) => this.left(field, cx));
    state.focus();
    state.set_selected_range(multi ? { start: value.length, end: value.length } : { start: 0, end: value.length });
    cx.notify();
  }

  /** The keyboard went elsewhere: what is written is kept, once the click is over. @param {Field} field @param {Context} cx */
  left(field, cx) {
    // The whole window lost it: it comes back here.
    if (this.field !== field || globalThis.window?.is_window_active?.() === false) return;
    const turn = this.leaving = ++this.turn;
    this.lost = Date.now();
    if (this.nav) this.nav.left = true;
    cx.timer.after(CLICK, cx => { if (this.leaving === turn) this.finish(cx, false); });
    if (this.lost - this.anew < MOVED) cx.timer.after(0, () => this.resume());
  }
  /** Nav says so: the view is drawn anew, in the other half maybe. The field lost the keyboard and nobody took it: it goes on. */
  moved() {
    this.anew = Date.now();
    if (this.anew - this.lost < MOVED) this.resume();
  }
  resume() { if (this.field && this.leaving) this.field.state.focus(); }

  /** Saves and closes. @param {Context} cx @param {boolean} stay */
  finish(cx, stay) {
    const field = this.field;
    if (!field) return;
    const text = field.state.value();
    this.end(field.id);
    field.on.save(text, stay, cx);
    cx.notify();
  }

  /** Closes without saving. @param {string} id */
  end(id) {
    if (this.field?.id !== id) return;
    const { state } = this.field;
    this.field = null; this.leaving = 0; this.sent = false;
    state.release();
  }

  /** Another text, the cursor at its end. @param {string} id @param {string} text */
  set(id, text) {
    if (this.field?.id !== id) return;
    this.sent = false;
    if (this.field.state.value() !== text) this.field.state.set_value(text);
  }

  /** Puts a mark on both sides of the selection, or takes it off: `**`, a backquote. @param {string} id @param {string} mark */
  wrap(id, mark) {
    if (this.field?.id !== id) return;
    const { state } = this.field, { start, end } = state.selected_range(), edit = wrapped(state.value(), start, end, mark);
    state.set_selected_range({ start: edit.from, end: edit.to });
    state.replace(edit.text);
    state.set_selected_range({ start: edit.start, end: edit.end });
  }

  /** The field itself, where the text stood. @param {string} id @param {{ width: number, size: number, line: number, label?: string, ink?: import("./color.js").Color }} o @returns {El} */
  element(id, { width, size, line, label = "", ink = palette().foreground }) {
    const field = this.field;
    if (field?.id !== id) return div();
    const box = div().id(`${id}/field`).relative().w(width).accessibility_label(label)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_window_mouse_up("left", (_e, cx) => { if (this.leaving) { const turn = this.leaving; cx.timer.after(30, cx => { if (this.leaving === turn) this.finish(cx, false); }); } })
      .on_key_down((e, cx) => {
        if (e.key === "escape") { cx.stop_propagation(); if (field.multi) this.finish(cx, false); else { this.end(id); field.on.save(null, false, cx); } cx.notify(); }
        else if (e.key === "backspace" && field.on.back && !field.state.value()) { cx.stop_propagation(); field.on.back(cx); cx.notify(); }
      });
    if (!field.multi) return box.h(line).child(Input.new(/** @type {any} */ (field.state)).w_full().h(line).p(0).border(0).rounded(0).bg(UNSEEN).text_size(size).line_height(`${line}px`).text_color(ink));
    return box.key_context(TEXT).on_action(ACTION.bold, () => this.wrap(id, "**")).on_action(ACTION.code, () => this.wrap(id, "`"))
      // It keeps room at its right for the cursor: without as much more, it would wrap sooner than the text at rest.
      .child(div().mr(-CARET).child(Textarea.new(/** @type {any} */ (field.state)).w_full().p(0).border(0).rounded(0).bg(UNSEEN).text_size(size).line_height(`${line}px`).text_color(ink)));
  }
}

/** The edit that marks or unmarks a selection: replace [from, to) by text, then select [start, end). Pure. @param {string} value @param {number} start @param {number} end @param {string} mark */
export function wrapped(value, start, end, mark) {
  const n = mark.length, inside = value.slice(start, end);
  if (value.slice(start - n, start) === mark && value.slice(end, end + n) === mark) return { from: start - n, to: end + n, text: inside, start: start - n, end: end - n };
  return { from: start, to: end, text: mark + inside + mark, start: start + n, end: end + n };
}
