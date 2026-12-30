// kanade-machine: when a machine is asked, which one, and what is written. Time and the machines are made up.
import { host as h } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const HERDR = `export * from "herdr-stub"; const h = globalThis.kanadeHost;
export const exec = (...a) => h.exec(...a), window = () => h.window, machines = () => h.machines;`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });
const { default: Stats } = await import("../mods/kanade-machine/main.js");

/** A mod, a clock and its timers. */
function bench(answer, { machine = null } = {}) {
  let now = 1e12, timers = [];
  Date.now = () => now;
  const settle = async () => { for (let i = 0; i < 20; i++) await null; }, cx = { spawn(f) { f(cx); }, timer: { after(ms, f) { const t = { at: now + ms, f, cancel() { timers = timers.filter(x => x !== t); } }; timers.push(t); return t; } } };
  Object.assign(h, { shared: {}, writes: 0, window: { platform: "linux", visible: true, active: true }, machines: [{ name: null, layout: "ready" }, { name: "harbor", layout: "ready" }], asked: [] });
  h.spaces = [{ id: "s", active: true, machine }];
  h.exec = async (cmd, args, { on } = {}) => { if (args.at(-1) === "uname -s") return { code: 0, stdout: "Linux\n" }; h.asked.push([(now - 1e12) / 1000, on ?? ""]); return answer(on ?? "", now); };
  const mod = new Stats(); mod.init?.({}, cx);
  const run = async seconds => { const end = now + seconds * 1000; await settle(); for (;;) { const t = timers.sort((a, b) => a.at - b.at)[0]; if (!t || t.at > end) break; now = t.at; t.cancel(); t.f(cx); await settle(); } now = end; };
  return { mod, run, draw: () => mod.render(cx), timers: () => timers, value: () => h.shared["kanade.machine"], times: () => h.asked.map(([at]) => at) };
}
const says = (cpu, mem = 50) => ({ code: 0, stdout: `os=linux\ncpu=${cpu}\nram_used_kb=${mem * 1e5}\nram_total_kb=10000000\n` });

test("every 10 s in front, every minute behind, never hidden; what looks the same isn't written again", async () => {
  const b = bench(() => says(20.2)); b.draw(); await b.run(60);
  assert.deepEqual(b.times(), [0, 10, 20, 30, 40, 50, 60]); assert.equal(h.writes, 2, "nothing known, then the figures");
  assert.deepEqual(b.value(), { v: 1, on: "", reading: { os: "Linux", up: null, cores: null, measures: [{ id: "cpu", left: 80 }, { id: "mem", left: 50, free: 4.8, all: 9.5 }] }, failed: null });
  h.asked = []; h.window.active = false; b.draw(); await b.run(121); assert.equal(h.asked.length, 2);
  h.asked = []; h.window.visible = false; b.draw(); await b.run(3600); assert.deepEqual([h.asked, b.timers().length], [[], 0], "no timer either");
  // Seen again after an hour, the old figures go at once, before the new ones come.
  Object.assign(h.window, { visible: true, active: true }); h.writes = 0; const { exec } = h; let answer; h.exec = () => new Promise(done => { answer = done; });
  b.draw(); await b.run(0); assert.equal(b.value().reading, null); answer(says(20)); await b.run(0); assert.equal(b.value().reading.measures[0].left, 80); assert.equal(h.writes, 2); h.exec = exec;
});
test("a figure that changes is written, once", async () => {
  const b = bench((_, now) => says(now < 1e12 + 25_000 ? 20 : 30)); b.draw(); await b.run(100); assert.equal(h.writes, 3); assert.equal(b.value().reading.measures[0].left, 70);
});
test("one that fails keeps its figures, says since when, and is asked less and less", async () => {
  const b = bench((_, now) => { if (now >= 1e12 + 10_000) throw new Error("ssh: harbor.example.org: secret"); return says(20); }, { machine: "harbor" }); b.draw(); await b.run(1500);
  assert.deepEqual(b.times(), [0, 10, 30, 70, 150, 310, 610, 910, 1210]); assert.ok(h.asked.every(([, on]) => on === "harbor"));
  assert.deepEqual(b.value().failed, { why: "No answer", since: 1e12 + 10_000, at: 1e12 }); assert.equal(b.value().reading, null, "past 3 min"); assert.doesNotMatch(JSON.stringify(h.shared), /secret|example/);
  assert.ok(h.writes <= 4, `${h.writes} writes`);
});
test("another machine: its own figures, none of the one before, and a slow one holds nothing back", async () => {
  let release; const b = bench(on => on ? new Promise(done => { release = () => done(says(60)); }) : says(20)); b.draw(); await b.run(5);
  h.spaces[0].machine = "harbor"; b.draw(); await b.run(1); assert.deepEqual([b.value().on, b.value().reading], ["harbor", null]);
  h.spaces[0].machine = null; b.draw(); await b.run(1); assert.equal(b.value().reading.measures[0].left, 80, "still fresh: shown at once");
  await b.run(10); assert.ok(h.asked.filter(([, on]) => !on).length >= 2, "asked while the other one hangs"); assert.equal(h.asked.filter(([, on]) => on).length, 1);
  release(); await b.run(1); assert.equal(b.value().on, "", "an answer come late isn't shown for another"); h.spaces[0].machine = "harbor"; b.draw(); await b.run(1); assert.equal(b.value().reading.measures[0].left, 40);
});
test("offline, nothing is asked; back, it is at once", async () => {
  const b = bench(() => says(20), { machine: "harbor" }); h.machines[1].layout = "unavailable"; b.draw(); await b.run(600);
  assert.deepEqual([h.asked, b.value().failed], [[], { why: "Offline", since: 1e12, at: null }]); assert.equal(h.writes, 1);
  h.machines[1].layout = "ready"; b.draw(); await b.run(1); assert.equal(b.value().failed, null); assert.equal(b.value().reading.measures[0].left, 80);
});
test("neither sh nor cmd there: said in a word, never what it answered", async () => {
  const b = bench(() => says(1), { machine: "harbor" }); h.exec = async () => ({ code: 1, stdout: "user@harbor denied" }); b.draw(); await b.run(1); assert.equal(b.value().failed.why, "Its figures can’t be read"); assert.doesNotMatch(JSON.stringify(h.shared), /denied/);
});
