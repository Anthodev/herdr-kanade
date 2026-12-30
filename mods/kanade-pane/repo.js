// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Where a folder is in its repository, and how much changed there: read from jj, else from git, on any machine. jj comes
// first because a repository they share leaves git on a detached HEAD, and one that isn't shared has no .git.
//
//   whereNow(dir, on, branch)             in a render: what is known, at once; `branch` as Herdr gives it
//   await places.refresh([{ dir, on }])   now and then: reads what is due; true when something to show changed
//   await readChanges(dir, on)            when a person asks: exactly what Files counts for that folder
//   filesFolder(cwd, folder, home, top)   which folder Files shows for a pane; `top` from await topOf(cwd, on)
//
// A git repository made inside a jj workspace (a clone, a submodule, a worktree) is read as itself: the one that begins lowest wins.
//
// No `sh` but to count the lines of new files, which Windows does without. Nothing here rejects.
//
// READ, runGit, emptyTree and the count of lines come from kanade-files: see its licenses/.
import { exec, home, settings, window } from "herdr";

/**
 * `text`: two bookmarks at most, "@ kkmpptxz" without any, a branch, or the start of a commit. `tree`: the jj workspace or
 * the git worktree, when it isn't the main one.
 * @typedef {{ vcs: "jj" | "git", word: "bookmark" | "change" | "branch" | "detached at", text: string, tree: string | null }} Where
 */
/** @typedef {{ dir: string | null | undefined, on?: string | null }} Place */
/** `cut`: there are more files than were counted. @typedef {{ files: number, plus: number, minus: number, cut: boolean }} Changes */

/* ---------- the programs ---------- */

/** Reads write nothing under .git. Literal: a file may be called ":(top)x" or "*". */
export const READ = ["--literal-pathspecs", "--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false", "-c", "diff.relative=false", "-c", "core.quotePath=false"];
/** Alone, jj takes a snapshot of the working copy first, as `jj status` does. Quiet, it writes nothing: `--at-op=@` because it would merge operations that diverged, which is one more. */
export const JJ_PLAIN = ["--no-pager", "--color=never"], JJ_QUIET = [...JJ_PLAIN, "--ignore-working-copy", "--at-op=@"];
/** `@`, and the nearest commits with a bookmark at or below it: they name the line of work. */
export const JJ_REVSET = "@ | heads(::@ & bookmarks())";
/** ms: for a look nobody asked for; for a count; before jj is looked for again where it isn't installed. */
const SOON = 5000, LONG = 30_000, ABSENT = 600_000;

/** Windows itself, where there is no `sh`: with WSL, programs run in Linux. @param {string | null} on */
export const onWindows = on => !on && window()?.platform === "windows" && !settings()?.wsl;
// Where Git for Windows puts itself, when Herdr started before it was installed.
const WINDOWS_GITS = () => ["C:\\Program Files\\Git\\cmd\\git.exe", `${home()}\\AppData\\Local\\Programs\\Git\\cmd\\git.exe`];
/** The git that starts, by machine. @type {Map<string, string>} */
const gits = new Map();
/** @param {string | null} on */
export const gitOf = on => gits.get(on ?? "") ?? "git";

/** Rejects when no git starts: not installed, the folder is gone, the machine is away. @param {string[]} args @param {string} cwd @param {string | null} on @param {string[]} [pre] @param {number} [timeout] */
export async function runGit(args, cwd, on, pre = [], timeout = LONG) {
  const known = gits.get(on ?? "");
  /** @type {unknown} */ let error;
  for (const cmd of known ? [known] : ["git", ...(onWindows(on) ? WINDOWS_GITS() : [])]) {
    try {
      const r = await exec(cmd, [...READ, ...pre, ...args], { cwd, on, timeout });
      gits.set(on ?? "", cmd);
      return r;
    } catch (e) { error ??= e; }
  }
  throw error;
}

/* ---------- which repository ---------- */

/** Until when jj isn't looked for, by machine. @type {Map<string, number>} */
const without = new Map();
const line = (/** @type {string} */ text) => text.split(/\r?\n/)[0];
const trimmed = (/** @type {string} */ path) => path.replace(/[\\/]+$/, "");
/** Git writes "C:/x" on Windows. @param {string} path */
const native = path => /^[a-z]:\//i.test(path) ? path.replace(/\//g, "\\") : path;
/** Whether `path` is somewhere below `root`. @param {string} path @param {string} root */
const below = (path, root) => path.startsWith(trimmed(root)) && /^[\\/]./.test(path.slice(trimmed(root).length));

