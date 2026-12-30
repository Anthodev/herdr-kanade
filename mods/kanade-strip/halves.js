// The two halves of the column, and what can be undone about them. Pure but for what each function says it writes.
import { notify } from "herdr";
import { lowNow, noBelow, rightNow, setRight, withLow, withSwap } from "./right.js";

export { roomy } from "./right.js";

/** @param {any} node @param {string} id @returns {any} */
export const find = (node, id) => node?.id === id ? node : (node?.children ?? []).map((/** @type {any} */ child) => find(child, id)).find(Boolean) ?? null;

/** Why a mod can't go below now, or "". */
export const whyNot = () => { const now = rightNow(); return noBelow(now.roomy !== false, now); };

/** Puts a mod in the lower half; when it can't, says why. @param {string} space @param {string} id */
export function below(space, id) {
  const why = whyNot();
  if (why) notify({ title: `Not below: ${why}` });
  else if (lowNow(space) !== id) setRight(withLow(space, id));
}
/** @param {string} space */
export const closeLow = space => setRight(withLow(space, null));
/** @param {string} space */
export const swap = space => setRight(withSwap(space));

/**
 * `right` as it was before a mod was hidden, but for what was chosen since. Pure.
 * @param {import("./right.js").Right} before @param {import("./right.js").Right} after @param {import("./right.js").Right} [now] @returns {import("./right.js").Right}
 */
export function withBack(before, after, now = rightNow().right) {
  const next = { ...now, page: { ...now.page }, low: { ...now.low } };
  for (const half of /** @type {const} */ (["page", "low"])) for (const at of new Set([...Object.keys(before[half]), ...Object.keys(after[half])])) {
    if (before[half][at] === after[half][at] || now[half][at] !== after[half][at]) continue;
    if (before[half][at]) next[half][at] = before[half][at]; else delete next[half][at];
  }
  return next;
}
