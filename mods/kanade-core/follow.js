// What the window must show for what is kept: `kanade.right` (open, the page of each half, by space) and `kanade.side`
// (folded). Both ways: a column someone closes with Herdr's own command is written back. Pure: main.js runs the steps.
import { COLUMNS, GLASS_MARGINS, STACKS, find } from "./base.js";
import { lowNow, pageNow, withPage } from "./right.js";

export const SIDE = "kanade.side";
/** Narrower than that, the left column is its rail. */
const NARROW = 120;
/** ms the strip has for a change of page (it plays it); then it is done without. */
export const STRIP_MS = 700;
/** ms after our own steps in which what changes in the window is their doing. */
const SETTLE_MS = 300;

/** `width`: what it goes back to. @typedef {{ v: 1, folded: boolean, width: number | null }} Side */
/** @param {unknown} raw @returns {Side} */
export function readSide(raw) {
  const kept = /** @type {any} */ (raw)?.v === 1 ? /** @type {any} */ (raw) : {};
  return { v: 1, folded: kept.folded === true, width: Number.isFinite(kept.width) && kept.width > NARROW ? Math.round(kept.width) : null };
}

/**
 * @typedef {object} Now
 * @property {any} layout @property {string} space @property {import("./right.js").RightNow} right @property {Side} side
 * @property {boolean | null} glassSplit null for the opaque layout
 * @property {string} foldTo @property {boolean} wide a window of 2000 px or more @property {boolean} mac @property {number} at ms
 */
/** `move`: mods must change half, only the layout's file can do it. @typedef {{ runs: [string, Record<string, any>][], right?: import("./right.js").Right, side?: Side, move: boolean, wait: number }} Look */

/** @param {any} layout @param {string} stack @returns {any[]} */
const pagesOf = (layout, stack) => find(layout, stack)?.children ?? [];
/** The page a stack shows. @param {any} layout @param {string} stack @returns {string | null} */
export function activeOf(layout, stack) {
  const seen = pagesOf(layout, stack).filter(child => !child.hidden);
  return seen.find(child => child.id === find(layout, stack)?.active)?.id ?? seen[0]?.id ?? null;
}

/** The mods of the lower half: they stay where they stand until one is asked for in the other. @param {any} layout @param {string[]} on @param {string | null} page @param {string | null} low @returns {string[]} */
export function lowerOf(layout, on, page, low) {
  const now = pagesOf(layout, STACKS.lower).map(child => child.id);
  return on.filter(id => id === low || (id !== page && now.includes(id)));
}

export class Follow {
  constructor() {
    /** What was wanted at the last look, and whether the window showed it. @type {{ want: any, is: any, done: boolean, space: string, page: string | null, since: number } | null} */ this.was = null;
    /** @type {boolean | null} */ this.wide = null;
    /** When it last asked for something: layout() follows a moment after. */ this.ran = 0;
  }

  /** @param {Now} now @returns {Look} */
  look(now) {
    const { layout, space } = now, { was } = this, at = (/** @type {string} */ id) => find(layout, id);
    /** @type {Look} */ const out = { runs: [], move: false, wait: 0 };
    const px = Number(at("sidebar")?.size?.px) || COLUMNS.left, narrow = px <= NARROW;
    const hidden = Boolean(at("sidebar")?.hidden), is = { open: !at("right")?.hidden, hidden, folded: hidden || narrow, page: activeOf(layout, STACKS.upper) };
    let { right, side } = now;
    const wanted = () => ({ open: right.right.open, folded: side.folded, page: pageNow(space, right), low: lowNow(space, right), foldTo: now.foldTo });
    let want = wanted();

    // Nothing new was asked, and what was there changed: a click, a key, a drag. It is kept.
    if (was?.done && now.at - this.ran > SETTLE_MS && JSON.stringify(want) === JSON.stringify(was.want) && was.space === space) {
      if (is.open !== was.is.open) out.right = right.right = { ...right.right, open: is.open };
      // The rail hidden by Herdr's own command: it only knows how to toggle.
      const folded = is.folded && !(is.hidden && !was.is.hidden && side.folded);
      if (folded !== was.is.folded) out.side = side = { ...side, folded };
      if (is.page && is.page !== was.is.page && right.on.includes(is.page)) { out.right = withPage(space, is.page, right); right = { ...right, right: out.right }; }
      want = wanted();
    }

    const run = (/** @type {string} */ name, /** @type {Record<string, any>} */ args) => out.runs.push([name, args]);
    const show = (/** @type {string} */ id, /** @type {boolean} */ on) => { const node = at(id); if (node && Boolean(node.hidden) === on) run(on ? "layout.show" : "layout.hide", { id }); };
    const widths = now.wide ? COLUMNS.wide : COLUMNS, others = now.wide ? COLUMNS : COLUMNS.wide;

    // The left column. Its width is the person's, but for ours, which follows the window.
    const gone = want.folded && now.foldTo === "nothing", rail = now.mac ? COLUMNS.railMac : COLUMNS.rail;
    if (want.folded && !narrow && side.width !== px) out.side = side = { ...side, width: px };
    show("sidebar", !gone);
    if (want.folded && !gone && !narrow) run("layout.resize", { id: "sidebar", px: rail });
    if (!want.folded && narrow) run("layout.resize", { id: "sidebar", px: side.width && side.width !== others.left ? side.width : widths.left });
    if (this.wide !== now.wide) {
      this.wide = now.wide;
      if (px === others.left) run("layout.resize", { id: "sidebar", px: widths.left });
      if (Number(at("right")?.size?.px) === others.right) run("layout.resize", { id: "right", px: widths.right });
    }

    // The right column, and a margin where a column is missing.
    show("right", want.open);
    if (now.glassSplit == null) { show("work-left", gone); show("work-right", !want.open); }
    for (const stack of Object.values(STACKS)) for (const child of pagesOf(layout, stack)) if (child.hidden) show(child.id, true);

    const upper = pagesOf(layout, STACKS.upper).map(child => child.id), lower = pagesOf(layout, STACKS.lower).map(child => child.id);
    out.move = Boolean((want.page && !upper.includes(want.page)) || (want.low && !lower.includes(want.low)));
    if (want.page && upper.includes(want.page) && is.page !== want.page) {
      // In the space shown, with the column open, the strip plays the change.
      const since = was && was.page === want.page && was.space === space ? was.since : now.at, late = now.at - since;
      if (was && was.space === space && want.open && is.open && was.is.page === is.page && late < STRIP_MS) out.wait = STRIP_MS - late;
      else run("layout.select", { stack: STACKS.upper, child: want.page });
    }
    const low = want.low && lower.includes(want.low) ? want.low : null;
    if (low && activeOf(layout, STACKS.lower) !== low) run("layout.select", { stack: STACKS.lower, child: low });
    if (low || !out.move) show("right-lower", Boolean(low));

    if (out.runs.length) this.ran = now.at;
    const same = was && was.page === want.page && was.space === space;
    this.was = { want, is, done: !out.runs.length && !out.move && !out.wait, space, page: want.page, since: same ? was.since : now.at };
    // Margin clicks don't change the columns: don't suppress a user's toggle while they settle.
    if (now.glassSplit != null) {
      for (const id of GLASS_MARGINS) { show(id, now.glassSplit); }
    }
    return out;
  }
}
