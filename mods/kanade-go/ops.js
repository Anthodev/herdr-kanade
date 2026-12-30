// Where "Go to" looks, and what a row does outside of it: opening a file, reading a terminal.
import { hc, notify, readTextFile } from "herdr";
import { openFile } from "./open.js";

/** Lines shown under a row that unfolds, and bytes of a file worth reading for them. */
export const PEEK = 6;

/** @param {string} path */
const trim = path => path.replace(/[\\/]+$/, "") || path;
/** @param {string} folder @param {string} path */
const within = (folder, path) => { const f = trim(folder), p = trim(path); return p === f || p.startsWith(f.endsWith("/") ? f : `${f}/`) || p.startsWith(`${f}\\`); };
/** @param {string} root @param {string} path from it, "/" between its parts */
export const under = (root, path) => /^[a-z]:[\\/]|^\\\\/i.test(root) ? `${trim(root)}\\${path.replace(/\//g, "\\")}` : `${root === "/" ? "" : trim(root)}/${path}`;
/** @param {string | null | undefined} terminal */
const machineOf = terminal => terminal?.includes("/") ? terminal.slice(0, terminal.lastIndexOf("/")) : null;

/**
 * The folder that Files shows: the space's, or that of the pane in front once it went out of it. Pure.
 * @param {{ spaces: import("herdr").SpaceInfo[], panes: import("herdr").PaneInfo[], focused: { pane: string | null, terminal: string | null, cwd: string | null } | null, home: string }} now
 * @returns {import("./files.js").Place | null}
 */
export function placeOf({ spaces, panes, focused, home }) {
  const space = spaces.find(s => s.active), front = focused?.pane ? panes.find(p => p.pane === focused.pane) : null;
  // A pane of a mod is in no folder.
  const pane = front && !front.terminal ? panes.find(p => p.tab === front.tab && p.terminal && p.cwd) : front;
  const tabs = new Set(space?.tabs.map(t => t.id)), on = focused && focused.pane === null && focused.terminal ? machineOf(focused.terminal) : space?.machine ?? null;
  const cwd = pane?.cwd || focused?.cwd || panes.find(p => p.terminal && p.cwd && tabs.has(p.tab))?.cwd || null;
  const folder = space?.folder && on === (space.machine ?? null) ? space.folder : null, small = folder && folder !== "/" && !(on === null && trim(folder) === trim(home));
  const root = small && (!cwd || within(folder, cwd)) ? folder : cwd ?? folder;
  return root ? { root, other: cwd && cwd !== root ? cwd : null, on } : null;
}

/* ---------- opening ---------- */

/** What kanade-preview and kanade-editor take for a file found here: the same file the row opens, at its line. @param {string} path @param {number | null} line @param {{ root: string, on: string | null }} place @returns {import("./inspect.js").InspectProps} */
export function inspectProps(path, line, { root, on }) {
  return { file: under(root, path), folder: root, on, line };
}

/** @param {string} path @param {number | null} line @param {{ root: string, on: string | null }} place */
export function open(path, line, { root, on }) {
  openFile(under(root, path), { folder: root, on, line }).catch(e => { notify({ title: "It couldn’t be opened", body: String(e?.message ?? e).slice(0, 400), level: "warning" }); });
}

/* ---------- what unfolds ---------- */

const plain = (/** @type {string} */ line) => line.replace(/\t/g, "  ").replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "").trimEnd().slice(0, 200);
/** The last lines of a terminal that say something. @param {string} address */
export async function lastLines(address) {
  const r = await hc(["read", address, "--lines", "0"]);
  // Not the prompt that waits, nor a rule.
  return r.code === 0 ? r.stdout.split("\n").map(plain).filter(line => /[\p{L}\p{N}]/u.test(line)).slice(-PEEK) : [];
}
/** The first lines of a file. @param {string} path @param {{ root: string, on: string | null }} place */
export async function firstLines(path, { root, on }) {
  const text = await readTextFile(under(root, path), { on });
  return text === null || text.slice(0, 4000).includes("\0") ? [] : text.slice(0, 8000).split("\n").slice(0, PEEK).map(plain);
}
