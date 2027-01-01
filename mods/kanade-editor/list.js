// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The one list. Each row has a place worked out from numbers: when the rows change, those that stay slide, the new
// ones open from the foot of the row above them, and those that go close up the same way.
import { div } from "gpui-kit";
import { ScrollHandle } from "gpui-base";
import { checking } from "herdr";
import { Arms } from "./arm.js";
import { MS, afterLayout, fade, hold, moving, onSize, once, slide } from "./motion.js";
import { menuOf, menuSlot, row, rowHeight } from "./row.js";
import { sizes, zoom } from "./sizes.js";
import { ruler } from "./text.js";
import { palette, skin } from "./theme.js";

/** @typedef {import("gpui-kit").NativeElement} El @typedef {import("gpui-kit").Context} Context @typedef {import("./row.js").RowSpec} RowSpec @typedef {import("./theme.js").Zone} Zone */
/**
 * What unfolds and isn't a row: code, a note, a calendar.
 * @typedef {object} BlockSpec
 * @property {string} key @property {number} [h] absent: measured, so the text may wrap as it likes @property {number} [gap] @property {number} [lv]
 * @property {(width: number) => El} draw @property {(cx: Context) => void} [act] @property {Record<string, (cx: Context) => void>} [keys]
 * @property {boolean} [front] @property {boolean} [drop] @property {string} [say]
 */
/** @typedef {RowSpec | BlockSpec} Item */
/** `foot`: where a new row starts. `on`: open. `until`: a row on its way out is drawn until then. @typedef {{ item: Item, y: number, h: number, n: number, on: boolean, foot: number, until?: number }} Slot */

/** Past this many rows, only those near what is seen are drawn: 200 took 17 ms of script. */
export const CAP = 80;
export const MARGIN = 600;
/** Beyond this from the view, a row is drawn with nothing for the pointer: that is two thirds of its cost. */
export const NEAR = 120;
/** The pointer has moved this far: it is a drag, not a click. */
const FAR = 5, EDGE = 24, STEP = 6, TICK = 30;

/** @param {Item} item @returns {item is BlockSpec} */
export const isBlock = item => "draw" in item;
/** Whether the keyboard stops on it. @param {Item} item */
export const stops = item => Boolean(item.act || item.keys || (!isBlock(item) && (item.unfold || item.menu || item.seg || item.edit || item.move || item.acts?.length)));

/**
 * Where everything stands, from where it stood. Pure.
 * @param {Map<string, Slot>} old @param {Item[]} items @param {(item: Item) => number} heightOf
 * @param {{ now: number, still: boolean }} o `still`: at once, nothing is born nor goes
 * @returns {{ slots: Map<string, Slot>, height: number, born: boolean }}
 */
export function place(old, items, heightOf, { now, still }) {
  /** @type {Map<string, Slot>} */ const slots = new Map();
  let y = 0, foot = 0, born = false;
  items.forEach((item, n) => {
    if (slots.has(item.key)) throw new Error(`List: two rows have the key "${item.key}"`);
    y += item.gap ?? 0;
    const was = old.get(item.key), here = was && was.until === undefined, h = heightOf(item);
    // Several new rows in a row open from the same line. One on its way out opens again from where it is.
    if (!still && (!was || (here && !was.on))) { slots.set(item.key, { item, y, h, n, on: false, foot: was?.foot ?? foot }); born = true; }
    else { slots.set(item.key, { item, y, h, n, on: true, foot }); foot = y + h; }
    y += h;
  });
  if (!still) {
    // A row that goes closes at the foot of what stays above it.
    let above = 0;
    for (const [key, was] of [...old].sort(([, a], [, b]) => a.y - b.y || a.n - b.n)) {
      const stays = slots.get(key);
      if (stays) { if (stays.on) above = stays.y + stays.h; continue; }
      const until = was.until ?? now + MS.ghost;
      if (until > now) slots.set(key, { ...was, y: above, on: false, until });
    }
  }
  return { slots, height: y, born };
}

