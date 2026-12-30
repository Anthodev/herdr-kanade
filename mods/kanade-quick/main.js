// kanade-quick: the quick terminal, one shell for each tab, and the terminal of a sub-agent, both floating. Lot 10.
//
// Block     `quick`, 0 px, always there; taken out of the layout when the mod is off: its shells then go on, hidden. The same
//           mod draws the head of the window it opens: props { part: "head", kind: "quick" | "peek", terminal, tab, overlay }
// Commands  toggle (Ctrl `): opens, hides and opens again the shell of the tab in front, in the folder and on the machine of its
//           pane in front. peek:<address> (`run("kanade-quick.peek:t7")`): the terminal of a sub-agent, to answer it. Off, the
//           mod hears nothing: use `terminal.peek` then
// Writes    kanade.quick = { v: 1, shells: [{ tab, terminal, shown }] }, when it changes. Whose a shell is, its label in
//           Herdr's core says (`hc ls --label kanade.quick=<tab>`): this key is only for who shows it
// Reads     option quick_size, spaces(), panes(), terminals(), machines(), focused(); the repository of the shell's folder
// Files     main.js; controller.js (the shells, the windows), head.js
// Not here  a sub-agent without a terminal: kanade-subagent
import { View, div } from "gpui-kit";
import * as herdr from "herdr";
import { commands, listen } from "./bus.js";
import { Quick, moved } from "./controller.js";
import { Head, headHeight } from "./head.js";
import { option } from "./options.js";
import { windowSize } from "./sizes.js";

/** ms: a little over what check() waits for. */
const AGAIN = 1600;

export default class QuickTerminal extends View {
  /** @param {any} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.asked = false; this.later = false;
    if (herdr.props()?.part === "head") { this.head = new Head(cx); return; }
    if (herdr.checking()) return;
    const quick = this.quick = new Quick({ ...herdr, now: Date.now, sleep: ms => cx.sleep(ms), look: () => ({ head: headHeight(), share: Number(option("quick_size")) / 100, width: 1440, height: 900, ...windowSize() }) });
    commands(cx, { toggle: () => { void quick.toggle(); }, "*": (_cx, name) => { if (name.startsWith("peek:")) quick.peek(name.slice(5)); } });
    this.stop = listen(cx, moved, () => { quick.check(); });
  }
  close() { this.stop?.(); this.head?.close(); }

  /** @param {import("gpui-kit").AsyncContext | import("gpui-kit").Context} cx */
  check(cx) {
    this.asked = false;
    if (!this.quick?.check() || this.later) return;
    this.later = true;
    cx.timer.after(AGAIN, cx => { this.later = false; this.check(cx); });
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    if (this.head) return this.head.render(cx);
    if (!this.quick) return div();
    // Read here, they draw this again when they change.
    herdr.spaces(); herdr.panes(); herdr.terminals(); herdr.machines();
    if (!this.asked) { this.asked = true; cx.timer.after(0, cx => this.check(cx)); }
    return div();
  }
}
