// kanade-go: "Go to". Tabs, sub-agents, spaces, commands, settings, files, words, sessions, in one field. Lot 11.
//
// Overlay   opened by kanade-core.go alone, as mod.json says: a dialog as large as the window (1 is a share of it), no
//           frame. It draws its own plate at the top and closes itself: props { overlay }
// Commands  none: it isn't there until it is opened
// Writes    kanade.right (to show a mod); nothing of its own is shared. Kept here: the files opened lately
// Reads     spaces(), panes(), terminals(), kanade.kids, kanade.quick, kanade.spaceIcons, the options, kanade.undo; files and
//           words by exec, on the machine of the current space
// Files     main.js: the view. match.js, sources.js: pure (how well, what there is). commands.js: commands, settings, mods.
//           files.js: the list of files. words.js: the search in them. ops.js: which folder, opening, what unfolds.
//           results.js: the rows. past.js: past sessions, read by sessions.js (of lib/). licenses/ here
import { View, div } from "gpui-kit";
import { Input, InputState } from "gpui-base";
import { checking, closeOverlay, focused, home, keys, panes, props, run, shared, spaces, terminals, window } from "herdr";
import { UNSEEN } from "./color.js";
import { commandEntries, modEntries, settingEntries } from "./commands.js";
import { listFiles } from "./files.js";
import { Floats, plateOf } from "./float.js";
import { fileIcon, icon, spaceIcon } from "./icon.js";
import { editFile, lookFile } from "./inspect.js";
import { keyText } from "./keys.js";
import { liveKids, openHelper } from "./kids.js";
import { LINE, blend, hitsOf, lowerOf, parse, rank, steady } from "./match.js";
import { afterLayout, fade, onSize, slide } from "./motion.js";
import { hidden, names } from "./names.js";
import { askEditor } from "./open.js";
import { firstLines, inspectProps, lastLines, open, placeOf } from "./ops.js";
import { SESSIONS } from "./past.js";
import { Results, peekBlock } from "./results.js";
import { foldersOf, logoOf } from "./sessions.js";
import { sizes, windowSize } from "./sizes.js";
import { entry, first, places, search } from "./sources.js";
import { palette } from "./theme.js";
import { ago } from "./time.js";
import { Words, enough } from "./words.js";
import { QUICK, shellsOf, worldOf } from "./world.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("./sources.js").Entry} Entry */

/** ms: after the last letter, before a machine is asked; how long the rows of the last words stay while files are looked through; the most in one go. */
const TYPED = 150, PATIENCE = 90, SLICE = 6;
const FIELD = 44, PAD = 6, EDGE = 8, SIDE = 24, LATELY = 12;
/** What an Input keeps for itself: a binding as deep as it wins. Ctrl/Cmd+O looks at the pointed file, Ctrl/Cmd+E edits it: plain letters and Space stay in the field, so nothing typed is a shortcut. */
const WHERE = "KanadeGo", KEYS = { up: "kanade.go.up", down: "kanade.go.down", pageup: "kanade.go.pageup", pagedown: "kanade.go.pagedown", left: "kanade.go.left", right: "kanade.go.right", tab: "kanade.go.stay", "shift-tab": "kanade.go.stay", "ctrl-o": "kanade.go.look", "cmd-o": "kanade.go.look", "ctrl-e": "kanade.go.edit", "cmd-e": "kanade.go.edit", "shift-f10": "kanade.go.menu" };
/** keys.json when they were put in: Herdr forgets them when it changes. */
let bound = "";

// Only the effective folders matter: a terminal may move without changing the scope.
function sessionSource(all = spaces(), views = panes()) {
  const space = all.find(s => s.active) ?? null, own = home();
  const key = space && JSON.stringify([space.id, space.machine, foldersOf(space, views, own)]);
  return { space, panes: views, home: own, key };
}

