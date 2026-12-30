// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The way back of something just done: said once, with "Undo" on it. kanade-core hears it, takes the words away and calls the
// command "undo" of the mod that did it.
import { notify, setShared } from "herdr";

export const UNDO = "kanade.undo";

/** `note`: its notification, which goes with it. @typedef {{ v: 1, by: string, name: string, at: number, note?: string, page?: string, tab?: string }} Undo */

/** @param {string} by the mod @param {string} name what was done, "Note deleted" @param {string | null} [page] its page in the right column, when only that copy can hear "undo"
 * @param {string} [tab] originating tab, for a mod turned off in the column */
export function offerUndo(by, name, page = null, tab) {
  const note = notify({ title: name, body: "Undo", action: { name: "kanade-core.undo" } });
  setShared("kanade.undo", { v: 1, by, name, at: Date.now(), note, ...(page && { page }), ...(tab && { tab }) });
}
