// The files kanade keeps in Herdr's folder: its themes, and its layout as the person chose it. Each is written only
// while it still holds what was written last. Changed by hand, it is the person's: left alone, and they are told.
//
//   kanade/managed/herdr-kanade.last.json   the layout as written last, .was.json the one before: a stop between the
//                                           two writes leaves a layout that is still known
//   kanade/managed/themes.json              { v: 1, themes: { name: text } }
//   kanade/backups/<date>/                  what a repair replaced
//
// Herdr writes a file beside, then renames it, and refuses when it isn't what was read (`io.write`'s third argument).
import { LAYOUT, baseLayout } from "./base.js";
import { sameLayout, undock } from "./compose.js";

export const THEMES = ["kanade-mocha", "kanade-dark", "kanade-mocha-glass", "kanade-dark-glass"];
const TRIES = 3;

/** `write` rejects when the file isn't `expected` any more (null: when it is there). @typedef {{ read(path: string): Promise<string | null>, write(path: string, text: string, expected: string | null): Promise<unknown>, list(path: string): Promise<string[]> }} IO */
/** "edited": the person's, left alone; `text`: what it holds. @typedef {{ status: "written" | "same" | "edited", backup?: string, text?: string }} Settled */

/** @param {string} home */
export const paths = home => ({ layout: `${home}/layouts/${LAYOUT}.json`, last: `${home}/kanade/managed/${LAYOUT}.last.json`, was: `${home}/kanade/managed/${LAYOUT}.was.json`, themes: `${home}/kanade/managed/themes.json` });

/** @param {string | null} text @returns {any} null when it isn't JSON */
export function parse(text) { try { return JSON.parse(text ?? "null"); } catch { return null; } }
/** @param {unknown} data */
export const print = data => `${JSON.stringify(data, null, 2)}\n`;

/** Reads, then writes; again when someone else wrote meanwhile. @template T @param {() => Promise<T>} job @returns {Promise<T>} */
async function insist(job) {
  for (let left = TRIES; ; left--) {
    try { return await job(); } catch (e) { if (left <= 1) throw e; }
  }
}

/** @param {IO} io @param {string} path @param {string} text */
const put = (io, path, text) => insist(async () => { const now = await io.read(path); if (now !== text) await io.write(path, text, now); });

/** Puts the themes there, brings ours up to date, leaves an edited one. @param {IO} io @param {string} home @returns {Promise<string[]>} those written */
export async function settleThemes(io, home) {
  const at = paths(home), kept = parse(await io.read(at.themes))?.themes ?? {}, next = { ...kept }, written = [];
  for (const name of THEMES) {
    const path = `${home}/themes/${name}.json`, text = await io.read(`${home}/mods/kanade-core/themes/${name}.json`), now = await io.read(path);
    if (text === null) continue;
    if (now !== text) {
      if (now !== null && now !== kept[name]) continue;
      await io.write(path, text, now);
      written.push(name);
    }
    next[name] = text;
  }
  if (THEMES.some(name => next[name] !== kept[name])) await put(io, at.themes, print({ v: 1, themes: next }));
  return written;
}

/**
 * Brings the installed layout to what `make` says.
 * @param {IO} io @param {string} home @param {(now: any, docked: string[]) => any} make the layout wanted, from the one there (null: none of ours) and the mods Herdr docked in it
 * @param {{ repair?: boolean, date?: string }} [o] `repair`: over an edited one too, kept in backups/
 * @returns {Promise<Settled>}
 */
export function settleLayout(io, home, make, { repair = false, date = new Date().toISOString().slice(0, 10) } = {}) {
  const at = paths(home);
  return insist(async () => {
    const text = await io.read(at.layout), now = parse(text), last = await io.read(at.last), { tree, docked } = undock(now);
    const known = text === null || [parse(last), parse(await io.read(at.was)), baseLayout()].some(ours => sameLayout(tree, ours));
    if (!known && !repair) return { status: "edited", text: text ?? "" };
    const want = make(known ? tree : null, docked), next = print(want);
    if (known && now && sameLayout(want, now)) {
      // A copy of the layout that ships, or a write cut short: from now on it is known.
      if (last === null || !sameLayout(want, parse(last))) await put(io, at.last, next);
      return { status: "same" };
    }
    const backup = known ? undefined : await backUp(io, home, date, text ?? "");
    if (text !== null && known) await put(io, at.was, text);
    await put(io, at.last, next);
    await io.write(at.layout, next, text);
    return { status: "written", backup };
  });
}

/** @param {IO} io @param {string} home @param {string} date @param {string} text @returns {Promise<string>} */
async function backUp(io, home, date, text) {
  for (let n = 1; n < 100; n++) {
    const path = `${home}/kanade/backups/${date}/${LAYOUT}${n > 1 ? `.${n}` : ""}.json`, there = await io.read(path);
    if (there === text) return path;
    if (there === null) { await io.write(path, text, null); return path; }
  }
  throw new Error("kanade/backups/ is full for today");
}
