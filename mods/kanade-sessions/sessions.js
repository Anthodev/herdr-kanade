// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The past conversations of the agents, as their own files keep them: Claude Code, Codex, OMO, OMP and Pi. Only reads, on
// any machine, and draws nothing.
//
//   const { sessions, more } = await listSessions({ on, folders });   the newest first; twice in a row costs little
//   const live = await liveSessions(on);                              by session id, the terminal it runs in
//   await readExtract(session)                                        what was last asked, and answered
//   commandOf(session)                                                what takes it up again: run it in session.cwd
//   showSession(session)                                              asks the page Sessions to unfold it: then setRight(withPage(space, "sessions"))
//
// Never from render(): keep what they give. They reject when nothing can be read there: an unreachable machine, and Windows
// itself (with WSL they work). What they say comes from someone's files: one line of plain text, but as long as it likes.
// How much is read has a limit (MOST…): a file is searched by grep, and none is ever held here.
//
// Modified copy of `sessions.js` from Herdr's own mod `sessions` 0.1.21 (https://herdr.dev, Apache-2.0), by way of
// kumi-sessions (MIT). Changed: the sessions of some folders alone, no cache on disk, no search in the text, other
// machines, what is running read at once with `ps`, types. See licenses/herdr-LICENSE and herdr-NOTICE.
import { agents, appHome, exec, hc, home, readTextFile, setShared, terminals } from "herdr";
import { onWindows } from "./repo.js";

/** @typedef {"claude" | "codex" | "omo" | "omp" | "pi"} Agent */
/** `title`: the one it was given, else its first sentence. `prompt`: how it began. @typedef {{ agent: Agent, id: string, path: string, on: string | null, at: number, size: number, cwd: string, branch: string | null, title: string, prompt: string }} Session */
/** @typedef {{ path: string, agent: Agent, at: number, size: number }} File what `find` says of one */

/** @type {Agent[]} */ export const AGENTS = ["claude", "codex", "omo", "omp", "pi"];
/** @type {Record<Agent, string>} */ export const AGENT_NAMES = { claude: "Claude Code", codex: "Codex", omo: "OMO", omp: "OMP", pi: "Pi" };
/** Herdr's logos, there even for an agent that runs nowhere. OMO has none. @param {Agent} agent @returns {import("./icon.js").Glyph} */
export const logoOf = agent => agent === "omo" ? "sparkles" : { key: agent, name: AGENT_NAMES[agent], icon: `icons/${agent}.svg`, tint: true, tile: null, color: null, shell: false, agent: true };
/** Asks the page Sessions to show one. */
export const SHOW = "kanade.sessions.show";

/** Files looked at, the newest first; sessions given; bytes of a file past which its title isn't looked for; prompts looked at for the first real one. */
const FILES = 4000, MOST = 200, HUGE = 256 << 20, PROMPTS = 20;
/** Files for one grep; greps at once; ms for each; bytes at the end of a file for its extract, then once more; characters kept of a message. */
const MANY = 400, SOME = 60, LANES = 3, LONG = 20_000, TAILS = [256 << 10, 2 << 20], KEPT = 4000;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const baseOf = (/** @type {string} */ path) => path.replace(/\/+$/, "").replace(/^.*\//, "");
const machineOf = (/** @type {string} */ address) => address.includes("/") ? address.slice(0, address.lastIndexOf("/")) : null;
/** @template T @param {T[]} list @param {number} n */
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
/** At most LANES at a time. @template T @param {T[]} all @param {(x: T) => Promise<unknown>} f */
async function each(all, f) {
  const queue = [...all];
  await Promise.all(Array.from({ length: Math.min(LANES, queue.length) }, async () => { for (let x; (x = queue.shift()) !== undefined;) await f(x); }));
}

/* ---------- words ---------- */

const ESCAPES = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)?)/g;
/** Control characters, those that turn a text around or can't be seen, and the glyphs of terminal fonts (OMP begins its titles with one). */
const ODD = /[\x00-\x09\x0b-\x1f\x7f-\x9f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff\ue000-\uf8ff\ufffd]|[\u{F0000}-\u{10FFFF}]/gu;
/** Someone's text as it may be drawn: its lines stay. @param {unknown} text */
export const tidy = text => String(text ?? "").replace(ESCAPES, "").replace(/\t/g, "  ").replace(ODD, "").replace(/\n{3,}/g, "\n\n").trim();
const oneLine = (/** @type {unknown} */ text) => tidy(String(text ?? "").replace(/\s+/g, " "));

