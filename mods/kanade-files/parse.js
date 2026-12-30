// What git and jj say about a folder, without running them. Pure, so node tests it. Both fill the same record, State. A long
// answer is read in slices: `rest` gives the hand back to Herdr between two (20,000 files would keep it for half a second).
//
// From kumi-files, whose git-parse.js is Herdr Roundup's (Apache-2.0), adapted from cybertron288/herdr-mods `filetree` (MIT,
// (c) 2026 cybertron288), a port of claude-code-filetree (MIT, (c) 2026 Kurt Buhler); its jj-parse.js is the author's own
// (MIT). Changed: renames are followed, every untracked file is listed, a limit, slices. See licenses/.
import { ancestors, baseOf, dirOf, plain, within } from "./paths.js";
import { changesText, linesText } from "./repo.js";

/** Of each file: ? untracked, A added, M modified, R renamed, T another type, D deleted, U in conflict. @typedef {"?" | "A" | "M" | "R" | "T" | "D" | "U"} Letter */
/** @typedef {(() => Promise<void>)} Rest */
/** Past this many changed files the rest isn't read: the total says "20000+". */
export const MOST = 20_000;
const IGNORED = 5000, SLICE = 12;

/**
 * `known`: git answered, or there is none; `failed`: there is a repository but its state couldn't be read.
 * @param {boolean} [known]
 */
export const emptyState = (known = false) => ({
  known, repo: false, jj: false, failed: false,
  /** Where the repository is, the folder shown below it ("dir/"), and the git arguments that reach it. */ top: "", prefix: "", pre: /** @type {string[]} */ ([]),
  /** The branch or the bookmarks; `oid` when there is none. */ branch: "", oid: "", unborn: false,
  files: /** @type {Map<string, Letter>} */ (new Map()),
  /** A renamed file → its old path, from the top of the repository. */ from: /** @type {Map<string, string>} */ (new Map()),
  /** A file, a folder or "" (all) → lines added and removed. */ lines: /** @type {Map<string, [number, number]>} */ (new Map()),
  /** A folder or "" → how many files changed in it, how many of them are new. */ counts: /** @type {Map<string, [number, number]>} */ (new Map()),
  binary: /** @type {Set<string>} */ (new Set()),
  /** Listed as one, but a folder: a submodule, a repository inside this one. */ folders: /** @type {Set<string>} */ (new Set()),
  /** A folder → what is deleted in it, and whether that is a folder. */ gone: /** @type {Map<string, Map<string, boolean>>} */ (new Map()),
  ignored: /** @type {Set<string>} */ (new Set()), rootIgnored: false,
  /** Tracked though an ignore rule matches, and the folders above. */ forced: /** @type {Set<string>} */ (new Set()),
  cut: false,
});
/** @typedef {ReturnType<typeof emptyState>} State */

/** Runs `f` on each field of a NUL-separated text; false stops. @param {string} text @param {(field: string) => boolean | void} f @param {Rest} [rest] */
export async function fields(text, f, rest) {
  let began = Date.now(), n = 0;
  for (let at = 0, end; (end = text.indexOf("\0", at)) >= 0; at = end + 1) {
    if (f(text.slice(at, end)) === false) return;
    if (rest && (++n & 31) === 0 && Date.now() - began > SLICE) { await rest(); began = Date.now(); }
  }
}

/** @param {State} state @param {string} rel @param {Letter} letter */
export function mark(state, rel, letter) {
  if (state.files.has(rel)) return;
  state.files.set(rel, letter);
  const above = [...ancestors(rel), ""], fresh = letter === "?" || letter === "A" ? 1 : 0;
  for (const d of above) { const c = state.counts.get(d); if (c) { c[0]++; c[1] += fresh; } else state.counts.set(d, [1, fresh]); }
  if (letter !== "D") return;
  for (let at = rel, dir = false; at; at = dirOf(at), dir = true) {
    const d = dirOf(at), kids = state.gone.get(d) ?? new Map();
    if (kids.has(baseOf(at))) break;
    kids.set(baseOf(at), dir); state.gone.set(d, kids);
  }
}
/** @param {State} state @param {string} rel @param {number} add @param {number} del */
export function addLines(state, rel, add, del) {
  for (const d of [rel, ...ancestors(rel), ""]) { const v = state.lines.get(d); if (v) { v[0] += add; v[1] += del; } else state.lines.set(d, [add, del]); }
}

