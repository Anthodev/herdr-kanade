// One folder's entries, read when it unfolds: here, on another machine, on Windows.
//
// From kumi-files, whose disk.js is Herdr Roundup's (Apache-2.0), adapted from Herdr's own `files` mod 0.1.13 (Apache-2.0).
// Changed: a smaller question (no target for a link), names sorted by keys made once. See licenses/.
import { exec } from "herdr";
import { onWindows } from "./repo.js";

/** `link`: a link, `broken` when it points nowhere. `key`: its place among the others. @typedef {{ name: string, dir: boolean, link: boolean, broken: boolean, key: string }} Entry */
/** `more`: the folder holds more than was read. @typedef {{ list: Entry[], more: boolean }} Listing */

const MOST = 10_000;
export const psQuote = (/** @type {string} */ s) => `'${s.replace(/['‘’‚‛]/g, "$&$&")}'`;

// The kind of an entry (d, f; a link: D, F, B when it points nowhere) and its name, then "+" when there are more.
export const SCRIPT = `cd "$1" || exit 3; n=0
for p in * .[!.]* ..?*; do
  if [ -L "$p" ]; then if [ -d "$p" ]; then k=D; elif [ -e "$p" ]; then k=F; else k=B; fi
  elif [ -d "$p" ]; then k=d; elif [ -e "$p" ]; then k=f; else continue; fi
  case $p in .git|.jj) continue;; esac
  if [ "$n" -ge ${MOST} ]; then printf '+\\0'; break; fi
  printf '%s%s\\0' "$k" "$p"; n=$((n+1))
done`;
const POWERSHELL = (/** @type {string} */ path) => `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); $n = 0; foreach ($i in Get-ChildItem -LiteralPath ${psQuote(path)} -Force -ErrorAction Stop) {
  if ($i.Name -in '.git','.jj') { continue }; if ($n++ -ge ${MOST}) { [Console]::Out.Write("+\`0"); break }
  $l = ($i.Attributes -band [IO.FileAttributes]::ReparsePoint) -and ($i.LinkType -in 'SymbolicLink','Junction'); $k = if ($i.PSIsContainer) { 'd' } else { 'f' }; if ($l) { $k = $k.ToUpper() }
  [Console]::Out.Write($k + $i.Name + "\`0") }`;

/** Natural order whatever the case: "file2" before "file10", "é" with "e", folders first. @param {string} name @param {boolean} dir */
export const keyOf = (name, dir) => `${dir ? 0 : 1}${(/[^\x00-\x7f]/.test(name) ? name.normalize("NFD") : name).toLowerCase().replace(/\d+/g, n => n.padStart(12, "0"))}\0${name}`;
/** By key. Told apart by their text alone, so that the engine compares: ten thousand names take 20 ms, not a second. @param {Entry[]} list */
export function sorted(list) {
  const by = new Map(list.map(e => [e.key, e]));
  return [...by.keys()].sort().map(key => /** @type {Entry} */ (by.get(key)));
}
/** @param {string} text @returns {Listing} */
export function parseListing(text) {
  const all = text.split("\0").filter(Boolean), more = all.at(-1) === "+";
  if (more) all.pop();
  return { more, list: sorted(all.map(rec => { const k = rec[0], name = rec.slice(1), dir = k === "d" || k === "D"; return { name, dir, link: "DFB".includes(k), broken: k === "B", key: keyOf(name, dir) }; })) };
}

/** Rejects when it can't be read, in words for a person. @param {string} path @param {string | null} on @returns {Promise<Listing>} */
export async function listFolder(path, on) {
  const powershell = () => exec("powershell", ["-NoProfile", "-Command", POWERSHELL(path)], { on });
  let r;
  if (onWindows(on)) r = await powershell();
  // The other machine may run Windows: only trying says so.
  else r = await exec("sh", ["-c", SCRIPT, "kanade-files", path], { on }).catch(e => { if (on && String(e).includes("cannot start sh: program not found")) return powershell(); throw e; });
  if (r.code !== 0) throw new Error(/denied/i.test(r.stderr) ? "You may not read it" : /no such|cannot find|not a dir/i.test(r.stderr) ? "It isn’t there any more" : "It can’t be read");
  return parseListing(r.stdout);
}
