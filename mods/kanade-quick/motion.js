// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// What moves, and for how long. Herdr animates opacity, width, height, left and top, in px only, and an
// element adopts its first value without moving: what is animated needs a stable .id() and must have been
// drawn once before. With the Motion option off, nothing here does anything.
import { div } from "gpui-kit";
import { layoutOptions } from "herdr";
import { zoom } from "./sizes.js";

/** @typedef {import("gpui-kit").NativeElement} El @typedef {"opacity" | "width" | "height" | "left" | "top"} MotionProperty */

/** In ms. `ghost`: how long a row that goes is still drawn. */
export const MS = { slide: 200, fade: 150, cross: 220, crossDelay: 120, shift: 240, fill: 600, ghost: 260, breath: 5600 };

/** Known for as long as `once()` runs. @type {boolean | null} */ let known = null;

export const moving = () => known ?? layoutOptions()?.motion !== false;

/** Runs `fn`, a drawing, with the option read once: a list asks for it a thousand times. @template T @param {() => T} fn @returns {T} */
export function once(fn) {
  const was = known;
  known = moving();
  try { return fn(); } finally { known = was; }
}

/** @param {El} el @param {number} duration @param {MotionProperty[]} props @returns {El} */
function move(el, duration, props) {
  if (!moving()) return el;
  // A number is an ease-out.
  for (const prop of props) el.transition(prop, duration);
  return el;
}

/** Slides to its new place: 200 ms. @param {El} el @param {...MotionProperty} props */
export const slide = (el, ...props) => move(el, MS.slide, props);
/** Clear the strip at once on entry; wait for its whole fade before crossing back.
 * @param {El} el @param {boolean} offered */
export function slideBadge(el, offered) {
  if (offered) return slide(el, "left");
  return moving() ? el.transition("left", { duration: MS.slide, delay: MS.cross, easing: "ease-out" }) : el;
}
/** Follows at once, and still knows where it was for the next slide(): what is held in the hand. @param {El} el @param {...MotionProperty} props */
export const hold = (el, ...props) => move(el, 0, props);
/** Fades: 150 ms. @param {El} el */
export const fade = el => move(el, MS.fade, ["opacity"]);
/** One leg of a crossfade. @param {El} el @param {number} [delay] */
export const cross = (el, delay = 0) => moving() ? el.transition("opacity", { duration: MS.cross, delay, easing: "ease-out" }) : el;

/** Explicit targets, not .hover styles: the host only transitions changes between draws.
 * Both ways, the outgoing layer fades now; the incoming one waits 120 ms (also enough to clear the badge).
 * @param {El} el @param {boolean} visible @param {boolean} [immediate] keyboard, armed or suppressed */
export function reveal(el, visible, immediate = false) {
  el.opacity(visible ? 1 : 0);
  return immediate ? el : cross(el, visible ? MS.crossDelay : 0);
}

/** Page turns couple position and opacity, with different easings out and in.
 * @param {El} el @param {{ ms: number, easing: "ease-in" | "ease-out" }} phase */
export function axis(el, { ms, easing }) {
  if (moving()) el.transition("left", { duration: ms, easing }).transition("opacity", { duration: ms, easing });
  return el;
}
/** The vertical mark: 240 ms. @param {El} el @param {...MotionProperty} props */
export const shift = (el, ...props) => move(el, MS.shift, props);
/** A gauge that fills: 600 ms. @param {El} el */
export const fill = el => move(el, MS.fill, ["width"]);

/**
 * The slow breath of what works. It draws the whole mod again some 25 times a second: only on what is really
 * on screen (List sees to it for its rows).
 * @param {El} el @returns {El}
 */
export const breathe = el => moving() ? el.loop("opacity", { from: 1, to: 0.38, period: MS.breath }) : el;

/**
 * An unseen child: `fn` runs once, right after the first layout that has it. A new id runs it again.
 * @param {string} id @param {(cx: import("gpui-kit").Context) => void} fn @returns {El}
 */
export const afterLayout = (id, fn) => div().id(id).absolute().top(0).left(0).size(0).on_size_change((_size, cx) => fn(cx));

/** Says how large an element is, in px at zoom 1, at first and when it changes. It needs an id. @param {El} el @param {(size: { width: number, height: number }, cx: import("gpui-kit").Context) => void} fn @returns {El} */
export const onSize = (el, fn) => el.on_size_change((size, cx) => { const z = zoom(); fn({ width: size.width / z, height: size.height / z }, cx); });