/** The keys of what is drawn: everything up to CAP rows, else what is near the view. Pure. @param {Map<string, Slot>} slots @param {{ top: number, height: number } | null} view @param {string | null} [always] */
export function near(slots, view, always = null) {
  if (!view || slots.size <= CAP) return [...slots.keys()];
  const from = view.top - MARGIN, to = view.top + view.height + MARGIN;
  return [...slots].filter(([key, s]) => key === always || (s.y + s.h > from && s.y < to)).map(([key]) => key);
}

/** Over which row a drag is. Pure. @param {Map<string, Slot>} slots @param {string} held @param {number} y @returns {{ key: string, below: boolean } | null} */
export function overWhich(slots, held, y) {
  for (const [key, s] of slots) if (key !== held && s.until === undefined && "drop" in s.item && s.item.drop && y >= s.y && y < s.y + s.h) return { key, below: y > s.y + s.h / 2 };
  return null;
}

export class List {
  /**
   * In init() or an event, never in render().
   * @param {{ id: string, zone?: Zone, floats?: import("./float.js").Floats | null, fields?: import("./fields.js").Fields | null, run?: (f: (cx: Context) => void, cx: Context) => void }} o
   * `id`: unique in the view. `run`: calls what the rows were given (a menu calls it in the view that opened it).
   */
  constructor({ id, zone = "nav", floats = null, fields = null, run = (f, cx) => f(cx) }) {
    this.id = id; this.zone = zone; this.floats = floats; this.fields = fields; this.run = run;
    /** @type {import("./nav.js").Nav | null} */ this.nav = null;
    /** @type {Map<string, Slot>} */ this.slots = new Map();
    /** @type {Item[]} */ this.items = [];
    /** Of the blocks that say none. @type {Map<string, number>} */ this.measured = new Map();
    this.arms = new Arms();
    this.height = 0; this.width = 0; this.first = true; this.quiet = false; this.epoch = 0; this.gen = 0; this.born = false;
    this.scroller = ScrollHandle.new();
    /** A scroll asked for, until a layout has done it: a page that isn't shown is drawn without one, and loses it. @type {{ top: number, height: number, n: number, last: boolean } | null} */ this.going = null;
    this.asked = 0; /** The epoch last seen where it should be. */ this.settled = 0;
    /** Where the next drawing scrolls to. @type {{ top: number, height: number } | null} */ this.mark = null;
    /** @type {{ key: string, how: "near" | "middle" | "top" } | null} */ this.wanted = null;
    /** What was on screen at the last drawing. @type {{ top: number, height: number } | null} */ this.view = null;
    /** @type {{ key: string, fromX: number | undefined, from: number, grab: number, y: number, on: boolean, over: string, timer: import("gpui-kit").Task | null } | null} */ this.hand = null;
    /** In a float that has no Nav. @type {string | null} */ this.pointed = null;
    /** Only rows with something to reveal watch the pointer. @type {Set<string>} */ this.offers = new Set();
    /** @type {string | null} */ this.hovered = null;
    /** @type {import("./row.js").ActionPress} */ this.actionPress = { visibleAt: null, blocked: null };
    /** Where the pointer last was. @type {string | undefined} */ this.pointer = undefined;
    // Suppress only the click from this press, even if Escape came well before the release.
    this.dragged = false; this.plate = 0; this.hadPlate = false; this.swept = false; this.looking = false; this.ground = "";
  }

