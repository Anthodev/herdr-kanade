// The window itself: its head, its tabs, the page of a section, its foot. It isn't modal: what is behind is the preview.
import { div } from "gpui-kit";
import { appHome, closeOverlay, readTextFile, run, setShared, shared } from "herdr";
import { Signal, listen } from "./bus.js";
import { LATE, changed, choices, keysOf, reset } from "./choices.js";
import { Fields } from "./fields.js";
import { Floats, plateOf, tool } from "./float.js";
import { SAMPLE } from "./font-section.js";
import { icon } from "./icon.js";
import { LIST, shortcut } from "./keys.js";
import { List } from "./list.js";
import { MS, afterLayout, moving, slide } from "./motion.js";
import { Nav, toTerminal } from "./nav.js";
import { SECTIONS } from "./options.js";
import { rowsIn, sectionsNow } from "./sections.js";
import { plates } from "./segment.js";
import { parseObject } from "./settings.js";
import { sizes, windowSize, zoom } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("gpui-kit").NativeElement} El */

/** Around the plate: its shadow. A window is cut at its edges. */
export const MARGIN = 20;
/** The plate's own width, settings only: the shared `float.settings` also sizes the update details, which keep theirs. */
export const SETTINGS_WIDTH = 640;
/** The plate is never taller than this, nor than 80% of the window, nor than the room below where it stands. */
export const SETTINGS_MAX_HEIGHT = 700;
const HEIGHT_SHARE = 0.8;
const HEAD = 48, TABS = 32, GAP = 10, REST = 16, FOOT = 52, EDGE = 8, LEAST = 120, AGAIN = 2000;
/** The plate's width in a window this wide: as wide as may be, with room for both shadow margins. @param {number} width the window's, in px at zoom 1 */
export const settingsWidth = width => Math.max(0, Math.min(SETTINGS_WIDTH, Math.floor(width) - 2 * MARGIN));
/** The tallest the plate may stand in a window this high, its window-top at `top` (the root's, in px at zoom 1) and lifted by `lift` while it stands there. Pure. @param {number} height @param {number} top @param {number} [lift] */
export const settingsMaxHeight = (height, top, lift = 0) => {
  const tall = Math.max(0, Math.floor(height)), plateTop = Math.max(EDGE, top + MARGIN + lift);
  return Math.max(0, Math.min(SETTINGS_MAX_HEIGHT, Math.floor(tall * HEIGHT_SHARE), tall - EDGE - plateTop));
};
/** The lowest place that leaves room for a few rows, in px. @param {number} height the screen's */
export const lowest = height => Math.max(0, height - EDGE - MARGIN - HEAD - TABS - GAP - FOOT - LEAST);
const LAST = "kanade.settings.last";
/** What an Input keeps for itself: a binding as deep as it wins. */
const WHERE = "KanadeSettings", KEYS = { up: "kanade.settings.up", down: "kanade.settings.down" };

/** The window on screen. @type {Window | null} */
let live = null;
/** @type {Signal<string>} */ const asks = new Signal();
/** Asked again while it is there: it goes to a section, or closes if it has the keyboard. False when there is none. @param {string} section "" for none in particular */
export function asked(section) { if (live) asks.send(section); return live !== null; }

/** The tabs are one stop for the keyboard, with the ring on the one chosen. */
class Tabs extends List {
  /** @param {any} slot @param {any} item @param {any} o */
  block(slot, item, o) { this.ring = o.ring; return super.block(slot, item, { ...o, ring: false }); }
}

/** The rows of a section; those of the fonts end with a few signs of their family. */
class Page extends List {
  /** @param {Context} cx @param {{ width: number, here?: boolean, rail?: boolean, view?: { top: number, height: number } | null }} o */
  paint(cx, o) {
    const el = super.paint(cx, o), s = sizes(), p = palette(), base = `${this.id}@${this.epoch}`, { view } = o;
    for (const [key, slot] of this.slots) {
      const sample = /** @type {import("./font-section.js").FontRow} */ (slot.item).sample;
      if (!sample || slot.until !== undefined || (view && (slot.y > view.top + view.height + 60 || slot.y + slot.h < view.top - 60))) continue;
      el.child(slide(div().id(`${base}/${key}/sample`).absolute().right(s.x.end).w(SAMPLE).h(slot.h).top(slot.on ? slot.y : slot.foot).opacity(slot.on ? 1 : 0).overflow_hidden().flex().items_center().justify_end(), "top")
        .child(div().whitespace_nowrap().font_family(sample.family).text_size(s.text).line_height("20px").text_color(p.muted).child(sample.text)));
    }
    return el;
  }
}

