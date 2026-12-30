// What unfolds under a file: its diff, or its first lines when nothing changed in it. Never the whole of a large one, and what
// can't be shown says why.
import { exec, readTextFile } from "herdr";
import { join, plain } from "./paths.js";
import { JJ_QUIET, emptyTree, onWindows, runGit } from "./repo.js";

/** `lines`: the first character says which: " ", "+", "-", or "~" between two parts of a diff. `more`: how many aren't there, -1 when it isn't known. `why`: words in place of lines. @typedef {{ lines: string[], more: number, why: string }} Content */

/** Lines shown at first, then once asked for the rest. */
export const FIRST = 80, FULL = 1000;
/** Past this many changed lines git isn't even asked. */
const LARGE = 20_000;
/** Bytes of a file read for a preview; characters kept of a line. */
const HEAD = 256 * 1024, WIDE = 300;

/** @param {string} why @returns {Content} */
const say = why => ({ lines: [], more: 0, why });
/** @param {number} n */
export const sizeText = n => n < 1024 ? `${n} bytes` : n < 1024 ** 2 ? `${Math.round(n / 1024)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(1)} GB`;
const grouped = (/** @type {number} */ n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const drawn = (/** @type {string} */ line) => plain(line.slice(0, WIDE).replace(/\r$/, ""));

/** The lines of a text, one after the other, without keeping them all. @param {string} text @param {number} from @param {(line: string) => void} f */
function eachLine(text, from, f) {
  for (let at = from; at < text.length;) {
    let end = text.indexOf("\n", at);
    if (end < 0) end = text.length;
    f(text.slice(at, Math.min(end, at + WIDE + 2)));
    at = end + 1;
  }
}

/** One file's patch, from `git diff` or `jj diff --git`. Pure. @param {string} patch @param {number} limit @returns {Content} */
export function parsePatch(patch, limit) {
  const start = patch.startsWith("@@") ? 0 : patch.indexOf("\n@@") + 1, head = start ? patch.slice(0, start) : patch.startsWith("@@") ? "" : patch;
  if (head === patch) {
    if (/^(?:Binary files |GIT binary patch)/m.test(patch)) return say("Binary file");
    if (/^rename from /m.test(patch)) return say("Renamed, nothing else changed");
    if (/^old mode /m.test(patch)) return say("Only its permissions changed");
    return say(/^(?:new|deleted) file /m.test(patch) ? "Empty file" : "Nothing to show");
  }
  /** @type {string[]} */ const lines = [];
  let more = 0;
  eachLine(patch, start, line => {
    const k = line[0];
    if (k === "@") { if (lines.length && !more) lines.push("~"); return; }
    if (k !== " " && k !== "+" && k !== "-") return;
    if (lines.length < limit) lines.push(k + drawn(line.slice(1))); else more++;
  });
  if (lines.at(-1) === "~") lines.pop();
  return { lines, more, why: "" };
}

/** The first lines of a text. Pure. @param {string} text @param {number} limit @param {{ kind?: " " | "+", whole?: boolean, total?: number }} [o] `whole`: nothing is missing at its end; `total`: how many lines the file has, when `text` is only its start @returns {Content} */
export function parseText(text, limit, { kind = " ", whole = true, total = -1 } = {}) {
  if (!text) return say("Empty file");
  /** @type {string[]} */ const lines = [];
  // The last line of a text that is cut may be cut too.
  const end = whole ? text.length : text.lastIndexOf("\n") + 1 || text.length;
  let n = 0;
  eachLine(end === text.length ? text : text.slice(0, end), 0, line => { if (n++ < limit) lines.push(kind + drawn(line)); });
  return { lines, more: whole ? n - lines.length : total < 0 ? -1 : Math.max(1, total - lines.length), why: "" };
}

// First a letter: d folder, l link to nothing, g gone, s not a file (reading a pipe would wait for ever), x not allowed, b binary
// and its size, t text, its size, its lines and its start.
export const PEEK = `p=$1
if [ -d "$p" ]; then printf d; exit; fi
if [ ! -e "$p" ]; then if [ -L "$p" ]; then printf l; else printf g; fi; exit; fi
[ -f "$p" ] || { printf s; exit; }; [ -r "$p" ] || { printf x; exit; }
size=$(($(wc -c <"$p"))); odd=$(($(head -c 8000 <"$p" | LC_ALL=C tr -dc '\\000' | wc -c)))
[ "$odd" -gt 0 ] && { printf 'b%s' "$size"; exit; }
n=-1; [ "$size" -gt ${HEAD} ] && [ "$size" -le 67108864 ] && n=$(($(wc -l <"$p")))
printf 't%s %s\\n' "$size" "$n"; head -c ${HEAD} <"$p" | LC_ALL=C tr -d '\\000'`;
const WHY = /** @type {Record<string, string>} */ ({ d: "A folder", l: "A link that points nowhere", g: "It isn’t there any more", s: "Not a file that can be read", x: "You may not read it" });

/** @param {string} out what PEEK printed @param {number} limit @param {" " | "+"} [kind] @returns {Content} */
export function parsePeek(out, limit, kind = " ") {
  const what = out[0];
  if (WHY[what]) return say(WHY[what]);
  if (what === "b") return say(`Binary file, ${sizeText(Number(out.slice(1)))}`);
  const end = out.indexOf("\n"), [size, total] = out.slice(1, end).split(" ").map(Number);
  return parseText(out.slice(end + 1), limit, { kind, whole: size <= HEAD, total });
}

/** @param {string} root @param {string | null} on @param {string} rel @param {number} limit @param {" " | "+"} kind @returns {Promise<Content>} */
async function peek(root, on, rel, limit, kind) {
  const path = join(root, rel);
  if (onWindows(on)) {
    const text = await readTextFile(path, { on }).catch(() => undefined);
    if (text === undefined) return say("Binary, larger than 1 MB, or not readable");
    return text === null ? say(WHY.g) : text.includes("\0") ? say("Binary file") : parseText(text, limit, { kind });
  }
  const r = await exec("sh", ["-c", PEEK, "kanade-files", path], { on });
  return r.code === 0 && r.stdout ? parsePeek(r.stdout, limit, kind) : say("It can’t be read");
}

/** A path as a jj fileset, from the top of the repository. @param {string} path */
export const fileset = path => `root-file:"${path.replace(/["\\]/g, "\\$&").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t")}"`;

/**
 * What a file has to show.
 * @param {string} root @param {string | null} on @param {string} rel @param {import("./parse.js").State} state @param {number} limit @returns {Promise<Content>}
 */
export async function readContent(root, on, rel, state, limit) {
  const letter = state.files.get(rel), from = state.from.get(rel), n = state.lines.get(rel);
  try {
    if (!letter || letter === "?") return await peek(root, on, rel, limit, letter ? "+" : " ");
    if (state.binary.has(rel)) { const now = letter === "D" ? null : await peek(root, on, rel, 1, " "); return say(now?.why.startsWith("Binary") ? now.why : "Binary file"); }
    if (n && n[0] + n[1] > LARGE) return say(`Too large to show: ${grouped(n[0] + n[1])} lines changed`);
    const path = state.prefix + rel;
    const r = state.jj
      ? await exec("jj", [...JJ_QUIET, "diff", "--git", "-r", "@", "--", ...[path, from].flatMap(p => p ? [fileset(p)] : [])], { cwd: state.top, on })
      : await runGit(["diff", state.unborn ? await emptyTree(root, on) : "HEAD", "--no-color", "--no-ext-diff", "--no-textconv", "--find-renames", "-U3", "--", ...[path, from].flatMap(p => p ? [p] : [])], state.top, on);
    if (r.code !== 0) return say("Its diff can’t be read");
    // Nothing for git: it changed back since, or only in the index.
    return r.stdout ? parsePatch(r.stdout, limit) : letter === "D" ? say("Nothing to show") : await peek(root, on, rel, limit, " ");
  } catch (e) { return say(/exceeded/.test(String(e)) ? "Too large to show" : "It can’t be read"); }
}