  /** The rows, top to bottom. In render(), before draw(). @param {(Item | null | undefined | false)[]} items */
  set(items) {
    const list = /** @type {Item[]} */ (items.filter(Boolean)), s = sizes(), now = Date.now();
    // Another density moves everything: at once.
    const ground = String(s.compact), fresh = !this.first && (this.quiet || (this.ground !== "" && this.ground !== ground)), still = this.first || fresh || !moving();
    // Under other ids nothing slides from where it was. Only then: a press and its release must find the same row, and without Motion nothing slides anyway.
    if (fresh) { this.epoch++; this.hovered = null; }
    this.ground = ground;
    const { slots, height, born } = place(this.slots, list, item => isBlock(item) ? item.h ?? this.measured.get(item.key) ?? s.line + 12 : rowHeight(item, s), { now, still });
    this.slots = slots; this.items = list; this.height = height; this.first = false; this.quiet = false;
    if (born && !this.born) this.gen++;
    this.born = born;
    if (this.hovered !== null && !this.has(this.hovered)) this.hovered = null;
    if (this.hand && !this.has(this.hand.key)) this.drop();
    const open = this.floats?.current?.slot;
    if (open?.startsWith(`${this.id}/`) && !list.some(item => menuSlot(this.rowId(item.key)) === open)) this.floats?.forget(open);
  }

  /** @param {string} key */
  rowId(key) { return `${this.id}/${key}`; }
  /** @param {string} key */
  has(key) { const slot = this.slots.get(key); return Boolean(slot && slot.until === undefined); }
  /** @param {string} key @returns {Item | null} */
  item(key) { return this.has(key) ? /** @type {Slot} */ (this.slots.get(key)).item : null; }
  /** The next set() moves nothing: another space, another page. */
  still() { this.quiet = true; }
  /** How far it is scrolled, in px. To keep, and to give back to scrollTo(). */
  get offset() { return this.scroller.offset().y; }
  /** @param {number} top */
  scrollTo(top) { this.mark = { top: Math.max(0, top), height: 0 }; }
  /** Brings a row in sight at the next drawing. `near`: as little as needed. @param {string} key @param {"near" | "middle" | "top"} [how] */
  reveal(key, how = "near") { this.wanted = { key, how }; }
  /** Opens a row's own menu at its end: for a “More” action. @param {Context} cx @param {string} key @param {boolean} [byKeys] */
  menu(cx, key, byKeys = false) {
    const item = this.item(key);
    if (!item || isBlock(item) || !item.menu || !this.floats) return;
    const s = sizes(), x = (item.lv ?? 0) * s.x.level;
    this.floats.open(cx, menuSlot(this.rowId(key)), /** @type {any} */ (menuOf(item)), { x: s.x.name - s.x.inset + (byKeys ? 0 : Math.max(0, this.width - s.x.name - x - s.float.menu)), y: rowHeight(item, s) - 1 }, byKeys);
  }

