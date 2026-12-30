// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The lying mark: a measure and its limit. And the last hour of an agent, as a strip.
import { div } from "gpui-kit";
import { fill, shift } from "./motion.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").NativeElement} El @typedef {import("./color.js").Color} Color @typedef {import("./theme.js").Palette} Palette */
/** In %. `limit`: where the notch is; `past`: the limit is crossed, on whichever side it matters. @typedef {{ value: number, limit?: number | null, past?: boolean }} Gauge */

const HEIGHT = 2, NOTCH = 4;
const clamp = (/** @type {number} */ n) => Math.max(0, Math.min(100, Number(n) || 0));

/** One measure, 2 px high. @param {Gauge} g @param {{ id: string, width: number, notch: Color, paint?: Palette }} o `notch`: the colour behind (skin().notch) @returns {El} */
export function gauge({ value, limit = null, past = false }, { id, width, notch, paint = palette() }) {
  const to = width * clamp(value) / 100, layer = (/** @type {string} */ name) => fill(div().id(`${id}/${name}`).absolute().left(0).top(0).h(HEIGHT).w(to).rounded(1));
  const track = div().id(id).relative().w(width).h(HEIGHT).flex_none().rounded(1).bg(paint.border)
    .child(layer("value").bg(paint.muted)).child(shift(layer("past").bg(paint.working).opacity(past ? 1 : 0), "opacity"));
  if (limit == null) return track;
  return track.child(div().absolute().top(0).left(Math.max(0, Math.min(width - NOTCH, width * clamp(limit) / 100 - NOTCH / 2))).w(NOTCH).h(HEIGHT).bg(notch));
}

/** Several measures side by side in one row. @param {Gauge[]} list @param {{ id: string, width: number, notch: Color, gap?: number, paint?: Palette }} o @returns {El} */
export function gauges(list, { id, width, notch, gap = 4, paint = palette() }) {
  const each = (width - gap * (list.length - 1)) / Math.max(1, list.length);
  return div().flex().gap(gap).children(list.map((g, i) => gauge(g, { id: `${id}/${i}`, width: each, notch, paint })));
}

/** @type {Record<string, [height: number, colour: keyof Palette]>} */
const PART = { working: [5, "working"], done: [9, "done"], blocked: [12, "blocked"], idle: [2, "input"] };
const STRIP_GAP = 2;

/** Widths that follow the minutes, none under 2 px, for a strip `width` px wide. Pure. @param {number[]} minutes @param {number} width */
export function stripWidths(minutes, width) {
  const room = Math.max(0, width - STRIP_GAP * (minutes.length - 1)), total = minutes.reduce((a, b) => a + b, 0) || 1;
  const small = minutes.map(m => room * m / total < 2), left = room - 2 * small.filter(Boolean).length;
  const rest = minutes.reduce((sum, m, i) => small[i] ? sum : sum + m, 0) || 1;
  return minutes.map((m, i) => small[i] ? 2 : left * m / rest);
}

/**
 * An hour, 12 px high: the height says the state as much as the colour.
 * @param {[status: string | null, minutes: number][]} parts oldest first; null: nothing known (history.js's hourParts())
 * @param {{ id: string, width: number, paint?: Palette }} o @returns {El}
 */
export function hourStrip(parts, { id, width, paint = palette() }) {
  const widths = stripWidths(parts.map(([, minutes]) => minutes), width);
  return div().id(id).w(width).h(12).flex().items_end().gap(STRIP_GAP).children(parts.map(([status], i) => {
    const [height, colour] = PART[status ?? ""] ?? [2, "border"];
    return div().flex_none().w(widths[i]).h(height).rounded(1).bg(paint[colour]);
  }));
}