/** The inside of a JSON string, perhaps cut short. @param {string} s */
export function unquote(s) {
  try { return String(JSON.parse(`"${s}"`)); } catch { /* cut */ }
  return s.replace(/\\u?[0-9a-fA-F]{0,3}$/, "").replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\(.)/g, (_, c) => ({ n: "\n", t: "\t", r: "" })[/** @type {string} */ (c)] ?? c);
}

/** What a tool, a hook or another session said in the person's name. */
const INJECTED = ["Another Claude session", "This session is being continued", "Stop hook feedback", "Caveat:", "[Request interrupted", "# AGENTS.md instructions",
  "[Your context was compacted", "--- Current Memory ---", "[pi-lens automated", "[trail]", "[PI-JAR SUBAGENT]"];
/** What the person typed; null when it wasn't the person. @param {unknown} text @returns {{ text: string, command: boolean } | null} */
export function typed(text) {
  let s = String(text ?? "").trimStart();
  if (/^<command-(name|message)>/.test(s)) {
    const name = /<command-name>([^<]*)<\/command-name>/.exec(s)?.[1].trim(), args = /<command-args>([^<]*)<\/command-args>/.exec(s)?.[1].trim();
    return name ? { text: args ? `${name} ${args}` : name, command: true } : null;
  }
  const tag = /^<([a-z_-]+)[\s>]/.exec(s)?.[1];
  if ((tag && tag !== "pasted_content") || INJECTED.some(start => s.startsWith(start))) return null;
  // What was pasted says less than what was typed around it.
  const own = s.replace(/<pasted_content[^>]*>[\s\S]*?(<\/pasted_content>|$)/g, " ");
  s = (own.trim() ? own : s.replace(/<\/?pasted_content[^>]*>/g, " ")).replace(/^\s*(\[Image[^\]]*\]\s*)+/, "");
  s = tidy(s);
  return s ? { text: s, command: false } : null;
}
/** A headline: the first sentence of the first line with words. @param {string} text */
export function shortTitle(text) {
  const line = text.replace(/```[\s\S]*?(```|$)/g, " ").split("\n").map(l => l.replace(/^\s*(#+|[-*>]|\d+[.)])\s+/, "").trim()).find(Boolean) ?? "";
  let title = /^.*?[.?!](?=\s|$)/.exec(line)?.[0] ?? line;
  // "Hi." says little.
  if (title.length < 16) title = line;
  title = oneLine(title);
  return title.length > 80 ? `${title.slice(0, 80).replace(/\s+\S*$/, "")}…` : title;
}
/** One that only says the folder again ("api", "api (main)") is no title. @param {string | undefined} title @param {string} cwd */
const chosen = (title, cwd) => { const base = baseOf(cwd); return title && title !== base && !title.startsWith(`${base} (`) ? title : ""; };

/* ---------- the files ---------- */

// Where each tool keeps its things: as the person says ($1 to $5), else as the tool itself finds it.
const HOMES = `c=\${1:-\${CLAUDE_CONFIG_DIR:-$HOME/.claude}} x=\${2:-\${CODEX_HOME:-$HOME/.codex}} o=\${3:-$HOME/.omo/agent} m=\${4:-$HOME/.omp/agent} p=\${5:-\${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}}
c=\${c%/} x=\${x%/} o=\${o%/} m=\${m%/} p=\${p%/}
`;
// Those homes, then the newest files: "seconds bytes path". GNU's stat takes -c, that of macOS -f. The sub-agents of Claude
// Code and OMP are one level deeper: left out.
const FIND = `${HOMES}printf '%s\\n' "$HOME" "$c" "$x" "$o" "$m" "$p"
if stat -c %Y / >/dev/null 2>&1; then f=-c s='%Y %s %n'; else f=-f s='%m %z %N'; fi
{ for d in "$c/projects" "$o/sessions" "$m/sessions" "$p/sessions"; do
  [ -d "$d" ] && find -H "$d" -mindepth 2 -maxdepth 2 -name '*.jsonl' -type f -exec stat "$f" "$s" {} +
done
[ -d "$x/sessions" ] && find -H "$x/sessions" -name 'rollout-*.jsonl' -type f -exec stat "$f" "$s" {} +
} 2>/dev/null | sort -rn | head -n ${FILES}`;

/** What FIND says of them. @typedef {{ home: string } & Record<Agent, string>} Homes */

/** @param {string} text @returns {{ homes: Homes, files: File[] }} */
export function parseFiles(text) {
  const lines = text.split("\n"), [own = "", ...roots] = lines.slice(0, 6), homes = /** @type {Homes} */ ({ home: own, ...Object.fromEntries(AGENTS.map((agent, i) => [agent, roots[i] ?? ""])) });
  /** @type {File[]} */ const files = [];
  for (const line of lines.slice(6)) {
    const m = /^(\d+) (\d+) (\/.+)$/.exec(line), agent = m && AGENTS.find(a => m[3].startsWith(`${homes[a]}/${a === "claude" ? "projects" : "sessions"}/`));
    if (agent) files.push({ path: m[3], agent, at: Number(m[1]) * 1000, size: Number(m[2]) });
  }
  return { homes, files };
}

/** The person may say where they are, as for Herdr's own list: `sessions.json` in its folder. @param {string | null} on */
async function homesAsked(on) {
  if (on) return AGENTS.map(() => "");
  try {
    const said = JSON.parse(await readTextFile(`${appHome()}/sessions.json`) ?? "{}");
    return AGENTS.map(agent => typeof said?.[agent] === "string" ? said[agent].replace(/^~(?=\/|$)/, home()) : "");
  } catch { return AGENTS.map(() => ""); }
}

/** One character of a JSON string. Cut in bytes: the last one may be half a letter. */
const CH = String.raw`([^"\\]|\\.)`;
// The first record that knows them. Those of Claude Code hold them all; the first line of the others is their header.
const HEAD = String.raw`"(cwd|gitBranch|thread_source)":"${CH}*"|"source":\{"subagent"|"git":\{[^}]*\}`;
// The Agent SDK drove it: the mirror of another agent's session (pi-claude-bridge writes several for each one of Pi). The first lines
// may say otherwise.
const MIRROR = '"entrypoint":"sdk-ts"';
// A string, or an array that opens with a text: the answer of a tool opens otherwise.
const PROMPT = String.raw`"role":"user","content":(\[\{"type":"(input_)?text","text":)?"${CH}{0,400}`;
// At the start of a line: elsewhere it is what a tool was given.
const TITLE = String.raw`^\{"type":"(ai-title|custom-title|summary|session|session_info|title|title_change)",.{0,1000}`;

/** What matches in each file, in order: grep is everywhere. @param {string} pattern @param {string[]} paths @param {string | null} on @param {number} max lines @returns {Promise<Map<string, string[]>>} */
async function grep(pattern, paths, on, max) {
  const { stdout } = await exec("env", ["LC_ALL=C", "grep", "-a", "-s", "-H", "--null", "-m", String(max), "-o", "-E", "-e", pattern, "--", ...paths], { on, timeout: LONG });
  return gather(stdout, "\0", 1);
}
// A title is written again and again: only the last of each kind leaves the machine.
const LAST = `LC_ALL=C; export LC_ALL; grep -a -s -H -o -E -e "$@" | awk '{ last[substr($0, 1, index($0, ":{\\"type\\":\\"") + 16)] = $0 } END { for (k in last) print last[k] }'`;
/** The titles of each file, the last of each kind. @param {string[]} paths @param {string | null} on */
async function titlesOf(paths, on) { return paths.length ? gather((await exec("sh", ["-c", LAST, "sh", TITLE, "--", ...paths], { on, timeout: LONG })).stdout, ':{"type":"', 1) : new Map(); }
/** "path mark match", line by line. @param {string} text @param {string} mark @param {number} skip characters of the mark that aren't of the match @returns {Map<string, string[]>} */
function gather(text, mark, skip) {
  /** @type {Map<string, string[]>} */ const by = new Map();
  for (const line of text.split("\n")) {
    const end = line.indexOf(mark), path = line.slice(0, end), list = by.get(path);
    if (end > 0) if (list) list.push(line.slice(end + skip)); else by.set(path, [line.slice(end + skip)]);
  }
  return by;
}

/** `cwd` null: not said yet. `hidden`: no person started it. @typedef {{ size: number, cwd: string | null, branch: string | null, hidden: boolean }} Head */
/** @param {string[]} matches @returns {Omit<Head, "size">} */
export function parseHead(matches) {
  /** @type {Record<string, string>} */ const said = {};
  for (const m of matches) {
    const pair = /^"(\w+)":"([^]*)"$/.exec(m);
    if (pair) said[pair[1]] ??= unquote(pair[2]);
    else if (m.startsWith('"source"')) said.thread_source = "subagent";
    else if (m.startsWith('"git"')) said.gitBranch ??= unquote(/"branch":"((?:[^"\\]|\\.)*)"/.exec(m)?.[1] ?? "");
  }
  // Codex talks to itself in some: a review, a sub-agent.
  return { cwd: said.cwd || null, branch: said.gitBranch && said.gitBranch !== "HEAD" ? said.gitBranch : null, hidden: (said.thread_source ?? "user") !== "user" };
}

