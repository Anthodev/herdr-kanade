// What is asked of a machine, in one go: who runs there, what Pi's extension wrote, the folders of Claude Code's and OMP's
// sub-agents. Everything comes back as lines whose first letter says what they are. Only reads.
import { exec } from "herdr";
import { privateDump } from "./words.js";

/** `pid (name) S ppid … utime stime … start …`: the name may hold spaces and brackets. */
const STAT = String.raw`s/^\([0-9]*\) (\(.*\)) \([A-Za-z]\) \([0-9]*\)\( -*[0-9]*\)\{9\} \([0-9]*\) \([0-9]*\)\( -*[0-9]*\)\{6\} \([0-9]*\) .*/`;
/** GNU's stat takes -c, that of macOS -f. */
const TOOLS = `LC_ALL=C; export LC_ALL
if stat -c %Y / >/dev/null 2>&1; then f=-c w='%Y %n' z='%s %i'; else f=-f w='%m %N' z='%z %i'; fi
`;
export const DIR = ".cache/herdr-kanade/context/pi";
/** Bytes of Pi's file past which it isn't one. */
export const HUGE = 1 << 20;

// $1 and $2: whether Claude Code and OMP run there. Then the terminals of Pi.
//   A now   B boot ticks/s   P pid ppid state user system start name   (ps: Q pid ppid state start(5 words) time name)
//   T terminal json   C pid folder   O pid folder   S mtime path   U path: not finished   M path:"field":"text"   X path: ended
const LOOK = `${TOOLS}c=\${CLAUDE_CONFIG_DIR:-$HOME/.claude} m=$HOME/.omp/agent claude=$1 omp=$2
shift 2
echo "A $(date +%s)"
if [ -r /proc/self/stat ]; then
  echo "B $(sed -n 's/^btime //p' /proc/stat) $(getconf CLK_TCK)"
  cat /proc/[0-9]*/stat 2>/dev/null | sed -n '${STAT}P \\1 \\4 \\3 \\6 \\7 \\9 \\2/p'
else ps -A -ww -o pid=,ppid=,state=,lstart=,time=,comm= | sed 's/^ */Q /'; fi
for t; do
  [ -f "$HOME/${DIR}/$t.json" ] && [ ! -L "$HOME/${DIR}/$t.json" ] && { printf 'T %s ' "$t"; head -c ${HUGE + 1} "$HOME/${DIR}/$t.json" | tr -d '\\r\\n'; echo; }
done
echo "A $(date +%s)"
if [ "$claude" = 1 ]; then for j in "$c"/sessions/*.json; do
  p=\${j##*/}; p=\${p%.json}
  case $p in ''|*[!0-9]*) continue;; esac
  kill -0 "$p" 2>/dev/null || continue
  id=$(head -c 8192 "$j" | tr -d '\\r\\n' | sed -n 's/.*"sessionId" *: *"\\([0-9A-Za-z-]*\\)".*/\\1/p')
  [ -n "$id" ] || continue
  for d in "$c"/projects/*/"$id"/subagents; do
    [ -d "$d" ] || continue
    echo "C $p $d"
    find "$d" -maxdepth 1 -type f -name 'agent-*' -mmin -21 -exec stat "$f" "$w" {} + | sed 's/^/S /'
    u=$(find "$d" -maxdepth 1 -type f -name 'agent-*.meta.json' -exec grep -a -L '"finished" *: *true' {} + | head -n 300)
    [ -n "$u" ] || continue
    printf '%s\\n' "$u" | tr '\\n' '\\0' | xargs -0 grep -a -s -H -o -E '"(description|agentType)" *: *"([^"\\\\]|\\\\.){0,600}"' | sed 's/^/M /'
  done
done; fi
if [ "$omp" = 1 ]; then for p in $(ps -A -o pid=,comm= | awk '$2 ~ /(^|\\/)omp$/ { print $1 }'); do
  o=$({ ls -l "/proc/$p/fd" 2>/dev/null | sed -n 's/^.* -> //p'; [ -d /proc/self ] || lsof -a -p "$p" -Fn 2>/dev/null | sed -n 's/^n//p'; } | grep '^/.*[.]jsonl$' | sort -u |
    while IFS= read -r x; do y=\${x#"$m"/sessions/*/}; [ "$y" != "$x" ] && case $y in */*) ;; *) echo "$x";; esac; done)
  [ -n "$o" ] && [ "$(printf '%s\\n' "$o" | wc -l)" -eq 1 ] || continue
  d=\${o%.jsonl}
  [ -d "$d" ] || continue
  echo "O $p $d"
  find "$d" -maxdepth 1 -type f \\( -name '*.jsonl' -o -name '*.md' \\) -mmin -21 -exec stat "$f" "$w" {} + | sed 's/^/S /'
  find "$d" -maxdepth 1 -type f -name '*.jsonl' ! -name changes.jsonl -mmin -21 | while IFS= read -r x; do tail -c 400 "$x" | grep -q '"session_exit"' && echo "X $x"; done
done; fi
true`;

