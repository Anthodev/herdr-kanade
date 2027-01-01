// kanade-files: the page "Files" of the right column. The branch and the total of the changes, the tree, a diff that
// unfolds under its file, a quick look (Space) and the editor, opening, mentioning to the agent, giving up a change (undoable). Without Git: the tree alone. Lot 6.
//
// Block     `files` { part: "page" }, in right-stack or right-stack-2: kanade-core moves it, the copy goes on
// Tab       { part: "tab", source?: pane id }: starts in that pane’s repository, without publishing column news.
// Commands  focus, undo (what kanade.undo with by: "kanade-files", page: "files" asks for)
// Writes    kanade.news.files (publish("files", …)), kanade.undo, kanade.files.undo (discard.js: the last change given up).
//           On disk, kanade/files/<id>/: a copy of each file given up, 30 days; on another machine, in its state folder
// Reads     spaces(), panes(), agents(), focused(), kanade.slide (through Page)
// Files     main.js: the view. where.js: which folder. folder.js: what was read of it, and when. git.js, disk.js, diff.js: reading
//           (repo.js runs git and jj). browser.js opens saved HTML from the context menu.
//           parse.js, rows.js, pace.js, paths.js: pure. discard.js, actions.js: doing. code.js: drawing a diff.
//           Parts of them come from elsewhere: licenses/ here, and `cloned_from` in mod.json
// Not here  the title of the page and its icon: kanade-strip draws them from lib/mods.js
import { View, div } from "gpui-kit";
import { checking, focused, home, panes, props, setShared, shared, spaces } from "herdr";
import { agentHere, canOpen, copy, mention, sorry } from "./actions.js";
import { Browser, isHtml } from "./browser.js";
import { commands } from "./bus.js";
import { codeBlock, sayBlock } from "./code.js";
import { GIVEN, canDiscard, giveUp, takeBack } from "./discard.js";
import { Floats } from "./float.js";
import { Folder } from "./folder.js";
import { fileIcon } from "./icon.js";
import { editFile, lookFile } from "./inspect.js";
import { List } from "./list.js";
import { isOn } from "./mods.js";
import { hidden, names } from "./names.js";
import { Nav } from "./nav.js";
import { askEditor, hasEditor, openFile } from "./open.js";
import { Page } from "./page.js";
import { branchText, lineCols, linesDetail, linesOf, totalDetail, totalText } from "./parse.js";
import { baseOf, dirOf, join, plain } from "./paths.js";
import { topOf } from "./repo.js";
import { lowNow, pageNow, publish, rightNow } from "./right.js";
import { ROWS, WIDER, changedRows, treeRows } from "./rows.js";
import { sizes, zoom } from "./sizes.js";
import { textWidth } from "./text.js";
import { palette } from "./theme.js";
import { offerUndo } from "./undo.js";
import { Tops, placeOf } from "./where.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("./list.js").Item} Item @typedef {import("./row.js").Act} Act */
/** Folders kept with what is unfolded in them. "Show all diffs": how many. ms: the clock; how long a first read stays silent. */
const KEPT = 12, ALL = 60, TICK = 1000, SILENT = 400;
/** Under this width the panel is narrow: no room is spent reserving empty +/- columns. */
const NARROW = 300;
/** The kinds of change, as a state of the row and in words. @type {Record<import("./parse.js").Letter, [state: import("./bar.js").State | null, said: string]>} */
const SAID = { "?": ["added", "not tracked"], A: ["added", ""], M: ["modified", ""], R: ["modified", "renamed"], T: ["modified", "another type"], U: ["blocked", "conflict"], D: [null, "deleted"] };
const some = (/** @type {number} */ n, /** @type {string} */ what) => `${n} ${what}${n === 1 ? "" : "s"}`;

// Both densities share this mod's local x coordinates. Change bars stand on the hit inset, closer to the icon.
sizes().x.bar = 12;

/** A mod-only pane has no cwd to pass on. Seed new tabs from the last Files view in their space.
 * @type {Map<string, { cwd: string, on: string | null }>} */
const remembered = new Map();

