// Giving up what changed in a file, and taking that back. The file as it is goes in a folder first, is compared there, and only
// then does git or jj put the committed one back. Undo brings the very same bytes, the mode, the date, and git's index too. If
// the file changed in between, Undo touches nothing: it says where the copy is. Copies stay 30 days.
import { appHome, exec } from "herdr";
import { JJ_PLAIN, READ, gitOf, onWindows } from "./repo.js";

/** What Undo needs, in shared `kanade.files.undo`: the mod may start again in between. `paths`: from `top`; the old one too for a renamed file. @typedef {{ v: 1, id: string, at: number, on: string | null, top: string, jj: boolean, paths: string[] }} Given */
export const GIVEN = "kanade.files.undo";
const DAYS = 30, LONG = 600_000;

// $1: the folder of the copies ("" on another machine: its own state folder), $2: this one's name, $3: git or jj, $4: how many
// paths, the paths, then the command that starts git or jj. Runs at the top of the repository.
const SHARED = `umask 077
base=$1; [ -n "$base" ] || base=\${XDG_STATE_HOME:-$HOME/.local/state}/kanade/files
b=$base/$2 how=$3 count=$4; shift 4
there() { [ -e "$1" ] || [ -L "$1" ]; }
same() {
  if [ -L "$1" ] || [ -L "$2" ]; then [ -L "$1" ] && [ -L "$2" ] && [ "$(readlink "$1"; echo .)" = "$(readlink "$2"; echo .)" ]; return; fi
  if [ -f "$1" ] && [ -f "$2" ]; then cmp -s "$1" "$2"; return; fi
  ! there "$1" && ! there "$2"
}
back() {
  if there "$2"; then
    case $1 in */*) mkdir -p "\${1%/*}" || return 1; t=\${1%/*}/.kanade-$$;; *) t=./.kanade-$$;; esac
    cp -pPR "$2" "$t" && { [ ! -L "$1" ] || rm -f "$1"; } && mv -f "$t" "$1" || { rm -f "$t"; return 1; }
  else rm -f "$1"; fi
  same "$1" "$2"
}`;
export const GIVE_UP = `${SHARED}
mkdir -p "$b" || exit 10
p1=$1 p2=; shift; [ "$count" = 2 ] && { p2=$1; shift; }
save() {
  if [ -L "./$1" ] || [ -f "./$1" ]; then cp -pPR "./$1" "$b/$2.before" && same "./$1" "$b/$2.before" || exit 10
  elif [ -e "./$1" ]; then exit 11; fi
  printf '%s\\n' "$1" >"$b/$2.path" || exit 10
}
save "$p1" 1; [ -z "$p2" ] || save "$p2" 2
undo() { back "./$p1" "$b/1.before"; [ -z "$p2" ] || back "./$p2" "$b/2.before"; }
if [ "$how" = jj ]; then "$@" >/dev/null || { undo; exit 12; }
else
  "$@" ls-files -s -z -- "$p1" \${p2:+"$p2"} >"$b/index" || exit 10
  one() {
    if "$@" rev-parse -q --verify HEAD >/dev/null; then known=$("$@" ls-tree --name-only HEAD -- "$p") || return 1; else known=; fi
    if [ -n "$known" ]; then "$@" restore --source=HEAD --staged --worktree -- "$p"
    else "$@" rm -q -f --cached --ignore-unmatch -- "$p" && rm -f "./$p"; fi
  }
  p=$p1; one "$@" || { undo; exit 12; }
  [ -z "$p2" ] || { p=$p2; one "$@" || { undo; exit 12; }; }
fi
keep() { if there "./$1"; then cp -pPR "./$1" "$b/$2.after"; fi; }
keep "$p1" 1; [ -z "$p2" ] || keep "$p2" 2
case $base in */kanade/files) find "$base" -mindepth 1 -maxdepth 1 -type d -mtime +${DAYS} -exec rm -rf {} + 2>/dev/null;; esac
printf %s "$b"`;
export const TAKE_BACK = `${SHARED}
printf %s "$b"; [ -d "$b" ] || exit 14
p1=$1 p2=; shift; [ "$count" = 2 ] && { p2=$1; shift; }
same "./$p1" "$b/1.after" || exit 13; [ -z "$p2" ] || same "./$p2" "$b/2.after" || exit 13
back "./$p1" "$b/1.before" || exit 10; [ -z "$p2" ] || back "./$p2" "$b/2.before" || exit 10
[ "$how" = jj ] && exit 0
"$@" update-index --force-remove -- "$p1" \${p2:+"$p2"} && "$@" update-index -z --index-info <"$b/index" || exit 12`;

/** Where this computer's copies go; another machine has its own place. @param {string | null} on */
const store = on => on ? "" : `${appHome()}/kanade/files`;
const why = (/** @type {number} */ code, /** @type {string} */ said) => ({
  10: "It couldn’t be copied first, so nothing was changed.", 11: "It isn’t a file.", 12: `Nothing was changed. ${said.trim().split("\n")[0].slice(0, 160)}`.trim(),
})[code] ?? "It didn’t work.";

/** A path as a jj fileset, from the top of the repository. @param {string} path */
export const fileset = path => `root-file:"${path.replace(/["\\]/g, "\\$&").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t")}"`;

/** Whether a file's changes can be given up here. Not a conflict (which side?), not a repository inside this one. @param {import("./parse.js").State} state @param {string} rel @param {string | null} on */
export const canDiscard = (state, rel, on) => state.files.has(rel) && state.files.get(rel) !== "U" && !state.folders.has(rel) && !onWindows(on);

/** Gives up what changed in a file. Rejects, with nothing changed, in words for a person. @param {import("./parse.js").State} state @param {string} rel @param {string | null} on @returns {Promise<Given>} */
export async function giveUp(state, rel, on) {
  const { top, jj } = state, from = state.from.get(rel), paths = [state.prefix + rel, ...(from ? [from] : [])], id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const tool = jj ? ["jj", ...JJ_PLAIN, "restore", "--", ...paths.map(fileset)] : [gitOf(on), ...READ];
  const r = await exec("sh", ["-c", GIVE_UP, "kanade-files", store(on), id, jj ? "jj" : "git", String(paths.length), ...paths, ...tool], { cwd: top, on, timeout: LONG });
  if (r.code !== 0) throw new Error(why(r.code, r.stderr));
  return { v: 1, id, at: Date.now(), on, top, jj, paths };
}

/** Takes it back. Rejects with nothing lost: the copy stays. @param {Given} given */
export async function takeBack({ id, on, top, jj, paths }) {
  const r = await exec("sh", ["-c", TAKE_BACK, "kanade-files", store(on), id, jj ? "jj" : "git", String(paths.length), ...paths, gitOf(on), ...READ], { cwd: top, on, timeout: LONG });
  if (r.code === 0) return;
  const kept = r.stdout ? ` What you gave up is in ${r.stdout}` : "";
  throw new Error(r.code === 12 ? "The file is back, but not what git had staged." : r.code === 13 ? `It changed since.${kept}` : r.code === 14 ? "The copy isn’t there any more." : `It couldn’t be put back.${kept}`);
}