class GoTo {
  /** @param {AsyncContext} cx */
  constructor(cx) {
    this.overlay = props()?.overlay; this.gone = false; this.seen = false;
    // The field normally keeps focus, except while a result's menu has the keyboard.
    const focus = () => { if (!this.gone && !this.floats.isOpen() && globalThis.window?.is_window_active?.() !== false) this.input.focus(); };
    this.floats = new Floats(cx, { onClose: focus });
    this.floats.back = focus;
    this.list = new Results(this.floats);
    /** What is typed, and what the rows answer to: the same but for a moment. */ this.turn = 0; this.shown = 0; this.query = parse(""); this.text = "";
    /** Enter came before the rows did. */ this.enter = false;
    /** @type {string[]} */ this.keys = [];
    /** @type {Entry[]} */ this.rows = [];
    /** @type {Entry[]} */ this.files = [];
    /** @type {Entry[]} */ this.lines = [];
    /** @type {Entry[]} */ this.past = [];
    /** @type {string | null} */ this.pastKey = null;
    /** @type {import("./files.js").Listing | null} */ this.ix = null;
    this.looking = { list: false, files: false, lines: false }; this.trouble = { files: "", lines: "" };
    /** @type {Words | null} */ this.words = null;
    /** @type {{ key: string, lines: string[] | null } | null} */ this.peek = null;
    this.input = InputState.new({ placeholder: "A tab, a file, a word, a command…" });
    this.input.on("change", (_e, cx) => this.typed(cx));
    this.input.on("submit", (_e, cx) => { if (this.shown !== this.turn) this.enter = true; else this.pick(this.list.pointed, cx); });
    this.input.on("blur", (_e, cx) => { cx.timer.after(0, focus); });
    this.input.focus();
    this.place = placeOf({ spaces: spaces(), panes: panes(), focused: focused(), home: home() });
    if (checking()) return;
    cx.spawn(async cx => this.begin(cx));
  }

  /* ---------- what is looked through ---------- */

  /** @param {AsyncContext} cx */
  async begin(cx) {
    const { place } = this;
    askEditor();
    cx.spawn(async cx => {
      const source = sessionSource();
      const list = await SESSIONS.list(source).catch(() => []);
      if (this.gone || source.key !== sessionSource().key) return;
      this.pastKey = source.key;
      this.past = list.map(one => entry({ key: `p-${one.path}`, kind: "session", icon: logoOf(one.agent), name: names("title", one.title), detail: ["session", ago(Math.max(0, Date.now() - one.at))].join(", "), act: () => SESSIONS.open(one) }));
      if (this.past.length) cx.notify();
    });
    if (!place) return;
    this.looking.list = true;
    try { this.ix = await listFiles(place); } catch { this.trouble.files = "can’t be read"; }
    this.looking.list = false;
    if (this.query.terms.length || this.turn !== this.shown) await this.look(cx, this.turn);
    cx.notify();
  }

  /** @returns {Entry[]} */
  entries() {
    const all = spaces(), views = panes(), live = terminals() ?? [], kept = /** @type {any} */ (shared("kanade.spaceIcons")), order = all.map(space => space.id);
    if (this.past.length && this.pastKey !== sessionSource(all, views).key) this.past = [];
    const { spaces: world } = worldOf({ spaces: all, panes: views, terminals: live, kids: liveKids(live.filter(t => t.state === "live").map(t => t.address)), shells: shellsOf(shared(QUICK)) });
    return [...places(world, {
      iconOf: id => spaceIcon(id, kept, order), peek: hidden() ? null : lastLines, tab: id => { run("tab.select", { id }); }, space: id => { run("space.select", { id }); },
      helper: openHelper,
    }), ...commandEntries(), ...settingEntries(), ...modEntries(), ...this.past];
  }

  /* ---------- a search ---------- */

  /** Another text: the search under way ends, the rows wait for the files a moment. @param {Context} cx */
  typed(cx) {
    const text = this.input.value();
    if (text === this.text) return;
    this.text = text; this.words?.stop(); this.words = null; this.enter = false;
    const turn = ++this.turn, { terms } = parse(text);
    this.looking = { ...this.looking, files: false, lines: false }; this.trouble.lines = "";
    if (!terms.length || !this.ix) { this.show(turn, [], cx); if (!terms.length) return; }
    else {
      cx.spawn(async cx => { await this.look(cx, turn); });
      cx.timer.after(PATIENCE, cx => { if (turn === this.turn && this.shown !== turn) this.show(turn, [], cx); });
    }
    // Where the files can't be read, nothing in them can either.
    this.looking.lines = Boolean(this.place) && !this.trouble.files && enough(text.trim());
    cx.timer.after(TYPED, cx => { if (turn === this.turn) this.ask(cx, turn); });
  }