class FilesPage {
  /** @param {AsyncContext} cx */
  constructor(cx) {
    this.browser = new Browser(); this.closed = false;
    this.floats = new Floats(cx); this.page = new Page("files");
    this.list = new List({ id: "files", floats: this.floats });
    this.nav = new Nav(cx, () => [this.list], { floats: this.floats, width: 320 });
    /** The last ones shown are last. @type {Map<string, Folder>} */ this.kept = new Map();
    /** @type {Folder | null} */ this.folder = null;
    this.last = this.page.tab ? new Map(remembered) : remembered;
    this.tops = new Tops(topOf);
    /** The space shown, the pane's folder at the last look, and what stands for a folder while another space's isn't known yet. @type {string | null} */ this.space = null; this.spot = ""; this.waiting = /** @type {{} | null} */ (null);
    /** The rows drawn, and what they were made from. @type {Item[]} */ this.items = []; this.made = "";
    /** The person did something: the rows may move under the pointer. */ this.asked = true;
    /** Where the pointer is, in the page, and the row it was on when newer rows had to wait. */ this.pointer = -1; this.waits = false; this.over = "";
    /** What can be done with a file now: asked once for all the rows. @type {{ agent: string | null, opens: boolean, editor: boolean }} */ this.can = { agent: null, opens: false, editor: false };
    this.slow = false; this.busy = false;
    if (checking()) return;
    if (this.page.tab) {
      const source = props()?.source, space = spaces().find(s => s.active);
      const pane = source && panes().find(p => p.pane === source);
      if (pane?.cwd && space?.tabs.some(t => t.id === pane.tab)) this.last.set(space.id, { cwd: pane.cwd, on: space.machine });
    }
    // A broadcast reaches both copies. With Files enabled, core always shows the column for Undo.
    commands(cx, { focus: () => this.nav.focus(), undo: cx => { if (this.page.tab === !isOn("files")) this.undo(cx); } });
    cx.timer.every(TICK, cx => { this.sync(cx); this.folder?.look(cx, cx => this.done(cx)); });
    cx.spawn(async cx => this.sync(cx));
  }

  /* ---------- the folder ---------- */

  /** What to show now. A pane whose repository isn't known yet changes nothing in the page of its space. */
  place() {
    if (!this.page.here()) return null;
    const { folder } = this, place = placeOf({ spaces: spaces(), panes: panes(), focused: focused(), home: home() }, this.last, (dir, on) => this.tops.get(dir, on));
    const here = place && this.last.get(place.space);
    if (this.page.tab && place && here) remembered.set(place.space, here);
    return place && !place.sure && folder && place.space === this.space ? { ...place, key: folder.key } : place;
  }
  /** Looks for the repository of the pane, at most now and then. @param {import("./where.js").Place} place @param {AsyncContext | Context} cx */
  seek({ ask, on }, cx) { if (ask !== null) cx.spawn(async (/** @type {AsyncContext} */ cx) => { if (await this.tops.refresh(ask, on)) this.sync(cx); }); }
  /** After SILENT, says that it reads. @param {() => boolean} still @param {AsyncContext | Context} cx */
  later(still, cx) { this.slow = false; cx.timer.after(SILENT, cx => { if (still()) { this.slow = true; cx.notify(); } }); }

  /** Shows the folder of the moment. Not from render(). @param {AsyncContext | Context} cx */
  sync(cx) {
    const place = this.place(), spot = place ? JSON.stringify([place.space, place.on, place.ask]) : "", key = place?.key ?? null, wait = place !== null && !place.sure && key !== this.folder?.key;
    if (place && (!place.sure || spot !== this.spot)) this.seek(place, cx);
    this.spot = spot;
    if (wait ? this.waiting : !this.waiting && key === (this.folder?.key ?? null)) return;
    if (this.folder) { this.folder.offset = this.list.offset; this.folder.hide(); }
    this.space = place?.space ?? null; this.waiting = null; this.asked = true; this.made = "";
    this.list.still();
    if (wait) { const now = this.waiting = {}; this.folder = null; this.later(() => this.waiting === now, cx); cx.notify(); return; }
    let folder = place && this.kept.get(place.key);
    if (place && !folder) folder = new Folder(place.key, place.root, place.on);
    this.folder = folder ?? null;
    if (!folder) { if (!this.page.tab) publish("files", {}); cx.notify(); return; }
    this.kept.delete(folder.key); this.kept.set(folder.key, folder);
    for (const key of this.kept.keys()) { if (this.kept.size <= KEPT) break; this.kept.delete(key); }
    this.list.scrollTo(folder.offset);
    folder.shown = true;
    if (folder.ready) this.say(folder);
    const now = folder;
    cx.spawn(async (/** @type {AsyncContext} */ cx) => { await askEditor(); cx.notify(); });
    folder.read(/** @type {AsyncContext} */ (cx), cx => this.done(cx));
    this.later(() => this.folder === now && !now.ready, cx);
    cx.notify();
  }
  /** A read ended. @param {AsyncContext} cx */
  done(cx) {
    const { folder } = this;
    if (!folder) return;
    const { state } = folder, top = state.repo ? state.top : "";
    if (state.known && !state.failed) this.tops.put(folder.root, folder.on, top);
    const place = this.place();
    if (!place || place.key !== folder.key) { this.sync(cx); return; }
    // A repository may have been made where the pane is, or the one it was in may be gone.
    if (place.ask !== null && (!top || this.tops.get(place.ask, place.on) !== top)) this.seek(place, cx);
    this.say(folder);
  }
  /** What the icon of the page says while another one shows. @param {Folder} folder */
  say({ state }) { if (!this.page.tab) publish("files", state.repo && !state.failed ? { text: totalText(state), state: state.files.size ? "modified" : null } : {}); }

