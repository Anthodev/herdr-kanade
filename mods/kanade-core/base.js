// The layout as it ships: every block of every mod, in its place. layouts/herdr-kanade.json is this, written by
// `KANADE_WRITE=1 node --test tests/layout.test.mjs`; layout-file.js makes the installed one from it.
//
// What is hard to see in it:
// - The 0 px blocks stand in `work`, which nothing hides: a mod starts the first time its place shows.
// - `work` has no gap: it would show beside a block of 0 px. Its margins are two empty rows, shown with a closed column.
// - An option can't set the size of `sidebar` or `right`: layout.resize would then be refused.
// - `right-upper` is hidden, never `right-stack`: Herdr keeps that click, and the stack would stay empty for good.
// - The theme is one of Herdr's: a layout that names one it doesn't have yet isn't applied. kanade-core puts its own.
// - A block added by a later version must be born `hidden`, for the copies of kanade that don't have its mod yet.
import { layoutOptionsOf } from "./options.js";
import { sizesOf } from "./sizes.js";

export const LAYOUT = "herdr-kanade";
export const STACKS = { upper: "right-stack", lower: "right-stack-2" };
/** px of the side columns, and of a wide window's (2000 px and more). `rail`: the left one folded. */
export const COLUMNS = { left: 272, right: 320, wide: { left: 304, right: 368 }, wideFrom: 2000, rail: 56, railMac: 84 };

const N = sizesOf("normal"), HEAD = { top: 11 + N.row + 6 + N.row, low: N.row + 6, foot: N.row + 16 };

/** @param {string} id @param {string} mod @param {Record<string, any>} [more] `part`: its only prop */
const block = (id, mod, { part, ...more } = {}) => ({ id, type: "block", ...more, content: { mod, ...(part && { props: { part } }) } });
const unseen = (/** @type {string} */ id, /** @type {string} */ mod, /** @type {string} */ part = "") => block(id, mod, { size: { px: 0 }, ...(part && { part }) });
export const GLASS_MARGINS = ["work-left", "work-right", "kanade-work-top", "kanade-work-bottom"];
export const margin = (/** @type {string} */ id) => ({ id, type: "row", size: { px: 8 }, hidden: true, children: /** @type {[]} */ ([]) });

/** @returns {Record<string, any>} a new one each time */
export const baseLayout = () => ({
  id: "root", type: "row", title: "Kanade", theme: "graphite", background: "chrome", titlebar: "none", traffic_lights: [20, 20],
  ui_font: "Geist", font: "JetBrains Mono", font_size: 13, terminal_padding: [20, 8], toast: "kanade-toast", terminal_menu: "kanade-pane",
  options: layoutOptionsOf(),
  children: [
    { id: "sidebar", type: "column", size: { px: COLUMNS.left }, min: COLUMNS.rail, max: 400, resizable: false, children: [
      block("side-top", "kanade-side", { part: "top", size: { px: N.top }, window_drag: true }),
      block("side-body", "kanade-side", { part: "body" }),
    ] },
    { id: "work", type: "row", padding: [8, 0], resizable: false, children: [
      margin("work-left"),
      { id: "main", type: "block", background: "chrome", content: { tab: "active", pane: {
        gap: 8, veil: 0.12, lone: true, corners: { radii: [10, 10, 10, 10], outside: "chrome" }, background: "background",
        header: { content: { mod: "kanade-pane", props: { part: "head" } }, height: N.head, position: "top", reveal: "always" },
      } } },
      margin("work-right"),
      unseen("core", "kanade-core"), unseen("update", "kanade-update"), unseen("quota", "kanade-quota"), unseen("machine", "kanade-machine"),
      unseen("subagent", "kanade-subagent"), unseen("quick", "kanade-quick"),
    ] },
    { id: "right", type: "column", size: { px: COLUMNS.right }, min: 280, max: 480, resizable: false, children: [
      block("right-head", "kanade-strip", { part: "head", size: { px: HEAD.top }, window_drag: true }),
      { id: "halves", type: "column", divider: { width: 2, color: "#00000000", hover: "input" }, children: [
        { id: "right-upper", type: "column", size: { weight: 55 }, min: 140, resizable: false, children: [
          { id: STACKS.upper, type: "stack", active: "files", children: [
            block("files", "kanade-files", { part: "page" }), block("sessions", "kanade-sessions", { part: "page" }),
          ] },
        ] },
        { id: "right-lower", type: "column", size: { weight: 45 }, min: 140, resizable: false, hidden: true, children: [
          block("low-head", "kanade-strip", { part: "low", size: { px: HEAD.low } }),
          { id: STACKS.lower, type: "stack", children: [] },
        ] },
      ] },
      block("right-foot", "kanade-strip", { part: "foot", size: { px: HEAD.foot }, hidden: true }),
    ] },
  ],
});

/** @param {any} node @returns {Generator<any>} every node of a tree, itself first */
export function* nodes(node) { yield node; for (const child of node?.children ?? []) yield* nodes(child); }
/** @param {any} tree @param {string} id @returns {any} */
export const find = (tree, id) => { for (const node of nodes(tree)) if (node?.id === id) return node; return null; };
