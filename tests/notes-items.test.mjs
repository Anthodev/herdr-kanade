// mods/kanade-notes/{due,items,markdown,remind}.js: what a note is, when it is due, what is said and drawn of it.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as due from "../mods/kanade-notes/due.js";
import * as items from "../mods/kanade-notes/items.js";
import { blocksOf, runsOf, wordsIn } from "../mods/kanade-notes/markdown.js";
import { check, leadOf, nextMoment, toldFor } from "../mods/kanade-notes/remind.js";

const now = new Date(2026, 11, 30, 12, 0), MIN = 60_000, DAY = 86_400_000;
const words = { title: t => t, place: s => s ?? "Everywhere" };
const data = (...list) => items.parse(JSON.stringify({ v: 1, items: list })).data;
const ids = list => list.map(i => i.id).join();

test("an hour, as people write it", () => {
  for (const [typed, hour] of [["14", "14:00"], ["930", "09:30"], ["1430", "14:30"], ["14:30", "14:30"], ["14h30", "14:30"], ["9h", "09:00"], [" 8 ", "08:00"], ["", ""], ["24", null], ["25", null], ["9:75", null], ["noon", null], ["1 4", null]]) assert.equal(due.parseTime(typed), hour, typed);
});
test("the words of a due, and its mark", () => {
  const say = (d, hours) => due.dueText(d, now, hours);
  assert.deepEqual([say("2026-12-29"), say("2026-12-30"), say("2026-12-31"), say("2027-01-01"), say("2027-01-06"), say("2027-12-25"), say(null)], ["yesterday", "today", "tomorrow", "fri", "6 jan", "dec 2027", ""]);
  assert.deepEqual([say("2026-12-30T09:05"), say("2027-01-01T09:00"), say("2027-01-01T09:00", true)], ["9:05", "fri", "fri 9:00"]);
  assert.deepEqual(["2026-12-29", "2026-12-30", "2026-12-30T11:59", "2026-12-30T12:00", "2026-12-30T12:01", "2026-12-31", null].map(d => due.lateness(d, now)), ["late", "today", "late", "late", "today", null, null]);
});
test("six weeks from a Monday, next Monday never today, a month's last day", () => {
  const grid = due.monthGrid("2027-02-14"); assert.equal(grid.length, 42); assert.equal(grid[0], "2027-02-01"); assert.equal(due.monthGrid("2026-12-30")[0], "2026-11-30");
  assert.equal(due.nextMonday(new Date(2026, 11, 28)), "2027-01-04"); assert.equal(due.addMonths("2026-12-31", 2), "2027-02-28"); assert.ok(!due.isDue("2026-02-30"));
});

test("a file written by hand is mended, never thrown away", () => {
  const { data: d, mended } = items.parse(JSON.stringify({ v: 1, items: ["Just a title", { id: "a b;c", text: 3, done: true, steps: ["one", ["two", true], { id: "s1", text: "three" }] }, { id: "x", text: "X", extra: 1 }, { id: "x", text: "twin", due: "soon" }, null], order: { "*": 4 } }));
  assert.ok(mended); assert.equal(d.items.length, 4);
  assert.deepEqual(d.items.map(i => i.id), ["note-1", "note-2", "x", "x-2"]);
  assert.deepEqual(d.items[1].steps.map(s => [s.text, s.done]), [["one", false], ["two", true], ["three", false]]); assert.equal(new Set(d.items[1].steps.map(s => s.id)).size, 3);
  assert.equal(d.items[1].done, 1); assert.equal(d.items[2].extra, 1); assert.equal(d.items[3].due, null);
  assert.ok(!items.parse(items.serialize(d)).mended);
  assert.ok("wrong" in items.parse("{ broken")); assert.ok("wrong" in items.parse("[]")); assert.ok("newer" in items.parse(`{"v":2,"items":[]}`));
});
test("a title past 200 characters goes to the note, whole", () => {
  const long = "word ".repeat(60).trim(), { text, note } = items.fitTitle(long, "before");
  assert.ok(text.length <= 81 && text.endsWith("word…")); assert.equal(note, `${long}\n\nbefore`);
  assert.deepEqual(items.fitTitle("x".repeat(200)), { text: "x".repeat(200), note: "" });
  assert.ok(items.fitTitle("😀".repeat(150)).text.isWellFormed());
});
test("new ones on top, a step at a time, across the line between the groups", () => {
  let d = data({ id: "a", space: "s" }, { id: "b", space: "s" }, { id: "c" });
  d = items.add(d, "s", "New", "n", now); assert.equal(ids(items.group(d, "s", now)), "n,a,b");
  d = items.step(d, "n", 1, "s", now); assert.equal(ids(items.group(d, "s", now)), "a,n,b");
  d = items.step(items.step(d, "n", 1, "s", now), "n", 1, "s", now); assert.equal(ids(items.group(d, "s", now)), "a,b"); assert.equal(ids(items.group(d, null, now)), "n,c");
  d = items.step(d, "n", -1, "s", now); assert.equal(ids(items.group(d, "s", now)), "a,b,n");
  assert.equal(items.step(d, "a", -1, "s", now), d); assert.equal(items.step(d, "c", 1, "s", now), d);
});
test("ticked: in place until tomorrow, then Done, then gone; one left to do never goes", () => {
  const at = now.getTime(), d = data({ id: "today", space: "s", done: at - MIN }, { id: "old", space: "s", done: at - 2 * DAY }, { id: "gone", space: "s", done: at - 8 * DAY }, { id: "never", space: "s", due: "2001-01-01" }, { id: "hand", space: "s", done: true });
  assert.equal(ids(items.group(d, "s", now)), "today,never"); assert.equal(ids(items.olds(d, "s", now)), "old,gone,hand");
  const kept = items.expire(d, now, 7); assert.equal(ids(kept.items), "today,old,never,hand"); assert.equal(items.noteOf(kept, "hand").done, at);
  assert.equal(items.expire(kept, now, 7), kept); assert.ok(items.noteOf(items.expire(d, now, 7, ["gone"]), "gone"));
  assert.ok(items.noteOf(items.expire(d, new Date(2100, 0, 1), 7), "never"));
});
test("a space is closed only when its machine says so", () => {
  const d = { ...items.empty(), spaces: { far: { name: "far", machine: "vps" } } }, closed = (id, layout) => items.closedOf(d, [{ id: "here" }], [{ name: null, layout: "ready" }, { name: "vps", layout }])(id);
  assert.deepEqual([closed("here", "ready"), closed("lost", "ready"), closed("far", "ready"), closed("far", "unavailable"), closed("vps/x", "loading")], [false, true, true, false, false]);
});
test("what an agent is given holds on one line, without a control character", () => {
  const [note] = data({ id: "a", text: "Do it", note: "One.\n\n- two\u001b[201~\rthree", steps: [{ id: "1", text: "left", done: false }, { id: "2", text: "ticked", done: true }] }).items;
  assert.equal(items.wordsOf(note), "Do it. One. - two [201~ three. left");
});

