// The page: the notes of this space, then those of everywhere. Nothing asks for confirmation, everything can be taken back.
import { div } from "gpui-kit";
import { checking, focused, layoutOptions, machines, notify, panes, run, shared, spaces } from "herdr";
import { commands, listen } from "./bus.js";
import { Calendar } from "./calendar.js";
import { diskFor } from "./disk.js";
import { dayOf, dueText, hourText, lateness, shortDay, timeOf } from "./due.js";
import { Fields } from "./fields.js";
import { Floats } from "./float.js";
import { spaceIcon } from "./icon.js";
import { add, changeSteps, closedGroups, closedOf, fitTitle, group, newId, noteOf, olds, past, patch, place, placeFirst, remove, step as stepNote, wordsOf, writeStep } from "./items.js";
import { List } from "./list.js";
import { PAD, reading, roomOf, sheet } from "./long.js";
import { isOn } from "./mods.js";
import { hidden, names } from "./names.js";
import { Nav } from "./nav.js";
import { Page } from "./page.js";
import { leadOf, toldFor } from "./remind.js";
import { menuSlot } from "./row.js";
import { asked, changed, some, undoable, undoNotes, wish, writing } from "./share.js";
import { sizes } from "./sizes.js";
import { Store, bothTexts, merge } from "./store.js";
import { textWidth } from "./text.js";
import { palette } from "./theme.js";
import { everyMinute } from "./time.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("./list.js").Item} Item @typedef {import("./row.js").RowSpec} RowSpec */
/** @typedef {import("./items.js").Data} Data @typedef {import("./items.js").Note} Note @typedef {import("./items.js").Step} Step */
/**
 * What is being written: a new note in `space`, a title, a step, the long text. `key`: its row. `value`: the text so far.
 * `fresh`: a step that isn't there yet, to go after the step `after`. `wrote`: the long text as this page last saved it.
 * @typedef {{ kind: "new" | "title" | "step" | "text", key: string, value: string, id: string, space: string | null, step: string, after: string | null, fresh: boolean, wrote: string }} Edit
 */
/** One drawing. What Herdr is asked for each note is asked once here: `later`, the option; `said`, a title as it may be shown. @typedef {{ data: Data, now: Date, here: string, isClosed: (id: string) => boolean, later: boolean, said: (text: string) => string, s: import("./sizes.js").Sizes }} Scene */

/** ms: how often a long text is saved while it is written; how long a wish waits for its space; a look at the file without a bell. */
const SAVE = 1000, WISH = 5000, POLL = 10_000;
const EVERYWHERE = "g-all";
const keyOf = (/** @type {string} */ id) => `n-${id}`;

export class NotesPage {
  /** @param {AsyncContext} cx */
  constructor(cx) {
    this.floats = new Floats(cx, { onClose: cx => this.calendar.shut(cx) }); this.fields = new Fields(); this.page = new Page("notes"); this.calendar = new Calendar(cx, this.floats);
    this.list = new List({ id: "notes", floats: this.floats, fields: this.fields });
    this.nav = new Nav(cx, () => [this.list], { floats: this.floats, fields: this.fields, width: 320 });
    this.store = new Store(diskFor(() => changed.send({ by: this })));
    /** What is unfolded, by key. @type {Record<string, boolean>} */ this.open = { [EVERYWHERE]: true };
    /** @type {Edit | null} */ this.edit = null;
    /** @type {string | null} */ this.goal = null;
    /** The day the rows are sorted for: at midnight they wait for the pointer to leave. */ this.day = new Date(); this.sorted = false;
    this.space = "";
    /** How far each space is scrolled. @type {Record<string, number>} */ this.tops = {};
    /** The long text that waits to be saved. @type {Edit | null} */ this.timed = null;
    /** The file changed under the pointer. */ this.stale = false;
    /** What a drag began with: the row is drawn again all along. @type {{ data: Data, open: boolean } | null} */ this.held = null;
    // The bell asks the sidebar, never a tab next to it. Off, there's no bell.
    this.wish = this.page.tab ? { now: null } : wish;
    if (checking()) return;
    commands(cx, { focus: () => this.nav.focus(), "*": (cx, command) => {
      if (!this.page.tab || isOn("notes")) return;
      if (command === "undo") undoNotes(this.store, cx);
      else if (command === "open") this.nav.focus();
      else if (command === "new" || command.startsWith("open:")) {
        this.wish.now = { notes: command.slice(5).split(",").filter(Boolean), write: command === "new", space: focused()?.space ?? "", at: Date.now() };
      }
    } });
    this.stopChanges = listen(cx, changed, ({ by, now }, cx) => { if (by !== this) this.reload(cx, now); });
    if (!this.page.tab) this.stopAsks = listen(cx, asked, (_nothing, cx) => cx.notify());
    else cx.timer.every(POLL, cx => { if (this.page.here() && !isOn("notes")) this.reload(cx); });
    everyMinute(cx);
    this.reload(cx, true);
  }