const OPENING = /^"role":"user","content":(\[\{"type":"(input_)?text","text":)?"/;
/** @param {File} file @param {Head} head @param {string[]} titles @param {string[]} prompts @param {string | undefined} name in Codex's own index @param {string | null} on @returns {Session | null} null: nobody said anything in it */
export function parseSession(file, head, titles, prompts, name, on) {
  const { agent, path, at, size } = file, cwd = /** @type {string} */ (head.cwd), stem = baseOf(path).replace(/\.jsonl$/, "");
  /** The last of each kind. @type {Record<string, string>} */ const given = {};
  for (const line of titles) {
    const text = /"(?:aiTitle|customTitle|summary|name|title)":"((?:[^"\\]|\\.)*)"/.exec(line)?.[1], kind = /^\{"type":"([\w-]+)"/.exec(line)?.[1] ?? "";
    if (text) given[agent === "claude" ? kind : "session"] = unquote(text);
  }
  const said = prompts.map(m => typed(unquote(m.replace(OPENING, "").replace(/\ufffd+$/, "")))).filter(p => p !== null), first = said.find(p => !p.command) ?? said[0];
  if (!first) return null;
  const title = oneLine(agent === "claude" ? chosen(given["custom-title"], cwd) || given["ai-title"] || given.summary : name || chosen(given.session, cwd));
  return { agent, id: agent === "claude" ? stem : UUID.exec(stem)?.[0] ?? stem, path, on, at, size, cwd, branch: head.branch, title: title || (first.command ? oneLine(first.text) : shortTitle(first.text)) || stem, prompt: first.text };
}