  /**
   * The rows alone, as high as they are: the scrolling is someone else's. Give `view` past 80 rows.
   * @param {Context} cx @param {{ width: number, here?: boolean, rail?: boolean, view?: { top: number, height: number } | null }} o @returns {El}
   */
  draw(cx, o) { return once(() => this.paint(cx, o)); }
  /** @param {Context} cx @param {{ width: number, here?: boolean, rail?: boolean, view?: { top: number, height: number } | null }} o @returns {El} */
  paint(cx, { width, here = false, rail = false, view = null }) {
    const s = sizes(), paint = palette(), look = skin(this.zone, paint), at = this.nav?.at(this) ?? null, float = this.zone === "float";
    this.width = width;
    this.sweep(cx);
    const base = `${this.id}@${this.epoch}`, held = this.hand?.on ? this.hand.key : null;
    this.offers.clear();
    if (this.nav?.inside === false) this.hovered = null;
    // In a float, the pointer and the keyboard move the same plate.
    const frontKey = float && (at || this.pointed) ? at?.key ?? this.pointed : this.items.find(item => item.front)?.key ?? null;
    const el = div().id(base).relative().w_full().h(this.height);
    el.child(this.sel(base, frontKey, look.front, s));
    const order = near(this.slots, view, held).map(key => /** @type {Slot} */ (this.slots.get(key))).sort((a, b) => Number(a.item.key === held) - Number(b.item.key === held));
    for (const slot of order) {
      const { item } = slot, { key } = item, gone = slot.until !== undefined, inHand = key === held, top = inHand && this.hand ? this.hand.y : slot.on || gone ? slot.y : slot.foot;
      const box = div().id(`${base}/${key}`).absolute().left(0).right(0).overflow_hidden().top(top).h(slot.on ? slot.h : 0).opacity(slot.on ? 1 : 0);
      if (inHand) hold(box, "top", "height"); else slide(box, "top", "height");
      const ring = Boolean(at?.ring && at.key === key), seen = !view || (slot.y + slot.h > view.top - 4 && slot.y < view.top + view.height + 4);
      const far = !seen && !(slot.y + slot.h > view.top - NEAR && slot.y < view.top + view.height + NEAR) && !ring && !inHand && !("edit" in item && item.edit);
      const watch = !rail && !gone && !far && held === null && slot.on && !isBlock(item) && !item.edit &&
        (item.unfold || item.hoverDetail || (!item.pin && item.acts?.length));
      if (watch) this.offers.add(key);
      el.child(fade(box).child(isBlock(item) ? this.block(slot, item, { width, ring, paint, s, gone }) : row(key === frontKey ? { ...item, front: true } : float && item.front ? { ...item, front: false } : item, {
        id: this.rowId(key), width, zone: this.zone, floats: this.floats, fields: this.fields, run: this.run, ring, here, rail, paint, s, look, dead: gone, lifted: inHand,
        armed: this.items.length && !gone && !isBlock(item) ? item.acts?.find(act => this.arms.is(`${key}/${act.id}`))?.id ?? null : null, quiet: held !== null, still: !seen || gone, far,
        actionPress: this.actionPress, hovered: watch ? this.hovered === key : undefined, onHover: watch ? (inside, cx) => this.hover(key, inside, cx) : undefined,
        press: (e, cx) => this.press(key, e, cx), aim: float ? (e, cx) => this.aim(key, e, cx) : undefined, dropped: () => this.dragged,
        arm: (act, cx) => { if (this.arms.press(`${key}/${act.id}`, cx)) this.run(cx => act.act(cx), cx); },
      })));
      if (!gone && !isBlock(item)) this.writing(el, item);
    }
    if (this.hovered !== null && !this.offers.has(this.hovered)) this.hovered = null;
    if (this.born) el.child(afterLayout(`${base}/born${this.gen}`, cx => { for (const slot of this.slots.values()) if (slot.until === undefined) slot.on = true; this.born = false; cx.notify(); }));
    if (this.hand) el.on_window_mouse_move((e, cx) => this.carry(e, cx)).on_window_mouse_up("left", (_e, cx) => this.letGo(true, cx));
    return el.children(ruler(base));
  }

  /**
   * The rows in an area of their own that scrolls. `max` in place of `height`: as high as its rows, up to that.
   * @param {Context} cx @param {{ width: number, height?: number, max?: number, here?: boolean, rail?: boolean }} o @returns {El}
   */
  scroll(cx, { width, height, max = Infinity, here = false, rail = false }) {
    const tall = Math.max(0, height ?? Math.min(max, this.height)), last = Math.max(0, this.height - tall);
    let top = Math.min(last, this.scroller.offset().y);
    const mark = this.aimed(top, tall) ?? this.going;
    if (mark && mark !== this.going) this.going = { ...mark, n: ++this.asked, last: false };
    if (mark) top = Math.max(0, Math.min(last, mark.top));
    const view = this.view = { top, height: tall }, id = `${this.id}/scroll`;
    const area = div().id(id).relative().w(width).h(tall).overflow_y_scroll().track_scroll(this.scroller).child(this.draw(cx, { width, here, rail, view }));
    if (mark) {
      // A handle only scrolls to a child: this one, unseen, is what must be in sight.
      area.child(div().absolute().left(0).top(Math.max(0, mark.top)).w(1).h(Math.max(1, mark.height || tall)));
      this.scroller.scroll_to_item(1);
      area.child(afterLayout(`${id}/there${this.asked}`, cx => this.arrived(last, cx)));
      // All other rows: nobody has to see them at the wrong place.
      if (this.settled !== this.epoch && top > 0) area.opacity(0);
    } else this.settled = this.epoch;
    return div().id(`${id}/box`).w(width).h(tall).flex_none().on_scroll_wheel((_e, cx) => this.look(cx)).child(area);
  }

