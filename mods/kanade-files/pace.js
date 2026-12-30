// When the folder and its repository are read again without being asked: while the window is in front, slower after a slow
// read, not at all behind another app, where a change is only remembered. Pure: the time comes in.
//
// From kumi-files (Herdr Roundup's `roundup-files` 0.12.0, Apache-2.0). Changed: a watched folder is read less often.

/** ms between two reads nobody asked for; `WATCHED`: a watch already says what changes, but for a few things (a folder too large for it, a repository above). */
export const POLL = 10_000, WATCHED = 30_000;
const SLOW = 500, MOST = 60_000;

/** How long to hold back after a read of `ms`: five times as long, once it is slow. @param {number} ms */
export const hold = ms => ms < SLOW ? 0 : Math.min(MOST, 5 * ms);

/** `front`: the window was in front at the last look. `pollAt`: the next read without a change. `watchAt`: until then a change waits. @typedef {{ front: boolean | null, pollAt: number, watchAt: number, dirty: boolean }} Pace */
/** @param {number} now @returns {Pace} */
export const newPace = now => ({ front: null, pollAt: now + POLL, watchAt: 0, dirty: false });

/** A look at the clock: whether to read now. @param {Pace} p @param {boolean} front @param {number} now @param {boolean} watched */
export function due(p, front, now, watched) {
  const back = front && p.front === false;
  p.front = front;
  if (!front) return false;
  return (back && (p.dirty || !watched)) || now >= p.pollAt || (p.dirty && now >= p.watchAt);
}
/** The watch saw something: whether to read now, else it waits for due(). @param {Pace} p @param {boolean} front @param {number} now */
export function changed(p, front, now) {
  if (front && now >= p.watchAt) return true;
  p.dirty = true;
  return false;
}
/** @param {Pace} p */
export const started = p => { p.dirty = false; p.pollAt = Infinity; };
/** @param {Pace} p @param {number} took @param {number} now @param {boolean} watched */
export function ended(p, took, now, watched) {
  p.watchAt = now + hold(took);
  p.pollAt = Math.max(now + (watched ? WATCHED : POLL), p.watchAt);
}
