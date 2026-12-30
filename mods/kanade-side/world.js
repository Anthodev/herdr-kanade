// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// What Herdr knows, as kanade says it: spaces, their tabs, and in each tab who leads it, its sub-agents, the shell of the
// quick terminal. Pure: it is given Herdr's lists. Names stay the real ones: names() hides them.
import { worst } from "./bar.js";
import { telling } from "./title.js";

/**
 * shared "kanade.quick" = { v: 1, shells: { tab, terminal, shown }[] }, written by kanade-quick: the shell it keeps for each tab
 * (its address, as terminals() names it), and whether its window is open. This file only reads it.
 */
export const QUICK = "kanade.quick";

/** @typedef {import("herdr").Program} Program @typedef {"blocked" | "done" | "working" | null} State */
/** A pane of a tab. @typedef {{ address: string | null, program: Program | null, name: string, cwd: string | null, branch: string | null, status: string | null, since: number | null, focused: boolean }} Member */
/** A sub-agent. `kid`: it has no terminal of its own, and `address` is null. `parent`: the sub-agent that started it, null for the pane's own. @typedef {{ id: string, parent: string | null, address: string | null, kid: import("./kids.js").Kid | null, name: string, type: string | null, program: Program | null, status: string | null, since: number | null, cwd: string | null }} Helper */
/** `label`: its name, or what runs in it. `own`: the state of its panes; `all`: with what it holds. `shell`: a program goes on in its hidden quick terminal. @typedef {{ id: string, space: string, label: string, named: boolean, active: boolean, members: Member[], lead: Member | null, own: State, all: State, helpers: Helper[], shell: { address: string, program: Program, since: number | null } | null }} Tab */
/** @typedef {{ id: string, name: string, named: boolean, machine: string | null, branch: string | null, folder: string, active: boolean, tabs: Tab[] }} Space */
/** @typedef {{ spaces: Space[], machines: { name: string, layout: string }[] }} World */
/** @typedef {{ v: 1, shells: { tab: string, terminal: string, shown: boolean }[] }} Quick */

const text = (/** @type {unknown} */ value) => typeof value === "string" ? value.trim() : "";

/** @param {unknown} raw @returns {Quick["shells"]} */
export function shellsOf(raw) {
  const list = /** @type {any} */ (raw)?.v === 1 ? /** @type {any} */ (raw).shells : null;
  return (Array.isArray(list) ? list : []).filter(shell => text(shell?.tab) && text(shell?.terminal)).map(({ tab, terminal, shown }) => ({ tab, terminal, shown: shown === true }));
}

/** Since when something is as it is, for what Herdr doesn't date. */
export class Clock {
  constructor() { /** @type {Map<string, { state: string, at: number }>} */ this.seen = new Map(); }
  /** @param {string} id @param {string} state @param {number} now @param {number | null} [born] how old it is at first sight */
  since(id, state, now, born = null) {
    const was = this.seen.get(id);
    if (was?.state === state) return was.at;
    if (this.seen.size > 1000) this.seen.clear();
    const at = was ? now : born ?? now;
    this.seen.set(id, { state, at });
    return at;
  }
}

const RANK = ["blocked", "done", "working"];
/** Who a tab is called after: the most urgent agent, else an agent, else the pane in front. @param {Member[]} members */
export const leadOf = members => RANK.map(state => members.find(m => m.status === state)).find(Boolean) ?? members.find(m => m.status) ?? members.find(m => m.focused) ?? members[0] ?? null;

/**
 * `agents`, `clock` and `now` are only for times, `machines` for its own list: left out by who shows neither.
 * @param {{ spaces: import("herdr").SpaceInfo[], panes: import("herdr").PaneInfo[], terminals: Record<string, any>[], kids: import("./kids.js").Kid[], shells: Quick["shells"],
 *   agents?: { address: string, since: number | null }[], machines?: { name: string | null, layout: string }[], clock?: Clock, now?: number }} o
 * @returns {World}
 */