  /* ---------- the rows ---------- */

  /** Something the person did. @param {Context | AsyncContext} cx @param {(folder: Folder) => void} f */
  act(cx, f) { if (this.folder) { f(this.folder); this.asked = true; cx.notify(); } }

  /** The px widths of the added and removed columns of the rows below: how many figures the widest counts take, measured in the small font. None on a narrow panel, where the empty column of a single-sided count would only crowd the names. @param {import("./parse.js").State} state @returns {[number, number] | undefined} */
  colsOf(state) {
    if (this.nav.width < NARROW) return undefined;
    const [plus, minus] = lineCols(state), { small } = sizes();
    return [textWidth(`+${"0".repeat(plus)}`, small), textWidth(`−${"0".repeat(minus)}`, small)];
  }

  /** @param {Folder} folder @param {[number, number]} [cols] @returns {Item} */
  branchRow(folder, cols) {
    const { state } = folder, only = folder.only && state.files.size > 0, n = state.files.size - state.folders.size, shown = [...folder.files].filter(rel => state.files.has(rel)), many = n > ALL, all = n > 0 && shown.length >= Math.min(n, ALL);
    // The first ones as they are listed: git sorts file10 before file2.
    const first = () => changedRows({ ...folder, shut: new Set(), files: new Set() }).flatMap(line => line.kind === "file" && !line.own ? [line.rel] : []).slice(0, ALL);
    if (state.failed) return { key: "branch", icon: "git-branch", name: "Git didn’t answer", ink: "low", title: "This repository is too large, too slow, or broken: the files are shown without their state." };
    /** @type {Act[]} */ const acts = state.files.size ? [
      { id: "only", icon: "list-filter", name: "Only changes", on: only, act: cx => this.act(cx, f => { f.only = !f.only; f.rev++; }) },
      { id: "all", icon: all ? "fold-vertical" : "unfold-vertical", name: all ? "Hide all diffs" : many ? `Show the first ${ALL} diffs` : "Show all diffs", act: cx => this.act(cx, f => f.showDiffs(all ? shown : first(), !all, cx)) }] : [];
    const name = branchText(state), sum = state.lines.get("") ?? [0, 0], what = state.jj ? "bookmark" : "branch";
    return {
      key: "branch", icon: "git-branch", name: names("branch", name), ink: "front", detail: totalDetail(state, cols), acts,
      say: `${names("branch", name)}, ${state.files.size ? `${some(state.files.size, "file")} changed, ${some(sum[0], "line")} added, ${sum[1]} removed` : "no changes"}`,
      act: cx => this.list.menu(cx, "branch", this.nav.keyboard),
      menu: { label: names("branch", name), rows: m => [...acts.map(a => ({ key: a.id, icon: a.icon, name: a.name, check: a.on, detail: a.on === undefined ? "" : a.on ? "On" : "Off", act: m.go(a.act) })),
        { key: "copy", icon: "copy", name: state.branch ? `Copy the ${what} name` : "Copy its id", act: m.go(cx => copy(cx, state.branch || state.oid, state.branch ? `${what[0].toUpperCase()}${what.slice(1)} name` : "Id")) }] },
    };
  }

  /** What kanade-preview and kanade-editor take for a file of the folder shown: no line meant. @param {Folder} folder @param {string} rel @returns {import("./inspect.js").InspectProps} */
  inspectOf(folder, rel) { return { file: join(folder.root, rel), folder: folder.root, on: folder.on, line: null }; }