  /** After the layout of a scroll: once more when it isn't there. @param {number} last how far it can go @param {Context} cx */
  arrived(last, cx) {
    const { going } = this;
    if (!going) return;
    const there = Math.abs(this.offset - Math.min(going.top, last)) <= 1, unseen = this.settled !== this.epoch;
    this.going = there || going.last ? null : { ...going, n: ++this.asked, last: true };
    if (this.going === null) this.settled = this.epoch;
    if (this.going || unseen) cx.notify();
  }

  /** What to bring in sight now, given where it is. @param {number} top @param {number} tall @returns {{ top: number, height: number } | null} */
  aimed(top, tall) {
    const { wanted, mark } = this;
    this.wanted = null; this.mark = null;
    if (mark) return { top: Math.min(mark.top, Math.max(0, this.height - tall)), height: tall };
    const slot = wanted ? this.slots.get(wanted.key) : null;
    if (!wanted || !slot || slot.until !== undefined) return null;
    if (wanted.how === "near" && slot.y >= top && slot.y + slot.h <= top + tall) return null;
    // Under the first row, nothing else to see.
    const over = slot.n === 0 ? slot.y : 0;
    const to = wanted.how === "top" ? slot.y - over : wanted.how === "middle" || slot.h > tall ? slot.y - Math.max(0, (tall - slot.h) / 2) : slot.y - over < top ? slot.y - over : slot.y + slot.h - tall;
    return { top: Math.max(0, Math.min(to, Math.max(0, this.height - tall))), height: tall };
  }

  /** The wheel turned: another drawing at once if what is seen gets near the end of what was drawn, else a moment later if other rows are now in sight. @param {Context} cx */
  look(cx) {
    const drift = () => this.view ? Math.abs(this.scroller.offset().y - this.view.top) : 0;
    if (this.slots.size > CAP && drift() > MARGIN / 4) cx.notify();
    if (this.looking) return;
    this.looking = true;
    cx.timer.after(60, cx => { this.looking = false; if (drift() > NEAR / 2) cx.notify(); else if (drift() >= 1) this.settle(cx); });
  }
  /** A small move: only if other marks should breathe now. @param {Context} cx */
  settle(cx) {
    const { view } = this;
    if (!view) return;
    const breathing = (/** @type {number} */ from) => [...this.slots.values()].filter(s => !isBlock(s.item) && s.item.state === "working" && s.y + s.h > from && s.y < from + view.height).map(s => s.item.key).join();
    if (breathing(this.scroller.offset().y) !== breathing(view.top)) cx.notify();
  }

  /** The plate of the current row. One that was away comes back in place, without crossing the list. @param {string} base @param {string | null} key @param {import("./color.js").Color} ink @param {import("./sizes.js").Sizes} s */
  sel(base, key, ink, s) {
    const slot = key === null || (this.hand?.on && this.hand.key === key) ? null : this.slots.get(key), on = Boolean(slot && slot.until === undefined && !isBlock(slot.item));
    if (on && !this.hadPlate) this.plate++;
    this.hadPlate = on;
    const plate = div().id(`${base}/sel${this.plate}`).absolute().rounded(s.radius.row).right(s.x.inset);
    if (!on || !slot) return plate.top(0).h(0).opacity(0);
    return slide(plate.top(slot.y + 1).h(slot.h - 2).left(s.x.inset + (slot.item.lv ?? 0) * s.x.level).bg(ink), "top", "height", "left");
  }

