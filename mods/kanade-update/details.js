// The details of an update, in a window: what stands in its way and the ways out, what to do by hand, what is new.
// It only reads `kanade.update` and asks for commands: the updater runs in the block, which outlives this window.
import { div } from "gpui-kit";
import { TextView } from "gpui-base";
import { closeOverlay, notify, props, run, shared } from "herdr";
import { plateOf } from "./float.js";
import { fileIcon } from "./icon.js";
import { List } from "./list.js";
import { afterLayout } from "./motion.js";
import { Nav } from "./nav.js";
import { codeFont, sizes, windowSize } from "./sizes.js";
import { actionsOf, busy, conflictKind, keyGroups, keysText, readUpdate } from "./update-state.js";
import { palette } from "./theme.js";
import { ago } from "./time.js";
import { PROJECT } from "./update/project.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("./list.js").Item} Item @typedef {import("./update-state.js").Update} Update */

const EDGE = 8, PAD = 6;
/** From the top of the window, as "Go to": what it says can change its height, never its place. */
const TOP = 72;
const ask = (/** @type {string} */ id) => run(`${PROJECT.host}.${id}`);

export class Details {
  /** @param {import("gpui-kit").AsyncContext} cx */
  constructor(cx) {
    this.list = new List({ id: "update", zone: "float" });
    this.nav = new Nav(cx, () => [this.list], { leave: () => this.close() });
    /** The versions unfolded; the newest is, until folded. @type {Record<string, boolean>} */ this.opened = {};
  }
  close() { closeOverlay(props()?.overlay); }

  /** A paragraph under a row. @param {string} key @param {string} words @returns {Item} */
  words(key, words) {
    const s = sizes(), p = palette();
    return { key, draw: () => div().pt(2).pb(8).pl(s.x.name).pr(s.x.end).text_size(s.small).line_height(`${s.line}px`).text_color(p.dim).child(words) };
  }

  /** What is to be typed as it is. @param {string} key @param {string} code @returns {Item} */
  code(key, code) {
    const s = sizes(), p = palette(), font = codeFont();
    return { key, draw: () => div().pt(2).pb(6).pl(s.x.name).pr(s.x.end).child(div().rounded(s.radius.row).bg(p.background).px(10).py(8).font_family(font.family).text_size(font.size).line_height(`${font.line}px`).text_color(p.foreground)
      // An empty line keeps its height.
      .children(code.split("\n").map(line => div().child(line || " ")))) };
  }

  /** @param {string} key @param {string} name @param {string} text @param {string} said @returns {Item} */
  copy(key, name, text, said) { return { key, name, icon: "copy", act: cx => { cx.write_to_clipboard(text); notify({ title: said, level: "success" }); } }; }

