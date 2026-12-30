// The gauge of a pane's head: which file says it, when it is read, and that nothing runs while nobody looks.
import { makeCx } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const at = "../mods/kanade-pane/";
const { ContextReader, LIMIT, REST_MS, RETRY_MS, WORKING_MS, contextGauge, makeQueue, shareText, strategyFor } = await import(`${at}context.js`);
const { NO_READING, UNSURE, completeLines, integrationFile, observeJsonFile, titleIds, uuid7Time } = await import(`${at}locate.js`);
const { default: claude, checkSession, displayTokens, findTranscript, parseSnapshot, slug, usageTokens } = await import(`${at}agent-claude.js`);
const { default: codex, findRollout, rolloutId } = await import(`${at}agent-codex.js`);
const { default: pi } = await import(`${at}agent-pi.js`);
const { default: opencode } = await import(`${at}agent-opencode.js`);

const HOME = "/home/me", iso = ms => new Date(ms).toISOString(), lines = (...all) => all.map(l => typeof l === "string" ? l : JSON.stringify(l)).join("\n") + "\n";
/** A computer: its files, its terminals. `asked` counts what is read. */
function computer({ files = {}, terminals = { t1: { pid: 10, created: 0, title: "" } }, env = {}, open = {} } = {}) {
  const io = {
    files, terminals, asked: [], clock: 1e12, home: HOME, now: () => io.clock,
    terminal: async t => { io.asked.push("hc"); return io.terminals[t] ?? null; },
    env: async pid => env[pid] ?? {}, readText: async p => files[p]?.text ?? null,
    stat: async p => files[p] ? { size: files[p].text.length, mtime: files[p].mtime ?? 1 } : null,
    tail: async p => { io.asked.push(`tail ${p}`); return files[p] ? { text: files[p].text, whole: true } : null; },
    head: async p => files[p]?.text ?? null, openFiles: async pid => open[pid] ?? null,
    list: async dir => [...new Set(Object.keys(files).filter(p => p.startsWith(`${dir}/`)).map(p => p.slice(dir.length + 1).split("/")[0]))],
    lastLinesWith: async (p, text) => (files[p]?.text ?? "").split("\n").filter(l => l.includes(text)).reverse(),
  };
  return io;
}
const answer = (used, ms, more = {}) => ({ type: "assistant", timestamp: iso(ms), message: { model: "m1", usage: { input_tokens: used - 5, output_tokens: 5 } }, ...more });
const context = (window, ms, model = "m1") => ({ type: "user", isMeta: true, timestamp: iso(ms), sessionId: "s1", message: { content: `## Context Usage\n\n**Model:** ${model}\n**Tokens:** 48.1k / ${window} (5%)` } });
const transcript = `${HOME}/.claude/projects/-made-up/s1.jsonl`;
const claudeAt = (...log) => computer({ files: { [`${HOME}/.claude/sessions/10.json`]: { text: JSON.stringify({ pid: 10, sessionId: "s1", cwd: "/made/up", kind: "interactive", startedAt: 1000 }) }, [transcript]: { text: lines(...log) } } });
const readWith = async (strategy, io, memo = {}) => { const source = await strategy.locate("t1", io, memo); return source && typeof source !== "symbol" ? strategy.read(source, io, memo) : source; };

test("Claude Code: the last answer of the main thread, in the window that /context gave for this model", async () => {
  const r = await readWith(claude, claudeAt(context("200k", 2000), answer(90_000, 3000), answer(500, 4000, { isSidechain: true })));
  assert.deepEqual(r, { used: 90_000, window: 200_000, percent: null, at: 3000 });
  assert.equal((await readWith(claude, claudeAt(context("200k", 2000, "other"), answer(90_000, 3000)))).window, null);
  // Said before this run of the session: the window may have changed since.
  assert.equal((await readWith(claude, claudeAt(context("200k", 500), answer(90_000, 3000)))).window, null);
  assert.equal(await readWith(claude, claudeAt("not json")), NO_READING);
});
test("Claude Code: a compaction replaces the answers before it; Roundup's status line gives the window where it is", async () => {
  const boundary = { type: "system", subtype: "compact_boundary", timestamp: iso(5000), compactMetadata: { postTokens: 1200 } };
  assert.equal(findTranscript([JSON.stringify(answer(90_000, 3000)), JSON.stringify(boundary)], true).used, 1200);
  assert.equal(findTranscript(["{}"], false), undefined); assert.equal(findTranscript(["{}"], true), null);
  const io = claudeAt(answer(90_000, 3000));
  io.files[`${HOME}/.cache/herdr-roundup/context/claude/t1.json`] = { text: JSON.stringify({ v: 1, terminal: "t1", pid: 10, at: 4000, claude: { session_id: "s1", model: { id: "m1" }, context_window: { context_window_size: 100_000, current_usage: { input_tokens: 82_000 } } } }) };
  assert.deepEqual(await readWith(claude, io), { used: 82_000, window: 100_000, percent: null, at: 4000 });
});
test("Claude Code: only this terminal's own session, started by a person", async () => {
  const fg = { pid: 10, created: 5000, title: "" };
  assert.ok(checkSession({ sessionId: "s", pid: 10, startedAt: 5000 }, fg));
  for (const s of [null, { sessionId: "" }, { sessionId: "s", pid: 11 }, { sessionId: "s", kind: "print" }, { sessionId: "s", startedAt: 1000 }]) assert.equal(checkSession(s, fg), null);
  const io = claudeAt(answer(1, 1)); io.env = async () => ({ HC_TERMINAL_ID: "t9" });
  assert.equal(await claude.locate("t1", io, {}), null);
  assert.equal(slug("/a b/c.d"), "-a-b-c-d"); assert.equal(displayTokens("1.5m"), 1_500_000); assert.equal(displayTokens("x"), null);
  assert.equal(usageTokens({ input_tokens: 1, iterations: [{ input_tokens: 2 }, { input_tokens: 3, output_tokens: 4 }] }), 7); assert.equal(usageTokens({ input_tokens: -1 }), null);
  assert.equal(parseSnapshot(JSON.stringify({ ...context("200k", 1), isMeta: false })), null);
});