  /* ---------- the data ---------- */

  /** @param {AsyncContext | Context} cx @param {boolean} [now] */
  reload(cx, now = false) {
    // What another window did waits for the pointer to leave: nothing moves under it.
    if (!now && this.nav.inside) { this.stale = true; return; }
    this.stale = false;
    cx.spawn(async cx => { const { data, locked, ready } = this.store; await this.store.load(); if (this.store.data !== data || this.store.locked !== locked || !ready) cx.notify(); });
  }
  /** Shows a change and writes it. @param {Data} data @param {Context} cx */
  change(data, cx) {
    if (!this.store.writable || data === this.store.data) return;
    this.store.change(data);
    cx.notify();
    this.save(cx);
  }
  /** @param {AsyncContext | Context} cx */
  save(cx) { cx.spawn(async cx => { const { failed } = this.store; await this.store.save(); if (this.store.failed !== failed || this.store.locked) cx.notify(); }); }
  /** One that can be taken back. @param {string} name @param {Data} data @param {Context} cx */
  undoable(name, data, cx) { const before = this.store.data; if (!this.store.writable) return; this.change(data, cx); undoable(name, before, data, this.page.owner); }
  /** The page goes: what was being typed is kept. */
  async close() {
    this.stopChanges?.(); this.stopAsks?.();
    const { edit, fields } = this;
    if (edit && fields.active()) this.store.change(this.written(edit, edit.value));
    writing.delete(this);
    if (this.store.ready && this.store.pending) await this.store.save();
  }

  /* ---------- writing ---------- */

  /** @param {Partial<Edit> & { kind: Edit["kind"], key: string }} o @param {Context} cx */
  write(o, cx) {
    if (!this.store.writable) return;
    this.settle(cx);
    /** @type {Edit} */ const edit = { value: "", id: "", space: null, step: "", after: null, fresh: false, wrote: "", ...o };
    this.edit = edit;
    if (edit.id) writing.set(this, edit.id);
    this.nav.cursor = { list: this.list.id, key: edit.key, n: 0 };
    this.list.reveal(edit.key);
    cx.notify();
    if (edit.kind === "text") this.fields.begin(cx, this.list.rowId(edit.key), { value: edit.value, hint: "Write a note…", multi: true }, { typed: (text, cx) => this.typed(edit, text, cx), save: (text, _stay, cx) => this.keep(edit, text, cx) });
  }
  /** Ends what is being written, and keeps it. @param {Context} cx */
  settle(cx) { if (this.fields.active()) this.fields.finish(cx, false); this.edit = null; writing.delete(this); }
  /** Closes the field without a word: the next one can open at once. */
  end() { const id = this.fields.active(); if (id) this.fields.end(id); this.edit = null; writing.delete(this); }