/**
 * The repository a folder is in: jj's workspace, or git's when that begins lower, for jj knows nothing of it. `top`: where it begins,
 * "" without one. `revs`: what git said of it, null when git didn't start. `sure`: jj answered, or isn't there.
 * That jj is missing is believed once git started in the same place: else the folder is gone, or the machine away.
 * @param {string} dir @param {string | null} on @param {number} [wait] @returns {Promise<{ jj: boolean, top: string, revs: string | null, sure: boolean }>}
 */
export async function findRepo(dir, on, wait = SOON) {
  const at = on ?? "", asked = (without.get(at) ?? 0) <= Date.now(), began = Date.now();
  let late = false;
  const [jj, git] = await Promise.all([
    asked ? exec("jj", [...JJ_QUIET, "root"], { cwd: dir, on, timeout: wait }).catch(() => { late = Date.now() - began >= wait; return null; }) : null,
    runGit(["rev-parse", "--show-toplevel", "--absolute-git-dir", "HEAD", "--symbolic-full-name", "HEAD"], dir, on, [], wait).catch(() => null),
  ]);
  const own = jj?.code === 0 ? line(jj.stdout) : "", top = native(line(git?.stdout ?? "")), revs = git?.stdout ?? null;
  if (own && !(top && below(top, own))) return { jj: true, top: own, revs, sure: true };
  const missing = asked && !late && (!jj || jj.code === 127);
  if (missing && git) without.set(at, Date.now() + ABSENT);
  // Any other answer, a broken configuration: there may be a workspace all the same.
  return { jj: false, top, revs, sure: Boolean(git) && (!asked || missing || own !== "" || /no jj repo/i.test(jj?.stderr ?? "")) };
}
/** Where the repository of a folder begins: "" without one, undefined when it can't be said now. Nothing is written. @param {string} dir @param {string | null} on @returns {Promise<string | undefined>} */
export async function topOf(dir, on) {
  const { top, sure } = await findRepo(dir, on);
  return top || (sure ? "" : undefined);
}
/**
 * The folder Files shows for a pane: its space's, or its repository's when that begins lower, or when the pane is out of the
 * folder of the space, or that is only the person's own.
 * @param {string} cwd the pane's @param {string | null | undefined} folder its space's @param {string} home "" on another machine @param {string} top topOf() of `cwd`
 */
export function filesFolder(cwd, folder, home, top) {
  const at = trimmed(folder ?? ""), repo = native(top);
  if (folder && at && at !== home && (trimmed(cwd) === at || below(cwd, at))) return repo && below(repo, at) ? repo : folder;
  // A repository that holds the person's own folder says less than the pane.
  return trimmed(repo) && repo !== home && !below(home, repo) ? repo : cwd;
}

/* ---------- where ---------- */

const LOG = `"{\\"wc\\":" ++ json(current_working_copy) ++ ",\\"id\\":" ++ json(stringify(change_id.shortest(8))) ++ ",\\"at\\":" ++ json(stringify(working_copies)) ++ ",\\"marks\\":[" ++ local_bookmarks.map(|b| json(b.name())).join(",") ++ "]}\\n"`;
const parsed = (/** @type {string} */ text) => text.split("\n").flatMap(line => { try { return line.trim() ? [JSON.parse(line)] : []; } catch { return []; } });

/** From a run of LOG; undefined without `@`. `tree` is "" when two workspaces stand on `@`: jj must be asked which this is. @param {string} text @returns {Where | undefined} */
export function parseLog(text) {
  const commits = parsed(text), wc = commits.find(c => c.wc);
  if (!wc) return undefined;
  const marks = /** @type {string[]} */ ([...new Set(commits.flatMap(c => c.marks))]), at = String(wc.at), name = at.replace(/@$/, "").replace(/^"(.*)"$/, "$1");
  return { vcs: "jj", word: marks.length ? "bookmark" : "change", text: marks.length ? [...marks.slice(0, 2), ...(marks.length > 2 ? ["…"] : [])].join(", ") : `@ ${wc.id}`, tree: at.includes("@ ") ? "" : mainless(name) };
}
const mainless = (/** @type {string} */ name) => name && name !== "default" ? name : null;