const ID = "01a1d750-0653-7190-914d-7c804aaaaaaa", count = (used, ms) => ({ type: "event_msg", timestamp: iso(ms), payload: { type: "token_count", info: { last_token_usage: { total_tokens: used }, model_context_window: 1000 } } }), turn = model => ({ type: "turn_context", payload: { model } });
test("Codex: the rollout its title names, else the person's one it holds open; none when there is a doubt", async () => {
  const day = new Date(uuid7Time(ID)), two = n => String(n).padStart(2, "0"), dir = `${HOME}/.codex/sessions/${day.getFullYear()}/${two(day.getMonth() + 1)}/${two(day.getDate())}`, path = `${dir}/rollout-x-${ID}.jsonl`;
  const file = { text: lines({ type: "session_meta", payload: { thread_source: "user" } }, turn("a"), count(420, 9)) };
  const io = computer({ files: { [path]: file }, terminals: { t1: { pid: 10, created: 0, title: "codex 01a1d750-0653-7190-914d-7c804..." } } });
  assert.equal((await readWith(codex, io)).used, 420); assert.equal(rolloutId(path), ID);
  assert.equal(codex.stillSame({ byTitle: true, session: ID }, { pid: 10, title: "ffffffff-0653-7190-914d-7c804" }, io), false);
  assert.equal(codex.stillSame({ byTitle: true, session: ID }, { pid: 10, title: "starting" }, io), true);
  io.files[`${dir}/rollout-y-${ID}.jsonl`] = file;
  assert.equal(await codex.locate("t1", io, {}), null);
  const free = computer({ files: { [path]: file, [`/x/rollout-${ID}.jsonl`]: file }, open: { 10: [path] } });
  assert.equal((await readWith(codex, free)).window, 1000);
  assert.equal(await codex.locate("t1", { ...free, openFiles: async () => [path, `/x/rollout-${ID}.jsonl`] }, {}), null);
  assert.equal(titleIds("nothing").length, 0);
});
test("Codex: no number after a compaction or for another model", () => {
  const say = (...all) => findRollout(all.map(l => JSON.stringify(l)), true);
  assert.equal(say(turn("a"), count(1, 1), { type: "compacted" }), null); assert.equal(say(turn("a"), count(1, 1), turn("b")), null);
  assert.equal(say(turn("a"), count(7, 1), turn("a")).used, 7); assert.equal(findRollout(["{}"], false), undefined);
});
test("Pi and opencode: what their additions keep, by this very process; else no gauge", async () => {
  assert.equal(integrationFile({ home: HOME }, "pi", "t1"), `${HOME}/.cache/herdr-kanade/context/pi/t1.json`);
  assert.equal(integrationFile({ home: HOME }, "claude", "t1"), `${HOME}/.cache/herdr-roundup/context/claude/t1.json`);
  assert.equal(integrationFile({ home: HOME }, "opencode", "t1"), `${HOME}/.cache/herdr-roundup/context/opencode/t1.json`);
  const kept = (agent, more) => ({ [`${HOME}/.cache/${agent === "pi" ? "herdr-kanade" : "herdr-roundup"}/context/${agent}/t1.json`]: { text: JSON.stringify({ v: 1, terminal: "t1", pid: 10, at: 5, used: 10, window: 100, ...more }) } });
  assert.equal((await readWith(opencode, computer({ files: kept("opencode") }))).used, 10); assert.equal(await readWith(opencode, computer({ files: kept("opencode", { pid: 11 }) })), null);
  assert.equal((await readWith(pi, computer({ files: kept("pi") }))).used, 10); assert.equal(await readWith(pi, computer()), null);
  assert.equal(await readWith(pi, computer({ files: kept("pi", { used: 0 }) })), NO_READING);
  // fish above it, in the same group.
  const stat = (pid, comm, parent) => ({ text: `${pid} (${comm}) S ${parent} 10 10 0 10 ${"0 ".repeat(13)}77 0` });
  const io = computer({ files: { ...kept("pi", { pid: 12 }), "/proc/10/stat": stat(10, "fish", 1), "/proc/12/stat": stat(12, "pi", 10), "/proc/10/task/10/children": { text: "12 " } } });
  const source = await pi.locate("t1", io, {});
  assert.equal(source.pid, 12); assert.equal(source.foregroundPid, 10); assert.equal(await pi.stillSame(source, {}, io), true);
  delete io.files["/proc/12/stat"]; assert.equal(await pi.stillSame(source, {}, io), false);
});
test("a stat without its content, or the reverse, counts for nothing", async () => {
  const io = computer({ files: { "/a": { text: "{" }, "/b": { text: "{}" } } });
  assert.equal((await observeJsonFile(io, "/a")).stat, UNSURE); assert.equal((await observeJsonFile(io, "/none")).stat, null); assert.equal((await observeJsonFile(io, "/b")).stat.size, 2);
  assert.deepEqual(completeLines("cut\none\nwriting", false), ["one"]);
});

