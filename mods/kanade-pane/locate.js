// The ways from a terminal to the files its agent keeps, which the agent-*.js combine. Everything outside comes
// through `io` (context-io.js). No guessing: a session found only by its folder and its age is never a match.
//
// Modified copy of Herdr Roundup 0.12.0 (roundup-pane, https://github.com/carstenlucke/herdr-roundup, Apache-2.0),
// by way of the author's kumi. Changed: the accounts and their plan limits are gone, one share in place of the figures
// of a card, types. See licenses/herdr-roundup-LICENSE.

/** @typedef {{ size: number, mtime: number }} Stat */
/** @typedef {{ pid: number, created: number | null, title: string }} Foreground the terminal's foreground process */
/**
 * What an agent's file is read with; each gives null for a missing file or a failed program, and none throws.
 * @typedef {object} IO
 * @property {string} home @property {() => number} now
 * @property {(terminal: string) => Promise<{ pid: number | null, created: number | null, title: string } | null>} terminal null: no answer
 * @property {(pid: number) => Promise<Record<string, string> | null>} env only the keys the agents ask for (envKeys)
 * @property {(path: string) => Promise<string | null>} readText up to 1 MiB
 * @property {(path: string) => Promise<Stat | null>} stat
 * @property {(path: string, bytes: number) => Promise<{ text: string, whole: boolean } | null>} tail its end; `whole`: from its beginning
 * @property {(path: string, bytes: number) => Promise<string | null>} head
 * @property {(dir: string) => Promise<string[] | null>} list
 * @property {(pid: number) => Promise<string[] | null>} openFiles those of the process and of its children
 * @property {(path: string, text: string, re: string, max: number, n: number) => Promise<string[] | null>} lastLinesWith its last n lines under max characters that hold the text and match the awk ERE, newest first
 */
/** Tokens in the window, or their share of it, in %; `at`: when, in ms. @typedef {{ used: number | null, window: number | null, percent: number | null, at: number }} Reading */
/** A stat, null for no file, or UNSURE. @typedef {symbol | Stat | null} Seen */
/**
 * Where a terminal's context is. `files`: what it depends on; `observed`: those already looked at, as they were then.
 * @typedef {{ pid: number, foregroundPid?: number, session?: string | null, files: string[], observed?: Record<string, Seen>, [more: string]: any }} Source
 */
/**
 * One for each agent. `matches`: keys of Herdr's program table, or what the agent calls itself. `keepsNoReading`: its file
 * alone says there is no number, until it changes.
 * @typedef {object} Strategy
 * @property {string} id @property {string[]} matches @property {string[]} [envKeys] @property {boolean} [keepsNoReading]
 * @property {(terminal: string, io: IO, memo: Record<string, any>) => Promise<Source | typeof NO_ANSWER | null>} locate
 * @property {(source: Source, io: IO, memo: Record<string, any>) => Promise<Reading | typeof NO_READING | null>} read null: it failed
 * @property {(source: Source, now: { pid: number | null, title: string }, io: IO) => boolean | Promise<boolean>} [stillSame] after the read
 */

/** hc gave no answer: nothing is known, what was read stands. */
export const NO_ANSWER = Symbol("no answer");
/** Read, and there is no number: a session without an answer yet, a compaction. Not an error. */
export const NO_READING = Symbol("no reading");
/** The stat or the content is missing: this look counts, and the next one reads again. */
export const UNSURE = Symbol("unsure");

/** Where the additions to Claude Code and opencode (Roundup's) and to Pi (kanade's own extension) write, one file by terminal. Read when they are there; kanade installs none. @param {IO} io @param {string} agent @param {string} terminal */
export const integrationFile = (io, agent, terminal) => `${io.home}/.cache/${agent === "pi" ? "herdr-kanade" : "herdr-roundup"}/context/${agent}/${terminal}.json`;

/** One slash at a time, none at the end. @param {string} path */
export const normalizeFolder = path => path.replace(/\/{2,}/g, "/").replace(/(.)\/$/, "$1");

/** @param {string | null | undefined} text @returns {any} an object, or null */
export function parseJson(text) {
  if (!text) return null;
  try { const value = JSON.parse(text); return value && typeof value === "object" ? value : null; } catch { return null; }
}

/** The end of an ISO date, or null. @param {unknown} iso */
export function timeOf(iso) { const at = Date.parse(typeof iso === "string" ? iso : ""); return Number.isFinite(at) ? at : null; }

