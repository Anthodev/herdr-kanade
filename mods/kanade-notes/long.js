// The long text of a note: read, or written in place at the same spot.
import { div } from "gpui-kit";
import { blocksOf, wordsIn } from "./markdown.js";
import { codeFont, sizes } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").NativeElement} El */
export const PAD = 5;

/** Its place under a row, `lv` steps in. @param {number} lv @param {import("./color.js").Color} ink @returns {El} */
export function sheet(lv, ink) {
  const s = sizes();
  return div().w_full().py(PAD).pl(s.x.name + lv * s.x.level).pr(s.x.end).text_size(s.text).line_height(`${s.line}px`).text_color(ink);
}
/** @param {number} width @param {number} lv */
export const roomOf = (width, lv) => { const s = sizes(); return Math.max(0, width - s.x.name - lv * s.x.level - s.x.end); };

/** Runs, word by word: only then does a line made of several inks turn where it should, and never before the full stop that follows a bold word. @param {import("./markdown.js").Run[]} runs @param {string} id @returns {El[]} */
function drawn(runs, id) {
  const p = palette(), s = sizes(), mono = codeFont();
  /** What holds together, up to a space. @type {El[][]} */ const words = [];
  let open = false;
  runs.forEach(({ text, bold, code, link }, n) => wordsIn(text).forEach((word, i) => {
    const el = div().max_w_full().child(word);
    if (bold) el.font_weight(600).text_color(p.foreground);
    if (code) el.font_family(mono.family).text_size(mono.size).line_height(`${s.line}px`).text_color(p.foreground);
    // Read, not pressed: where it goes is said under the pointer.
    const piece = link ? el.id(`${id}/${n}/${i}`).underline().tooltip(link) : el;
    if (open && !/^\s/.test(word)) words[words.length - 1].push(piece); else words.push([piece]);
    open = !/\s$/.test(word);
  }));
  return words.map(pieces => pieces.length === 1 ? pieces[0] : div().flex().max_w_full().children(pieces));
}

/** @param {string} id @param {string} text @param {number} lv @param {import("./color.js").Color} [ink] @returns {El} */
export function reading(id, text, lv, ink = palette().muted) {
  const s = sizes(), p = palette();
  return sheet(lv, ink).children(blocksOf(text).map((block, n) => {
    if (block.kind === "plain") return div().w_full().min_h(s.line).child(block.text || " ");
    const line = div().relative().w_full().min_h(s.line).flex().flex_wrap().children(drawn(block.runs, `${id}/${n}`));
    return block.item ? line.pl(14).child(div().absolute().left(3).top(s.line / 2 - 1).w(4).h(2).bg(p.dim)) : line;
  }));
}
