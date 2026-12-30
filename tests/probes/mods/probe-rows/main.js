// S1 (a row is born, slides, goes), S2 (80 full rows), S5 (two layers that trade places under the pointer).
import { View, div, svg } from "gpui-kit";
import { focused, nextCommand, openOverlay, run, theme } from "herdr";
import { Floats } from "./float.js";
import { List, fade, moving, slide } from "./list.js";

const STATES = [null, "working", "blocked", "done", "chosen"], H = { working: 10, blocked: 28, done: 22, chosen: 22 };
const NAMES = ["review", "tests", "Right column", "build", "psql", "Fix the login form", "main.js", "notes"];
const log = (/** @type {string} */ what) => console.log(`PROBE ${Date.now()} rows ${what}`);
const icon = (/** @type {string} */ name, /** @type {number} */ size) => svg(`mods/probe-rows/${name}.svg`).size(size).flex_none();

// `tint` is ours, not a role of Herdr's: another theme, and `herdr-app check`, have none.
/** The mark that breathes, in a view of its own: does its loop still draw the whole list again? */
class Breath extends View {
  render() { return div().id("breath").w(3).h(10).rounded(2).bg(theme().working).loop("opacity", { from: 1, to: .38, period: 5600 }); }
}

export default class Rows extends View {
  init(_p, cx) {
    this.floats = new Floats(() => { const p = focused()?.pane; if (p) run("pane.focus", { pane: p }); });
    this.floats.redraw = cx => cx.notify();
    this.list = new List("rows"); this.count = 8; this.next = 100; this.sel = "k2"; this.layers = 4; this.mark = false; this.open = {};
    this.keys = Array.from({ length: this.count }, (_, i) => `k${i}`);
    cx.spawn(async cx => {
      for (;;) {
        const [c, v] = (await nextCommand()).split("-");
        log(`command ${c} ${v ?? ""}`);
        if (c === "n") { this.count = Number(v); this.keys = Array.from({ length: this.count }, (_, i) => `k${i}`); this.list = new List(`rows${++this.next}`); }
        else if (c === "add") { this.new = `k${++this.next}`; this.keys.splice(3, 0, this.new); }
        else if (c === "three") this.keys.splice(3, 0, `k${++this.next}`, `k${++this.next}`, `k${++this.next}`);
        else if (c === "del") { this.new = this.keys[3]; this.keys.splice(3, 1); }
        else if (c === "sel") this.sel = this.keys[Number(v)];
        else if (c === "turn") this.keys.push(this.keys.shift());
        else if (c === "layers") this.layers = Number(v);
        else if (c === "mark") this.mark = !this.mark;
        else if (c === "nest") { this.nest = this.nest ? null : new Map(this.keys.map(k => [k, cx.new(Breath)])); }
        else if (c === "calm") this.calm = !this.calm;
        // S7: `window-0` centred, `window-560` with its top at 560 px.
        else if (c === "window") openOverlay({ mod: "probe-float", kind: "window", key: `probe${v}`, frame: "none", width: 560, props: { room: this.tall - Number(v) }, ...(Number(v) ? { at: { x: 440, y: Number(v) } } : {}) });
        else if (c === "state") this.shift = (this.shift ?? 0) + 1;
        cx.notify();
      }
    });
  }

  /** The vertical mark: every colour is always there, one is seen. */
  bar(t, id, state) {
    const h = H[state] ?? 0, layers = this.layers === 4 ? ["working", "blocked", "done", "accent"] : [state === "chosen" ? "accent" : state].filter(Boolean);
    const shape = div().id(`${id}-bar`).absolute().left(4).top((30 - h) / 2).w(state === "blocked" ? 5 : 3).h(h);
    const body = moving() ? ["top", "height", "width"].reduce((e, p) => e.transition(p, { duration: 240, easing: "ease-out" }), shape) : shape;
    return body.child(div().id(`${id}-breath`).relative().size_full()
      .when(state === "working" && moving() && !this.calm && !this.nest, el => el.loop("opacity", { from: 1, to: .38, period: 5600 }))
      .children(layers.map(l => fade(div().id(`${id}-${l}`).absolute().inset_0().rounded(2).bg(t[l]).opacity((state === "chosen" ? "accent" : state) === l ? 1 : 0)))));
  }

