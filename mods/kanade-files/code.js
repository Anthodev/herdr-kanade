// A diff, and words in its place. Its lines stand on the grid of the rows; an added one has a rule as high as itself, one
// taken out a short rule and a line through it: they are told apart without their colours.
import { div } from "gpui-kit";
import { MARGIN } from "./list.js";
import { codeFont, sizes } from "./sizes.js";
import { palette } from "./theme.js";

/** Room above and under a text that unfolds. */
const ABOVE = 4, BELOW = 8;

/** @param {import("./list.js").List} list @param {string} key @param {import("./rows.js").CodeRow} row @returns {import("./list.js").BlockSpec} */
export function codeBlock(list, key, { lv, from, to, content }) {
  const s = sizes(), last = to === content.lines.length && !content.more, top = from ? 0 : ABOVE, h = (to - from) * s.line + top + (last ? BELOW : 0), left = s.x.name + lv * s.x.level;
  return { key, h, lv, draw: () => {
    const slot = list.slots.get(key), { view } = list, box = div().w_full().h(h);
    // The list draws all its blocks while it has few rows: far from what is seen, only the room is kept.
    if (slot && view && (slot.y > view.top + view.height + MARGIN || slot.y + slot.h < view.top - MARGIN)) return box;
    const p = palette(), font = codeFont();
    box.pt(top).pl(left).pr(s.x.end).font_family(font.family).text_size(font.size).line_height(`${s.line}px`).text_color(p.muted);
    for (const line of content.lines.slice(from, to)) {
      const k = line[0], el = div().relative().h(s.line);
      if (k === "~") { box.child(el.child(div().absolute().left(0).right(0).top(s.line / 2).h(1).bg(p.border))); continue; }
      const text = div().truncate().child(line.slice(1) || " ");
      if (k === "+") el.child(div().absolute().left(-12).top(0).w(3).h(s.line).bg(p.done)).child(text.text_color(p.foreground));
      else if (k === "-") el.child(div().absolute().left(-12).top(s.line / 2 - 4).w(3).h(8).rounded(s.radius.bar).bg(p.blocked)).child(text.text_color(p.dim).line_through());
      else el.child(text);
      box.child(el);
    }
    return box;
  } };
}

/** @param {string} key @param {string} text @param {number} lv @returns {import("./list.js").BlockSpec} */
export function sayBlock(key, text, lv) {
  const s = sizes(), h = s.line + ABOVE + BELOW;
  return { key, h, lv, draw: () => div().w_full().h(h).pt(ABOVE).pl(s.x.name + lv * s.x.level).pr(s.x.end).text_size(s.small).line_height(`${s.line}px`).text_color(palette().dim).child(div().truncate().child(text)) };
}