const pane = (more = {}) => ({ terminal: "t1", status: "idle", app: "claude-code", program: { key: "claude" }, ...more });
/** A reader whose clock is by hand: `next()` runs the wait it set, and gives its length. */
function reader(io, o = {}) {
  const cx = makeCx(), waits = [], r = new ContextReader(io, { queue: makeQueue(2), ...o });
  cx.timer.after = (ms, f) => { const wait = { ms, f, off: false, cancel() { this.off = true; } }; waits.push(wait); return wait; };
  cx.spawn = f => { Promise.resolve(f(cx)); return { cancel() {} }; };
  const live = () => waits.filter(w => !w.off);
  return { r, cx, live, async next() { const [wait] = live(); if (!wait) return null; wait.off = true; wait.f(cx); for (let i = 0; i < 60; i++) await null; return wait.ms; } };
}
test("a file that didn't change isn't read again, and the looks at rest grow rare", async () => {
  const io = claudeAt(context("200k", 2000), answer(90_000, 3000)), { r, cx, next } = reader(io), tails = () => io.asked.filter(a => a.startsWith("tail")).length;
  r.see(pane(), cx); await next();
  assert.equal(r.share, 45); assert.equal(cx.notified, 1); assert.equal(tails(), 1);
  assert.deepEqual([await next(), await next(), await next(), await next()], [...REST_MS, REST_MS[2]]); assert.equal(tails(), 1); assert.equal(cx.notified, 1);
  io.files[transcript] = { text: lines(context("200k", 2000), answer(170_000, 9000)), mtime: 2 };
  r.see(pane({ status: "working" }), cx); assert.equal(await next(), 0); assert.equal(r.share, 85);
  assert.equal(await next(), 2000); assert.equal(await next(), WORKING_MS);
});
test("out of sight nothing runs, and it reads again when it is drawn again", async () => {
  let shown = true;
  const io = claudeAt(context("200k", 2000), answer(90_000, 3000)), { r, cx, next, live } = reader(io, { onScreen: () => shown });
  r.see(pane(), cx); await next(); shown = false; const asked = io.asked.length;
  await next(); assert.equal(io.asked.length, asked); assert.equal(live().length, 0); assert.equal(r.share, 45);
  shown = true; r.see(pane(), cx); assert.equal(live().length, 1); assert.equal(await next(), 0); assert.ok(io.asked.length > asked);
  r.close(); assert.equal(live().length, 0); r.see(pane(), cx); assert.equal(live().length, 0);
});
test("another program forgets the last one's; no answer from hc proves nothing; what fails is tried later and later", async () => {
  const io = claudeAt(context("200k", 2000), answer(90_000, 3000)), { r, cx, next, live } = reader(io);
  r.see(pane(), cx); await next(); const { t1 } = io.terminals;
  delete io.terminals.t1; await next(); assert.equal(r.share, 45);
  io.terminals.t1 = { ...t1, pid: 11 }; await next(); assert.equal(r.share, null);
  assert.deepEqual([await next(), await next(), await next()], RETRY_MS.slice(0, 3));
  r.see(pane({ app: null, program: { key: "shell" } }), cx); assert.equal(live().length, 0);
});
test("two reads at once, and one that is dropped gives its place", async () => {
  const q = makeQueue(1), first = q.enter(() => new Promise(() => {})), second = q.enter(async () => true), third = q.enter(async () => true);
  second.release(); first.release(); assert.deepEqual(await Promise.all([first.promise, second.promise, third.promise]), [false, false, true]);
});
test("another machine's agents have no gauge here, nor does a program that isn't one", () => {
  assert.equal(strategyFor(pane())?.id, "claude"); assert.equal(strategyFor(pane({ terminal: "vps/t1" })), null); assert.equal(strategyFor({ terminal: null }), null); assert.equal(strategyFor(undefined), null);
  assert.equal(contextGauge(null), null); assert.deepEqual(contextGauge(79.6), { value: 79.6, limit: LIMIT, past: true }); assert.equal(contextGauge(79.4).past, false); assert.equal(shareText(0.2), "<1%"); assert.equal(shareText(41.6), "42%");
});
