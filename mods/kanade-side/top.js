// The top of the column: it moves the window, folds the column, and holds the menu.
import { h_flex } from "gpui-base";
import { div, image } from "gpui-kit";
import { run, window } from "herdr";
import { Signal, listen } from "./bus.js";
import { Floats, tool } from "./float.js";
import { shortcut } from "./keys.js";
import { mainMenu } from "./menus.js";
import { Nav } from "./nav.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";

/** Narrower than that, the column is a rail: icons and marks. */
export const NARROW = 120;
/** The keyboard goes from one block to the other: up from the first row, down from here. */
export const toTop = new Signal(), toBody = new Signal();

/** What folds and unfolds the column, for a tooltip. @param {boolean} rail */
export const foldName = rail => [rail ? "Unfold the column" : "Fold the column", shortcut("kanade-core.fold")].filter(Boolean).join(", ");
/** What opens the layout settings, for a tooltip. */
export const settingsName = () => ["Layout settings", shortcut("kanade-core.settings")].filter(Boolean).join(", ");
export const isMac = () => window()?.platform === "macos";

/** Herdr's own mark, in the middle of the head. The file travels with this mod; its provenance is in `licenses/herdr-logo-NOTICE`. */
export const LOGO = "mods/kanade-side/herdr.svg";
/** The mark's box. The tile inside it is smaller: the source keeps a margin around it. Aligned on the tools (28 px) in both densities, whose head stays 44 px. */
export const LOGO_SIZE = 22;
/** Room kept between the mark and each tool, on each side. */
const LOGO_GAP = 8;
/** The name beside the mark, when the centred group has room for it. */
export const LOGO_NAME = "Herdr";
/** Between the mark's box and its name; the tile inside the box keeps its own margin, so the glyphs keep a group's gap. */
const NAME_GAP = 4;
/** Room reserved for the name: about its width in Geist at the small size. Boxes reserve; the glyphs sit inside the tools' and the tile's margins, so a font a little wider still clears them. */
const NAME_WIDTH = 30;
/**
 * Whether a centred group of `need` px fits between the tools: the fold at the left (behind the system's buttons on a Mac), the settings place and the Menu at the right, and the row's own 14 px padding a side.
 * @param {number} width @param {boolean} mac @param {string[]} tools @param {number} tool the tools' size @param {number} need
 */
const fits = (width, mac, tools, tool, need) => width >= NARROW &&
  width - 28 - 2 * Math.max(tools.includes("fold") ? tool + (mac ? 66 : 0) : 0, tools.includes("menu") ? tool * 2 + 2 : 0) >= need;
/** Whether the centred mark fits between the tools. @param {number} width @param {boolean} mac @param {string[]} tools @param {number} tool the tools' size */
export const logoHere = (width, mac, tools, tool) => fits(width, mac, tools, tool, LOGO_SIZE + LOGO_GAP * 2);
/** Whether the name joins the mark, as one centred group: at the column's normal 272 px, on a Mac too. Below it, the mark stands alone until `logoHere` gives up. @param {number} width @param {boolean} mac @param {string[]} tools @param {number} tool the tools' size */
export const nameHere = (width, mac, tools, tool) => fits(width, mac, tools, tool, LOGO_SIZE + NAME_GAP + NAME_WIDTH);

export class Top {
  /** @param {import("gpui-kit").AsyncContext} cx */
  constructor(cx) {
    this.floats = new Floats(cx); this.on = "menu";
    this.nav = new Nav(cx, () => [], { floats: this.floats, width: 272, height: 44, first: (e, cx) => this.key(e.keystroke, cx) });
    listen(cx, toTop, (_, cx) => { this.nav.focus(); cx.notify(); });
  }
  /** Those there are, from left to right. */
  get tools() { const rail = this.nav.width < NARROW; return rail ? isMac() ? [] : ["fold"] : ["fold", "settings", "menu"]; }

  /** @param {string} keystroke @param {import("gpui-kit").Context} cx */
  key(keystroke, cx) {
    const { tools } = this, i = Math.max(0, tools.indexOf(this.on));
    if (keystroke === "left" || keystroke === "right") this.on = tools[Math.max(0, Math.min(tools.length - 1, i + (keystroke === "left" ? -1 : 1)))] ?? "";
    else if (keystroke === "down" || !tools.length) { this.nav.keyboard = false; toBody.send(null); }
    else if (keystroke === "enter" || keystroke === "space") { if (tools[i] === "fold") run("kanade-core.fold"); else if (tools[i] === "settings") run("kanade-core.settings"); else this.floats.open(cx, "menu", mainMenu(), undefined, true); }
    else return false;
    return true;
  }

  render() {
    const s = sizes(), { nav, tools, floats } = this, rail = nav.width < NARROW, on = tools.includes(this.on) ? this.on : tools[0];
    const keys = nav.keyboard && nav.handle.is_focused(), ring = keys && !floats.isOpen();
    // The layout settings show themselves over the whole head, to the keyboard, and while the menu is open. Their place stands empty otherwise, so the menu never moves under the pointer.
    const seen = nav.inside || keys || floats.isOpen();
    const row = h_flex().size_full().bg(palette().chrome).items_start().pt(12).px(14);
    // Equal flexible sides centre the fixed mark even when the controls differ in width.
    const left = h_flex().flex_1(), middle = h_flex().flex_none(), rightSide = h_flex().flex_1().justify_end();
    // On a Mac the system's own buttons come first.
    if (tools.includes("fold")) left.child(div().ml(isMac() ? 66 : 0).child(tool({ id: "fold", icon: "panel-left", name: foldName(rail), ring: ring && on === "fold", act: () => { run("kanade-core.fold"); } })));
    const mac = isMac();
    if (logoHere(nav.width, mac, tools, s.tool)) {
      const named = nameHere(nav.width, mac, tools, s.tool);
      const picture = image(LOGO).w(LOGO_SIZE).h(LOGO_SIZE).flex_none();
      // Beside its visible name the mark is decoration; alone, it carries the name itself.
      const mark = named ? div().child(picture) : div().role("image").accessibility_label(LOGO_NAME).child(picture);
      middle.pt((s.tool - LOGO_SIZE) / 2).child(named
        ? h_flex().items_center().gap(NAME_GAP).child(mark).child(div().flex_none().whitespace_nowrap().text_size(s.small).line_height(`${s.line}px`).font_weight(550).text_color(palette().foreground).child(LOGO_NAME))
        : mark);
    }
    if (tools.includes("menu")) {
      const right = h_flex().gap(2)
        .child(seen && tools.includes("settings") ? tool({ id: "settings", icon: "sliders-horizontal", name: settingsName(), ring: ring && on === "settings", act: () => { run("kanade-core.settings"); } }) : div().size(s.tool).flex_none())
        .child(tool({ id: "menu", icon: "menu", name: "Menu", floats, align: "right", ring: ring && on === "menu", act: cx => floats.open(cx, "menu", mainMenu()) }));
      rightSide.child(right);
    }
    row.child(left).child(middle).child(rightSide);
    return nav.attach(row).h(s.top);
  }
}
