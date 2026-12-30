// The repository of a folder, read-only: from jj in a jj workspace, else from git (findRepo() of lib/repo.js says which).
//
// From kumi-files: git.js is Herdr Roundup's (Apache-2.0), adapted from cybertron288/herdr-mods `filetree` (MIT, (c) 2026
// cybertron288), a port of claude-code-filetree (MIT, (c) 2026 Kurt Buhler); jj.js is the author's own (MIT). Changed: one
// file, renames, every untracked file with its lines, a repository without a commit; how git and jj are run is now lib/repo.js.
// See licenses/.
import { exec } from "herdr";
import { JJ_TEMPLATE, addLines, emptyState, parseForced, parseIgnored, parseJj, parseNumstat, parseStatus } from "./parse.js";
import { relTo } from "./paths.js";
import { JJ_PLAIN, JJ_QUIET, JJ_REVSET, countLines, emptyTree, findRepo, runGit } from "./repo.js";

/** @typedef {import("./parse.js").State} State @typedef {import("./parse.js").Rest} Rest */
/** Where a repository is, from an earlier read: `rev-parse` runs once for each folder. @typedef {{ jj: boolean, top: string, prefix: string, pre: string[] }} Base */

/** ms */
const LONG = 30_000;

/** @param {(args: string[]) => Promise<import("herdr").ExecResult>} git @param {State} state @param {Rest} rest */
async function readIgnored(git, state, rest) {
  const [ignored, forced, root] = await Promise.all([
    git(["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory", "--", "."]).catch(() => null),
    git(["ls-files", "-z", "--cached", "--ignored", "--exclude-standard", "--", "."]).catch(() => null),
    git(["--no-literal-pathspecs", "check-ignore", "-q", "--no-index", "--", "./"]).catch(() => null),
  ]);
  state.rootIgnored = root?.code === 0;
  if (!state.rootIgnored && ignored?.code === 0) await parseIgnored(ignored.stdout, state, rest);
  if (forced?.code === 0) await parseForced(forced.stdout, state, rest);
}

/** @param {string} root @param {string | null} on @param {Base | null} base @param {Rest} rest @returns {Promise<State>} */
async function readGit(root, on, base, rest) {
  const git = (/** @type {string[]} */ args) => runGit(args, root, on), state = emptyState(true);
  let where = base;
  if (!where) {
    const r = await git(["rev-parse", "--show-toplevel", "--show-prefix"]).catch(() => null);
    // Outside a repository git ends with 128; without git (or without the folder) there is none to speak of either.
    if (r?.code !== 0) { state.failed = Boolean(r && r.code !== 128 && r.code !== 127); return state; }
    // Only the ends of lines go: a folder's name may begin or end with a space.
    const [top, prefix = ""] = r.stdout.split(/\r?\n/);
    where = { jj: false, top, prefix, pre: [] };
  }
  Object.assign(state, where, { repo: true });
  const status = (/** @type {string} */ untracked) => git(["status", "--porcelain=v2", "-z", "--branch", "--find-renames", `--untracked-files=${untracked}`, "--ignored=no", "--", "."]);
  const numstat = (/** @type {string} */ from) => git(["diff", from, "--numstat", "-z", "--find-renames", "--", "."]).catch(() => null);
  // Too long an answer rejects (someone's node_modules that nothing ignores): then untracked folders come as one.
  const [r, lines] = await Promise.all([status("all").catch(() => status("normal")).catch(() => null), numstat("HEAD"), readIgnored(git, state, rest)]);
  const outside = r?.code === 0 ? await parseStatus(r.stdout, state, rest) : 1;
  if (outside && base) return readGit(root, on, null, rest);
  if (r?.code !== 0) { state.failed = true; return state; }
  const against = state.unborn ? await numstat(await emptyTree(root, on)) : lines;
  if (against?.code === 0) await parseNumstat(against.stdout, state, rest);
  // Git doesn't count the lines of what it doesn't track.
  const fresh = [...state.files].flatMap(([rel, letter]) => letter === "?" && !state.folders.has(rel) ? [rel] : []);
  for (const [rel, n] of await countLines(fresh, root, on)) if (n) addLines(state, rel, n, 0);
  return state;
}

/* ---------- jj ---------- */

const first = (/** @type {import("herdr").ExecResult | null} */ r) => r?.code === 0 ? r.stdout.split(/\r?\n/)[0] : "";

/** The jj workspace of a folder, and the git repository it keeps its commits in: git still says what is ignored (jj reads the same .gitignore and lists nothing). @param {string} root @param {string | null} on @returns {Promise<Base | null>} */
async function findJj(root, on) {
  const { jj, top } = await findRepo(root, on, LONG);
  if (!jj) return null;
  // Not JJ_QUIET: at two operations that diverged it answers nothing, and the log read next merges them anyway.
  const store = first(await exec("jj", [...JJ_PLAIN, "--ignore-working-copy", "git", "root"], { cwd: root, on }).catch(() => null)), pre = store ? [`--git-dir=${store}`, `--work-tree=${top}`] : [];
  const asked = pre.length ? await runGit(["rev-parse", "--show-prefix"], root, on, pre).catch(() => null) : null, below = relTo(top, root);
  return { jj: true, top, pre, prefix: asked?.code === 0 ? first(asked) : below ? `${below}/` : "" };
}

/** Null when jj can't answer here. @param {string} root @param {string | null} on @param {Base} where @param {Rest} rest */
async function readJj(root, on, where, rest) {
  const state = Object.assign(emptyState(true), where, { repo: true }), args = ["log", "--no-graph", "-r", JJ_REVSET, "-T", JJ_TEMPLATE];
  // This takes a snapshot of the working copy, as `jj status` does: jj wouldn't see an edit before its next command. A copy
  // another workspace left stale can't: it is read as it was.
  const log = async () => {
    const r = await exec("jj", [...JJ_PLAIN, ...args], { cwd: root, on }).catch(() => null);
    return r?.code === 0 ? r : exec("jj", [...JJ_QUIET, ...args], { cwd: root, on }).catch(() => null);
  };
  const [r] = await Promise.all([log(), where.pre.length ? readIgnored(args => runGit(args, root, on, where.pre), state, rest) : null]);
  return r?.code === 0 && await parseJj(r.stdout, state, rest) ? state : null;
}

/**
 * All that the repository of `root` says of it.
 * @param {string} root @param {string | null} on @param {Base | null} base @param {Rest} rest @returns {Promise<State>}
 */
export async function readState(root, on, base, rest) {
  if (base && !base.jj) return readGit(root, on, base, rest);
  const where = base ?? await findJj(root, on), state = where && await readJj(root, on, where, rest);
  if (state) return state;
  // What an earlier read found is gone: look again before asking git.
  return base ? readState(root, on, null, rest) : readGit(root, on, null, rest);
}
/** To give back to the next readState(). @param {State} s @returns {Base | null} */
export const baseOf = s => s.repo && !s.failed ? { jj: s.jj, top: s.top, prefix: s.prefix, pre: s.pre } : null;
