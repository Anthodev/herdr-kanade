// kanade-sessions: the page "Sessions" of the right column. Past conversations of the agents in the folders of the space,
// an extract that unfolds, taking one up again in a tab; one that runs leads to its tab instead. Lot 8.
//
// Block     `sessions` { part: "page" }, in right-stack or right-stack-2: kanade-core moves it, the copy goes on
// Tab       { part: "tab" }: reads independently; the column alone publishes its count and answers Go to.
// Commands  focus
// Writes    kanade.news.sessions (publish("sessions", …)), kanade.sessions.show (back to null, once shown),
//           kanade.sessions.scope (the panel's Space / Repository / All, space by default)
// Reads     spaces(), panes(), agents(), kanade.right, kanade.slide (through Page), kanade.sessions.show (showSession() of
//           sessions.js); the agents' own files, never written
// Files     main.js: the view, and when it reads. sessions.js (of lib/): reading. actions.js: resuming, copying.
//           sessions.js comes from Herdr's own mod: licenses/ here, and `cloned_from` in mod.json
// Not here  the title of the page and its icon: kanade-strip
import { View, div } from "gpui-kit";
import { agents, checking, home, panes, setShared, shared, spaces, window } from "herdr";
import { copy, quoted, resume, show, sorry } from "./actions.js";
import { stateOf } from "./bar.js";
import { commands } from "./bus.js";
import { Floats } from "./float.js";
import { List } from "./list.js";
import { hidden, names } from "./names.js";
import { Nav } from "./nav.js";
import { Page } from "./page.js";
import { topOf } from "./repo.js";
import { lowNow, pageNow, publish, rightNow } from "./right.js";
import { AGENT_NAMES, SCOPE_KEY, SCOPE_LABELS, SHOW, commandOf, foldersOf, listSessions, liveSessions, logoOf, readExtract, sameFolders, scopeOf, scopedRoots, sessionAsked, settleTops, topKey, unaskedTops } from "./sessions.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";
import { everyMinute, since } from "./time.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("./list.js").Item} Item @typedef {import("./row.js").Act} Act @typedef {import("./sessions.js").Session} Session */
/** @typedef {{ at: number, size: number, asked: string, said: string, failed: boolean }} Extract */
/** As in listSessions: several writes can share a timestamp. @param {Extract | Session | undefined} was @param {Session} s */
const sameVersion = (was, s) => was?.at === s.at && was.size === s.size;
/**
 * What is kept of a space. `scope`/`roots`: what is listed (roots null: every session). `spaceFolders`: the space's own folders, where `folders` keeps that name. `most`: how many are asked for. `drawn`: those shown, in their order. `extracts`: of those unfolded.
 * @typedef {{ id: string, on: string | null, scope: string, spaceFolders: string[], folders: string[], roots: string[] | null, sessions: Map<string, Session>, drawn: Map<string, Session>, more: boolean, most: number, live: Map<string, string>, open: Set<string>, extracts: Map<string, Extract>, offset: number, ready: boolean, failed: boolean }} Kept
 */
/** ms: the clock; between two reads; how long a first one stays silent; how long the same session isn't resumed again. Spaces kept; sessions at first. */
const TICK = 2000, EVERY = 20_000, SILENT = 400, TWICE = 1500, SPACES = 12, MOST = 200;
/** Characters of what was asked, and answered; lines of the answer. */
const ASKED = 90, SAID = 220, LINES = 5;

/** Words alone: the marks of Markdown say nothing here. @param {string} text */
const prose = text => text.replace(/^\s*```.*$/gm, "").replace(/^\s*#+\s+/gm, "").replace(/\*\*|`/g, "").replace(/\n\s*\n/g, "\n").trim();
const clip = (/** @type {string} */ text, /** @type {number} */ n) => text.length > n ? `${text.slice(0, n).replace(/\s+\S*$/, "")}…` : text;