  /** The data with what was written. @param {Edit} edit @param {string} typed @returns {Data} */
  written(edit, typed) {
    const { data } = this.store, text = typed.trim(), note = noteOf(data, edit.id), now = new Date();
    if (edit.kind === "new") return text ? add(data, edit.space, text, newId(), now) : data;
    if (edit.kind === "text") {
      if (!note) return text ? add(data, null, text, newId(), now) : data;
      const mine = typed.trimEnd();
      return mine === note.note ? data : patch(data, edit.id, { note: note.note === edit.wrote ? mine : bothTexts(mine, note.note) });
    }
    // Gone meanwhile, in another window: what was typed isn't lost for that.
    if (!note) return text ? add(data, edit.space, text, newId(), now) : data;
    if (!text) return data;
    if (edit.kind === "step") return writeStep(data, edit.id, edit.step, text, edit.after);
    return text === note.text ? data : patch(data, edit.id, fitTitle(text, note.note));
  }
  /** A long text is saved while it is written: nothing of it hangs on the window. @param {Edit} edit @param {string} text @param {Context} cx */
  typed(edit, text, cx) {
    edit.value = text;
    if (this.timed === edit) return;
    this.timed = edit;
    cx.timer.after(SAVE, cx => {
      this.timed = null;
      const note = noteOf(this.store.data, edit.id);
      if (this.edit !== edit || note?.note !== edit.wrote) return;
      const mine = edit.value.trimEnd();
      if (mine === edit.wrote) return;
      this.store.change(patch(this.store.data, edit.id, { note: mine })); edit.wrote = mine;
      this.save(cx);
    });
  }
  /** The long text: Escape and going elsewhere both keep it. @param {Edit} edit @param {string | null} text @param {Context} cx */
  keep(edit, text, cx) {
    if (this.edit !== edit) return;
    const data = this.written(edit, text ?? edit.value);
    this.end();
    this.change(data, cx);
    if (!this.nav.left) { this.nav.focus(keyOf(edit.id)); }
    cx.notify();
  }

  /** The field of a row, when it is the one being written. @param {string} key @param {string} label @param {string} hint @param {(data: Data, stay: boolean, cx: Context) => void} [next] after Enter, with something written @returns {import("./row.js").Edit | null} */
  field(key, label, hint, next) {
    const { edit } = this;
    if (edit?.key !== key || edit.kind === "text") return null;
    return { value: edit.value, label, hint, typed: text => { edit.value = text; }, save: (text, stay, cx) => {
      if (this.edit !== edit) return;
      const data = text === null ? this.store.data : this.written(edit, text), some = Boolean(text?.trim());
      // The next one opens in the same field.
      if (stay && some && edit.kind === "new") { edit.value = ""; this.change(data, cx); return; }
      this.end();
      this.change(data, cx);
      if (stay && some) next?.(data, stay, cx);
      cx.notify();
    } };
  }

  /* ---------- what is done to a note ---------- */

