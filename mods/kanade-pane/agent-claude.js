// Claude Code: from its transcript, and from what Roundup's status line keeps where the person uses it. Claude Code
// tells its window only to a status line, and to a `/context` of this session: without either there is no share.
//
//   pid of the terminal -> ~/.claude/sessions/<pid>.json -> projects/<folder>/<session>.jsonl
//
// Modified copy of Herdr Roundup 0.12.0 (roundup-pane, https://github.com/carstenlucke/herdr-roundup, Apache-2.0),
// by way of the author's kumi. Changed: no plan limits,
// no idle compaction, types. See licenses/herdr-roundup-LICENSE.
import { NO_ANSWER, NO_READING, elsewhere, foreground, fromEnd, normalizeFolder, observeJsonFile, observeTerminalFile, parseJson, processEnv, scanTail, timeOf } from "./locate.js";

/** @typedef {import("./locate.js").IO} IO @typedef {import("./locate.js").Source} Source @typedef {import("./locate.js").Reading} Reading */
const SNAPSHOT = "## Context Usage";
/** Of a `/context` line, some 2 KB; its copies in other lines are far longer, and have their quotes escaped. */
const SNAPSHOT_LINE = 64 * 1024, SNAPSHOT_META = '"isMeta"[[:space:]]*:[[:space:]]*true', SNAPSHOT_LOOKS = 8;
const SNAPSHOT_EVERY = 5 * 60_000, FIND_AGAIN = 2 * 60_000;

/** How Claude Code names a project's folder. @param {string} cwd */
export const slug = cwd => cwd.replace(/[^a-zA-Z0-9]/g, "-");

/** The session of a process, if a person started it in this terminal's life. @param {any} s @param {import("./locate.js").Foreground} fg */
export function checkSession(s, fg) {
  if (typeof s?.sessionId !== "string" || !s.sessionId) return null;
  if ((s.kind !== undefined && s.kind !== "interactive") || (s.pid !== undefined && s.pid !== fg.pid)) return null;
  return Number.isFinite(s.startedAt) && fg.created !== null && s.startedAt < fg.created - 2000 ? null : s;
}

/** What one answer took: what it read, cached or not, and what it wrote. With server tools, the last request counts. @param {any} usage @returns {number | null} */
export function usageTokens(usage) {
  if (!usage || typeof usage !== "object") return null;
  const u = Array.isArray(usage.iterations) && usage.iterations.length ? usage.iterations.at(-1) : usage;
  const parts = [u.input_tokens, u.cache_creation_input_tokens, u.cache_read_input_tokens, u.output_tokens].map(n => n ?? 0);
  return parts.every(n => Number.isFinite(n) && n >= 0) ? parts.reduce((a, b) => a + b, 0) : null;
}

/** What the status line was told for this session. No tokens at its start and after a compaction. @param {any} file @param {string} session */
export function fromStatus(file, session) {
  const told = file?.claude, size = told?.context_window?.context_window_size;
  if (!told || told.session_id !== session) return null;
  return { window: Number.isFinite(size) && size > 0 ? Number(size) : null, used: usageTokens(told.context_window?.current_usage) || null, model: typeof told.model?.id === "string" ? told.model.id : null };
}

/** The last answer of the main thread, or a compaction after it. @param {string[]} lines @param {boolean} whole @returns {{ used: number, at: number, model: string | null } | null | undefined} */
export function findTranscript(lines, whole) {
  /** @type {{ used: number, at: number } | null} */ let compacted = null;
  for (const l of fromEnd(lines)) {
    if (l.isSidechain === true) continue;
    const at = timeOf(l.timestamp);
    if (!compacted && l.type === "system" && l.subtype === "compact_boundary") {
      const used = l.compactMetadata?.postTokens;
      if (Number.isFinite(used) && used >= 0 && at !== null) compacted = { used, at };
    } else if (l.type === "assistant" && l.message?.usage && l.message.model !== "<synthetic>") {
      const used = usageTokens(l.message.usage);
      if (used === null || at === null) continue;
      const model = typeof l.message.model === "string" ? l.message.model : null;
      return compacted && compacted.at > at ? { ...compacted, model } : { used, at, model };
    }
  }
  if (compacted) return { ...compacted, model: null };
  return whole ? null : undefined;
}

/** "1m", "200k", "749". @param {string | undefined} text */
export function displayTokens(text) {
  const m = /^\s*([0-9]+(?:\.[0-9]+)?)\s*([kKmM]?)\s*$/.exec(text ?? "");
  return m ? Math.round(parseFloat(m[1]) * ({ k: 1e3, m: 1e6 }[m[2].toLowerCase()] ?? 1)) : null;
}

