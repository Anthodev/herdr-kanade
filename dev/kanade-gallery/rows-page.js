// A page of the right column: the rows of the settings (in a panel that floats), code that unfolds, a calendar.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { Arms } from "./arm.js";
import { Floats, button } from "./float.js";
import { List } from "./list.js";
import { Nav } from "./nav.js";
import { OPTIONS, SECTIONS, idle, option, said, setOption } from "./options.js";
import { Page } from "./page.js";
import { plates } from "./segment.js";
import { codeFont, sizes } from "./sizes.js";
import { palette } from "./theme.js";
import { icon } from "./icon.js";

const CODE = [" const rows = [];", "+for (const item of items) {", "+  rows.push(draw(item)); // a long line that has to be cut at the edge", "-rows.push(items.map(draw));", " return rows;"];
/** @typedef {import("gpui-kit").Context} Context @typedef {import("./list.js").Item} Item */

/** Code under its row: additions and removals keep their shape in grey. @param {string} key @param {string[]} lines @returns {Item} */
export function codeBlock(key, lines) {
  const s = sizes(), f = codeFont(), p = palette();
  return { key, h: lines.length * s.line + 12, draw: width => v_flex().w_full().pt(4).font_family(f.family).text_size(f.size).line_height(`${f.line}px`).children(lines.map(text => {
    const kind = text[0], line = div().relative().h(f.line).ml(s.x.name).w(width - s.x.name - s.x.end).child(div().truncate().text_color(kind === "+" ? p.foreground : kind === "-" ? p.dim : p.muted).when(kind === "-", el => el.line_through()).child(text.slice(1) || " "));
    if (kind === "+") line.child(div().absolute().left(-12).top(0).w(3).h(f.line).bg(p.done));
    if (kind === "-") line.child(div().absolute().left(-12).top(6).w(3).h(8).rounded(2).bg(p.blocked));
    return line;
  })) };
}

export class Page1 {
  /** @param {import("gpui-kit").AsyncContext} cx */
  constructor(cx) {
    this.floats = new Floats(cx); this.arms = new Arms(); this.page = new Page("rows");
    this.list = new List({ id: "rows", floats: this.floats }); this.panel = new List({ id: "panel", zone: "float", run: f => this.floats.call(f) });
    this.nav = new Nav(cx, () => [this.list], { floats: this.floats, width: 320 });
    this.section = "look"; this.day = 12;
    /** @type {Record<string, boolean>} */ this.open = { code: true };
  }

  /** @param {string} section @returns {Item[]} */
  settings(section) {
    return SECTIONS[section].keys.flatMap(key => {
      if (!Object.hasOwn(OPTIONS, key)) return [/** @type {Item} */ ({ key, name: key, icon: "blocks", detail: "elsewhere", aside: true, act: () => {} })];
      const k = /** @type {import("./options.js").OptionKey} */ (key), o = /** @type {any} */ (OPTIONS[k]), value = option(k), why = idle(k, { quick: false }), set = (/** @type {any} */ v) => { setOption(k, v); };
      const acts = value === o.default || why ? [] : [{ id: "back", icon: "rotate-ccw", name: "Back to default", act: () => set(o.default) }];
      const row = { key, name: o.label, icon: o.icon, desc: why || o.description, ink: /** @type {"low" | "rest"} */ (why ? "low" : "rest"), acts, aside: true };
      if (o.kind === "switch") return [/** @type {Item} */ ({ ...row, detail: said(k), check: value, act: () => set(!value) })];
      if (o.choices.length < 5) return [/** @type {Item} */ ({ ...row, act: () => {}, seg: { value, choices: o.choices.map((/** @type {any} */ c) => [c.value, c.label]), off: Boolean(why), set } })];
      return [/** @type {Item} */ ({ ...row, detail: said(k), unfold: cx => { this.open[k] = !this.open[k]; cx.notify(); }, act: cx => { this.open[k] = !this.open[k]; cx.notify(); }, open: Boolean(this.open[k]) }),
        ...(this.open[k] ? o.choices.map((/** @type {any} */ c) => ({ key: `${k}/${c.value}`, lv: 1, name: c.label, icon: "bell", state: c.value === value ? "chosen" : null, act: () => set(c.value) })) : [])];
    });
  }

