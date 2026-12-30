// When a note is due: the usual days, a month, an hour. It floats under its row, and applies as it is chosen.
import { div } from "gpui-kit";
import { MONTHS, addDays, addMonths, dateOf, dayOf, hourText, monthGrid, nextMonday, parseTime, shortDay, timeOf, weekday, withTime } from "./due.js";
import { Fields } from "./fields.js";
import { tool } from "./float.js";
import { List } from "./list.js";
import { Nav } from "./nav.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").NativeElement} El */
/** `due`: what it is now; `set`: what was chosen. @typedef {{ label: string, due(): string | null, set(due: string | null, cx: Context): void }} Subject */

const PAD = 12, CELL = 26, HEAD = 28, HOUR = 36, WEEK = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
/** @type {Record<string, (day: string) => string>} */
const MOVES = { left: d => addDays(d, -1), right: d => addDays(d, 1), up: d => addDays(d, -7), down: d => addDays(d, 7), pageup: d => addMonths(d, -1), pagedown: d => addMonths(d, 1) };

export class Calendar {
  /** @param {import("gpui-kit").AsyncContext} cx @param {import("./float.js").Floats} floats */
  constructor(cx, floats) {
    const run = (/** @type {(cx: Context) => void} */ f) => floats.call(f);
    this.floats = floats; this.fields = new Fields();
    this.days = new List({ id: "days", zone: "float", run }); this.hour = new List({ id: "hour", zone: "float", fields: this.fields, run });
    // Its own keyboard: the panel's wouldn't know the field.
    this.nav = new Nav(cx, () => [this.days, this.hour], { fields: this.fields, width: sizes().float.menu, leave: cx => floats.close(cx), first: e => this.key(e.keystroke) });
    /** @type {Subject | null} */ this.subject = null;
    this.month = ""; this.day = "";
    /** The keyboard is in the month. */ this.inside = false;
    /** The hour as it is typed. */ this.typed = ""; this.writing = false; this.wrong = false;
  }

  /** @param {Context} cx @param {string} slot @param {Subject} subject @param {{ x: number, y: number }} at */
  open(cx, slot, subject, at) {
    const due = subject.due();
    Object.assign(this, { subject, day: due?.slice(0, 10) ?? dayOf(new Date()), inside: false, typed: due ? hourText(due) : "", writing: false, wrong: false });
    this.month = this.day;
    this.days.still(); this.hour.still();
    this.floats.custom(cx, slot, {
      width: sizes().float.menu, label: subject.label, draw: cx => this.draw(cx),
      key: ({ keystroke }) => { if (keystroke !== "tab" && keystroke !== "shift-tab") return false; this.tab(keystroke === "tab" ? 1 : -1); return true; },
      opened: () => { this.nav.focus(this.chosen()); this.nav.keyboard = this.floats.current?.byKeys ?? false; },
    }, at);
  }

  /** The usual days. @returns {[name: string, day: string | null][]} */
  usual() { const now = new Date(), today = dayOf(now); return [["Today", today], ["Tomorrow", addDays(today, 1)], ["Next week", nextMonday(now)], ["No date", null]]; }
  chosen() { const day = this.subject?.due()?.slice(0, 10) ?? null; return (day && this.usual().find(([, d]) => d === day)?.[0]) || "Today"; }

  /* ---------- what it does ---------- */

  /** Applies the hour: alone, it is for today. False when what is written isn't one. @param {Context} cx */
  settle(cx) {
    const { subject } = this, hour = parseTime(this.typed), due = subject?.due() ?? null;
    this.wrong = hour === null;
    if (!subject || hour === null) return false;
    if (timeOf(due) !== hour) subject.set(due || hour ? withTime(due ?? dayOf(new Date()), hour) : null, cx);
    return true;
  }
  /** @param {string} day @param {Context} cx */
  choose(day, cx) {
    this.day = this.month = day;
    this.subject?.set(withTime(day, parseTime(this.typed) ?? ""), cx);
  }
  /** It closed, by a press elsewhere maybe: what was typed counts. @param {Context} cx */
  shut(cx) {
    if (!this.subject) return;
    const id = this.fields.active();
    if (id) { this.fields.end(id); this.settle(cx); }
    this.subject = null; this.writing = false;
  }
  /** @param {number} by @param {Context} cx */
  turn(by, cx) { this.month = addMonths(`${this.month.slice(0, 8)}01`, by); cx.notify(); }

  /* ---------- the keyboard: the usual days, the month, the hour ---------- */

  /** Tab, forwards or back. @param {1 | -1} by */
  tab(by) {
    const id = this.fields.active(), at = this.inside ? 1 : id || this.nav.cursor?.list === "hour" ? 2 : 0, to = (at + by + 3) % 3;
    if (id) { this.fields.end(id); this.writing = false; this.floats.call(cx => { this.settle(cx); }); }
    this.nav.keyboard = true;
    if (to === 1) this.enter(); else { this.inside = false; if (to === 2) this.write(); else this.nav.focus(this.chosen()); }
    if (to === 1) this.nav.handle.focus();
  }
  enter() { this.inside = true; this.nav.cursor = null; }
  write() { this.writing = true; this.inside = false; this.nav.cursor = { list: "hour", key: "hour", n: 0 }; }
  /** The keys of the month. @param {string} key @returns {boolean} */
  key(key) {
    const { cursor } = this.nav;
    if (cursor) this.inside = false;
    if (cursor?.key === "No date" && key === "down") { this.enter(); return true; }
    if (!this.inside) return false;
    if (Object.hasOwn(MOVES, key)) { this.day = this.month = MOVES[key](this.day); return true; }
    if (key !== "enter" && key !== "space") return false;
    const { day } = this;
    this.floats.call(cx => this.choose(day, cx));
    return true;
  }