  /** @param {Note} t @param {Context} cx */
  tick(t, cx) {
    const now = Date.now(), done = t.done === null ? now : null;
    this.change(patch(this.store.data, t.id, { done, ...(done === null && { told: toldFor(t.due, now, leadOf(layoutOptions()?.reminder)) }) }), cx);
  }
  /** @param {string} id @param {string | null} due @param {Context} cx */
  setDue(id, due, cx) { this.change(patch(this.store.data, id, { due, told: toldFor(due, Date.now(), leadOf(layoutOptions()?.reminder)) }), cx); }
  /** @param {Note} t @param {Context} cx */
  drop(t, cx) { this.undoable("Note deleted", remove(this.store.data, [t.id]), cx); }
  /** @param {Note} t @param {Context} cx */
  writeText(t, cx) { this.open[keyOf(t.id)] = true; this.write({ kind: "text", key: `${keyOf(t.id)}/text`, id: t.id, value: t.note, wrote: t.note }, cx); }
  /** @param {string} id @param {string | null} after @param {Context} cx */
  newStep(id, after, cx) { this.open[keyOf(id)] = true; this.write({ kind: "step", key: `${keyOf(id)}/new`, id, step: newId(), after, fresh: true }, cx); }
  /** @param {Note} t @param {Step} s @param {Context} cx */
  dropStep(t, s, cx) { this.undoable("Step removed", changeSteps(this.store.data, t.id, steps => steps.filter(x => x.id !== s.id)), cx); }
  /** Backspace in an empty step takes it away, and goes on with the one before. @param {Note} t @param {Edit} edit @param {Context} cx */
  back(t, edit, cx) {
    const steps = noteOf(this.store.data, t.id)?.steps ?? [], at = edit.fresh ? edit.after === null ? steps.length : steps.findIndex(s => s.id === edit.after) + 1 : steps.findIndex(s => s.id === edit.step), was = steps[at - 1];
    this.end();
    if (!edit.fresh && steps[at]) this.dropStep(t, steps[at], cx);
    if (was) this.write({ kind: "step", key: `${keyOf(t.id)}/${was.id}`, id: t.id, step: was.id, value: was.text }, cx); else this.nav.focus(keyOf(t.id));
    cx.notify();
  }
  /** To a space, or to everywhere with null. @param {string} id @param {string | null} space @param {Context} cx */
  moveTo(id, space, cx) {
    if (noteOf(this.store.data, id)?.space === space) return;
    this.undoable(space === null ? "Now everywhere" : `Now in ${this.nameOf(space)}`, placeFirst(this.store.data, id, space, new Date()), cx);
  }
  /** @param {Note} t @param {Context} cx */
  pickDue(t, cx) {
    const s = sizes(), key = keyOf(t.id), item = /** @type {RowSpec | null} */ (this.list.item(key));
    if (!this.store.writable || !item) return;
    this.calendar.open(cx, menuSlot(this.list.rowId(key)), { label: `Due, ${names("title", t.text)}`, due: () => noteOf(this.store.data, t.id)?.due ?? null, set: (due, cx) => this.setDue(t.id, due, cx) }, { x: s.x.name - s.x.inset, y: s.row - 2 });
  }

  /* ---------- the agent of the tab ---------- */

  /** The one in front, else the first; not one that waits for an answer: this would be one. */
  agent() {
    const tab = focused()?.tab, all = panes().filter(p => p.tab === tab && p.terminal && p.app && p.status);
    const pane = all.find(p => p.focused) ?? all[0];
    return pane && pane.status !== "blocked" ? pane : null;
  }
  /** Writes in its input, and doesn't send. Herdr types in a terminal by pasting only: what was copied is put back. @param {string} text @param {Context} cx */
  give(text, cx) {
    const pane = this.agent(), was = cx.read_from_clipboard();
    if (!pane) return;
    run("pane.focus", { pane: pane.pane });
    cx.spawn(async cx => {
      for (let i = 0; i < 20 && focused()?.pane !== pane.pane; i++) await cx.sleep(25);
      cx.write_to_clipboard(text);
      // The system takes a moment to say it has it: pasted before, it would be nothing, or what was there.
      for (let i = 0; i < 20 && cx.read_from_clipboard() !== text; i++) await cx.sleep(25);
      const ready = cx.read_from_clipboard() === text && focused()?.pane === pane.pane && focused()?.terminal === pane.terminal;
      if (ready) run("terminal.paste"); else notify({ title: "The agent couldn’t be reached", level: "error" });
      await cx.sleep(200);
      if (was !== undefined && cx.read_from_clipboard() === text) cx.write_to_clipboard(was);
    });
  }

  /* ---------- the rows ---------- */

  /** @param {string} id */
  nameOf(id) { return names("space", spaces().find(s => s.id === id)?.name || this.store.data.spaces[id]?.name || "a closed space"); }
  /** @param {string} id */
  iconOf(id) { const all = spaces().map(s => s.id); return all.includes(id) ? spaceIcon(id, /** @type {any} */ (shared("kanade.spaceIcons")), all) : "folder"; }
  /** @param {string} key @param {Context} cx */
  flip(key, cx) { this.open[key] = !this.open[key]; cx.notify(); }
  /** @param {string} text */
  body(text) { return hidden() ? text.split("\n").map(line => line.trim() ? names("title", line) : line).join("\n") : text; }

