// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// What the updater says, and how it reads: shared `kanade.update`, written by kanade-update alone. Pure.
//
//   { v: 1, state, text, installed, latest, checkedAt, mode, notes, conflicts, newKeys, manual, error, canUndo, … }
//   text       what to show in one line, as it is: a menu's detail, the settings' row
//   state      idle | checking | available | downloading | staged | applying | updated | conflict | error | manual
//   installed, latest   "X.Y.Z" or null; checkedAt: ISO, or null (never)
//   mode       how kanade is installed: copy | checkout | unknown (not the person's choice, which is `kanade.updates`)
//   notes      [{ version, markdown }], newest first; conflicts [{ path, kind }]; newKeys [{ section, key, action }]
//   manual     the commands to run by hand, when kanade can't move what is installed; error: why, in words
//   canUndo    the last update can be undone here
// What can be done, for everyone: actionsOf(). Each is a command: run("kanade-update.check").

/** @typedef {"idle" | "checking" | "available" | "downloading" | "staged" | "applying" | "updated" | "conflict" | "error" | "manual"} State */
/** @typedef {{ state: State, text: string, installed: string | null, latest: string | null, checkedAt: string | null, notes: { version: string, markdown: string }[], conflicts: { path: string, kind: string }[], newKeys: { section: string, key: string, action: string }[], manual: string | null, error: string | null, canUndo: boolean }} Update */
/** `off`: not now, something is under way. @typedef {{ id: string, name: string, icon: string, off?: boolean }} Action */

const STATES = ["idle", "checking", "available", "downloading", "staged", "applying", "updated", "conflict", "error", "manual"];
const BUSY = ["checking", "downloading", "applying"];
/** The planner's names (update/plan.js); another one shows as it is. @type {Map<string, string>} */
const KINDS = new Map([
  ["merge", "changed on both sides"], ["merge-failed", "couldn’t be merged"], ["binary", "changed on both sides"], ["added-both", "added on both sides"],
  ["deleted-upstream", "removed by the update"], ["deleted-locally", "removed here"],
]);

const text = (/** @type {unknown} */ value) => typeof value === "string" && value.trim() !== "" ? value : null;
const records = (/** @type {unknown} */ value) => /** @type {Record<string, any>[]} */ (Array.isArray(value) ? value.filter(item => item && typeof item === "object" && !Array.isArray(item)) : []);

/** The shared value in a shape that can be drawn, whatever it holds. @param {unknown} raw @returns {Update} */
export function readUpdate(raw) {
  const o = /** @type {Record<string, any>} */ (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {});
  /** @type {Update} */ const u = {
    state: STATES.includes(o.state) ? o.state : "idle", text: "", installed: text(o.installed), latest: text(o.latest), checkedAt: text(o.checkedAt),
    notes: records(o.notes).filter(n => text(n.version) && typeof n.markdown === "string").map(({ version, markdown }) => ({ version, markdown })),
    conflicts: records(o.conflicts).filter(c => text(c.path)).map(c => ({ path: c.path, kind: text(c.kind) ?? "" })),
    newKeys: records(o.newKeys).filter(k => text(k.key) && text(k.action)).map(k => ({ section: text(k.section) ?? "", key: k.key, action: k.action })),
    manual: text(o.manual), error: text(o.error), canUndo: o.canUndo === true,
  };
  u.text = statusText(u);
  return u;
}

const count = (/** @type {number} */ n, /** @type {string} */ word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** One line, short enough for the detail of a row. @param {Record<string, any>} u */
export function statusText(u) {
  const next = u.latest ?? "";
  switch (u.state) {
    case "checking": return "Checking…";
    case "available": return `${next} is available`;
    case "downloading": return `Getting ${next}…`;
    case "staged": return `${next} at the next start`;
    case "applying": return `Changing version…`;
    case "updated": return `Updated to ${u.installed ?? next}`;
    case "conflict": return `${count(u.conflicts?.length ?? 0, "conflict")} with your edits`;
    case "error": return "Something went wrong";
    case "manual": return next ? `${next}, by hand` : "By hand";
    default: return u.checkedAt ? "Up to date" : "Not checked yet";
  }
}

/** Whether something is under way: nothing can be asked meanwhile. @param {Update} u */
export const busy = u => BUSY.includes(u.state);

/** What can be done, the main thing first. While something is under way they keep their place, off. @param {Update} u @returns {Action[]} */
export function actionsOf(u) {
  const off = busy(u);
  /** @type {Action[]} */ const all = [];
  if (u.state === "available" || u.state === "staged" || (off && (u.state !== "checking" || (u.latest && u.latest !== u.installed)))) all.push({ id: "apply", name: u.state === "staged" ? "Update now" : "Update", icon: "download" });
  if (u.canUndo) all.push({ id: "undo", name: `Undo the update`, icon: "undo-2" });
  all.push({ id: "check", name: "Check now", icon: "refresh-cw" });
  return off ? all.map(action => ({ ...action, off })) : all;
}

/** Why a file is in conflict. @param {string} kind */
export const conflictKind = kind => KINDS.get(kind) ?? kind;

/** By section of keys.json, in their order. @param {Update["newKeys"]} keys @returns {{ section: string, keys: Update["newKeys"] }[]} */
export function keyGroups(keys) {
  /** @type {Map<string, Update["newKeys"]>} */ const groups = new Map();
  for (const key of keys) groups.set(key.section, [...groups.get(key.section) ?? [], key]);
  return [...groups].map(([section, keys]) => ({ section, keys }));
}

/** The keys as keys.json wants them, to paste into it. @param {Update["newKeys"]} keys */
export const keysText = keys => JSON.stringify(Object.fromEntries(keyGroups(keys).map(({ section, keys }) => [section, Object.fromEntries(keys.map(k => [k.key, k.action]))])), null, 2);