/* ---------- the list ---------- */

/** What was read of each file: its head never changes, the rest when the file does. By machine. @type {Map<string, { heads: Map<string, Head>, read: Map<string, { at: number, size: number, session: Session | null }> }>} */
const known = new Map();

/** Whether a session started in one of the folders, or below. Everything is below the home: there, only those started in it. @param {string} cwd @param {string[]} folders @param {string} own the home */
export const within = (cwd, folders, own) => folders.some(f => cwd === f || (f !== own && f !== "/" && cwd.startsWith(`${f}/`)));

/** Keep the space folder unless all its terminals agree on a folder outside it. Without a folder of its own, use every known terminal folder. @param {import("herdr").SpaceInfo} space @param {import("herdr").PaneInfo[]} all @param {string} own the home of this computer */
export function foldersOf(space, all, own) {
  const folder = (space.folder || "").replace(/\/+$/, "");
  const tabs = new Set(space.tabs.map(tab => tab.id)), machine = (/** @type {string} */ t) => t.includes("/") ? t.slice(0, t.lastIndexOf("/")) : null;
  const live = all.filter(p => p.terminal && tabs.has(p.tab) && machine(p.terminal) === space.machine);
  const folders = new Set(live.flatMap(p => p.cwd ? [p.cwd.replace(/(.)\/+$/, "$1")] : []));
  if (folder && (space.machine || folder !== own)) {
    const [cwd] = folders;
    return [folders.size === 1 && live.every(p => p.cwd) && !cwd.startsWith(`${folder}/`) ? cwd : folder];
  }
  return folders.size ? [...folders].sort() : [space.folder === "/" ? "/" : "~"];
}

/* ---------- the panel's scope ---------- */

