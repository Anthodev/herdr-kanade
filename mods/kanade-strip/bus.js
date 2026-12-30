// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Between the views of one mod: a nested view, a menu, another copy. Between mods, only `shared` talks.
import { checking, nextCommand } from "herdr";

/** @typedef {import("gpui-kit").AsyncContext} AsyncContext */

/** What waits for a copy that never came back. */
const MANY = 100;

/** Says something to whoever listens. @template T */
export class Signal {
  constructor() { /** @type {Set<(value: T) => void>} */ this.ears = new Set(); }
  /** @param {T} value */
  send(value) { for (const ear of [...this.ears]) ear(value); }
}

/** An Error alone would be written `{}`. @param {unknown} e */
const said = e => console.error(e instanceof Error ? `${e.name}: ${e.message}\n${e.stack ?? ""}`.trim() : e);

/**
 * Runs `f` for each value sent, with the listener's own cx: `cx.notify()` in it draws the view that listens,
 * whoever spoke. Call it in init(). A view that closes while the others go on calls what it returns, in its close(): it stops listening.
 * @template T @param {AsyncContext} cx @param {Signal<T>} signal @param {(value: T, cx: AsyncContext) => void} f @returns {() => void}
 */
export function listen(cx, signal, f) {
  /** @type {T[]} */ const queue = [];
  let wake = () => {}, open = true;
  const ear = (/** @type {T} */ value) => {
    queue.push(value);
    // A closed copy never reads: its ear goes.
    if (queue.length > MANY) signal.ears.delete(ear);
    wake();
  };
  const stop = () => { open = false; signal.ears.delete(ear); wake(); };
  signal.ears.add(ear);
  cx.spawn(async cx => {
    while (open) {
      while (open && queue.length) {
        const value = /** @type {T} */ (queue.shift());
        try { f(value, cx); } catch (e) {
          // Refused too: this copy closed without a word.
          try { cx.phase(); } catch { stop(); return; }
          said(e);
        }
      }
      if (open) await new Promise(done => { wake = () => done(null); });
    }
  });
  return stop;
}

/**
 * The commands of a mod (`<mod>.<command>` in keys.json, or `run()`): only a copy on screen gets them.
 * "focus" comes when the person moves the keyboard here (`"focusable": true` in mod.json). "*" gets any other.
 * @param {AsyncContext} cx @param {Record<string, (cx: AsyncContext, command: string) => void>} map
 */
export function commands(cx, map) {
  if (checking()) return;
  cx.spawn(async cx => {
    for (;;) {
      const command = await nextCommand(), act = Object.hasOwn(map, command) ? map[command] : map["*"];
      try { act?.(cx, command); } catch (e) { said(e); }
      cx.notify();
    }
  });
}
