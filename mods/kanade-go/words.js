// The lines of files that hold what was typed: by ripgrep, else by git, which can look outside of a repository too. Another
// letter typed ends the search under way: Herdr can't, so its number is kept in a file while it runs.
//
// The way to end a search, and the cut of a line around what was found, are from `ops.js` and `search.js` of Herdr Power Tools
// (packages/project-search, https://github.com/stefanoginella/herdr-powertools at 4201bca, Copyright 2026 Stefano Ginella,
// Apache-2.0), by way of kumi-project-search. Changed: ripgrep's plain answer, no regular expression, no replacing, git in its
// place, no `pkill`. See licenses/.
import { exec } from "herdr";
import { onWindows } from "./repo.js";

/** `from`, `to`: where what was typed is in `text`. @typedef {{ path: string, line: number, text: string, from: number, to: number }} Line */

const TIMEOUT = 20_000, BYTES = 400_000;
/** The most lines read, and of one file. */
const MOST = 200, PER_FILE = 4;
/** What is shown before what was found, and in all. */
const BEFORE = 28, LONG = 200;

/** Less would be found everywhere. @param {string} text */
export const enough = text => text.length > 1;

/** ripgrep's own arguments: what was typed is only ever one of them. `--no-require-git`: a jj repository has a .gitignore and no .git. @param {string} text */
const rg = text => ["--null", "--line-number", "--column", "--no-heading", "--color", "never", "--no-messages", "--no-require-git", "--hidden", "--glob", "!.git", "--glob", "!.jj", "--ignore-case", "--fixed-strings",
  "--max-count", String(PER_FILE), "--max-filesize", "2M", "--max-columns", "2000", "--max-columns-preview", "--regexp", text, "--", "./"];

// $1: names the file that keeps the number of the search, $2: what was typed. The rest: ripgrep's arguments.
const NUMBER = 'f="${TMPDIR:-/tmp}/kanade-go.$1"';
const FIND = `${NUMBER}; q=$2; shift 2
{ if command -v rg >/dev/null 2>&1; then rg "$@" &
  elif command -v git >/dev/null 2>&1; then git grep --no-index --exclude-standard -n --column -I -i -F -z -e "$q" -- . ':!.jj' &
  else echo none >&2; exit; fi
  echo $! >"$f"; wait $!; } | head -n ${MOST} | head -c ${BYTES}; rm -f "$f"`;
// Just begun, it has no number yet.
const STOP = `${NUMBER}; for i in 1 2 3; do if [ -s "$f" ]; then kill "$(cat "$f")" 2>/dev/null; exit 0; fi; sleep .1; done; exit 0`;

/** Where the words are, by file then by line. @param {string} out "path NUL line : column : text", as ripgrep says it; git has a NUL each time @param {number} long how long what was typed is @returns {Line[]} */
export function readLines(out, long) {
  /** @type {Map<string, Line[]>} */ const files = new Map();
  for (const rec of out.split("\n")) {
    const m = /^([^\0]+)\0(\d+)[\0:](\d+)[\0:](.*)$/s.exec(rec);
    if (!m) continue;
    const path = m[1].replace(/\\/g, m[1].startsWith(".\\") ? "/" : "\\").replace(/^\.\//, ""), list = files.get(path) ?? [];
    if (list.length < PER_FILE) list.push({ path, line: Number(m[2]), ...around(m[4].replace(/\r$/, ""), unitsOf(m[4], Number(m[3]) - 1), long) });
    files.set(path, list);
  }
  return [...files].sort(([a], [b]) => a < b ? -1 : 1).flatMap(([, list]) => list.sort((a, b) => a.line - b.line));
}
/** A column counts bytes. @param {string} text @param {number} bytes */
function unitsOf(text, bytes) {
  let i = 0;
  for (let b = 0; b < bytes && i < text.length; i++) { const c = text.charCodeAt(i); b += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c <= 0xdbff ? (i++, 4) : 3; }
  return i;
}
/** What is shown of a line: what was found is in sight. @param {string} text @param {number} at @param {number} long */
export function around(text, at, long) {
  const lead = text.length - text.trimStart().length, start = at - BEFORE > lead ? at - BEFORE : lead, cut = start > lead ? "…" : "", from = Math.max(0, at - start) + cut.length;
  return { text: (cut + text.slice(start, start + LONG)).trimEnd(), from, to: from + long };
}

/** One search, that can be ended. */
export class Words {
  /** @param {string} text @param {{ root: string, on: string | null }} place */
  constructor(text, { root, on }) {
    this.on = on; this.id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`; this.over = false;
    const o = { cwd: root, on, timeout: TIMEOUT };
    /** Rejects when it can't be known: in words for a person. */
    this.found = (onWindows(on) ? exec("rg", rg(text), o) : exec("sh", ["-c", FIND, "kanade-go", this.id, text, ...rg(text)], o)).then(r => {
      this.over = true;
      if (r.stderr.trim() === "none") throw new Error("needs ripgrep");
      return readLines(r.stdout, text.length);
    }, e => { this.over = false; throw /program not found|cannot start/i.test(String(e)) && onWindows(on) ? new Error("needs ripgrep") : new Error(/tim(ed|e) ?out|took longer/i.test(String(e)) ? "took too long" : "can’t be read"); });
  }
  /** Nobody waits for it any more. */
  stop() {
    if (this.over || onWindows(this.on)) return;
    this.over = true;
    exec("sh", ["-c", STOP, "kanade-go", this.id], { on: this.on, timeout: 5000 }).catch(() => {});
  }
}
