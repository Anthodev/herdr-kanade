// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// A menu hands its place to this panel. One retained field per column, not one per drawing.
import { Input, InputState } from "gpui-base";
import { div } from "gpui-kit";
import { UNSEEN } from "./color.js";
import { tool } from "./float.js";
import { icon, SPACE_ICONS } from "./icon.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").Context} Context */
/** What is being chosen for, and where the choice goes. `valid`: the target is still there. `current`: the icon it has now. `write`: keep the choice. The icons are `SPACE_ICONS`. @typedef {{ label: string, valid: (id: string) => boolean, current: (id: string) => string | undefined, write: (id: string, name: string) => void }} IconPick */
const COLUMNS = 6, ROWS = 4, PAGE = ROWS * COLUMNS;
/** @type {Record<string, number>} */
const STEPS = { left: -1, right: 1, up: -COLUMNS, down: COLUMNS, pageup: -PAGE, pagedown: PAGE };

export class IconPicker {
  /** @param {import("gpui-kit").AsyncContext} cx @param {{ floats: import("./float.js").Floats }} view @param {IconPick} pick what every opening is for */
  constructor(cx, view, { label, valid, current, write }) {
    this.view = view; this.label = label; this.valid = valid; this.current = current; this.write = write; this.width = sizes().float.menu;
    this.id = ""; this.at = 0;
    /** @type {readonly string[]} */ this.matches = SPACE_ICONS;
    this.grid = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Search icons…  Tab to browse" });
    this.input.on("change", (_e, cx) => { this.filter(); view.floats.refresh(cx); });
    this.input.on("submit", () => this.pick(this.matches[this.at]));
  }

  /** Keep the menu's anchor and who gets the keyboard back. @param {Context} cx @param {string} id */
  open(cx, id) {
    const { floats } = this.view, menu = floats.current;
    if (!menu?.spec || menu.closing || !this.valid(id)) return;
    this.id = id;
    this.pointer = "";
    this.input.set_value("");
    this.filter();
    floats.show(cx, menu.slot, { spec: null, custom: this, at: menu.at, byKeys: menu.byKeys });
  }
  opened = () => { if (this.active()) this.input.focus(); };
  active() { const open = this.view.floats.current; return open?.custom === this && !open.closing; }

  filter() {
    const query = this.input.value().trim().toLowerCase().replace(/\s+/g, "-");
    this.matches = query ? SPACE_ICONS.filter(name => name.includes(query)) : SPACE_ICONS;
    this.at = Math.max(0, this.matches.indexOf(query || this.current(this.id) || ""));
  }

  /** Only a choice writes, never browsing or dismissing the panel. @param {string | undefined} name */
  pick(name) {
    const { view, id } = this, panel = view.floats.current;
    if (!name) return;
    view.floats.call(cx => {
      if (!this.active() || view.floats.current !== panel) return;
      view.floats.close(cx);
      if (this.valid(id) && name !== this.current(id)) this.write(id, name);
    });
  }

  /** Tab swaps the text cursor for the grid's arrows. @param {import("gpui-kit").KeyEvent} e */
  key({ keystroke: key }) {
    const grid = this.grid.is_focused(), last = this.matches.length - 1;
    if (key === "tab" || key === "shift-tab") {
      if (grid || last < 0) this.input.focus(); else this.grid.focus();
    } else if (!grid) return key === "enter"; // Submit bubbles; don't activate the space row underneath.
    else if (key === "enter" || key === "space") this.pick(this.matches[this.at]);
    else if (key === "home" || key === "end") this.at = key === "home" ? 0 : last;
    else if (Object.hasOwn(STEPS, key)) this.at = Math.max(0, Math.min(last, this.at + STEPS[key]));
    else return false;
    return true;
  }

  draw() {
    const s = sizes(), p = palette(), { matches, at } = this, now = this.current(this.id);
    const cell = (this.width - 2 * s.x.inset) / COLUMNS, page = Math.floor(at / PAGE), pages = Math.ceil(matches.length / PAGE), start = page * PAGE;
    const search = div().relative().h(s.head)
      .child(div().absolute().left(s.x.icon).top((s.head - 16) / 2).child(icon("search", { ink: p.dim })))
      .child(div().id("icon-search").absolute().left(s.x.name).right(s.x.end).top((s.head - s.line) / 2).accessibility_label("Search icons")
        .child(Input.new(this.input).w_full().h(s.line).p(0).border(0).rounded(0).bg(UNSEEN).text_size(s.text).line_height(`${s.line}px`).text_color(p.foreground)));
    // Keep the footer under the pointer even on the last page or after filtering.
    const grid = div().id("icon-grid").track_focus(this.grid).mx(s.x.inset).w(cell * COLUMNS).h(cell * ROWS).flex();
    if (matches.length) grid.flex_wrap().content_start();
    else grid.items_center().justify_center().text_color(p.muted).text_size(s.text).child("No matching icons");
    grid.children(matches.slice(start, start + PAGE).map((name, i) => {
      const here = start + i === at, on = name === now;
      const button = tool({ id: `icon ${name}`, icon: name, name, on, zone: "float", size: cell, ring: here && this.grid.is_focused(), act: () => this.pick(name) })
        .aria_selected(on).on_mouse_move(({ position }, cx) => {
          // Filtering and Tab can redraw a cell under a stationary pointer.
          const point = `${Math.round(position.x)},${Math.round(position.y)}`, moved = this.pointer && this.pointer !== point;
          this.pointer = point;
          if (moved && this.at !== start + i) { this.at = start + i; cx.notify(); }
        });
      return here && !on ? button.bg(p.popover_hover) : button;
    }));
    const turn = (/** @type {number} */ by) => tool({ id: `page ${by}`, icon: by < 0 ? "chevron-left" : "chevron-right", name: by < 0 ? "Previous page" : "Next page", zone: "float",
      act: cx => { this.at = ((page + by + pages) % pages) * PAGE; cx.notify(); } });
    const foot = div().mx(s.x.inset).h(s.head).flex().items_center().text_size(s.small).text_color(p.muted);
    if (pages > 1) foot.child(turn(-1));
    foot.child(div().flex_1().min_w(0).truncate().text_center().child(matches[at] ?? ""));
    if (pages > 1) foot.child(div().text_color(p.dim).child(`${page + 1} / ${pages}`)).child(turn(1));
    return div().w(this.width).py(4).child(search).child(grid).child(foot);
  }
}