/** The shared key holding the panel's choice. @type {string} */
export const SCOPE_KEY = "kanade.sessions.scope";
/** The scopes of the Sessions panel, in panel order. `space` is the default here (Kumi defaults to `repository`). @type {readonly string[]} */
export const SCOPES = ["space", "repository", "all"];
/** @type {[string, string][]} */
export const SCOPE_LABELS = [["space", "Space"], ["repository", "Repository"], ["all", "All"]];
/** The scope a stored or missing value asks for: `space` unless it names one. @param {unknown} value @returns {string} */
export function scopeOf(value) { return /** @type {readonly string[]} */ (SCOPES).includes(/** @type {string} */ (value)) ? /** @type {string} */ (value) : "space"; }
/** Structural, never a joined string: `["/a,b", "/c"]` and `["/a", "b,/c"]` join the same way. Null counts as no folders. @param {string[] | null | undefined} a @param {string[] | null | undefined} b */
export function sameFolders(a, b) {
  const x = a ?? [], y = b ?? [];
  return x.length === y.length && x.every((f, i) => f === y[i]);
}
/** The key a repository top is kept under: one per machine, so the same folder there and here is two answers. @param {string | null} on @param {string} folder */
export const topKey = (on, folder) => `${on ?? ""}\0${folder}`;
/** The top kept for a folder on a machine, or undefined when none was kept. `tops` a Map by topKey, or a plain record by folder (local). @param {Map<string, string> | Record<string, unknown>} tops @param {string | null} on @param {string} folder @returns {string | undefined} */
const topKept = (tops, on, folder) => /** @type {string | undefined} */ (tops instanceof Map ? (tops.has(topKey(on, folder)) ? tops.get(topKey(on, folder)) : tops.get(folder)) : (topKey(on, folder) in tops ? tops[topKey(on, folder)] : tops[folder]));
/** Whether a top is kept for a folder, sure or not ("" included). @param {Map<string, string> | Record<string, unknown>} tops @param {string | null} on @param {string} folder */
const topKnown = (tops, on, folder) => tops instanceof Map ? tops.has(topKey(on, folder)) || tops.has(folder) : topKey(on, folder) in tops || folder in tops;
/**
 * The folders a scope lists within: null for every session (`all`); the space's folders alone for `space`, whatever tops git has since answered; them and their repos' tops for `repository`. A kept top of a folder not shown is never looked up, so a stale answer cannot widen another space.
 * @param {string} scope @param {string[] | null} folders the space's folders @param {Map<string, string> | Record<string, unknown>} tops @param {string | null} [on]
 * @returns {string[] | null}
 */
export function scopedRoots(scope, folders, tops, on = null) {
  const what = scopeOf(scope);
  if (what === "all") return null;
  const list = folders ?? [];
  if (what === "space") return [...list];
  return [...new Set(list.flatMap(f => [f, topKept(tops, on, f) || f]))];
}
/**
 * Folders whose repo top is neither kept nor being asked, marked pending here so two spaces sharing a folder ask once. Pending is apart from the answers, so an in-flight folder never reads as resolved.
 * @param {Map<string, string> | Record<string, unknown>} tops @param {Set<string>} pending @param {string[]} folders @param {string | null} [on] @returns {string[]}
 */
export function unaskedTops(tops, pending, folders, on = null) {
  const asked = (folders ?? []).filter(f => !topKnown(tops, on, f) && !pending.has(topKey(on, f)));
  for (const f of asked) pending.add(topKey(on, f));
  return asked;
}
/**
 * Asks `lookup` (a topOf, in the page) for each folder in turn and keeps only its own answer, however the shown space has moved since; `onSettled` then rescopes what is current. "" (sure: no repository) is kept as ""; an answer that cannot be had (undefined, or a failed lookup) keeps the folder alone, so an unanswered folder is not asked again in a retry loop by this page.
 * @param {Map<string, string> | Record<string, unknown>} tops @param {Set<string>} pending @param {string[]} asked @param {(folder: string, on: string | null) => Promise<string | undefined>} lookup @param {(() => void) | null} onSettled @param {string | null} [on]
 * @returns {Promise<void>}
 */
export async function settleTops(tops, pending, asked, lookup, onSettled, on = null) {
  for (const f of asked) {
    /** @type {string | undefined} */ let top;
    try { top = await lookup(f, on); } catch { top = undefined; }
    const kept = typeof top === "string" ? top : f;
    if (tops instanceof Map) tops.set(topKey(on, f), kept); else tops[topKey(on, f)] = kept;
    pending.delete(topKey(on, f));
    onSettled?.();
  }
}

