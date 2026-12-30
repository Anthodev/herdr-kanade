// kanade-strip: around the pages of the right column. Its title, the icons of its mods, the head of the lower half, the
// window's buttons when the column is open. Lot 5.
//
// Blocks    `right-head` { part: "head" }, moves the window: the title, and the icons when option strip is "top";
//           `right-foot` { part: "foot" }: the icons, shown by the option when it is "bottom"; `low-head` { part: "low" }
// Commands  focus (Herdr's pane.go comes here), undo (what kanade.undo with by: "kanade-strip" asks for)
// Writes    kanade.right, by setRight(withPage(…)), setRight(withLow(…)) and so on; kanade.slide (through Pages);
//           kanade.mods, to turn one off or move it; kanade.modIcons to choose its icon; kanade.undo when one is hidden.
//           What was seen of the news stays in localStorage
// Runs      layout.select (Pages); kanade-core.reset-split; tab.new for a separate copy of a mod
// Reads     kanade.mods, kanade.found { v, mods: [{ id, name, overlay, author? }] }: someone else's mods there are to welcome;
//           kanade.modIcons, kanade.news.<id>, <mod>.news, <mod>.button; options strip, follow
// Files     main.js; strip.js (the icons, dragging), menus.js, halves.js, welcome.js (names, icons and news of the mods)
// Who does what  Anyone who wants a page writes kanade.right. In the space shown, `right-head` plays the change (follow());
//           kanade-core does all the rest without moving: another space, the halves, a closed column, a mod turned off
import { View, div } from "gpui-kit";
import { InputState, h_flex, v_flex } from "gpui-base";
import { checking, layout, props, run, window } from "herdr";
import { commands } from "./bus.js";
import { Floats, tool } from "./float.js";
import { below, closeLow, find, swap } from "./halves.js";
import { IconPicker } from "./icon-picker.js";
import { icon } from "./icon.js";
import { shortcut } from "./keys.js";
import { List } from "./list.js";
import { modMenu, modsMenu, moreMenu, move, openTab, reorder, space, unhide } from "./menus.js";
import { MODS, modsOn, setModIcon, tabOf } from "./mods.js";
import { fade } from "./motion.js";
import { Nav } from "./nav.js";
import { option } from "./options.js";
import { Pages } from "./page.js";
import { lowNow, newsOf, pageNow, setRight, withPage } from "./right.js";
import { sizes } from "./sizes.js";
import { Strip, beside, fit } from "./strip.js";
import { textWidth } from "./text.js";
import { palette } from "./theme.js";
import { face, known, look, unseen, urgent } from "./welcome.js";

const STACK = "right-stack", EMPTY = "Nothing in this column";
/** ms */
const WATCH = 200;

class Bar {
  /** @param {import("gpui-kit").AsyncContext} cx */
  constructor(cx) {
    this.part = props()?.part ?? "head";
    this.floats = new Floats(cx); this.title = new List({ id: "title", floats: this.floats });
    this.search = InputState.new({ placeholder: "Search mods…  Tab to browse" });
    this.search.on("change", (_e, cx) => this.floats.refresh(cx));
    this.picker = new IconPicker(cx, this, { label: "Mod icon", valid: id => known().includes(id),
      current: id => { const { icon } = face(id); return typeof icon === "string" ? icon : undefined; }, write: setModIcon });
    this.strip = new Strip({ floats: this.floats, menu: id => this.menu(id), mods: () => modsMenu(this.picker, this.search), more: moreMenu, reorder, up: () => this.part === "foot",
      pick: (id, e) => { if (e.modifiers?.shift) below(space(), id); else if (tabOf(id)) openTab(id); else setRight(withPage(space(), id)); } });
    this.nav = new Nav(cx, () => this.icons() ? [] : [this.title], { floats: this.floats, width: 320, first: (e, cx) => this.key(e, cx) });
    // Alt and an arrow, bound for every list: here they move the mod shown.
    this.nav.shift = (by, cx) => { const page = pageNow(space()); if (this.searching() || !this.icons() || !page) return false; move(page, by); this.nav.keyboard = true; cx.notify(); return true; };
    // One copy plays the changes: the head, there whatever the option says.
    this.pages = this.part === "head" ? new Pages({ stack: STACK, slides: id => Object.hasOwn(MODS, id) }) : null;
    /** The space whose page is in place. @type {string | null} */ this.settled = null;
    /** @type {import("gpui-kit").Task | null} */ this.watched = null;
    commands(cx, { focus: () => this.nav.focus(), undo: unhide });
  }