/** From the XY of `git status`. @param {string} xy @param {boolean} conflict @returns {Letter} */
function letterOf(xy, conflict) {
  if (conflict) return "U";
  return /** @type {Letter} */ (["D", "R", "A"].find(c => xy.includes(c)) ?? (xy.includes("C") ? "A" : xy.includes("T") ? "T" : "M"));
}

/**
 * git status --porcelain=v2 -z --branch --find-renames --untracked-files=all --ignored=no, on the folder shown alone. Its headers don't follow the user's language.
 *   # branch.oid <sha> | (initial)    # branch.head <name> | (detached)
 *   1 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <path>
 *   2 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <score> <path>NUL<old path>
 *   u <XY> <sub> <m1> <m2> <m3> <mW> <h1> <h2> <h3> <path>
 *   ? <path>      a repository inside this one ends in /
 * @param {string} text @param {State} state @param {Rest} [rest] @returns {Promise<number>} how many paths lay outside state.prefix: any, and the repository isn't where it was
 */
export async function parseStatus(text, state, rest) {
  const { prefix } = state, FIELDS = /** @type {Record<string, number>} */ ({ 1: 8, 2: 9, u: 10 });
  let outside = 0, renamed = "", old = false;
  await fields(text, rec => {
    if (old) { old = false; if (renamed) state.from.set(renamed, rec); return; }
    if (rec.startsWith("# ")) {
      const [, key, value] = /^# (\S+) ?(.*)$/s.exec(rec) ?? [];
      if (key === "branch.head") state.branch = value === "(detached)" ? "" : value;
      if (key === "branch.oid") { state.unborn = value === "(initial)"; state.oid = state.unborn ? "" : value; }
      return;
    }
    const kind = rec[0];
    let xy = "??", sub = "", path = rec.slice(2);
    if (kind !== "?") {
      const n = FIELDS[kind], parts = rec.split(" ");
      if (!n || parts.length <= n) return;
      [, xy, sub] = parts; path = parts.slice(n).join(" "); old = kind === "2"; renamed = "";
    }
    if (!path.startsWith(prefix)) { outside++; return; }
    const rel = path.slice(prefix.length).replace(/\/$/, "");
    if (!rel) return;
    if (state.files.size >= MOST) { state.cut = true; return false; }
    if (sub.startsWith("S") || path.endsWith("/")) state.folders.add(rel);
    // Taken out of the index alone: listed as deleted, and as untracked.
    if (kind === "?" && state.files.get(rel) === "D") { state.files.set(rel, "M"); state.gone.get(dirOf(rel))?.delete(baseOf(rel)); return; }
    const letter = kind === "?" ? "?" : letterOf(xy, kind === "u");
    if (letter === "R") renamed = rel;
    mark(state, rel, letter);
  }, rest);
  return outside;
}

/**
 * git diff <base> --numstat -z --find-renames: "added<TAB>removed<TAB>path", or an empty path then the old one and the new one. A binary file says "-".
 * @param {string} text @param {State} state @param {Rest} [rest]
 */
