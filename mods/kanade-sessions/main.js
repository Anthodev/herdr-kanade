// kanade-sessions: the page "Sessions" of the right column. Past conversations of the agents in the folders of the space,
// an extract that unfolds, taking one up again in a tab; one that runs leads to its tab instead. Lot 8.
//
// Block     `sessions` { part: "page" }, in right-stack or right-stack-2: kanade-core moves it, the copy goes on
// Tab       { part: "tab" }: reads independently; the column alone publishes its count and answers Go to.
// Commands  focus
// Writes    kanade.news.sessions (publish("sessions", …)), kanade.sessions.show (back to null, once shown)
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
import { lowNow, pageNow, publish, rightNow } from "./right.js";
import { AGENT_NAMES, SHOW, commandOf, listSessions, liveSessions, logoOf, readExtract, sessionAsked } from "./sessions.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";
import { everyMinute, since } from "./time.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("./list.js").Item} Item @typedef {import("./row.js").Act} Act @typedef {import("./sessions.js").Session} Session */
/** `at`: the session's when it was read. @typedef {{ at: number, asked: string, said: string, failed: boolean }} Extract */
/**
 * What is kept of a space. `most`: how many are asked for. `drawn`: those shown, in their order. `extracts`: of those unfolded.
 * @typedef {{ id: string, on: string | null, folders: string[], sessions: Map<string, Session>, drawn: Map<string, Session>, more: boolean, most: number, live: Map<string, string>, open: Set<string>, extracts: Map<string, Extract>, offset: number, ready: boolean, failed: boolean }} Kept
 */
/** ms: the clock; between two reads; how long a first one stays silent; how long the same session isn't resumed again. Spaces kept; sessions at first. */
const TICK = 2000, EVERY = 20_000, SILENT = 400, TWICE = 1500, SPACES = 12, MOST = 200;
/** Characters of what was asked, and answered; lines of the answer. */
const ASKED = 90, SAID = 220, LINES = 5;

/** Words alone: the marks of Markdown say nothing here. @param {string} text */
const prose = text => text.replace(/^\s*```.*$/gm, "").replace(/^\s*#+\s+/gm, "").replace(/\*\*|`/g, "").replace(/\n\s*\n/g, "\n").trim();
const clip = (/** @type {string} */ text, /** @type {number} */ n) => text.length > n ? `${text.slice(0, n).replace(/\s+\S*$/, "")}…` : text;

/** Where a space works: the folder it was made for, unless that is the home, and those its terminals are in now. @param {import("herdr").SpaceInfo} space @param {import("herdr").PaneInfo[]} all @param {string} own the home of this computer */
export function foldersOf(space, all, own) {
  const tabs = new Set(space.tabs.map(tab => tab.id)), machine = (/** @type {string} */ t) => t.includes("/") ? t.slice(0, t.lastIndexOf("/")) : null;
  const live = all.flatMap(p => p.terminal && p.cwd && tabs.has(p.tab) && machine(p.terminal) === space.machine ? [p.cwd] : []);
  const folders = new Set([...(space.folder && (space.machine || space.folder !== own) ? [space.folder] : []), ...live]);
  return folders.size ? [...folders].sort() : ["~"];
}

export class SessionsPage {
  /** @param {AsyncContext} cx */
  constructor(cx) {
    this.floats = new Floats(cx); this.page = new Page("sessions");
    this.list = new List({ id: "sessions", floats: this.floats });
    this.nav = new Nav(cx, () => [this.list], { floats: this.floats, width: 320 });
    /** The last ones shown are last. @type {Map<string, Kept>} */ this.kept = new Map();
    /** @type {Kept | null} */ this.now = null;
    /** What the last read was made for: other folders, other agents, and it is due. */ this.read = ""; this.due = 0; this.busy = false; this.slow = false;
    /** The person did something: the rows may move under the pointer. */ this.asked = true;
    /** @type {{ path: string, at: number }} */ this.resumed = { path: "", at: 0 };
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
    if (!space || w?.visible === false || w?.active === false) return false;
    if (this.page.tab) return this.page.here();
    const right = rightNow();
    return Boolean(right.right.open && (pageNow(space.id, right) === "sessions" || lowNow(space.id, right) === "sessions"));
  }
  /** Follows the space, and reads when it is due and someone looks. Not from render(). @param {AsyncContext} cx */
  look(cx) {
    if (!this.page.here()) return;
    const space = spaces().find(s => s.active);
    if ((space?.id ?? null) !== (this.now?.id ?? null)) this.enter(space ?? null, cx);
    const { now } = this;
    if (!space || !now || this.busy || !this.seen()) return;
    now.folders = foldersOf(space, panes(), home()); now.on = space.machine;
    const read = this.wants(now);
    if (read !== this.read || Date.now() >= this.due) this.load(now, read, cx);
  }
  /** @param {Kept} now */
  wants = now => JSON.stringify([now.id, now.on, now.folders, now.most, agents().map(a => [a.address, a.app])]);