  /** A fading menu has already returned the keyboard. */
  searching() { return this.floats.isOpen() && this.floats.current?.spec?.search === this.search; }

  /** Whether the icons are in this block. */
  icons() { return this.part !== "low" && (this.part === "foot") === (option("strip") === "bottom"); }

  /** The page asked for, when the stack shows another one. @param {string | null} page @param {import("gpui-kit").Context} cx */
  follow(page, cx) {
    const { pages } = this, at = space();
    if (!pages || !page) return;
    // Another space: kanade-core shows its page, at once.
    if (this.settled !== at && pages.leaving) { pages.give(page); this.settled = at; return; }
    if (pages.now() === page) { this.settled = at; return; }
    if (this.settled !== at) return;
    // It stands in the other half: kanade-core moves it.
    if (!find(layout(), STACK)?.children?.some((/** @type {any} */ child) => child.id === page)) return;
    const order = modsOn(), from = order.indexOf(pages.now() ?? "");
    // A task begun here would still run inside the drawing.
    cx.timer.after(0, cx => pages.go(page, order.indexOf(page) > from ? 1 : -1, cx));
  }

  /** @param {string} id @returns {import("./float.js").MenuSpec} */
  menu(id) {
    return modMenu(id, cx => {
      if (this.icons()) this.strip.openMods(cx);
      else this.floats.open(cx, "here", modsMenu(this.picker, this.search), { x: 14, y: sizes().row + 15 });
    }, this.picker);
  }

  /** The tab list. @param {import("gpui-kit").KeyEvent} e @param {import("gpui-kit").Context} cx */
  key({ keystroke, is_held }, cx) {
    // Space must reach the native field, even when the strip has no page.
    if (this.searching()) return false;
    const { strip, nav } = this, at = space(), on = modsOn(), page = pageNow(at), away = page !== null && fit(on, nav.width).more.includes(page);
    if (strip.hand?.on) { if (keystroke === "escape") strip.letGo(false, cx); return true; }
    if (this.part === "low") return false;
    const to = beside(on, page, lowNow(at), keystroke);
    if (to) { nav.keyboard = true; setRight(withPage(at, to)); return true; }
    if (!this.icons()) return false;
    if (keystroke === "menu" || keystroke === "shift-f10") { if (page) strip.openMenu(page, cx); else strip.openMods(cx, true); return true; }
    if ((keystroke === "enter" || keystroke === "space") && !is_held) {
      // A mod whose icon opens a tab by default does so here too; an arrow above never does.
      if (away) { strip.openMore(cx, true); return true; }
      if (!page) { strip.openMods(cx, true); return true; }
      if (tabOf(page)) { openTab(page); return true; }
    }
    return false;
  }

  /** Whether the ring shows. Nothing says that the keyboard went to another mod: looked at while it does. @param {import("gpui-kit").Context} cx */
  ring(cx) {
    const { nav } = this, on = nav.keyboard && nav.handle.is_focused();
    if (on && !this.watched) {
      this.watched = cx.timer.every(WATCH, cx => { if (nav.keyboard && nav.handle.is_focused()) return; this.watched?.cancel(); this.watched = null; cx.notify(); });
    }
    return on && !this.floats.isOpen();
  }

