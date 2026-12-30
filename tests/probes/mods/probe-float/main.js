// S7: a window with no height of its own: does it follow what it holds? 20 px of room around the
// sheet for its shadow. S8 is read here too: a colour of ours, named in the theme file only.
import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { closeOverlay, nextCommand, props, theme } from "herdr";

const log = (/** @type {string} */ what) => console.log(`PROBE ${Date.now()} window ${what}`);
export default class Window extends View {
  init(_p, cx) {
    this.rows = 5;
    cx.spawn(async cx => {
      for (;;) {
        const [c, v] = (await nextCommand()).split("-");
        if (c === "rows") this.rows = Number(v);
        else if (c === "close") closeOverlay(props()?.overlay);
        else if (c === "slide") this.slide = !this.slide;
        cx.notify();
      }
    });
  }
  render(_cx) {
    // Herdr limits a dialog and a popup to the window, but not a window, and a mod can't read the
    // height itself: the one that opens this passes it (`room`), taken from a block as high as it.
    const { room = 0 } = props() ?? {}, most = room ? Math.max(90, room - 40 - 50) : Infinity;
    const t = theme(), list = div().id("list").h(Math.min(most, this.rows * 30));
    if (this.rows * 30 > most) list.overflow_y_scrollbar(); else list.overflow_hidden();
    if (this.slide) list.transition("height", { duration: 200, easing: "ease-out" });
    return div().p(20).w(560).id("root").on_size_change(s => log(`size ${s.width}x${s.height} rows=${this.rows} tint=${theme().tint} popover_hover=${theme().popover_hover}`))
      .child(v_flex().w_full().p(10).rounded(10).bg(t.popover).shadow_lg()
        .child(div().h(30).flex_none().text_size(13).text_color(t.foreground).child("Settings"))
        .child(list.children(Array.from({ length: this.rows }, (_, i) => div().h(30).flex_none().pl(10).text_size(13).text_color(t.muted).bg(i % 2 ? t.popover_hover ?? t.raised : t.popover).child(`Option ${i + 1}`)))));
  }
}
