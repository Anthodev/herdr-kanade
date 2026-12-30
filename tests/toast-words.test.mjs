// kanade-toast: what a notification says, hidden names, and where a press leads.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib-stubs.mjs";
const { masker, plain, tell } = await import("../mods/kanade-toast/words.js");

const PI = { key: "pi", name: "Pi", agent: true };
const world = { home: "/home/me", quick: true, machines: [{ name: null }, { name: "kiln" }],
  spaces: [{ name: "secret-api", machine: null, branch: "fix/login-bug", tabs: [{ id: "a1", name: "Deploy it" }, { id: "a2", name: "2" }] }],
  panes: [{ pane: "p1", terminal: "t1", tab: "a1", name: "billing", branch: null, program: PI }], terminals: [{ address: "t1", state: "live", program: PI, name: "billing" }, { address: "t2", state: "live", parent: "t1", program: PI }, { address: "t3", state: "finished", program: PI }] };
const say = (note, hide = false, w = world) => tell(note, w, hide), agent = (terminal, title = "Pi needs you") => ({ title, body: "secret-api / Deploy it", level: "warning", action: { name: "agent.focus", args: { terminal } } });

test("one line of words, whatever comes", () => {
  assert.equal(plain("a\n\n b\t c"), "a b c"); assert.equal(plain("\x1b[31mred\x1b[0m \x1b]8;;http://x\x07link\x1b]8;;\x07\x00\x9b"), "red link"); assert.equal(plain("ab\u202ecd\u200b"), "abcd");
  assert.equal(plain(null), ""); assert.equal(plain(12), "12"); assert.equal([...plain("é".repeat(9000))].length, 600); assert.equal(plain("   "), "");
});
test("each level has its mark, and nothing is empty", () => {
  assert.deepEqual(["info", "success", "warning", "error", "odd"].map(level => say({ title: "x", level }).state), [null, "done", "today", "late", null]);
  assert.equal(say({ level: "error" }).title, "Something went wrong"); assert.equal(say({}).title, "Notification"); const alone = say({ title: "\n", body: "Only this" }); assert.deepEqual([alone.title, alone.body], ["Only this", ""]);
  assert.equal(say({ title: "Bad", body: "Why", level: "error" }).say, "Error, Bad, Why");
});
test("an agent: its state, its logo, and the place where it is answered", () => {
  const paned = say(agent("t1")); assert.deepEqual([paned.state, paned.icon, paned.word, paned.run], ["blocked", PI, "Show", { name: "agent.focus", args: { terminal: "t1" } }]);
  assert.equal(say(agent("t1", "Pi finished")).state, "done");
  assert.deepEqual(say(agent("t2")).run, { name: "kanade-quick.peek:t2", args: {} }); assert.deepEqual(say(agent("t2"), false, { ...world, quick: false }).run, { name: "terminal.peek", args: { terminal: "t2" } });
  for (const gone of ["t3", "t9"]) { const told = say(agent(gone)); assert.equal(told.run, null); assert.equal(told.word, ""); }
});
test("a sub-agent's finish is said nowhere; its need, the main agent's finish and an ordinary success are", () => {
  assert.equal(say(agent("t2", "Pi finished")), null);
  assert.equal(say(agent("t2", "Anything finished"), true), null, "the name, hidden or not, never decides: the terminal's parent does");
  assert.equal(say(agent("t2")).state, "blocked", "its need is still said");
  assert.equal(say(agent("t1", "Pi finished")).state, "done", "the main agent's finish is still said");
  assert.equal(say({ title: "Pi finished", level: "success" }).state, "done", "an ordinary success is not an agent's finish");
  const gone = say(agent("t9", "Pi finished")); assert.deepEqual([gone.state, gone.run], ["done", null], "an unknown terminal is not guessed a sub-agent from its name");
  const rootless = { ...world, terminals: world.terminals.map(t => t.address === "t2" ? { ...t, parent: "" } : t) };
  assert.equal(say(agent("t2", "Pi finished"), false, rootless).state, "done", "only a parent on the terminal suppresses");
});
test("Pi finished between two sub-agents is said nowhere; the true finish after both, its need and everyone else's are", () => {
  const rec = (/** @type {string} */ state) => ({ app: "pi-subagents", state, title: "scout", msg: state === "done" ? "Finished" : "" });
  const piWorld = (/** @type {Record<string, any>} */ records, /** @type {Record<string, any>} */ extra = {}) => ({ ...world, terminals: world.terminals.map(t => t.address === "t1" ? { ...t, report: { app: "pi", state: "idle" }, records, ...extra } : t) });
  const between = piWorld({ "subagents/run1": rec("done"), "subagents/run2": rec("working") });
  assert.equal(say(agent("t1", "Pi finished"), false, between), null, "sequential tasks: the first is done and stays in the records, the second still works, so Pi's rest between them is not a finish");
  const waiting = piWorld({ "subagents/run1": rec("done"), "subagents/run2": rec("blocked") });
  assert.equal(say(agent("t1", "Pi finished"), false, waiting), null, "a blocked record holds the finish back too");
  const end = piWorld({ "subagents/run1": rec("done"), "subagents/run2": rec("done") });
  assert.equal(say(agent("t1", "Pi finished"), false, end).state, "done", "the true finish: only done records remain, and their mere presence never suppresses it");
  assert.equal(say(agent("t1", "Pi finished"), false, piWorld({ "subagents/run1": rec("done") })).state, "done", "one done record alone is not a sub-agent at work");
  assert.equal(say(agent("t1"), false, between).state, "blocked", "its need is still said, even between sub-agents");
  const reportOnly = { ...world, terminals: [{ address: "t1", state: "live", report: { app: "pi", state: "done" }, records: { "subagents/run2": rec("working") } }] };
  assert.equal(say(agent("t1", "Pi finished"), false, reportOnly), null, "Pi is known by the terminal's report, program or not");
  const elsewhere = { ...world, terminals: world.terminals.map(t => t.address === "t3" ? { ...t, report: { app: "pi", state: "idle" }, records: { "subagents/run9": rec("working") } } : t) };
  assert.equal(say(agent("t1", "Pi finished"), false, elsewhere).state, "done", "another terminal's working record does not hold this finish back");
  const other = piWorld({ "subagents/run2": rec("working") }, { program: { key: "claude", name: "Claude", agent: true }, report: { app: "claude-code", state: "idle" } });
  assert.equal(say(agent("t1", "Claude finished"), false, other).state, "done", "not concerned: another agent's finish is not Pi's, records or not");
  assert.equal(say(agent("t1", "Pi finished"), false, piWorld({ "x/run": { app: "other", state: "working" } })).state, "done", "a working record of another app is not a pi-subagents");
});
test("the word of an action is said once", () => {
  const undo = say({ title: "Note deleted", body: "Undo", action: { name: "kanade-core.undo" } }); assert.deepEqual([undo.word, undo.body, undo.icon, undo.run], ["Undo", "", "rotate-ccw", { name: "kanade-core.undo", args: {} }]);
  assert.equal(say({ title: "2 notes are due", action: { name: "kanade-update.notes" } }).icon, "download"); assert.equal(say({ title: "x", action: { name: "kanade-notes.open:a,b" } }).icon, "bell", "notes is no longer a mod of the layout"); assert.equal(say({ title: "x", action: { name: "else.thing" } }).word, "Open"); assert.equal(say({ title: "x" }).word, "");
});
test("hidden, no real name is left in a title or a body", () => {
  const real = /secret-api|login-bug|Deploy it|billing|kiln|\/home\/me/i, notes = [agent("t1"), agent("t1", "billing finished"), { ...agent("t9"), body: "secret-api / gone tab" }, { title: "SECRET-API is saved", body: "on fix/login-bug in /home/me/work/secret-api/src, from kiln" }, { title: "Deploy it hidden", body: "billing: done" }];
  for (const note of notes) { const told = say(note, true); assert.doesNotMatch([told.title, told.body, told.say].join("|"), real); assert.match([say(note).title, say(note).body].join("|"), real); }
  assert.doesNotMatch(say({ ...agent("t9"), body: "secret-api / gone tab" }, true).body, /gone/); assert.equal(masker(world)("a secret-apis b"), "a secret-apis b", "whole words only");
  assert.deepEqual(say(agent("t1"), true).run, say(agent("t1")).run, "what it does stays");
});
test("a login: the real command is copied, a made-up one is shown", () => {
  const note = { title: "kiln", body: "kiln needs login; run hc machine login kiln", level: "warning" }, told = say(note, true);
  assert.equal(told.copy, "hc machine login kiln"); assert.equal(told.word, "Copy"); assert.doesNotMatch(told.title + told.body + told.say, /kiln/); assert.equal(say(note).body, "hc machine login kiln");
  assert.equal(say({ title: "x", body: "a needs login; run hc machine login b" }).copy, null);
});
