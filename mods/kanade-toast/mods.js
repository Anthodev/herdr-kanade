// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The mods a person can turn off, and the order of those of the right column. Off, a mod leaves the layout and stops:
// kanade-core writes the layout again from this. Its data stay.
import { setShared, shared } from "herdr";
import { SPACE_ICONS } from "./icon.js";

export const KEY = "kanade.mods";
/** The icons chosen for mods, by id: `{ [id]: a name of SPACE_ICONS }`. Absent, a mod has the icon of its own. */
export const MOD_ICONS = "kanade.modIcons";
/** @type {Set<string>} */ const KNOWN_ICONS = new Set(SPACE_ICONS);
/** What kanade-core found in mods/ that someone else made: `{ v: 1, mods: [{ id, name, overlay, author? }] }`. */
export const FOUND = "kanade.found";

/** `blocks`: its blocks in the layout. `kind`: in the right column, a row of the left one, or neither. @typedef {{ name: string, icon: string, kind: "right" | "left" | "tool", blocks: string[] }} ModInfo */
/** Kanade's own that can be turned off. @type {Record<string, ModInfo>} */
export const MODS = {
  files: { name: "Files", icon: "folder", kind: "right", blocks: ["files"] },
  sessions: { name: "Sessions", icon: "messages-square", kind: "right", blocks: ["sessions"] },
  quota: { name: "Quotas", icon: "gauge", kind: "left", blocks: ["quota"] },
  machine: { name: "Machine", icon: "cpu", kind: "left", blocks: ["machine"] },
  quick: { name: "Quick terminal", icon: "terminal", kind: "tool", blocks: ["quick"] },
};
const RIGHT = Object.keys(MODS).filter(id => MODS[id].kind === "right");

/** `on`: only what was chosen by hand. `order`: the right column, someone else's mods too, by the name of their folder. `tab`: by id, a mod whose icon opens a tab by default (a copy of its own) instead of the column; only `true` is kept, absent is the column. @typedef {{ v: 1, on: Record<string, boolean>, order: string[], tab: Record<string, boolean> }} ModChoices */

/** What is kept, whatever is in there; kanade's own are always in the order. @param {unknown} [raw] @returns {ModChoices} */
export function readMods(raw = shared(KEY)) {
  const kept = /** @type {any} */ (raw)?.v === 1 ? /** @type {any} */ (raw) : {};
  const on = Object.fromEntries(Object.entries(kept.on && typeof kept.on === "object" ? kept.on : {}).filter(([, value]) => typeof value === "boolean"));
  const tab = Object.fromEntries(Object.entries(kept.tab && typeof kept.tab === "object" ? kept.tab : {}).filter(([id, value]) => id && value === true));
  const order = [...new Set((Array.isArray(kept.order) ? kept.order : []).filter((/** @type {unknown} */ id) => typeof id === "string" && id))];
  return { v: 1, on: /** @type {any} */ (on), order: [.../** @type {string[]} */ (order), ...RIGHT.filter(id => !order.includes(id))], tab: /** @type {any} */ (tab) };
}

/** Kanade's own are on until turned off; someone else's is on once turned on. @param {string} id @param {unknown} [raw] */
export const isOn = (id, raw) => {
  const { on } = readMods(raw);
  return Object.hasOwn(on, id) ? on[id] : Object.hasOwn(MODS, id);
};
/** The mods of the right column that are on, from left to right. Someone else's whose folder is gone isn't one: its choice waits for it. @param {unknown} [raw] @param {unknown} [found] @returns {string[]} */
export function modsOn(raw, found = shared(FOUND)) {
  const mods = readMods(raw), list = /** @type {any} */ (found)?.mods, there = Array.isArray(list) ? new Set(list.map(mod => mod?.id)) : null;
  return mods.order.filter(id => Object.hasOwn(MODS, id) ? MODS[id].kind === "right" && (mods.on[id] ?? true) : mods.on[id] === true && (!there || there.has(id)));
}