/**
 * The sessions started in these folders or below them, the newest first.
 * @param {{ on?: string | null, folders: string[] | null, most?: number }} o `on`: a space's `machine`. `folders`: absolute; "~" or "" for the home; null for every folder (the panel's `all`)
 * @returns {Promise<{ sessions: Session[], more: boolean }>} `more`: there are older ones
 */
export async function listSessions({ on = null, folders, most = MOST }) {
  if (onWindows(on)) throw new Error("Sessions aren’t read on Windows without WSL.");
  const found = await homesAsked(on).then(asked => exec("sh", ["-c", FIND, "sh", ...asked], { on, timeout: LONG }));
  const { homes, files } = parseFiles(found.stdout), key = on ?? "", { heads, read } = known.get(key) ?? { heads: new Map(), read: new Map() };
  if (!homes.home) throw new Error(found.stderr.trim() || "This machine didn’t answer.");
  known.set(key, { heads, read });
  const now = new Set(files.map(f => f.path));
  for (const map of [heads, read]) for (const path of map.keys()) if (!now.has(path)) map.delete(path);

  // An empty session says its folder later.
  const fresh = files.filter(f => { const head = heads.get(f.path); return !head || (head.cwd === null && head.size !== f.size); });
  await each(chunks(fresh, MANY), async part => {
    const said = await grep(HEAD, part.map(f => f.path), on, 1);
    for (const f of part) heads.set(f.path, { size: f.size, ...parseHead(said.get(f.path) ?? []) });
  });

  const all = folders === null ? null : [...new Set(folders.map(f => (/^~?$/.test(f) ? homes.home : f).replace(/(.)\/+$/, "$1")))];
  const mine = files.filter(f => { const head = heads.get(f.path); return head?.cwd && !head.hidden && (all === null || within(head.cwd, all, homes.home)); });
  /** @type {Session[]} */ const sessions = [];
  // Some turn out to be empty: the next ones take their place.
  let from = 0;
  while (sessions.length < most && from < mine.length) {
    const part = mine.slice(from, from += Math.max(SOME, most - sessions.length));
    await readAll(part.filter(f => { const was = read.get(f.path); return was?.at !== f.at || was.size !== f.size; }), heads, read, homes, on);
    for (const f of part) { const session = read.get(f.path)?.session; if (session) sessions.push(session); }
  }
  return { sessions: sessions.slice(0, most), more: from < mine.length || sessions.length > most };
}

/** @param {File[]} files @param {Map<string, Head>} heads @param {Map<string, { at: number, size: number, session: Session | null }>} read @param {Homes} homes @param {string | null} on */
async function readAll(files, heads, read, homes, on) {
  /** @type {Map<string, string>} */ const names = new Map();
  if (files.some(f => f.agent === "codex")) {
    // Its names, the newest last.
    const index = await exec("tail", ["-c", "1000000", `${homes.codex}/session_index.jsonl`], { on, timeout: LONG }).catch(/** @returns {null} */ () => null);
    for (const line of index?.stdout.split("\n") ?? []) try { const said = JSON.parse(line); if (said.id && said.thread_name) names.set(String(said.id), String(said.thread_name)); } catch { /* cut */ }
  }
  await each(chunks(files, SOME), async part => {
    const paths = part.map(f => f.path), claude = part.filter(f => f.agent === "claude").map(f => f.path);
    const [mirrors, titles, prompts] = await Promise.all([claude.length ? grep(MIRROR, claude, on, 1) : new Map(), titlesOf(part.filter(f => f.agent !== "codex" && f.size < HUGE).map(f => f.path), on), grep(PROMPT, paths, on, PROMPTS)]);
    for (const f of part) {
      const session = mirrors.has(f.path) ? null : parseSession(f, /** @type {Head} */ (heads.get(f.path)), titles.get(f.path) ?? [], prompts.get(f.path) ?? [], names.get(UUID.exec(baseOf(f.path))?.[0] ?? ""), on);
      read.set(f.path, { at: f.at, size: f.size, session });
    }
  });
}

/* ---------- an extract ---------- */