  /** @param {Slot} slot @param {BlockSpec} item @param {{ width: number, ring: boolean, paint: import("./theme.js").Palette, s: import("./sizes.js").Sizes, gone: boolean }} o */
  block(slot, item, { width, ring, paint, s, gone }) {
    const { key } = item, id = this.rowId(key), el = div().id(`${id}/block`).relative().w_full();
    let inner = item.draw(width);
    if (item.h === undefined && !gone) {
      inner = onSize(div().id(`${id}/measure`).w_full().child(inner), (size, cx) => {
        const h = Math.ceil(size.height - 0.01);
        if (this.measured.get(key) === h) return;
        if (this.measured.size > 500) this.measured.clear();
        this.measured.set(key, h);
        cx.notify();
      });
    } else el.h(slot.h);
    el.child(inner);
    if (item.act && !gone) {
      const { act } = item;
      el.role("button").accessibility_label(item.say ?? "").on_mouse_down("left", (e, cx) => this.press(key, e, cx)).on_click((_e, cx) => this.run(act, cx));
    }
    if (ring) el.child(div().absolute().left(s.x.inset).right(s.x.inset).top(1).bottom(1).rounded(s.radius.row).border(2).border_color(paint.accent));
    return el;
  }

  /** Opens, feeds and closes the field of a row, once drawn: not in a render. @param {El} el @param {RowSpec} item */
  writing(el, item) {
    const { fields } = this, id = this.rowId(item.key);
    if (!fields || checking()) return;
    const { edit } = item, on = fields.active() === id;
    if (edit && !on) {
      el.child(afterLayout(`${id}/begin${fields.turn}`, cx => {
        if (fields.active() === id) return;
        // Always the row's last word, not that of the drawing which opened the field.
        const now = () => { const it = this.item(item.key); return it && !isBlock(it) && it.edit ? it.edit : edit; };
        fields.begin(cx, id, edit, {
          save: (text, stay, cx) => { this.run(cx => now().save(text, stay, cx), cx); if (!fields.active() && this.nav?.handle && globalThis.window?.is_window_active?.() !== false && !this.nav.left) this.nav.handle.focus(); },
          typed: (text, cx) => now().typed?.(text, cx),
          ...(edit.back && { back: cx => this.run(cx => now().back?.(cx), cx) }),
        });
      }));
    } else if (edit && fields.sent) el.child(afterLayout(`${id}/next${++fields.turn}`, () => fields.set(id, edit.value ?? "")));
    // Unless another one opened meanwhile: it has the keyboard.
    else if (!edit && on) el.child(afterLayout(`${id}/end${++fields.turn}`, cx => { if (fields.active() !== id) return; fields.end(id); if (!this.nav?.left) this.nav?.handle.focus(); cx.notify(); }));
  }

  /** Drops the rows that have closed: one wait for all of them. @param {Context} cx */
  sweep(cx) {
    if (this.swept || ![...this.slots.values()].some(slot => slot.until !== undefined)) return;
    this.swept = true;
    cx.timer.after(MS.ghost + 20, cx => { this.swept = false; cx.notify(); });
  }

  /* ---------- the pointer ---------- */

  /** A late leave must not hide a neighbour. Ignore callbacks from rows no longer interactive.
   * @param {string} key @param {boolean} inside @param {Context} cx */
  hover(key, inside, cx) {
    if (inside === (this.hovered === key) || (inside && (this.hand?.on || !this.offers.has(key)))) return;
    this.hovered = inside ? key : null;
    this.actionPress.visibleAt = null;
    cx.notify();
  }

