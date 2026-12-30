// mods/kanade-notes/store.js: several copies on one file, which is never overwritten blindly.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as items from "../mods/kanade-notes/items.js";
import { LIMIT, Store, bytesOf, merge } from "../mods/kanade-notes/store.js";

const now = new Date(2026, 11, 30, 12, 0);
const file = (...list) => JSON.stringify({ v: 1, items: list });
/** A disk in memory, as Herdr's: a write is refused when the file isn't what is expected. */
function disk(text = null) {
  const d = { text, aside: [], told: [], writes: 0, fail: null, before: null, seen: { text: null } };
  d.io = () => ({
    async read() { if (d.unreadable) throw d.unreadable; return d.text; },
    async write(next, expected) { const { before } = d; d.before = null; before?.(); if (d.fail) throw new Error(d.fail); if (d.text !== expected) throw new Error("changed"); d.text = next; d.writes++; },
    async setAside(was, kind) { if (d.aside.includes(was)) return null; d.aside.push(was); if (was === null) d.text = d.unreadable = null; return `notes.${kind}.json`; },
    seen: d.seen, tell: (what, name) => d.told.push(name ? `${what} ${name}` : what),
  });
  return d;
}
const open = async d => { const store = new Store(d.io()); await store.load(); return store; };
const held = d => JSON.parse(d.text).items;
const text = (store, id) => items.noteOf(store.data, id)?.text;