  row(t, item) {
    const id = item.key, n = Number(id.slice(1)), state = STATES[(n + (this.shift ?? 0)) % 5], front = id === this.sel, quiet = "#00000000";
    const act = (name, x) => div().id(`${id}-${name}`).absolute().right(x).top(2).size(26).rounded(6).flex().items_center().justify_center().cursor_pointer()
      .hover(s => s.bg(t.raised)).child(icon(name, 14).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); log(`click ${name} ${id}`); });
    return div().id(`${id}-row`).relative().w_full().h(30)
      .when(state === "blocked", el => el.child(div().absolute().inset_0().bg(t.tint ?? t.raised)))
      .child(div().id(`${id}-hit`).absolute().left(12).right(12).top(0).bottom(0).rounded(6).cursor_pointer()
        .hover(s => s.bg(front ? quiet : t.hover)).on_click(() => log(`click row ${id}`))
        .on_mouse_down("right", (e, cx) => { this.menuOf = id; this.floats.open(cx, "row", ["New tab", "Rename", "Close"], e.local_position); })
        .when(this.menuOf === id, el => el.child(this.floats.slot("row"))))
      // A: what the row says at rest. B: what it offers. Both as large as the row, neither stops the pointer.
      .child(div().id(`${id}-a`).absolute().inset_0().hover(s => s.opacity(0))
        .child(div().absolute().left(20).top(7).size(16).rounded(4).border(1.75).border_color(front ? t.foreground : t.muted))
        .child(div().absolute().right(20).top(5).text_size(12).line_height("20px").text_color(front ? t.muted : t.dim).child(`${(n * 7) % 60 + 1} min`)))
      .child(div().id(`${id}-b`).absolute().inset_0().opacity(0).hover(s => s.opacity(1))
        .child(div().id(`${id}-fold`).absolute().left(15).top(2).size(26).flex().items_center().justify_center().cursor_pointer()
          .child(icon("chevron", 16).text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); log(`click chevron ${id}`); }))
        .child(act("plus", 42)).child(act("cross", 14)))
      .child(div().absolute().left(46).right(74).top(5).truncate().text_size(13).line_height("20px").text_color(front ? t.foreground : t.muted).child(`${NAMES[n % 8]} ${n}`))
      .child(this.nest?.has(id) && state === "working" ? div().absolute().left(4).top(10).child(this.nest.get(id)) : this.bar(t, id, state))
      .when(n % 3 === 0, el => el.child(div().absolute().left(46).right(20).bottom(1).h(2).bg(t.border)
        .child(slide(div().id(`${id}-gauge`).absolute().left(0).top(0).h(2).w(40 + (n * 13) % 150).bg(t.muted), "width"))))
      // For captures: the watched row and the one under it, in colours found nowhere else.
      .when(this.mark && id === this.new, el => el.child(div().absolute().right(0).top(0).bottom(0).w(4).bg("#ff00ff")))
      .when(this.mark && id === "k3", el => el.child(div().absolute().right(0).top(0).bottom(0).w(4).bg("#00ffff")));
  }

  render(cx) {
    const t = theme(), l = this.list;
    l.set(this.keys.map(key => ({ key, h: 30 })));
    const at = Math.max(0, this.keys.indexOf(this.sel)) * 30;
    return div().id("side").on_size_change(s => { this.tall = s.height; }).size_full().bg(t.chrome).overflow_y_scroll().child(div().relative().w_full().h(l.height).mt(44)
      .child(slide(div().id("sel").absolute().left(12).right(12).top(at).h(30).rounded(6).bg(t.selected), "top"))
      .child(l.draw(cx, item => this.row(t, item), log)));
  }
}