/** The window a `/context` gave, for this model. @param {string} line @returns {{ model: string, window: number, at: number, session: string | null } | null} */
export function parseSnapshot(line) {
  const l = parseJson(line), c = l?.message?.content;
  if (l?.type !== "user" || l.isMeta !== true || l.isSidechain === true) return null;
  const text = typeof c === "string" ? c : Array.isArray(c) ? c.find(part => part?.type === "text")?.text : null;
  if (typeof text !== "string" || !text.startsWith(SNAPSHOT)) return null;
  const model = /\*\*Model:\*\*\s*(\S+)/.exec(text)?.[1], at = timeOf(l.timestamp);
  const tok = /\*\*Tokens:\*\*\s*([0-9.]+[kKmM]?)\s*\/\s*([0-9.]+[kKmM]?)/.exec(text);
  const window = displayTokens(tok?.[2]);
  return model && window && at !== null ? { model, window, at, session: typeof l.sessionId === "string" ? l.sessionId : null } : null;
}

/** The last one of this session: looked for once, then again when the transcript has grown and some minutes have passed. @param {Source} source @param {IO} io @param {Record<string, any>} memo */
async function snapshot(source, io, memo) {
  const now = io.now(), size = (await io.stat(source.transcript))?.size ?? null, last = memo.snapshot;
  if (last && last.session === source.session && (last.size === size || now - last.checked < SNAPSHOT_EVERY)) return last.value;
  const lines = await io.lastLinesWith(source.transcript, SNAPSHOT, SNAPSHOT_META, SNAPSHOT_LINE, SNAPSHOT_LOOKS);
  const value = (lines ?? []).map(parseSnapshot).find(s => s && (s.session === null || s.session === source.session)) ?? null;
  memo.snapshot = { session: source.session, size, checked: now, value };
  return value;
}

/**
 * The transcript by its session in any project's folder, should it not be where the folder's name says. One match
 * alone counts; none is asked again after a while, as the folders are many.
 * @param {IO} io @param {string} home @param {string} id @param {Record<string, any>} memo
 */
async function findBySession(io, home, id, memo) {
  const key = `${home}\n${id}`, last = memo.found?.key === key ? memo.found : null;
  if (last?.path) { const stat = await io.stat(last.path); if (stat) return { path: last.path, stat }; }
  else if (last && io.now() - last.at < FIND_AGAIN) return null;
  const dirs = await io.list(`${home}/projects`) ?? [], hits = [];
  for (let i = 0; i < dirs.length; i += 8) {
    const some = await Promise.all(dirs.slice(i, i + 8).map(async dir => { const path = `${home}/projects/${dir}/${id}.jsonl`; return { path, stat: await io.stat(path) }; }));
    hits.push(...some.filter(hit => hit.stat));
  }
  const hit = hits.length === 1 ? hits[0] : null;
  memo.found = { key, path: hit?.path ?? null, at: io.now() };
  return hit;
}

/** @type {import("./locate.js").Strategy} */
export default {
  id: "claude", matches: ["claude", "claude-code"], envKeys: ["CLAUDE_CONFIG_DIR"],

  async locate(terminal, io, memo) {
    const fg = await foreground(io, terminal);
    if (!fg || fg === NO_ANSWER) return fg;
    const env = await processEnv(io, fg.pid, memo);
    if (elsewhere(env, terminal)) return null;
    const home = normalizeFolder(env?.CLAUDE_CONFIG_DIR || `${io.home}/.claude`);
    const file = await observeJsonFile(io, `${home}/sessions/${fg.pid}.json`), session = checkSession(file.json, fg);
    if (!session) return null;
    const id = session.sessionId, status = await observeTerminalFile(io, "claude", terminal, fg.pid), told = status.file?.claude;
    // Where the status line says it is, else where the folder's name says.
    const paths = [told?.session_id === id && typeof told.transcript_path === "string" && told.transcript_path.endsWith(`${id}.jsonl`) ? told.transcript_path : null,
      typeof session.cwd === "string" ? `${home}/projects/${slug(session.cwd)}/${id}.jsonl` : null];
    /** @type {{ path: string, stat: import("./locate.js").Stat | null } | null} */ let transcript = null;
    for (const path of new Set(paths)) { if (!path || transcript) continue; const stat = await io.stat(path); if (stat) transcript = { path, stat }; }
    transcript ??= await findBySession(io, home, id, memo);
    return {
      pid: fg.pid, session: id, started: Number.isFinite(session.startedAt) ? session.startedAt : null, status: status.file, transcript: transcript?.path ?? null,
      files: [file.path, status.path, ...(transcript ? [transcript.path] : [])],
      observed: { [file.path]: file.stat, [status.path]: status.stat, ...(transcript && { [transcript.path]: transcript.stat }) },
    };
  },

  async read(source, io, memo) {
    const status = fromStatus(source.status, source.session ?? ""), scan = source.transcript ? await scanTail(io, source.transcript, findTranscript) : NO_READING;
    const last = scan === NO_READING ? null : scan;
    let window = status?.window ?? null;
    if (!window && last) {
      const said = await snapshot(source, io, memo);
      if (said && said.model === (status?.model ?? last.model) && (source.started === null || said.at >= source.started)) window = said.window;
    }
    // The newest of the two.
    if (status?.used && !(last && last.at > source.status.at)) return { used: status.used, window, percent: null, at: source.status.at };
    if (last) return { used: last.used, window, percent: null, at: last.at };
    return scan === null ? null : NO_READING;
  },
};
