// What the page lists, from what was read: the tree of the disk with what git or jj says, or the changed files alone. Pure.
import { keyOf } from "./disk.js";
import { ancestors, baseOf, dirOf, plain, under } from "./paths.js";
import { isIgnored } from "./parse.js";

/** @typedef {import("./parse.js").State} State @typedef {import("./parse.js").Letter} Letter @typedef {import("./disk.js").Listing} Listing @typedef {import("./diff.js").Content} Content */
/**
 * What is known of the folder shown, and what the person unfolded in it. `open`: folders of the tree; `shut`: folders of the
 * changed files alone, unfolded until then; `files`: those that show their content; `wide`: how many more of a folder, by folder.
 * @typedef {{ state: State, listings: Map<string, Listing>, errors: Map<string, string>, contents: Map<string, Content>, open: Set<string>, shut: Set<string>, files: Set<string>, wide: Map<string, number>, only: boolean }} Known
 */
/**
 * `rel`: from the folder shown. `dim`: git ignores it; `ignored`: and not only because of its folder. `end`: for a folder that holds a single folder, the last one of the row.
 * @typedef {{ kind: "folder", rel: string, end: string, name: string, lv: 0 | 1 | 2 | 3, open: boolean, dim: boolean, ignored: boolean, gone: boolean }} FolderRow
 * @typedef {{ kind: "file", rel: string, name: string, lv: 0 | 1 | 2 | 3, letter: Letter | null, dim: boolean, ignored: boolean, broken: boolean, own: boolean }} FileRow
 * @typedef {{ kind: "code", rel: string, lv: 0 | 1 | 2 | 3, from: number, to: number, content: Content }} CodeRow
 * @typedef {{ kind: "rest", rel: string, lv: 0 | 1 | 2 | 3, more: number }} RestRow the lines of a file that aren't there
 * @typedef {{ kind: "more", rel: string, lv: 0 | 1 | 2 | 3, more: number, changed: number }} MoreRow what else a folder holds
 * @typedef {{ kind: "say", rel: string, lv: 0 | 1 | 2 | 3, text: string }} SayRow
 * @typedef {FolderRow | FileRow | CodeRow | RestRow | MoreRow | SayRow} Line
 */

/** Entries of one folder shown at first, and how many more each time. Rows of the whole page, and changed files shown alone: a drawing of 1000 rows takes 37 ms of the 50 Herdr gives. */
export const SHOWN = 200, WIDER = 400, ROWS = 800, ONLY = 500;
/** Lines of code in one block of the list: only the blocks near what is seen are drawn. */
export const CHUNK = 20;
/** Steps in: three at most. Deeper, a folder says its path from the third one, and its files come before its folders, right under it. */
const DEEP = 3;
const step = (/** @type {number} */ depth) => /** @type {0 | 1 | 2 | 3} */ (Math.min(depth, DEEP));

/** @param {Line[]} out @param {Known} k @param {string} rel @param {0 | 1 | 2 | 3} lv */
function unfolded(out, k, rel, lv) {
  const content = k.files.has(rel) ? k.contents.get(rel) : undefined;
  if (!content) return;
  if (content.why) { out.push({ kind: "say", rel, lv, text: content.why }); return; }
  const n = content.lines.length;
  for (let from = 0; from < n; from += CHUNK) out.push({ kind: "code", rel, lv, from, to: Math.min(n, from + CHUNK), content });
  if (content.more) out.push({ kind: "rest", rel, lv, more: content.more });
}

/** @typedef {{ name: string, dir: boolean, link: boolean, broken: boolean, key: string, gone?: boolean }} Item */
/** What a folder holds, with what git says was deleted in it. @param {Known} k @param {string} rel @returns {Item[] | null} */
function entries(k, rel) {
  const list = k.listings.get(rel)?.list, gone = k.state.gone.get(rel);
  if (!gone?.size) return list ?? null;
  const here = new Set(list?.map(e => e.name)), more = [...gone].filter(([name]) => !here.has(name)).map(([name, dir]) => ({ name, dir, link: false, broken: false, gone: true, key: keyOf(name, dir) }));
  return more.length ? [...list ?? [], ...more].sort((a, b) => a.key < b.key ? -1 : 1) : list ?? null;
}
/** The folder a row ends at: one that holds a single folder is written with it. @param {string} rel @param {(rel: string) => Item[] | null} read */
export function chain(rel, read) {
  for (let n = 0, end = rel; ; n++) {
    const kids = read(end);
    if (n > 20 || kids?.length !== 1 || !kids[0].dir || kids[0].link) return end;
    end = under(end, kids[0].name);
  }
}

/** Folders first, or last where rows go no further in. @param {Item[]} list @param {number} depth @returns {Item[]} */
const inOrder = (list, depth) => depth <= DEEP ? list : [...list.filter(e => !e.dir), ...list.filter(e => e.dir)];
/** @param {string} rel @param {string} end @param {number} depth */
const nameOf = (rel, end, depth) => plain(depth > DEEP ? end.split("/").slice(DEEP).join("/") : dirOf(rel) ? end.slice(dirOf(rel).length + 1) : end);

