// The mods: those of the right column in the order of their icons, then the others.
import { div } from "gpui-kit";
import { shared } from "herdr";
import { reorder, turn } from "./choices.js";
import { columnOf, moved } from "./column.js";
import { FOUND, KEY as MODS_KEY, MODS, faceOf, isOn, setTab, tabOf } from "./mods.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("./list.js").Item} Item @typedef {import("./row.js").RowSpec} RowSpec @typedef {import("./column.js").Line} Line @typedef {import("./sections.js").Win} Win */

/** @param {string} name @param {number} [gap] @returns {Item} */
const group = (name, gap = 0) => ({ key: `group-${name}`, gap, h: sizes().group, draw: () => {
  const s = sizes();
  return div().h(s.group).px(s.x.icon).flex().items_center().text_size(s.small).line_height("18px").text_color(palette().dim).child(name);
} });

/** @param {Line} mod @param {Win} w @param {Partial<RowSpec> & { moves?: import("./row.js").Act[] }} [more] @returns {RowSpec} */
export function modRow({ id, own, on, gone, author }, w, { moves = [], ...more } = {}) {
  const { name, icon } = faceOf(id), by = author || "Someone else", flip = (/** @type {Context} */ cx) => w.pick(() => turn(id, !on), cx), key = `m-${id}`;
  const rows = (/** @type {import("./float.js").MenuCtx} */ m) => moves.map(({ id, icon, name, act }) => ({ key: id, icon, name: name.split(" (")[0], detail: id === "up" ? "Alt ↑" : "Alt ↓", act: m.go(act) }));
  if (gone) return { key, icon: "unplug", name, ink: "low", detail: "not installed", title: `mods/${id} isn’t there. Its place and its choice are kept until it comes back`, menu: moves.length ? { label: name, rows } : undefined, acts: moves, aside: true, ...more };
  return { key, icon, name, ink: on ? "rest" : "low", detail: `${by}  ${on ? "On" : "Off"}`, say: `${name}, by ${by}`, check: on, act: flip, acts: moves, aside: true,
    ...(!own && { desc: "Someone else’s code: once on, it can do all that you can.", title: `mods/${id}, by ${by}. Someone else’s code: once on, it can do all that you can` }),
    // A mod of the right column only: whether its icon opens a tab by default, kept per mod in kanade.mods.
    menu: { label: name, rows: m => [{ key: "turn", icon: on ? "toggle-right" : "toggle-left", name: on ? "Turn off" : "Turn on", act: m.go(flip) }, ...(own && MODS[id].kind !== "right" ? [] : [{ key: "tab-default", icon: tabOf(id) ? "toggle-right" : "toggle-left", name: "Open in tab by default", check: tabOf(id), act: m.go((/** @type {Context} */ cx) => w.pick(() => setTab(id, !tabOf(id)), cx)) }]), ...rows(m)] }, ...more };
}

/** @param {Item[]} rest the section's own rows @param {Win} w @returns {Item[]} */
export function modRows(rest, w) {
  const now = columnOf(shared(MODS_KEY), shared(FOUND)), was = now.map(mod => mod.id), order = w.held?.filter(id => was.includes(id)) ?? was, last = order.length - 1;
  const step = (/** @type {string} */ id, /** @type {number} */ by, /** @type {Context} */ cx) => { const other = order[order.indexOf(id) + by]; if (other) w.pick(() => reorder(moved(order, id, other, by > 0)), cx); };
  const elsewhere = Object.keys(MODS).filter(id => MODS[id].kind !== "right" && !rest.some(item => item.key === `m-${id}`));
  return [
    group("Right column, in the order of its icons"),
    ...order.map((id, i) => modRow(/** @type {Line} */ (now.find(mod => mod.id === id)), w, {
      moves: [...i > 0 ? [{ id: "up", icon: "arrow-up", name: "Move up (Alt ↑)", act: (/** @type {Context} */ cx) => step(id, -1, cx) }] : [], ...i < last ? [{ id: "down", icon: "arrow-down", name: "Move down (Alt ↓)", act: (/** @type {Context} */ cx) => step(id, 1, cx) }] : []],
      move: (by, cx) => step(id, by, cx), drop: true,
      drag: { start: () => { w.held = order; }, over: (key, below) => { w.held = moved(w.held ?? order, id, key.slice(2), below); }, end: (ok, cx) => { const { held } = w; w.held = null; if (ok && held && held.join("\n") !== was.join("\n")) w.pick(() => reorder(held), cx); } },
    })),
    group("Elsewhere", 14),
    ...elsewhere.map(id => modRow({ id, own: true, on: isOn(id), gone: false, author: "Kanade" }, w)), ...rest,
  ];
}