  /** The rows of another text. @param {number} turn @param {Entry[]} files @param {Context | AsyncContext} cx */
  show(turn, files, cx) {
    this.shown = turn; this.query = parse(this.text); this.files = files; this.lines = []; this.rows = []; this.keys = []; this.peek = null;
    this.list.pointed = null; this.list.under = null; this.list.scrollTo(0);
    cx.notify();
    if (this.enter) { this.enter = false; this.arrange(); this.pick(this.list.pointed, cx); }
  }

  /** Looks through the files listed, a little at a time: what is typed meanwhile comes first. @param {AsyncContext} cx @param {number} turn @param {import("./match.js").Index} [ix] */
  async look(cx, turn, ix = this.ix?.ix) {
    const { terms, line } = parse(this.text);
    if (!ix || !terms.length || turn !== this.turn || this.gone) return;
    this.looking.files = true;
    const steps = rank(ix, terms, 30, new Set(this.lately()));
    let from = Date.now(), step = steps.next();
    for (; !step.done; step = steps.next()) {
      if (Date.now() - from < SLICE) continue;
      await cx.sleep(0);
      if (turn !== this.turn || this.gone) return;
      from = Date.now();
    }
    this.looking.files = false;
    const files = step.value.map(({ path, v }) => this.fileOf(path, v, terms, line));
    if (this.shown === turn) { this.files = files; cx.notify(); } else this.show(turn, files, cx);
  }

  /** What the machine is asked once the typing stops: the words, and the files when there are more than were listed. @param {AsyncContext} cx @param {number} turn */
  ask(cx, turn) {
    const { place } = this, { terms } = parse(this.text);
    if (!place) return;
    if (this.looking.lines) {
      const words = this.words = new Words(this.text.trim(), { root: this.ix?.root ?? place.root, on: place.on });
      cx.spawn(async cx => {
        /** @type {import("./words.js").Line[]} */ let lines = [], trouble = "";
        try { lines = await words.found; } catch (e) { trouble = e instanceof Error ? e.message : String(e); }
        if (turn !== this.turn) return;
        this.lines = this.linesOf(lines); this.trouble.lines = trouble; this.looking.lines = false;
        cx.notify();
      });
    }
    if (this.ix?.cut) cx.spawn(async cx => {
      this.looking.files = true;
      const more = await listFiles({ ...place, root: this.ix?.root ?? place.root, other: null }, terms).catch(() => null);
      if (turn !== this.turn) return;
      this.looking.files = false;
      if (more) await this.look(cx, turn, more.ix); else cx.notify();
    });
  }

