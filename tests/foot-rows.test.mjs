// The foot of the left column: what its rows and the card say of kanade.quota and kanade.machine.
import { host as h, byId, makeCx, texts, tick, tree } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { footRows } = await import("../mods/kanade-side/foot.js"), { openCard } = await import("../mods/kanade-side/machine-card.js"), { MODS } = await import("../mods/kanade-side/mods.js");
const NOW = 1.8e12, S = NOW / 1000, HOUR = 3600, MIN = 60_000; Date.now = () => NOW;
const claude = (left5, week, more = {}) => ({ id: "claude", name: "Claude Code", plan: "max", windows: [{ id: "session", name: "5 hours", left: left5, resets: S + 2 * HOUR }, { id: "weekly_all", name: "Week", left: week, resets: S + 4 * 24 * HOUR + 60 }], failed: null, ...more });
const measures = [{ id: "cpu", left: 86 }, { id: "gpu", left: 89, name: "Radeon 780M" }, { id: "mem", left: 62, free: 20, all: 32 }, { id: "swap", left: 95, free: 7.6, all: 8 }, { id: "disk:/", left: 29, free: 271, all: 932, name: "/" }, { id: "temp", value: 54, of: "CPU" }];
const machine = (more = {}, on = "") => ({ v: 1, on, reading: { os: "Fedora Linux 43", up: 72, cores: [20, 10, 30, 0], measures }, failed: null, ...more });
const host = (quota, m, { on = null, options = {} } = {}) => { h.shared = { ...(quota && { "kanade.quota": { v: 1, providers: quota } }), ...(m && { "kanade.machine": m }) }; h.options = options; h.spaces = [{ id: "s", active: true, machine: on }]; };
const view = (open = {}, more = {}) => ({ floats: {}, nav: { inside: false }, open, rail: false, ...more });
const said = rows => rows.map(r => [r.key, r.name, r.detail ?? "", r.gauge ? `${r.gauge.value}/${r.gauge.limit}${r.gauge.past ? "!" : ""}` : ""]);