  /** @param {import("herdr").SpaceInfo | null} space @param {AsyncContext} cx */
  enter(space, cx) {
    if (this.now) this.now.offset = this.list.offset;
    const now = this.now = space && (this.kept.get(space.id) ?? { id: space.id, on: space.machine, folders: [], sessions: new Map(), drawn: new Map(), more: false, most: MOST, live: new Map(), open: new Set(), extracts: new Map(), offset: 0, ready: false, failed: false });
    this.asked = true; this.slow = false; this.list.still();
    if (now) {
      this.kept.delete(now.id); this.kept.set(now.id, now);
      for (const id of this.kept.keys()) { if (this.kept.size <= SPACES) break; this.kept.delete(id); }
      this.list.scrollTo(now.offset);
    }
    this.say(); cx.notify();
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
        const [{ sessions, more }, live] = await Promise.all([listSessions({ on: now.on, folders: now.folders, most: now.most }), liveSessions(now.on)]);
        now.sessions = new Map(sessions.map(s => [s.path, s])); now.more = more; now.live = live; now.failed = false;
      } catch (e) { now.failed = true; console.warn("kanade-sessions:", String(/** @type {any} */ (e)?.message ?? e)); }
      now.ready = true; this.busy = false;
      // A slow machine is asked less often.
      this.due = Date.now() + Math.max(EVERY, 10 * (Date.now() - began));
      if (this.now === now) { this.sort(now); this.say(); this.extracts(now, cx); }
      cx.notify();
    });
  }
  /** The rows in their order, the newest first. Under the pointer they stay where they are, unless the person asked. @param {Kept} now */
  sort(now) {
    if (this.nav.inside && !this.asked && now.drawn.size) { for (const path of now.drawn.keys()) { const s = now.sessions.get(path); if (s) now.drawn.set(path, s); } return; }
    now.drawn = new Map(now.sessions); this.asked = false;
    for (const path of now.open) if (!now.sessions.has(path)) { now.open.delete(path); now.extracts.delete(path); }
  }

  /* ---------- an extract ---------- */

  /** Reads those that are unfolded, once more when their session went on. @param {Kept} now @param {AsyncContext} cx */
  extracts(now, cx) {
    for (const path of now.open) { const s = now.sessions.get(path), was = now.extracts.get(path); if (s && was?.at !== s.at && !(was && this.nav.inside)) cx.spawn(async cx => { await this.extract(now, s); cx.notify(); }); }
  }
  /** @param {Kept} now @param {Session} s @returns {Promise<Extract>} */
  async extract(now, s) {
    const was = now.extracts.get(s.path);
    if (was?.at === s.at && !was.failed) return was;
    const read = await readExtract(s).then(e => ({ at: s.at, ...e, failed: false }), () => ({ at: s.at, asked: "", said: "", failed: true }));
    if (now.open.has(s.path)) now.extracts.set(s.path, read);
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
    const base = now.folders.find(f => s.cwd === f || s.cwd.startsWith(`${f}/`)), rest = base === undefined ? s.cwd.replace(/^.*\/(?=[^/])/, "") : s.cwd.slice(base.length + 1);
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

  /** @returns {Item[]} */
  rows() {
    const { now } = this, say = (/** @type {string} */ name, detail = "", title = "") => [/** @type {Item} */ ({ key: "none", icon: "messages-square", name, ink: "low", detail, ...(title && { title }) })];
    if (!now) return say("No sessions here");
    if (!now.ready) return this.slow ? say("Sessions", "reading…") : [];
    const all = agents(), list = [...now.drawn.values()].flatMap(s => this.rowsOf(now, s, all));
    if (!list.length) return now.failed ? say("Sessions can’t be read here", "", "This machine didn’t answer, or it runs Windows without WSL.") : say("No sessions here", "", "Those of Claude Code, Codex, OMO, OMP and Pi, started in the folders of this space.");
    if (now.more) list.push({ key: "more", gap: 6, icon: "ellipsis", name: "Older sessions", ink: "low", detail: this.busy ? "reading…" : "", act: cx => { now.most += MOST; this.asked = true; cx.spawn(async cx => this.look(cx)); } });
    return list;
  }

  /** Go to asks for a session: unfolded, in sight, with the keyboard. @param {AsyncContext} cx */
  answer(cx) {
    const path = sessionAsked(shared(SHOW)), { now } = this, s = path && now?.sessions.get(path);
    if (!s || !now) return;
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
    const body = div().size_full().bg(p.chrome).pt(s.page).child(list.scroll(cx, { width: nav.width, height: Math.max(0, nav.height - s.page) }));
    return nav.attach(div().size_full().bg(p.chrome).child(this.page.root(body, nav.width)));
  }
}

export default class Sessions extends View {
  /** @param {any} _props @param {AsyncContext} cx */
  init(_props, cx) { this.view = new SessionsPage(cx); }
  /** @param {Context} cx */
  render(cx) { return this.view?.render(cx) ?? div(); }
}