test("no file: nothing is written until there is a note", async () => {
  const d = disk(), store = await open(d); assert.ok(store.writable); await store.save(); assert.equal(d.text, null);
  store.change(items.add(store.data, null, "First", "a", now)); assert.ok(await store.save()); assert.equal(held(d)[0].text, "First");
});
test("two windows: both keep what they did, each note and each step", async () => {
  const d = disk(file({ id: "a", text: "A", steps: [{ id: "s", text: "one", done: false }] }, { id: "b", text: "B" })), one = await open(d), two = await open(d);
  one.change(items.writeStep(items.patch(one.data, "a", { text: "A1" }), "a", "t", "two")); two.change(items.add(items.changeSteps(items.patch(two.data, "a", { due: "2027-01-01" }), "a", steps => steps.map(s => ({ ...s, done: true }))), "s", "C", "c", now));
  await one.save(); await two.save(); await one.load();
  const a = items.noteOf(one.data, "a"); assert.equal(a.text, "A1"); assert.equal(a.due, "2027-01-01"); assert.deepEqual(a.steps.map(s => [s.id, s.done]).sort(), [["s", true], ["t", false]]); assert.equal(text(one, "c"), "C");
  assert.equal(items.serialize(one.data), items.serialize(two.data));
});
test("the same long text written on both sides: both stay", async () => {
  const d = disk(file({ id: "a", text: "A", note: "base" })), one = await open(d), two = await open(d);
  one.change(items.patch(one.data, "a", { note: "mine" })); two.change(items.patch(two.data, "a", { note: "theirs" })); await one.save(); await two.save();
  assert.match(held(d)[0].note, /theirs[\s\S]*---[\s\S]*mine/);
});
test("deleted here, changed there: it stays; deleted here, untouched there: it goes", async () => {
  const d = disk(file({ id: "a", text: "A" }, { id: "b", text: "B" })), one = await open(d), two = await open(d);
  one.change(items.remove(one.data, ["a", "b"])); two.change(items.patch(two.data, "a", { text: "A2" })); await two.save(); await one.save(); assert.deepEqual(held(d).map(i => i.text), ["A2"]);
});
test("written by hand in the middle of a write: read again, then written on top", async () => {
  const d = disk(file({ id: "a", text: "A" })), store = await open(d); d.before = () => { d.text = file({ id: "a", text: "A" }, { id: "hand", text: "By hand" }); };
  store.change(items.patch(store.data, "a", { text: "A1" })); assert.ok(await store.save()); assert.deepEqual(held(d).map(i => i.text), ["A1", "By hand"]);
});
test("typed while the file is being written: still there, and written next", async () => {
  const d = disk(file({ id: "a", text: "A" })), store = await open(d); store.change(items.patch(store.data, "a", { text: "A1" })); d.before = () => store.change(items.patch(store.data, "a", { note: "more" }));
  await store.save(); assert.equal(items.noteOf(store.data, "a").note, "more"); assert.ok(store.pending); await store.save(); assert.equal(held(d)[0].note, "more");
});
test("a damaged file is copied first, and what was known is written again", async () => {
  const d = disk(file({ id: "a", text: "A" })), store = await open(d); d.text = "{ broken"; await store.load();
  assert.deepEqual(d.aside, ["{ broken"]); assert.equal(text(store, "a"), "A"); assert.ok(await store.save()); assert.equal(held(d)[0].text, "A");
  const late = disk("{ broken"); const fresh = await open(late); assert.ok(fresh.writable); assert.deepEqual(late.told, ["corrupt notes.corrupt.json (it isn't JSON)"]);
});
test("a mended file is copied before its first change, and only then", async () => {
  const raw = file("Just a title"), d = disk(raw), store = await open(d); assert.deepEqual(d.aside, []); store.change(items.patch(store.data, "note-1", { text: "T" })); await store.save(); assert.deepEqual(d.aside, [raw]);
});
test("a file of a later version, or too large, is shown shut and never written", async () => {
  const d = disk(`{"v":9,"items":[]}`), store = await open(d); assert.ok(store.locked); store.change(items.add(store.data, null, "x", "x", now)); await store.save(); assert.equal(d.writes, 0);
  const big = disk("x"); big.unreadable = { kind: "big" }; assert.match((await open(big)).locked, /1 MiB/);
  const full = disk(), other = await open(full); other.change(items.add(other.data, null, "x".repeat(LIMIT), "x", now)); assert.equal(await other.save(), false); assert.match(other.failed, /900 KB/); assert.equal(bytesOf("é€😀"), 9);
});
test("a disk that refuses: said, kept on screen, written later", async () => {
  const d = disk(file({ id: "a", text: "A" })), store = await open(d); d.fail = "no space"; store.change(items.patch(store.data, "a", { text: "A1" })); assert.equal(await store.save(), false);
  assert.match(store.failed, /no space/); assert.equal(text(store, "a"), "A1"); d.fail = null; assert.ok(await store.save()); assert.equal(store.failed, "");
});
test("a reminder is told by one window only", async () => {
  const d = disk(file({ id: "a", text: "A" })), one = await open(d), two = await open(d), tell = data => items.noteOf(data, "a").told ? null : { data: items.patch(data, "a", { told: { due: "2026-12-30T12:00", at: true } }), result: "told" };
  assert.deepEqual((await Promise.all([one.transact(tell), two.transact(tell)])).filter(Boolean), ["told"]);
});
test("undo takes back one action and nothing else, in its old place", () => {
  const { data: before } = items.parse(file({ id: "a", text: "A", space: "s" }, { id: "b", text: "B", space: "s" }, { id: "c", text: "C", space: "s" }));
  const gone = items.remove(before, ["b"]), later = items.parse(items.serialize(items.add(items.patch(gone, "a", { text: "A2" }), "s", "New", "n", now))).data, back = merge(gone, before, later);
  assert.deepEqual(items.group(back, "s", now).map(i => i.text), ["New", "A2", "B", "C"]);
  const moved = items.place(before, "a", null), written = items.patch(moved, "a", { note: "since" }), home = merge(moved, before, written); assert.deepEqual(items.group(home, "s", now).map(i => i.id), ["a", "b", "c"]); assert.equal(items.noteOf(home, "a").note, "since");
});
test("500 notes: read, sorted and written in no time", async () => {
  const d = disk(file(...Array.from({ length: 500 }, (_, i) => ({ id: `n${i}`, text: `Note ${i}`, space: i % 2 ? "s" : null, note: "x".repeat(300) })))), from = performance.now(), store = await open(d);
  for (let i = 0; i < 20; i++) items.group(store.data, "s", now); store.change(items.step(store.data, "n401", -1, "s", now)); await store.save(); assert.ok(performance.now() - from < 500); assert.equal(held(d).length, 500);
});
