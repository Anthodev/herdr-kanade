// The links a terminal shows, for its menu: Herdr doesn't say which one is under the pointer. Text of a program is data:
// only http and https are taken, and nothing opens without a press. Pure, but for linksOf().
import { terminalRows } from "herdr";

/** @typedef {{ cells: { text: string, wide: boolean }[], wrapped: boolean }} Row */
const LINK = /https?:\/\/[^\s<>"'`\\^{}|\u2500-\u257f]+/gi;
/** What terminalRows() gives at once. */
const MOST = 128;

/** The lines as they were written: a row that wraps goes on in the next one. @param {Row[]} rows */
export const textOf = rows => rows.map(row => { const line = row.cells.map(cell => cell.text || " ").join(""); return row.wrapped ? line : `${line.trimEnd()}\n`; }).join("");

/** Without what ends a sentence, nor a bracket opened before it. @param {string} link */
function trimmed(link) {
  for (;;) {
    const last = link.at(-1) ?? "", open = last === ")" ? "(" : last === "]" ? "[" : "";
    if (!/[.,;:!?…]/.test(last) && !(open && link.split(open).length < link.split(last).length)) return link;
    link = link.slice(0, -1);
  }
}
/** Each link once, the last one written first. @param {string} text @returns {string[]} */
export const linksIn = text => [...new Set([...text.matchAll(LINK)].map(([link]) => trimmed(link)).filter(link => /^https?:\/\/[^/]/i.test(link)).reverse())];

/** Those of the selection, else of what is on screen. @param {any} terminal as terminals() has it @param {import("herdr").PaneInfo | undefined} pane @returns {string[]} */
export function linksOf(terminal, pane) {
  if (!terminal) return [];
  const read = (/** @type {number} */ from, /** @type {number} */ count) => linksIn(textOf(terminalRows(terminal.address, Math.max(0, from), Math.max(1, Math.min(MOST, count)))?.rows ?? []));
  const { selection } = terminal;
  if (selection) {
    const chosen = read(Math.min(selection.start.row, selection.end.row), Math.abs(selection.end.row - selection.start.row) + 1);
    if (chosen.length) return chosen;
  }
  if (pane?.scroll) return read(pane.scroll.offset, pane.scroll.len);
  const total = terminalRows(terminal.address, 0, 1)?.total ?? 0, rows = Math.min(MOST, Number(terminal.rows) || 50);
  return read(total - rows, rows);
}