export class SessionsPage {
  /** @param {AsyncContext} cx */
  constructor(cx) {
    this.floats = new Floats(cx); this.page = new Page("sessions");
    this.list = new List({ id: "sessions", floats: this.floats });
    this.nav = new Nav(cx, () => [this.list], { floats: this.floats, width: 320 });
    /** The last ones shown are last. @type {Map<string, Kept>} */ this.kept = new Map();
    /** @type {Kept | null} */ this.now = null;
    /** Nav falls back to Scope while the rows are loading. @type {Nav["cursor"]} */ this.restore = null;
    /** What the last read was made for: other folders, other agents, and it is due. */ this.read = ""; this.due = 0; this.busy = false; this.slow = false;
    /** The person did something: the rows may move under the pointer. */ this.asked = true;
    /** @type {{ path: string, at: number }} */ this.resumed = { path: "", at: 0 };
    /** Repo tops kept (by topKey) and those in flight: one page, every space it follows, so A to B to A while git answers still widens A. @type {Map<string, string>} */ this.tops = new Map();
    /** @type {Set<string>} */ this.pending = new Set();
    if (checking()) return;
    commands(cx, { focus: () => this.nav.focus() });
    cx.timer.every(TICK, cx => this.look(cx));
    everyMinute(cx, () => this.seen());
    cx.spawn(async cx => this.look(cx));
  }

  /* ---------- when ---------- */

  /** Whether the page is in front of someone. */
  seen() {
    const w = window(), space = spaces().find(s => s.active);
    if (w?.visible === false || w?.active === false) return false;
    // No space shown: only `all` has anything to read, locally.
    if (!space) return scopeOf(shared(SCOPE_KEY)) === "all" && (this.page.tab ? this.page.here() : true);
    if (this.page.tab) return this.page.here();
    const right = rightNow();
    return Boolean(right.right.open && (pageNow(space.id, right) === "sessions" || lowNow(space.id, right) === "sessions"));
  }
  /** Follows the space, and reads when it is due and someone looks. Not from render(). @param {AsyncContext} cx */
  look(cx) {
    if (!this.page.here()) return;
    const space = spaces().find(s => s.active);
    this.enter(space ?? null, cx);
    const { now } = this;
    if (!now || this.busy || !this.seen()) return;
    this.raise(cx);
    const read = this.wants(now);
    if (!now.ready || read !== this.read || Date.now() >= this.due) this.load(now, read, cx);
    // A lookup can finish without widening the roots, hence without another load.
    else if (this.asked && now.scope === "repository") this.settlePaths(now);
  }
  /** @param {Kept} now */
  wants = now => JSON.stringify([now.id, now.on, now.scope, now.spaceFolders, now.roots, now.most, agents().map(a => [a.address, a.app])]);

  /** @param {import("herdr").SpaceInfo | null} space @param {AsyncContext} cx */
  enter(space, cx) {
    // A changed scope — or roots a settled top just widened — starts fresh: even a read still in flight belongs to the old rows. What was unfolded in the same place stays unfolded, by path; the cursor is a path too (Nav).
    const scope = scopeOf(shared(SCOPE_KEY)), on = space ? space.machine : null;
    const spaceFolders = space ? foldersOf(space, panes(), home()) : [];
    const roots = scopedRoots(scope, spaceFolders, this.tops, on), id = space?.id ?? "", was = this.kept.get(id);
    const keep = was && was.on === on && sameFolders(was.spaceFolders, spaceFolders) ? was : undefined;
    const same = keep && keep.scope === scope && (keep.roots === null || roots === null ? keep.roots === roots : sameFolders(keep.roots, roots));
    const now = space || scope === "all" ? (same ? keep :
      { id, on, scope, spaceFolders, folders: spaceFolders, roots, sessions: new Map(), drawn: new Map(), more: false, most: keep?.most ?? MOST, live: new Map(),
        open: new Set(keep?.open), extracts: new Map(keep?.extracts), offset: keep?.offset ?? 0, ready: false, failed: false }) : null;
    if (this.now === now) return;
    const { cursor } = this.nav;
    if (keep !== this.now) this.restore = null;
    else if (cursor && keep.drawn.has(cursor.key)) this.restore = cursor;
    if (this.now) this.now.offset = this.list.offset;
    this.now = now;
    this.asked = true; this.slow = false; this.list.still();
    if (now) {
      this.kept.delete(now.id); this.kept.set(now.id, now);
      for (const id of this.kept.keys()) { if (this.kept.size <= SPACES) break; this.kept.delete(id); }
      this.list.scrollTo(now.offset);
    }
    this.say(); cx.notify();
  }
  /** The panel's Space / Repository / All: kept shared, so the page and its tab agree. @param {string} value @param {Context} cx */
  setScope(value, cx) {
    const next = scopeOf(value);
    if (next === scopeOf(shared(SCOPE_KEY))) return;
    setShared(SCOPE_KEY, next); this.asked = true;
    this.look(cx); cx.notify();
  }
  /** Asks for the repos of the shown space's folders, `repository` only. An answer landing after the space moved rescopes what is current now (look), never a stale snapshot. @param {AsyncContext} cx */
  raise(cx) {
    const now = this.now; if (!now || now.scope !== "repository") return;
    const asked = unaskedTops(this.tops, this.pending, now.spaceFolders, now.on); if (!asked.length) return;
    const on = now.on;
    cx.spawn(async cx => { await settleTops(this.tops, this.pending, asked, async folder => {
      const dir = folder === "~" || folder === "" ? (on ? folder : home()) : folder;
      return dir === "~" || dir === "" ? folder : topOf(dir, on);
    }, () => { this.asked = true; this.look(cx); }, on); });
  }
  /** What the title of the page says, and its icon while another one shows. */
  say() { const { now } = this; if (!this.page.tab) publish("sessions", now?.ready && now.sessions.size ? { text: `${now.sessions.size}${now.more ? "+" : ""}` } : {}); }

