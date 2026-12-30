// kanade-machine, in the foot: pinning detailed measures. Several can be pinned; folded, they stand as their own
// live detail rows under the unchanged machine row. The choice is a local preference that outlives a restart, and
// the old single string stored under "machine-pin" is read as a one-item choice.
import { host as h } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const store = new Map();
globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key) };

const NOW = 1.8e12; Date.now = () => NOW;
const footUrl = new URL("../mods/kanade-side/foot.js", import.meta.url).href;
let seq = 0, mod;
/** A fresh module load over localStorage holding `raw` under "machine-pin" (nothing when omitted), as at a start. */
const restartWith = async raw => { store.clear(); if (raw !== undefined) store.set("machine-pin", raw); return mod = await import(`${footUrl}?r${++seq}`); };
const restart = () => restartWith();

const measures = [{ id: "cpu", left: 86 }, { id: "gpu", left: 89, name: "Radeon 780M" }, { id: "mem", left: 62, free: 20, all: 32 }, { id: "swap", left: 95, free: 7.6, all: 8 }, { id: "disk:/", left: 29, free: 271, all: 932, name: "/" }, { id: "temp", value: 54, of: "CPU" }];
const machine = (reading = {}) => ({ v: 1, on: "", reading: { os: "Fedora Linux 43", up: 72, cores: [20, 10, 30, 0], measures, ...reading }, failed: null });
const hostSet = (value, options = {}) => { h.shared = { "kanade.machine": value }; h.options = options; h.spaces = [{ id: "s", active: true, machine: null }]; };
const view = (open = {}, more = {}) => ({ floats: {}, nav: { inside: false }, open, rail: false, ...more });
const cx = { notify() {} };
const rows = (open = {}, more = {}) => mod.footRows(view(open, more));
const keys = rs => rs.map(r => r.key);
const machineRow = () => rows().find(row => row.key === "machine");
const summary = row => ({ detail: row.detail, gauge: row.gauge, gauges: row.gauges, title: row.title });
const detailed = id => rows({ machine: true }).find(row => row.key === `machine-${id}`);
const pinnedRow = id => rows().find(row => row.key === `machine-${id}`);
const pinAct = id => detailed(id).acts.find(act => act.id === "pin");
const menuPin = row => row.menu().rows({ go: f => f }).find(item => item?.key === "pin");

test("the toggle: several pins, each one on or off; an empty id changes nothing", async () => {
  const { toggledPin, toggledPins } = await restart();
  assert.deepEqual([toggledPin(null, "mem"), toggledPin("mem", "cpu"), toggledPin(["mem", "cpu"], "mem"), toggledPin(["mem"], ""), toggledPin(null, ""), toggledPin(["mem", "mem"], "cpu")], [["mem"], ["mem", "cpu"], ["cpu"], ["mem"], [], ["mem", "cpu"]]);
  assert.deepEqual(toggledPins(["mem"], "cpu"), ["mem", "cpu"]);
});

test("folded, pinned measures stand under the unchanged summary row, live; open, they are not said twice", async () => {
  await restart(); hostSet(machine());
  const before = summary(machineRow());
  assert.deepEqual(before, { detail: "Disk 29% free", gauge: { value: 29, limit: 10, past: false }, gauges: null, title: "This computer, Processor 86%, Graphics 89%, Memory 62%, Disk 29% free" });
  pinAct("mem").act(cx); pinAct("cpu").act(cx);
  assert.equal(store.get("machine-pin"), '["mem","cpu"]');
  assert.deepEqual(summary(machineRow()), before, "the summary row and its gauge say what they said with nothing pinned");
  const folded = rows();
  assert.deepEqual(keys(folded), ["machine", "machine-cpu", "machine-mem"], "in reading order, with the detail rows' own keys");
  assert.deepEqual(folded.slice(1).map(r => [r.key, r.lv, r.name, r.detail, r.gauge]), [
    ["machine-cpu", 1, "Processor", "86% free", { value: 86, limit: 15, past: false }],
    ["machine-mem", 1, "Memory", "20 GB free", { value: 62, limit: 15, past: false }],
  ]);
  assert.deepEqual([pinAct("mem").icon, pinAct("mem").name, detailed("mem").title], ["pin-off", "Unpin", "Memory, pinned, 20 GB free"]);
  assert.equal(pinAct("gpu").name, "Pin");
  // A new reading: the pinned rows follow, without unfolding anything; the summary follows its own tightest.
  const next = structuredClone(machine()); next.reading.measures[2].left = 40; next.reading.measures[0].left = 81; hostSet(next);
  assert.deepEqual([pinnedRow("mem").gauge.value, pinnedRow("cpu").detail, machineRow().detail], [40, "81% free", "Disk 29% free"]);
  // Open: every measure once, pinned or not — no second copy of a pinned one.
  const open = rows({ machine: true });
  assert.deepEqual(keys(open), ["machine", "machine-cpu", "machine-gpu", "machine-mem", "machine-disk:/", "machine-temp"]);
  assert.equal(new Set(keys(open)).size, open.length);
  assert.equal(open.find(r => r.key === "machine-mem").title, "Memory, pinned, 20 GB free");
});

