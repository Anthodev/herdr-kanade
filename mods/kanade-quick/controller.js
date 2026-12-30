// The shells of the quick terminal, one for each tab, and the windows over the rest. Pure but for `host`, what it asks of Herdr.
//
// A label on the terminal itself, kept by Herdr's core, says of which tab it is: nothing here has to remember it, so no
// reload, restart or crash can lose a shell or start a second one.
import { Signal } from "./bus.js";

const MOD = "kanade-quick", LABEL = "kanade.quick", QUICK = "kanade.quick";
/** ms: how long a tab must be missing before its shell ends, and before that is asked again. */
const GRACE = 1500, LATE = 5000;
/** How long Herdr can take to list a terminal it started. */
const TRIES = 100, WAIT = 50;

/** `quick`: the shell of `tab`. `peek`: a sub-agent's terminal. @typedef {{ kind: "quick" | "peek", terminal: string, tab: string }} Shown */
/** Where a press was made. @typedef {{ tab: string, machine: string | null, cwd: string }} Here */
/**
 * @typedef {Pick<typeof import("herdr"), "spaces" | "panes" | "terminals" | "machines" | "focused" | "hc" | "openOverlay" | "closeOverlay" | "run" | "notify" | "shared" | "setShared">
 *   & { sleep(ms: number): Promise<unknown>, now(): number, look(): { head: number, share: number, width: number, height: number } }} Host
 */

/** The windows open now, by overlay. Their heads say it too: after a reload only they know. @type {Map<string, Shown>} */
export const windows = new Map();
/** One of them came or went. @type {Signal<void>} */
export const moved = new Signal();

/** The machine of an address, null here. @param {string} address */
export const machineOf = address => address.includes("/") ? address.slice(0, address.lastIndexOf("/")) : null;
const prefix = (/** @type {string | null} */ machine) => machine ? `${machine}/` : "";

/** What went wrong, from what `hc` answered. @param {import("herdr").ExecResult} reply */
function why({ stderr, code }) {
  try { const { error } = JSON.parse(stderr); if (error?.message) return String(error.message); } catch { /* plain words */ }
  return stderr.trim() || `herdr-core stopped with ${code}`;
}

export class Quick {
  /** @param {Host} host */
  constructor(host) {
    this.host = host;
    /** The tabs whose shell is on its way: a press meanwhile changes nothing. @type {Set<string>} */ this.starting = new Set();
    /** Since when the tab of a terminal is missing. @type {Map<string, number>} */ this.gone = new Map();
  }

