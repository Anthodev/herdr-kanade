// What a head and its menu say of a pane. Pure.
import { worst } from "./bar.js";
import { agentStatus, kinOf } from "./kin.js";
import { telling } from "./title.js";

export { telling };

/** @typedef {import("herdr").PaneInfo} Pane @typedef {import("herdr").Program} Program */
/** A sub-agent under a pane; `kid`: it has no terminal of its own. @typedef {{ id: string, address: string | null, kid: import("./kids.js").Kid | null, name: string, program: Program | null, status: string | null, since: number | null }} Helper */

const text = (/** @type {unknown} */ value) => typeof value === "string" ? value.trim() : "";

/** @param {Pane | undefined} pane */
export function nameOf(pane) {
  if (!pane) return "Terminal";
  return text(pane.name) || (pane.terminal ? (pane.program?.agent && telling(pane.title, pane.terminal, pane.program)) || pane.program?.name : text(pane.title) || pane.mod) || "Terminal";
}

/** A folder, from the person's own. @param {string | null | undefined} cwd @param {string} home */
export const folderOf = (cwd, home) => !cwd ? "" : cwd === home ? "~" : home && cwd.startsWith(`${home}/`) ? `~${cwd.slice(home.length)}` : cwd;

/**
 * The sub-agents right under a terminal, those with a terminal first.
 * @param {string | null | undefined} address @param {Record<string, any>[]} terminals @param {import("./kids.js").Kid[]} kids @param {Set<string | null>} paned the terminals that have a pane
 * @returns {Helper[]}
 */
export function helpersOf(address, terminals, kids, paned) {
  if (!address) return [];
  const { live, parent } = kinOf(terminals, [address, ...paned].filter(id => id !== null));
  /** @type {Helper[]} */ const own = [...live.values()].filter(t => parent.get(t.address) === address).map(/** @returns {Helper} */ t => ({
    id: t.address, address: t.address, kid: null, name: text(t.name) || text(t.template) || telling(t.title, t.address, t.program) || t.program?.name || "Sub-agent", program: t.program ?? null, status: agentStatus(t.status), since: t.status_ms || t.created_ms || null }));
  const program = (/** @type {string} */ key) => terminals.find(t => t.program?.key === key)?.program ?? null;
  return [...own, ...kids.filter(kid => kid.parent === address).map(/** @returns {Helper} */ kid => ({ id: kid.id, address: null, kid, name: kid.name, program: program(kid.program), status: agentStatus(kid.status), since: kid.since }))];
}

/** Unlike the menu, a head has just one mark, covering its whole branch.
 * @param {Pane} pane @param {Record<string, any>[]} terminals @param {import("./kids.js").Kid[]} kids @param {Pane[]} panes */
export function paneState(pane, terminals, kids, panes) {
  const { live, owner } = kinOf(terminals, panes.flatMap(p => p.terminal ? [p.terminal] : []));
  if (pane.terminal && live.get(pane.terminal)?.status === "blocked") return "blocked";
  const states = [agentStatus(pane.status)];
  for (const [id, t] of live) if (id !== pane.terminal && owner.get(id) === pane.terminal) states.push(agentStatus(t.status));
  for (const kid of kids) if (live.has(kid.root) && owner.get(kid.root) === pane.terminal) states.push(agentStatus(kid.status));
  return worst(states);
}
