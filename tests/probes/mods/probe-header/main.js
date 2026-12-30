// S6: a pane's header, 36 px, on the pane's own background. S4: its menu, over the terminal.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, props, run, theme } from "herdr";
import { Floats } from "./float.js";
export default class Header extends View {
  init(_p, _cx) {
    this.floats = new Floats(() => run("pane.focus", { pane: props().pane }));
    this.floats.redraw = cx => cx.notify();
  }
  render() {
    const t = theme(), me = props(), p = panes().find(x => x.pane === me.pane);
    return h_flex().size_full().bg(t.background).pl(12).pr(12).gap(10).items_center().text_size(13)
      .child(div().w(3).h(p?.status === "working" ? 10 : 22).rounded(2).bg(p?.status ? t[p.status] ?? t.input : t.background))
      .child(div().text_color(p?.focused ? t.foreground : t.muted).font_medium().child(p?.program.name ?? "?"))
      .child(div().flex_1().truncate().text_size(12).text_color(t.dim).child(p?.branch ?? ""))
      .child(div().id("menu").relative().size(24).rounded(6).flex().items_center().justify_center().text_color(t.muted).hover(s => s.bg(t.raised)).child("⋯")
        .on_click((_e, cx) => this.floats.open(cx, "menu", ["Split right", "Split down", "Full screen", "Rename", "Close"]))
        .child(this.floats.slot("menu", "top_right")));
  }
}