/** With no row in use, the cursor waits on the tabs: nothing is lit, and the first arrow goes to the first row. */
class Keys extends Nav {
  rest() { this.cursor = { list: "tabs", key: "tabs", n: 0 }; }
  /** @param {boolean} inside @param {Context} cx */
  over(inside, cx) { if (!inside && !this.keyboard) this.rest(); super.over(inside, cx); }
}

export class Window {
  /** @param {AsyncContext} cx @param {{ overlay?: string, section?: string, top?: number }} props */
  constructor(cx, { overlay = "", section = "", top = 0 }) {
    live = this;
    this.overlay = overlay; /** The window's own top, in px at zoom 1. */ this.top = top; this.closing = false;
    this.floats = new Floats(cx); this.fields = new Fields();
    this.tabs = new Tabs({ id: "tabs", zone: "float" });
    this.back = new List({ id: "reset", zone: "float" }); this.herdr = new List({ id: "herdr", zone: "float" }); this.trouble = new List({ id: "trouble", zone: "float" });
    /** @type {Map<string, { list: Page, at: number }>} */ this.pages = new Map([...Object.keys(SECTIONS), "updates"].map(id => [id, { list: new Page({ id: `page-${id}`, zone: "float", floats: this.floats, fields: this.fields }), at: 0 }]));
    this.now = this.known(section || kept()); /** The page on its way out. @type {{ from: string, way: number, on: boolean, n: number } | null} */ this.turn = null; this.turns = 0;
    /** @type {Record<string, boolean>} */ this.open = {};
    /** @type {Record<string, string>} */ this.find = {};
    /** @type {Record<string, boolean>} */ this.all = {};
    /** @type {string[] | null} */ this.held = null;
    /** @type {string[]} */ this.kept = [];
    /** What keeps the row in use where it is when the density changes. */ this.lift = 0;
    /** @type {boolean | null} */ this.compact = null;
    /** Where the middle of each row was. @type {Map<string, number>} */ this.mids = new Map();
    this.finding = ""; this.last = "";
    this.box = 0; /** Why settings.json can't be written, or "". */ this.broken = ""; this.watching = false;
    this.nav = new Keys(cx, () => [this.tabs, this.page(this.now).list, this.back, this.herdr], { floats: this.floats, fields: this.fields, width: SETTINGS_WIDTH + 2 * MARGIN, leave: () => this.close() });
    this.ears = [
      listen(cx, asks, (section, cx) => { if (section) this.go(section, cx); else if (this.holds()) { this.close(); return; } this.take(); cx.notify(); }),
      listen(cx, choices.said, (_, cx) => { this.look(cx); cx.timer.after(LATE, cx => { choices.settle(); cx.notify(); }); cx.notify(); }),
    ];
    cx.timer.after(0, cx => this.look(cx));
  }

  /** Whether the keyboard is here. */
  holds() { return this.nav.handle.is_focused() || this.fields.active() !== null || this.floats.isOpen(); }
  /** The keyboard comes here with any press, but not out of a field. */
  take() { if (!this.fields.active()) this.nav.handle.focus(); }
  close() {
    if (this.closing) return;
    this.closing = true;
    if (kept() !== this.now) setShared(LAST, this.now);
    if (this.holds()) toTerminal();
    closeOverlay(this.overlay);
  }
  /** Closed, whoever did it. */
  gone() {
    if (live === this) live = null;
    for (const stop of this.ears) stop();
  }

  /* ---------- the sections ---------- */

  /** @param {string} section one there is */
  known(section) { const all = sectionsNow(); return all.some(({ id }) => id === section) ? section : all[0].id; }
  /** @param {string} section */
  page(section) { return /** @type {{ list: Page, at: number }} */ (this.pages.get(section)); }
  /** @param {string} section @param {Context | AsyncContext} cx */
  go(section, cx) {
    const to = this.known(section), from = this.now;
    if (to === from) return;
    const all = sectionsNow().map(({ id }) => id), n = ++this.turns, old = this.page(from), next = this.page(to);
    old.at = old.list.offset; this.finding = ""; this.now = to; this.kept = [];
    next.list.still(); next.list.scrollTo(next.at);
    this.turn = moving() ? { from, way: all.indexOf(to) > all.indexOf(from) ? 1 : -1, on: false, n } : null;
    if (this.turn) cx.timer.after(MS.ghost + 40, cx => { if (this.turn?.n === n) { this.turn = null; cx.notify(); } });
    this.nav.rest();
    cx.notify();
  }

  /* ---------- what the rows ask (sections.js, Win) ---------- */

