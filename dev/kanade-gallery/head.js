// A pane's header: a list of one row, on the terminal's own ground.
import { div } from "gpui-kit";
import { panes, props, run } from "herdr";
import { stateOf } from "./bar.js";
import { Floats, tool } from "./float.js";
import { List } from "./list.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";
import { names } from "./names.js";
import { Nav } from "./nav.js";

export class Head {
  /** @param {import("gpui-kit").AsyncContext} cx */
  constructor(cx) {
    this.floats = new Floats(cx); this.list = new List({ id: "head", zone: "sheet", floats: this.floats });
    this.nav = new Nav(cx, () => [this.list], { floats: this.floats, width: 400, leave: () => this.back() });
  }
  back() { run("pane.focus", { pane: props()?.pane }); }
  /** @returns {import("./float.js").MenuSpec} */
  menu() {
    const { pane } = props() ?? {}, act = (/** @type {string} */ name, /** @type {any} */ args = {}) => () => { run(name, { pane, ...args }); };
    return { label: "Pane", rows: m => [
      { key: "right", icon: "columns-2", name: "Split right", detail: "Ctrl Shift O", act: m.go(act("pane.split", { direction: "right" })) },
      { key: "down", icon: "rows-2", name: "Split down", detail: "Ctrl Shift E", act: m.go(act("pane.split", { direction: "down" })) },
      { key: "zoom", icon: "maximize-2", name: "Fill the space", act: m.go(act("pane.zoom")) },
      { key: "close", gap: 8, icon: "x", name: "Close", act: m.go(act("pane.close")) }] };
  }
  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const s = sizes(), p = palette(), pane = panes().find(x => x.pane === props()?.pane), { nav } = this;
    this.list.set([{ key: "pane", h: s.head, icon: pane?.program ?? "terminal", name: names("label", pane?.name ?? pane?.program?.name ?? "Terminal", pane?.program?.name), head: true, ink: pane?.focused ? "front" : "rest", front: pane?.focused, state: stateOf(pane?.status),
      detail: pane?.branch ? names("branch", pane.branch) : "", end: 28, gauge: pane?.program?.agent ? { value: 62, limit: 80 } : null, menu: () => this.menu(), act: () => this.back() }]);
    return nav.attach(div().relative().size_full().bg(p.background).child(this.list.draw(cx, { width: nav.width, here: pane?.focused }))
      .child(div().absolute().right(10).top((s.head - s.act) / 2).child(tool({ id: "more", icon: "ellipsis", name: "Pane menu", size: s.act, zone: "sheet", floats: this.floats, align: "right", act: cx => this.floats.open(cx, "more", this.menu()) }))));
  }
}