export async function parseNumstat(text, state, rest) {
  /** @type {string[] | null} */ let pair = null;
  let add = "", del = "";
  const put = (/** @type {string} */ path) => {
    const rel = path.startsWith(state.prefix) ? path.slice(state.prefix.length) : "";
    // Past MOST the files aren't there: their lines would be in the total without them.
    if (!rel || !state.files.has(rel)) return;
    if (add === "-") state.binary.add(rel); else addLines(state, rel, Number(add) || 0, Number(del) || 0);
  };
  await fields(text, rec => {
    if (pair) { pair.push(rec); if (pair.length === 2) { put(rec); pair = null; } return; }
    const m = /^(-|\d+)\t(-|\d+)\t(.*)$/s.exec(rec);
    if (!m) return;
    [, add, del] = m;
    if (m[3]) put(m[3]); else pair = [];
  }, rest);
}

/** git ls-files -z --others --ignored --exclude-standard --directory: an ignored folder comes as a whole. @param {string} text @param {State} state @param {Rest} [rest] */
export async function parseIgnored(text, state, rest) {
  await fields(text, rec => {
    const rel = rec.replace(/\/$/, "");
    if (!rel || within(state.ignored, dirOf(rel))) return;
    if (state.ignored.size >= IGNORED) return false;
    state.ignored.add(rel);
  }, rest);
}
/** git ls-files -z --cached --ignored --exclude-standard: added with -f, so neither they nor their folders are ignored. @param {string} text @param {State} state @param {Rest} [rest] */
export async function parseForced(text, state, rest) {
  await fields(text, rel => {
    if (!rel) return;
    state.forced.add(rel);
    for (const a of ancestors(rel)) { if (state.forced.has(a)) break; state.forced.add(a); }
  }, rest);
}
/** @param {State} state @param {string} rel */
export const isIgnored = (state, rel) => state.repo && (state.rootIgnored || within(state.ignored, rel)) && !state.forced.has(rel) && !state.files.has(rel);

/* ---------- jj ---------- */

const WC = (/** @type {string} */ text) => `if(current_working_copy, ${text}, "")`;
/** One JSON object for each commit; the files, the conflicts and the lines for `@` alone: what it changes against its parents. */
export const JJ_TEMPLATE = [
  `"{\\"wc\\":" ++ json(current_working_copy)`,
  `",\\"change\\":" ++ json(change_id.shortest(8))`,
  `",\\"bookmarks\\":[" ++ local_bookmarks.map(|b| json(b.name())).join(",") ++ "]"`,
  `",\\"files\\":[" ++ ${WC(`self.diff().files().map(|f| json({"path" => f.path(), "source" => f.source().path(), "status" => f.status_char(), "conflict" => f.target().conflict()})).join(",")`)} ++ "]"`,
  `",\\"conflicts\\":[" ++ ${WC(`self.conflicted_files().map(|f| json(f.path())).join(",")`)} ++ "]"`,
  `",\\"stat\\":[" ++ ${WC(`self.diff().stat().files().map(|f| json({"path" => f.path(), "add" => f.lines_added(), "del" => f.lines_removed()})).join(",")`)} ++ "]}\\n"`,
].join(" ++ ");

/** Fills a state (its prefix set) from a run of JJ_TEMPLATE on JJ_REVSET; false without `@`. jj tracks every file it doesn't ignore: none is "?". @param {string} text @param {State} state @param {Rest} [rest] */
export async function parseJj(text, state, rest) {
  const commits = text.split("\n").flatMap(line => { try { return line.trim() ? [JSON.parse(line)] : []; } catch { return []; } }), wc = commits.find(c => c.wc);
  if (!wc) return false;
  const near = commits.filter(c => !c.wc).flatMap(c => c.bookmarks ?? []);
  state.branch = (wc.bookmarks?.length ? wc.bookmarks : near).slice(0, 2).join(" ");
  state.oid = `${wc.change?.prefix ?? ""}${wc.change?.rest ?? ""}`;
  const own = (/** @type {string} */ path) => path.startsWith(state.prefix) ? path.slice(state.prefix.length) : "";
  let began = Date.now();
  const breathe = async () => { if (rest && Date.now() - began > SLICE) { await rest(); began = Date.now(); } };
  for (const f of wc.files ?? []) {
    const rel = own(f.path);
    if (!rel) continue;
    if (state.files.size >= MOST) { state.cut = true; break; }
    const letter = f.conflict ? "U" : f.status === "C" ? "A" : ["A", "R", "D"].includes(f.status) ? f.status : "M";
    if (letter === "R") state.from.set(rel, f.source);
    mark(state, rel, letter);
    await breathe();
  }
  // A conflict `@` inherited and didn't touch isn't in its diff.
  for (const path of wc.conflicts ?? []) if (own(path)) mark(state, own(path), "U");
  for (const s of wc.stat ?? []) { const rel = own(s.path); if (state.files.has(rel)) addLines(state, rel, Number(s.add) || 0, Number(s.del) || 0); await breathe(); }
  return true;
}