  /** What a file or a folder offers. @param {Folder} folder @param {string} rel @param {{ gone?: boolean, dir?: boolean }} o @returns {Act[]} */
  actsOf(folder, rel, { gone = false, dir = false }) {
    const { root, on } = folder, path = join(root, rel), { agent, opens, editor } = this.can, shown = gone || dir ? null : this.inspectOf(folder, rel);
    return [
      ...(shown ? [
        { id: "look", icon: "eye", name: "Quick look", act: () => lookFile(shown) },
        { id: "edit", icon: "square-pen", name: "Edit file", act: () => editFile(shown) },
      ] : []),
      ...(agent ? [{ id: "mention", icon: "at-sign", name: "Mention to the agent", act: (/** @type {Context} */ cx) => mention(cx, agent, path) }] : []),
      ...(gone || dir || !opens ? [] : [{ id: "open", icon: "external-link", name: editor ? "Open in the editor" : "Open in its application", act: (/** @type {Context} */ cx) => { cx.spawn(async () => { await openFile(path, { folder: root, on }).catch(e => sorry("It couldn’t be opened", e)); }); } }]),
    ];
  }
  /** A menu can outlive its row, even across a refresh or a change of space.
   * @param {Folder} folder @param {string} rel */
  stillFile(folder, rel) {
    if (this.closed || this.folder !== folder) return false;
    const place = this.place();
    if (!place || place.key !== folder.key) return false;
    if (!this.page.tab) {
      const now = rightNow();
      if (!now.right.open || (pageNow(place.space, now) !== "files" && lowNow(place.space, now) !== "files")) return false;
    }
    if (folder.state.folders.has(rel) || folder.state.files.get(rel) === "D") return false;
    const listing = folder.listings.get(dirOf(rel)), name = baseOf(rel);
    const entry = listing?.list.find(e => e.name === name);
    // Only changes can show a file before its parent folder has been listed.
    return entry ? !entry.dir && !entry.broken : folder.state.files.has(rel) && (!listing || listing.more);
  }

  /** @param {Folder} folder @param {string} rel @param {Act[]} acts @param {import("./inspect.js").InspectProps | null} [shown] @returns {import("./float.js").MenuSpec} */
  menuOf(folder, rel, acts, shown) {
    return { label: plain(rel), rows: m => [...acts.map(a => ({ key: a.id, icon: a.icon, name: a.name, ...(a.id === "look" ? { detail: "Space" } : a.id === "edit" ? { detail: "E" } : {}), act: m.go(a.act) })),
      ...(shown && isHtml(rel) && !hidden() ? [{ key: "browser", icon: "globe", name: "Open in Browser",
        act: m.go(cx => this.browser.open(cx, shown, () => this.stillFile(folder, rel))) }] : []),
      { key: "copy", icon: "copy", name: "Copy the path", act: m.go(cx => copy(cx, rel, "Path")) },
      canDiscard(folder.state, rel, folder.on) && { key: "discard", gap: 8, icon: "rotate-ccw", name: "Discard changes", act: m.go(cx => this.discard(rel, cx)) }] };
  }