  get inside() { return this.nav.inside; }
  /** @param {string} key @param {Context} cx */
  flip(key, cx) {
    const open = this.open[key] = !this.open[key], field = `${key}/find`;
    // A long list opens ready to be written in.
    if (key.startsWith("o-font:")) { this.finding = open ? field : ""; this.find[key] = ""; this.all[key] = false; if (open) this.page(this.now).list.reveal(field); }
    this.take(); cx.notify();
  }
  /** Any choice. `row`: where it was made; the pointer may not have moved on it yet. @param {() => void} f @param {Context} cx @param {string} [row] */
  pick(f, cx, row) {
    if (row && this.nav.cursor?.key !== row) this.nav.cursor = { list: this.page(this.now).list.id, key: row, n: 0 };
    this.last = this.nav.cursor?.key ?? this.last; f(); this.take(); cx.notify();
  }

  /* ---------- settings.json ---------- */

  /** Says when it can't be read, and until it can: a choice would be refused. @param {Context | AsyncContext} cx */
  look(cx) {
    if (this.watching || this.closing) return;
    this.watching = true;
    cx.spawn(async cx => {
      for (;;) {
        const text = await readTextFile(`${appHome()}/settings.json`).catch(e => String(e)), broken = text?.trim() && !parseObject(text) ? "settings.json can’t be read" : "";
        if (!broken && this.broken) choices.trouble = "";
        if (broken !== this.broken) { this.broken = broken; cx.notify(); }
        if (!broken) break;
        await cx.sleep(AGAIN);
        if (this.closing) break;
      }
      this.watching = false;
    });
  }

  /* ---------- drawing ---------- */