  /** @param {Note} t @param {Scene} scene @returns {import("./float.js").MenuSpec} */
  menu(t, { now }) {
    return { label: names("title", t.text), rows: m => {
      const { data } = this.store, note = noteOf(data, t.id) ?? t, agent = this.agent(), pick = (/** @type {string} */ key, /** @type {string} */ icon, /** @type {string} */ name, /** @type {string | null} */ space) =>
        ({ key, lv: /** @type {const} */ (1), icon, name, state: note.space === space ? /** @type {const} */ ("chosen") : null, act: m.go(cx => this.moveTo(t.id, space, cx)) });
      const flip = (/** @type {Context} */ cx) => m.flip("move", cx);
      return [
        { key: "done", icon: note.done === null ? "check" : "rotate-ccw", name: note.done === null ? "Mark as done" : "Put it back", detail: "Space", act: m.go(cx => this.tick(note, cx)) },
        { key: "edit", icon: "pen-line", name: "Edit the title", detail: "F2", act: m.go(cx => this.write({ kind: "title", key: keyOf(t.id), id: t.id, space: note.space, value: note.text }, cx)) },
        { key: "due", gap: 8, icon: "calendar", name: "Due…", detail: dueText(note.due, now, true) || "no date", act: m.go(cx => this.pickDue(note, cx)) },
        { key: "text", icon: "file-text", name: note.note ? "Edit the note" : "Write a note", detail: "E", act: m.go(cx => this.writeText(note, cx)) },
        { key: "step", icon: "plus", name: "Add a step", act: m.go(cx => this.newStep(t.id, null, cx)) },
        agent && { key: "give", icon: agent.program, name: "Give to the agent", detail: names("label", agent.name || agent.program.name, agent.program.name), act: m.go(cx => this.give(wordsOf(note), cx)) },
        { key: "move", icon: "folder", name: "Move to", detail: note.space === null ? "every space" : this.nameOf(note.space), act: flip, unfold: flip, open: Boolean(m.opened.move) },
        ...(m.opened.move ? [pick("to-all", "layers", "Every space", null), ...spaces().map(s => pick(`to-${s.id}`, this.iconOf(s.id), names("space", s.name), s.id))] : []),
        { key: "delete", gap: 8, icon: "trash-2", name: "Delete", detail: "Del", act: m.go(cx => this.drop(note, cx)) }];
    } };
  }

  /** @param {Note} t @param {Scene} scene @returns {import("./row.js").Drag} */
  drag(t, scene) {
    const key = keyOf(t.id), { here, now } = scene;
    return {
      start: cx => { this.held = { data: this.store.data, open: Boolean(this.open[key]) }; this.open[key] = false; cx.notify(); },
      over: (to, below, cx) => {
        const { data } = this.store, over = noteOf(data, to.slice(2));
        if (to === "n-new") this.store.change(placeFirst(data, t.id, here, now));
        else if (to === EVERYWHERE && below) { this.open[EVERYWHERE] = true; this.store.change(placeFirst(data, t.id, null, now)); }
        else if (to === EVERYWHERE) this.store.change(place(data, t.id, here));
        else if (over) { const list = group(data, over.space, now).filter(i => i.id !== t.id); this.store.change(place(data, t.id, over.space, (below ? list[list.indexOf(over) + 1] : over)?.id ?? null)); }
        cx.notify();
      },
      end: (ok, cx) => {
        const { held } = this, { data } = this.store;
        this.held = null;
        if (!held) return;
        const before = held.data, space = noteOf(data, t.id)?.space ?? null;
        this.open[key] = held.open;
        if (before === data) { cx.notify(); return; }
        if (!ok) this.store.change(merge(data, before, data)); else if (space !== (noteOf(before, t.id)?.space ?? null)) undoable(space === null ? "Now everywhere" : `Now in ${this.nameOf(space)}`, before, data, this.page.owner);
        cx.notify();
        this.save(cx);
      },
    };
  }

