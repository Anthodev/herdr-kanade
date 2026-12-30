// kanade-quota: when each provider is asked, what is written, what outlives a restart. Time and the answers are made up.
import { host as h } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const HERDR = `export * from "herdr-stub"; const h = globalThis.kanadeHost;
export const exec = (...a) => h.exec(...a), window = () => h.window, nextCommand = () => new Promise(done => { h.command = done; });`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });
const { default: Quota } = await import("../mods/kanade-quota/main.js"), store = new Map();
globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };

const T = 1e12, MIN = 60_000; let now = T, timers = [];
Date.now = () => now;
const settle = async () => { for (let i = 0; i < 30; i++) await null; };
const cx = { notify() {}, phase: () => "event", spawn(f) { f(cx); }, timer: { after(ms, f) { const t = { at: now + ms, f, cancel() { timers = timers.filter(x => x !== t); } }; timers.push(t); return t; } } };
/** Until `minutes` after the start. */
const run = async minutes => { const end = T + minutes * MIN; await settle(); for (;;) { const t = timers.sort((a, b) => a.at - b.at)[0]; if (!t || t.at > end) break; now = t.at; t.cancel(); t.f(cx); await settle(); } now = end; };
/** Starts the mod, as after a restart. Only Codex is there, and says `h.answer()`. */
const start = () => { timers = []; const mod = new Quota(); mod.init({}, cx); mod.render(cx); return mod; };
const reset = answer => { now = T; store.clear(); Object.assign(h, { shared: {}, writes: 0, window: { platform: "linux", visible: true, active: true }, asked: [], answer }); h.exec = async (cmd, [path]) => { const name = path.split("/").at(-1); h.asked.push([(now - T) / MIN, name]); return name === "codex.sh" ? h.answer() : { code: 127, stdout: "" }; }; };
const times = (name = "codex.sh") => h.asked.filter(([, n]) => n === name).map(([at]) => at), value = () => h.shared["kanade.quota"], codex = () => value()?.providers[0];
const ok = (usedPercent, resetsAt = 1e9 + 9000) => ({ code: 0, stdout: JSON.stringify({ id: 2, result: { rateLimits: { primary: { usedPercent, windowDurationMins: 300, resetsAt } } } }) });
const bad = message => ({ code: 0, stdout: JSON.stringify({ id: 2, error: { code: 1, message } }) });

test("every 5 min, an hour for those that aren't there; the same figures aren't written again", async () => {
  let n = 0; reset(() => ok(38, 1e9 + 9000 + n++ % 3)); start(); await run(61);
  assert.deepEqual(times(), [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]); assert.deepEqual(times("claude.sh"), [0, 60]); assert.equal(h.writes, 2, "nobody known, then the figures: their end a second later is the same");
  assert.deepEqual(value(), { v: 1, providers: [{ id: "codex", name: "Codex", plan: null, windows: [{ id: "codex:primary", name: "5 hours", left: 62, resets: 1e9 + 9000 }], failed: null }] });
  h.answer = () => ok(39); await run(66); assert.equal(h.writes, 3); assert.equal(codex().windows[0].left, 61);
});
test("hidden, nothing runs; seen again, old figures go before the new ones come", async () => {
  reset(() => ok(38)); const mod = start(); await run(1); h.window.visible = false; mod.render(cx); await run(200); assert.deepEqual([times(), timers.length], [[0], 0]);
  let answer; h.answer = () => new Promise(done => { answer = done; }); h.window.visible = true; mod.render(cx); await run(200); assert.deepEqual(value().providers, []); answer(ok(50)); await run(200); assert.equal(codex().windows[0].left, 50);
});
test("a failure: the figures stay with their age, then go; it is asked less and less", async () => {
  reset(() => now < T + 5 * MIN ? ok(38) : { code: 1, stdout: "" }); start(); await run(7); assert.deepEqual(codex().failed, { why: "No answer", since: T + 5 * MIN, at: T }); assert.equal(codex().windows[0].left, 62);
  await run(240); assert.deepEqual(times(), [0, 5, 10, 20, 40, 80, 140, 200]); assert.deepEqual(codex().windows, []); assert.equal(h.writes, 4, "nobody, the figures, the failure, no figures");
  h.answer = () => ok(10); await run(261); assert.deepEqual([codex().failed, codex().windows[0].left], [null, 90]);
});
test("asked too often: a quarter of an hour at least, even when someone asks", async () => {
  reset(() => bad("429 Too Many Requests")); start(); await run(1); assert.deepEqual([codex().failed.why, codex().failed.at], ["Asked too often", null]);
  for (const at of [2, 5, 9]) { await run(at); h.command("refresh"); await settle(); } await run(14); assert.deepEqual(times(), [0]); await run(16); assert.deepEqual(times(), [0, 15]); assert.doesNotMatch(JSON.stringify([h.shared, ...store]), /Requests/);
});
test("someone asks: at once, but not twice in half a minute", async () => {
  reset(() => ok(38)); start(); await run(0.2); h.command("refresh"); await run(0.3); assert.deepEqual(times(), [0]); await run(1); h.command("refresh"); await settle(); h.command("refresh"); await run(1.1); assert.deepEqual(times(), [0, 1]);
});
test("starting again isn't asking again", async () => {
  reset(() => ok(38)); for (let i = 0; i < 5; i++) { start(); await run(i / 2); } assert.deepEqual(times(), [0]); assert.equal(h.writes, 2); start(); await run(6); assert.deepEqual(times(), [0, 5]);
  // Away for hours: asked at once.
  now = T + 600 * MIN; start(); await run(600); assert.equal(times().length, 3);
  // Nothing that was read is kept beside what is shown.
  assert.deepEqual(Object.keys(JSON.parse(store.get("asked")).codex), ["asked", "next", "fails", "good"]);
});
test("never signed in, it has no row; signed out since, it says so for a day", async () => {
  const out = () => bad("chatgpt authentication required for me@example.org"); reset(out); start(); await run(30); assert.deepEqual(value().providers, []);
  reset(() => ok(38)); start(); await run(1); h.answer = out; await run(20); assert.equal(codex().failed.why, "Signed out"); assert.doesNotMatch(JSON.stringify([h.shared, ...store]), /example/); await run(26 * 60); assert.deepEqual(value().providers, []);
});
test("an answer that isn't one, and a program that never ends", async () => {
  reset(() => ({ code: 0, stdout: "{\"id\":2,\"result\":{\"rateLimits\":3}}" })); start(); await run(1); assert.equal(codex().failed.why, "Its answer can’t be read");
  reset(() => { throw new Error("timed out: sh /home/me/secret"); }); start(); await run(1); assert.equal(codex().failed.why, "No answer"); assert.doesNotMatch(JSON.stringify(h.shared), /secret/);
});
