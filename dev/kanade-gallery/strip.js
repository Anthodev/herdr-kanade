// The strip of the right column, and the first half of a change of page.
import { v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { checking } from "herdr";
import { commands } from "./bus.js";
import { Floats, tool } from "./float.js";
import { List } from "./list.js";
import { Nav } from "./nav.js";
import { Pages } from "./page.js";
import { plates } from "./segment.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";

const PAGES = [{ key: "rows", icon: "blocks", label: "Rows" }, { key: "notes", icon: "notebook-pen", label: "Notes", state: /** @type {const} */ ("late") }];

export class Strip {
  /** @param {import("gpui-kit").AsyncContext} cx */
  constructor(cx) {
    this.floats = new Floats(cx); this.title = new List({ id: "title", floats: this.floats });
    this.nav = new Nav(cx, () => [this.title], { floats: this.floats, width: 320 });
    this.pages = new Pages({ stack: "gallery-stack" });
    commands(cx, { rows: cx => this.go("rows", cx), notes: cx => this.go("notes", cx) });
  }
  /** @param {string} id @param {any} cx */
  go(id, cx) {
    const at = (/** @type {string | null} */ key) => PAGES.findIndex(page => page.key === key);
    console.log(`GALLERY ${Date.now()} strip go ${id}`);
    this.pages.go(id, at(id) > at(this.pages.now()) ? 1 : -1, cx);
  }
  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const s = sizes(), p = palette(), on = checking() ? "rows" : this.pages.now() ?? "rows", page = PAGES.find(x => x.key === on) ?? PAGES[0];
    this.title.set([{ key: "title", name: page.label, icon: page.icon, head: true, ink: "front" }]);
    return this.nav.attach(v_flex().relative().size_full().bg(p.chrome).pt(11)
      .child(this.title.draw(cx, { width: this.nav.width }))
      .child(div().mt(6).ml(10).child(plates({ id: "strip", label: "Mods", items: PAGES.map(({ label, ...x }) => ({ ...x, title: label, state: x.key === on ? null : x.state ?? null })), on, low: "none", pick: (key, _e, cx) => this.go(key, cx), floats: this.floats,
        menu: key => ({ label: key, rows: m => [{ key: "below", icon: "panel-bottom", name: "Show below", act: m.go(() => {}) }, { key: "hide", icon: "eye-off", name: "Hide", act: m.go(() => {}) }] }) })))
      .child(div().absolute().right(14).top(11 + s.row + 7).child(tool({ id: "mods", icon: "ellipsis", name: "Mods", floats: this.floats, align: "right", act: cx => this.floats.open(cx, "mods", { label: "Mods", width: s.float.mods, rows: m => Array.from({ length: 40 }, (_, i) => ({ key: `m${i}`, name: `A mod, number ${i + 1}`, icon: "puzzle", detail: i % 3 ? "On" : "Off", act: m.go(() => {}) })) }) }))));
  }
}