/** From `git rev-parse --show-toplevel --absolute-git-dir HEAD --symbolic-full-name HEAD`; null outside a work tree. Before the first commit `text` is "": only symbolic-ref knows the branch. @param {string} text @returns {Where | null} */
export function parseRevs(text) {
  const [top = "", dir = "", oid = "", ref = ""] = text.split(/\r?\n/), born = /^[0-9a-f]{40,64}$/.test(oid), branch = ref.startsWith("refs/heads/");
  if (!dir) return null;
  return { vcs: "git", word: born && !branch ? "detached at" : "branch", text: !born ? "" : branch ? ref.slice(11) : oid.slice(0, 8), tree: /[\\/]worktrees[\\/][^\\/]+$/.test(dir) ? top.replace(/^.*[\\/]/, "") : null };
}

/** Null: no repository there. Undefined: it can't be said now, so what was known holds. @param {string} dir @param {string | null} [on] @returns {Promise<Where | null | undefined>} */
export async function readWhere(dir, on = null) {
  const jj = (/** @type {string[]} */ ...args) => exec("jj", [...JJ_QUIET, ...args], { cwd: dir, on, timeout: SOON }).catch(() => null), repo = await findRepo(dir, on);
  if (repo.jj) {
    // Two operations at once: it answers nothing.
    const r = await jj("log", "--no-graph", "-r", JJ_REVSET, "-T", LOG), where = r?.code === 0 ? parseLog(r.stdout) : undefined;
    if (where?.tree === "") where.tree = mainless(line((await jj("workspace", "list", "-T", `if(current_workspace, name ++ "\\n")`))?.stdout ?? ""));
    return where;
  }
  if (repo.revs === null) return undefined;
  const where = parseRevs(repo.revs);
  if (where && !where.text) where.text = (await runGit(["symbolic-ref", "--short", "-q", "HEAD"], dir, on, [], SOON).catch(() => null))?.stdout.trim() ?? "";
  // jj leaves no branch in git: one that is there is where the folder is, whatever keeps jj from answering.
  return repo.sure || where?.word === "branch" ? where : undefined;
}

/** Its text; `name` is given each name that a person chose, to hide it. @param {Where} where @param {(text: string) => string} [name] */
export const textOf = ({ word, text }, name = text => text) => word === "bookmark" ? text.split(", ").map(mark => mark === "…" ? mark : name(mark)).join(", ") : word === "branch" ? name(text) : text;
/** In words: "bookmark main, workspace fix". @param {Where} where @param {(text: string) => string} [name] */
export const sayWhere = (where, name = text => text) =>
  [`${where.word} ${textOf(where, name).replace(/^@ /, "")}`, where.tree && `${where.vcs === "jj" ? "workspace" : "worktree"} ${name(where.tree)}`].filter(Boolean).join(", ");

/** What was read of each folder of each machine. One read at a time on a machine; two views that ask for a folder share it. */
export class Places {
  /** @param {{ keep?: number, read?: typeof readWhere, now?: () => number }} [o] `keep`: ms before a folder is read again */
  constructor({ keep = 10_000, read = readWhere, now = Date.now } = {}) {
    this.keep = keep; this.read = read; this.now = now;
    /** @type {Map<string, { where: Where | null | undefined, at: number, used: number, busy: Promise<boolean> | null }>} */ this.seen = new Map();
    /** The last read of each machine. @type {Map<string, Promise<unknown>>} */ this.lines = new Map();
  }
  /** Null: no repository. Undefined: not known yet. @param {string | null | undefined} dir @param {string | null} [on] @returns {Where | null | undefined} */
  get(dir, on = null) { return dir ? this.seen.get(`${on ?? ""}\0${dir}`)?.where : null; }

