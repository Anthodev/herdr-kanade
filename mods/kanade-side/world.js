// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// What Herdr knows, as kanade says it: spaces, their tabs, and in each tab who leads it, its sub-agents, the shell of the
// quick terminal. Pure: it is given Herdr's lists. Names stay the real ones: names() hides them.
import { worst } from "./bar.js";
import { agentStatus, kinOf } from "./kin.js";
import { telling } from "./title.js";

/**
 * shared "kanade.quick" = { v: 1, shells: { tab, terminal, shown }[] }, written by kanade-quick: the shell it keeps for each tab
 * (its address, as terminals() names it), and whether its window is open. This file only reads it.
 */
export const QUICK = "kanade.quick";

/** @typedef {import("herdr").Program} Program @typedef {"blocked" | "done" | "working" | null} State */
/** A pane of a tab. @typedef {{ address: string | null, program: Program | null, name: string, cwd: string | null, branch: string | null, status: string | null, since: number | null, focused: boolean }} Member */
/** A sub-agent. `kid`: it has no terminal of its own, and `address` is null. `parent`: the sub-agent that started it, null for the pane's own. @typedef {{ id: string, owner: string, parent: string | null, address: string | null, kid: import("./kids.js").Kid | null, name: string, type: string | null, program: Program | null, status: string | null, since: number | null, cwd: string | null }} Helper */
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
 * @param {{ spaces: import("herdr").SpaceInfo[], panes: import("herdr").PaneInfo[], terminals: Record<string, any>[], kids: import("./kids.js").Kid[], blocked?: Map<string, number>, shells: Quick["shells"],
 *   agents?: { address: string, since: number | null }[], machines?: { name: string | null, layout: string }[], clock?: Clock, now?: number }} o
 * @returns {World}
 */
export function worldOf({ spaces, panes, terminals, kids, blocked, shells, agents = [], machines = [], clock = new Clock(), now = Date.now() }) {
  const since = new Map(agents.map(a => [a.address, a.since]));
  /** Where a terminal is, by its pane, or over which tab. @type {Map<string, string>} */ const place = new Map(shells.map(shell => [shell.terminal, shell.tab]));
  /** @type {Map<string, Member[]>} */ const members = new Map();
  /** A kid says the key of its program, this has its icon. @type {Map<string, Program>} */ const programs = new Map();
  for (const p of panes) {
    if (p.terminal) place.set(p.terminal, p.tab);
    const name = text(p.name) || (p.terminal ? (p.program?.agent && telling(p.title, p.terminal, p.program)) || p.program?.name : text(p.title) || p.mod) || "Terminal";
    const list = members.get(p.tab) ?? [], at = p.terminal && p.status !== "blocked" ? blocked?.get(p.terminal) : undefined;
    list.push({ address: p.terminal, program: p.program ?? null, name, cwd: p.cwd ?? null, branch: p.branch ?? null, status: at !== undefined ? "blocked" : agentStatus(p.status), since: at ?? ((p.terminal && since.get(p.terminal)) || null), focused: p.focused });
    members.set(p.tab, list);
  }
  const paned = new Set(panes.map(p => p.terminal));
  const { live, owner, parent } = kinOf(terminals, place.keys());
  /** @type {Map<string, Helper[]>} */ const helpers = new Map();
  const add = (/** @type {Helper} */ helper) => {
    const tab = place.get(helper.owner);
    if (!tab) return;
    const list = helpers.get(tab) ?? [];
    list.push(helper);
    helpers.set(tab, list);
  };
  for (const t of live.values()) {
    if (t.program) programs.set(t.program.key, t.program);
    const root = owner.get(t.address);
    if (!root || root === t.address) continue;
    const status = agentStatus(t.status);
    add({ id: t.address, owner: root, parent: parent.get(t.address) ?? null, address: t.address, kid: null, name: text(t.name) || text(t.template) || telling(t.title, t.address, t.program) || t.program?.name || "Sub-agent", type: null, program: t.program ?? null, status,
      since: t.status_ms || clock.since(t.address, String(status), now, t.created_ms ?? null), cwd: t.foreground?.cwd ?? t.cwd ?? null });
  }
  for (const kid of kids) {
    const root = owner.get(kid.root);
    if (root) add({ id: kid.id, owner: root, parent: kid.parent, address: null, kid, name: kid.name, type: kid.type, program: programs.get(kid.program) ?? (live.get(kid.root)?.program?.agent ? live.get(kid.root)?.program : null), status: agentStatus(kid.status), since: kid.since, cwd: null });
  }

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
  for (const h of all) {
    const siblings = under.get(h.parent) ?? [];
    siblings.push(h);
    under.set(h.parent, siblings);
  }
  /** @type {Helper[]} */ const out = [], stack = [...under.get(null) ?? []].reverse();
  const seen = new Set();
  while (stack.length) {
    const h = /** @type {Helper} */ (stack.pop());
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    out.push(h);
    const children = under.get(h.id) ?? [];
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
  }
  // Two that say they started each other: neither is lost.
  for (const h of all) if (!seen.has(h.id)) { out.push({ ...h, parent: null }); seen.add(h.id); }
  return out;
}
