// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The right column: which mod it shows, for each space or for all, which one stands below, and what the others say.
import { layout, setShared, shared } from "herdr";
import { MODS, modsOn } from "./mods.js";
import { option } from "./options.js";
import { windowSize } from "./sizes.js";

export const KEY = "kanade.right";
/** Under this, a half shows nothing useful. */
export const LEAST = 140;

/** By space id, or "*" when it is the same everywhere. @typedef {{ v: 1, open: boolean, page: Record<string, string>, low: Record<string, string> }} Right */
/** @typedef {import("./bar.js").State} State */

/** @param {unknown} [raw] @returns {Right} */
export function readRight(raw = shared(KEY)) {
  const kept = /** @type {any} */ (raw)?.v === 1 ? /** @type {any} */ (raw) : {};
  const map = (/** @type {any} */ m) => Object.fromEntries(Object.entries(m && typeof m === "object" ? m : {}).filter(([, id]) => typeof id === "string" && id));
  return { v: 1, open: kept.open !== false, page: /** @type {any} */ (map(kept.page)), low: /** @type {any} */ (map(kept.low)) };
}
/** Writes it, when it changed. @param {Right} next */
export function setRight(next) { if (JSON.stringify(next) !== JSON.stringify(shared(KEY))) setShared(KEY, next); }

/** @param {any} node @param {string} id @returns {any} */
const find = (node, id) => node?.id === id ? node : (node?.children ?? []).map((/** @type {any} */ child) => find(child, id)).find(Boolean) ?? null;
/** Whether both halves would have LEAST px in a window this high. Pure. @param {any} tree layout() @param {number | undefined} height */
export function roomy(tree, height) {
  if (!height) return true;
  const px = (/** @type {string} */ id) => { const node = find(tree, id); return node && !node.hidden ? Number(node.size?.px) || 0 : 0; };
  return height - px("right-head") - px("right-foot") >= 2 * LEAST;
}

/** What the functions below work from; read now unless given. `roomy`: false in a window too short for two halves: the one below is kept, and shown again with the room. @typedef {{ right: Right, on: string[], follow: "space" | "same", roomy?: boolean }} RightNow */
/** @returns {RightNow} */
export const rightNow = () => ({ right: readRight(), on: modsOn(), follow: /** @type {any} */ (option("follow")), roomy: roomy(layout(), windowSize()?.height) });
/** Under which name a space's choice is kept. @param {string} space @param {RightNow} o */
const spot = (space, o) => o.follow === "same" ? "*" : space;

/** The mod of the lower half, or null: none in a window too short. @param {string} space @param {RightNow} [o] @returns {string | null} */
export function lowNow(space, o = rightNow()) {
  const id = o.right.low[spot(space, o)];
  return o.roomy !== false && o.on.length > 1 && o.on.includes(id) ? id : null;
}
/** The mod of the column, or of its upper half; null when none is on. @param {string} space @param {RightNow} [o] @returns {string | null} */
export function pageNow(space, o = rightNow()) {
  const low = lowNow(space, o), up = o.on.filter(id => id !== low), id = o.right.page[spot(space, o)];
  return up.includes(id) ? id : up[0] ?? null;
}
/** Why no mod can go below, or "". @param {boolean} roomy both halves would have LEAST px @param {RightNow} [o] */
export const noBelow = (roomy, o = rightNow()) => o.on.length < 2 ? "needs two mods" : roomy ? "" : "the window is too short";

/** Shows a mod; one already below stays there. @param {string} space @param {string} id @param {RightNow} [o] @returns {Right} */
export function withPage(space, id, o = rightNow()) {
  const { right } = o;
  if (id === lowNow(space, o)) return { ...right, open: true };
  return { ...right, open: true, page: { ...right.page, [spot(space, o)]: id } };
}
/** Puts a mod below, or none with null. If it was above, its neighbour takes its place. @param {string} space @param {string | null} id @param {RightNow} [o] @returns {Right} */
export function withLow(space, id, o = rightNow()) {
  const { right, on } = o, at = spot(space, o), { [at]: _was, ...low } = right.low;
  if (id === null || on.length < 2 || !on.includes(id)) return { ...right, low };
  const page = pageNow(space, o) === id ? on.slice(on.indexOf(id) + 1).find(x => x !== lowNow(space, o)) ?? on.find(x => x !== id) : pageNow(space, o);
  return { ...right, open: true, page: page ? { ...right.page, [at]: page } : right.page, low: { ...low, [at]: id } };
}
/** The two halves change places. @param {string} space @param {RightNow} [o] @returns {Right} */
export function withSwap(space, o = rightNow()) {
  const { right } = o, at = spot(space, o), low = lowNow(space, o), page = pageNow(space, o);
  return low && page ? { ...right, page: { ...right.page, [at]: low }, low: { ...right.low, [at]: page } } : right;
}
/** A mod goes: wherever it was shown its neighbour takes its place, and the half below closes. Before it leaves `on`. @param {string} id @param {RightNow} [o] @returns {Right} */
export function withoutMod(id, o = rightNow()) {
  const { right, on } = o, i = on.indexOf(id), beside = [...on.slice(i + 1), ...on.slice(0, Math.max(0, i)).reverse()].filter(x => x !== id);
  const page = { ...right.page }, low = { ...right.low };
  for (const at of new Set([...Object.keys(page), ...Object.keys(low)])) {
    if (low[at] === id) { delete low[at]; continue; }
    if ((page[at] ?? on[0]) !== id) continue;
    const next = beside.find(x => x !== low[at]) ?? beside[0];
    if (next === low[at]) delete low[at];
    if (next) page[at] = next; else delete page[at];
  }
  return { ...right, page, low };
}
/** Another order isn't another choice: what each space shows stays. Before the order changes. @param {string[]} spaces @param {RightNow} [o] @returns {Right} */
export function withHeld(spaces, o = rightNow()) {
  const page = { ...o.right.page };
  // A saved id can be unavailable: hold its visible fallback before the first page changes.
  for (const at of o.follow === "same" ? ["*"] : spaces) {
    const shown = pageNow(at, o);
    if (shown) page[at] = shown;
  }
  return { ...o.right, page };
}

/* ---------- what a mod says while it is hidden ---------- */

/** `text`: a few words ("3 to do"); `state`: the mark on its icon; `rev`: changes when there is something new to see. @typedef {{ text?: string, state?: State | null, rev?: string | number }} News */
const STATES = new Set(["working", "blocked", "done", "late", "today", "added", "modified"]);

/** Kanade's own write `kanade.news.<id>`, someone else's mod `<mod>.news`. @param {string} id */
export const newsKey = id => Object.hasOwn(MODS, id) ? `kanade.news.${id}` : `${id}.news`;
/** @param {string} id @param {unknown} [raw] @returns {News} */
export function newsOf(id, raw = shared(newsKey(id))) {
  const news = /** @type {any} */ (raw);
  if (!news || typeof news !== "object") return {};
  return { ...(typeof news.text === "string" && { text: news.text.slice(0, 80) }), state: STATES.has(news.state) ? news.state : null, ...(["string", "number"].includes(typeof news.rev) && { rev: news.rev }) };
}
/** Says it, when it changed: a shared value is written to disk and draws every mod again. @param {string} id @param {News} news */
export function publish(id, news) {
  const next = newsOf(id, news);
  if (JSON.stringify(next) !== JSON.stringify(newsOf(id))) setShared(newsKey(id), next);
}
/** What was seen of it, to compare with later: showing a mod puts out its mark. @param {News} news */
export const markOf = news => String(news.rev ?? `${news.state ?? ""} ${news.text ?? ""}`);
