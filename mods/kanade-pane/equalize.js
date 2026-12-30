// The steps that give each pane of a tab the same room. Pure.
//
// Modified copy of `equalize.js` from Herdr Power Tools (packages/pane-menu, https://github.com/stefanoginella/herdr-powertools
// at 4201bca, Copyright 2026 Stefano Ginella, Apache-2.0), by way of the author's kumi. Changed: the tree is found by
// pane-map.js, null in place of an exception, types. See licenses/herdr-powertools-LICENSE and -NOTICE.
import { localId, tabRoot } from "./pane-map.js";

/** @param {any} value the machine's document @param {string} tab @param {string | null} machine @param {string[]} panes those of the tab, in order @returns {{ id: string, weight: number }[] | null} null: the document doesn't show these panes */
export function equalizePlan(value, tab, machine, panes) {
  /** @type {string[]} */ const leaves = [];
  /** @type {{ id: string, weight: number }[]} */ const plan = [];
  /** How many panes a node holds; 0: of a form that isn't known. @param {any} node @returns {number} */
  const count = node => {
    if (!node?.id || node.hidden) return 0;
    if (node.type === "block") { leaves.push(node.id); return 1; }
    /** @type {any[]} */ const kids = Array.isArray(node.children) ? node.children : [];
    if (!["row", "column"].includes(node.type) || !kids.length) return 0;
    const wanted = kids.map(count), now = kids.map(kid => kid.size?.weight ?? 1), sum = (/** @type {number[]} */ all) => all.reduce((a, b) => a + b, 0);
    if (wanted.includes(0) || kids.some(kid => kid.size?.px != null)) return 0;
    if (wanted.some((n, i) => Math.abs(n / sum(wanted) - now[i] / sum(now)) > 1e-6)) {
      kids.forEach((kid, i) => { if (kid.size?.weight !== wanted[i]) plan.push({ id: machine ? `${machine}/${kid.id}` : kid.id, weight: wanted[i] }); });
    }
    return sum(wanted);
  };
  const whole = count(tabRoot(value, tab, machine));
  return whole && leaves.join() === panes.map(id => localId(id, machine) ?? id).join() ? plan : null;
}