  /** Every terminal with our label, the oldest first. @returns {{ tab: string, terminal: string, paned: boolean }[]} */
  labelled() {
    const paned = new Set(this.host.panes().map(p => p.terminal));
    return this.host.terminals().filter(t => t.state === "live" && typeof t.labels?.[LABEL] === "string").sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0))
      .map(t => ({ tab: prefix(machineOf(t.address)) + t.labels[LABEL], terminal: t.address, paned: paned.has(t.address) }));
  }
  /** The shell of each tab. @returns {Map<string, string>} */
  shells() {
    const shells = new Map();
    for (const { tab, terminal, paned } of this.labelled()) if (!paned && !shells.has(tab)) shells.set(tab, terminal);
    return shells;
  }

  /** The tab in front, and the folder of the pane in front there. @returns {Here | null} */
  here() {
    const { host } = this, space = host.spaces().find(s => s.active), tab = space?.tabs.find(t => t.active);
    if (!space || !tab) return null;
    const own = host.panes().filter(p => p.tab === tab.id), front = host.focused()?.pane, pane = own.find(p => p.pane === front) ?? own.find(p => p.focused) ?? own[0];
    return { tab: tab.id, machine: space.machine, cwd: pane?.cwd || space.folder };
  }

  /** @returns {Promise<void>} */
  async toggle() {
    const at = this.here();
    if (!at) { this.host.notify({ title: "The quick terminal needs a tab" }); return; }
    const open = [...windows].find(([, shown]) => shown.kind === "quick" && shown.tab === at.tab);
    if (open) { this.close(open[0]); this.publish(); } else await this.show(at);
  }

  /** @param {Here} at */
  async show(at) {
    if (this.starting.has(at.tab)) return;
    let terminal = this.shells().get(at.tab);
    if (!terminal) {
      this.starting.add(at.tab);
      try { terminal = await this.start(at); } catch (e) {
        this.host.notify({ title: "The quick terminal couldn’t start", body: e instanceof Error ? e.message : String(e), level: "error" });
        return;
      } finally { this.starting.delete(at.tab); }
    }
    // The person may have gone elsewhere: it waits, hidden.
    if (this.here()?.tab === at.tab) this.open({ kind: "quick", terminal, tab: at.tab });
    this.publish();
  }

  /** The address of a shell for that tab: one the core has, else a new one. @param {Here} at @returns {Promise<string>} */
  async start(at) {
    const { host } = this, label = `${LABEL}=${at.tab.slice(prefix(at.machine).length)}`;
    let terminal = await this.find(label, at.machine);
    if (!terminal) {
      const made = await host.hc(["run", "--bg", "--no-parent", "--keep", "--json", "--label", label, ...(at.cwd ? ["--cwd", at.cwd] : []), ...(at.machine ? ["--on", at.machine] : [])]);
      if (made.code !== 0) throw new Error(why(made));
      terminal = String(JSON.parse(made.stdout).address);
    }
    for (let n = 0; n < TRIES; n++) {
      if (host.terminals().some(t => t.address === terminal)) return terminal;
      await host.sleep(WAIT);
    }
    throw new Error("Herdr doesn’t list it yet. Try again.");
  }
  /** What terminals() doesn't say yet: just after a reload, or a press during one. @param {string} label @param {string | null} machine */
  async find(label, machine) {
    const reply = await this.host.hc(["ls", "--json", "--label", label]);
    if (reply.code !== 0) throw new Error(why(reply));
    const paned = new Set(this.host.panes().map(p => p.terminal)), all = /** @type {{ address: string, state: string }[]} */ (JSON.parse(reply.stdout).terminals ?? []);
    return all.find(t => t.state === "live" && machineOf(t.address) === machine && !paned.has(t.address))?.address;
  }

  /** The terminal of a sub-agent, where it can be answered. @param {string} terminal */
  peek(terminal) {
    const { host } = this;
    if (host.panes().some(p => p.terminal === terminal)) host.run("pane.focus", { terminal });
    else if (host.terminals().some(t => t.address === terminal && t.state === "live")) { this.open({ kind: "peek", terminal, tab: "" }); this.publish(); }
    else host.notify({ title: "This terminal has ended" });
  }

  /** One window at a time. @param {Shown} shown */
  open(shown) {
    for (const id of [...windows.keys()]) this.close(id);
    const { head, share, width, height } = this.host.look(), quick = shown.kind === "quick";
    windows.set(this.host.openOverlay({
      kind: "dialog", width: quick ? share : Math.min(760, width - 80), height: quick ? share : Math.min(420, height - 120),
      layout: { type: "column", children: [
        { type: "block", size: { px: head }, content: { mod: MOD, props: { part: "head", ...shown } } },
        { type: "block", content: { terminal: shown.terminal } },
      ] },
    }), shown);
  }
  /** @param {string} id */
  close(id) { windows.delete(id); this.host.closeOverlay(id); }

  /** Each time something changed in Herdr. True when it must be called again after GRACE. @returns {boolean} */
  check() {
    const { host, gone } = this, ready = new Set(host.machines().filter(m => m.layout === "ready").map(m => m.name)), tabs = new Set(host.spaces().flatMap(space => space.tabs.map(tab => tab.id)));
    let again = false;
    for (const { tab, terminal, paned } of this.labelled()) {
      // Before a machine has given its tabs, every one of them looks closed.
      if (!ready.has(machineOf(terminal)) || tabs.has(tab) && !paned) { gone.delete(terminal); continue; }
      const now = host.now(), since = gone.get(terminal);
      if (since === undefined) gone.set(terminal, now); else if (now - since >= GRACE) {
        // Given a pane, by us or from the column, it is an ordinary terminal; else its tab is closed.
        if (paned) void host.hc(["label", terminal, `${LABEL}=`]).catch(() => {}); else host.run("terminal.kill", { terminal });
        gone.set(terminal, now + LATE);
      }
      again = true;
    }
    if (ready.has(null)) {
      const here = this.here()?.tab;
      for (const [id, { kind, tab }] of [...windows]) if (kind === "quick" && tab !== here) this.close(id);
      this.publish();
    }
    return again;
  }

  /** For the left column, when it changed. */
  publish() {
    const { host } = this, open = new Set([...windows.values()].map(shown => shown.terminal)), next = { v: 1, shells: [...this.shells()].map(([tab, terminal]) => ({ tab, terminal, shown: open.has(terminal) })) };
    if (JSON.stringify(next) !== JSON.stringify(host.shared(QUICK) ?? { v: 1, shells: [] })) host.setShared(QUICK, next);
  }
}

/** The space of the tab a terminal belongs to: of its pane, or of the one that started it. @param {string | null | undefined} address @param {{ spaces: import("herdr").SpaceInfo[], panes: import("herdr").PaneInfo[], terminals: Record<string, any>[] }} world */
export function spaceOf(address, { spaces, panes, terminals }) {
  for (let n = 0; address && n < 32; n++) {
    const tab = panes.find(p => p.terminal === address)?.tab, space = tab && spaces.find(s => s.tabs.some(t => t.id === tab));
    if (space) return space;
    address = terminals.find(t => t.address === address)?.parent;
  }
  return null;
}
