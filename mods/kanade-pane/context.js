// How full the context of a pane's agent is, from the files the agent keeps on this computer. One reader for each head.
//
// - Working and on screen: every 15 s; at each change of state at once, and 2 s later for what is written after it.
// - At rest: after 1 min, then less and less often, down to every 5 min. Not on screen: nothing, until it is again.
// - A file is read only when it changed. Nothing found, or a failed read: tried again, later and later.
// - Module code is shared by the copies: two reads at once for all the panes, not two for each.
//
// Modified copy of Herdr Roundup 0.12.0 (roundup-pane, https://github.com/carstenlucke/herdr-roundup, Apache-2.0),
// by way of the author's kumi. Changed: no plan limits, no idle compaction, no sweep of files, no wait while the pane is
// out of sight, rarer looks at rest, only the share is kept, types. See licenses/herdr-roundup-LICENSE.
import claude from "./agent-claude.js";
import codex from "./agent-codex.js";
import opencode from "./agent-opencode.js";
import pi from "./agent-pi.js";
import { NO_ANSWER, NO_READING, UNSURE } from "./locate.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").AsyncContext} AsyncContext */
/** @typedef {import("./locate.js").IO} IO @typedef {import("./locate.js").Strategy} Strategy @typedef {import("./locate.js").Reading} Reading */

/** Past this share, the gauge says so. */
export const LIMIT = 80;
export const WORKING_MS = 15_000, AFTER_STATUS_MS = 2_000;
export const REST_MS = [60_000, 120_000, 300_000], RETRY_MS = [15_000, 30_000, 60_000, 120_000, 300_000];

/** @type {Strategy[]} */
export const STRATEGIES = [claude, codex, pi, opencode];

/** The files of another machine's agent are there, not here. @param {{ terminal: string | null, app?: string | null, program?: { key: string } } | undefined} pane @param {Strategy[]} [list] */
export function strategyFor(pane, list = STRATEGIES) {
  if (!pane?.terminal || pane.terminal.includes("/")) return null;
  const keys = [pane.program?.key, pane.app];
  return list.find(s => s.matches.some(name => keys.includes(name))) ?? null;
}

/** The share of the window in use, in %, or null: without a window there is none. @param {Reading | null} r @returns {number | null} */
export function shareOf(r) {
  if (!r) return null;
  if (r.used !== null && r.window) return r.used / r.window * 100;
  return r.percent;
}
/** "42%"; a window just begun never reads as empty. @param {number} share */
export const shareText = share => share > 0 && share < 1 ? "<1%" : `${Math.round(share)}%`;
/** For a gauge. @param {number | null} share @returns {import("./gauge.js").Gauge | null} */
export const contextGauge = share => share === null ? null : { value: share, limit: LIMIT, past: Math.round(share) >= LIMIT };

/** So many at once; a job left at `release()` frees its place, and gives false. @param {number} limit */
export function makeQueue(limit) {
  let running = 0;
  /** @type {{ start(): void }[]} */ const waiting = [];
  const next = () => { while (running < limit && waiting.length) { running++; waiting.shift()?.start(); } };
  return {
    /** @param {() => Promise<boolean>} fn @returns {{ promise: Promise<boolean>, release(): void }} */
    enter(fn) {
      let state = "waiting", settle = (/** @type {boolean} */ _value) => {};
      /** @type {Promise<boolean>} */ const promise = new Promise(resolve => { settle = resolve; });
      const end = (/** @type {boolean} */ value) => {
        const was = state;
        state = "done";
        if (was === "running") { running--; next(); }
        settle(value);
      };
      const job = { start() { state = "running"; Promise.resolve().then(fn).then(end, () => end(false)); } };
      waiting.push(job);
      next();
      return { promise, release() { const i = waiting.indexOf(job); if (i >= 0) waiting.splice(i, 1); if (state !== "done") end(false); } };
    },
  };
}
const together = makeQueue(2);

/** @param {(import("./locate.js").Seen)[]} a @param {(import("./locate.js").Seen)[] | null} b */
const sameStats = (a, b) => b !== null && a.length === b.length && a.every((x, i) => { const y = b[i]; return x === y || Boolean(x && y && typeof x === "object" && typeof y === "object" && x.size === y.size && x.mtime === y.mtime); });
/** Spreads the first reads of many heads over a second. @param {string} terminal */
const jitter = terminal => [...terminal].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7) % 8 * 150;

export class ContextReader {
  /** @param {IO} io @param {{ onScreen?: () => boolean, strategies?: Strategy[], queue?: ReturnType<typeof makeQueue> }} [o] `onScreen`: asked before each look, as a hidden head isn't drawn */
  constructor(io, { onScreen = () => true, strategies = STRATEGIES, queue = together } = {}) {
    this.io = io; this.onScreen = onScreen; this.strategies = strategies; this.queue = queue;
    /** In %, null when it isn't known. @type {number | null} */ this.share = null;
    /** @type {string | null} */ this.terminal = null;
    /** @type {Strategy | null} */ this.strategy = null;
    /** @type {string | null} */ this.status = null;
    /** Out of sight, and waiting to be drawn again. */ this.asleep = false; this.closed = false;
    /** @type {import("gpui-kit").Task | null} */ this.timer = null;
    /** @type {{ release(): void } | null} */ this.job = null;
    this.turn = this.misses = this.rests = 0;
    /** What was found out about the process. @type {Record<string, any>} */ this.memo = {};
    /** @type {(import("./locate.js").Seen)[] | null} */ this.stats = null;
    this.start();
  }

