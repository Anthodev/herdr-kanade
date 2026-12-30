// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The change of page in the right column. Herdr draws only the page a stack shows, so the old and the new one can't
// slide together: the old one fades as it draws back 24 px, then the new one arrives over 40 px, from the side of its
// icon. This file holds all of it: `Pages` is the strip's half, `Page` the half of each mod of the column. They only
// talk through shared `kanade.slide`, as separate mods must.
//
// Clicks close together are what makes it hard. The page asked for last always wins, one that was leaving and is asked
// for again is told so ("back": nothing else would show it again), and whatever is missed, every page is drawn at rest
// 400 ms later.
import { div } from "gpui-kit";
import { checking, focused, layout, props, run, setShared, shared } from "herdr";
import { moving, onSize } from "./motion.js";

export const KEY = "kanade.slide";
/** In ms and px. `late`: an entrance older than that is not played. */
export const AXIS = { out: 60, exit: 24, enter: 160, from: 40, late: 350, rest: 400 };

/** `from`, `to`: ids of pages; `dir`: 1, the new one is to the right; `n` grows with each. @typedef {{ stack: string, phase: "out" | "in" | "back", from: string, to: string, dir: 1 | -1, n: number, at: number }} Slide */
/** @param {unknown} raw @returns {Slide | null} */
export function readSlide(raw) {
  const s = /** @type {any} */ (raw);
  return s && ["out", "in", "back"].includes(s.phase) && Number.isFinite(s.n) && Number.isFinite(s.at) ? s : null;
}

/** Where a page stands for what is said now. Pure. @param {Slide | null} s @param {string} me @param {number} seen the last `n` this page was laid out for @param {number} now @returns {{ left: number, opacity: number, ms: number, easing: "ease-in" | "ease-out" }} */
export function stand(s, me, seen, now) {
  const rest = /** @type {const} */ ({ left: 0, opacity: 1, ms: AXIS.enter, easing: "ease-out" });
  if (!s || now - s.at > AXIS.late || now < s.at - 1000) return rest;
  if (s.phase === "out" && s.from === me) return { left: -s.dir * AXIS.exit, opacity: 0, ms: AXIS.out, easing: "ease-in" };
  if (s.phase === "in" && s.to === me && s.n > seen) return { left: s.dir * AXIS.from, opacity: 0, ms: AXIS.enter, easing: "ease-out" };
  return rest;
}

/** One for each mod shown in the right column. */
export class Page {
  /** @param {string} id its child's id in the stack */
  constructor(id) {
    this.id = id; this.seen = 0;
    this.tab = props()?.part === "tab";
    /** Herdr starts copies on screen but keeps their timers in inactive tabs. @type {string | undefined} */
    this.owner = undefined;
  }

  /** A tab copy only follows its own tab. The column follows every one. */
  here() { return !this.owner || this.owner === focused()?.tab; }

  /**
   * The root of the page: what it holds, as large as its block.
   * @param {import("gpui-kit").NativeElement} el @param {number} width the block's, in px @returns {import("gpui-kit").NativeElement}
   */
  root(el, width) {
    // At init, focused() can still name the previous tab. Only a visible copy draws.
    if (this.tab) { this.owner = focused()?.tab; return el; }
    const at = moving() && !checking() ? stand(readSlide(shared(KEY)), this.id, this.seen, Date.now()) : null;
    const inner = div().id(`page/${this.id}`).absolute().top(0).bottom(0).left(at?.left ?? 0).w(width).opacity(at?.opacity ?? 1).child(el);
    if (at) for (const prop of /** @type {const} */ (["left", "opacity"])) inner.transition(prop, { duration: at.ms, easing: at.easing });
    // Fires each time the page is shown again: what it had measured went with its element.
    return onSize(div().id(`pages/${this.id}`).relative().size_full().overflow_hidden(), (_size, cx) => {
      const n = readSlide(shared(KEY))?.n ?? 0;
      if (n !== this.seen) { this.seen = n; cx.notify(); }
    }).child(inner);
  }
}

/** @param {any} node @param {string} id @returns {any} */
const find = (node, id) => node?.id === id ? node : (node?.children ?? []).map((/** @type {any} */ child) => find(child, id)).find(Boolean) ?? null;

/** For the strip: which page a stack shows, and how it goes from one to another. */
export class Pages {
  /**
   * In init().
   * @param {{ stack: string, slides?: (id: string) => boolean }} o `stack`: the node's id; `slides`: false for a page that doesn't use Page (someone else's mod): it leaves and comes without moving, and nobody waits for it
   */
  constructor({ stack, slides = () => true }) {
    this.stack = stack; this.slides = slides;
    /** Asked for, not yet in layout(). @type {string | null} */ this.wanted = null;
    this.leaving = false; this.given = false; this.n = 0; this.dir = /** @type {1 | -1} */ (1);
    // The strip was loaded again in the middle of a change.
    if (!checking() && readSlide(shared(KEY))?.stack === stack) setShared(KEY, null);
  }

  /** What the stack really shows. @returns {string | null} */
  shown() { return find(layout(), this.stack)?.active ?? null; }
  /** The page asked for last: layout() follows only a moment after. The plate of the strip goes there at once. @returns {string | null} */
  now() {
    const shown = this.shown();
    if (this.wanted === shown && !this.leaving) this.wanted = null;
    return this.wanted ?? shown;
  }

  /**
   * Shows a page.
   * @param {string} id @param {1 | -1} dir the side its icon is on, from the one shown @param {import("gpui-kit").Context | import("gpui-kit").AsyncContext} cx
   */
  go(id, dir, cx) {
    if (id === this.now()) return;
    this.wanted = id; this.dir = dir;
    // While a page leaves only the target changes: the wait doesn't start again.
    if (this.leaving) { cx.notify(); return; }
    const from = this.shown();
    if (!moving() || !from || !this.slides(from)) { this.enter(from, cx); return; }
    this.leaving = true;
    this.tell("out", from, id);
    cx.timer.after(AXIS.out, cx => { this.leaving = false; this.enter(from, cx); });
    cx.notify();
  }

  /**
   * The space changed while a page leaves: the page of the new one, `id`, is put there at once by kanade-core. Waited for as an
   * entrance, it would stay unseen: nothing plays, and only what is asked for after that does.
   * @param {string} id
   */
  give(id) { this.wanted = id; this.given = true; }

  /** @param {Slide["phase"]} phase @param {string} from @param {string} to */
  tell(phase, from, to) {
    this.n = Math.max(this.n, readSlide(shared(KEY))?.n ?? 0) + 1;
    setShared(KEY, { stack: this.stack, phase, from, to, dir: this.dir, n: this.n, at: Date.now() });
  }

  /** @param {string | null} from @param {import("gpui-kit").Context | import("gpui-kit").AsyncContext} cx */
  enter(from, cx) {
    const id = this.wanted ?? from;
    if (!id) return;
    if (this.given) { this.given = false; setShared(KEY, null); }
    else if (moving() && from) {
      this.tell(id === from ? "back" : "in", from, id);
      const { n } = this;
      cx.timer.after(AXIS.rest, () => { if (readSlide(shared(KEY))?.n === n) setShared(KEY, null); });
    }
    if (id !== this.shown()) run("layout.select", { stack: this.stack, child: id });
    cx.notify();
  }
}