/** The tree. @param {Known} k @returns {Line[]} */
export function treeRows(k) {
  /** @type {Line[]} */ const out = [], { state } = k, read = (/** @type {string} */ rel) => entries(k, rel);
  const walk = (/** @type {string} */ rel, /** @type {number} */ depth, /** @type {boolean} */ dim) => {
    const list = read(rel), lv = step(depth), error = k.errors.get(rel);
    if (error) out.push({ kind: "say", rel, lv, text: error });
    if (!list) return;
    const room = SHOWN + (k.wide.get(rel) ?? 0), all = inOrder(list, depth);
    let n = 0;
    for (const e of all) {
      if (n >= room || out.length >= ROWS) break;
      n++;
      const at = under(rel, e.name), low = dim ? !state.forced.has(at) && !state.files.has(at) : isIgnored(state, at);
      if (e.dir && !state.files.has(at)) {
        const open = k.open.has(at), end = open ? chain(at, read) : at;
        out.push({ kind: "folder", rel: at, end, name: nameOf(at, end, depth), lv, open, dim: low, ignored: low && !dim, gone: Boolean(e.gone) });
        if (open) walk(end, depth + 1, low);
      } else {
        out.push({ kind: "file", rel: at, name: plain(e.name), lv, letter: state.files.get(at) ?? null, dim: low, ignored: low && !dim, broken: e.broken, own: e.dir });
        if (!e.dir) unfolded(out, k, at, lv);
      }
    }
    const listing = k.listings.get(rel);
    if (n < all.length || listing?.more) {
      let changed = 0;
      if (state.counts.has(rel)) for (const e of all.slice(n)) { const at = under(rel, e.name); changed += state.counts.get(at)?.[0] ?? (state.files.has(at) ? 1 : 0); }
      out.push({ kind: "more", rel, lv, more: listing?.more ? -1 : all.length - n, changed });
    } else if (!list.length && rel) out.push({ kind: "say", rel, lv, text: "Empty folder" });
  };
  walk("", 0, state.rootIgnored);
  return out;
}

/** The changed files, in their folders. @param {Known} k @returns {Line[]} */
export function changedRows(k) {
  /** @type {Line[]} */ const out = [], { state } = k;
  /** @type {Map<string, Map<string, Item>>} */ const kids = new Map();
  const add = (/** @type {string} */ rel, /** @type {boolean} */ dir) => {
    const at = dirOf(rel), name = baseOf(rel), here = kids.get(at) ?? new Map();
    if (here.has(name)) return false;
    here.set(name, { name, dir, link: false, broken: false, key: keyOf(name, dir) }); kids.set(at, here);
    return true;
  };
  let n = 0;
  for (const rel of state.files.keys()) {
    if (n++ >= ONLY) break;
    add(rel, false);
    for (const a of ancestors(rel)) if (!add(a, true)) break;
  }
  /** @type {Map<string, Item[]>} */ const lists = new Map([...kids].map(([rel, m]) => [rel, [...m.values()].sort((a, b) => a.key < b.key ? -1 : 1)]));
  const read = (/** @type {string} */ rel) => lists.get(rel) ?? null;
  const walk = (/** @type {string} */ rel, /** @type {number} */ depth) => {
    for (const e of inOrder(read(rel) ?? [], depth)) {
      const at = under(rel, e.name), lv = step(depth), letter = state.files.get(at) ?? null;
      if (letter) { out.push({ kind: "file", rel: at, name: plain(e.name), lv, letter, dim: false, ignored: false, broken: false, own: state.folders.has(at) }); unfolded(out, k, at, lv); continue; }
      const end = chain(at, read), open = !k.shut.has(at);
      out.push({ kind: "folder", rel: at, end, name: nameOf(at, end, depth), lv, open, dim: false, ignored: false, gone: false });
      if (open) walk(end, depth + 1);
    }
  };
  walk("", 0);
  if (state.files.size > ONLY) out.push({ kind: "more", rel: "", lv: 0, more: state.files.size - ONLY, changed: state.files.size - ONLY });
  return out;
}

/** What a watch reported at `rel` changes nothing of what is shown: git ignores it and its folder isn't unfolded, or it is jj's own. @param {string} rel @param {State} state @param {{ has(rel: string): boolean }} open the folders that were read */
export function unseen(rel, state, open) {
  if (!rel || !state.known) return false;
  if (rel.endsWith(".lock") && /^\.(?:git|jj)\//.test(rel)) return true;
  // Each read of jj writes there: only a new operation counts, or our reads would call one another.
  if (state.jj && /^\.jj(?:\/|$)/.test(rel)) return !/^\.jj\/repo\/op_heads\/heads\/[0-9a-f]+$/.test(rel);
  const dir = dirOf(rel);
  if (!dir || open.has(dir)) return false;
  return state.repo ? isIgnored(state, rel) : !rel.startsWith(".git/");
}