/** null: hc answered, without a live process. @param {IO} io @param {string} terminal @returns {Promise<Foreground | typeof NO_ANSWER | null>} */
export async function foreground(io, terminal) {
  const now = await io.terminal(terminal);
  if (!now) return NO_ANSWER;
  return typeof now.pid === "number" && Number.isInteger(now.pid) && now.pid > 0 ? { ...now, pid: now.pid } : null;
}

/** It never changes while the process runs: asked once. @param {IO} io @param {number} pid @param {Record<string, any>} memo @returns {Promise<Record<string, string> | null>} */
export async function processEnv(io, pid, memo) {
  if (memo.env?.pid === pid) return memo.env.value;
  const value = await io.env(pid);
  if (value) memo.env = { pid, value };
  return value;
}
/** This process belongs to another terminal. @param {Record<string, string> | null} env @param {string} terminal */
export const elsewhere = (env, terminal) => Boolean(env?.HC_TERMINAL_ID && env.HC_TERMINAL_ID !== terminal);

/**
 * A JSON file and its stat, taken first: content newer than its stat is only read once more; the reverse would be kept.
 * @param {IO} io @param {string} path @returns {Promise<{ path: string, stat: Seen, json: any }>}
 */
export async function observeJsonFile(io, path) {
  const st = await io.stat(path), text = await io.readText(path), json = parseJson(text);
  /** @type {Seen} */ let stat = UNSURE;
  if (st && json) stat = st; else if (st === null && text === null) stat = null;
  return { path, stat, json };
}

/** What an agent wrote for this terminal, by this very process. @param {IO} io @param {string} agent @param {string} terminal @param {number} pid */
export async function observeTerminalFile(io, agent, terminal, pid) {
  const { path, stat, json } = await observeJsonFile(io, integrationFile(io, agent, terminal));
  return { path, stat, file: json?.v === 1 && json.terminal === terminal && json.pid === pid && Number.isFinite(json.at) ? json : null };
}

/** The numbers of such a file. @param {any} file @returns {Reading | null} */
export function fileReading(file) {
  const count = (/** @type {unknown} */ n) => typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
  const used = count(file?.used), window = count(file?.window) || null, percent = count(file?.percent);
  return (used ?? percent) === null ? null : { used, window, percent, at: file.at };
}

// A thread's id in a terminal's title, whole or as Codex cuts it: at least its first four groups and one more digit.
const ID = /(?<![0-9a-f-])([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{1,12})(?![0-9a-f-])/gi;
/** Every one there is. @param {string} title */
export const titleIds = title => [...new Set([...String(title ?? "").matchAll(ID)].map(m => m[1].toLowerCase()))];

/** The first digits of a UUIDv7 are a time. @param {string} id @returns {number | null} */
export function uuid7Time(id) {
  const m = /^([0-9a-f]{8})-([0-9a-f]{4})-7/i.exec(id);
  return m ? parseInt(m[1] + m[2], 16) : null;
}

/* ---------- the end of a session's file ---------- */

// A transcript reaches 8 MB, with single lines over 1 MB: its end is read, 256 KiB first and four times more while
// what is looked for isn't in it, up to a little under what exec() can give.
export const FIRST = 256 * 1024;
export const MAX = 7 * 1024 * 1024;

/** Without the piece a cut left at the start, nor the line still being written. @param {string} text @param {boolean} whole */
export function completeLines(text, whole) {
  const lines = text.split("\n");
  lines.pop();
  if (!whole) lines.shift();
  return lines;
}

/** From the last one back, those that are JSON. @param {string[]} lines @returns {Generator<any>} */
export function* fromEnd(lines) {
  for (let i = lines.length - 1; i >= 0; i--) { const value = parseJson(lines[i]); if (value) yield value; }
}

/**
 * `find` gives undefined for "not in here, read more", null for "there is no number".
 * @template T @param {IO} io @param {string} path @param {(lines: string[], whole: boolean) => T | null | undefined} find
 * @returns {Promise<T | typeof NO_READING | null>} null: it couldn't be read
 */
export async function scanTail(io, path, find) {
  for (let n = FIRST; ; n = Math.min(n * 4, MAX)) {
    const chunk = await io.tail(path, n);
    if (!chunk) return null;
    const found = find(completeLines(chunk.text, chunk.whole), chunk.whole);
    if (found !== undefined) return found === null ? NO_READING : found;
    if (chunk.whole || n >= MAX) return NO_READING;
  }
}
