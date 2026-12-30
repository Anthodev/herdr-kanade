// The left column: every state, every shape of a row, and the lists of 80 and 200 rows.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layoutOptions, notify, setShared } from "herdr";
import { stateOf } from "./bar.js";
import { commands } from "./bus.js";
import { Fields } from "./fields.js";
import { Floats, tool } from "./float.js";
import { hourStrip } from "./gauge.js";
import { SPACE_ICONS } from "./icon.js";
import { List } from "./list.js";
import { Nav } from "./nav.js";
import { setOption } from "./options.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";
import { setFont } from "./fonts.js";

const HOUR = /** @type {[string | null, number][]} */ ([[null, 8], ["idle", 6], ["working", 14], ["blocked", 3], ["working", 11], ["done", 5], ["idle", 13]]);
const CYCLE = [null, "working", "blocked", "done", "chosen"];
/** What a part of the row costs: without it. @type {Record<string, any>} */
const LESS = { acts: { acts: [] }, state: { state: undefined }, unfold: { unfold: undefined }, menu: { menu: undefined }, detail: { detail: "" }, icon: { icon: undefined }, gauge: { gauge: null }, bare: { acts: [], state: undefined, unfold: undefined, menu: undefined, detail: "", icon: undefined, gauge: null } };
const log = (/** @type {string} */ what) => console.log(`GALLERY ${Date.now()} side ${what}`);

/** @typedef {import("gpui-kit").Context} Context @typedef {import("./list.js").Item} Item */

export class Side {
  /** @param {import("gpui-kit").AsyncContext} cx */
  constructor(cx) {
    this.floats = new Floats(cx); this.fields = new Fields();
    this.list = new List({ id: "states", floats: this.floats, fields: this.fields });
    this.foot = new List({ id: "foot", floats: this.floats });
    this.nav = new Nav(cx, () => this.many ? [this.list] : [this.list, this.foot], { floats: this.floats, fields: this.fields, width: 272 });
    this.front = "now"; this.many = 0; this.turn = 0; this.extra = 0; this.ticked = false; this.name = "Rename me"; this.states = 0;
    this.writing = false; this.rail = false;
    /** @type {Record<string, boolean>} */ this.open = { fold: true };
    commands(cx, { "*": (cx, command) => this.command(command, cx), focus: () => this.nav.focus() });
  }

  /** @param {string} c @param {import("gpui-kit").AsyncContext} cx */
  command(c, cx) {
    const [verb, value = ""] = c.split("-");
    log(`command ${c}`);
    if (verb === "many") { this.many = Number(value) || 0; this.list.still(); this.list.scrollTo(0); }
    else if (verb === "clock") this.clock = !this.clock;
    else if (verb === "less") this.less = value;
    else if (verb === "turn") this.turn++;
    else if (verb === "add") this.extra++;
    else if (verb === "del") this.extra = Math.max(0, this.extra - 1);
    else if (verb === "front") this.front = value;
    else if (verb === "states") this.states++;
    else if (verb === "rail") this.rail = !this.rail;
    else if (verb === "focus") this.nav.focus(value || undefined);
    else if (verb === "bottom") this.list.reveal(value || "last");
    else if (verb === "density" || verb === "strip") setOption(verb, /** @type {any} */ (value)).catch(log);
    else if (verb === "gaps") setOption("pane_gaps", value).catch(log);
    else if (verb === "motion") setOption("motion", value === "on").catch(log);
    else if (verb === "font") setFont("ui", value.replace(/_/g, " "));
    else if (verb === "ping") setShared("gallery.ping", Date.now());
    cx.notify();
  }

  /** @param {string} name @returns {(cx: Context) => void} */
  did(name) { return cx => { log(name); cx.notify(); }; }