  /** @param {Context} cx */
  render(cx) {
    const s = sizes(), size = windowSize(), width = settingsWidth(size?.width ?? 1200), said = this.broken || choices.trouble;
    this.now = this.known(this.now);
    const { list } = this.page(this.now);
    list.set(rowsIn(this.now, this));
    this.settle(list, s);
    if (said) this.trouble.set([{ key: "trouble", icon: "triangle-alert", state: "late", ink: "front", name: this.broken || "This choice wasn’t kept", desc: this.broken ? "Nothing is written over it. Mend it by hand, then choose." : said, title: said }]);
    // The plate fits under the cap for where it actually stands; what is over scrolls. The 64 px floor only keeps a dragged-too-low plate usable, past the cap.
    const more = said ? this.trouble.height + GAP : 0, fixed = HEAD + TABS + GAP + FOOT + more;
    const room = Math.max(64, settingsMaxHeight(size?.height ?? 900, this.top, this.lift) - fixed);
    // Under the pointer the foot stays where it is, whatever the section becomes.
    const held = this.nav.inside && ["reset", "herdr"].includes(this.nav.cursor?.list ?? "") && this.box > 0;
    const box = this.box = Math.min(room, held ? this.box : list.height + REST);
    const body = div().flex_none().w(width).on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.take(); })
      .child(slide(div().id("pages").relative().w(width).h(box).overflow_hidden().children(this.sheets(cx, width, box)), "height"))
      .child(this.foot(cx, width));
    if (said) body.child(div().w(width).h(more).child(this.trouble.draw(cx, { width })));
    const plate = plateOf(slide(div().id("plate").relative().w(width).h(fixed + box).overflow_hidden(), "height")).role("dialog").accessibility_label("Layout settings")
      .child(this.head()).child(this.strip(cx, width)).child(body);
    const root = this.nav.attach(div().px(MARGIN).pt(MARGIN + this.lift).pb(MARGIN).child(plate)).key_context(`${LIST} ${WHERE}`)
      .on_mouse_move((e, cx) => this.placed(e, cx))
      .on_action(KEYS.down, (_e, cx) => this.leaveField(1, cx)).on_action(KEYS.up, (_e, cx) => this.leaveField(-1, cx));
    return root.child(afterLayout("born", cx => {
      cx.bind_keys(Object.entries(KEYS).map(([keystroke, action]) => ({ keystroke, action, context: `${WHERE} > Input` })));
      this.nav.focus("tabs"); this.nav.keyboard = false; cx.notify();
    }));
  }

  /** What the window is moved by. */
  head() {
    const s = sizes(), p = palette();
    return div().id("head").relative().h(HEAD).flex_none().cursor_grab()
      .child(div().absolute().left(s.x.icon).top(HEAD / 2 - 8).child(icon("sliders-horizontal", { ink: p.foreground })))
      .child(div().absolute().left(s.x.name).right(60).top(HEAD / 2 - 10).truncate().text_size(s.text).line_height("20px").font_weight(550).text_color(p.foreground).child("Layout settings"))
      .child(div().absolute().right(14).top((HEAD - s.tool) / 2).child(tool({ id: "close", icon: "x", name: "Close (Esc)", zone: "float", act: () => this.close() })));
  }

  /** @param {Context} cx @param {number} width */
  strip(cx, width) {
    const s = sizes(), all = sectionsNow(), at = all.findIndex(({ id }) => id === this.now), to = (/** @type {number} */ by) => (/** @type {Context} */ cx) => { const next = all[at + by]; if (next) this.go(next.id, cx); };
    this.tabs.set([{ key: "tabs", h: TABS, keys: { left: to(-1), right: to(1) }, say: "Sections", draw: () => div().px(s.x.inset).child(plates({
      id: "sections", label: "Sections", items: all.map(({ id, name }) => ({ key: id, label: name })), on: this.now, height: TABS, zone: "float", ring: this.tabs.ring ? this.now : null,
      pick: (id, _e, cx) => { this.go(id, cx); this.take(); this.nav.keyboard = false; },
    })) }]);
    return div().h(TABS).mb(GAP).flex_none().child(this.tabs.draw(cx, { width }));
  }

  /** The page, and the one that leaves by the other side. @param {Context} cx @param {number} width @param {number} box @returns {El[]} */
  sheets(cx, width, box) {
    const { turn } = this;
    const sheet = (/** @type {string} */ id, /** @type {number} */ left) => slide(div().id(`sheet-${id}`).absolute().top(0).left(left).w(width).h(box), "left").child(this.page(id).list.scroll(cx, { width, max: box }));
    if (!turn) return [sheet(this.now, 0)];
    const out = sheet(turn.from, turn.on ? -turn.way * width : 0), come = sheet(this.now, turn.on ? 0 : turn.way * width);
    return turn.on ? [out, come] : [out, come, afterLayout(`turn${turn.n}`, cx => { turn.on = true; cx.notify(); })];
  }

  /** @param {Context} cx @param {number} width */
  foot(cx, width) {
    const top = (FOOT - sizes().row) / 2 - 2, name = sectionsNow().find(({ id }) => id === this.now)?.name ?? "", can = keysOf(this.now).some(changed), left = Math.round(width * 0.46);
    this.back.set([{ key: "reset", icon: "rotate-ccw", name: "Reset this section", ink: can ? "rest" : "low", act: cx => { if (can) this.pick(() => reset(this.now, name), cx); } }]);
    this.herdr.set([{ key: "herdr", icon: "settings", name: "Herdr’s own settings", detail: shortcut("app.settings"), title: "Sounds, keys, machines and the rest", act: () => { run("app.settings"); } }]);
    return div().relative().w(width).h(FOOT).flex_none()
      .child(div().absolute().left(0).top(top).w(left).child(this.back.draw(cx, { width: left })))
      .child(div().absolute().left(left).top(top).w(width - left).child(this.herdr.draw(cx, { width: width - left })));
  }

  /* ---------- what must not move ---------- */

  /** Another density makes the rows above lower or higher: the plate goes the other way. @param {Page} list @param {import("./sizes.js").Sizes} s */
  settle(list, s) {
    const key = this.nav.inside && this.nav.cursor?.list === list.id ? this.nav.cursor.key : this.last, mids = new Map([...list.slots].filter(([, slot]) => slot.until === undefined).map(([key, slot]) => [key, slot.y + ("desc" in slot.item && slot.item.desc ? s.row : slot.h) / 2]));
    const was = this.mids.get(key), now = mids.get(key);
    if (this.compact !== null && this.compact !== s.compact && was !== undefined && now !== undefined) this.lift = Math.max(-MARGIN, Math.min(2 * MARGIN, this.lift + was - now));
    this.compact = s.compact; this.mids = mids;
  }

  /** The window was dropped elsewhere: it has more room below, or less. @param {import("gpui-kit").MouseMoveEvent} e @param {Context} cx */
  placed(e, cx) {
    if (e.pressed_button || !e.local_position) return;
    const top = Math.round((e.position.y - e.local_position.y) / zoom());
    if (Math.abs(top - this.top) > 1) { this.top = top; cx.notify(); }
  }

  /** From the field of a list to the row below or above. @param {1 | -1} by @param {Context} cx */
  leaveField(by, cx) {
    const { list } = this.page(this.now), at = list.items.findIndex(item => item.key === this.finding), next = list.items[at + by];
    if (at < 0 || !next) return;
    this.fields.finish(cx, false); this.nav.focus(next.key); cx.notify();
  }
}

/** The section it was left on. Not in localStorage: a window has another one each time it opens. */
const kept = () => String(shared(LAST) ?? "");
