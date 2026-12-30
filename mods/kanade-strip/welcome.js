// Who the mods of the column are, someone else's too, and which of their news were seen.
import { shared } from "herdr";
import { FOUND, MODS, readMods } from "./mods.js";
import { markOf } from "./right.js";

export { faceOf as face } from "./mods.js";

/** @typedef {import("./right.js").News} News @typedef {import("./bar.js").State} State */

/** @returns {{ id: string, name: string, overlay: boolean }[]} */
const found = () => { const list = /** @type {any} */ (shared(FOUND))?.mods; return Array.isArray(list) ? list.filter(mod => typeof mod?.id === "string") : []; };

/** Every installed mod of the column, on or off, in the chosen order. New discoveries come last. @returns {string[]} */
export function known() {
  const { order } = readMods();
  const isOwn = (/** @type {string} */ id) => Object.hasOwn(MODS, id);
  // A folder can share a built-in id (e.g. sessions). Its On switch belongs to Kanade alone; an overlay is offered off, like any other.
  const there = new Set(found().filter(({ id }) => !isOwn(id)).map(mod => mod.id));
  const shown = order.filter(id => isOwn(id) ? MODS[id].kind === "right" : there.delete(id));
  return [...shown, ...there];
}

/* ---------- what was seen ---------- */

// In localStorage, not in `shared`: nobody else needs it, and a shared value draws every mod again. The copies of the
// strip share this module.
const STORE = "seen", MOST = 300, LATER = 1500;
/** @type {Map<string, string> | null} */ let seen = null;
let waiting = false;

function kept() {
  if (seen) return seen;
  seen = new Map();
  try { for (const [at, mark] of Object.entries(JSON.parse(localStorage.getItem(STORE) ?? "{}"))) if (typeof mark === "string") seen.set(at, mark); } catch { /* Nothing kept: every mark shows once more. */ }
  return seen;
}
/** Kanade's own speak of the space shown, someone else's of nothing we know. @param {string} id @param {string} space */
const spot = (id, space) => Object.hasOwn(MODS, id) ? `${id} ${space}` : id;

/** The mod is on screen: what it says now has been seen. @param {string} id @param {string} space @param {News} news @param {import("gpui-kit").Context} cx */
export function look(id, space, news, cx) {
  const all = kept(), at = spot(id, space), mark = markOf(news);
  if (all.get(at) === mark) return;
  all.delete(at); all.set(at, mark);
  for (const old of all.keys()) { if (all.size <= MOST) break; all.delete(old); }
  if (waiting) return;
  waiting = true;
  cx.timer.after(LATER, () => { waiting = false; try { localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(kept()))); } catch { /* It is only a mark. */ } });
}
/** The state of a mod that isn't on screen, until it has been seen. @param {string} id @param {string} space @param {News} news @returns {State | null} */
export const unseen = (id, space, news) => news.state && kept().get(spot(id, space)) !== markOf(news) ? news.state : null;

const URGENT = /** @type {const} */ (["blocked", "late", "done", "added", "working", "today", "modified"]);
/** The one that matters most, for the button that hides several. @param {(State | null)[]} states @returns {State | null} */
export const urgent = states => URGENT.find(state => states.includes(state)) ?? null;