  /** @param {string} key @param {string} label @returns {import("./float.js").MenuSpec} */
  menu(key, label) {
    return { label, rows: m => [
      { key: "show", icon: "corner-down-left", name: "Show", act: m.go(this.did(`menu show ${key}`)) },
      { key: "work", icon: "bot", name: "An agent at work", state: "working", detail: "12 min", act: m.go(this.did(`menu work ${key}`)) },
      { key: "hide", gap: 8, icon: "eye-off", name: "Hide names", detail: layoutOptions()?.hide_names ? "On" : "Off", check: Boolean(layoutOptions()?.hide_names), act: () => { setOption("hide_names", !layoutOptions()?.hide_names).catch(log); } },
      { key: "more", icon: "sliders-horizontal", name: "More", act: cx => m.flip("more", cx), unfold: cx => m.flip("more", cx), open: Boolean(m.opened.more) },
      ...(m.opened.more ? [{ key: "one", lv: /** @type {1} */ (1), icon: "columns-2", name: "Split right", detail: "Ctrl Shift O", act: m.go(this.did("menu split")) }, { key: "two", lv: /** @type {1} */ (1), icon: "gauge", name: "Context", detail: "86% used", gauge: { value: 86, limit: 80, past: true } }] : []),
      { key: "close", gap: 8, icon: "x", name: "Close, a name far too long for a menu this narrow", act: m.go(this.did(`menu close ${key}`)) },
    ] };
  }

  /** @returns {Item[]} */
  rows() {
    const row = (/** @type {string} */ key, /** @type {string} */ name, /** @type {Partial<import("./row.js").RowSpec>} */ more = {}) => /** @type {Item} */ ({ key, name, icon: "file-text", front: this.front === key, act: cx => { this.front = key; log(`act ${key}`); cx.notify(); }, menu: this.menu(key, name), ...more });
    const state = (/** @type {string} */ name) => /** @type {any} */ (this.states % 2 ? stateOf(name) && null : name);
    return [
      row("now", "Current, here", { icon: "house", detail: "2 min", state: null }),
      row("working", "Working", { icon: "bot", state: state("working"), detail: "12 min" }),
      row("blocked", "Needs you", { icon: "bot", state: state("blocked"), detail: "1 min" }),
      row("done", "Done", { icon: "bot", state: state("done"), detail: "now" }),
      row("late", "Late", { icon: "sticky-note", state: "late", detail: "yesterday" }),
      row("today", "Due today", { icon: "sticky-note", state: "today", detail: "today" }),
      row("added", "added.js", { icon: "braces", state: "added", detail: "+12", ink: "front" }),
      row("modified", "main.js", { icon: "braces", state: "modified", detail: "+6 −2", ink: "front" }),
      row("gone", "deleted.js", { icon: "braces", gone: true, detail: "−40" }),
      row("ticked", "A step that is ticked", { icon: "circle", state: "ticked", gone: true, check: true }),
      row("chosen", "The current choice", { icon: "check", state: "chosen" }),
      ...Array.from({ length: this.extra }, (_, i) => row(`extra${i}`, `New row ${i + 1}`, { icon: "sprout", state: "done" })),
      row("fold", "Unfolds", { gap: 10, head: true, ink: "front", icon: "folder", detail: this.open.fold ? "" : "+2", unfold: cx => { this.open.fold = !this.open.fold; cx.notify(); }, open: this.open.fold, acts: [{ id: "x", icon: "x", name: "Close", act: this.did("close fold") }] }),
      ...(this.open.fold ? [
        { key: "hour", h: 32, draw: (/** @type {number} */ width) => div().relative().w_full().h(32).child(div().absolute().left(46).top(9).child(hourStrip(HOUR, { id: "hour-strip", width: width - 66 }))) },
        row("lv1", "One level", { lv: 1, icon: "bot", state: "working", detail: "3 min" }), row("lv2", "Two levels", { lv: 2, icon: "terminal" }), row("lv3", "Three levels", { lv: 3, icon: "file-text", detail: "deep" })] : []),
      row("acts", "Three actions, a long name", { detail: "4 files", icon: "layers", acts: [{ id: "on", icon: "list-filter", name: "Only changes", on: true, act: this.did("act filter") }, { id: "edit", icon: "pen-line", name: "Edit", act: this.did("act edit") }, { id: "more", icon: "ellipsis", name: "More", act: cx => this.list.menu(cx, "acts") }] }),
      row("sure", "Stop asks twice", { detail: "9 min", icon: "bot", state: "working", acts: [{ id: "keep", icon: "panel-top", name: "Keep as a tab", act: this.did("act keep") }, { id: "stop", icon: "circle-stop", name: "Stop", sure: "Press again to stop it", act: this.did("act stop") }] }),
      row("gauge", "Weekly quota", { icon: "gauge", detail: "38% left", gauge: { value: 38, limit: 10 } }),
      row("past", "Context", { icon: "gauge", detail: "86% used", gauge: { value: 86, limit: 80, past: true } }),
      row("edit", this.name, { icon: "pen-line", detail: "F2", keys: { f2: cx => { this.writing = true; cx.notify(); }, delete: this.did("delete edit") }, acts: [{ id: "edit", icon: "pen-line", name: "Rename", act: cx => { this.writing = true; cx.notify(); } }],
        edit: this.writing ? { value: this.name, label: "Name", hint: "A name…", typed: text => { this.typed = text; }, save: (text, stay, cx) => { log(`save ${text} ${stay}`); if (text?.trim()) this.name = text.trim(); this.writing = false; cx.notify(); } } : null }),
    ];
  }