  /** @param {Update} u @returns {(Item | null | false)[]} */
  rows(u) {
    const gap = 10, { conflicts, newKeys, manual, notes, error } = u;
    const state = busy(u) ? "working" : u.state === "conflict" ? "blocked" : u.state === "updated" ? "done" : null;
    const looked = u.state === "idle" && u.checkedAt ? ago(Date.now() - Date.parse(u.checkedAt)) : "";
    return [
      { key: "head", name: "Updates", icon: "download", head: true, ink: "front", pin: true, acts: [{ id: "close", icon: "x", name: "Close", act: () => this.close() }] },
      { key: "now", name: u.text, icon: "info", state, ink: "front", detail: u.installed ? `${looked ? `${looked}, ` : ""}${PROJECT.title} ${u.installed}` : looked },
      error ? this.words("error", error) : null,
      ...actionsOf(u).map(({ id, name, icon, off }) => /** @type {Item} */ ({ key: `do-${id}`, name, icon, ...(off ? { ink: "low" } : { act: () => { ask(id); } }) })),
      ...(conflicts.length ? [
        /** @type {Item} */ ({ key: "conflicts", gap, name: "You changed these files", head: true, ink: "front", detail: "nothing was touched" }),
        ...conflicts.map(({ path, kind }) => /** @type {Item} */ ({ key: `file-${path}`, name: path.replace(/^mods\//, ""), icon: fileIcon(path), detail: conflictKind(kind), title: path })),
        /** @type {Item} */ ({ key: "agent", gap: 6, name: "Ask an agent", icon: "sparkles", desc: "In a new tab, with both sides of each file", act: () => { ask("ask-agent"); this.close(); } }),
        /** @type {Item} */ ({ key: "replace", name: "Replace my edits", icon: "replace", desc: `Update, and keep yours in ${PROJECT.data}/backups/`, act: () => { ask("replace-edits"); } }),
        /** @type {Item} */ ({ key: "later", name: "Later", icon: "clock", desc: `Stay on ${u.installed ?? "this version"}`, act: () => this.close() }),
      ] : []),
      ...(manual ? [
        /** @type {Item} */ ({ key: "manual", gap, name: "To run in a terminal", head: true, ink: "front" }),
        this.words("manual-why", `${PROJECT.title} doesn’t move a checkout that jj manages, that is on a branch, or that holds changes of yours.`),
        this.code("commands", manual), this.copy("copy", "Copy the commands", manual, "Commands copied"),
      ] : []),
      ...(newKeys.length ? [
        /** @type {Item} */ ({ key: "keys", gap, name: "New shortcuts", head: true, ink: "front", detail: "yours to add to keys.json" }),
        ...keyGroups(newKeys).flatMap(({ section, keys }) => keys.map(k => /** @type {Item} */ ({ key: `key-${section}-${k.key}`, name: k.key, icon: "keyboard", detail: k.action, title: `${section}: ${k.key}, ${k.action}` }))),
        this.copy("copy-keys", "Copy them for keys.json", keysText(newKeys), "Shortcuts copied"),
      ] : []),
      ...(notes.length ? [/** @type {Item} */ ({ key: "notes", gap, name: "What is new", head: true, ink: "front" }), ...notes.flatMap((note, i) => this.version(note, i === 0))] : []),
    ];
  }

  /** @param {{ version: string, markdown: string }} note @param {boolean} first @returns {Item[]} */
  version({ version, markdown }, first) {
    const s = sizes(), p = palette(), open = this.opened[version] ?? first, flip = (/** @type {Context} */ cx) => { this.opened[version] = !open; cx.notify(); };
    /** @type {Item} */ const row = { key: `v-${version}`, name: version, icon: "tag", open, act: flip, unfold: flip };
    return open ? [row, { key: `n-${version}`, draw: () => div().pt(2).pb(8).pl(s.x.name).pr(s.x.end).text_size(s.text).line_height(`${s.line}px`).text_color(p.muted)
      // Written by someone else: no HTML, and only its https links open, in the browser.
      .child(TextView.markdown(`notes-${version}`, markdown).raw_html(false).selectable(true).on_link_click((url, cx) => { if (/^https:\/\//i.test(url)) cx.open_url(url); })) }] : [row];
  }

  /** @param {Context} cx */
  render(cx) {
    const s = sizes(), size = windowSize(), width = Math.min(s.float.settings, (size?.width ?? 800) - 2 * EDGE), max = (size?.height ?? 700) - TOP - EDGE - 2 * PAD;
    this.list.set(this.rows(readUpdate(shared(PROJECT.shared.status))));
    const plate = plateOf(div().w(width).py(PAD)).role("dialog").accessibility_label("Updates").id("plate").on_click((_e, cx) => cx.stop_propagation()).child(this.list.scroll(cx, { width, max }));
    return this.nav.attach(div().size_full().flex().justify_center().items_start().pt(TOP).on_click(() => this.close()).child(plate).child(afterLayout("born", cx => { this.nav.focus(this.list.has("later") ? "later" : this.list.items.find(item => item.key.startsWith("do-"))?.key); this.nav.keyboard = false; cx.notify(); })));
  }
}
