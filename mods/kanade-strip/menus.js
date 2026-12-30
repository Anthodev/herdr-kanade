// The menus of the column: a mod's own, the mods, those the strip has no room for.
import { focused, run, shared, spaces } from "herdr";
import { below, closeLow, swap, whyNot, withBack } from "./halves.js";
import { FOUND, KEY as MODS_KEY, MOD_ICONS, MODS, modIconOf, modsOn, readMods, setModIcon, setMods, setTab, tabOf, withMod, withMove, withOrder } from "./mods.js";
import { lowNow, newsOf, pageNow, rightNow, setRight, withHeld, withPage, withoutMod } from "./right.js";
import { sizes } from "./sizes.js";
import { moved } from "./strip.js";
import { offerUndo } from "./undo.js";
import { face, known, unseen } from "./welcome.js";

/** @typedef {import("./float.js").MenuSpec} MenuSpec @typedef {import("./float.js").MenuCtx} MenuCtx @typedef {import("./list.js").Item} Item @typedef {import("gpui-kit").Context} Context */

/** @typedef {import("./icon-picker.js").IconPicker} IconPicker */

export const space = () => focused()?.space ?? "";

/* ---------- what they do ---------- */

/** What the last hidden mod left, to put it back. @type {{ id: string, before: import("./right.js").Right, after: import("./right.js").Right } | null} */
let hidden = null;

/** @param {string} id @param {boolean} on */
export function turn(id, on) {
  if (!on) setRight(withoutMod(id));
  const mods = readMods();
  // Turning on a new discovery should leave it where the menu showed it.
  if (on && !mods.order.includes(id)) mods.order = [...new Set([...mods.order, ...known()])];
  setMods(withMod(mods, id, on));
}
/** Turns it off from its own menu, where nothing is left to turn it on again: with an undo. @param {string} id */
export function hide(id) {
  const { name } = face(id), before = rightNow().right, after = withoutMod(id);
  turn(id, false);
  hidden = { id, before, after };
  // With the page now shown, kanade-core opens the column again if it was closed since: only a copy on screen hears "undo".
  offerUndo("kanade-strip", `${name} hidden`, pageNow(space()));
}
/** Every copy of the strip on screen is asked: the first one does it. */
export function unhide() {
  if (!hidden) return;
  const { id, before, after } = hidden;
  hidden = null;
  setMods(withMod(shared(MODS_KEY), id, true));
  setRight(withBack(before, after));
}
const hold = () => setRight(withHeld(spaces().map(space => space.id)));
/** One place to the left or to the right. @param {string} id @param {number} by */
export function move(id, by) { hold(); setMods(withMove(shared(MODS_KEY), id, by)); }

/** Only those shown trade places; missing folders keep theirs. Pure. @param {string[]} all @param {string[]} shown */
export function woven(all, shown) {
  const slots = new Set(shown);
  let i = 0;
  return [...new Set([...all, ...shown])].map(id => slots.has(id) ? shown[i++] : id);
}
/** @param {string[]} shown enabled icons in the strip, or all installed mods in the menu */
export function reorder(shown) { hold(); setMods(withOrder(shared(MODS_KEY), woven(readMods().order, shown))); }

/* ---------- what they show ---------- */

/** @param {string} id @param {0 | 1} lv @returns {Item[]} */
function moves(id, lv) {
  const on = modsOn(), i = on.indexOf(id);
  if (i < 0) return [];
  // At the end it still takes a press, and does nothing: the keyboard would otherwise jump to the row that moves it back.
  return /** @type {const} */ ([["left", -1, i > 0, "first"], ["right", 1, i < on.length - 1, "last"]]).map(([way, by, can, end]) => ({
    key: `${way}-${id}`, lv, icon: `arrow-${way}`, name: `Move ${way}`, ink: can ? "rest" : "low", detail: can ? "" : end, act: () => { if (can) move(id, by); } }));
}
/** @param {string} id @param {0 | 1} lv @returns {Item} */
const from = (id, lv) => ({ key: `from-${id}`, lv, icon: "folder", name: `mods/${id}`, ink: "low" });

