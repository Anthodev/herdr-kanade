// What the copies of this mod say to each other: the page, which writes, and the bell, always there, which hears the
// commands. They share this module; other windows only share the file.
import { notify } from "herdr";
import { merge } from "./store.js";
import { offerUndo } from "./undo.js";
import { Signal } from "./bus.js";

/** @typedef {import("./items.js").Data} Data */
/** `notes`: to unfold, the first one gets the keyboard; `write`: a new note; `at`: when it was asked. @typedef {{ notes: string[], write: boolean, space: string, at: number }} Asked */

/** The file changed: `by` wrote it, the others read it again. `now`: the person asked for it, it doesn't wait for the pointer to leave. @type {Signal<{ by: object | null, now?: boolean }>} */
export const changed = new Signal();
/** Something to show, in `wish`: a page that starts late finds it too. @type {Signal<null>} */
export const asked = new Signal();
/** @type {{ now: Asked | null }} */ export const wish = { now: null };
/** The note each page writes in: it doesn't go for having been done long ago. @type {Map<object, string>} */
export const writing = new Map();

/** The last action that can be taken back, as the data before and after it: store.js's merge() puts the difference on what is there by then. @type {{ last: { before: Data, after: Data } | null }} */
export const history = { last: null };
/** @param {string} name what was done @param {Data} before @param {Data} after @param {string} [tab] */
export function undoable(name, before, after, tab) {
  history.last = { before, after };
  offerUndo("kanade-notes", name, null, tab);
}

/** The bell normally does this. A standalone tab can do it too when Notes is off.
 * @param {import("./store.js").Store} store @param {import("gpui-kit").AsyncContext} cx */
export function undoNotes(store, cx) {
  const { last } = history;
  history.last = null;
  if (!last) { notify({ title: "Nothing to undo" }); return; }
  cx.spawn(async cx => {
    await store.transact(data => ({ data: merge(last.after, last.before, data), result: true }));
    if (store.failed || store.locked) notify({ title: "It couldn’t be undone", body: store.failed || store.locked, level: "error" });
    changed.send({ by: null, now: true });
    cx.notify();
  });
}

/** "1 note", "3 notes". @param {number} n @param {string} what */
export const some = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;
