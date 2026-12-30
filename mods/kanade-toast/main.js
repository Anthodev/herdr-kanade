// kanade-toast: every notification, Herdr's and the mods'. Lot 13.
//
// Place     `toast` of the layout: props { title, body, level, icon, action: { name, args }, timeout, overlay }. Herdr frames
//           it (340 x 72), stacks it with the others and closes it in time
// Commands  none
// Writes    nothing
// Reads     option hide_names, and the names to hide: spaces(), panes(), terminals(), machines(); kanade.mods (kanade-quick on?)
// Files     main.js, words.js (what it says, where a press leads); licenses/ here
// Not here  the sound; a sub-agent's finish is closed unseen, its "needs you" is not
import { View, div } from "gpui-kit";
import { closeOverlay, home, machines, panes, props, run, spaces, terminals } from "herdr";
import { bar } from "./bar.js";
import { tool } from "./float.js";
import { icon } from "./icon.js";
import { isOn } from "./mods.js";
import { hidden } from "./names.js";
import { sizes } from "./sizes.js";
import { ruler, textWidth } from "./text.js";
import { palette } from "./theme.js";
import { tell } from "./words.js";

/** What Herdr gives, and inside it: the button that closes, the lines of a body. */
const WIDTH = 340, HEIGHT = 72, SHUT = 24, LINES = 2, LINE = 18;

/** What two lines can hold: Herdr cuts one line, not two. @param {string} text @param {number} width @param {number} size */
function fit(text, width, size) {
  if (textWidth(text, size) <= width) return text;
  const chars = [...text];
  let from = 0, to = chars.length;
  while (from < to) { const mid = (from + to + 1) >> 1; if (textWidth(`${chars.slice(0, mid).join("")}…`, size) <= width) from = mid; else to = mid - 1; }
  return `${chars.slice(0, from).join("").trimEnd()}…`;
}

export default class Toast extends View {
  render() {
    const p = palette(), s = sizes(), note = props() ?? {}, { overlay } = note, close = () => { closeOverlay(overlay); };
    const told = tell(note, { spaces: spaces(), panes: panes(), terminals: terminals(), machines: machines(), home: home(), quick: isOn("quick") }, hidden());
    if (!told) { close(); return div(); }
    const { title, body, state, word } = told;
    const aside = word ? textWidth(word, s.small) + 12 : 0, room = WIDTH - s.x.name - 40, shown = fit(body, (room + 24 - aside) * LINES * 0.9, s.small);
    const cut = shown !== body || textWidth(title, s.text, { heavy: true }) > room - (body ? 0 : aside);
    const glyph = typeof told.icon === "string" && /[./]/.test(told.icon) && !told.icon.endsWith(".svg") ? "bell" : told.icon;
    const picture = icon(glyph, { ink: state === "blocked" ? p.foreground : p.muted });
    const does = () => div().flex_none().text_size(s.small).line_height(`${LINE}px`).text_color(p.muted).child(word);
    const el = div().id("toast").relative().size_full().overflow_hidden().bg(p.popover).role(state === "blocked" || state === "late" ? "alert" : "status").accessibility_label(told.say)
      .hover(h => h.bg(p.popover_hover)).on_click((_e, cx) => { if (told.copy) cx.write_to_clipboard(told.copy); if (told.run) run(told.run.name, told.run.args); close(); });
    if (cut) el.tooltip([title, body].filter(Boolean).join("\n"));
    const words = div().absolute().left(s.x.name).right(16).top(0).h(HEIGHT - 2).flex().flex_col().justify_center()
      .child(div().w_full().pr(SHUT).flex().items_center().gap(12)
        .child(div().flex_1().min_w(0).truncate().font_weight(550).text_size(s.text).line_height("20px").text_color(p.foreground).child(title))
        .when(Boolean(word && !body), row => row.child(does())))
      .when(Boolean(body), box => box.child(div().w_full().flex().items_end().gap(12)
        .child(div().flex_1().min_w(0).max_h(LINES * LINE).overflow_hidden().text_size(s.small).line_height(`${LINE}px`).text_color(p.muted).child(shown))
        .when(Boolean(word), row => row.child(does()))));
    return el.children(ruler("toast")).child(bar(state, { id: "state", h: HEIGHT - 2, left: s.x.bar, still: true })).child(div().absolute().left(s.x.icon).top((HEIGHT - 2) / 2 - 8).child(picture)).child(words)
      .child(div().absolute().top(6).right(6).child(tool({ id: "close", icon: "x", name: "Close", size: SHUT, zone: "float", act: close })));
  }
}