  /** Reads those that are due. True when one of them isn't what it was. @param {Iterable<Place>} places @returns {Promise<boolean>} */
  async refresh(places) {
    const now = this.now(), waits = [];
    for (const { dir, on = null } of places) {
      if (!dir) continue;
      const key = `${on ?? ""}\0${dir}`, one = this.seen.get(key) ?? { where: undefined, at: -Infinity, used: now, busy: null };
      this.seen.set(key, one); one.used = now;
      if (!one.busy && now - one.at >= this.keep) {
        one.busy = (this.lines.get(on ?? "") ?? Promise.resolve()).then(async () => {
          const where = await this.read(dir, on).catch(() => undefined), changed = where !== undefined && JSON.stringify(where) !== JSON.stringify(one.where);
          if (where !== undefined) one.where = where;
          one.at = this.now(); one.busy = null;
          return changed;
        });
        this.lines.set(on ?? "", one.busy);
      }
      if (one.busy) waits.push(one.busy);
    }
    for (const [key, one] of this.seen) if (!one.busy && now - one.used > ABSENT) this.seen.delete(key);
    return (await Promise.all(waits)).some(Boolean);
  }
}
/** The one of this mod. */
export const places = new Places();
/** What to show of a folder. Herdr says at once on which branch git is; jj leaves none, but its folder may lie in someone's git repository. @param {string | null | undefined} dir @param {string | null} on @param {string | null | undefined} branch Herdr's @returns {Where | null | undefined} undefined: not known yet */
export function whereNow(dir, on, branch) {
  const read = places.get(dir, on);
  return !branch || read?.vcs === "jj" ? read : { vcs: "git", word: "branch", text: branch, tree: read?.tree ?? null };
}

/* ---------- how much changed ---------- */

/** Past this many files the rest isn't counted. New files whose lines are: they are read again each time. Characters of paths on one command line. */
const MOST = 20_000, COUNTED = 400, LINE = 100_000;
const TOTAL = [
  `"{\\"files\\":[" ++ self.diff().files().map(|f| json(f.path().display())).join(",") ++ "]"`,
  `",\\"conflicts\\":[" ++ self.conflicted_files().map(|f| json(f.path().display())).join(",") ++ "]"`,
  `",\\"stat\\":[" ++ self.diff().stat().files().map(|f| "[" ++ json(f.path().display()) ++ "," ++ f.lines_added() ++ "," ++ f.lines_removed() ++ "]").join(",") ++ "]}\\n"`,
].join(" ++ ");

/** From a run of TOTAL: its paths are from the folder, so "../x" is outside. @param {string} text @returns {Changes | undefined} */
export function parseTotal(text) {
  const [all] = parsed(text), own = (/** @type {string} */ path) => !/^\.\.[\\/]/.test(path);
  if (!all) return undefined;
  const inside = /** @type {string[]} */ (all.files).filter(own), files = new Set(inside.slice(0, MOST)), total = { files: 0, plus: 0, minus: 0, cut: inside.length > MOST };
  // A conflict `@` inherited and didn't touch isn't in its diff.
  for (const path of all.conflicts) if (own(path)) files.add(path);
  for (const [path, plus, minus] of all.stat) if (files.has(path)) { total.plus += plus; total.minus += minus; }
  return { ...total, files: files.size };
}

/** git status --porcelain=v2 -z --branch: each path, and whether it is new ("?"), gone ("D") or else ("M"). A repository inside this one ends in "/". @param {string} text */
export function parseEntries(text) {
  /** @type {Map<string, "?" | "D" | "M">} */ const files = new Map();
  let old = false, unborn = false, cut = false;
  for (const rec of text.split("\0")) {
    if (old) { old = false; continue; }
    if (rec === "# branch.oid (initial)") unborn = true;
    const path = /^(?:1 (?:\S+ ){7}|2 (?:\S+ ){8}|u (?:\S+ ){9}|\? )([^]+)$/.exec(rec)?.[1];
    if (!path) continue;
    old = rec[0] === "2";
    if (files.size >= MOST) { cut = true; break; }
    // Taken out of the index alone: listed as deleted, and as new.
    if (rec[0] === "?" && files.get(path) === "D") files.set(path, "M");
    else if (!files.has(path)) files.set(path, rec[0] === "?" ? "?" : rec[0] !== "u" && rec.slice(2, 4).includes("D") ? "D" : "M");
  }
  return { files, unborn, cut };
}
/** git diff --numstat -z: the lines of the files that are listed. @param {string} text @param {{ has(path: string): boolean }} files @returns {[number, number]} */
export function parseLines(text, files) {
  const all = text.split("\0");
  let plus = 0, minus = 0;
  for (let i = 0; i < all.length; i++) {
    const m = /^(-|\d+)\t(-|\d+)\t([^]*)$/.exec(all[i]);
    if (!m) continue;
    // A renamed file: no path, then the old one and the new one.
    if (!m[3]) i += 2;
    if (files.has(m[3] || all[i])) { plus += Number(m[1]) || 0; minus += Number(m[2]) || 0; }
  }
  return [plus, minus];
}