test("a little Markdown, and nothing else", () => {
  assert.deepEqual(runsOf("a **b `c`** [d](e)"), [{ text: "a " }, { text: "b ", bold: true }, { text: "c", code: true, bold: true }, { text: " " }, { text: "d", link: "e" }]);
  const raw = '<img src=x onerror="alert(1)">\n# title\n![x]\nhttp://example.org'; assert.deepEqual(blocksOf(raw), [{ kind: "plain", text: raw }]);
  assert.deepEqual(blocksOf("- one\ntext").map(b => [b.kind, b.item]), [["rich", true], ["plain", undefined]]);
  assert.deepEqual(wordsIn("ab  cd "), ["ab  ", "cd "]);
});
test("a hostile text costs nothing", () => {
  for (const bad of ["[", "**", "`", "[a](", "- "]) { const from = performance.now(); blocksOf(`${bad.repeat(1900)}\n`.repeat(100)); blocksOf(bad.repeat(400_000)); assert.ok(performance.now() - from < 1500, bad); }
});

const told = (d, at, lead = 0) => check(d, at, lead, words);
test("a reminder is given once for each due", () => {
  const d = data({ id: "a", space: "s", text: "Call", due: "2026-12-30T12:00" }, { id: "day", text: "No hour", due: "2026-12-30" });
  assert.equal(told(d, new Date(now.getTime() - 1)), null);
  const first = told(d, now); assert.deepEqual(first.result, { title: "Due now: Call", body: "s", ids: ["a"] });
  assert.equal(told(items.parse(items.serialize(first.data)).data, new Date(now.getTime() + DAY)), null);
  assert.ok(told(items.patch(first.data, "a", { due: "2026-12-30T12:30" }), new Date(now.getTime() + 30 * MIN)));
  assert.equal(told(items.patch(d, "a", { done: 1 }), now), null);
});
test("ahead, then on time; the ones missed hold in one", () => {
  const d = data({ id: "a", text: "A", due: "2026-12-31T11:00" }), before = told(d, now, 1440);
  assert.equal(before.result.title, "Due tomorrow 11:00: A"); assert.equal(told(before.data, now, 1440), null); assert.equal(told(before.data, now, 60), null);
  assert.equal(told(before.data, new Date(2026, 11, 31, 11), 1440).result.title, "Due now: A"); assert.equal(told(d, new Date(2026, 11, 31, 13)).result.title, "Due 2 h ago: A"); assert.equal(told(d, new Date(2027, 0, 5)).result.title, "Was due thu 31 dec: A");
  const many = data(...Array.from({ length: 7 }, (_, i) => ({ id: `m${i}`, text: `M${i}`, due: `2026-12-30T0${i}:00` }))), all = told(many, now).result;
  assert.equal(all.title, "7 notes are due"); assert.equal(all.body, "M0, M1, M2, M3, M4, 2 more"); assert.equal(all.ids.length, 7);
});
test("a due set in the past, or too late for its early reminder, says nothing", () => {
  const at = now.getTime(); assert.deepEqual(toldFor("2026-12-30T11:00", at, 0), { due: "2026-12-30T11:00", at: true, before: 0 });
  assert.deepEqual(toldFor("2026-12-30T12:30", at, 60), { due: "2026-12-30T12:30", before: 60 }); assert.equal(toldFor("2026-12-30T18:00", at, 60), null); assert.equal(toldFor("2026-12-30", at, 60), null);
  assert.equal(leadOf("off"), 0); assert.equal(leadOf("15"), 15);
  const d = data({ id: "a", due: "2026-12-30T13:00" }, { id: "b" }); assert.equal(nextMoment(d, now, 0) - at, 60 * MIN); assert.equal(nextMoment(d, now, 15) - at, 45 * MIN); assert.equal(nextMoment(items.empty(), now, 0), Infinity);
});
