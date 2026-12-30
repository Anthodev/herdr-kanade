// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The measures of DESIGN.md, for the density chosen. In px at zoom 1, as Herdr wants them.
import { layoutOptions, settings } from "herdr";

/** What doesn't depend on the density. `top`: the height of the left column's head; `page`: the room above the first row of a page of the right column. `x`: places from the left of a row (`end`: from its right); `level`: one step in. */
const FIXED = {
  x: { bar: 4, inset: 12, icon: 20, name: 46, end: 20, level: 26 },
  radius: { row: 6, float: 10, bar: 2, gauge: 1 },
  float: { menu: 288, mods: 320, card: 340, settings: 520, go: 560, toast: 340 },
  seg: 24, tool: 28, slot: 36, goMax: 420, footShare: 0.42, top: 44, page: 11,
};

const NORMAL = { ...FIXED, compact: false, row: 30, line: 20, text: 13, small: 12, head: 36, bar: { short: 10, full: 22, wide: 28, w: 3, wBlocked: 5 }, act: 26, group: 24, desc: 19 };
const COMPACT = { ...FIXED, compact: true, row: 26, line: 18, text: 12.5, small: 11.5, head: 32, bar: { short: 10, full: 18, wide: 24, w: 3, wBlocked: 5 }, act: 24, group: 22, desc: 18 };

/** @typedef {typeof NORMAL} Sizes */

/** @param {unknown} density "normal" or "compact" @returns {Sizes} */
export const sizesOf = density => density === "compact" ? COMPACT : NORMAL;

/** The measures now. `row`: a row; `line`: a line of unfolded text; `head`: a pane's header; `act`: an action of a row; `desc`: what a description adds to its row. */
export const sizes = () => sizesOf(layoutOptions()?.density);

/** The font of code that unfolds: the terminals' family, at a mod's size. @returns {{ family: string, size: number, line: number }} */
export function codeFont() {
  const s = sizes();
  return { family: String(settings()?.font_family ?? "JetBrains Mono"), size: s.small, line: s.line };
}

/** The family the mods are drawn in. */
export const uiFont = () => String(settings()?.ui_font_family ?? "Geist");

/** The person's zoom. Herdr applies it to what is drawn, but gives events and measured sizes in window px: divide those by it. */
export const zoom = () => Number(settings()?.zoom) || 1;

/** The window's inner size in px at zoom 1; null in `herdr-app check`. @returns {{ width: number, height: number } | null} */
export function windowSize() {
  try {
    const size = globalThis.window?.viewport_size?.(), z = zoom();
    return size?.width ? { width: size.width / z, height: size.height / z } : null;
  } catch { return null; }
}
