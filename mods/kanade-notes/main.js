// kanade-notes: notes kept in source, out of the active layout. Lot 7.
//
// Blocks    none in the layout as it ships: no `notes` page, no `notes-bell`. The bell stays in source for the tab.
// Tab       { part: "tab" }: separate page; the visible tab handles its own commands, watches the file itself.
// Commands  new, open (open:<id>,<id> for some notes), undo, focus, handled by the visible tab
// Writes    kanade.undo { by: "kanade-notes" }, kanade.notes.*
//           appHome()/kanade/notes/notes.json, and nothing else on disk
// Reads     spaces()
// Files     main.js; notes-page.js (the page), long.js (the text of a note), calendar.js (its due); bell.js; share.js (what
//           the two say to each other); disk.js and store.js (the file); items.js, due.js, remind.js, markdown.js: pure;
//           tests/notes-*
// Not here  the title of the page and its icon: kanade-strip. The two halves: kanade-core
import { View, div } from "gpui-kit";
import { checking, props } from "herdr";
import { Bell } from "./bell.js";
import { NotesPage } from "./notes-page.js";

export default class Notes extends View {
  /** @param {any} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.bell = !checking() && props()?.part === "bell" ? new Bell(cx) : null;
    this.page = this.bell ? null : new NotesPage(cx);
  }
  /** @param {import("gpui-kit").Context} cx */
  render(cx) { this.bell?.render(cx); return this.page?.render(cx) ?? div(); }
  /** What was being typed is kept. */
  async close() { this.bell?.stopChanges(); await this.page?.close(); }
}
