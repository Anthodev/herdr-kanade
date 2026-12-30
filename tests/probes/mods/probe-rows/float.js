// S4: a menu drawn by the mod itself, in a Popup of gpui-base, over whatever is beside its block.
// The same file is copied in probe-rows, as lib/ will be.
import { View, div } from "gpui-kit";
import { Popup } from "gpui-base";
import { layoutOptions, theme } from "herdr";

const FADE = 150;
const log = (/** @type {string} */ what) => console.log(`PROBE ${Date.now()} float ${what}`);

/** The menu's own view: moving in it redraws it, not the column that opened it. */
class Menu extends View {
  init(props, cx) { this.owner = props.owner; this.at = 0; this.seen = false; this.handle = cx.focus_handle(); }
  key(e, cx) {
    log(`key ${e.keystroke}`);
    const n = this.owner.rows.length;
    if (e.keystroke === "down") this.at = (this.at + 1) % n;
    else if (e.keystroke === "up") this.at = (this.at + n - 1) % n;
    else if (e.keystroke === "enter") { this.owner.pick(this.at, cx); }
    else if (e.keystroke === "escape") this.owner.close(cx, "escape");
    cx.stop_propagation(); cx.notify();
  }
  render(_cx) {
    const t = theme(), o = this.owner, on = this.seen && !o.closing;
    const plate = div().id("plate").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .relative().w(288).p(6).rounded(10).bg(t.popover).shadow_lg().opacity(on ? 1 : 0)
      .on_mouse_down_out((_e, cx) => o.close(cx, "press outside"))
      .child(div().id("born").absolute().size(0).on_size_change((_s, cx) => { this.seen = true; this.handle.focus(); cx.notify(); }));
    if (layoutOptions().motion !== false) plate.transition("opacity", { duration: FADE, easing: "ease-out" });
    return plate.children(o.rows.map((name, i) => div().id(`m${i}`).h(30).px(12).rounded(6).flex().items_center().text_size(13)
      .text_color(i === this.at ? t.foreground : t.muted).bg(i === this.at ? t.raised : "#00000000").child(name)
      .on_mouse_move((_e, cx) => { if (this.at !== i) { this.at = i; cx.notify(); } })
      .on_click((_e, cx) => o.pick(i, cx))));
  }
}

/** One menu at a time for a mod. `give(cx)`: who gets the keyboard back. */
export class Floats {
  constructor(/** @type {(cx: any) => void} */ give) { this.give = give; this.rows = []; this.id = null; this.closing = false; }
  open(cx, id, rows, at) {
    // The press that closes the menu is also the start of a click on the button that opened it.
    if (this.closed?.id === id && Date.now() - this.closed.when < 300 && !at) { log("same press, stays closed"); return; }
    this.id = id; this.rows = rows; this.at = at; this.closing = false; this.view = cx.new(Menu, { owner: this }); log(`open ${id}`); cx.notify();
  }
  pick(i, cx) { log(`pick ${this.rows[i]}`); this.close(cx, "pick"); }
  close(cx, why) {
    if (!this.id || this.closing) return;
    log(`close: ${why}`); this.closing = true; this.closed = { id: this.id, when: Date.now() };
    // A press elsewhere chose who has the keyboard; else it goes back.
    if (why !== "press outside") this.give(cx);
    const view = this.view;
    cx.timer.after(FADE, cx => { if (this.view === view) { this.id = null; this.view = null; this.redraw?.(cx); } });
    this.redraw?.(cx);
  }
  /** To put inside the element that opens it. */
  slot(id, anchor = "top_left") {
    if (this.id !== id) return div();
    const pop = Popup.new(`pop-${id}`, div()).absolute().size(1).anchor(anchor).content(div().pt(4).child(this.view));
    return this.at ? pop.left(this.at.x).top(this.at.y) : anchor.endsWith("right") ? pop.right(0).bottom(0) : pop.left(0).bottom(0);
  }
}