  /** @param {Kept} now @param {string} read @param {AsyncContext} cx */
  load(now, read, cx) {
    const began = Date.now();
    this.busy = true; this.read = read;
    if (!now.ready) cx.timer.after(SILENT, cx => { if (this.now === now && !now.ready) { this.slow = true; cx.notify(); } });
    cx.spawn(async cx => {
      try {
        const [{ sessions, more }, live] = await Promise.all([listSessions({ on: now.on, folders: now.roots, most: now.most }), liveSessions(now.on)]);
        now.sessions = new Map(sessions.map(s => [s.path, s])); now.more = more; now.live = live; now.failed = false;
      } catch (e) { now.failed = true; console.warn("kanade-sessions:", String(/** @type {any} */ (e)?.message ?? e)); }
      now.ready = true; this.busy = false;
      // A slow machine is asked less often.
      this.due = Date.now() + Math.max(EVERY, 10 * (Date.now() - began));
      if (this.now === now) {
        this.sort(now); this.say(); this.extracts(now, cx);
      } else this.look(cx);
      cx.notify();
    });
  }
  /** The rows in their order, the newest first. Under the pointer they stay where they are, unless the person asked. @param {Kept} now */
  sort(now) {
    if (this.nav.inside && !this.asked && now.drawn.size) { for (const path of now.drawn.keys()) { const s = now.sessions.get(path); if (s) now.drawn.set(path, s); } return; }
    // A session picked from the interim list takes precedence over the old cursor.
    if (this.nav.cursor && now.drawn.has(this.nav.cursor.key)) this.restore = null;
    now.drawn = new Map(now.sessions);
    this.settlePaths(now);
    // A requested change of scope needn't wait for the pointer to leave.
    if (this.asked) for (const path of now.open) {
      const s = now.sessions.get(path);
      if (s && !sameVersion(now.extracts.get(path), s)) now.extracts.delete(path);
    }
    this.asked = false;
  }
  /** Only a complete listing can rule out a path. @param {Kept} now */
  settlePaths(now) {
    if (this.restore && now.drawn.has(this.restore.key)) {
      this.nav.cursor = this.restore;
      if (this.nav.keyboard) this.list.reveal(this.restore.key);
      this.restore = null;
    }
    if (now.failed || now.more || (now.scope === "repository" && now.spaceFolders.some(f => this.pending.has(topKey(now.on, f))))) return;
    this.restore = null;
    for (const path of now.open) if (!now.drawn.has(path)) { now.open.delete(path); now.extracts.delete(path); }
  }

  /* ---------- an extract ---------- */

  /** Reads those that are unfolded, once more when their session went on. @param {Kept} now @param {AsyncContext} cx */
  extracts(now, cx) {
    for (const path of now.open) { const s = now.sessions.get(path), was = now.extracts.get(path); if (s && !sameVersion(was, s) && !(was && this.nav.inside)) cx.spawn(async cx => { await this.extract(now, s); cx.notify(); }); }
  }
  /** @param {Kept} now @param {Session} s @returns {Promise<Extract>} */
  async extract(now, s) {
    const was = now.extracts.get(s.path);
    if (was && sameVersion(was, s) && !was.failed) return was;
    const { at, size, path } = s;
    const read = await readExtract(s).then(e => ({ at, size, ...e, failed: false }), () => ({ at, size, asked: "", said: "", failed: true }));
    if (this.kept.get(now.id) === now && now.open.has(path) && sameVersion(now.sessions.get(path), s)) now.extracts.set(path, read);
    return read;
  }
  /** @param {Session} s @param {Context} cx */
  flip(s, cx) {
    const { now } = this;
    if (!now) return;
    if (now.open.delete(s.path)) now.extracts.delete(s.path);
    else { now.open.add(s.path); this.extracts(now, /** @type {any} */ (cx)); }
    cx.notify();
  }