  /** @param {string} path @param {number} v @param {string[]} terms @param {number | null} [line] @returns {Entry} */
  fileOf(path, v, terms, line = null) {
    const b = path.lastIndexOf("/") + 1, place = this.root();
    return entry({ key: `f-${path}`, kind: "file", icon: fileIcon(path), name: path.slice(b), detail: path.slice(0, Math.max(0, b - 1)), v, hits: hitsOf(lowerOf(path), b, terms), rel: path, inspect: inspectProps(path, line, place), peek: () => firstLines(path, place), act: () => { this.remember(path); open(path, line, place); } });
  }
  /** @param {import("./words.js").Line} line @param {string} [counted] what the detail says, when the file name alone would read like another row's @returns {Entry} */
  lineOf({ path, line, text, from, to }, counted) {
    const place = this.root();
    return entry({ key: `w-${path}:${line}`, kind: "line", icon: "text-search", name: text, detail: counted ?? `${path.slice(path.lastIndexOf("/") + 1)}:${line}`, v: LINE, hits: Array.from({ length: Math.max(0, Math.min(to, text.length) - from) }, (_, i) => from + i), rel: path, inspect: inspectProps(path, line, place), act: () => { this.remember(path); open(path, line, place); } });
  }
  /** Rows that would read alike — the same line, the same file name, the same line number, from different folders — are told apart by the shortest parent path that distinguishes them. The matched line stays the name, so it reads as before; all other rows are untouched. @param {import("./words.js").Line[]} lines @returns {Entry[]} */
  linesOf(lines) {
    const base = (/** @type {string} */ path) => path.slice(path.lastIndexOf("/") + 1);
    /** @type {Map<string, import("./words.js").Line[]>} */ const groups = new Map();
    for (const line of lines) { const alike = `${line.text}\0${base(line.path)}\0${line.line}`; groups.set(alike, [...groups.get(alike) ?? [], line]); }
    /** @type {Map<import("./words.js").Line, string>} */ const details = new Map();
    for (const group of groups.values()) {
      if (new Set(group.map(line => line.path)).size < 2) continue;
      const parents = group.map(line => { const slash = line.path.lastIndexOf("/"); return slash < 0 ? [] : line.path.slice(0, slash).split("/").filter(Boolean); });
      const readAt = (/** @type {number} */ deep) => group.map((line, i) => [...parents[i].slice(-deep), base(line.path)].join("/") + `:${line.line}`);
      let read = readAt(Math.max(1, ...parents.map(parent => parent.length)));
      for (let deep = 1; deep <= Math.max(...parents.map(parent => parent.length)); deep++) { const shorter = readAt(deep); if (new Set(shorter).size === shorter.length) { read = shorter; break; } }
      read.forEach((detail, i) => details.set(group[i], detail));
    }
    return lines.map(line => this.lineOf(line, details.get(line)));
  }
  root() { return { root: this.ix?.root ?? this.place?.root ?? "", on: this.place?.on ?? null }; }

  /** The files opened lately from here, by folder: they win among equals. */
  lately() { try { const kept = JSON.parse(localStorage.getItem("lately") ?? "{}")[JSON.stringify(this.root())]; return Array.isArray(kept) ? kept : []; } catch { return []; } }
  /** @param {string} path */
  remember(path) {
    try {
      const at = JSON.stringify(this.root()), { [at]: _was, ...rest } = JSON.parse(localStorage.getItem("lately") ?? "{}");
      localStorage.setItem("lately", JSON.stringify({ ...Object.fromEntries(Object.entries(rest).slice(-30)), [at]: [path, ...this.lately().filter(p => p !== path)].slice(0, LATELY) }));
    } catch { /* Only the order of equals. */ }
  }

  /* ---------- the rows ---------- */

  /** The rows now, and which one is chosen: the same one for as long as it is there. */
  arrange() {
    const { list, query } = this, all = this.entries(), now = query.terms.length ? blend(search(all, query.terms), this.files, this.lines) : first(all);
    const rows = steady(this.keys, now, [list.pointed, list.under]), at = rows.findIndex(row => row.key === list.pointed);
    if (at < 0) list.pointed = rows[Math.min(Math.max(0, this.keys.indexOf(list.pointed ?? "")), rows.length - 1)]?.key ?? null;
    this.rows = rows; this.keys = rows.map(row => row.key);
    return rows;
  }

  /** @param {Entry} e @returns {{ acts: import("./row.js").Act[], menu: import("./float.js").MenuSpec }} */
  fileActions(e) {
    const acts = [
      { id: "look", icon: "eye", name: "Quick look", act: () => this.inspectEntry(e, "look") },
      { id: "edit", icon: "square-pen", name: "Edit file", act: () => this.inspectEntry(e, "edit") },
    ];
    return { acts, menu: { label: e.kind === "line" ? e.detail : e.name, rows: m => {
      const mac = window()?.platform === "macos";
      return acts.map(a => ({ key: a.id, icon: a.icon, name: a.name, detail: keyText((mac ? "cmd-" : "ctrl-") + (a.id === "look" ? "o" : "e"), mac), act: m.go(a.act) }));
    } } };
  }

