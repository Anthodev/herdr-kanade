// kanade-subagent: the sub-agents without a terminal (Pi's, Claude Code's, OMP's, those started on pipes): finds them, and shows the
// conversation of one, to read. Lot 16.
//
// Block     `subagent`, 0 px, always there: it looks for them
// Overlay   openKid(kid) of lib/kids.js: a window, props { kid, overlay }, no frame of Herdr's
// Commands  none
// Writes    kanade.kids (publishKids()), when what is shown changes; kanade.kids.ask put back to null once taken
// Reads     agents(), terminals(), panes(), machines(), kanade.kids.ask (kidAsked()); on each machine where an agent runs, its
//           processes and the agents' own files, never written: see sh.js
// Files     main.js: when; find.js: one look at a machine; sh.js: what it is asked; pi.js, files.js (Claude Code, OMP), procs.js: where
//           each agent has them; merge.js: one row each; window.js, talk.js: the conversation; words.js
// Not here  their rows: kanade-side, from readKids(). What writes Pi's file: an extension of Pi's, which nobody installs from here
//
// Every 5 s where an agent runs, 3 s while it has sub-agents, sooner when an agent changes state; never while Herdr can't be seen, nor
// when no agent runs. A machine that fails is asked less and less often, and holds the others back in nothing.
import { View, div } from "gpui-kit";
import { agents, checking, machines, notify, panes, props, setShared, terminals, window } from "herdr";
import { find, nothing, toolOf } from "./find.js";
import { ASK, kidAsked, publishKids, readKids } from "./kids.js";
import { kidOf } from "./merge.js";
import { names } from "./names.js";
import { stopInPi } from "./pi.js";
import { onWindows } from "./repo.js";
import { endProcess } from "./sh.js";
import { Conversation } from "./window.js";
import { machineOf } from "./words.js";

/** @typedef {import("gpui-kit").AsyncContext} AsyncContext */
/** `at`: when it was last asked. `soon`: something changed since. @typedef {{ known: import("./find.js").Known, found: import("./merge.js").Found[], busy: boolean, at: number, soon: boolean, fails: number }} Machine */

const OFTEN = 3000, CALM = 5000, SOON = 1200, SELDOM = 60_000;
/** ms to end, for a process that was asked to. */
const GRACE = 4000;

export default class Subagent extends View {
  /** By name, "" for this computer. @type {Map<string, Machine>} */ all = new Map();
  /** @type {import("gpui-kit").Task | null} */ timer = null;
  /** The agents and the window, as last drawn. */ sign = "";
  /** What was asked and is being done. @type {Set<string>} */ doing = new Set();

  /** @param {any} _props @param {AsyncContext} cx */
  init(_props, cx) { if (props()?.kid || props()?.overlay) this.view = new Conversation(cx); }
  close() { this.view?.end_(); this.timer?.cancel(); }