/** A separate copy in its own tab, in the active space. Nothing, safely, when there is none, or the mod is gone. @param {string} id @returns {boolean} whether a tab opened */
export function openTab(id) {
  const at = spaces().find(s => s.active)?.id;
  if (!at || !known().includes(id)) return false;
  const { name, own } = face(id);
  // Herdr gives the new pane no terminal of its own. Files starts where the person was.
  const source = id === "files" && focused()?.pane;
  run("tab.new", { space: at, name, mod: own ? `kanade-${id}` : id, ...(own && { props: { part: "tab", ...(source && { source }) } }) });
  return true;
}

/** A separate copy, even when the mod is off in this column. @param {MenuCtx} m @param {string} id @param {0 | 1} lv @returns {Item} */
function tabRow(m, id, lv) {
  return { key: `tab-${id}`, lv, icon: "panel-top", name: "Open in tab", ...(spaces().some(s => s.active) ? { act: m.go(() => openTab(id)) } : { ink: "low", detail: "No active space" }) };
}

/** Shown in the column: the way back when this mod's icon opens a tab by default. @param {MenuCtx} m @param {string} id @param {0 | 1} lv @returns {Item} */
function sidebarRow(m, id, lv) {
  return { key: `sidebar-${id}`, lv, icon: "panel-right", name: "Show in sidebar", act: m.go(() => setRight(withPage(space(), id))) };
}

/** Its icon opens a tab by default, or the column: a choice kept per mod, in kanade.mods. @param {MenuCtx} m @param {string} id @param {0 | 1} lv @returns {Item} */
function tabDefaultRow(m, id, lv) {
  const on = tabOf(id);
  return { key: `default-tab:${id}`, lv, icon: on ? "toggle-right" : "toggle-left", name: "Open in tab by default", check: on, act: m.go(() => setTab(id, !on)) };
}

/** @param {MenuCtx} m @param {string} id @returns {(Item | false)[]} */
function halves(m, id) {
  const at = space(), low = lowNow(at), why = low === id ? "" : whyNot();
  return [
    low === id && { key: "swap", icon: "arrow-up-down", name: "Swap the halves", act: m.go(() => swap(space())) },
    low === id && { key: "one", icon: "x", name: "Close the lower half", act: m.go(() => closeLow(space())) },
    low !== id && { key: "below", icon: "panel-bottom", name: "Show below", ink: why ? "low" : "rest", detail: why || "Shift click", act: why ? undefined : m.go(() => below(space(), id)) },
    low !== null && { key: "reset", icon: "rotate-ccw", name: "Reset split", act: m.go(() => { run("kanade-core.reset-split"); }) },
  ];
}

/** @param {MenuCtx} m @param {string} id @param {0 | 1} lv @param {IconPicker} picker @returns {Item[]} */
function iconRows(m, id, lv, picker) {
  // The picker replaces the menu at its anchor: don't close it first with m.go.
  const choose = (/** @type {Context} */ cx) => picker.open(cx, id);
  /** @type {Item[]} */
  const rows = [{ key: `icon-${id}`, lv, icon: face(id).icon, name: "Icon…", act: choose, keys: { right: choose } }];
  if (modIconOf(id)) rows.push({ key: `reset-icon-${id}`, lv, icon: "rotate-ccw", name: "Reset icon",
    act: m.go(() => { if (picker.valid(id)) setModIcon(id, null); }) });
  return rows;
}

/** The menu of one mod. @param {string} id @param {(cx: Context) => void} mods opens the menu of all of them @param {IconPicker} picker @returns {MenuSpec} */
export const modMenu = (id, mods, picker) => ({ label: face(id).name, rows: m => {
  const own = Object.hasOwn(MODS, id), [first, ...rest] = halves(m, id).filter(row => row !== false), [left, ...right] = moves(id, 0);
  return [
    !own && from(id, 0), first && { ...first, gap: own ? 0 : 8 }, ...rest, ...(tabOf(id) ? [sidebarRow(m, id, 0)] : [tabRow(m, id, 0)]), tabDefaultRow(m, id, 0),
    left && { ...left, gap: 8 }, ...right, ...iconRows(m, id, 0, picker),
    { key: "hide", gap: 8, icon: "eye-off", name: "Hide", act: m.go(() => hide(id)) },
    { key: "mods", icon: "blocks", name: "Mods", act: m.go(mods) },
  ];
} });