test("unpinning is individual: by the row's act, by its menu, by its key; adding by key replaces nothing", async () => {
  await restart(); hostSet(machine());
  pinAct("mem").act(cx); pinAct("cpu").act(cx); pinAct("temp").act(cx);
  assert.deepEqual(keys(rows()), ["machine", "machine-cpu", "machine-mem", "machine-temp"]);
  pinnedRow("cpu").acts.find(act => act.id === "pin").act(cx);
  assert.deepEqual([store.get("machine-pin"), keys(rows())], ['["mem","temp"]', ["machine", "machine-mem", "machine-temp"]]);
  assert.deepEqual([menuPin(pinnedRow("mem")).icon, menuPin(pinnedRow("mem")).name], ["pin-off", "Unpin"]);
  menuPin(pinnedRow("mem")).act(cx);
  assert.deepEqual([store.get("machine-pin"), keys(rows())], ['["temp"]', ["machine", "machine-temp"]]);
  pinnedRow("temp").keys.p(cx);
  assert.deepEqual([store.get("machine-pin"), keys(rows())], [undefined, ["machine"]]);
  // Keyboard on a detailed row adds a pin beside the others.
  pinAct("mem").act(cx);
  detailed("cpu").keys.p(cx);
  assert.deepEqual([store.get("machine-pin"), keys(rows())], ['["mem","cpu"]', ["machine", "machine-cpu", "machine-mem"]]);
  // The summary row's menu carries no pin of its own: unpinning is done on the pinned rows.
  assert.equal(menuPin(machineRow()), undefined);
});

test("the old single string under machine-pin is read, and rewritten, as a choice", async () => {
  await restartWith('"mem"'); hostSet(machine());
  assert.deepEqual([keys(rows()), store.get("machine-pin")], [["machine", "machine-mem"], '["mem"]']);
  pinAct("cpu").act(cx);
  assert.equal(store.get("machine-pin"), '["mem","cpu"]');
  // A stored choice is tidied on the way in: duplicates and non-strings dropped.
  await restartWith('["mem","mem",3,"","cpu"]'); hostSet(machine());
  assert.deepEqual([keys(rows()), store.get("machine-pin")], [["machine", "machine-cpu", "machine-mem"], '["mem","cpu"]']);
  await restartWith("not json"); hostSet(machine());
  assert.deepEqual(keys(rows()), ["machine"]);
  await restartWith('"mem"'); hostSet(machine());
  pinnedRow("mem").acts.find(act => act.id === "pin").act(cx);
  assert.deepEqual([store.get("machine-pin"), keys(rows())], [undefined, ["machine"]]);
});

test("with every gauge shown, pins leave the summary's gauges alone; a pinned temperature has no gauge", async () => {
  await restart(); hostSet(machine(), { measures: "all" });
  const before = summary(machineRow());
  assert.deepEqual(before.gauges.map(g => [g.value, g.limit]), [[86, 15], [89, 15], [62, 15], [29, 10]]);
  pinAct("mem").act(cx); pinAct("temp").act(cx);
  assert.deepEqual(summary(machineRow()), before);
  assert.deepEqual(rows().slice(1).map(r => [r.key, r.gauge?.value ?? null]), [["machine-mem", 62], ["machine-temp", null]]);
});

