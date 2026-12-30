// Paths: relative to the folder shown ("/"-separated, "" for the folder itself), and as each system writes them.
//
// From kumi-files, a modified copy of Herdr Roundup's `roundup-files` 0.12.0 (Apache-2.0): dirOf, ancestors, within,
// relTo and join of its `tree.js`; WINDOWS of its `paths.js`, itself from herdr-cria. Changed: merged,
// plain() and types added. See licenses/.

const WINDOWS = /^(?:[a-z]:[\\/]|\\\\)/i;

/** @param {string} rel */
export const dirOf = rel => rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
/** @param {string} rel */
export const baseOf = rel => rel.slice(rel.lastIndexOf("/") + 1);
/** @param {string} folder @param {string} name */
export const under = (folder, name) => folder ? `${folder}/${name}` : name;
/** The folders above, nearest first, without the one shown. @param {string} rel @returns {string[]} */
export function ancestors(rel) {
  const out = [];
  for (let d = dirOf(rel); d; d = dirOf(d)) out.push(d);
  return out;
}
/** Whether rel, or one of the folders above it, is in the set. @param {{ size: number, has(rel: string): boolean }} set @param {string} rel */
export function within(set, rel) {
  if (!set.size) return false;
  for (let r = rel; r; r = dirOf(r)) if (set.has(r)) return true;
  return false;
}

const slashed = (/** @type {string} */ path) => WINDOWS.test(path) ? path.replace(/\\/g, "/") : path;
const trimmed = (/** @type {string} */ path) => slashed(path).replace(/\/+$/, "");
/** `path` below `root`: "" for root itself, null outside it. @param {string | null | undefined} root @param {string | null | undefined} path */
export function relTo(root, path) {
  if (!root || !path) return null;
  const a = trimmed(path), r = trimmed(root);
  if (a === r) return "";
  return a.startsWith(`${r}/`) ? a.slice(r.length + 1) : null;
}
/** Back to an absolute path; a Windows root gets "\" throughout. @param {string} root @param {string} rel */
export function join(root, rel) {
  if (!rel) return root;
  const windows = WINDOWS.test(root), sep = windows ? "\\" : "/";
  return (/[\\/]$/.test(root) ? root : root + sep) + (windows ? rel.split("/").join("\\") : rel);
}

const ODD = /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g;
/** A name or a line of someone's file, as it can be drawn on one line: what would break it, or turn it around, shows as a sign. @param {string} text */
export const plain = text => text.search(ODD) < 0 ? text : text.replace(/\t/g, "  ").replace(/\r?\n/g, "↵").replace(ODD, "�");
