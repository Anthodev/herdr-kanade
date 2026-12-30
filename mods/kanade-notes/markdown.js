// A little Markdown: bold, `code`, dashes, and links that can be read but not pressed. Everything else is text, whatever
// it looks like. This only cuts a text into runs, which are drawn one by one as text: nothing is ever interpreted, nor
// fetched. Pure.

/** @typedef {{ text: string, bold?: boolean, code?: boolean, link?: string }} Run */
/** `plain`: lines without a mark, one after the other, in one piece. @typedef {{ kind: "plain", text: string } | { kind: "rich", item: boolean, runs: Run[] }} Block */

/** Past these, a line is long for what looks for marks in it, and a note heavy to draw run by run: it stays as it was written. */
const LONG = 4000, MANY = 200;
const MARK = /`([^`]+)`|\*\*(.+?)\*\*|\[([^[\]]+)\]\(([^()\s]+)\)/g;

/** @param {string} line @param {boolean} [bold] @returns {Run[]} */
export function runsOf(line, bold = false) {
  /** @type {Run[]} */ const out = [];
  const say = (/** @type {Run} */ run) => { if (run.text) out.push(bold ? { ...run, bold: true } : run); };
  let at = 0;
  for (const m of line.matchAll(MARK)) {
    say({ text: line.slice(at, m.index) });
    if (m[1] !== undefined) say({ text: m[1], code: true });
    else if (m[2] !== undefined) out.push(...runsOf(m[2], true));
    else say({ text: m[3], link: m[4] });
    at = m.index + m[0].length;
  }
  say({ text: line.slice(at) });
  return out;
}

/** A note as it is drawn. @param {string} text @returns {Block[]} */
export function blocksOf(text) {
  /** @type {Block[]} */ const out = [];
  let rich = 0;
  for (const line of text.split("\n")) {
    const item = /^\s*[-*] (.*)$/.exec(line), body = item ? item[1] : line;
    const runs = line.length > LONG || rich >= MANY ? null : runsOf(body), last = out.at(-1);
    if (runs && (item || runs.some(run => run.bold || run.code || run.link))) { rich++; out.push({ kind: "rich", item: Boolean(item), runs }); }
    else if (last?.kind === "plain") last.text += `\n${line}`;
    else out.push({ kind: "plain", text: line });
  }
  return out;
}

/** A run cut where a line may turn, each word with the space after it. @param {string} text */
export const wordsIn = text => text.match(/\s*\S+\s*|\s+/g) ?? [];
