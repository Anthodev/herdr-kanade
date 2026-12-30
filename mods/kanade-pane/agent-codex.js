// Codex: from its rollout, which says its window too. It is found by the thread's id in the terminal's title, else by the
// one rollout of a person's thread that the process holds open. Never by folder or age.
//
// Modified copy of Herdr Roundup 0.12.0 (roundup-pane, https://github.com/carstenlucke/herdr-roundup, Apache-2.0),
// by way of the author's kumi. Changed: no plan limits, types. See
// licenses/herdr-roundup-LICENSE.
import { NO_ANSWER, elsewhere, foreground, fromEnd, normalizeFolder, parseJson, processEnv, scanTail, timeOf, titleIds, uuid7Time } from "./locate.js";

/** @typedef {import("./locate.js").IO} IO @typedef {import("./locate.js").Reading} Reading */
const ROLLOUT = /\/rollout-[^/]*\.jsonl$/, DAY = 24 * 60 * 60_000;

/** The id at the end of a rollout's name. @param {string} path */
export function rolloutId(path) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name.startsWith("rollout-") && name.endsWith(".jsonl") ? name.slice(0, -6).slice(-36).toLowerCase() : null;
}

/** The day's folder of a rollout, in the computer's own time. @param {number} at */
function dayFolder(at) {
  const day = new Date(at), two = (/** @type {number} */ n) => String(n).padStart(2, "0");
  return `${day.getFullYear()}/${two(day.getMonth() + 1)}/${two(day.getDate())}`;
}

/** The one rollout of a thread, in the folder of the day its id tells, or beside it. Two of them: "". @param {IO} io @param {string} home @param {string} prefix @param {Record<string, any>} memo @returns {Promise<string | null>} */
export async function rolloutOf(io, home, prefix, memo) {
  const at = uuid7Time(prefix), key = `${home}\n${prefix}`;
  if (at === null) return null;
  if (memo.rollout?.key === key && await io.stat(memo.rollout.path)) return memo.rollout.path;
  for (const day of [at, at - DAY, at + DAY]) {
    const dir = `${home}/sessions/${dayFolder(day)}`, hits = (await io.list(dir) ?? []).filter(name => rolloutId(name)?.startsWith(prefix));
    if (hits.length > 1) return "";
    if (hits.length) { memo.rollout = { key, path: `${dir}/${hits[0]}` }; return memo.rollout.path; }
  }
  return null;
}

/** Whose thread it is, from its first line: "user", "subagent"… @param {string | null} head @returns {string | null} */
export function threadSource(head) {
  const first = parseJson(head?.split("\n", 1)[0]);
  return first?.type === "session_meta" ? first.payload?.thread_source ?? null : null;
}

/** The person's own thread that the process holds open. @param {IO} io @param {number} pid @param {string | null} prefix @param {Record<string, any>} memo */
async function openRollout(io, pid, prefix, memo) {
  /** It never changes. @type {Map<string, string>} */ const known = memo.threads ??= new Map();
  const open = [...new Set((await io.openFiles(pid) ?? []).filter(path => ROLLOUT.test(path)))], own = [];
  for (const path of open) {
    if (prefix && !rolloutId(path)?.startsWith(prefix)) continue;
    const whose = known.get(path) ?? threadSource(await io.head(path, 256 * 1024));
    if (whose) known.set(path, whose);
    if (whose === "user") own.push(path);
  }
  return own.length === 1 ? own[0] : null;
}

/** The last count, unless a compaction or another model came after it. @param {string[]} lines @param {boolean} whole @returns {Reading | null | undefined} */
export function findRollout(lines, whole) {
  /** @type {string | null} */ let later = null;
  /** @type {Reading | null} */ let count = null;
  for (const l of fromEnd(lines)) {
    const p = l.payload ?? {};
    if (l.type === "turn_context" && typeof p.model === "string") {
      if (count) return later && later !== p.model ? null : count;
      later ??= p.model;
    } else if (!count) {
      if (l.type === "compacted" || p.type === "context_compacted") return null;
      if (l.type !== "event_msg" || p.type !== "token_count" || !p.info) continue;
      const used = p.info.last_token_usage?.total_tokens, window = p.info.model_context_window, at = timeOf(l.timestamp);
      if (Number.isFinite(used) && used >= 0 && Number.isFinite(window) && window > 0 && at !== null) count = { used, window, percent: null, at };
    }
  }
  return count ?? (whole ? null : undefined);
}

/** @type {import("./locate.js").Strategy} */
export default {
  id: "codex", matches: ["codex"], envKeys: ["CODEX_HOME"], keepsNoReading: true,

  // Another thread in the same process: its title says so. A title without an id says nothing.
  stillSame(source, now) {
    const ids = source.byTitle ? titleIds(now.title) : [];
    return !ids.length || (ids.length === 1 && Boolean(source.session?.startsWith(ids[0])));
  },

  async locate(terminal, io, memo) {
    const fg = await foreground(io, terminal);
    if (!fg || fg === NO_ANSWER) return fg;
    const env = await processEnv(io, fg.pid, memo);
    if (elsewhere(env, terminal)) return null;
    const home = normalizeFolder(env?.CODEX_HOME || `${io.home}/.codex`), ids = titleIds(fg.title), prefix = ids.length === 1 ? ids[0] : null;
    const named = prefix ? await rolloutOf(io, home, prefix, memo) : null;
    if (named === "") return null;
    const file = named ?? await openRollout(io, fg.pid, prefix, memo);
    return file ? { pid: fg.pid, session: rolloutId(file), byTitle: Boolean(prefix), file, files: [file] } : null;
  },

  read: (source, io) => scanTail(io, source.file, findRollout),
};