  /** @returns {(import("./list.js").Item | false)[]} */
  items() {
    const rows = this.arrange(), { looking, trouble, query, place } = this, busy = looking.list || looking.files || looking.lines;
    /** @type {(import("./list.js").Item | false)[]} */ const out = [];
    for (const e of rows) {
      const open = this.peek?.key === e.key;
      out.push({ key: e.key, icon: e.icon, name: e.name, marks: e.hits, detail: e.detail, state: e.state, open, act: cx => this.pick(e.key, cx), unfold: e.peek ? cx => this.unfold(e.key, cx) : undefined,
        ...(e.inspect ? this.fileActions(e) : {}) });
      if (open && this.peek?.lines) out.push(peekBlock(`${e.key}/peek`, this.peek.lines));
    }
    const typed = query.terms.length > 0, where = place?.on ? ` on ${names("machine", place.on)}` : "";
    if (!rows.length) out.push({ key: "none", icon: "search", name: busy ? "Looking…" : typed ? `Nothing called “${this.input.value().trim()}”` : "Nothing else is open", ink: "low" });
    if (typed && trouble.files) out.push({ key: "no-files", icon: "folder", name: `The files${where} can’t be read`, ink: "low" });
    else if (typed && trouble.lines) out.push({ key: "no-lines", icon: "text-search", name: `Words in files${where}`, detail: trouble.lines, ink: "low" });
    return out;
  }

  /* ---------- the keyboard, the pointer ---------- */

  /** @param {number} by @param {boolean} [far] stops at the ends */
  move(by, far = false) {
    const { keys, list } = this, at = keys.indexOf(list.pointed ?? ""), n = keys.length;
    if (!n) return;
    list.pointed = keys[far ? Math.max(0, Math.min(n - 1, at + by)) : (at + by + n) % n];
    list.reveal(/** @type {string} */ (list.pointed));
  }
  /** Goes there, once: Enter can come twice. @param {string | null} key @param {Context | AsyncContext} _cx */
  pick(key, _cx) {
    const row = this.rows.find(row => row.key === key);
    if (!row || this.gone || (row.kind === "session" && this.pastKey !== sessionSource().key)) return;
    this.close();
    row.act();
  }
  /** Looks at a file, or edits it, from its row: this goes first, as pick() does, so nothing of it stays over the preview or the editor's tab. @param {Entry | undefined} e @param {"look" | "edit"} kind */
  inspectEntry(e, kind) {
    // Pending searches still display the previous rows; a menu can outlive its result too.
    if (!e?.inspect || this.gone || this.shown !== this.turn || !this.rows.includes(e)) return;
    this.close();
    if (e.rel) this.remember(e.rel);
    if (kind === "look") lookFile(e.inspect); else editFile(e.inspect);
  }
  /** The pointed row, looked at or edited: the keyboard's way in, while the field keeps every letter and Space. @param {"look" | "edit"} kind @param {Context | AsyncContext} _cx */
  inspectPointed(kind, _cx) { this.inspectEntry(this.rows.find(row => row.key === this.list.pointed), kind); }
  /** @param {Context} cx */
  menu(cx) {
    if (this.list.pointed && this.shown === this.turn && !this.floats.isOpen()) this.list.menu(cx, this.list.pointed, true);
  }
  close() { this.gone = true; this.words?.stop(); closeOverlay(this.overlay); }

  /** @param {string} key @param {Context} cx */
  unfold(key, cx) {
    const row = this.rows.find(row => row.key === key);
    this.list.pointed = key;
    if (this.peek?.key === key || !row?.peek) { this.peek = null; cx.notify(); return; }
    /** @type {{ key: string, lines: string[] | null }} */ const peek = { key, lines: null };
    this.peek = peek;
    const { peek: read } = row;
    cx.spawn(async cx => { peek.lines = await read().catch(() => []); if (this.peek === peek) { this.list.reveal(`${key}/peek`); cx.notify(); } });
    cx.notify();
  }
  /** Right unfolds from the end of the text, left folds; else they move in the field, which no longer hears them. @param {boolean} on @param {Context} cx */
  turnTo(on, cx) {
    const key = this.list.pointed, open = this.peek?.key === key, { start, end } = this.input.selected_range(), row = this.rows.find(row => row.key === key);
    const text = this.input.value();
    if (key && row?.peek && open !== on && (!on || (start === end && end === text.length))) { this.unfold(key, cx); return; }
    // A letter and its accents are one step.
    const by = (on ? /^[^]\p{M}*/u.exec(text.slice(end)) : /[^]\p{M}*$/u.exec(text.slice(0, start)))?.[0].length ?? 0, at = start !== end ? (on ? end : start) : on ? end + by : start - by;
    this.input.set_selected_range({ start: at, end: at });
  }