  /** The machines where an agent runs, and can be asked. */
  where() {
    const ready = new Map(machines().map(m => [m.name ?? "", m.layout]));
    return [...new Set(agents().map(a => machineOf(a.address) ?? ""))].filter(name => (ready.get(name) ?? "ready") === "ready" && !onWindows(name || null));
  }
  /** Asks those that are due, and comes back for the next one. @param {AsyncContext} cx */
  turn(cx) {
    this.timer?.cancel(); this.timer = null;
    const here = this.where(), now = Date.now();
    let gone = false;
    for (const name of this.all.keys()) if (!here.includes(name)) { this.all.delete(name); gone = true; }
    if (gone || !here.length) this.publish();
    // render() starts again.
    if (window()?.visible === false) return;
    let next = Infinity;
    for (const name of here) {
      const m = this.all.get(name) ?? { known: nothing(), found: [], busy: false, at: 0, soon: false, fails: 0 };
      this.all.set(name, m);
      if (m.busy) continue;
      const due = m.at + (m.fails ? Math.min(SELDOM, CALM * 2 ** m.fails) : m.soon ? SOON : m.found.length ? OFTEN : CALM);
      if (now >= due) this.ask(name, m, cx); else next = Math.min(next, due);
    }
    if (next < Infinity) this.timer = cx.timer.after(Math.max(50, next - now), cx => this.turn(cx));
  }
  /** @param {string} name @param {Machine} m @param {AsyncContext} cx */
  ask(name, m, cx) {
    const on = name || null, there = (/** @type {{ address: string }} */ { address }) => (machineOf(address) ?? "") === name, live = terminals().filter(t => t.state === "live" && there(/** @type {any} */ (t))), by = new Map(live.map(t => [t.address, t])), paned = new Set(panes().map(p => p.terminal));
    const own = agents().filter(there).map(a => ({ address: a.address, tool: toolOf(a), program: a.program?.key ?? "agent", names: [a.app, a.program?.key, a.program?.name], pid: by.get(a.address)?.foreground?.pid ?? null }));
    const rows = live.filter(t => t.parent || paned.has(t.address)).map(t => ({ address: t.address, pid: t.foreground?.pid ?? null }));
    m.busy = true; m.soon = false;
    cx.spawn(async cx => {
      try { m.found = await find(on, own, rows, m.known); m.fails = 0; }
      // Once may be nothing. Then what isn't known isn't shown.
      catch { if (++m.fails > 1) m.found = []; }
      m.busy = false; m.at = Date.now();
      if (this.all.get(name) === m) this.publish();
      this.turn(cx);
    });
  }
  publish() {
    const live = new Set(terminals().filter(t => t.state === "live").map(t => t.address)), before = new Map(readKids().map(kid => [kid.id, kid])), now = Date.now();
    publishKids([...this.all.values()].flatMap(m => m.found).filter(row => live.has(row.root)).map(row => kidOf(row, before, now)));
  }

  /** Someone asked to stop one, twice. @param {AsyncContext} cx */
  async answer(cx) {
    const asked = kidAsked();
    if (!asked || this.doing.has(asked.id)) return;
    setShared(ASK, null);
    const kid = readKids().find(k => k.id === asked.id);
    if (!kid?.can.includes("stop")) return;
    this.doing.add(kid.id);
    const { pid, ppid, born, comm, channel } = kid.source, on = machineOf(kid.root), known = typeof pid === "number" && typeof ppid === "number" && typeof born === "string" && typeof comm === "string";
    try {
      let why = "";
      if (channel) why = await stopInPi(kid, ms => cx.sleep(ms));
      else if (known) why = await endProcess(on, { pid, ppid, born, comm });
      if (!why && known && !channel) {
        await cx.sleep(GRACE);
        const m = this.all.get(on ?? "");
        if (m) { m.soon = true; this.turn(cx); }
        await cx.sleep(GRACE);
        if (readKids().some(k => k.id === kid.id)) why = "It was asked to, and still runs.";
      }
      if (why) notify({ title: `${names("label", kid.name)} wasn’t stopped`, body: why, level: "warning" });
    } catch { notify({ title: `${names("label", kid.name)} wasn’t stopped`, body: "The order couldn’t be given.", level: "warning" }); }
    this.doing.delete(kid.id);
    this.hurry(cx);
  }
  /** @param {AsyncContext} cx */
  hurry(cx) { for (const m of this.all.values()) m.soon = true; this.turn(cx); }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    if (this.view) return this.view.render(cx);
    if (checking()) return div();
    // Read here, they draw this again when they change.
    const sign = JSON.stringify([window()?.visible, machines(), agents().map(a => [a.address, a.app, a.status]), terminals().filter(t => t.state === "live").length]);
    if (sign !== this.sign) { this.sign = sign; cx.timer.after(0, cx => this.hurry(cx)); }
    if (kidAsked()) cx.timer.after(0, cx => { cx.spawn(cx => this.answer(cx)); });
    return div();
  }
}
