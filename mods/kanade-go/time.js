// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Times in minutes, never in seconds.

const MINUTE = 60_000;

/** A duration: "now", "12 min", "3 h", "5 d". "" for none. @param {number | null | undefined} ms */
export function ago(ms) {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return "";
  const minutes = Math.floor(ms / MINUTE);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 1440)} d`;
}

/** How long ago a moment was, as ago() writes it. @param {number | null | undefined} since in ms since the epoch @param {number} [now] */
export const since = (since, now = Date.now()) => since ? ago(Math.max(0, now - since)) : "";

/**
 * Draws a view again each minute, for its times: once, in init(). Every mod ticks on the clock's minute, so they
 * share one drawing of the window.
 * @param {import("gpui-kit").AsyncContext} cx @param {() => boolean} [visible] e.g. `() => window()?.visible !== false`
 */
export function everyMinute(cx, visible = () => true) {
  const tick = (/** @type {import("gpui-kit").AsyncContext} */ cx) => { if (visible()) cx.notify(); };
  cx.timer.after(MINUTE - Date.now() % MINUTE, cx => { tick(cx); cx.timer.every(MINUTE, tick); });
}
