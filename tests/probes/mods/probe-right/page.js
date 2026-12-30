// The entrance (and, in some modes, the exit) of a page of the native stack. This is what
// `lib/page.js` would hold: one Page for each mod shown in the right column.
import { div } from "gpui-kit";
import { shared } from "herdr";

export const KEY = "probe.slide";
/** @typedef {{ phase: "out" | "in" | "back", mode: string, id: string, from: string, dir: 1 | -1, n: number, at: number, w: number, slow: number }} Slide */

/** What each way to change pages does. `out`: time given to the page that leaves, before the
 *  stack changes. `by`: how far the new page comes from (1: its whole width). */
export const MODES = {
  cut: { out: 0, exit: 0, by: 0, fade: false, enter: 0 },
  slide: { out: 0, exit: 0, by: 1, fade: false, enter: 200 },          // the plan
  exit: { out: 100, exit: 1, by: 1, fade: false, enter: 200 },         // leaves whole, then enters whole
  soft: { out: 80, exit: 24 / 320, by: 1, fade: true, enter: 200 },    // a fade and a nudge, then enters whole
  axis: { out: 60, exit: 24 / 320, by: 40 / 320, fade: true, enter: 160 }, // both only nudge and fade
  near: { out: 0, exit: 0, by: 40 / 320, fade: true, enter: 160 },     // no exit, a short faded entrance
};

export class Page {
  constructor(/** @type {string} */ id) { this.id = id; this.seen = 0; }

  /** @param {any} el @param {(what: string) => void} log */
  root(el, log) {
    const s = /** @type {Slide | null} */ (shared(KEY)), m = MODES[s?.mode ?? "cut"] ?? MODES.cut;
    const slow = s?.slow ?? 1, w = s?.w ?? 320;
    let left = 0, opacity = 1, ms = m.enter;
    // Late: a page must never stay out of sight, whatever was missed.
    const fresh = s && Date.now() - s.at < 350 * slow;
    if (fresh && s.phase === "in" && s.id === this.id && s.n !== this.seen && m.enter) {
      left = s.dir * w * m.by; if (m.fade) opacity = 0;
    } else if (fresh && s.phase === "out" && s.from === this.id) {
      left = -s.dir * w * m.exit; if (m.fade) opacity = 0; ms = m.out;
    }
    const move = { duration: Math.max(1, ms * slow), easing: s?.phase === "out" ? "ease-in" : "ease-out" };
    log(`render left=${left} opacity=${opacity} phase=${s?.phase} n=${s?.n} seen=${this.seen}`);
    return div().id(`page-${this.id}`).relative().size_full().overflow_hidden()
      // Fires each time the page comes back: what it last measured went with its element.
      .on_size_change((_size, cx) => {
        const now = /** @type {Slide | null} */ (shared(KEY));
        log(`shown n=${now?.n}`);
        if (now && now.n !== this.seen) { this.seen = now.n; cx.notify(); }
      })
      .child(div().id(`page-${this.id}-in`).absolute().top(0).bottom(0).left(left).w(w).opacity(opacity)
        .transition("left", move).transition("opacity", move).child(el));
  }
}