  /** @param {Context} cx */
  drawPanel(cx) {
    const s = sizes(), p = palette(), width = s.float.settings, items = Object.entries(SECTIONS).map(([key, { name }]) => ({ key, label: name }));
    this.panel.set(this.settings(this.section));
    return v_flex().w(width).pb(6).child(div().h(44).px(20).flex().items_center().gap(10).text_size(s.text).font_weight(550).text_color(p.foreground).child(icon("sliders-horizontal", { ink: p.foreground })).child("Layout settings"))
      .child(div().ml(12).child(plates({ id: "sections", items, on: this.section, zone: "float", height: 28, pick: (key, _e, cx) => { this.section = key; this.panel.still(); this.floats.call(() => {}); cx.notify(); } })))
      .child(div().mt(6).child(this.panel.scroll(cx, { width, max: 420 })));
  }

  calendar() {
    const s = sizes(), p = palette(), cell = (288 - 24) / 7;
    return v_flex().w(288).px(12).py(8).child(div().h(28).flex().items_center().justify_center().text_size(s.text).font_weight(550).text_color(p.foreground).child("January 2027"))
      .children(Array.from({ length: 5 }, (_, week) => div().flex().children(Array.from({ length: 7 }, (_, d) => {
        const day = week * 7 + d + 1, on = day === this.day;
        return div().id(`day${day}`).w(cell).h(26).rounded(6).flex().items_center().justify_center().text_size(s.text).text_color(p.foreground).when(on, el => el.bg(p.raised).border(1).border_color(p.accent)).when(!on, el => el.hover(h => h.bg(p.popover_hover)))
          .on_click((_e, cx) => { this.day = day; this.floats.call(() => {}); cx.notify(); }).child(day <= 31 ? String(day) : "");
      }))));
  }

  /** @param {Context} cx */
  render(cx) {
    const p = palette(), s = sizes(), { nav } = this, flip = (/** @type {string} */ key) => (/** @type {Context} */ cx) => { this.open[key] = !this.open[key]; cx.notify(); };
    this.list.set([
      { key: "branch", icon: "git-branch", name: "feature/a-branch-with-a-long-name", ink: "front", detail: "4 files +120 −36", acts: [{ id: "only", icon: "list-filter", name: "Only changes", act: () => {} }, { id: "all", icon: "unfold-vertical", name: "Show all diffs", act: () => {} }], act: () => {} },
      { key: "code", gap: 6, icon: "braces", name: "list.js", ink: "front", state: "modified", detail: "+2 −1", act: flip("code"), unfold: flip("code"), open: this.open.code },
      ...(this.open.code ? [codeBlock("diff", CODE)] : []),
      { key: "settings", icon: "sliders-horizontal", name: "Settings, in a panel", detail: "custom", act: cx => this.floats.custom(cx, "panel", { width: s.float.settings, label: "Settings", draw: cx => this.drawPanel(cx), lists: () => [this.panel] }) },
      { key: "calendar", icon: "calendar", name: "A calendar", detail: "custom", act: cx => this.floats.custom(cx, "panel", { width: 288, label: "Due", draw: () => this.calendar() }) },
      { key: "head", gap: 10, icon: "layers", name: "Pinned actions, a rather long title", head: true, ink: "front", pin: true, acts: [{ id: "swap", icon: "arrow-up-down", name: "Swap", act: () => {} }, { id: "x", icon: "x", name: "Close", act: () => {} }] },
      { key: "long", icon: "file-text", name: "A name that can't fit in this column whatever is done", detail: "a detail that is long too, and cut", act: () => {} },
      { key: "off", icon: "unplug", name: "Low ink", ink: "low", detail: "not installed" },
      { key: "words", draw: () => div().pt(8).pb(8).pl(s.x.name).pr(s.x.end).text_size(s.text).line_height(`${s.line}px`).text_color(p.muted).child("A block without a height of its own: this text wraps as it likes, and the rows under it follow once it is laid out.") },
    ]);
    const foot = 50;
    return nav.attach(div().relative().size_full().bg(p.chrome).child(this.page.root(v_flex().size_full().bg(p.chrome).pt(s.page)
      .child(div().relative().child(this.list.scroll(cx, { width: nav.width, height: Math.max(0, nav.height - foot - s.page) })).child(div().absolute().left(20).top(100).child(this.floats.slot("panel"))))
      .child(div().h(foot).px(20).flex().items_center().gap(6).child(button({ id: "b1", icon: "plus", label: "Choose mods", act: () => {} })).child(button({ id: "b2", icon: "trash-2", label: "Clear", sure: "Press again", arms: this.arms, act: () => console.log("GALLERY cleared") })).child(button({ id: "b3", icon: "rotate-ccw", label: "Reset", quiet: true, act: () => {} }))), nav.width)));
  }
}
