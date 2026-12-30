// What a head and its menu say of a pane. Pure.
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
  const own = terminals.filter(t => t.parent === address && t.state === "live" && !paned.has(t.address)).map(t => ({
    id: t.address, address: t.address, kid: null, name: text(t.name) || text(t.template) || telling(t.title, t.address, t.program) || t.program?.name || "Sub-agent", program: t.program ?? null, status: t.status ?? null, since: t.status_ms || t.created_ms || null }));
  const program = (/** @type {string} */ key) => terminals.find(t => t.program?.key === key)?.program ?? null;
  return [...own, ...kids.filter(kid => kid.parent === address).map(kid => ({ id: kid.id, address: null, kid, name: kid.name, program: program(kid.program), status: kid.status, since: kid.since }))];
}
