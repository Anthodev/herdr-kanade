// The mods of the right column as the settings show them, on or off, in the order of their icons. Pure.
import { MODS, isOn, readMods, tabOf, withMod, withOrder, withTab } from "./mods.js";
import { withHeld, withoutMod } from "./right.js";

/** @typedef {import("./mods.js").ModChoices} ModChoices @typedef {import("./right.js").RightNow} RightNow @typedef {import("./right.js").Right} Right */
/** `gone`: its folder isn't there; its place and its choice wait for it. @typedef {{ id: string, own: boolean, on: boolean, gone: boolean, author: string }} Line */

/** @param {any} found @returns {{ id: string, overlay?: boolean, author?: string }[] | null} null: nobody has looked yet */
const listOf = found => Array.isArray(found?.mods) ? found.mods.filter((/** @type {any} */ mod) => typeof mod?.id === "string") : null;
export const ownMod = (/** @type {string} */ id) => Object.hasOwn(MODS, id);

/** Every mod with a place, those of someone else that were never turned on last. @param {unknown} raw @param {any} found @returns {string[]} */
export function wholeOrder(raw, found) {
  const { order } = readMods(raw);
  return [...order, ...(listOf(found) ?? []).filter(mod => !order.includes(mod.id)).map(mod => mod.id)];
}

/** What is shown of it. @param {unknown} raw @param {any} found @returns {Line[]} */
export function columnOf(raw, found) {
  const list = listOf(found);
  return wholeOrder(raw, found).flatMap(id => {
    const own = ownMod(id), mod = list?.find(mod => mod.id === id), on = isOn(id, raw);
    // Someone else's, gone and off, waits for its folder; an overlay is offered off, like any other.
    if (own ? MODS[id].kind !== "right" : !on && !mod) return [];
    return [{ id, own, on, gone: !own && list !== null && !mod, author: own ? "Kanade" : mod?.author ?? "" }];
  });
}

/** Another order of those shown: the others keep their place. @param {unknown} raw @param {any} found @param {string[]} shown @returns {ModChoices} */
export function reordered(raw, found, shown) {
  const next = [...shown];
  return withOrder(raw, wholeOrder(raw, found).map(id => shown.includes(id) ? /** @type {string} */ (next.shift()) : id));
}

/** `id` put above (or below) `other`. @param {string[]} shown @param {string} id @param {string} other @param {boolean} below */
export function moved(shown, id, other, below) {
  if (id === other || !shown.includes(other)) return shown;
  const rest = shown.filter(x => x !== id);
  rest.splice(rest.indexOf(other) + Number(below), 0, id);
  return rest;
}

/** A mod on or off. Turned on, it stays where it is shown. @param {unknown} raw @param {any} found @param {string} id @param {boolean} on @returns {ModChoices} */
export const turned = (raw, found, id, on) => withMod(on && !ownMod(id) && !readMods(raw).order.includes(id) ? withOrder(raw, wholeOrder(raw, found)) : raw, id, on);

/** The order kanade comes with, someone else's after. @param {unknown} raw */
const baseOrder = raw => [...readMods(null).order, ...readMods(raw).order.filter(id => !ownMod(id))];
/** Whether the column isn't as it comes. @param {unknown} raw */
export function columnChanged(raw) {
  const { on, order, tab } = readMods(raw);
  return order.join("\n") !== baseOrder(raw).join("\n") || Object.entries(on).some(([id, on]) => ownMod(id) ? MODS[id].kind === "right" : on) || Object.keys(tab).length > 0;
}

/**
 * The column as it comes: kanade's mods on and in their order, nobody else's. What each space shows stays, but for what goes.
 * @param {unknown} raw @param {RightNow} now @param {string[]} spaces @returns {{ mods: ModChoices, right: Right }}
 */
export function columnReset(raw, now, spaces) {
  let right = withHeld(spaces, now), { on } = now;
  for (const id of now.on.filter(id => !ownMod(id))) { right = withoutMod(id, { ...now, right, on }); on = on.filter(x => x !== id); }
  const kept = Object.fromEntries(Object.entries(readMods(raw).on).filter(([id]) => ownMod(id) && MODS[id].kind !== "right"));
  return { mods: { v: 1, on: kept, order: baseOrder(raw), tab: {} }, right };
}

/** What a reset changed goes back; what was chosen since stays. @param {unknown} now @param {ModChoices} was @param {ModChoices} left as the reset left it @returns {ModChoices} */
export function modsBack(now, was, left) {
  const mods = readMods(now), same = mods.order.join("\n") === left.order.join("\n");
  let out = same ? { ...mods, order: was.order } : mods;
  for (const id of new Set([...Object.keys(was.on), ...Object.keys(left.on)])) if (isOn(id, now) === isOn(id, left)) out = withMod(out, id, isOn(id, was));
  for (const id of new Set([...Object.keys(was.tab ?? {}), ...Object.keys(left.tab ?? {})])) if (tabOf(id, now) === tabOf(id, left)) out = withTab(out, id, tabOf(id, was));
  return out;
}

/**
 * What each space showed goes back, but for what was chosen since. A mod the reset took away comes back whatever stood in for it.
 * @param {Right} now @param {Right} was @param {Right} left as the reset left it @param {string[]} on the mods that were on then @returns {Right}
 */
export function rightBack(now, was, left, on) {
  const out = { ...now, page: { ...now.page }, low: { ...now.low } };
  for (const half of /** @type {const} */ (["page", "low"])) for (const at of new Set([...Object.keys(was[half]), ...Object.keys(left[half])])) {
    const id = was[half][at];
    if (id === left[half][at] || (now[half][at] !== left[half][at] && (!id || on.includes(id)))) continue;
    if (id) out[half][at] = id; else delete out[half][at];
  }
  return out;
}

/** "Same everywhere" starts with what is on screen. @param {RightNow} now before the choice @param {string | null} page @param {string | null} low @returns {Right} */
export function sameFrom(now, page, low) {
  const { "*": _was, ...rest } = now.right.low;
  return { ...now.right, page: page ? { ...now.right.page, "*": page } : now.right.page, low: low ? { ...rest, "*": low } : rest };
}