  /** A note and what it unfolds. @param {Note} t @param {0 | 1 | 2} lv @param {Scene} scene @param {Item[]} out @param {{ gap?: number, closed?: boolean }} [o] */
  note(t, lv, scene, out, { gap = 0, closed = false } = {}) {
    const key = keyOf(t.id), { now, here, later, said, s } = scene, done = t.done !== null, old = past(t, this.day), open = Boolean(this.open[key]) && this.held === null, title = said(t.text) || "Untitled";
    const due = dueText(t.due, now, later), n = t.steps.filter(x => x.done).length, under = /** @type {1 | 2 | 3} */ (lv + 1);
    const flip = (/** @type {Context} */ cx) => this.flip(key, cx), tick = (/** @type {Context} */ cx) => this.tick(t, cx), retitle = (/** @type {Context} */ cx) => this.write({ kind: "title", key, id: t.id, space: t.space, value: t.text }, cx), text = (/** @type {Context} */ cx) => this.writeText(t, cx);
    const add = (/** @type {Context} */ cx) => this.begin(t.space === null, cx), hour = t.due && timeOf(t.due) ? hourText(t.due) : "";
    out.push({
      key, lv, gap, icon: "sticky-note", name: title, gone: done, state: done ? null : lateness(t.due, now), detail: done ? old ? shortDay(dayOf(new Date(Number(t.done))), now) : "done" : due,
      say: [title, done ? "done" : t.due ? `due ${due}${hour && !due.includes(hour) ? ` ${hour}` : ""}` : "", t.steps.length ? `${n} of ${some(t.steps.length, "step")}` : ""].filter(Boolean).join(", "),
      gauge: t.steps.length ? { value: n / t.steps.length * 100 } : null, act: flip, unfold: flip, open, menu: () => this.menu(t, scene), drop: !old && !closed,
      ...(!old && { drag: this.drag(t, scene), move: (by, cx) => { if (t.space !== null && by > 0) this.open[EVERYWHERE] ||= group(this.store.data, t.space, now).at(-1)?.id === t.id; this.change(stepNote(this.store.data, t.id, by, here, now), cx); } }),
      edit: this.field(key, "Note", ""), keys: { delete: cx => this.drop(t, cx), f2: retitle, space: tick, e: text, d: cx => this.pickDue(t, cx), n: add },
      acts: [{ id: "tick", icon: done ? "rotate-ccw" : "check", name: done ? "Put it back" : "Mark as done", act: tick }, { id: "edit", icon: "pen-line", name: "Edit", act: retitle }, { id: "more", icon: "ellipsis", name: "More", act: cx => this.list.menu(cx, key) }],
    });
    if (!open) return;
    // A title cut short is read whole here.
    if (textWidth(title, s.text) > roomOf(this.nav.width, lv) - 74) out.push({ key: `${key}/whole`, draw: () => sheet(lv, palette().foreground).child(title) });
    const body = `${key}/text`;
    if (this.edit?.key === body) out.push({ key: body, draw: width => sheet(lv, palette().foreground).child(this.fields.element(this.list.rowId(body), { width: roomOf(width, lv), size: s.text, line: s.line, label: `Note of ${title}` })) });
    else if (t.note) out.push({ key: body, draw: () => reading(`${key}/md`, this.body(t.note), lv), act: text, say: "The note", keys: { n: add } });
    /** @param {string} rowKey @param {string} [after] */
    const writer = (rowKey, after) => { const { edit } = this, field = this.field(rowKey, "Step", "What comes next…", (_data, _stay, cx) => this.newStep(t.id, after ?? edit?.step ?? null, cx)); return field && edit ? { ...field, back: (/** @type {Context} */ cx) => this.back(t, edit, cx) } : null; };
    const fresh = () => { if (this.edit?.key === `${key}/new`) out.push({ key: `${key}/new`, lv: under, icon: "circle", name: "New step", state: null, edit: writer(`${key}/new`) }); };
    for (const step of t.steps) {
      const at = `${key}/${step.id}`, turn = (/** @type {Context} */ cx) => this.change(changeSteps(this.store.data, t.id, steps => steps.map(x => x.id === step.id ? { ...x, done: !x.done } : x)), cx);
      const change = (/** @type {Context} */ cx) => this.write({ kind: "step", key: at, id: t.id, step: step.id, value: step.text }, cx), drop = (/** @type {Context} */ cx) => this.dropStep(t, step, cx), words = said(step.text) || "Untitled";
      out.push({
        key: at, lv: under, icon: "circle", name: words, gone: step.done, state: step.done ? "ticked" : null, say: words, check: step.done, act: turn, edit: writer(at, step.id), keys: { delete: drop, f2: change, n: add },
        acts: [{ id: "edit", icon: "pen-line", name: "Edit", act: change }, { id: "drop", icon: "x", name: "Remove the step", act: drop }],
        menu: { label: words, rows: m => [{ key: "edit", icon: "pen-line", name: "Edit", detail: "F2", act: m.go(change) }, { key: "drop", icon: "x", name: "Remove the step", detail: "Del", act: m.go(drop) }] },
      });
      if (this.edit?.after === step.id) fresh();
    }
    if (this.edit?.after === null || !t.steps.some(x => x.id === this.edit?.after)) fresh();
    if (!t.note && this.edit?.key !== body) out.push({ key: `${key}/write`, lv: under, icon: "pen-line", name: "Write a note", ink: "low", act: text, keys: { n: add } });
    out.push({ key: `${key}/add`, lv: under, icon: "plus", name: "Add a step", ink: "low", act: cx => this.newStep(t.id, t.steps.at(-1)?.id ?? null, cx), keys: { n: add } });
  }

