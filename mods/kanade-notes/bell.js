// The copy nobody sees, 0 px, always there: it reminds, takes away the notes done long ago, says what the page would
// while it is hidden, and does what the commands ask. From the author's own kumi-notes (MIT), the reminders' part.
import { focused, layoutOptions, machines, notify, run, spaces, watchFolder } from "herdr";
import { commands, listen } from "./bus.js";
import { diskFor, folder } from "./disk.js";
import { lateness } from "./due.js";
import { closedOf, expire, noteOf, past, remember } from "./items.js";
import { names } from "./names.js";
import { option } from "./options.js";
import { check, leadOf, nextMoment } from "./remind.js";
import { publish, setRight, withPage } from "./right.js";
import { asked, changed, some, undoable, undoNotes, wish, writing } from "./share.js";
import { Store } from "./store.js";

/** @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("./items.js").Data} Data */
/** ms: the longest wait between two looks (a sleep, midnight); after a watch that failed; how long a notification stays. */
const LOOK = 30_000, AGAIN = 30_000, ON_SCREEN = 20_000;
/** @type {Record<string, number>} */
const DAYS = { week: 7, fortnight: 14, month: 30 };
const hash = (/** @type {string} */ text) => { let n = 0; for (let i = 0; i < text.length; i++) n = (n * 31 + text.charCodeAt(i)) | 0; return n; };

export class Bell {
  /** @param {AsyncContext} cx */
  constructor(cx) {
    this.store = new Store(diskFor(() => changed.send({ by: this })));
    this.seen = ""; this.turn = 0;
    /** The option as the last look found it. @type {unknown} */ this.keep = undefined;
    commands(cx, {
      new: () => this.ask({ write: true }), undo: cx => undoNotes(this.store, cx),
      "*": (cx, command) => { if (command === "open") this.ask({}); else if (command.startsWith("open:")) this.open(command.slice(5).split(",").filter(Boolean), cx); },
    });
    this.stopChanges = listen(cx, changed, ({ by }, cx) => { if (by !== this) this.reload(cx); });
    cx.spawn(async cx => {
      // The names of the spaces come with this computer's layout; without it for long, go on.
      for (let i = 0; i < 20 && machines().find(m => m.name === null)?.layout !== "ready"; i++) await cx.sleep(500);
      await this.store.load();
      this.look(cx);
      cx.notify();
    });
    this.watch(cx);
  }

  /** Another window, or the person's own editor. @param {AsyncContext} cx */
  watch(cx) {
    cx.spawn(async cx => {
      for (;;) {
        try { if (!(await watchFolder(folder())).length) return; } catch { await cx.sleep(AGAIN); }
        const { text } = this.store;
        await this.store.load();
        if (this.store.text !== text) { changed.send({ by: this }); this.look(cx); cx.notify(); }
      }
    });
  }

  /** @param {AsyncContext} cx */
  reload(cx) { cx.spawn(async cx => { await this.store.load(); this.look(cx); cx.notify(); }); }

  /** What the page would say. After the paint. @param {import("gpui-kit").Context} cx */
  render(cx) {
    const now = JSON.stringify([focused()?.space, spaces().map(s => [s.id, s.name]), layoutOptions()?.keep_done, layoutOptions()?.reminder, option("hide_names")]);
    if (now === this.seen || !this.store.ready) return;
    this.seen = now;
    cx.timer.after(0, cx => this.look(cx));
  }

  /* ---------- reminders, old notes ---------- */

  words = { title: (/** @type {string} */ text) => names("title", text), place: (/** @type {string | null} */ id) => id === null ? "Everywhere" : names("space", spaces().find(s => s.id === id)?.name || this.store.data.spaces[id]?.name || "A closed space") };

  /** What is to be written now, if anything. @param {Data} data @param {Date} now @returns {{ data: Data, result: { notice: import("./remind.js").Notice | null, gone: number, before: Data, after: Data } } | null} */
  due(data, now) {
    // Unread, the option deletes nothing: what is gone doesn't come back.
    const days = DAYS[String(layoutOptions()?.keep_done)], known = remember(data, spaces()), kept = days ? expire(known, now, days, [...writing.values()]) : known;
    const found = check(kept, now, leadOf(layoutOptions()?.reminder), this.words);
    if (!found && kept === data) return null;
    return { data: found?.data ?? kept, result: { notice: found?.result ?? null, gone: known.items.length - kept.items.length, before: known, after: kept } };
  }

  /** The wall clock is read each time: after a sleep, what went by is told at the first look. In memory first: most of the time there is nothing to do. @param {AsyncContext} cx */
  look(cx) {
    const { store } = this, keep = layoutOptions()?.keep_done, chosen = this.keep !== undefined && this.keep !== keep, turn = ++this.turn;
    this.keep = keep;
    if (!store.ready) return;
    this.say();
    if (store.writable && this.due(store.data, new Date())) cx.spawn(async () => {
      const done = await store.transact(data => this.due(data, new Date()));
      if (!done) return;
      if (done.notice) notify({ title: done.notice.title, body: done.notice.body, level: "info", timeout: ON_SCREEN, action: { name: `kanade-notes.open:${done.notice.ids.slice(0, 20).join(",")}` } });
      // The option was changed just now: that is what took them away.
      if (chosen && done.gone) undoable(`${some(done.gone, "done note")} removed`, done.before, done.after);
      this.say();
    });
    const now = new Date(), wait = Math.max(200, Math.min(LOOK, nextMoment(store.data, now, leadOf(layoutOptions()?.reminder)) - now.getTime() + 20));
    cx.timer.after(wait, cx => { if (this.turn === turn) this.look(cx); });
  }

  /** The words and the mark of the strip. `rev` follows the notes that are due, not how many are left: a mark once seen stays out until another note is due. */
  say() {
    const space = focused()?.space, now = new Date();
    const left = this.store.data.items.filter(i => i.done === null && (i.space === null || i.space === space) && !past(i, now)), due = left.map(i => [i.id, i.due, lateness(i.due, now)]).filter(([, , state]) => state);
    const state = due.some(([, , state]) => state === "late") ? "late" : due.length ? "today" : null;
    publish("notes", { text: `${left.length} to do`, state, rev: due.length ? hash(JSON.stringify(due.sort())) : 0 });
  }

  /* ---------- commands ---------- */

  /** Shows the page, and tells it what to do there. @param {{ notes?: string[], write?: boolean, space?: string }} o */
  ask({ notes = [], write = false, space = focused()?.space ?? "" }) {
    wish.now = { notes, write, space, at: Date.now() };
    if (space) setRight(withPage(space, "notes"));
    asked.send(null);
  }

  /** A click on a reminder. @param {string[]} ids @param {AsyncContext} cx */
  open(ids, cx) {
    cx.spawn(async () => {
      await this.store.load();
      const { data } = this.store, notes = ids.filter(id => noteOf(data, id)), first = noteOf(data, notes[0]);
      if (!first) { notify({ title: "This note is gone", level: "info" }); return; }
      const space = first.space && spaces().find(s => s.id === first.space);
      if (first.space && !space && !closedOf(data, spaces(), machines())(first.space)) { notify({ title: `${this.words.place(first.space)} isn’t available now`, level: "info" }); return; }
      if (space && focused()?.space !== space.id) run("space.select", { id: space.id });
      this.ask({ notes, ...(space && { space: space.id }) });
    });
  }
}