test("the choice outlives a restart; a measure that goes away leaves its row, then speaks again", async () => {
  await restart(); hostSet(machine());
  pinAct("mem").act(cx); pinAct("cpu").act(cx);
  mod = await import(`${footUrl}?r${++seq}`);
  assert.deepEqual(keys(rows()), ["machine", "machine-cpu", "machine-mem"]);
  const without = structuredClone(machine()); without.reading.measures = without.reading.measures.filter(m => m.id !== "mem"); hostSet(without);
  assert.deepEqual([keys(rows()), store.get("machine-pin")], [["machine", "machine-cpu"], '["mem","cpu"]'], "gone from sight, still pinned");
  hostSet(machine());
  assert.deepEqual(keys(rows()), ["machine", "machine-cpu", "machine-mem"]);
});

test("a long name is whole on its pinned row: a graphics temperature, a mount", async () => {
  await restart();
  const long = structuredClone(machine());
  long.reading.measures = long.reading.measures.map(m => m.id === "temp" ? { ...m, of: "GPU" } : m);
  long.reading.measures.push({ id: "disk:/run/media/anna/Taxes", left: 50, free: 5, all: 10, name: "/run/media/anna/Taxes" });
  hostSet(long);
  pinAct("temp").act(cx); pinAct("disk:/run/media/anna/Taxes").act(cx);
  assert.deepEqual(rows().slice(1).map(r => [r.name, r.detail, r.title]), [
    ["Graphics temperature", "54 °C", "Graphics temperature, pinned, 54 °C"],
    ["Disk /run/media/anna/Taxes", "5.0 GB free", "Disk /run/media/anna/Taxes, pinned, 5.0 GB free"],
  ]);
  assert.equal(machineRow().detail, "Disk 29% free");
});

test("a stale reading: the summary keeps its age, the pinned rows their figures, grey", async () => {
  await restart(); hostSet(machine());
  pinAct("mem").act(cx);
  const stale = structuredClone(machine()); stale.failed = { why: "No answer", since: NOW, at: NOW - 2 * 60_000 }; hostSet(stale);
  assert.equal(machineRow().detail, "29% free · 2m ago");
  assert.deepEqual(rows().slice(1).map(r => [r.key, r.detail, r.ink]), [["machine-mem", "20 GB free", "low"]]);
});

test("under the pointer, a pinned row whose measure goes keeps its place, gone; unpinned there, it waits for the pointer to leave", async () => {
  await restart(); hostSet(machine());
  pinAct("mem").act(cx); pinAct("cpu").act(cx);
  const v = view({}, { nav: { inside: true } });
  assert.deepEqual(keys(mod.footRows(v)), ["machine", "machine-cpu", "machine-mem"]);
  const without = structuredClone(machine()); without.reading.measures = without.reading.measures.filter(m => m.id !== "mem"); hostSet(without);
  const frozen = mod.footRows(v);
  assert.deepEqual(frozen.map(r => [r.key, r.detail ?? ""]), [["machine", "Disk 29% free"], ["machine-cpu", "86% free"], ["machine-mem", "gone"]]);
  assert.ok(frozen.filter(r => r.detail === "gone").every(r => !r.act && !r.acts));
  hostSet(machine());
  assert.deepEqual(mod.footRows(v).map(r => [r.key, r.detail]), [["machine", "Disk 29% free"], ["machine-cpu", "86% free"], ["machine-mem", "20 GB free"]]);
  mod.footRows(v).find(r => r.key === "machine-cpu").acts.find(act => act.id === "pin").act(cx);
  assert.deepEqual(mod.footRows(v).map(r => [r.key, r.detail ?? ""]), [["machine", "Disk 29% free"], ["machine-mem", "20 GB free"], ["machine-cpu", "gone"]], "nothing moves under the pointer");
  v.nav.inside = false;
  assert.deepEqual(keys(mod.footRows(v)), ["machine", "machine-mem"]);
});

test("in the rail, the summary is the same row with its mark; the pinned rows are details, which the rail does not draw", async () => {
  await restart(); hostSet(machine());
  pinAct("mem").act(cx);
  const rail = rows({}, { rail: true });
  assert.deepEqual([rail[0].key, rail[0].detail, rail[0].gauge, rail[0].state], ["machine", "Disk 29% free", { value: 29, limit: 10, past: false }, null]);
  assert.deepEqual(rail.slice(1).map(r => [r.key, r.lv]), [["machine-mem", 1]]);
  const low = structuredClone(machine()); low.reading.measures[4].left = 10; hostSet(low);
  assert.equal(rows({}, { rail: true })[0].state, "modified");
  assert.equal(rows()[0].state, undefined, "unfolded, the gauge says it");
});
