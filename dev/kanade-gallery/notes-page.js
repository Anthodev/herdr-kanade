// The other page: a list to reorder, titles and a long text written in place, steps to tick.
import { div } from "gpui-kit";
import { Fields } from "./fields.js";
import { Floats } from "./float.js";
import { List } from "./list.js";
import { Nav } from "./nav.js";
import { Page } from "./page.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("./list.js").Item} Item @typedef {{ id: string, text: string, done?: boolean, body?: string }} Note */
const log = (/** @type {string} */ what) => console.log(`GALLERY ${Date.now()} notes ${what}`);

export class Page2 {
  /** @param {import("gpui-kit").AsyncContext} cx */
  constructor(cx) {
    this.floats = new Floats(cx); this.fields = new Fields(); this.page = new Page("notes");
    this.list = new List({ id: "notes", floats: this.floats, fields: this.fields });
    this.nav = new Nav(cx, () => [this.list], { floats: this.floats, fields: this.fields, width: 320 });
    /** @type {Note[]} */ this.notes = [{ id: "a", text: "Answer the review" }, { id: "b", text: "Measure 80 rows", body: "The slide must stay under **15 ms**.\nThen write it down." }, { id: "c", text: "Compare both pages side by side" }, { id: "d", text: "Renew the certificate" }, { id: "e", text: "Write the release notes" },
      ...Array.from({ length: 24 }, (_, i) => ({ id: `z${i}`, text: `Something for later, ${i + 1}` }))];
    /** @type {string | null} */ this.edit = null; this.open = "b"; this.next = 1;
  }

  /** @param {string} id @param {Context} cx */
  write(id, cx) { this.edit = id; cx.notify(); }

  /** @param {Note} note @returns {Item} */
  row(note) {
    const { id } = note, at = () => this.notes.findIndex(x => x.id === id), flip = (/** @type {Context} */ cx) => { this.open = this.open === id ? "" : id; cx.notify(); };
    const tick = (/** @type {Context} */ cx) => { note.done = !note.done; cx.notify(); }, remove = (/** @type {Context} */ cx) => { this.notes = this.notes.filter(x => x !== note); cx.notify(); };
    return {
      key: `n-${id}`, name: note.text, icon: "sticky-note", gone: note.done, state: null, detail: note.done ? "done" : "", act: flip, unfold: flip, open: this.open === id, drop: true,
      edit: this.edit === id ? { value: note.text, label: "Note", save: (text, _stay, cx) => { log(`save ${id} ${text}`); if (text?.trim()) note.text = text.trim(); this.edit = null; cx.notify(); } } : null,
      keys: { space: tick, delete: remove, f2: cx => this.write(id, cx), e: cx => this.writeBody(note, cx), n: cx => this.write("new", cx) },
      acts: [{ id: "tick", icon: note.done ? "rotate-ccw" : "check", name: note.done ? "Put it back" : "Mark as done", act: tick }, { id: "edit", icon: "pen-line", name: "Edit", act: cx => this.write(id, cx) }, { id: "more", icon: "ellipsis", name: "More", act: cx => this.list.menu(cx, `n-${id}`) }],
      menu: { label: note.text, rows: m => [{ key: "tick", icon: "check", name: "Mark as done", detail: "Space", act: m.go(tick) }, { key: "edit", icon: "pen-line", name: "Edit the title", detail: "F2", act: m.go(cx => this.write(id, cx)) }, { key: "x", gap: 8, icon: "trash-2", name: "Delete", detail: "Del", act: m.go(remove) }] },
      move: (by, cx) => { const i = at(), j = i + by; if (j < 0 || j >= this.notes.length) return; [this.notes[i], this.notes[j]] = [this.notes[j], this.notes[i]]; cx.notify(); },
      drag: {
        start: cx => { this.was = [...this.notes]; log(`drag ${id}`); cx.notify(); },
        over: (key, below, cx) => { const rest = this.notes.filter(x => x.id !== id), i = rest.findIndex(x => `n-${x.id}` === key); if (i < 0) return; rest.splice(i + Number(below), 0, note); this.notes = rest; cx.notify(); },
        end: (ok, cx) => { if (!ok) this.notes = this.was ?? this.notes; log(`drop ${ok} ${this.notes.slice(0, 6).map(x => x.id)}`); cx.notify(); },
      },
    };
  }

  /** @param {Note} note @param {Context} cx */
  writeBody(note, cx) { this.open = note.id; this.fields.begin(cx, `body-${note.id}`, { value: note.body ?? "", hint: "Write a note…", multi: true }, { save: (text, _stay, cx) => { log(`body ${JSON.stringify(text)}`); note.body = text ?? note.body; this.nav.handle.focus(); cx.notify(); } }); }

  /** @param {Note} note @returns {Item} */
  body(note) {
    const s = sizes(), p = palette(), id = `body-${note.id}`, on = this.fields.active() === id;
    return { key: `t-${note.id}`, act: on ? undefined : cx => this.writeBody(note, cx), say: "The note", draw: width => {
      const box = div().pt(5).pb(5).pl(s.x.name).pr(s.x.end).text_size(s.text).line_height(`${s.line}px`).text_color(p.muted);
      return on ? box.child(this.fields.element(id, { width: width - s.x.name - s.x.end, size: s.text, line: s.line, label: "Note" })) : box.child(note.body ?? "");
    } };
  }

  /** @param {Context} cx */
  render(cx) {
    const { nav } = this, p = palette(), s = sizes();
    this.list.set([
      { key: "new", icon: "plus", name: "New note", ink: "low", drop: true, act: cx => this.write("new", cx), edit: this.edit === "new" ? { value: "", label: "New note", hint: "What to remember…", save: (text, stay, cx) => {
        if (text?.trim()) this.notes.unshift({ id: `new${this.next++}`, text: text.trim() });
        log(`new ${text} ${stay}`);
        if (!text?.trim() || !stay) this.edit = null;
        cx.notify();
      } } : null },
      ...this.notes.flatMap(note => [this.row(note), ...(this.open === note.id && (note.body || this.fields.active() === `body-${note.id}`) ? [this.body(note)] : [])]),
    ]);
    return nav.attach(div().relative().size_full().bg(p.chrome).child(this.page.root(div().size_full().bg(p.chrome).pt(s.page).child(this.list.scroll(cx, { width: nav.width, height: Math.max(0, nav.height - s.page) })), nav.width)));
  }
}
