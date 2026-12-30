// A Notes tab shares notes, not the sidebar's commands, animation or focus.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { byId, host, makeCx, tick } from "./lib-stubs.mjs";

registerHooks({ resolve(name, context, next) {
  const to = next(name, context);
  if (name !== "herdr") return to;
  const source = `export * from ${JSON.stringify(to.url)}; const h = globalThis.kanadeHost;
    export const machines = () => [], props = () => h.props, nextCommand = () => new Promise(resolve => { h.command = resolve; });`;
  return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
} });
const { NotesPage } = await import("../mods/kanade-notes/notes-page.js");
const { wish, changed } = await import("../mods/kanade-notes/share.js");
const { add, serialize } = await import("../mods/kanade-notes/items.js");
const settle = () => new Promise(resolve => setImmediate(resolve));

test("the bell's wish and a sidebar transition belong only to the sidebar", async () => {
  host.focused = { space: "s", tab: "notes" };
  host.spaces = [{ id: "s", name: "One", active: true }];
  host.props = { part: "tab" };
  const cx = makeCx(), tab = new NotesPage(cx);
  host.props = { part: "page" };
  const side = new NotesPage(cx);
  await settle();
  host.shared["kanade.slide"] = { phase: "out", from: "notes", to: "files", dir: 1, n: 1, at: Date.now() };
  wish.now = { notes: [], space: "s", write: true, at: Date.now() };
  const body = tab.render(cx); tick(cx);
  assert.equal(tab.edit, null);
  assert.ok(wish.now);
  assert.notEqual(byId(body, "page/notes")?.set.opacity, 0);
  assert.equal(byId(side.render(cx), "page/notes").set.opacity, 0);
  tick(cx);
  assert.equal(side.edit.kind, "new");
  assert.equal(wish.now, null);
  await tab.close(); await side.close();
  assert.equal(changed.ears.size, 0);
});

test("with Notes off, the visible tab can create and undo without a bell or opening the sidebar", async () => {
  host.focused = { space: "s", tab: "notes" };
  host.spaces = [{ id: "s", name: "One", active: true }];
  host.shared = { "kanade.mods": { v: 1, on: { notes: false } } };
  host.props = { part: "tab" };
  const cx = makeCx(), tab = new NotesPage(cx);
  await settle(); tab.render(cx);
  host.command("new"); await settle();
  tab.render(cx); tick(cx);
  assert.equal(tab.edit.kind, "new");
  tab.end();
  tab.undoable("Added", add(tab.store.data, "s", "One", "one", new Date()), cx);
  await settle();
  assert.equal(tab.store.data.items.length, 1);
  assert.equal(host.shared["kanade.undo"].tab, "notes");
  host.command("undo"); await settle();
  assert.equal(tab.store.data.items.length, 0);
  assert.equal(host.shared["kanade.right"], undefined);
  await tab.close();
});

test("without a bell only the visible Notes tab checks external edits, and waits for the pointer", async () => {
  host.focused = { space: "s", tab: "notes" };
  host.spaces = [{ id: "s", name: "One", active: true }];
  host.props = { part: "tab" };
  host.shared = { "kanade.mods": { v: 1, on: { notes: false } } };
  const cx = makeCx(), timers = [];
  cx.timer.every = (_ms, f) => { timers.push(f); };
  const tab = new NotesPage(cx);
  await settle(); tab.render(cx);
  const poll = async () => { for (const f of timers) f(cx); await settle(); };
  host.files["/app/kanade/notes/notes.json"] = serialize(add(tab.store.data, "s", "External", "id", new Date()));
  host.focused.tab = "other"; await poll();
  assert.equal(tab.store.data.items.length, 0);
  host.focused.tab = "notes"; host.shared["kanade.mods"].on.notes = true; await poll();
  assert.equal(tab.store.data.items.length, 0, "the bell watches while enabled");
  host.shared["kanade.mods"].on.notes = false;
  tab.nav.inside = true; await poll();
  assert.equal(tab.store.data.items.length, 0);
  tab.nav.inside = false; tab.render(cx); tick(cx); await settle();
  assert.equal(tab.store.data.items[0].id, "id");
  await tab.close();
});