/** Folder names like "all" or "left-files" must not collide with the menu's own rows. @param {string} id */
const modKey = id => Object.hasOwn(MODS, id) ? id : `external:${id}`;
/** @param {string[]} a @param {string[]} b */
const same = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * Inline origins keep the list the same height as mods cross groups.
 * @param {MenuCtx} m @param {string} id @param {boolean} on @param {IconPicker} picker
 * @param {import("./mods.js").Face} display @param {Pick<import("./row.js").RowSpec, "drag" | "move">} gestures @returns {Item[]}
 */
function choice(m, id, on, picker, { name, icon, own }, gestures) {
  const { query } = m;
  if (query && !name.toLowerCase().includes(query) && !id.toLowerCase().includes(query)) return [];
  const key = modKey(id), open = Boolean(m.opened[key]);
  const detail = `${own ? "Kanade" : "From others"}  ${on ? "On" : "Off"}`;
  const unfold = (/** @type {Context} */ cx) => m.flip(key, cx);
  return [
    { key, icon, name, detail, check: on, ink: on ? "rest" : "low", act: () => turn(id, !on), unfold, open, ...(query ? { cancelOnMove: true } : { grip: true, drop: true, ...gestures }) },
    ...(open && !own ? [from(id, 1)] : []), ...(open ? [tabRow(m, id, 1), tabDefaultRow(m, id, 1), ...iconRows(m, id, 1, picker)] : []), ...(open && !query ? moves(id, 1) : []),
  ];
}

/** Every mod of the column, on or off. Only this popup sees a drag until release. @param {IconPicker} picker @param {import("gpui-base").InputState} search @returns {MenuSpec} */
export function modsMenu(picker, search) {
  /** @type {{ was: string[], order: string[] } | null} */ let held = null;
  return { label: "Mods", width: sizes().float.mods, search, rows(m) {
    // Read the shared catalogue once for all the names on each keystroke.
    const found = shared(FOUND), icons = shared(MOD_ICONS), was = known(), on = new Set(modsOn(undefined, found));
    // Filtering or a change elsewhere cancels the gesture.
    if (held && (m.query || !same(held.was, was))) held = null;
    const order = held?.order ?? was;
    const rows = order.flatMap((id, i) => choice(m, id, on.has(id), picker, face(id, undefined, found, icons), {
      move: by => { if (!held && order[i + by] && same(order, known())) reorder(moved(order, id, i + by)); },
      drag: {
        start: () => { held = { was, order }; },
        over: (to, below) => {
          if (!held) return;
          const rest = held.order.filter(x => x !== id), at = rest.findIndex(x => modKey(x) === to);
          if (at < 0) return;
          rest.splice(at + Number(below), 0, id);
          held.order = rest;
        },
        end: ok => {
          const drop = held;
          held = null;
          if (ok && drop && !same(drop.was, drop.order) && same(drop.was, known())) reorder(drop.order);
        },
      },
    }));
    if (!rows.length) rows.push({ key: "empty", name: "No matching mods", ink: "low" });
    return [...rows, { key: "all", gap: 8, icon: "sliders-horizontal", name: "All settings…", act: m.go(() => { run("kanade-core.settings-mods"); }) }];
  } };
}

/** Those behind the “…”. @param {() => string[]} ids @returns {MenuSpec} */
export const moreMenu = ids => ({ label: "Other mods", rows: m => ids().map(id => {
  const { name, icon } = face(id), news = newsOf(id), at = space(), here = [pageNow(at), lowNow(at)].includes(id);
  return { key: id, icon, name, detail: id === lowNow(at) ? "below" : news.text, state: id === pageNow(at) ? "chosen" : here ? null : unseen(id, at, news), act: m.go(() => tabOf(id) ? openTab(id) : setRight(withPage(space(), id))) };
}) });
