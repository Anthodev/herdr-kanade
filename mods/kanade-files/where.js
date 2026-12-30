// Which folder the page shows: the space's, or the repository of the focused pane. Pure: Herdr's data and the reading come in.
// The rule for a pane without a folder is from kumi-files (Herdr Roundup's `location.js`, Apache-2.0).

import { filesFolder } from "./repo.js";

/** `key`: under which what is unfolded there is kept. `ask`: the folder whose repository counts here, null when none does. `sure`: that one is known. @typedef {{ key: string, space: string, root: string, on: string | null, ask: string | null, sure: boolean }} Place */

/** ms before a folder is asked about again, and only if something happens; how many are kept. */
const KEEP = 10_000, MANY = 100;

/** The machine of an address ("vps/t7"). @param {string | null | undefined} terminal */
const machineOf = terminal => terminal?.includes("/") ? terminal.slice(0, terminal.lastIndexOf("/")) : null;

/**
 * @param {{ spaces: import("herdr").SpaceInfo[], panes: import("herdr").PaneInfo[], focused: { pane: string | null, terminal: string | null, cwd: string | null } | null, home: string }} now
 * @param {Map<string, { cwd: string, on: string | null }>} last by space, the last folder of a pane: for a tab of mods, which has none. Written here
 * @param {(dir: string, on: string | null) => string | undefined} top where the repository of a folder begins: "" without one, undefined while it isn't known
 * @returns {Place | null}
 */
export function placeOf({ spaces, panes, focused, home }, last, top) {
  const space = spaces.find(s => s.active);
  let pane = focused?.pane ? panes.find(p => p.pane === focused.pane) : null;
  if (pane && !pane.terminal) { const { tab } = pane; pane = panes.find(p => p.tab === tab && p.terminal && p.cwd) ?? null; }
  const on = focused && focused.pane === null && focused.terminal ? machineOf(focused.terminal) : space?.machine ?? null;
  let cwd = pane?.cwd || focused?.cwd || null, at = on;
  if (cwd && space) last.set(space.id, { cwd, on });
  if (!cwd && space) {
    const kept = last.get(space.id), tabs = new Set(space.tabs.map(t => t.id));
    if (kept) ({ cwd, on: at } = kept); else cwd = panes.find(p => p.terminal && p.cwd && tabs.has(p.tab))?.cwd ?? null;
  }
  const folder = space?.folder && at === (space.machine ?? null) ? space.folder : null, ask = cwd && cwd !== folder ? cwd : null, known = ask === null ? "" : top(ask, at);
  const root = cwd ? filesFolder(cwd, folder, at === null ? home : "", known ?? "") : folder;
  return root ? { key: JSON.stringify([space?.id ?? "", at, root]), space: space?.id ?? "", root, on: at, ask, sure: known !== undefined } : null;
}

/** Where the repositories of the folders of the panes begin. */
export class Tops {
  /** @param {(dir: string, on: string | null) => Promise<string | undefined>} read undefined: it can't be said now @param {() => number} [now] */
  constructor(read, now = Date.now) {
    this.read = read; this.now = now;
    /** @type {Map<string, { top: string | undefined, at: number, busy: boolean }>} */ this.seen = new Map();
  }
  /** "" without a repository, undefined while it isn't known. @param {string} dir @param {string | null} on */
  get(dir, on) { return this.seen.get(`${on ?? ""}\0${dir}`)?.top; }
  /** What another read said. @param {string} dir @param {string | null} on @param {string} top */
  put(dir, on, top) { const one = this.one(dir, on); one.top = top; one.at = this.now(); }
  /** @param {string} dir @param {string | null} on */
  one(dir, on) {
    const key = `${on ?? ""}\0${dir}`, one = this.seen.get(key) ?? { top: undefined, at: -Infinity, busy: false };
    this.seen.delete(key); this.seen.set(key, one);
    for (const old of this.seen.keys()) { if (this.seen.size <= MANY) break; this.seen.delete(old); }
    return one;
  }
  /** Reads it if that is due. True when it isn't what it was. @param {string} dir @param {string | null} on @returns {Promise<boolean>} */
  async refresh(dir, on) {
    const one = this.one(dir, on), was = one.top;
    if (one.busy || this.now() - one.at < KEEP) return false;
    one.busy = true;
    const top = await this.read(dir, on).catch(() => undefined);
    // No answer: what was known holds.
    one.busy = false; one.top = top ?? one.top ?? ""; one.at = this.now();
    return one.top !== was;
  }
}