// Of a child that runs Pi: how pi-jar named it, its folder, what the extension says of it; then the conversations of pi-jar.
//   E pid NAME=value   W pid folder   J pid json   F mtime path<tab>first line
//   I pid pi   D pid session-dir (empty if ambiguous, in-memory or an explicit session)   V pid birth   A time of probe
// Keep argv on the machine. Only send the entry point verdict and a pi-jar folder.
const BIRTH = `birth() {
  if [ -r /proc/self/stat ]; then sed -n '${STAT}\\9/p' "/proc/$1/stat" 2>/dev/null
  else ps -p "$1" -o lstart= | sed 's/^ *//;s/  */ /g'; fi
}
`;
const ABOUT = `${TOOLS}${BIRTH}fallback=no
for p; do
  if [ -r /proc/self/stat ]; then
    { tr '\\0' '\\n' <"/proc/$p/environ" | grep -a -E '^PI_JAR_(SUBAGENT_NAME|WORKTREE_ROOT)=.' | sed "s/^/E $p /"; } 2>/dev/null
    cwd=$(readlink "/proc/$p/cwd" 2>/dev/null)
    argv() { head -c 65536 "/proc/$p/cmdline" 2>/dev/null; }
    sep='\\0'
  else
    cwd=$(lsof -a -p "$p" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
    argv() { ps -ww -p "$p" -o args= 2>/dev/null | tr ' ' '\\n'; }
    sep='\\n'
  fi
  printf 'W %s %s\\n' "$p" "$cwd"
  info=$(argv | awk -v RS="$sep" -v p="$p" '
    NR <= 2 && /(^|\\/)(pi|pi-coding-agent\\/dist\\/cli\\.js)$/ { pi=1 }
    $0 == "--" || $0 == "--prompt" || $0 == "-p" { stop=1 }
    $0 == "--no-session" || /^--session(-id)?(=|$)/ { explicit=1 }
    $0 == "--session-dir" || /^--session-dir=/ { n++; if (!stop && $0 == "--session-dir") pos=NR+1 }
    NR == pos && /^\\/([^[:cntrl:]]*\\/)?pi-jar-(scout|fork)-[a-zA-Z0-9_-]+\\/?$/ && !/(^|\\/)\\.\\.\\// { dir=$0 }
    END { if (pi) print "I", p, "pi"; if (explicit || n) print "D", p, (pi && !explicit && n == 1 ? dir : "") }')
  printf '%s\\n' "$info"
  dir=$(printf '%s\\n' "$info" | sed -n "s|^D $p /|/|p")
  case "$info" in *"D $p "*) ;; *) fallback=yes;; esac
  if [ -n "$dir" ] && [ ! -L "\${dir%/}" ]; then
    for x in "\${dir%/}"/*.jsonl; do
      [ -f "$x" ] && [ ! -L "$x" ] && printf 'F %s\\t{}\\n' "$(stat "$f" "$w" "$x")"
    done
  fi
  j="$HOME/${DIR}/proc-$p.json"
  [ -f "$j" ] && [ ! -L "$j" ] && { printf 'J %s ' "$p"; head -c 65536 "$j" | tr -d '\\r\\n'; echo; }
  printf 'V %s %s\\n' "$p" "$(birth "$p")"
done
echo "A $(date +%s)"
[ "$fallback" = yes ] || exit 0
for b in "\${TMPDIR:-/tmp}" /tmp; do for x in "\${b%/}"/pi-jar-scout-*/*.jsonl "\${b%/}"/pi-jar-fork-*/*.jsonl; do
  [ -f "$x" ] && [ ! -L "$x" ] && [ ! -L "\${x%/*}" ] || continue
  printf 'F %s\\t%s\\n' "$(stat "$f" "$w" "$x")" "$(head -c 8192 "$x" | head -n 1)"
done; done
true`;