  /** @param {Folder} folder @param {import("./rows.js").Line} line @param {number} gap @param {[number, number]} [cols] @returns {Item} */
  rowOf(folder, line, gap, cols) {
    const { rel, lv } = line, { state } = folder;
    if (line.kind === "folder") {
      const sum = line.open ? undefined : state.counts.get(rel), acts = line.gone ? [] : this.actsOf(folder, line.end, { dir: true }), flip = (/** @type {Context} */ cx) => this.act(cx, f => f.flipFolder(rel, cx)), numbers = linesDetail(state.lines.get(rel), cols), detail = sum ? (numbers.length ? numbers : some(sum[0], "file")) : "";
      return { key: `d/${rel}`, lv, gap, icon: fileIcon(rel, true, line.open), name: line.name, weight: 500, ink: line.gone ? "low" : "rest", dim: line.dim, gone: line.gone, open: line.open, act: flip, unfold: flip, detail, ...(line.dim && !detail ? { trail: "eye-off" } : {}),
        state: sum ? sum[1] === sum[0] ? "added" : "modified" : null, say: `${line.name}, folder${line.dim ? ", ignored" : ""}${sum ? `, ${some(sum[0], "file")} changed` : ""}`, title: line.dim ? `${plain(line.end)}, ignored` : line.end.includes("/") ? plain(line.end) : undefined, menu: () => this.menuOf(folder, line.end, acts) };
    }
    if (line.kind === "file") {
      const { letter, name } = line, gone = letter === "D", [mark, said] = letter ? SAID[letter] : [null, line.broken ? "broken link" : ""], acts = this.actsOf(folder, rel, { gone, dir: line.own }), shown = gone || line.own ? null : this.inspectOf(folder, rel), flip = (/** @type {Context} */ cx) => this.act(cx, f => f.flipFile(rel, cx));
      const lines = linesOf(state.lines.get(rel)), numbers = linesDetail(state.lines.get(rel), cols), from = state.from.get(rel), status = !letter && line.dim ? "ignored" : "", detail = numbers.length ? numbers : (letter === "?" || letter === "D" ? "" : said) || (state.binary.has(rel) ? "binary" : "");
      // Three hover slots: keep the external opener beside Look and Edit. Mention stays in the menu.
      const hover = acts.length > 3 ? acts.filter(a => a.id !== "mention") : acts;
      return { key: `f/${rel}`, lv, gap, icon: line.own ? "folder-git-2" : fileIcon(rel), name, ...(line.own ? {} : { keepExt: true }), ink: gone || line.dim ? "low" : letter ? "front" : "rest", dim: line.dim, gone, state: mark, detail, ...(line.dim && !detail ? { trail: "eye-off" } : {}), acts: hover, menu: () => this.menuOf(folder, rel, acts, line.broken ? null : shown),
        say: [name, status, said, lines].filter(Boolean).join(", "), title: from ? `${plain(from)} → ${plain(rel)}` : line.dim ? `${plain(rel)}, ignored` : undefined, ...(shown ? { keys: { space: () => lookFile(shown), e: () => editFile(shown) } } : {}), ...(line.own ? {} : { act: flip, unfold: flip, open: folder.files.has(rel) }) };
    }
    if (line.kind === "code") return codeBlock(this.list, `c/${rel}/${line.from}`, line);
    if (line.kind === "say") return sayBlock(`s/${rel}`, line.text, lv);
    if (line.kind === "rest") {
      const full = folder.long.has(rel), name = line.more < 0 ? "More lines" : some(line.more, "more line");
      return { key: `r/${rel}`, lv, icon: "ellipsis", name, ink: "low", detail: full ? "too many to show" : "", ...(full ? {} : { act: cx => this.act(cx, f => f.lengthen(rel, cx)) }) };
    }
    // Of the changed files alone: they are too many, and there is nothing to unfold. Without a change the filter is off, stale or not, and the plain tree widens.
    const only = folder.only && state.files.size > 0, wider = !only && line.more > 0;
    return { key: `m/${rel}`, lv, gap, icon: "ellipsis", name: line.more < 0 ? "More files" : some(line.more, only ? "more changed file" : "more file"), ink: "low", state: line.changed ? "modified" : null, detail: line.changed && !only ? `${line.changed} changed` : "",
      ...(wider ? { act: cx => this.act(cx, f => { f.wide.set(rel, (f.wide.get(rel) ?? 0) + WIDER); f.rev++; }) } : { title: "Too many to show here" }) };
  }

  /** @returns {Item[]} */
  build() {
    const { folder } = this;
    if (!folder) return !this.waiting ? [{ key: "none", icon: "folder", name: "No folder here", ink: "low" }] : this.slow ? [{ key: "none", icon: "folder", name: "Looking for a repository…", ink: "low" }] : [];
    if (!folder.ready) return this.slow ? [{ key: "none", icon: "folder", name: plain(baseOf(folder.root)) || "/", detail: "reading…", ink: "low" }] : [];
    const { state } = folder, only = folder.only && state.files.size > 0, lines = only ? changedRows(folder) : treeRows(folder), cols = this.colsOf(state), head = state.repo ? [this.branchRow(folder, cols)] : [];
    // Breathing room under the branch row: the tree starts a section down, not a row down.
    const out = [...head, ...lines.map((line, n) => this.rowOf(folder, line, !n && head.length ? 10 : 0, cols))];
    if (lines.length >= ROWS) out.push({ key: "end", gap: 6, icon: "ellipsis", name: "More than can be shown", detail: "fold a folder", ink: "low" });
    if (only) out.push({ key: "rest", gap: 6, icon: "eye", name: "Files without changes", say: "Show the files without changes", ink: "low", act: cx => this.act(cx, f => { f.only = false; f.rev++; }) });
    if (!lines.length) out.push({ key: "none", gap: head.length ? 6 : 0, icon: "folder", name: "Nothing in this folder", ink: "low" });
    return out;
  }