  /* ---------- the rows ---------- */

  /** @param {Session} s @param {{ beside?: boolean, fork?: boolean }} o @param {Context} cx */
  resume(s, o, cx) {
    // The second click of a double one, before the tab is there.
    if (this.resumed.path === s.path && Date.now() - this.resumed.at < TWICE) return;
    this.resumed = { path: s.path, at: Date.now() };
    cx.spawn(async () => { await resume(s, o); });
  }
  /** @param {Kept} now @param {Session} s @param {string | null} terminal it runs in @returns {Act[]} */
  actsOf(now, s, terminal) {
    return [terminal ? { id: "show", icon: "corner-down-left", name: "Go to its tab", act: () => show(terminal) } : { id: "resume", icon: "circle-play", name: "Resume in a new tab", act: cx => this.resume(s, {}, cx) },
      { id: "extract", icon: "copy", name: "Copy the extract", act: cx => { cx.spawn(async cx => { const { asked, said } = await this.extract(now, s); if (asked || said) copy(cx, [asked, said].filter(Boolean).join("\n\n"), "Extract"); else sorry("Nothing to copy"); }); } }];
  }
  /** @param {Kept} now @param {Session} s @param {string | null} terminal @returns {import("./float.js").MenuSpec} */
  menuOf(now, s, terminal) {
    const [first, extract] = this.actsOf(now, s, terminal);
    return { label: names("title", s.title), rows: m => [
      { key: first.id, icon: first.icon, name: first.name, act: m.go(first.act) },
      !terminal && { key: "beside", icon: "columns-2", name: "Resume on the right", act: m.go(cx => this.resume(s, { beside: true }, cx)) },
      { key: "fork", icon: "git-fork", name: "Fork in a new tab", act: m.go(cx => this.resume(s, { fork: true }, cx)) },
      { key: "extract", gap: 8, icon: extract.icon, name: extract.name, act: m.go(extract.act) },
      { key: "command", icon: "terminal", name: "Copy the command", act: m.go(cx => copy(cx, quoted(commandOf(s)), "Command")) },
      { key: "id", icon: "hash", name: "Copy its id", act: m.go(cx => copy(cx, s.id, "Id")) }] };
  }

  /** Which agent, in which folder below, on which branch. @param {Kept} now @param {Session} s */
  where(now, s) {
    const base = (now.roots ?? now.spaceFolders).find(f => s.cwd === f || s.cwd.startsWith(`${f}/`)), rest = base === undefined ? s.cwd.replace(/^.*\/(?=[^/])/, "") : s.cwd.slice(base.length + 1);
    return [AGENT_NAMES[s.agent], names("project", rest), names("branch", s.branch)].filter(Boolean).join(" · ");
  }
  /** @param {Kept} now @param {Session} s @param {Extract} extract @returns {Item} */
  blockOf(now, s, { asked, said, failed }) {
    const size = sizes(), secret = hidden(), same = asked.replace(/\s+/g, " ") === s.title, none = failed ? "It can’t be read." : secret ? "What was said is hidden with the names." : !asked && !said ? "Nothing was said in it." : "";
    return { key: `x/${s.path}`, draw: () => {
      const p = palette(), text = (/** @type {string} */ words, /** @type {import("./color.js").Color} */ ink) => div().w_full().text_color(ink).child(words);
      return div().w_full().pt(2).pb(8).pl(size.x.name).pr(size.x.end).text_size(size.text).line_height(`${size.line}px`).flex().flex_col().gap(4)
        .children(none ? [text(none, p.dim)] : [asked && !same && text(clip(prose(asked).replace(/\s+/g, " "), ASKED), p.dim), said && text(clip(prose(said).split("\n").slice(0, LINES).join("\n"), SAID), p.muted)].filter(Boolean))
        .child(div().w_full().truncate().text_size(size.small).text_color(p.dim).child(this.where(now, s)));
    } };
  }
  /** @param {Kept} now @param {Session} s @param {ReturnType<typeof agents>} all @returns {Item[]} */
  rowsOf(now, s, all) {
    const agent = all.find(a => a.address === now.live.get(s.id)), terminal = agent?.address ?? null, name = names("title", s.title), open = now.open.has(s.path), extract = open && now.extracts.get(s.path), flip = (/** @type {Context} */ cx) => this.flip(s, cx), age = since(s.at);
    return [{ key: s.path, icon: logoOf(s.agent), name, ink: agent ? "front" : "rest", detail: agent ? "running" : age, state: agent ? stateOf(agent.status) : null, say: `${name}, ${AGENT_NAMES[s.agent]}, ${agent ? "running" : age}`,
      act: flip, unfold: flip, open, acts: this.actsOf(now, s, terminal), menu: () => this.menuOf(now, s, terminal) }, ...(extract ? [this.blockOf(now, s, extract)] : [])];
  }