// $1 file, $2 from which byte, $3 its inode then, $4 how much at most. Says: size, inode, whether it starts again, from where, bytes of
// the line being written; then the whole lines.
const TAIL = `${TOOLS}${BIRTH}[ -e "$1" ] || exit 44
if [ -n "$5" ]; then
  [ "$1" = "$HOME/${DIR}/proc-$5.jsonl" ] && [ ! -L "$1" ] && [ "$6" = "$(birth "$5")" ] || exit 45
fi
[ -f "$1" ] && [ -r "$1" ] || exit 45
set -- "$1" "$2" "$3" "$4" $(stat -L "$f" "$z" "$1")
a=$2 new=0 rest=0
if [ "$6" != "$3" ] || [ "$5" -lt "$a" ] || [ $(($5 - a)) -gt "$4" ]; then new=1 a=0; [ "$5" -gt "$4" ] && a=$(($5 - $4)); fi
n=$(($5 - a))
part() { tail -c "+$((a + 1))" "$1" | head -c "$n"; }
[ "$n" -gt 0 ] && [ "$(part "$1" | tail -c 1 | wc -l)" -eq 0 ] && rest=$(($(part "$1" | tail -n 1 | wc -c)))
echo "$5 $6 $new $a $rest"
n=$((n - rest))
[ "$n" -gt 0 ] && part "$1"
true`;

const sh = (/** @type {string} */ script, /** @type {(string | number)[]} */ args, /** @type {string | null} */ on, timeout = 8000) => exec("sh", ["-c", script, "sh", ...args.map(String)], { on, timeout });

/** @param {string | null} on @param {{ claude: boolean, omp: boolean, pi: string[] }} o `pi`: the terminals it runs in */
export async function look(on, { claude, omp, pi }) {
  const { code, stdout } = await sh(LOOK, [claude ? 1 : 0, omp ? 1 : 0, ...pi], on);
  if (code !== 0 || !stdout.startsWith("A ")) throw new Error("no answer");
  return stdout;
}
/** @param {string | null} on @param {number[]} pids */
export const about = async (on, pids) => (await sh(ABOUT, pids, on)).stdout;

/** @typedef {{ missing: true } | { missing: false, size: number, inode: string, again: boolean, from: number, next: number, text: string }} Piece */
/** What was added to a file. Rejects when it can’t be read. @param {string | null} on @param {string} path @param {{ from: number, inode: string, most: number, birth?: string }} o @returns {Promise<Piece>} */
export async function readTail(on, path, { from, inode, most, birth }) {
  if (!/^\/[^/\\]/.test(path)) throw new Error("Not a local POSIX path.");
  const pid = privateDump(path) ? /proc-(\d+)\.jsonl$/.exec(path)?.[1] : "";
  if (pid && !birth) throw new Error("Missing process identity.");
  const { code, stdout } = await sh(TAIL, [path, from, inode || "-", most, pid ?? "", birth ?? ""], on);
  if (code === 44) return { missing: true };
  const end = stdout.indexOf("\n"), said = /^(\d+) (\d+) ([01]) (\d+) (\d+)$/.exec(stdout.slice(0, end));
  if (code !== 0 || !said) throw new Error("It can’t be read.");
  const [, size, node, again, start, rest] = said;
  return { missing: false, size: Number(size), inode: node, again: again === "1", from: Number(start), next: Number(size) - Number(rest), text: stdout.slice(end + 1) };
}
