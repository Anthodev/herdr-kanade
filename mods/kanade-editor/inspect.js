// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Looking at a file and editing it in Kanade, from anywhere a file is named: the preview in its own window, the
// editor in its own tab. Both mods take the same props, so a caller says once what file, in which folder, on
// which machine, and at which line.
//
// `file`: absolute, as the machine that holds it writes it. `folder`: the root the file was named from, where
// the editor starts. `on`: the machine, null for this one. `line`: 1-based, when one is meant.
import { openOverlay, run } from "herdr";

/**
 * @typedef {object} InspectProps
 * @property {string} file absolute path of the file
 * @property {string} folder root the file was named from
 * @property {string | null} on machine holding the file, null for this one
 * @property {number | null} [line] 1-based line to show, when one is meant
 */

/** The mod that looks at a file, and the mod that edits it. */
export const PREVIEW = "kanade-preview", EDITOR = "kanade-editor";

/**
 * The props as the two mods take them: nothing of the caller's beyond these, and no line but a real one.
 * @param {InspectProps | null | undefined} props
 * @returns {InspectProps | null} null when there is no file to show, so nothing opens on a guess
 */
function checked(props) {
  const { file, folder, on, line } = props ?? {};
  if (typeof file !== "string" || !file || typeof folder !== "string" || !folder) return null;
  // Only an explicit null means this machine: the editor may write there.
  if (on !== null && (typeof on !== "string" || !on.trim() || /\p{Cc}/u.test(on))) return null;
  /** @type {InspectProps} */
  const out = { file, folder, on };
  if (line !== undefined) out.line = typeof line === "number" && Number.isFinite(line) && line > 0 ? Math.trunc(line) : null;
  return out;
}

/**
 * Quick look: the file in the preview's window. Opening the same key again replaces the window there.
 * @param {InspectProps} props @returns {string | null} the overlay's id, null when there is no file to show
 */
export function lookFile(props) {
  const p = checked(props);
  return p ? openOverlay({ mod: PREVIEW, kind: "window", key: PREVIEW, frame: "none", props: p }) : null;
}

/** Keep the path intact; a backslash is part of a Unix file name. @param {string} file */
function tabFile(file) {
  const windows = /^[a-z]:|^\\\\/i.test(file);
  const at = Math.max(file.lastIndexOf("/"), windows ? file.lastIndexOf("\\") : -1);
  const name = file.slice(at + 1).replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu, "\ufffd");
  const folder = file.slice(0, at === 0 || (windows && at === 2) ? at + 1 : at);
  return { name, folder };
}

/** Decode only a suffix we added, not digits in the file name. Herdr trims the tab name.
 * @param {string} file @param {string} name */
export function editorLine(file, name) {
  const prefix = tabFile(file).name.trimStart() + ":";
  const suffix = name.startsWith(prefix) ? name.slice(prefix.length) : "";
  return /^[1-9]\d*$/.test(suffix) ? Number(suffix) : null;
}

/**
 * Edit: the file in the editor, in a tab of its own.
 * @param {InspectProps} props @returns {null} null, as every run() here; also null when there is no file to show
 */
export function editFile(props) {
  const p = checked(props);
  if (p) {
    // Herdr partitions private storage by all props. Make local drafts
    // independent of the search root and carry navigation on the tab.
    const tab = tabFile(p.file);
    let name = tab.name;
    if (p.on === null) {
      p.folder = tab.folder;
      if (p.line) name += ":" + p.line;
      p.line = null;
    }
    run("tab.new", { mod: EDITOR, name, props: p });
  }
  return null;
}