/** @param {unknown} raw @param {string} id @param {boolean} on @returns {ModChoices} */
export function withMod(raw, id, on) {
  const mods = readMods(raw), { [id]: _was, ...rest } = mods.on, own = Object.hasOwn(MODS, id);
  const order = own || mods.order.includes(id) ? mods.order : [...mods.order, id];
  return { ...mods, on: on === own ? rest : { ...rest, [id]: on }, order };
}
/** Whether a mod's icon opens a tab by default; the column, unless its own entry says so. Someone else's id is safe too. @param {string} id @param {unknown} [raw] */
export const tabOf = (id, raw) => { const { tab } = readMods(raw); return typeof id === "string" && Object.hasOwn(tab, id) && tab[id] === true; };
/** A mod's icon opening a tab by default, or the column again with false. Every other choice stays, whoever's mod it is. @param {unknown} raw @param {string} id @param {boolean} tab @returns {ModChoices} */
export function withTab(raw, id, tab) {
  const mods = readMods(raw);
  if (typeof id !== "string" || !id) return mods;
  const rest = { ...mods.tab }; delete rest[id];
  return { ...mods, tab: tab === true ? { ...rest, [id]: true } : rest };
}
/** Writes a mod opening a tab by default, or the column again. @param {string} id @param {boolean} tab */
export function setTab(id, tab) { setMods(withTab(shared(KEY), id, tab)); }
/** @param {unknown} raw @param {string[]} order @returns {ModChoices} */
export const withOrder = (raw, order) => readMods({ ...readMods(raw), order });
/** One place to the left or to the right, among those that are on. @param {unknown} raw @param {string} id @param {number} by @returns {ModChoices} */
export function withMove(raw, id, by) {
  const mods = readMods(raw), on = modsOn(raw), among = on.includes(id) ? on : mods.order, other = among[among.indexOf(id) + by];
  if (!other || !among.includes(id)) return mods;
  return { ...mods, order: mods.order.map(x => x === id ? other : x === other ? id : x) };
}

/** Writes them, when they changed. @param {ModChoices} next */
export function setMods(next) { if (JSON.stringify(next) !== JSON.stringify(shared(KEY))) setShared(KEY, next); }

/** What was chosen for the icons of the mods, whatever is in there: its own entries only, and only an icon a space can have. @param {unknown} [raw] @returns {Record<string, string>} */
export function readModIcons(raw = shared(MOD_ICONS)) {
  const kept = raw && typeof raw === "object" && !Array.isArray(raw) ? /** @type {Record<string, unknown>} */ (raw) : {};
  return /** @type {Record<string, string>} */ (Object.fromEntries(Object.entries(kept).filter(([id, name]) => id && typeof name === "string" && KNOWN_ICONS.has(name)).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)));
}
/** The icon chosen for a mod, when there is one: only its own entry is looked at, and only an icon a space can have. @param {string} id @param {unknown} [raw] @returns {string | undefined} */
export const modIconOf = (id, raw = shared(MOD_ICONS)) => {
  if (!id || !raw || typeof raw !== "object" || Array.isArray(raw) || !Object.hasOwn(raw, id)) return undefined;
  const name = /** @type {Record<string, unknown>} */ (raw)[id];
  return typeof name === "string" && KNOWN_ICONS.has(name) ? name : undefined;
};
/** The icons with `id`'s chosen, or with none (`name` null or undefined: its own comes back). An icon a space cannot have changes nothing. @param {unknown} raw @param {string} id @param {string | null | undefined} name @returns {Record<string, string>} */
export function withModIcon(raw, id, name) {
  const icons = new Map(Object.entries(readModIcons(raw)));
  if (typeof id !== "string" || !id) return Object.fromEntries(icons);
  if (name === null || name === undefined) icons.delete(id);
  else if (typeof name === "string" && KNOWN_ICONS.has(name)) icons.set(id, name);
  return Object.fromEntries(icons);
}
/** Writes them, when they changed. @param {unknown} next */
export function setModIcons(next) { const icons = readModIcons(next); if (JSON.stringify(icons) !== JSON.stringify(readModIcons())) setShared(MOD_ICONS, icons); }
/** Chooses a mod's icon, or gives its own back with null. Writes only when the choice changed. @param {string} id @param {string | null | undefined} name */
export function setModIcon(id, name) { setModIcons(withModIcon(shared(MOD_ICONS), id, name)); }

/** @typedef {{ name: string, icon: import("./icon.js").Glyph, own: boolean }} Face */
/** The name and the icon of a mod, kanade's or not: the icon chosen for it (`kanade.modIcons`), else its own. Someone else's says them in `<mod>.button`, drawn in our ink; until it has run, its mod.json names it, else its folder. @param {string} id @param {any} [button] @param {any} [found] @param {unknown} [modIcons] the chosen icons, as `readModIcons` reads them @returns {Face} */
export function faceOf(id, button = shared(`${id}.button`), found = shared(FOUND), modIcons = shared(MOD_ICONS)) {
  const chosen = modIconOf(id, modIcons);
  if (Object.hasOwn(MODS, id)) return { name: MODS[id].name, icon: chosen ?? MODS[id].icon, own: true };
  const words = id.replace(/[-_]+/g, " ").trim(), list = Array.isArray(found?.mods) ? found.mods : [], said = (/** @type {unknown} */ name) => typeof name === "string" ? name.trim().slice(0, 40) : "";
  const name = said(button?.name) || said(list.find((/** @type {any} */ mod) => mod?.id === id)?.name) || words.charAt(0).toUpperCase() + words.slice(1);
  return { name, icon: chosen ?? (typeof button?.icon === "string" && button.icon.endsWith(".svg") ? button.icon : "puzzle"), own: false };
}