  /** The Scope row: Space / Repository / All, above the list, keyboard and pointer alike (a seg row). @returns {Item} */
  scopeRow() {
    const scope = this.now?.scope ?? scopeOf(shared(SCOPE_KEY));
    return { key: "scope", gap: 6, name: "Scope", seg: { value: scope, choices: SCOPE_LABELS, set: (value, cx) => this.setScope(value, cx) } };
  }
  /** @returns {Item[]} */
  rows() {
    const { now } = this, scope = this.scopeRow(), say = (/** @type {string} */ name, detail = "", title = "") => [scope, /** @type {Item} */ ({ key: "none", icon: "messages-square", name, ink: "low", detail, ...(title && { title }) })];
    if (!now) return say("No sessions here");
    if (!now.ready) return this.slow ? say("Sessions", "reading…") : [scope];
    const all = agents(), list = [...now.drawn.values()].flatMap(s => this.rowsOf(now, s, all));
    if (!list.length) {
      if (now.failed) return say("Sessions can’t be read here", "", "This machine didn’t answer, or it runs Windows without WSL.");
      const where = now.scope === "all" ? "on this machine" : now.scope === "repository" ? "in this space’s folders and their repositories" : "in the folders of this space";
      return say("No sessions here", "", `Those of Claude Code, Codex, OMO, OMP and Pi, started ${where}.`);
    }
    if (now.more) list.push({ key: "more", gap: 6, icon: "ellipsis", name: "Older sessions", ink: "low", detail: this.busy ? "reading…" : "", act: cx => { now.most += MOST; this.asked = true; cx.spawn(async cx => this.look(cx)); } });
    return [scope, ...list];
  }

  /** Go to asks for a session: unfolded, in sight, with the keyboard. @param {AsyncContext} cx */
  answer(cx) {
    const path = sessionAsked(shared(SHOW)), { now } = this;
    if (!path || !now?.ready) return;
    const s = now.sessions.get(path);
    if (!s) {
      // A recent session of Space may be much further back in Repository or All.
      if (now.more && !now.failed && !this.busy && this.seen()) {
        now.most *= 2; this.asked = true; this.look(cx);
      }
      return;
    }
    // Not a row yet: at the next drawing.
    if (!this.list.has(s.path)) { this.asked = true; this.sort(now); cx.notify(); return; }
    setShared(SHOW, null);
    now.open.add(s.path); this.extracts(now, cx); this.nav.focus(s.path); cx.notify();
  }

  /** @param {Context} cx */
  render(cx) {
    const { nav, list, now } = this, s = sizes(), p = palette();
    if (!checking()) {
      // Shown again, another space, another agent: at once, not at the next tick.
      if (now?.id !== spaces().find(x => x.active)?.id || (now && !this.busy && (Date.now() >= this.due || this.read !== this.wants(now)))) cx.timer.after(0, cx => this.look(cx));
      if (!this.page.tab && now?.ready && shared(SHOW)) cx.timer.after(0, cx => this.answer(cx));
      // The pointer left: what waited for it takes its place.
      if (now && !nav.inside && !this.busy && [...now.drawn.keys()].join() !== [...now.sessions.keys()].join()) this.sort(now);
    }
    list.set(this.rows());
    const body = div().size_full().pt(s.page).child(list.scroll(cx, { width: nav.width, height: Math.max(0, nav.height - s.page) }));
    return nav.attach(div().size_full().bg(p.chrome).child(this.page.root(body, nav.width)));
  }
}

export default class Sessions extends View {
  /** @param {any} _props @param {AsyncContext} cx */
  init(_props, cx) { this.view = new SessionsPage(cx); }
  /** @param {Context} cx */
  render(cx) { return this.view?.render(cx) ?? div(); }
}