  start() {
    // Another terminal or program: a late answer of the last one counts for nothing.
    this.turn++;
    this.key = ""; this.stats = null; this.memo = {};
    this.misses = 0; this.rests = 0; this.followUp = false; this.busy = false; this.again = false;
    this.timer?.cancel(); this.timer = null; this.job?.release(); this.job = null;
  }

  /** From the head's render, with its pane as panes() has it. @param {{ terminal: string | null, status: string | null, app?: string | null, program?: any } | undefined} pane @param {Context} cx */
  see(pane, cx) {
    if (this.closed) return;
    /** @type {Strategy | null} */ const strategy = strategyFor(pane, this.strategies);
    const terminal = pane?.terminal ?? null, status = pane?.status ?? null;
    if (terminal !== this.terminal || strategy !== this.strategy) {
      this.start();
      this.terminal = terminal; this.strategy = strategy; this.status = status; this.share = null; this.asleep = false;
      if (strategy) this.arm(cx, jitter(terminal ?? ""));
      return;
    }
    if (!strategy) return;
    if (status !== this.status) { this.status = status; this.misses = this.rests = 0; this.followUp = true; this.arm(cx, 0); }
    else if (this.asleep && this.onScreen()) this.arm(cx, 0);
  }

  close() { this.closed = true; this.start(); this.strategy = null; }

  /** @param {Context | AsyncContext} cx @param {number} ms */
  arm(cx, ms) {
    this.asleep = false;
    this.timer?.cancel();
    this.timer = cx.timer.after(ms, cx => { this.timer = null; this.wake(cx); });
  }

  /** @param {AsyncContext} cx */
  wake(cx) {
    if (this.closed || !this.strategy) return;
    if (this.busy) { this.again = true; return; }
    if (!this.onScreen()) { this.asleep = true; return; }
    this.busy = true;
    const { turn } = this;
    cx.spawn(async cx => {
      if (turn !== this.turn) return;
      const job = this.job = this.queue.enter(() => this.look(turn)), changed = await job.promise;
      if (turn !== this.turn) return;
      this.busy = false; this.job = null;
      if (changed) { this.rests = 0; cx.notify(); }
      const now = this.again;
      this.again = false;
      this.arm(cx, now ? 0 : this.delay());
    });
  }

  /** How long until the next look. */
  delay() {
    if (this.followUp) { this.followUp = false; return AFTER_STATUS_MS; }
    if (this.misses > 0) return RETRY_MS[Math.min(this.misses, RETRY_MS.length) - 1];
    return this.status === "working" ? WORKING_MS : REST_MS[Math.min(this.rests++, REST_MS.length - 1)];
  }

  /** True when what is drawn changed. @param {number | null} share @param {boolean} [settled] no number, and no error either */
  set(share, settled = false) {
    this.misses = share !== null || settled ? 0 : this.misses + 1;
    const changed = share === null || this.share === null ? share !== this.share : shareText(share) !== shareText(this.share);
    if (changed) this.share = share;
    return changed;
  }

  /** @param {string} [key] @param {(import("./locate.js").Seen)[] | null} [stats] */
  keep(key = "", stats = null) { this.key = key; this.stats = stats; }

  /** Finds the file, and reads it if it changed. @param {number} turn @returns {Promise<boolean>} */
  async look(turn) {
    const { io, strategy, terminal, memo } = this, late = () => turn !== this.turn;
    if (late() || !strategy || !terminal) return false;
    /** @type {import("./locate.js").Source | symbol | null} */ const found = await strategy.locate(terminal, io, memo);
    if (late()) return false;
    if (found === NO_ANSWER) { this.keep(); return false; }
    const source = /** @type {import("./locate.js").Source | null} */ (found);
    if (!source) { this.keep(); return this.set(null); }
    const key = JSON.stringify([source.pid, source.processKey, source.session, source.files]), seen = source.observed ?? {};
    // As they were when they were read, where they already were: a newer stat would mark newer content as read.
    const stats = await Promise.all(source.files.map(file => Object.hasOwn(seen, file) ? seen[file] : io.stat(file)));
    if (late()) return false;
    const sure = !stats.includes(UNSURE);
    if (sure && key === this.key && sameStats(stats, this.stats)) return false;
    const reading = await strategy.read(source, io, memo);
    if (late()) return false;
    // The terminal must still run what was read. No answer proves nothing.
    const now = await io.terminal(terminal);
    if (late()) return false;
    if (!now) { this.keep(); return false; }
    const same = now.pid === (source.foregroundPid ?? source.pid) && (!strategy.stillSame || await strategy.stillSame(source, now, io));
    if (late()) return false;
    if (!same) { this.memo = {}; this.keep(); return this.set(null); }
    const none = reading === NO_READING, share = none ? null : shareOf(/** @type {Reading | null} */ (reading));
    // A failed read is done again, even if the file doesn't change.
    if (sure && (none ? strategy.keepsNoReading : reading)) this.keep(key, stats); else this.keep();
    return this.set(share, none || Boolean(reading));
  }
}
