// The files of the folder shown, all but what git ignores: from jj, else from git, else by a walk that stops. In one question,
// on any machine, since the answer of a far one takes a while.
//
// The two questions of a project too large (what was typed is asked there, names first) are from `ops.js` of Herdr Power Tools
// (packages/go-to-file, Apache-2.0), by way of kumi-go-to-file. Changed: jj, git and find in place of ripgrep. See licenses/.
import { exec } from "herdr";
import { MOST, indexOf, pattern } from "./match.js";
import { JJ_QUIET, READ, findRepo, onWindows, runGit } from "./repo.js";

/** `root`: where the paths are from. `cut`: there are more. `vcs`: "" outside a repository. @typedef {{ root: string, vcs: string, cut: boolean, ix: import("./match.js").Index }} Listing */
/** `other`: the folder of the pane in front, when it is another one: for a space made above several repositories. @typedef {{ root: string, other: string | null, on: string | null }} Place */

/** ms; the most an answer may hold, in bytes: a far machine sends it in one piece, and everything else waits behind it. */
const TIMEOUT = 15_000, BYTES = 4_000_000, FAR = 400_000;
/** How deep to look, and how many files are asked for once something is typed. */
const DEEP = 8, ASKED = 2000;

// $1: the most lines, $2: the most bytes, $3: the longest word typed, $4: the other folder. The rest: a pattern for each word.
// It says "jj", "git" or "", then "other" when it went there, then a file a line and an empty line: without it, it was cut.
// A git repository inside a jj workspace is read as itself, as in lib/repo.js.
// jj knows the files of its last command: git, with jj's own store, adds those that came since and that nothing ignores.
// "Gone" files are still in git's index. A name with a line break, and a repository inside this one, are left out.
const LIST = `n=$1; c=$2; w=$3; o=$4; shift 4
jj() { command jj ${JJ_QUIET.join(" ")} "$@" 2>/dev/null; }
git() { command git ${READ.join(" ")} "$@" 2>/dev/null; }
which() { g=$(git rev-parse --show-toplevel); if top=$(jj root); then v=jj; case $g in "\${top%/}"/?*) v=git ;; esac; elif [ -n "$g" ]; then v=git; else v=; fi; }
which; at=; if [ -z "$v" ] && [ -n "$o" ]; then here=$PWD; if cd "$o" 2>/dev/null; then which; if [ -n "$v" ]; then at=other; else cd "$here" || exit 1; fi; fi; fi
lines() { tr '\\n\\0' '\\001\\n'; }
all() { case $v in
  jj) jj file list -T 'path.display() ++ "\\0"' . | lines | sed 's/^/+/'
    if s=$(jj git root); then git --git-dir="$s" --work-tree="$top" ls-files -z --others --exclude=.jj --exclude-standard | lines | sed 's/^/+/'; fi ;;
  git) git ls-files -z --deleted | lines | sed 's/^/-/'; git ls-files -z --cached --others --exclude-standard | lines | sed 's/^/+/' ;;
  *) find . -maxdepth ${DEEP} \\( -name .git -o -name .jj -o -name node_modules -o -name .cache \\) -prune -o -type f -print0 2>/dev/null | lines | sed 's/^\\.\\//+/' | head -n "$((n * 4))" ;;
esac; }
own() { LC_ALL=C awk '/\\001/ || /\\/$/ { next } { p = substr($0, 2) } /^-/ { gone[p]; next } !(p in gone) { print p }'; }
narrow() { if [ $# -eq 0 ]; then cat; else p=$1; shift; grep -i -e "$p" | narrow "$@"; fi; }
take() { if [ -z "$w" ]; then cat; else W=$w awk -v n="$n" 'BEGIN { w = ENVIRON["W"] } index(tolower($0), w) { print; if (++k >= n) exit; next } s < n { spare[++s] = $0 } END { for (i = 1; i <= s && k + i <= n; i++) print spare[i] }'; fi; }
{ printf '%s\\n%s\\n' "$v" "$at"; all | own | LC_ALL=C sort -u | narrow "$@" | take | head -n "$n"; echo; } | head -c "$c"`;

/** From a run of LIST. @param {string} out @param {Place} place @param {number} most @returns {Listing} */
export function readList(out, place, most) {
  const first = out.indexOf("\n"), second = out.indexOf("\n", first + 1);
  if (first < 0 || second < 0) return { root: place.root, vcs: "", cut: false, ix: indexOf("") };
  // Without the empty line at its end, the last one may be half a name.
  const whole = out.endsWith("\n\n") || out.length === second + 2, last = out.lastIndexOf("\n");
  let text = out.slice(second + 1, whole ? out.length - 2 : last), cut = !whole;
  // One more than the most was asked for.
  for (let k = -1, n = 0; n < most; n++) { k = text.indexOf("\n", k + 1); if (k < 0) break; if (n === most - 1) { text = text.slice(0, k); cut = true; } }
  return { root: out.slice(first + 1, second) === "other" && place.other ? place.other : place.root, vcs: out.slice(0, first), cut, ix: indexOf(text) };
}

/** Windows itself has no `sh`: the programs, one after the other. @param {Place} place @returns {Promise<Listing>} */
async function windows({ root }) {
  const { jj: own } = await findRepo(root, null, TIMEOUT), jj = own ? await exec("jj", [...JJ_QUIET, "file", "list", "."], { cwd: root, timeout: TIMEOUT }).catch(() => null) : null;
  const git = jj?.code === 0 ? null : await runGit(["ls-files", "--cached", "--others", "--exclude-standard"], root, null, [], TIMEOUT).catch(() => null);
  const r = jj?.code === 0 ? jj : git?.code === 0 ? git : await exec("rg", ["--files", "--hidden", "--max-depth", String(DEEP), "--glob", "!.git", "--glob", "!.jj"], { cwd: root, timeout: TIMEOUT });
  const all = [...new Set(r.stdout.split(/\r?\n/).filter(Boolean).map(path => path.replace(/\\/g, "/")))].sort();
  return { root, vcs: r === jj ? "jj" : r === git ? "git" : "", cut: all.length > MOST, ix: indexOf(all.slice(0, MOST).join("\n")) };
}

/**
 * With `terms`, only the files that hold them all: for a project with more than MOST. Rejects when the machine doesn't answer.
 * @param {Place} place @param {string[]} [terms] @returns {Promise<Listing>}
 */
export async function listFiles(place, terms = []) {
  const { root, other, on } = place, most = terms.length ? ASKED : MOST;
  if (onWindows(on)) return windows(place);
  const word = terms.reduce((a, b) => b.length > a.length ? b : a, "");
  const r = await exec("sh", ["-c", LIST, "kanade-go", String(most + 1), String(on ? FAR : BYTES), word, other ?? "", ...terms.map(pattern)], { cwd: root, on, timeout: TIMEOUT });
  if (r.code !== 0) throw new Error(r.stderr.trim() || "the folder can’t be read");
  return readList(r.stdout, place, most);
}