  /** A new note, here or everywhere. @param {boolean} everywhere @param {Context} cx */
  begin(everywhere, cx) {
    if (everywhere) this.open[EVERYWHERE] = true;
    this.write({ kind: "new", key: everywhere ? "n-new*" : "n-new", space: everywhere ? null : this.space || null }, cx);
  }

  /** @param {Scene} scene @returns {Item[]} */
  rows(scene) {
    const { data, here, isClosed } = scene, day = this.day, own = group(data, here, day), all = group(data, null, day), old = olds(data, here, day), closed = closedGroups(data, isClosed, day), { store } = this;
    /** @type {Item[]} */ const out = [];
    const why = store.locked || store.failed, fold = (/** @type {string} */ key) => (/** @type {Context} */ cx) => this.flip(key, cx), open = this.open[EVERYWHERE], add = (/** @type {Context} */ cx) => this.begin(false, cx);
    if (why) out.push({ key: "n-why", draw: () => sheet(0, palette().foreground).pb(PAD * 2).role("alert").child(why) });
    out.push({ key: "n-new", drop: true, icon: "plus", name: "New note", ink: "low", act: add, edit: this.field("n-new", "New note", "What to remember…"), keys: { n: add } });
    own.forEach((t, i) => { this.note(t, 0, scene, out, { gap: i ? 0 : 6 }); });
    if (!own.length && !all.length) out.push({ key: "n-none", draw: () => sheet(0, palette().dim).child("Nothing to remember here. Press N anywhere in this list to write the first note.") });
    const plus = { icon: "plus", name: "New note, everywhere", act: (/** @type {Context} */ cx) => this.begin(true, cx) };
    out.push({ key: EVERYWHERE, drop: true, gap: 10, icon: "layers", name: "Everywhere", head: true, detail: all.length ? String(all.length) : "", say: `Everywhere, ${some(all.length, "note")} shown in every space`, act: fold(EVERYWHERE), unfold: fold(EVERYWHERE), open, keys: { n: add },
      acts: [{ id: "new", ...plus }], menu: { label: "Everywhere", rows: m => [{ key: "new", ...plus, act: m.go(plus.act) }] } });
    if (open) {
      if (this.edit?.key === "n-new*") out.push({ key: "n-new*", lv: 1, icon: "plus", name: "New note", ink: "low", edit: this.field("n-new*", "New note, everywhere", "What to remember…") });
      all.forEach(t => { this.note(t, 1, scene, out); });
      // The notes of a space that was closed wait here, under its name.
      for (const { id, notes } of closed) {
        const key = `g-${id}`, name = this.nameOf(id);
        const here_ = { icon: "corner-down-left", name: "Move here", act: (/** @type {Context} */ cx) => this.undoable(`${some(notes.length, "note")} moved here`, notes.reduce((data, t) => place(data, t.id, here), this.store.data), cx) };
        out.push({ key, lv: 1, icon: this.iconOf(id), name, ink: "low", detail: `${notes.length}, closed`, act: fold(key), unfold: fold(key), open: Boolean(this.open[key]), keys: { n: add },
          acts: [{ id: "here", ...here_ }], menu: { label: name, rows: m => [{ key: "here", ...here_, act: m.go(here_.act) }] } });
        if (this.open[key]) notes.forEach(t => { this.note(t, 2, scene, out, { closed: true }); });
      }
    }
    if (old.length) {
      const clear = { icon: "trash-2", name: "Clear", act: (/** @type {Context} */ cx) => this.undoable(`${some(old.length, "done note")} removed`, remove(this.store.data, old.map(t => t.id)), cx) };
      out.push({ key: "g-done", gap: 10, icon: "circle-check", name: "Done", ink: "low", detail: String(old.length), act: fold("g-done"), unfold: fold("g-done"), open: Boolean(this.open["g-done"]), keys: { n: add },
        acts: [{ id: "clear", ...clear }], menu: { label: "Done", rows: m => [{ key: "clear", ...clear, act: m.go(clear.act) }] } });
      if (this.open["g-done"]) old.forEach(t => { this.note(t, 1, scene, out); });
    }
    return out;
  }