/* ---------- in words ---------- */

/** "+104 −14". @param {[number, number] | undefined} v */
export const linesOf = v => v ? linesText(...v) : "";
/** How many figures the widest added and removed counts of the rows below the total take: the columns the details line up in. The total ("") is left out — it is a sum, and widening every row to it would waste the column. @param {State} state @returns {[number, number]} */
export function lineCols({ lines }) {
  let plus = 0, minus = 0;
  for (const [rel, [p, m]] of lines) { if (!rel) continue; if (p > plus) plus = p; if (m > minus) minus = m; }
  const digits = (/** @type {number} */ n) => n ? String(n).length : 1;
  return [digits(plus), digits(minus)];
}
/**
 * `linesOf`, as runs for a row's detail: added in `done`, removed in `blocked`, the signs kept; nothing of them, none.
 * `cols`, the px widths of the added and removed columns (see `lineCols`, measured by the caller): each side stands in
 * its column, and a side with nothing reserves its column empty — a single-sided count ends where the other rows'
 * counts of its kind end, and where the missing kind would have begun. A plus keeps that separator after it even
 * with no minus: at the end, whitespace only, where the missing column stands. Without `cols`, the rows as they come.
 * @param {[number, number] | undefined} v @param {[number, number]} [cols] @returns {import("./row.js").DetailPart[]}
 */
export function linesDetail(v, cols) {
  if (!v) return [];
  const [plus, minus] = v;
  if (!plus && !minus) return [];
  if (!cols) {
    const runs = /** @type {import("./row.js").DetailPart[]} */ ([]);
    if (plus) runs.push({ text: `+${plus}`, tone: "added" });
    if (minus) runs.push({ text: `−${minus}`, tone: "removed" });
    return runs.flatMap((run, i) => i ? [{ text: " " }, run] : [run]);
  }
  const [pw, mw] = cols, runs = /** @type {import("./row.js").DetailPart[]} */ ([
    { text: plus ? `+${plus}` : "", tone: "added", w: pw },
    { text: minus ? `−${minus}` : "", tone: "removed", w: mw },
  ]);
  return plus ? [runs[0], { text: " " }, runs[1]] : runs;
}
/** "3 files +104 −14", or "no changes". @param {State} state */
export function totalText({ files, lines, cut }) { const [plus, minus] = lines.get("") ?? [0, 0]; return changesText({ files: files.size, plus, minus, cut }); }
/** `totalText`, as runs for the branch row: the files stay neutral — the `+` of "20000+ files" is not added lines. `cols` as in `linesDetail`. @param {State} state @param {[number, number]} [cols] @returns {import("./row.js").Detail} */
export function totalDetail({ files, lines, cut }, cols) {
  if (!files.size) return "no changes";
  const head = `${cut ? `${files.size}+ files` : `${files.size} file${files.size === 1 ? "" : "s"}`}`, runs = linesDetail(lines.get("") ?? [0, 0], cols);
  return runs.length ? [{ text: head }, { text: " " }, ...runs] : head;
}
/** What the first row is called. @param {State} state */
export const branchText = state => plain(state.branch || state.oid.slice(0, 8) || "no branch");
