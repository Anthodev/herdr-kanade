// kanade-toast: what a notification says, hidden names, and where a press leads.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib-stubs.mjs";
const { masker, plain, tell } = await import("../mods/kanade-toast/words.js");
const { project } = await import("../mods/kanade-toast/names.js");

const PI = { key: "pi", name: "Pi", agent: true };
const MAKE = { key: "make", name: "Make", icon: "icons/make.svg", tint: true, agent: false, shell: false };
const SHELL = { key: "shell", name: "zsh", icon: "icons/zsh.svg", tint: true, agent: false, shell: true };
const SENSITIVE = { key: "secret-api", name: "secret-api", icon: "icons/secret-api.svg", tint: true, agent: false, shell: false };
const world = { home: "/home/me", quick: true, machines: [{ name: null }, { name: "kiln" }],
  spaces: [{ name: "secret-api", machine: null, branch: "fix/login-bug", tabs: [{ id: "a1", name: "Deploy it" }, { id: "a2", name: "2" }] }],
  panes: [{ pane: "p1", terminal: "t1", tab: "a1", name: "billing", branch: null, program: PI }], terminals: [{ address: "t1", state: "live", program: PI, name: "billing" }, { address: "t2", state: "live", parent: "t1", program: PI }, { address: "t3", state: "finished", program: PI }] };
const say = (note, hide = false, w = world) => tell(note, w, hide), agent = (terminal, title = "Pi needs you") => ({ title, body: "secret-api / Deploy it", level: "warning", action: { name: "agent.focus", args: { terminal } } });
const toolWorld = { ...world, panes: [...world.panes, { pane: "p2", terminal: "t4", tab: "a1", name: "build", branch: "fix/login-bug", program: MAKE }, { pane: "p3", terminal: "t5", tab: "a1", name: "prompt", branch: null, program: SHELL }, { pane: "p4", terminal: "t6", tab: "a1", name: "plain", branch: null, program: null }, { pane: "p6", terminal: "t8", tab: "a1", name: "runnerx", branch: null, program: SENSITIVE }], terminals: [...world.terminals, { address: "t4", state: "live", program: MAKE, name: "build" }, { address: "t5", state: "live", program: SHELL, name: "prompt" }, { address: "t6", state: "live", program: null, name: "plain" }, { address: "t7", state: "live", program: SHELL }, { address: "t8", state: "live", program: SENSITIVE, name: "runnerx" }] };
const tool = (terminal, title = "Build finished", body = "secret-api / Deploy it") => ({ title, body, level: "success", action: { name: "terminal.peek", args: { terminal } } });
const all = told => [told.title, told.body, told.event, told.workspace, told.say].filter(Boolean).join("|");