  /* ---------- the page ---------- */

  /** What a drawing found and must be done after it. @param {Context} cx */
  after(cx) {
    const { edit, goal } = this, wanted = this.wish.now;
    if (this.stale && !this.nav.inside) cx.timer.after(0, cx => this.reload(cx));
    // What was being written isn't on this page any more: another space, a note gone. It is kept, and the keyboard stays where it went.
    if (edit && this.fields.active() && !this.list.has(edit.key)) cx.timer.after(0, cx => { if (this.edit === edit) { this.nav.left = true; this.settle(cx); cx.notify(); } });
    if (wanted && (wanted.space === this.space || Date.now() - wanted.at > WISH)) cx.timer.after(0, cx => this.grant(cx));
    if (goal && this.list.has(goal)) { this.goal = null; cx.timer.after(0, cx => { this.nav.focus(goal); cx.notify(); }); }
  }
  /** @param {AsyncContext} cx */
  grant(cx) {
    const wanted = this.wish.now;
    this.wish.now = null;
    if (!wanted || Date.now() - wanted.at > WISH) return;
    const { data } = this.store, first = noteOf(data, wanted.notes[0]);
    for (const id of wanted.notes) {
      const t = noteOf(data, id);
      if (!t) continue;
      this.open[keyOf(id)] = true;
      if (t.space !== this.space) this.open[EVERYWHERE] = true;
      if (t.space !== null && t.space !== this.space) this.open[`g-${t.space}`] = true;
      if (past(t, this.day)) this.open["g-done"] = true;
    }
    if (first) this.goal = keyOf(first.id);
    if (wanted.write) this.begin(false, /** @type {any} */ (cx));
    cx.notify();
  }

  /** @param {Context} cx */
  render(cx) {
    const { nav, list, store } = this, s = sizes(), p = palette(), here = focused()?.space ?? "", now = new Date();
    if (here !== this.space) {
      if (this.space) this.tops[this.space] = list.offset;
      list.still(); list.scrollTo(this.tops[here] ?? 0);
      this.space = here;
    }
    if (!nav.inside || !this.sorted) { this.day = now; this.sorted = true; }
    list.set(store.ready ? this.rows({ data: store.data, now, here, isClosed: closedOf(store.data, spaces(), machines()), later: layoutOptions()?.later_time === true, said: hidden() ? text => names("title", text) : text => text, s }) : []);
    if (!checking() && store.ready) this.after(cx);
    const drawn = list.scroll(cx, { width: nav.width, height: Math.max(0, nav.height - s.page) });
    return nav.attach(div().size_full().bg(p.chrome).child(this.page.root(div().size_full().bg(p.chrome).pt(s.page).child(drawn), nav.width)));
  }
}