  /** What 80 full rows cost: a state, an icon, an unfold, three actions, a gauge in three. @returns {Item[]} */
  lots() {
    const names = ["review", "tests", "Right column", "build", "psql", "Fix the login form", "main.js", "notes"], ids = Array.from({ length: this.many }, (_, i) => String(i)), icons = SPACE_ICONS;
    return ids.map((_, at) => {
      const n = (at + this.turn) % this.many;
      return { key: `m${n}`, name: `${names[n % 8]} ${n}`, icon: icons[n % icons.length], detail: `${n * 7 % 60 + 1} min`, state: /** @type {any} */ (CYCLE[(n + this.states) % 5]), front: this.front === `m${n}`,
        gauge: n % 3 ? null : { value: 20 + n * 13 % 70, limit: 80 }, act: cx => { this.front = `m${n}`; log(`act m${n}`); cx.notify(); }, unfold: this.did(`unfold m${n}`), menu: this.menu(`m${n}`, "Row"),
        acts: [{ id: "a", icon: "plus", name: "New", act: this.did(`plus m${n}`) }, { id: "b", icon: "pen-line", name: "Edit", act: this.did("edit") }, { id: "c", icon: "x", name: "Close", act: this.did("close") }], ...LESS[this.less ?? ""] };
    });
  }

  /** @returns {Item[]} */
  footRows() {
    return [
      { key: "machine", name: "This computer", icon: "cpu", detail: "disk 8% free", gauges: [{ value: 40, limit: 85 }, { value: 62, limit: 85 }, { value: 92, limit: 90, past: true }], act: this.did("machine") },
      { key: "both", name: "Needs you, and current", icon: "bot", state: "blocked", front: true, detail: "4 min", act: this.did("both"), acts: [{ id: "x", icon: "x", name: "Close", act: this.did("close both") }] },
    ];
  }

  /** @param {Context} cx */
  render(cx) {
    const from = /** @type {any} */ (globalThis).performance.now(), s = sizes(), p = palette(), { nav } = this, foot = this.many ? 0 : 2 * s.row + 18;
    const items = this.many ? this.lots() : this.rows(), made = /** @type {any} */ (globalThis).performance.now();
    this.list.set(items);
    const set = /** @type {any} */ (globalThis).performance.now();
    this.foot.set(this.footRows());
    const width = this.rail ? 56 : nav.width;
    const top = h_flex().h(s.top).flex_none().px(14).items_center().justify_end().gap(4)
      .child(tool({ id: "menu", icon: "menu", name: "Menu", floats: this.floats, align: "right", act: cx => this.floats.open(cx, "menu", this.menu("menu", "Menu")) }))
      .child(tool({ id: "bell", icon: "bell", name: "Notify", act: () => { notify({ title: "Gallery" }); } }));
    const root = nav.attach(v_flex().size_full().bg(p.chrome).child(top)
      .child(this.list.scroll(cx, { width, height: Math.max(0, nav.height - s.top - foot), here: true, rail: this.rail }))
      .when(!this.many, el => el.child(div().mt(10).child(this.foot.draw(cx, { width, here: true, rail: this.rail })))));
    if (this.many && this.clock) log(`cost items ${(made - from).toFixed(1)} set ${(set - made).toFixed(1)} draw ${(/** @type {any} */ (globalThis).performance.now() - set).toFixed(1)}`);
    return root;
  }
}
