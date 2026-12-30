// What the column keeps of its own beside the world (lib/world.js): the icon of each space, an order being changed. Pure.
import { SPACE_ICONS, spaceIcon } from "./icon.js";

export * from "./world.js";
export { telling } from "./title.js";

/** The icons with one for each space, for good: the first time it is seen. The same object when nothing is new. @param {unknown} raw @param {string[]} ids every space, in order @returns {Record<string, string>} */
export function settleIcons(raw, ids) {
  const kept = raw && typeof raw === "object" && !Array.isArray(raw) ? /** @type {Record<string, string>} */ (raw) : {};
  const news = ids.filter(id => !SPACE_ICONS.some(name => name === kept[id]));
  if (!news.length) return kept;
  // Those of spaces that are gone, or on a computer that is away: some are kept.
  const next = { ...Object.fromEntries(Object.entries(kept).filter(([id]) => ids.includes(id) || Object.keys(kept).length < 200)) };
  for (const id of news) next[id] = spaceIcon(id, next, ids);
  return next;
}

/** One order, with some of its ids put as `ids` says. @template {{ id: string }} T @param {T[]} list @param {string[]} ids @returns {T[]} */
export function inOrder(list, ids) {
  const moved = ids.map(id => list.find(x => x.id === id)).filter(x => x !== undefined), among = new Set(moved.map(x => x.id));
  return list.map(x => among.has(x.id) ? /** @type {T} */ (moved.shift()) : x);
}
/** An id put before or after another. @param {string[]} ids @param {string} id @param {string} at @param {boolean} below */
export function movedTo(ids, id, at, below) {
  const rest = ids.filter(x => x !== id), i = rest.indexOf(at);
  return i < 0 ? ids : [...rest.slice(0, i + (below ? 1 : 0)), id, ...rest.slice(i + (below ? 1 : 0))];
}