  /** The rows to draw. Newer ones wait while they would move the one under the pointer, unless the person asked for them. */
  rows() {
    const { folder } = this;
    if (folder) this.can = { agent: agentHere(folder.on), opens: canOpen(folder.on), editor: hasEditor(folder.on) };
    const made = folder ? JSON.stringify([folder.key, folder.rev, this.slow, this.can, names("branch", "x"), sizes().compact, this.nav.width >= NARROW]) : `none ${Boolean(this.waiting)} ${this.slow}`;
    if (made === this.made) return this.items;
    const next = this.build();
    if (!this.asked && this.nav.inside && !this.fits(next)) {
      this.waits = true;
      // The total is above them all: it can always say the truth.
      if (this.items[0]?.key === "branch" && next[0]?.key === "branch") this.items = [next[0], ...this.items.slice(1)];
      return this.items;
    }
    this.made = made; this.asked = false; this.waits = false;
    return this.items = next;
  }
  /** The row under the pointer. */
  under() {
    const y = this.pointer / zoom() - sizes().page + this.list.offset;
    if (this.pointer < 0) return null;
    for (const [key, slot] of this.list.slots) if (slot.until === undefined && y >= slot.y && y < slot.y + slot.h) return { key, y: slot.y };
    return null;
  }
  /** @param {Item[]} next */
  fits(next) {
    const at = this.under(), { row } = sizes();
    if (!at) return true;
    let y = 0;
    for (const item of next) { y += item.gap ?? 0; if (item.key === at.key) return y === at.y; y += item.h ?? row; }
    return false;
  }

  /* ---------- giving up a change ---------- */

  /** @param {string} rel @param {Context} cx */
  discard(rel, cx) {
    const { folder } = this, tab = this.page.owner;
    if (!folder || this.busy) return;
    this.busy = true;
    cx.spawn(async cx => {
      try {
        const given = await giveUp(folder.state, rel, folder.on);
        setShared(GIVEN, given);
        offerUndo("kanade-files", "Changes discarded", "files", tab);
      } catch (e) { sorry("The changes are still there", e); }
      this.busy = false; this.again(folder, cx);
    });
  }
  /** @param {AsyncContext} cx */
  undo(cx) {
    const given = /** @type {import("./discard.js").Given | null} */ (shared(GIVEN));
    if (given?.v !== 1 || this.busy) return;
    this.busy = true;
    cx.spawn(async cx => {
      try {
        await takeBack(given);
        // A discard in another copy may already have offered its own Undo.
        if (/** @type {import("./discard.js").Given | null} */ (shared(GIVEN))?.id === given.id) setShared(GIVEN, null);
      } catch (e) { sorry("Undo did nothing", e); }
      this.busy = false; this.again(this.folder, cx);
    });
  }
  /** Reads again what the person just changed. @param {Folder | null} folder @param {AsyncContext} cx */
  again(folder, cx) { folder?.read(cx, cx => { if (folder === this.folder) { this.asked = true; this.done(cx); } }); }

  /** @param {Context} cx */
  render(cx) {
    const { nav, list } = this, s = sizes(), p = palette();
    const place = checking() ? null : this.place();
    if (!checking() && (place?.sure === false || (place?.key ?? null) !== (this.folder?.key ?? null))) cx.timer.after(0, cx => this.sync(cx));
    list.set(this.rows());
    const body = div().size_full().bg(p.chrome).pt(s.page).child(list.scroll(cx, { width: nav.width, height: Math.max(0, nav.height - s.page) }));
    return nav.attach(div().size_full().bg(p.chrome).child(this.page.root(body, nav.width))).on_mouse_move((e, cx) => {
      this.pointer = e.local_position.y;
      const over = this.waits ? this.under()?.key ?? "" : "";
      if (this.waits && over !== this.over) { this.over = over; cx.notify(); }
    });
  }
}

export default class Files extends View {
  /** @param {any} _props @param {AsyncContext} cx */
  init(_props, cx) { this.view = new FilesPage(cx); }
  close() { if (this.view) this.view.closed = true; }
  /** @param {Context} cx */
  render(cx) { return this.view?.render(cx) ?? div(); }
}