/** The texts of a message. @param {any} content @returns {string} */
const textsOf = content => typeof content === "string" ? content : (Array.isArray(content) ? content : []).filter(b => ["text", "input_text", "output_text"].includes(b?.type)).map(b => b.text).join("\n");
/** What a record says, and who; null for all the rest. @param {Agent} agent @param {any} record @returns {{ who: string, text: string } | null} */
function turnOf(agent, record) {
  if (agent === "claude" && (record.isSidechain || record.isMeta)) return null;
  const message = agent === "codex" ? record.type === "response_item" && record.payload?.type === "message" && record.payload : agent === "claude" || record.type === "message" ? record.message : null;
  const text = message && ["user", "assistant"].includes(message.role) ? textsOf(message.content) : "";
  return text ? { who: message.role, text } : null;
}

/** The last exchange in the end of a file: an agent talks as it works, and its last words are its answer. @param {Agent} agent @param {string} text whole lines, or not */
export function parseExtract(agent, text) {
  let asked = "", said = "", skip = false;
  for (const line of text.split("\n")) {
    if (!line.startsWith("{")) continue;
    let turn;
    try { turn = turnOf(agent, JSON.parse(line)); } catch { continue; }
    if (!turn) continue;
    if (turn.who === "user") {
      const by = typed(turn.text);
      // What answers a tool or another session goes with it.
      skip = !by;
      if (by) { asked = by.text; said = ""; }
    } else if (!skip && tidy(turn.text)) said = tidy(turn.text);
  }
  return { asked: asked.slice(0, KEPT), said: said.slice(0, KEPT) };
}

/** What was last asked in a session, and what the agent answered; either may be "". @param {Session} session @returns {Promise<{ asked: string, said: string }>} */
export async function readExtract({ agent, path, on, size, prompt }) {
  let found = { asked: "", said: "" };
  for (const bytes of TAILS) {
    const { code, stdout, stderr } = await exec("tail", ["-c", String(bytes), path], { on, timeout: LONG });
    if (code !== 0) throw new Error(stderr.trim() || "It can’t be read.");
    found = parseExtract(agent, stdout);
    if ((found.asked && found.said) || size <= bytes) break;
  }
  return found.asked || found.said ? found : { asked: prompt, said: "" };
}

/* ---------- those that run ---------- */

/** The session a command line takes up. @param {unknown[]} argv */
export function resumedId(argv) {
  for (let i = 0; i < argv.length; i++) {
    const [, flag = "", value = ""] = /^(--(?:resume|session-id|session))=(.+)$/.exec(String(argv[i])) ?? ["", String(argv[i]), String(argv[i + 1] ?? "")];
    if (["--resume", "-r", "--session-id", "--session", "resume"].includes(flag) && UUID.test(value)) return /** @type {RegExpExecArray} */ (UUID.exec(value))[0];
  }
  return null;
}
/** @param {import("herdr").AgentInfo} agent @returns {Agent | null} */
const toolOf = ({ app, program }) => app === "claude-code" ? "claude" : AGENTS.find(a => a === program?.key || a === app) ?? null;

// Every process, then what each tool writes about its own: Claude Code sessions/<pid>.json; OMO session-holders/<id>/<pid>.json;
// OMP the file open on each tty; for Pi, the extension that shows its context, where it is installed. Codex keeps its file
// open: only Linux says so.
const LIVE = `${HOMES}ps -A -o pid=,ppid=,tty=,comm=
echo --claude--; grep -a -s -H -o '"sessionId":"[^"]*"' "$c"/sessions/*.json
echo --omo--; find "$o/sessions" -mindepth 4 -maxdepth 4 -path '*/session-holders/*' -name '*.json' 2>/dev/null
echo --omp--; grep -a -s -H '[.]jsonl' "$m"/terminal-sessions/*
echo --pi--; grep -a -s -H -o '"session":"[^"]*"' "$HOME"/.cache/herdr-kanade/context/pi/*.json
echo --codex--; for p in $(ps -A -o pid=,comm= | awk '$2 ~ /(^|\\/)codex$/ { print $1 }'); do ls -l "/proc/$p/fd" 2>/dev/null | sed -n "s|^.*\\(rollout-.*[.]jsonl\\)$|$p \\1|p"; done
true`;

