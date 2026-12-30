// The rows found, and what unfolds under one.
import { div } from "gpui-kit";
import { List } from "./list.js";
import { codeFont, sizes } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("./list.js").BlockSpec} BlockSpec */

const ABOVE = 4, BELOW = 8;

export class Results extends List {
  /** @param {import("./float.js").Floats | null} [floats] */
  constructor(floats = null) {
    super({ id: "found", zone: "float", floats });
    /** The last row the pointer moved on. @type {string | null} */ this.under = null;
  }
  /** @param {string} key @param {import("gpui-kit").MouseMoveEvent} e @param {Context} cx */
  aim(key, e, cx) { super.aim(key, e, cx); if (this.pointed === key) this.under = key; }
}

/** What unfolds under a row. @param {string} key @param {string[]} lines @returns {BlockSpec} */
export function peekBlock(key, lines) {
  const s = sizes(), h = Math.max(1, lines.length) * s.line + ABOVE + BELOW;
  return { key, h, draw: () => {
    const p = palette(), font = codeFont(), box = div().w_full().h(h).pt(ABOVE).pl(s.x.name).pr(s.x.end).text_size(font.size).line_height(`${s.line}px`);
    if (!lines.length) return box.text_color(p.dim).child("Nothing to show");
    return box.font_family(font.family).text_color(p.muted).children(lines.map(line => div().h(s.line).truncate().child(line || " ")));
  } };
}