  /** @param {string} key @param {import("gpui-kit").MouseButtonEvent} e @param {Context} cx */
  press(key, e, cx) {
    if (e.button === "left") this.dragged = false;
    this.nav?.point(this, key, cx);
    const item = this.item(key), slot = this.slots.get(key);
    if (!item || !slot || isBlock(item) || (!item.drag && !item.cancelOnMove) || e.button !== "left" || item.edit) return;
    const grab = (e.local_position?.y ?? 0) / zoom();
    // Compare window x: the press is on a row's inset target, the move on the list.
    this.hand = { key, fromX: e.position?.x ?? e.local_position?.x, from: slot.y + grab, grab, y: slot.y, on: false, over: "", timer: null };
    cx.notify();
  }

  /** The plate of a float follows the pointer when it really moves, not when a row slides under it. @param {string} key @param {import("gpui-kit").MouseMoveEvent} e @param {Context} cx */
  aim(key, e, cx) {
    const at = `${Math.round(e.position.x)},${Math.round(e.position.y)}`, moved = this.pointer !== undefined && this.pointer !== at;
    this.pointer = at;
    if (!moved || this.hand?.on) return;
    if (this.nav) this.nav.point(this, key, cx); else if (this.pointed !== key) { this.pointed = key; cx.notify(); }
  }

  /** @param {import("gpui-kit").MouseMoveEvent} e @param {Context} cx */
  carry(e, cx) {
    const { hand } = this;
    if (!hand) return;
    // Released outside the window.
    if (e.pressed_button !== "left") { this.letGo(false, cx); return; }
    const z = zoom(), y = e.local_position.y / z;
    if (!hand.on) {
      const x = e.position?.x ?? e.local_position.x;
      const dx = x === undefined || hand.fromX === undefined ? 0 : (x - hand.fromX) / z;
      if (Math.abs(dx) < FAR && Math.abs(y - hand.from) < FAR) return;
      const item = this.item(hand.key);
      if (!item || isBlock(item)) return;
      if (!item.drag) { if (item.cancelOnMove) this.dragged = true; return; }
      hand.on = true; this.dragged = true;
      const { drag } = item;
      this.floats?.close(cx, true);
      this.run(cx => drag.start(cx), cx);
      this.edge(cx);
    }
    this.follow(y, cx);
  }

  /** @param {number} y @param {Context} cx */
  follow(y, cx) {
    const { hand } = this, slot = hand && this.slots.get(hand.key);
    if (!hand || !slot) return;
    hand.from = y;
    hand.y = Math.max(0, Math.min(y - hand.grab, this.height - slot.h));
    const over = overWhich(this.slots, hand.key, y), now = over ? `${over.key} ${over.below}` : "", { item } = slot;
    if (over && now !== hand.over && !isBlock(item) && item.drag) { const { drag } = item; this.run(cx => drag.over(over.key, over.below, cx), cx); }
    hand.over = now;
    cx.notify();
  }

  /** Near an edge of what is seen, the list goes on by itself. @param {Context} cx */
  edge(cx) {
    const { hand } = this;
    if (!hand || !this.view) return;
    hand.timer = cx.timer.every(TICK, cx => {
      const { view } = this, top = this.scroller.offset().y;
      if (this.hand !== hand || !view) { hand.timer?.cancel(); return; }
      const y = hand.from - top, by = y < EDGE ? -STEP : y > view.height - EDGE ? STEP : 0, to = Math.max(0, Math.min(top + by, this.height - view.height));
      if (by && to !== top) { this.mark = { top: to, height: 0 }; this.follow(hand.from + to - top, cx); }
    });
  }

  /** @param {boolean} ok @param {Context} cx */
  letGo(ok, cx) {
    const { hand } = this;
    if (!hand) return;
    this.drop();
    const item = this.item(hand.key);
    if (hand.on && item && !isBlock(item) && item.drag) { const { drag } = item; this.run(cx => drag.end(ok, cx), cx); }
    cx.notify();
  }
  drop() { this.hand?.timer?.cancel(); this.hand = null; }
}