  /** @param {Context} cx */
  render(cx) {
    const s = sizes(), p = palette(), size = windowSize(), W = size?.width ?? 1200, H = size?.height ?? 800, width = Math.min(s.float.go, W - 2 * SIDE), top = Math.max(56, Math.round(H * 0.16)), { list } = this;
    list.set(this.items());
    const tall = Math.max(s.row, Math.min(s.goMax, H - top - FIELD - 2 * PAD - EDGE));
    const field = div().relative().w_full().h(FIELD).flex_none()
      .child(div().absolute().left(s.x.icon).top(FIELD / 2 - 8).child(icon("search", { ink: p.dim })))
      .child(div().id("field").absolute().left(s.x.name).right(s.x.end).top(FIELD / 2 - 10).h(20).accessibility_label("Go to")
        .child(Input.new(this.input).w_full().h(20).p(0).border(0).rounded(0).bg(UNSEEN).text_size(s.text).line_height("20px").text_color(p.foreground)));
    const plate = fade(plateOf(div().id("plate").w(width).flex_none().overflow_hidden()).opacity(this.seen ? 1 : 0)).role("dialog").accessibility_label("Go to").on_click((_e, cx) => cx.stop_propagation()).child(field)
      .child(slide(div().id("rows").w(width).h(Math.min(list.height, tall) + 2 * PAD).pb(PAD).overflow_hidden().child(list.scroll(cx, { width, max: tall })), "height"));
    const act = (/** @type {(cx: Context) => void} */ f) => (/** @type {unknown} */ _e, /** @type {Context} */ cx) => { f(cx); cx.notify(); };
    const root = onSize(div().id("kanade-root").size_full().flex().flex_col().items_center().pt(top), (_size, cx) => cx.notify()).key_context(WHERE)
      .on_click(() => this.close())
      .on_key_down((e, cx) => {
        if (this.floats.isOpen()) return;
        if (e.key === "escape") this.close();
        else if (e.key === "menu" || e.keystroke === "shift-f10") this.menu(cx);
        else return;
        cx.stop_propagation();
      })
      .on_action(KEYS["shift-f10"], act(cx => this.menu(cx)))
      .on_action(KEYS.up, act(() => this.move(-1))).on_action(KEYS.down, act(() => this.move(1))).on_action(KEYS.pageup, act(() => this.move(-10, true))).on_action(KEYS.pagedown, act(() => this.move(10, true)))
      .on_action(KEYS.right, act(cx => this.turnTo(true, cx))).on_action(KEYS.left, act(cx => this.turnTo(false, cx))).on_action(KEYS.tab, () => {})
      .on_action(KEYS["ctrl-o"], act(cx => this.inspectPointed("look", cx))).on_action(KEYS["ctrl-e"], act(cx => this.inspectPointed("edit", cx)))
      .child(plate).child(afterLayout("born", cx => { this.seen = true; if (!this.floats.isOpen()) this.input.focus(); cx.notify(); }));
    const sign = checking() ? bound : JSON.stringify(keys() ?? []);
    return sign === bound ? root : root.child(afterLayout(`keys${sign.length}`, cx => { bound = sign; cx.bind_keys(Object.entries(KEYS).map(([keystroke, action]) => ({ keystroke, action, context: `${WHERE} > Input` }))); }));
  }
}

export default class Go extends View {
  /** @param {any} _props @param {AsyncContext} cx */
  init(_props, cx) { this.view = new GoTo(cx); }
  /** @param {Context} cx */
  render(cx) { return this.view?.render(cx) ?? div(); }
  /** Closed another way, the search still ends. */
  async close() { if (this.view) { this.view.gone = true; this.view.words?.stop(); } }
}
