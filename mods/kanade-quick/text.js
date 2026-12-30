// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// How wide a text is. Herdr measures nothing for a mod, but it says how large an element came out: each
// character is laid out once, unseen, in the font in use. Until then, and for a character never laid
// out, a width on the large side is given. So nothing here supposes Geist.
import { div } from "gpui-kit";
import { codeFont, uiFont, zoom } from "./sizes.js";

/** @typedef {import("gpui-kit").NativeElement} El */

const SIZE = 200;
const CHARS = [..." !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~…·−’“”éèàç"];
// On the large side, for any usual font.
const GUESS = 0.62;
/** A heavier text is wider: 550 to 600 against 400, on the large side. */
const HEAVY = 1.06;

/** @typedef {{ widths: Map<string, number>, pair: number, ready: boolean }} Table */
/** One table for each family, shared by the copies of the mod. @type {Map<string, Table>} */
const tables = new Map();

/** @param {string} family @returns {Table} */
function tableOf(family) {
  let table = tables.get(family);
  if (!table) tables.set(family, table = { widths: new Map(), pair: 0, ready: false });
  return table;
}

/** A character's share of the font's size. @param {Table} table @param {string} char */
function share(table, char) {
  const known = table.widths.get(char);
  if (known !== undefined) return known;
  // Beyond the Latin, Greek and Cyrillic letters, most are as wide as high.
  return /** @type {number} */ (char.codePointAt(0)) >= 0x1100 ? 1.05 : Math.max(GUESS, table.widths.get("o") ?? 0);
}

/** The width of one line, in px. @param {string} text @param {number} size @param {{ heavy?: boolean, mono?: boolean }} [o] `heavy`: weight 550 or 600; `mono`: in codeFont() */
export function textWidth(text, size, { heavy = false, mono = false } = {}) {
  const table = tableOf(mono ? codeFont().family : uiFont());
  let sum = 0;
  for (const char of String(text ?? "")) sum += share(table, char);
  return sum * size * (heavy ? HEAVY : 1);
}

/** Whether the font in use has been measured. @param {string} [family] */
export const measured = (family = uiFont()) => tableOf(family).ready;

/**
 * The unseen texts to measure, to add to an element until they are: `.children(ruler("name"))`. List, plates and
 * segment do it themselves.
 * @param {string} id @param {string} [family] @returns {El[]}
 */
export function ruler(id, family = uiFont()) {
  const table = tableOf(family);
  if (table.ready) return [];
  // Between two "n": a space alone would have no width.
  const line = (/** @type {string} */ name, /** @type {string} */ text, /** @type {(width: number, cx: any) => void} */ got) =>
    div().id(`${id}/${name}`).absolute().whitespace_nowrap().text_size(SIZE).child(text).on_size_change((size, cx) => got(size.width / zoom() / SIZE, cx));
  let left = CHARS.length;
  /** @type {Map<string, number>} */ const raw = new Map();
  const done = (/** @type {any} */ cx) => {
    if (left > 0 || !table.pair || table.ready) return;
    for (const [char, width] of raw) table.widths.set(char, Math.max(0, width - table.pair));
    table.ready = true;
    cx.notify();
  };
  return [div().id(`${id}/ruler/${family}`).absolute().top(0).left(0).size(0).overflow_hidden().opacity(0).font_family(family)
    .child(line("nn", "nn", (width, cx) => { table.pair = width; done(cx); }))
    .children(CHARS.map((char, i) => line(`c${i}`, `n${char}n`, (width, cx) => { raw.set(char, width); left--; done(cx); })))];
}
