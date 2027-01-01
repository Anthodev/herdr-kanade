// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The colours, by role. A mod draws with palette() and skin(), never with theme() itself.
import { theme } from "herdr";
import { UNSEEN, mix } from "./color.js";

/** @typedef {import("./color.js").Color} Color */
/** What a list stands on: `nav` the side columns, `sheet` a terminal's pane, `float` a menu or a window. @typedef {"nav" | "sheet" | "float"} Zone */
/**
 * @typedef {object} Palette
 * @property {Color} chrome @property {Color} canvas @property {Color} background @property {Color} surface @property {Color} popover
 * @property {Color} hover @property {Color} selected @property {Color} raised @property {Color} border @property {Color} input
 * @property {Color} foreground @property {Color} muted @property {Color} dim @property {Color} accent @property {Color} cursor @property {Color} selection
 * @property {Color} working @property {Color} blocked @property {Color} done
 * @property {Color} tint the ground of a row that waits for the person
 * @property {Color} popover_hover
 */

const ROLES = ["chrome", "canvas", "background", "surface", "popover", "hover", "selected", "raised", "border", "input",
  "foreground", "muted", "dim", "accent", "cursor", "selection", "working", "blocked", "done"];

/** The roles filled from what Herdr gives; pure. `tint` and `popover_hover` are kanade's own: another theme has none, so they are worked out. @param {Record<string, string> | null | undefined} t @returns {Palette} */
export function paletteOf(t) {
  /** @type {any} */ const p = {};
  // Unseen in `herdr-app check`, where there is no theme.
  for (const role of ROLES) p[role] = t?.[role] ?? t?.foreground ?? UNSEEN;
  // Glass leaves Herdr's window underlay clear. Mod content still needs the pane surface.
  if (t?.background === UNSEEN && t.surface) p.background = t.surface;
  p.tint = t?.tint ?? mix(p.chrome, p.blocked, 0.11);
  p.popover_hover = t?.popover_hover ?? mix(p.popover, p.raised, 0.5);
  return p;
}

/** @type {Record<string, string> | null} */ let last = null;
/** @type {Palette | null} */ let kept = null;

/** The colours now. @returns {Palette} */
export function palette() {
  const t = theme();
  if (kept && last && t && ROLES.every(role => t[role] === last?.[role]) && t.tint === last.tint && t.popover_hover === last.popover_hover) return kept;
  last = t ?? null;
  kept = paletteOf(t);
  return kept;
}

/**
 * How rows look where they stand.
 * `hover`, `front`: the ground of a row under the pointer, of the current one. `notch`: what stands behind a gauge's limit.
 * `detail`, `detailFront`: the ink of the detail at rest, on the current row.
 * @param {Zone} zone @param {Palette} [p]
 * @returns {{ base: Color, hover: Color, front: Color, notch: Color, detail: Color, detailFront: Color }}
 */
export function skin(zone, p = palette()) {
  const ink = { detail: p.dim, detailFront: p.muted };
  if (zone === "float") return { base: p.popover, hover: p.popover_hover, front: p.raised, notch: p.popover, ...ink };
  // A pane's header is already the current surface: it lights up no more.
  if (zone === "sheet") return { base: p.background, hover: UNSEEN, front: UNSEEN, notch: p.background, ...ink };
  return { base: p.chrome, hover: p.hover, front: p.selected, notch: p.chrome, ...ink };
}