  /* ---------- what it looks like ---------- */

  /** @param {Context} cx */
  draw(cx) {
    const s = sizes(), p = palette(), width = s.float.menu, due = this.subject?.due() ?? null, now = new Date();
    this.days.set(this.usual().map(([name, day]) => ({
      key: name, icon: day ? "calendar" : "x", name, detail: day ? `${weekday(day)} ${shortDay(day, now)}` : "", state: (due?.slice(0, 10) ?? null) === day ? "chosen" : null,
      act: cx => { if (day && parseTime(this.typed) === null) { this.wrong = true; cx.notify(); return; } this.subject?.set(day && withTime(day, parseTime(this.typed) ?? ""), cx); this.typed = day ? this.typed : ""; this.floats.close(cx); },
    })));
    const field = this.hour.rowId("hour");
    this.hour.set([{
      key: "hour", h: HOUR, icon: "clock", name: this.typed || "Hour, like 14:30…", ink: this.typed ? undefined : "low", say: this.typed ? `Hour, ${this.typed}` : "Hour, optional", act: cx => { this.write(); cx.notify(); },
      edit: this.writing ? { value: this.typed, hint: "Hour, like 14:30…", label: "Hour, optional", typed: text => { this.typed = text; this.wrong = false; },
        save: (text, stay, cx) => {
          const typed = (text ?? this.typed).trim(), again = stay && parseTime(typed) === null;
          if (text !== null) this.typed = typed; else if (due) this.typed = hourText(due); else this.typed = "";
          if (!this.settle(cx) && again) return;
          if (this.fields.active() === field) this.fields.end(field);
          this.writing = false;
          if (stay) this.floats.close(cx);
        } } : null,
    }]);
    const hour = div().relative().mt(4).mb(6).child(this.hour.draw(cx, { width }));
    if (this.wrong) hour.child(div().absolute().right(s.x.end).top((HOUR - 20) / 2).text_size(s.small).line_height("20px").text_color(p.foreground).role("alert").child("Not a time"));
    return this.nav.attach(div().w(width).pt(6).child(this.days.draw(cx, { width })).child(this.grid(due, dayOf(now))).child(hour));
  }

  /** The month: always six weeks, so that nothing moves from one to the other. @param {string | null} due @param {string} today */
  grid(due, today) {
    const s = sizes(), p = palette(), cell = (s.float.menu - 2 * PAD) / 7, month = this.month.slice(0, 7), ring = this.inside && this.nav.keyboard && !this.fields.active();
    const turn = (/** @type {string} */ id, /** @type {string} */ icon, /** @type {string} */ name, /** @type {number} */ by) => tool({ id, icon, name, zone: "float", size: HEAD, act: cx => this.turn(by, cx) });
    const name = `${MONTHS[Number(this.month.slice(5, 7)) - 1]} ${this.month.slice(0, 4)}`;
    const head = div().flex().items_center().h(HEAD).child(turn("month/before", "chevron-left", "Month before", -1))
      .child(div().flex_1().text_center().text_size(s.text).line_height("20px").font_weight(550).text_color(p.foreground).child(name)).child(turn("month/after", "chevron-right", "Month after", 1));
    const names = div().flex().children(WEEK.map(day => div().w(cell).text_center().text_size(s.small).line_height("20px").text_color(p.muted).child(day)));
    const days = monthGrid(this.month), weeks = Array.from({ length: 6 }, (_, w) => div().flex().children(days.slice(w * 7, w * 7 + 7).map(day => {
      const date = dateOf(day), on = due?.slice(0, 10) === day, here = day === today, held = ring && day === this.day;
      const el = div().id(`day/${day}`).relative().w(cell).h(CELL).rounded(s.radius.row).flex().items_center().justify_center().text_size(s.text).line_height("20px")
        .role("button").accessibility_label(`${weekday(day)} ${date.getDate()} ${MONTHS[date.getMonth()]}${here ? ", today" : ""}`).aria_selected(on)
        .text_color(day.startsWith(month) ? p.foreground : p.muted).hover(e => e.bg(p.popover_hover))
        .on_mouse_down("left", (_e, cx) => { this.day = day; this.enter(); this.nav.keyboard = false; cx.notify(); })
        .on_click(() => this.floats.call(cx => this.choose(day, cx))).child(String(date.getDate()));
      if (here) el.font_weight(700).child(div().absolute().bottom(2).left(cell / 2 - 6).w(12).h(2).rounded(1).bg(p.foreground));
      if (on) el.bg(p.raised);
      if (on || held) el.child(div().absolute().inset_0().rounded(s.radius.row).border(held ? 2 : 1).border_color(p.accent));
      return el;
    })));
    return div().px(PAD).pt(2).child(head).child(names).children(weeks);
  }
}