/** @param {string} text */
export function parseLive(text) {
  const [head, ...rest] = text.split(/^--(claude|omo|omp|pi|codex)--$/m), part = (/** @type {string} */ name) => rest[rest.indexOf(name) + 1] ?? "";
  /** @type {Map<number, { ppid: number, tty: string, comm: string }>} */ const procs = new Map();
  for (const m of head.matchAll(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+?)\s*$/gm)) procs.set(Number(m[1]), { ppid: Number(m[2]), tty: m[3].replace(/\//g, "-"), comm: baseOf(m[4]) });
  /** "<tool> <pid, tty or terminal>": the id. @type {Map<string, string>} */ const ids = new Map();
  const take = (/** @type {string} */ tool, /** @type {RegExp} */ re, flip = false) => { for (const m of part(tool).matchAll(re)) { const id = UUID.exec(m[flip ? 1 : 2])?.[0]; if (id) ids.set(`${tool} ${m[flip ? 2 : 1]}`, id); } };
  take("claude", /\/(\d+)\.json:(.*)$/gm); take("omo", /session-holders\/([^/]+)\/(\d+)\.json$/gm, true); take("omp", /\/terminal-sessions\/([^/:]+):(.*)$/gm); take("pi", /\/([^/:]+)\.json:(.*)$/gm); take("codex", /^(\d+) (.*)$/gm);
  return { procs, ids };
}

/** The agent's own process: a shell may have started it (`fish -ic 'pi; exec fish -i'`), and is the one in front. @param {number} pid @param {(string | null | undefined)[]} names @param {ReturnType<typeof parseLive>["procs"]} procs */
export function agentPid(pid, names, procs) {
  const wanted = names.filter(Boolean).map(name => String(name).slice(0, 15));
  let level = [pid];
  for (let depth = 0; depth < 3 && level.length; depth++) {
    const own = level.find(p => wanted.includes(procs.get(p)?.comm ?? ""));
    if (own !== undefined) return own;
    level = [...procs].filter(([, p]) => level.includes(p.ppid)).map(([p]) => p);
  }
  return pid;
}

/** The sessions running in a terminal of this machine: the terminal's address, by session id. One that nothing tells stays out. @param {string | null} [on] @returns {Promise<Map<string, string>>} */
export async function liveSessions(on = null) {
  /** @type {Map<string, string>} */ const live = new Map(), here = agents().filter(a => machineOf(a.address) === on && toolOf(a));
  if (!here.length || onWindows(on)) return live;
  const all = new Map(terminals().map(t => [t.address, t]));
  const said = await exec("sh", ["-c", LIVE, "sh", ...await homesAsked(on)], { on, timeout: LONG }).catch(/** @returns {null} */ () => null), { procs, ids } = parseLive(said?.stdout ?? "");
  await Promise.all(here.map(async a => {
    const tool = toolOf(a), front = all.get(a.address)?.foreground ?? await hc(["get", a.address, "--json"]).then(r => JSON.parse(r.stdout).foreground, /** @returns {null} */ () => null);
    const pid = front?.pid ? agentPid(front.pid, [tool, a.app, a.program?.key], procs) : 0, tty = procs.get(pid)?.tty;
    const id = ids.get(`${tool} ${tool === "omp" ? tty : tool === "pi" ? baseOf(a.address) : pid}`) ?? resumedId(front?.argv ?? []);
    if (id) live.set(id, a.address);
  }));
  return live;
}

/* ---------- taking one up again ---------- */

/** What takes a session up again, to run in its folder. `fork`: a new one that starts from it, which stays as it was. @param {Session} session @param {boolean} [fork] @returns {string[]} */
export function commandOf({ agent, id, path }, fork = false) {
  if (agent === "claude") return ["claude", "--resume", id, ...(fork ? ["--fork-session"] : [])];
  if (agent === "codex") return ["codex", fork ? "fork" : "resume", id];
  return [agent, fork ? "--fork" : agent === "omp" ? "--resume" : "--session", path];
}

/** The page Sessions unfolds it as soon as it is shown. @param {Session} session */
export const showSession = ({ path }) => setShared(SHOW, { path, at: Date.now() });
/** For the page: which one is asked for, once done `setShared(SHOW, null)`. @param {unknown} raw @param {number} [now] */
export function sessionAsked(raw, now = Date.now()) {
  const ask = /** @type {any} */ (raw);
  return typeof ask?.path === "string" && now - ask.at < 10_000 && now >= ask.at - 1000 ? /** @type {string} */ (ask.path) : null;
}