test("a plan: the main window speaks, the others unfold; the end of each is said", () => {
  host([claude(62, 31)], null, { options: {} }); const [q, m, ...none] = footRows(view()); assert.deepEqual(said([q]), [["q-claude", "Claude Code", "62% left · 31% wk", "62/10"]]); assert.equal(none.length, 0); assert.equal(q.title, "Claude Code (max), 5 hours 62% left (full in 2 h), week 31% left (full in 4 d)");
  assert.deepEqual([m.name, m.detail, m.gauge, m.unfold], ["This computer", "", null, undefined], "not read yet: a name, and no figure");
  assert.deepEqual(said(footRows(view({ "q-claude": true }))).slice(0, 3), [["q-claude", "Claude Code", "62% left · 31% wk", "62/10"], ["q-claude-session", "5 hours", "full in 2 h", ""], ["q-claude-weekly_all", "Week", "31% · 4 d", "31/10"]]);
});
test("the one that runs out speaks for the others, folded in the rail too", () => {
  host([claude(62, 8)], null); assert.deepEqual(said(footRows(view()))[0], ["q-claude", "Claude Code", "Week 8% left", "8/10!"]); assert.deepEqual(said(footRows(view({ "q-claude": true }))).slice(1, 3), [["q-claude-session", "5 hours", "62% · 2 h", "62/10"], ["q-claude-weekly_all", "Week", "full in 4 d", ""]]);
  const rail = footRows(view({}, { rail: true })); assert.deepEqual(rail.map(r => r.state), ["modified", null]); assert.match(rail[0].title, /week 8% left/); assert.equal(footRows(view())[0].state, undefined, "unfolded, the gauge says it");
  host([claude(62, 31)], null); assert.equal(footRows(view({}, { rail: true }))[0].state, null);
});
test("hover: the time to full of each window; the week condensed after the 5 h, when pertinent", () => {
  const partial = claude(62, 31);
  partial.windows[0].resets = S + 90 * 60;
  partial.windows[1].resets = S + 52 * HOUR;
  host([partial], null);
  assert.match(footRows(view())[0].title, /full in 1 h 30 min.*full in 2 d 4 h/);
  // Unfolded, the same times: hours and minutes, days and hours, rounded up alike.
  assert.deepEqual(said(footRows(view({ "q-claude": true }))).slice(1, 3), [["q-claude-session", "5 hours", "full in 1 h 30 min", ""], ["q-claude-weekly_all", "Week", "31% · 2 d 4 h", "31/10"]]);
  const rounded = claude(62, 31); rounded.windows[0].resets = S + 89 * 60 + 30; rounded.windows[1].resets = S + 51 * HOUR + 59 * 60 + 30; host([rounded], null);
  assert.match(footRows(view())[0].title, /full in 1 h 30 min.*full in 2 d 4 h/);
  assert.deepEqual(said(footRows(view({ "q-claude": true }))).slice(1, 3).map(r => r[2]), ["full in 1 h 30 min", "31% · 2 d 4 h"]);
  // A full week is not condensed in the row; on hover it says when it resets.
  host([claude(62, 100)], null); let [q] = footRows(view()); assert.equal(q.detail, "62% left"); assert.match(q.title, /week 100% left \(resets in 4 d\)/);
  // No reset known: the week is still condensed, and hover says no time for either window.
  const noReset = claude(62, 31); noReset.windows.forEach(w => { w.resets = null; }); host([noReset], null); [q] = footRows(view()); assert.equal(q.detail, "62% left · 31% wk"); assert.equal(q.title, "Claude Code (max), 5 hours 62% left, week 31% left");
  // A scoped week is a distinct window: the first week condenses, hover names both.
  const scoped = claude(62, 31); scoped.windows.push({ id: "weekly_scoped", name: "Opus, week", left: 20, resets: S + 3 * 24 * HOUR }); host([scoped], null); [q] = footRows(view()); assert.equal(q.detail, "62% left · 31% wk"); assert.match(q.title, /week 31% left \(full in 4 d\), opus, week 20% left \(full in 3 d\)/);
  // A month is not the week.
  const month = claude(62, 100); month.windows.push({ id: "monthly", name: "Month", left: 50, resets: S + 20 * 24 * HOUR }); host([month], null); assert.equal(footRows(view())[0].detail, "62% left");
  // The week past its end: not condensed, and out of the hover.
  const over = claude(62, 31); over.windows[1].resets = S - 1; host([over], null); [q] = footRows(view()); assert.equal(q.detail, "62% left"); assert.doesNotMatch(q.title, /week/);
  // Under a minute to go: 1 min, never seconds.
  const soon = claude(62, 31); soon.windows[0].resets = S + 30; host([soon], null); assert.match(footRows(view())[0].title, /5 hours 62% left \(full in 1 min\)/);
  // Only a weekly window: it is the detail, nothing condensed after it.
  const only = claude(62, 31); only.windows = [only.windows[1]]; host([only], null); [q] = footRows(view()); assert.equal(q.detail, "31% left"); assert.equal(q.title, "Claude Code (max), Week 31% left (full in 4 d)");
});
test("on hover, the row says when each window resets, compactly and full windows included; a failure keeps its age", () => {
  const partial = claude(100, 78); partial.windows[0].resets = S + 90 * 60; partial.windows[1].resets = S + 52 * HOUR; host([partial], null);
  let [q] = footRows(view()); assert.equal(q.detail, "100% left · 78% wk"); assert.equal(q.hoverDetail, "5h: 1h30 · wk: 2d4h"); assert.match(q.title, /5 hours 100% left \(resets in 1 h 30 min\), week 78% left \(full in 2 d 4 h\)/);
  // Both full: neither is condensed in the detail, but each says when it resets on hover.
  host([claude(100, 100)], null); [q] = footRows(view()); assert.equal(q.detail, "100% left"); assert.equal(q.hoverDetail, "5h: 2h · wk: 4d");
  // The window that runs out speaks at rest; on hover, every window in its turn.
  host([claude(62, 8)], null); assert.equal(footRows(view())[0].hoverDetail, "5h: 2h · wk: 4d");
  // One reset unknown: only the other is said. None known: nothing replaces the detail.
  const one = claude(62, 31); one.windows[0].resets = null; host([one], null); assert.equal(footRows(view())[0].hoverDetail, "wk: 4d");
  const none = claude(62, 31); none.windows.forEach(w => { w.resets = null; }); host([none], null); assert.equal(footRows(view())[0].hoverDetail, undefined);
  // Past its end, a window is out of the hover; under a minute to go, 1m, never seconds.
  const soon = claude(62, 31); soon.windows[0].resets = S + 30; soon.windows[1].resets = S - 1; host([soon], null); assert.equal(footRows(view())[0].hoverDetail, "5h: 1m");
  // A month and a scoped week keep a short name of their own.
  const more = claude(62, 100); more.windows.push({ id: "monthly", name: "Month", left: 50, resets: S + 20 * 24 * HOUR }); host([more], null); assert.equal(footRows(view())[0].hoverDetail, "5h: 2h · wk: 4d · mo: 20d");
  const scoped = claude(62, 31); scoped.windows.push({ id: "weekly_scoped", name: "Opus, week", left: 20, resets: S + 3 * 24 * HOUR }); host([scoped], null); assert.equal(footRows(view())[0].hoverDetail, "5h: 2h · wk: 4d · opus: 3d");
  // In failure, the kept figure and its age stay under the pointer too, resets or not.
  host([claude(62, 0, { failed: { why: "No answer", since: NOW, at: NOW - 2 * MIN } })], null); [q] = footRows(view()); assert.equal(q.detail, "0% left · 2m ago"); assert.equal(q.hoverDetail, undefined);
});
test("the pointer on a quota row is said on the actual enter and exit only, of this view alone, and nothing stale stays", () => {
  host([claude(62, 31)], null);
  const cx = makeCx(), v = view({}, { nav: { inside: true } });
  let [q] = footRows(v); assert.equal(q.hoverDetail, "5h: 2h · wk: 4d"); assert.equal(q.hoverDetailOn, false); assert.equal(typeof q.onHover, "function");
  const was = cx.notified; q.onHover(true, cx); assert.equal(cx.notified, was + 1, "one redraw on the enter, so the targets change");
  assert.equal(footRows(v)[0].hoverDetailOn, true);
  q.onHover(true, cx); assert.equal(cx.notified, was + 1, "no redraw without an actual change");
  q.onHover(false, cx); assert.equal(cx.notified, was + 2, "one redraw on the exit"); assert.equal(footRows(v)[0].hoverDetailOn, false);
  // The pointer gone from the column, or the row gone, leaves nothing stale behind.
  q.onHover(true, cx); v.nav.inside = false; assert.equal(footRows(v)[0].hoverDetailOn, false, "the pointer left the column");
  v.nav.inside = true; [q] = footRows(v); q.onHover(true, cx); assert.equal(footRows(v)[0].hoverDetailOn, true);
  host(null, null); const goneRows = footRows(v); assert.deepEqual(goneRows.map(r => [r.key, r.detail, r.hoverDetail]), [["machine", "", undefined], ["q-claude", "gone", undefined]], "under the pointer its place is kept, saying nothing"); host([claude(62, 31)], null); assert.equal(footRows(v)[0].hoverDetailOn, false, "the row went and came back: at rest until it is entered again");
  // Another view of the foot has its own hover.
  const other = view({}, { nav: { inside: true } }); [q] = footRows(v); q.onHover(true, cx);
  assert.equal(footRows(v)[0].hoverDetailOn, true); assert.equal(footRows(other)[0].hoverDetailOn, false, "per view, no shared state");
  // No times to say: nothing to hover, and nothing said.
  const none = claude(62, 31); none.windows.forEach(w => { w.resets = null; }); host([none], null);
  const [nq] = footRows(view()); assert.equal(nq.hoverDetail, undefined); assert.equal(nq.hoverDetailOn, undefined); assert.equal(nq.onHover, undefined);
});
test("past its end, a window's figure is that of the one before: not shown", () => {
  const one = claude(3, 31); one.windows[0].resets = S - 1; host([one], null); assert.deepEqual(said(footRows(view({ "q-claude": true }))).slice(0, 3), [["q-claude", "Claude Code", "Week 31% left", "31/10"], ["q-claude-session", "5 hours", "just reset", ""], ["q-claude-weekly_all", "Week", "full in 4 d", ""]]);
  one.windows[1].resets = S - 1; assert.equal(footRows(view())[0].detail, "just reset");
});
test("a gauge kept after a failure says what is left or free as well as its age", () => {
  const failed = { why: "No answer", since: NOW, at: NOW - 2 * MIN };
  for (const options of [{}, { measures: "all" }]) {
    host([claude(62, 0, { failed })], machine({ failed }), { options });
    const [q, m] = footRows(view());
    // In failure: no condensed week, the short figure as before, and its age.
    assert.equal(q.detail, "0% left · 2m ago");
    assert.equal(m.detail, "29% free · 2m ago");
    assert.match(q.title, /week 0% left/);
    assert.match(m.title, /Disk 29%/);
  }
  host([claude(62, 31, { failed: { ...failed, at: NOW } })], machine({ failed, reading: { measures: [{ id: "temp", value: 54 }] } }));
  assert.deepEqual(footRows(view()).map(r => r.detail), ["62% left · just now", "2 min ago"]);
});
test("a failed reading: grey, its age and why; after 3 min, no figure at all", () => {
  const failed = { why: "Signed out", since: NOW - MIN, at: NOW - 6 * MIN }; host([claude(62, 31, { failed })], machine({ failed: { why: "No answer", since: NOW - MIN, at: NOW - 2 * MIN } }));
  const rows = footRows(view({ "q-claude": true, machine: true })); assert.deepEqual(said(rows).slice(0, 4), [["q-claude", "Claude Code", "62% left · 6m ago", "62/10"], ["q-claude-ill", "Signed out", "", ""], ["q-claude-session", "5 hours", "62% · 2 h", "62/10"], ["q-claude-weekly_all", "Week", "31% · 4 d", "31/10"]]);
  assert.ok(rows.every(r => r.ink === "low")); const m = rows.findIndex(r => r.key === "machine"); assert.deepEqual([rows[m].detail, rows[m + 1].name, rows.length > m + 4], ["2 min ago", "No answer", true]); assert.match(rows[m].title, /No answer, last read 2 min ago/);
  failed.since = NOW - 4 * MIN; const old = footRows(view({ "q-claude": true })); assert.deepEqual(said(old).slice(0, 2), [["q-claude", "Claude Code", "no reading", ""], ["q-claude-ill", "Signed out", "", ""]]); assert.equal(old[2].key, "machine"); assert.doesNotMatch(JSON.stringify(old.slice(0, 2)), /%/);
  host([claude(0, 0, { windows: [], failed: { why: "Asked too often", since: NOW, at: null } })], null); const [q] = footRows(view()); assert.equal(q.detail, "no reading"); assert.equal(q.title, "Claude Code (max), Asked too often, never read"); assert.equal(q.menu().rows({ go: f => f }).find(r => r?.key === "read").act, undefined);
});
test("the machine: the tightest against its own limit, or one gauge for each", () => {
  host(null, machine()); const [row] = footRows(view()); assert.deepEqual(said([row]), [["machine", "This computer", "Disk 29% free", "29/10"]]);
  host(null, machine(), { options: { measures: "all" } }); assert.deepEqual(footRows(view())[0].gauges.map(g => [g.value, g.limit]), [[86, 15], [89, 15], [62, 15], [29, 10]]); assert.equal(footRows(view({ machine: true }))[0].gauges, null);
  assert.deepEqual(said(footRows(view({ machine: true }))).slice(1), [["machine-cpu", "Processor", "86% free", "86/15"], ["machine-gpu", "Graphics", "89% free", "89/15"], ["machine-mem", "Memory", "20 GB free", "62/15"], ["machine-disk:/", "Disk", "271 GB free", "29/10"], ["machine-temp", "Temperature", "54 °C", ""]]);
  // 16 % of memory is nearer to its limit than 12 % of disk is to its own.
  const low = structuredClone(machine()); low.reading.measures[2].left = 16; low.reading.measures[4].left = 12; host(null, low); assert.equal(footRows(view())[0].detail, "Memory 16% free"); low.reading.measures[4].left = 10; host(null, low); assert.equal(footRows(view())[0].detail, "Disk 10% free"); assert.equal(footRows(view())[0].gauge.past, true); assert.equal(footRows(view({}, { rail: true }))[0].state, "modified");
});
test("off, or of another machine: nothing of it", () => {
  host([claude(62, 31)], machine()); h.shared["kanade.mods"] = { v: 1, on: { quota: false, machine: false }, order: [] }; assert.deepEqual(footRows(view()), []); assert.ok(MODS.quota && MODS.machine);
  host(null, machine(), { on: "harbor" }); const [row] = footRows(view({ machine: true })); assert.deepEqual([row.name, row.icon, row.detail], ["harbor", "server", ""]);
  for (const odd of [null, 3, { v: 2 }, { v: 1 }]) { h.shared = { "kanade.quota": odd, "kanade.machine": odd }; assert.equal(footRows(view()).length, 1); }
});
test("hidden names: neither the machine's nor where its disks are", () => {
  const m = machine({}, "harbor"); m.reading.measures = [...measures, { id: "disk:/run/media/anna/Taxes", left: 50, free: 5, all: 10, name: "/run/media/anna/Taxes" }]; host(null, m, { on: "harbor", options: { hide_names: true } });
  const rows = footRows(view({ machine: true })), words = JSON.stringify(rows.map(({ key: _key, ...r }) => r)); assert.doesNotMatch(words, /harbor|anna|Taxes/); assert.ok(rows.some(r => r.name === "Disk 2")); assert.equal(rows[0].menu().label, rows[0].name);
});
test("under the pointer, a measure that goes keeps its place, without its figure", () => {
  host([claude(62, 31)], machine()); const v = view({ machine: true }, { nav: { inside: true } }), before = footRows(v).map(r => r.key); h.spaces[0].machine = "harbor"; const now = footRows(v); assert.deepEqual(now.map(r => r.key).sort(), before.sort()); assert.deepEqual(said(now.filter(r => r.key === "machine-mem")), [["machine-mem", "Memory", "gone", ""]]); assert.ok(now.filter(r => r.detail === "gone").every(r => !r.act));
  v.nav.inside = false; assert.deepEqual(footRows(v).map(r => r.key), ["q-claude", "machine"]);
});
test("OpenCode Go: the plan word drops on the row, whole in title and say; the week keeps its unit", () => {
  const oc = { id: "opencode-go", name: "OpenCode Go", plan: "Go", windows: [{ id: "rolling", name: "5 hours", left: 97, resets: S + 2 * HOUR }, { id: "weekly", name: "Week", left: 86, resets: S + 3 * 24 * HOUR }, { id: "monthly", name: "Month", left: 64, resets: S + 20 * 24 * HOUR }], failed: null };
  host([oc], null); const [q] = footRows(view());
  assert.deepEqual([q.name, q.detail], ["OpenCode", "97% left · 86% wk"]);
  assert.match(q.say, /^OpenCode Go, 5 hours 97% left.*week 86% left/);
  assert.match(q.title, /^OpenCode Go \(Go\), 5 hours 97% left \(full in 2 h\), week 86% left \(full in 3 d\), month 64% left \(full in 20 d\)$/);
  assert.equal(q.menu().label, "OpenCode Go");
  // Unfolded, the week keeps its % and its gauge; nothing the condensed row dropped is lost there.
  const weekly = footRows(view({ "q-opencode-go": true })).find(r => r.key === "q-opencode-go-weekly");
  assert.deepEqual([weekly.detail, weekly.gauge], ["86% · 3 d", { value: 86, limit: 10, past: false }]);
  // A plan that is not the name's last word changes nothing.
  host([claude(62, 31)], null); assert.deepEqual([footRows(view())[0].name, footRows(view())[0].say], ["Claude Code", undefined]);
});
test("the machine stands apart from the quotas above it, and from nothing when it stands first", () => {
  host([claude(62, 31)], machine()); assert.equal(footRows(view()).find(r => r.key === "machine").gap, 6);
  host(null, machine()); assert.equal(footRows(view())[0].gap, undefined);
  host([claude(62, 31)], null); assert.equal(footRows(view()).find(r => r.key === "machine").gap, 6, "even before its first reading");
});
test("the card: everything there is, on the measure pressed; Close is a key too", () => {
  host(null, machine()); const cx = makeCx(); let custom, at, closed = 0; const v = view({}, { floats: { call: f => f(cx), close: () => { closed++; }, custom: (_cx, slot, c, point) => { custom = { slot, ...c }; at = point; } } });
  openCard(v, cx, "mem"); assert.equal(custom.slot, "foot/machine/menu"); const el = custom.draw(cx), words = texts(el); tick(cx);
  for (const word of ["This computer", "Processor", "86% free, 4 cores", "20 GB free of 32 GB", "7.6 GB free of 8.0 GB", "271 GB free of 932 GB", "Radeon 780M", "54 °C", "Fedora Linux 43", "on for 3 days"]) assert.ok(words.includes(word), `${word}: ${words}`);
  assert.equal(byId(el, "cores").kids.length, 4); const [top, list] = custom.lists(); assert.equal(list.items.find(i => i.front).key, "mem"); assert.equal(at.y, -(40 + 6 + list.height + 4)); top.item("top").keys.enter(cx); assert.equal(closed, 1);
  host(null, machine({ failed: { why: "No answer", since: NOW - 4 * MIN, at: NOW - 5 * MIN } })); openCard(v, cx); assert.deepEqual(texts(custom.draw(cx)).filter(t => /GB|\d%/.test(t)), []); assert.ok([...tree(custom.draw(cx))].length);
});