  /** @param {string | null} page @param {string | null} low @param {import("gpui-kit").Context} cx */
  drawStrip(page, low, cx) {
    const { nav } = this, at = space(), slots = modsOn().map(id => {
      const { name, icon } = face(id), news = newsOf(id), here = id === page || id === low;
      if (here) look(id, at, news, cx);
      return { id, name, icon, text: news.text, state: here ? null : unseen(id, at, news) };
    });
    const { more } = fit(slots.map(slot => slot.id), nav.width);
    return this.strip.draw({ slots, page, low, width: nav.width, ring: this.ring(cx), hidden: urgent(slots.filter(slot => more.includes(slot.id)).map(slot => slot.state)) });
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const { nav, part } = this, s = sizes(), page = checking() ? "files" : pageNow(space()), low = checking() ? null : lowNow(space()), root = v_flex().relative().size_full().bg(palette().chrome);
    if (part === "foot") return nav.attach(root.pt(8).child(this.drawStrip(page, low, cx)));
    if (part === "low") {
      const one = low ? face(low) : null;
      if (low) look(low, space(), newsOf(low), cx);
      this.title.set([one && low ? { key: low, h: s.row + 6, name: one.name, icon: one.icon, head: true, ink: "front", detail: newsOf(low).text, menu: () => this.menu(low),
        acts: [{ id: "swap", icon: "arrow-up-down", name: "Swap the halves", act: () => swap(space()) }, { id: "close", icon: "x", name: "Close the lower half", act: () => closeLow(space()) }] } : null]);
      return nav.attach(root.child(this.title.draw(cx, { width: nav.width })).child(this.floats.slot("here")));
    }
    this.follow(page, cx);
    const own = Boolean(window()?.buttons), end = own ? 4 * s.act - 4 : s.act, name = page ? face(page).name : EMPTY, room = nav.width - s.x.name - s.x.end - end;
    // Its words are in names(), where one fades into the next.
    this.title.set([{ key: "title", name: "", say: name, title: textWidth(name, s.text, { heavy: true }) > room ? name : "", ...(page && { menu: () => this.menu(page) }) }]);
    root.pt(11).child(div().relative().h(s.row).child(this.title.draw(cx, { width: nav.width })).children(this.names(page, room))).child(this.buttons(own));
    if (this.icons()) root.child(div().mt(6).child(this.drawStrip(page, low, cx)));
    return nav.attach(root.child(this.floats.slot("here")));
  }

  /** The title of every mod, one over the other: only the one shown is seen. @param {string | null} page @param {number} room px */
  names(page, room) {
    const s = sizes(), p = palette();
    return [...modsOn(), null].map(id => {
      const { name, icon: glyph } = id ? face(id) : { name: EMPTY, icon: "blocks" }, ink = id ? p.foreground : p.muted;
      return fade(div().id(`name/${id ?? ""}`).absolute().inset_0().opacity(id === page ? 1 : 0)
        .child(div().absolute().left(s.x.icon).top((s.row - 16) / 2).child(icon(glyph, { ink })))
        .child(div().absolute().left(s.x.name).w(Math.max(0, room)).top((s.row - 20) / 2).truncate().text_size(s.text).line_height("20px").font_weight(550).text_color(ink).child(name)));
    });
  }

  /** The column's own button, then those of the window where the system draws none. @param {boolean} own */
  buttons(own) {
    const s = sizes(), keys = shortcut("kanade-core.right"), full = Boolean(window()?.maximized);
    const one = (/** @type {string} */ id, /** @type {string} */ glyph, /** @type {string} */ name, /** @type {string} */ command) => tool({ id, icon: glyph, name, size: s.act, act: () => { run(command); } });
    const box = h_flex().absolute().right(own ? 10 : 14).top(11 + (s.row - s.act) / 2).gap(2).child(one("hide", "panel-right", keys ? `Hide the column (${keys})` : "Hide the column", "kanade-core.right"));
    return own ? box.child(div().w(2)).child(one("min", "minus", "Minimize", "window.minimize")).child(one("max", "square", full ? "Restore" : "Maximize", "window.maximize")).child(one("shut", "x", "Close the window", "window.close")) : box;
  }
}

export default class RightColumn extends View {
  /** @param {any} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) { this.view = new Bar(cx); }
  /** @param {import("gpui-kit").Context} cx */
  render(cx) { return this.view?.render(cx) ?? div(); }
}
