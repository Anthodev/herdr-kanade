// The head of a window: what runs there and where, then what can be done to it. The window is Herdr's, and so is Escape: the
// terminal has it, so the key that hides it stays written here, beside its button.
import { div } from "gpui-kit";
import { checking, closeOverlay, home, panes, props, run, spaces, terminals } from "herdr";
import { stateOf } from "./bar.js";
import { machineOf, moved, spaceOf, windows } from "./controller.js";
import { shortcut } from "./keys.js";
import { List } from "./list.js";
import { onSize } from "./motion.js";
import { hidden, names } from "./names.js";
import { places, sayWhere, textOf, whereNow } from "./repo.js";
import { sizes } from "./sizes.js";
import { textWidth } from "./text.js";
import { palette } from "./theme.js";
import { telling } from "./title.js";

/** ms: between two looks at the repository. */
const LOOK = 15_000;
const hide = (/** @type {string} */ text) => names("branch", text);
const text = (/** @type {unknown} */ value) => typeof value === "string" ? value.trim() : "";
/** A folder, from the person's own. @param {string} cwd @param {string} own */
const folderOf = (cwd, own) => cwd === own ? "~" : own && cwd.startsWith(`${own}/`) ? `~${cwd.slice(own.length)}` : cwd;

export class Head {
  /** @param {import("gpui-kit").AsyncContext} cx */
  constructor(cx) {
    const { overlay, kind, terminal, tab } = props() ?? {};
    this.overlay = overlay; this.kind = kind; this.terminal = String(terminal ?? "");
    this.list = new List({ id: "head", zone: "float" });
    this.width = 0; /** The folder last looked at. */ this.folder = "";
    if (checking()) return;
    windows.set(overlay, { kind, terminal, tab }); moved.send();
    cx.timer.every(LOOK, cx => { this.look(cx); });
  }
  close() { windows.delete(this.overlay); moved.send(); }

  term() { return terminals().find(t => t.address === this.terminal); }
  cwd() { const t = this.term(); return text(t?.foreground?.cwd) || text(t?.cwd); }
  /** @param {import("gpui-kit").AsyncContext} cx */
  look(cx) { places.refresh([{ dir: this.cwd(), on: machineOf(this.terminal) }]).then(changed => { if (changed) cx.notify(); }); }

  /** Gives it a pane. Herdr does it in the space shown. @param {"tab" | "right"} place */
  keep(place) {
    const { terminal } = this, space = spaceOf(terminal, { spaces: spaces(), panes: panes(), terminals: terminals() });
    closeOverlay(this.overlay);
    if (space && !space.active) run("space.select", { id: space.id });
    run("terminal.keep", { terminal, place });
  }

  /** @returns {import("./row.js").RowSpec} */
  row() {
    const t = this.term(), quick = this.kind === "quick", cwd = this.cwd(), machine = machineOf(this.terminal), where = whereNow(cwd, machine, null), key = quick ? shortcut("kanade-quick.toggle") : "";
    const name = names("label", text(t?.name) || text(t?.template) || (t?.program?.agent && telling(t?.title, this.terminal, t.program)) || t?.program?.name || "Terminal", t?.program?.name);
    const folder = !cwd ? "" : hidden() ? names("path", cwd, spaces().find(s => s.active)?.name) : folderOf(cwd, home()), said = where ? sayWhere(where, hide) : "";
    const shut = () => { closeOverlay(this.overlay); }, tab = { id: "tab", icon: "panel-top", name: "Keep as a tab", act: () => this.keep("tab") };
    return {
      key: "head", h: this.height(), icon: t?.program ?? "terminal", name, head: true, ink: "front", state: stateOf(t?.status), pin: true, end: key ? Math.ceil(textWidth(key, sizes().small)) + 14 : 0,
      detail: [folder, where && textOf(where, hide)].filter(Boolean).join(" · "), title: [name, folder, said].filter(Boolean).join(", "), say: [quick && "Quick terminal", name, folder, said].filter(Boolean).join(", "),
      acts: quick
        ? [tab, { id: "pane", icon: "columns-2", name: "Move to a pane", act: () => this.keep("right") }, { id: "hide", icon: "minus", name: key ? `Hide (${key})` : "Hide", act: shut }]
        : [tab, { id: "stop", icon: "circle-stop", name: "Stop", sure: "Press again to stop it", act: () => { run("terminal.kill", { terminal: this.terminal }); } }, { id: "close", icon: "x", name: "Close", act: shut }],
    };
  }
  height() { return headHeight(); }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const p = palette(), s = sizes(), cwd = this.cwd(), key = this.kind === "quick" ? shortcut("kanade-quick.toggle") : "";
    if (cwd !== this.folder && !checking()) { this.folder = cwd; cx.timer.after(0, cx => { this.look(cx); }); }
    this.list.set([this.row()]);
    // A press here must not take the keyboard from the terminal.
    const keep = (/** @type {unknown} */ _e, /** @type {import("gpui-kit").Context} */ cx) => { cx.stop_propagation(); };
    return onSize(div().id("root").relative().size_full().overflow_hidden().bg(p.popover).on_mouse_down("left", keep).on_mouse_down("right", keep), (size, cx) => { if (size.width !== this.width) { this.width = size.width; cx.notify(); } })
      .child(this.list.draw(cx, { width: this.width }))
      .child(div().absolute().right(s.x.end - 4).top(0).h(this.height()).flex().items_center().text_size(s.small).text_color(p.dim).child(key));
  }
}
/** A little more than a pane's: it stands alone. */
export const headHeight = () => sizes().head + 4;