/** What to compare with before the first commit: its name depends on the repository's hash. @param {string} dir @param {string | null} on */
export async function emptyTree(dir, on) {
  const r = await runGit(["hash-object", "-t", "tree", onWindows(on) ? "NUL" : "/dev/null"], dir, on).catch(() => null);
  return r?.code === 0 ? r.stdout.trim() : "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
}
/** The lines of new files, which git doesn't count: 0 for a binary one, none for one too large. @param {string[]} rels from `dir` @param {string} dir @param {string | null} on @returns {Promise<Map<string, number>>} */
export async function countLines(rels, dir, on) {
  const files = rels.slice(0, COUNTED).map(rel => `./${rel}`), counts = new Map();
  if (!files.length || onWindows(on)) return counts;
  while (files.join("").length > LINE) files.length = Math.floor(files.length / 2);
  const r = await exec("sh", ["-c", `find "$@" -prune -type f -size -1025k -exec grep -HcI --null '' {} +`, "kanade", ...files], { cwd: dir, on, timeout: LONG }).catch(() => null);
  // "./path" NUL "lines\n", and so on; grep ends with 1 when a file has no line.
  let name = "";
  for (const part of (r?.stdout ?? "").split("\0")) { const end = part.indexOf("\n"); if (name) counts.set(name.slice(2), Number(part.slice(0, end)) || 0); name = name ? part.slice(end + 1) : part; }
  return counts;
}

/** @param {string} dir @param {string | null} on @returns {Promise<Changes | null>} */
async function gitChanges(dir, on) {
  const git = (/** @type {string[]} */ ...args) => runGit(args, dir, on), at = await git("rev-parse", "--show-prefix");
  if (at.code !== 0) return null;
  const prefix = at.stdout.replace(/\r?\n$/, ""), status = (/** @type {string} */ untracked) => git("status", "--porcelain=v2", "-z", "--branch", "--find-renames", `--untracked-files=${untracked}`, "--ignored=no", "--", ".");
  const numstat = (/** @type {string} */ from) => git("diff", from, "--numstat", "-z", "--find-renames", "--", ".").catch(() => null);
  // Too long an answer rejects (someone's node_modules that nothing ignores): then new folders come as one.
  const [r, head] = await Promise.all([status("all").catch(() => status("normal")).catch(() => null), numstat("HEAD")]);
  if (r?.code !== 0) return null;
  const { files, unborn, cut } = parseEntries(r.stdout), lines = unborn ? await numstat(await emptyTree(dir, on)) : head;
  const [plus, minus] = lines?.code === 0 ? parseLines(lines.stdout, files) : [0, 0];
  const fresh = await countLines([...files].flatMap(([path, how]) => how === "?" && !path.endsWith("/") ? [path.slice(prefix.length)] : []), dir, on);
  return { files: files.size, plus: [...fresh.values()].reduce((a, b) => a + b, plus), minus, cut };
}

/**
 * What changed in a folder and below, as Files counts it; null without a repository, or when it can't be said. With jj this
 * takes a snapshot, as Files and `jj status` do: only for someone who asked. `quiet`: without, so as of jj's last command.
 * @param {string} dir @param {string | null} [on] @param {{ quiet?: boolean }} [o] @returns {Promise<Changes | null>}
 */
export async function readChanges(dir, on = null, { quiet = false } = {}) {
  const jj = (/** @type {string[]} */ how) => exec("jj", [...how, "log", "--no-graph", "-r", "@", "-T", TOTAL], { cwd: dir, on, timeout: LONG }).catch(() => null), repo = await findRepo(dir, on, LONG);
  if (!repo.jj) return repo.sure ? gitChanges(dir, on).catch(() => null) : null;
  let r = await jj(quiet ? JJ_QUIET : JJ_PLAIN);
  // A copy that another workspace left stale takes no snapshot: it is read as it was.
  if (!quiet && r?.code !== 0) r = await jj(JJ_QUIET);
  return r?.code === 0 ? parseTotal(r.stdout) ?? null : null;
}

/** "+104 −14". @param {number} plus @param {number} minus */
export const linesText = (plus, minus) => [plus && `+${plus}`, minus && `−${minus}`].filter(Boolean).join(" ");
/** "3 files +104 −14", "no changes", or "" when nothing is known. @param {Changes | null} changes */
export const changesText = changes => !changes ? "" : !changes.files ? "no changes"
  : `${changes.cut ? `${changes.files}+ files` : `${changes.files} file${changes.files === 1 ? "" : "s"}`} ${linesText(changes.plus, changes.minus)}`.trim();