export function worldOf({ spaces, panes, terminals, kids, shells, agents = [], machines = [], clock = new Clock(), now = Date.now() }) {
  const since = new Map(agents.map(a => [a.address, a.since])), live = new Map(terminals.filter(t => t.state === "live").map(t => [t.address, t]));
  /** Where a terminal is, by its pane, or over which tab. @type {Map<string, string>} */ const place = new Map(shells.map(shell => [shell.terminal, shell.tab]));
  /** @type {Map<string, Member[]>} */ const members = new Map();
  /** A kid says the key of its program, this has its icon. @type {Map<string, Program>} */ const programs = new Map();
  for (const t of live.values()) if (t.program) programs.set(t.program.key, t.program);
  for (const p of panes) {
    if (p.terminal) place.set(p.terminal, p.tab);
    const name = text(p.name) || (p.terminal ? (p.program?.agent && telling(p.title, p.terminal, p.program)) || p.program?.name : text(p.title) || p.mod) || "Terminal";
    const list = members.get(p.tab) ?? [];
    list.push({ address: p.terminal, program: p.program ?? null, name, cwd: p.cwd ?? null, branch: p.branch ?? null, status: p.status ?? null, since: (p.terminal && since.get(p.terminal)) || null, focused: p.focused });
    members.set(p.tab, list);
  }
  const paned = new Set(panes.map(p => p.terminal)), quick = new Set(shells.map(shell => shell.terminal));
  // Up to the first that has a place: a sub-agent's own are its parent's tab's too.
  const tabOf = (/** @type {string | null | undefined} */ address) => {
    for (let n = 0; address && n < 32; n++) { const tab = place.get(address); if (tab) return tab; address = live.get(address)?.parent; }
    return null;
  };
  /** @type {Map<string, Helper[]>} */ const helpers = new Map();
  const add = (/** @type {string | null} */ tab, /** @type {Helper} */ helper) => { if (tab) helpers.set(tab, [...helpers.get(tab) ?? [], helper]); };
  for (const t of live.values()) {
    if (!t.parent || paned.has(t.address) || quick.has(t.address)) continue;
    add(tabOf(t.parent), { id: t.address, parent: t.parent, address: t.address, kid: null, name: text(t.name) || text(t.template) || telling(t.title, t.address, t.program) || t.program?.name || "Sub-agent", type: null, program: t.program ?? null, status: t.status ?? null,
      since: t.status_ms || clock.since(t.address, String(t.status), now, t.created_ms ?? null), cwd: t.foreground?.cwd ?? t.cwd ?? null });
  }
  for (const kid of kids) add(tabOf(kid.root), { id: kid.id, parent: kid.parent, address: null, kid, name: kid.name, type: kid.type, program: programs.get(kid.program) ?? (live.get(kid.root)?.program?.agent ? live.get(kid.root)?.program : null), status: kid.status, since: kid.since, cwd: null });

  return {
    spaces: spaces.map(space => ({
      id: space.id, name: space.name, named: space.named, machine: space.machine, branch: space.branch, active: space.active,
      folder: members.get(space.tabs.find(tab => tab.active)?.id ?? "")?.find(m => m.cwd)?.cwd ?? space.folder,
      tabs: space.tabs.map(tab => {
        const own = members.get(tab.id) ?? [], lead = leadOf(own), state = worst(own.map(m => m.status)), under = inTree(helpers.get(tab.id) ?? []);
        const kept = shells.find(shell => shell.tab === tab.id && !shell.shown && !paned.has(shell.terminal)), shell = kept && live.get(kept.terminal), program = shell?.program;
        // Herdr gives a number, the program or the address to what nobody named.
        const named = tab.named && !/^\d+ · /.test(tab.name) && tab.name !== lead?.program?.name && tab.name !== lead?.address;
        return { id: tab.id, space: space.id, label: named ? tab.name : lead?.name ?? tab.name, named, active: tab.active, members: own, lead, own: state, all: worst([state, ...under.map(h => h.status)]), helpers: under,
          shell: program && !program.shell ? { address: shell.address, program, since: clock.since(`quick ${shell.address}`, program.key, now) } : null };
      }),
    })),
    machines: machines.filter(m => m.name).map(m => ({ name: /** @type {string} */ (m.name), layout: m.layout })),
  };
}

/** Each right before those it started. A parent that isn't one of them is a pane, or gone: null. @param {Helper[]} list @returns {Helper[]} */
export function inTree(list) {
  const ids = new Set(list.map(h => h.id)), all = list.map(h => ({ ...h, parent: h.parent !== h.id && ids.has(h.parent ?? "") ? h.parent : null }));
  /** @type {Map<string | null, Helper[]>} */ const under = new Map();
  for (const h of all) under.set(h.parent, [...under.get(h.parent) ?? [], h]);
  /** @type {Helper[]} */ const out = [], add = (/** @type {string | null} */ id) => { for (const h of under.get(id) ?? []) { out.push(h); add(h.id); } };
  add(null);
  // Two that say they started each other: neither is lost.
  return out.length === all.length ? out : [...out, ...all.filter(h => !out.includes(h)).map(h => ({ ...h, parent: null }))];
}