test("one line of words, whatever comes", () => {
  assert.equal(plain("a\n\n b\t c"), "a b c"); assert.equal(plain("\x1b[31mred\x1b[0m \x1b]8;;http://x\x07link\x1b]8;;\x07\x00\x9b"), "red link"); assert.equal(plain("ab\u202ecd\u200b"), "abcd");
  assert.equal(plain(null), ""); assert.equal(plain(12), "12"); assert.equal([...plain("é".repeat(9000))].length, 600); assert.equal(plain("   "), "");
});
test("each level has its mark, and nothing is empty", () => {
  assert.deepEqual(["info", "success", "warning", "error", "odd"].map(level => say({ title: "x", level }).state), [null, "done", "today", "late", null]);
  assert.equal(say({ level: "error" }).title, "Something went wrong"); assert.equal(say({}).title, "Notification"); const alone = say({ title: "\n", body: "Only this" }); assert.deepEqual([alone.title, alone.body], ["Only this", ""]);
  assert.equal(say({ title: "Bad", body: "Why", level: "error" }).say, "Error, Bad, Why");
});
test("an agent: its name, the event and the workspace only, its state, its logo, and where it is answered", () => {
  const paned = say(agent("t1")); assert.deepEqual([paned.state, paned.icon, paned.word, paned.run], ["blocked", PI, "Show", { name: "agent.focus", args: { terminal: "t1" } }]);
  assert.deepEqual([paned.title, paned.event, paned.workspace, paned.body], ["Pi", "Input required", "secret-api", ""]);
  assert.doesNotMatch(all(paned), /Deploy it|login-bug/, "no tab, no branch, anywhere");
  const done = say(agent("t1", "Pi finished")); assert.deepEqual([done.state, done.title, done.event, done.workspace], ["done", "Pi", "Task completed", "secret-api"]);
  assert.deepEqual(say(agent("t2")).run, { name: "kanade-quick.peek:t2", args: {} }); assert.deepEqual(say(agent("t2"), false, { ...world, quick: false }).run, { name: "terminal.peek", args: { terminal: "t2" } });
  for (const gone of ["t3", "t9"]) { const told = say(agent(gone)); assert.deepEqual([told.run, told.word, told.event, told.workspace], [null, "", "Input required", "secret-api"], "still said, with no Show when it cannot be answered"); }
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
  assert.equal(say(agent("t1", "Pi finished"), false, piWorld({ "subagents/run1": rec("needs_attention") })), null);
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
test("Pi waits for its own live descendants through a finished terminal, not for stale or unrelated activity", () => {
  const end = agent("t1", "Pi finished");
  const child = { address: "C", parent: "B", state: "live", status: "working" };
  const w = { ...world, terminals: [child, { address: "B", parent: "t1", state: "finished", status: "working" }, world.terminals[0],
    { address: "other", state: "live", status: "blocked" }, { address: "loop", parent: "loop", state: "live", status: "working" }] };
  for (const status of ["working", "blocked", "needs_attention"]) {
    child.status = status;
    assert.equal(say(end, false, w), null, status);
    assert.equal(say(agent("t1"), false, w).event, "Input required");
    const error = say({ ...end, level: "error" }, false, w);
    assert.deepEqual([error.state, error.event], ["late", "Task failed"]);
  }
  child.status = "done";
  assert.equal(say(end, false, w).event, "Task completed", "the very next finish is shown");
  child.status = "working"; child.state = "finished";
  assert.equal(say(end, false, w).event, "Task completed");
});

test("only a live Pi finish looks up kids, once for the whole branch", () => {
  let reads = 0;
  const w = { ...world, kidSnapshot(terminals) { reads++; return { terminals, kids: [{ root: "t2", status: "idle" }], blocked: new Map() }; } };
  const end = agent("t1", "Pi finished");
  assert.equal(say(agent("t1"), false, w).event, "Input required");
  assert.equal(say({ ...end, level: "error" }, false, w).event, "Task failed");
  assert.equal(say(agent("t3", "Pi finished"), false, w).event, "Task completed");
  assert.equal(say(agent("t2", "Pi finished"), false, w), null);
  assert.equal(reads, 0);
  assert.equal(say(end, false, w).event, "Task completed");
  assert.equal(reads, 1);
});
test("the word of an action is said once", () => {
  const undo = say({ title: "Note deleted", body: "Undo", action: { name: "kanade-core.undo" } }); assert.deepEqual([undo.word, undo.body, undo.icon, undo.run], ["Undo", "", "rotate-ccw", { name: "kanade-core.undo", args: {} }]);
  assert.equal(say({ title: "2 notes are due", action: { name: "kanade-update.notes" } }).icon, "download"); assert.equal(say({ title: "x", action: { name: "kanade-notes.open:a,b" } }).icon, "bell", "notes is no longer a mod of the layout"); assert.equal(say({ title: "x", action: { name: "else.thing" } }).word, "Open"); assert.equal(say({ title: "x" }).word, "");
});
test("hidden, no real name is left in a title or a body", () => {
  const real = /secret-api|login-bug|Deploy it|billing|kiln|\/home\/me/i, notes = [agent("t1"), agent("t1", "billing finished"), { ...agent("t9"), body: "secret-api / gone tab" }, { title: "SECRET-API is saved", body: "on fix/login-bug in /home/me/work/secret-api/src, from kiln" }, { title: "Deploy it hidden", body: "billing: done" }];
  for (const note of notes) { const told = say(note, true); assert.doesNotMatch(all(told), real); assert.match(all(say(note)), real); }
  assert.doesNotMatch(say({ ...agent("t9"), body: "secret-api / gone tab" }, true).body, /gone/); assert.equal(masker(world)("a secret-apis b"), "a secret-apis b", "whole words only");
  assert.deepEqual(say(agent("t1"), true).run, say(agent("t1")).run, "what it does stays");
});
test("a terminal tool: its program, its message and the workspace, Show only where it leads", () => {
  const found = say(tool("t4"), false, toolWorld);
  assert.deepEqual([found.title, found.event, found.workspace, found.body, found.word, found.icon], ["Make", "Build finished", "secret-api", "", "Show", MAKE]);
  assert.deepEqual(found.run, { name: "terminal.peek", args: { terminal: "t4" } });
  assert.doesNotMatch(all(found), /Deploy it|login-bug/, "no tab, no branch");
  const byPane = say({ title: "Tests passed", level: "success", action: { name: "pane.focus", args: { pane: "p2" } } }, false, toolWorld);
  assert.deepEqual([byPane.title, byPane.event, byPane.workspace, byPane.word], ["Make", "Tests passed", "secret-api", "Show"]);
  const words = say(tool("t4", "Build finished", "3 checks failed"), false, toolWorld);
  assert.equal(words.event, "Build finished: 3 checks failed", "a body that is not a place is kept, with the title");
  const gone = say(tool("t9"), false, toolWorld);
  assert.deepEqual([gone.title, gone.event, gone.workspace, gone.body], ["Build finished", "", "", "secret-api / Deploy it"], "unknown terminal: nothing invented, nothing lost");
  const shell = say(tool("t5", "Prompt ready"), false, toolWorld);
  assert.deepEqual([shell.title, shell.event, shell.workspace, shell.body, shell.word, shell.icon], ["Terminal", "Prompt ready", "secret-api", "", "Show", "terminal"], "a known plain terminal is a Terminal, with its workspace and Show");
  const bare = say(tool("t6", "Command finished"), false, toolWorld);
  assert.deepEqual([bare.title, bare.event, bare.workspace, bare.word, bare.icon], ["Terminal", "Command finished", "secret-api", "Show", "terminal"], "a terminal with no program is still a Terminal");
  const stray = say(tool("t7", "Deployment finished", "ship it"), false, toolWorld);
  assert.deepEqual([stray.title, stray.event, stray.workspace, stray.word], ["Terminal", "Deployment finished: ship it", "", "Show"], "no pane, no place in the body: no fabricated workspace");
  assert.doesNotMatch(stray.say, /secret-api|Deploy it/, "the accessible text invents no location either");
  const quiet = say({ title: "Saved", level: "success" }, false, toolWorld);
  assert.deepEqual([quiet.title, quiet.event, quiet.workspace, quiet.word], ["Saved", "", "", ""]);
});
test("terminal.show names the requested terminal, not the destination pane", () => {
  const w = { ...toolWorld, spaces: [...toolWorld.spaces, { name: "Frontend", tabs: [{ id: "dest" }] }],
    panes: [...toolWorld.panes, { pane: "dest", terminal: "other", tab: "dest", program: SHELL }] };
  const action = { name: "terminal.show", args: { terminal: "t4", pane: "dest" } };
  const n = say({ title: "Build complete", action }, false, w);
  assert.deepEqual([n.title, n.workspace, n.run], ["Make", "secret-api", action]);
});
test("a custom show command does not identify a terminal as sender", () => {
  const n = say({ title: "Logs", body: "Ready", icon: "file", action: { name: "logs.show", args: { terminal: "t4" } } }, false, toolWorld);
  assert.deepEqual([n.title, n.body, n.icon, n.workspace], ["Logs", "Ready", "file", ""]);
});
test("an action that merely mentions a terminal is no sender: Undo and kill stay generic", () => {
  const undo = say({ title: "Note deleted", body: "Undo", action: { name: "kanade-core.undo", args: { terminal: "t4" } } }, false, toolWorld);
  assert.deepEqual([undo.title, undo.event, undo.workspace, undo.word, undo.icon], ["Note deleted", "", "", "Undo", "rotate-ccw"]);
  assert.deepEqual(undo.run, { name: "kanade-core.undo", args: { terminal: "t4" } });
  const kill = say({ title: "Make stopped", action: { name: "terminal.kill", args: { terminal: "t4" } } }, false, toolWorld);
  assert.deepEqual([kill.title, kill.event, kill.workspace], ["Make stopped", "", ""]);
  const close = say({ title: "Pane closed", action: { name: "pane.close", args: { pane: "p2" } } }, false, toolWorld);
  assert.deepEqual([close.title, close.event, close.workspace], ["Pane closed", "", ""]);
  const modPane = { ...toolWorld, panes: [...toolWorld.panes, { pane: "pm", terminal: null, tab: "a1", mod: "kanade-files", title: "Files", name: null }] };
  const files = say({ title: "Files changed", action: { name: "pane.focus", args: { pane: "pm" } } }, false, modPane);
  assert.deepEqual([files.title, files.event, files.workspace], ["Files changed", "", ""], "a mod pane is no plain terminal");
});
test("a terminal tool, names hidden: the message and workspace are made up, the program stays", () => {
  const real = /secret-api|Deploy it|login-bug|build/i, told = say(tool("t4", "secret-api build in /home/me/work/secret-api", "billing: done on fix/login-bug"), true, toolWorld);
  assert.equal(told.title, "Make");
  assert.doesNotMatch(all(told), real);
  assert.match(say(tool("t4", "secret-api build", "billing: done"), false, toolWorld).event, /secret-api/);
  assert.equal(told.word, "Show");
  const sensitive = say(tool("t8", "secret-api runnerx finished"), true, toolWorld);
  assert.deepEqual([sensitive.title, sensitive.icon], ["Terminal", "terminal"], "a program name that is itself a hidden name is not shown raw");
  assert.doesNotMatch(all(sensitive), /secret-api|runnerx/);
  assert.equal(say(tool("t8"), false, toolWorld).title, "secret-api", "names not hidden: the program is still named");
  const shellHidden = say(tool("t5", "Prompt ready"), true, toolWorld);
  assert.deepEqual([shellHidden.title, shellHidden.workspace], ["Terminal", project("secret-api")], "a hidden shell terminal: Terminal heading, made-up workspace");
});
test("a login: the real command is copied, a made-up one is shown", () => {
  const note = { title: "kiln", body: "kiln needs login; run hc machine login kiln", level: "warning" }, told = say(note, true);
  assert.equal(told.copy, "hc machine login kiln"); assert.equal(told.word, "Copy"); assert.doesNotMatch(told.title + told.body + told.say, /kiln/); assert.equal(say(note).body, "hc machine login kiln");
  assert.equal(say({ title: "x", body: "a needs login; run hc machine login b" }).copy, null);
});
test("an error is never filtered, and never said as a success", () => {
  const errSub = say({ title: "Pi finished", body: "secret-api / Deploy it", level: "error", action: { name: "agent.focus", args: { terminal: "t2" } } });
  assert.ok(errSub, "a sub-agent's error finish is said, not closed unseen");
  assert.deepEqual([errSub.state, errSub.event], ["late", "Task failed"], "an error finish is late and failed, never done and completed");
  assert.match(errSub.say, /^Error, /, "the accessible text says Error");
  const rec = (/** @type {string} */ state) => ({ app: "pi-subagents", state });
  const between = { ...world, terminals: world.terminals.map(t => t.address === "t1" ? { ...t, report: { app: "pi", state: "idle" }, records: { "subagents/run1": rec("done"), "subagents/run2": rec("working") } } : t) };
  const errPi = say({ title: "Pi finished", level: "error", action: { name: "agent.focus", args: { terminal: "t1" } } }, false, between);
  assert.ok(errPi, "Pi's error finish between sub-agents is said, not held back");
  assert.deepEqual([errPi.state, errPi.event], ["late", "Task failed"]);
  const errNeed = say({ ...agent("t2"), level: "error" });
  assert.deepEqual([errNeed.state, errNeed.event], ["blocked", "Input required"], "an error need stays blocked and required, and is said");
  assert.match(errNeed.say, /Error/, "the accessible text says Error for a need too");
  assert.equal(say(agent("t2", "Pi finished")), null, "a plain sub-agent finish is still said nowhere");
});
test("tab indexes only count unsettled tabs in the active space; ids still reach put-away tabs", () => {
  const spaces = [{ active: false, tabs: [{ id: "a" }, { id: "b" }] }, { active: true, tabs: [{ id: "c", settled: true }, { id: "d" }] }];
  const select = args => say({ title: "Build", action: { name: "tab.select", args } }, false, { ...world, spaces });
  assert.equal(select({ index: 2 }).run, null);
  assert.equal(select({ index: 1 }).word, "Show");
  assert.equal(select({ id: "c" }).word, "Show");
  assert.equal(select({ id: "b" }).word, "Show");
});

test("agent.select indexes the live agents; agent.focus cannot answer a shell", () => {
  const select = (index, agents) => say({ title: "Build", action: { name: "agent.select", args: { index } } }, false, { ...world, agents });
  assert.equal(select(1, []).run, null);
  const agents = [{ address: "t1" }];
  assert.equal(select(1, agents).word, "Show");
  for (const index of [0, 1.5, 2]) assert.equal(select(index, agents).run, null);
  const returned = { ...world, panes: [{ ...world.panes[0], program: SHELL }] };
  assert.equal(say(agent("t1"), false, returned).run, null, "the pane already shows the shell");
  for (const terminal of ["t5", "t7"]) {
    const told = say(agent(terminal), false, toolWorld);
    assert.deepEqual([told.run, told.word, told.event], [null, "", "Input required"]);
  }
});

test("a press on a target that is gone leads nowhere, and the words stay", () => {
  const w = { ...toolWorld, spaces: [{ id: "s1", active: true, name: "secret-api", machine: null, branch: "fix/login-bug", tabs: [{ id: "a1", name: "Deploy it" }, { id: "a2", name: "2" }] }] };
  const gone = [
    { name: "pane.focus", args: { pane: "gone" } }, { name: "pane.focus", args: { terminal: "gone" } },
    { name: "tab.select", args: { id: "gone" } }, { name: "tab.select", args: { index: 99 } },
    { name: "space.select", args: { id: "gone" } }, { name: "space.select", args: { index: 99 } },
    { name: "terminal.peek", args: { terminal: "gone" } }, { name: "terminal.show", args: { terminal: "gone" } },
    { name: "kanade-quick.peek:gone", args: {} }, { name: "kanade-quick.peek:t3", args: {} },
  ];
  for (const action of gone) {
    const told = say({ title: "Build finished", body: "secret-api / Deploy it", level: "success", action }, false, w);
    assert.deepEqual([told.run, told.word], [null, ""], action.name + " " + JSON.stringify(action.args));
    assert.deepEqual([told.title, told.body], ["Build finished", "secret-api / Deploy it"], "the words stay whole: " + action.name);
  }
  const alive = [
    { name: "pane.focus", args: { pane: "p2" } }, { name: "tab.select", args: { id: "a2" } }, { name: "tab.select", args: { index: 2 } },
    { name: "space.select", args: { id: "s1" } }, { name: "space.select", args: { index: 1 } },
    { name: "terminal.peek", args: { terminal: "t4" } }, { name: "kanade-quick.peek:t2", args: {} },
  ];
  for (const action of alive) {
    const told = say({ title: "Build finished", body: "secret-api / Deploy it", level: "success", action }, false, w);
    assert.deepEqual(told.run, action, action.name + " " + JSON.stringify(action.args));
    assert.equal(told.word, "Show", action.name);
  }
  const undoGone = say({ title: "Note deleted", action: { name: "kanade-core.undo", args: { terminal: "gone" } } }, false, w);
  assert.deepEqual([undoGone.run?.name, undoGone.word], ["kanade-core.undo", "Undo"], "only navigation is checked: Undo still runs");
});
