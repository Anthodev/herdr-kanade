// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Colours as text, "#rrggbb" or "#rrggbbaa". Pure. The arithmetic comes from the author's own kumi (MIT).

/** @typedef {`#${string}`} Color */

/** Nothing: for a layer that shows only under the pointer. @type {Color} */
export const UNSEEN = "#00000000";

const parts = (/** @type {string} */ c) => [1, 3, 5].map(i => Number.parseInt(String(c).slice(i, i + 2), 16) || 0);
const two = (/** @type {number} */ n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");

/** A colour with another alpha, two hex digits. @param {string} c @param {string} aa @returns {Color} */
export const veil = (c, aa) => /** @type {Color} */ (String(c).slice(0, 7) + aa);

/** `share` (0 to 1) of `over` mixed into `base`, opaque. @param {string} base @param {string} over @param {number} share @returns {Color} */
export function mix(base, over, share) {
  const a = parts(base), b = parts(over);
  return /** @type {Color} */ (`#${a.map((v, i) => two(v + (b[i] - v) * share)).join("")}`);
}

/** A colour as it shows over `base`, its alpha blended in. @param {string} c @param {string} base @returns {Color} */
export const flat = (c, base) => mix(base, c, String(c).length > 7 ? Number.parseInt(c.slice(7, 9), 16) / 255 : 1);

/** WCAG relative luminance, whatever the alpha. @param {string} c */
export function luminance(c) {
  const [r, g, b] = parts(c).map(v => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast of two colours, 1 to 21. @param {string} a @param {string} b */
export function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
