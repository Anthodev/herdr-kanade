// kanade-subagent: one sub-agent, one row, whoever tells it. The shapes are those of the tests of kumi 3.5.3 (MIT).
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib-stubs.mjs";
import { herdr } from "./subagent-herdr.mjs";
herdr();
const { once, settle, inTree, kidOf } = await import("../mods/kanade-subagent/merge.js"), { readPi } = await import("../mods/kanade-subagent/pi.js");
const { fileKids } = await import("../mods/kanade-subagent/files.js"), { procKids, readProcs, learn } = await import("../mods/kanade-subagent/procs.js");
const { readKids, liveKids } = await import("../mods/kanade-subagent/kids.js");

const file = (terminal, pid, subagents, more) => JSON.stringify({ v: 1, terminal, pid, at: 5_000_000, session: "s1", subagents, ...more });
const pi = (subagents, o = {}) => readPi(typeof subagents === "string" ? subagents : file("t1", 42, subagents), { address: "t1", terminal: "t1", pid: 42, born: 1_000_000, program: "pi", ...o });
const none = { pids: new Map(), sessions: new Map() };
/** As the column gets them. */
const published = (found, o = none) => readKids({ v: 1, kids: settle(found, o).map(row => kidOf(row, new Map(), 9)) });
const short = kids => kids.map(k => [k.id, k.parent, k.name]);
const lane = (n, more) => ({ id: `v1:wf/task-${n}`, parent: "v1:wf", name: `Worker ${n}`, type: "worker", status: "working", file: `/s/child-${n}.jsonl`, runnerPid: 100 + n, ...more });
const wf = { id: "v1:wf", name: "workflow", type: "workflow", status: "working" };

test("a workflow of six in the background: it and its six, once each, wherever its roots stand", () => {
  const lanes = [1, 2, 3, 4, 5, 6].map(n => lane(n)), want = [["pi:t1:v1:wf", "t1", "workflow"], ...lanes.map((l, i) => [`pi:t1:${l.id}`, "pi:t1:v1:wf", `Worker ${i + 1}`])];
  assert.deepEqual(short(published(pi([wf, ...lanes]).found)), want);
  // An older extension gave each twice, sometimes before the workflow, and the step without what it runs in.
  const roots = lanes.map((l, i) => ({ ...l, id: `v1:child-${i + 1}`, parent: undefined })), bare = lanes.map(l => ({ ...l, runnerPid: undefined, name: "worker" }));
  assert.deepEqual(short(published(pi([...roots, wf, ...bare]).found)), want);
  assert.deepEqual(short(published(pi([wf, ...bare, ...roots]).found)), want);
  // Told by its process alone.
  assert.deepEqual(short(published(pi([...roots, wf, ...lanes.map(l => ({ ...l, file: undefined }))]).found)), want);
});
test("one nested in an agent that was told twice follows its step", () => {
  const nested = { id: "v1:child-1/nested", parent: "v1:child-1", name: "reviewer", type: "reviewer", status: "working" };
  const kids = published(pi([{ ...lane(1), id: "v1:child-1", parent: undefined }, nested, wf, lane(1)]).found);
  assert.deepEqual(short(kids), [["pi:t1:v1:wf", "t1", "workflow"], ["pi:t1:v1:wf/task-1", "pi:t1:v1:wf", "Worker 1"], ["pi:t1:v1:child-1/nested", "pi:t1:v1:wf/task-1", "reviewer"]]);
});
test("a run and its only step that write one conversation are one", () => {
  const kids = published(pi([{ id: "v1:a", name: "scout", type: "scout", file: "/s/a.jsonl" }, { id: "v1:a/step:0", parent: "v1:a", name: "Look at auth", type: "scout", file: "/s/a.jsonl" }]).found);
  assert.deepEqual(kids.map(k => [k.id, k.name, k.type]), [["pi:t1:v1:a", "Look at auth", "scout"]]);
});
test("same name and role, two agents: two rows; two steps in one process too", () => {
  const twin = id => ({ id, name: "Same title", type: "worker" });
  assert.equal(published(pi([twin("a"), twin("b"), { ...twin("c"), file: "/s/c.jsonl" }, { ...twin("d"), file: "/s/d.jsonl" }]).found).length, 4);
  assert.equal(published(pi([wf, lane(1, { runnerPid: 7 }), lane(2, { runnerPid: 7 }), { ...lane(3), id: "v1:x", parent: undefined, runnerPid: 7 }]).found).length, 4);
});
test("the file of another Pi, terminal or time, cut or huge, says nothing", () => {
  const ok = [{ id: "a", name: "A" }];
  for (const raw of [file("t2", 42, ok), file("t1", 43, ok), file("t1", 42, ok, { v: 2 }), file("t1", 42, ok, { at: 10 }), file("t1", 42, "x"), "[]", "null"]) assert.deepEqual(pi(raw)?.found, [], raw);
  // Not read isn't none.
  for (const raw of [file("t1", 42, ok).slice(0, -9), "", " ".repeat(1 << 20) + file("t1", 42, ok)]) assert.equal(pi(raw), null);
  assert.equal(pi([...ok, null, 3, { id: 4 }, { id: "", name: "x" }, { id: "b", status: "done" }]).found.length, 1);
});
test("what a file says is a line of text, a path of a conversation, a number", () => {
  const [row] = pi([{ id: "a", name: "\u001b[31mred\u001b[0m\nnext‮", type: "x".repeat(500), parent: "gone", file: "/etc/passwd", output: "/s/../x.output", runnerPid: "9", status: "odd" }]).found;
  assert.equal(row.name, "red next"); assert.equal(row.role.length, 160); assert.equal(row.parent, "t1"); assert.equal(row.file, null); assert.equal(row.output, null); assert.equal(row.runner, undefined); assert.equal(row.status, "working");
  assert.deepEqual(kidOf(row, new Map(), 9).can, []);
});
test("only a detached one of this computer, with its mailbox, can be stopped in Pi", () => {
  const stop = { channel: "b".repeat(32), startedAt: 1234 }, kid = { id: "agent-1", name: "A", output: "/tmp/x/s1/tasks/agent-1.output", stop }, can = (s, o) => kidOf(pi([s], o).found[0], new Map(), 9).can;
  assert.deepEqual(can(kid), ["read", "stop"]);
  for (const other of [{ stop: { ...stop, channel: "../x" } }, { stop: { channel: stop.channel } }, { output: "/tmp/x/s2/tasks/agent-1.output" }, { stop: undefined }]) assert.deepEqual(can({ ...kid, ...other }), ["read"]);
  assert.deepEqual(can(kid, { address: "vps/t1" }), ["read"]);
});

const P = (pid, ppid, comm, ticks = 5, born = 100, state = "S") => `P ${pid} ${ppid} ${state} ${ticks} 0 ${born} ${comm}`;
const agent = { address: "t1", pid: 42, program: "pi" };
test("the children that run the agent's own program, through others, once each", () => {
  const procs = readProcs(["B 1000 100", P(42, 1, "pi"), P(43, 42, "node"), P(44, 42, "pi"), P(45, 44, "pi"), P(46, 43, "pi"), P(47, 42, "pi", 5, 100, "Z"), P(48, 42, "a (b) c"), "P nonsense"]);
  assert.deepEqual(procKids(agent, procs, new Map(), 1).map(r => [r.pid, r.parent]), [[46, "t1"], [44, "t1"], [45, "proc:t1:44:100"]]);
  assert.equal(procs.all.get(44).at, 1_001_000);
  // Every tool of an agent that is only a script for node is a node.
  assert.deepEqual(procKids(agent, readProcs([P(42, 1, "node"), P(43, 42, "node")]), new Map(), 1), []);
});
test("at rest once its time stops moving, at work again when it moves; another with its number is another", () => {
  const memo = new Map(), at = (ticks, now, born) => procKids(agent, readProcs([P(42, 1, "pi"), P(44, 42, "pi", ticks, born)]), memo, now)[0];
  assert.deepEqual([at(5, 0).status, at(5, 11_000).status, at(5, 13_000).status, at(6, 14_000).status], ["working", "working", "idle", "working"]);
  assert.notEqual(at(5, 0).id, at(5, 0, 200).id);
});
test("seen by Pi and among the processes: the row of Pi, with what comes from the process", () => {
  const procs = readProcs([P(42, 1, "pi"), P(101, 42, "pi"), P(300, 101, "pi"), P(400, 42, "pi")]), told = [...pi([wf, lane(1)]).found, ...procKids(agent, procs, new Map(), 1)];
  assert.deepEqual(short(published(told)), [["pi:t1:v1:wf", "t1", "workflow"], ["pi:t1:v1:wf/task-1", "pi:t1:v1:wf", "Worker 1"], ["proc:t1:300:100", "pi:t1:v1:wf/task-1", "Sub-agent"], ["proc:t1:400:100", "t1", "Sub-agent"]]);
  // Another terminal's process with that number isn't it.
  assert.equal(settle([...pi([lane(1)]).found, { ...procKids(agent, procs, new Map(), 1)[0], root: "t9", parent: "t9" }], none).length, 2);
});
test("one that has a terminal has the row of its terminal, and those under it go there", () => {
  const under = { id: "v1:deep", parent: "v1:wf/task-1", name: "Deep", type: "scout" }, told = pi([wf, lane(1), under]).found;
  const kids = published(told, { pids: new Map([[101, "t8"], [42, "t1"]]), sessions: new Map() });
  assert.deepEqual(kids.map(k => [k.id, k.root, k.parent]), [["pi:t1:v1:wf", "t1", "t1"], ["pi:t1:v1:deep", "t8", "t8"]]);
  // By its conversation, when nobody says its process.
  const id = "12345678-1234-4234-8234-123456789abc", [row] = pi([{ id: "a", name: "A", file: `/s/2026_${id}.jsonl` }]).found;
  assert.equal(settle([row], { pids: new Map(), sessions: new Map([[id, "t8"]]) }).length, 0); assert.equal(settle([row], { pids: new Map(), sessions: new Map([[id, "t1"]]) }).length, 1);
});
test("parents first, and none lost in a circle", () => {
  const row = (id, parent) => ({ id, parent, root: "t1" });
  assert.deepEqual(inTree([row("c", "b"), row("b", "a"), row("a", "t1"), row("x", "y"), row("y", "x")]).map(r => [r.id, r.parent]), [["a", "t1"], ["b", "a"], ["c", "b"], ["x", "t1"], ["y", "x"]]);
  assert.equal(once([row("a", "t1"), row("a", "t1")]).length, 1);
});
test("since: kept while the state is the same, whatever the source says next", () => {
  const [row] = pi([{ id: "a", name: "A" }]).found, first = kidOf(row, new Map(), 100), before = new Map([[first.id, first]]);
  assert.equal(first.since, 100); assert.equal(kidOf(row, before, 200).since, 100); assert.equal(kidOf({ ...row, status: "idle" }, before, 200).since, 200);
});
test("a parent that closes takes all of its own with it", () => {
  const kids = published([...pi([wf, lane(1)]).found, ...pi([{ id: "a", name: "A" }], { address: "vps/t1" }).found]);
  assert.deepEqual(liveKids(["vps/t1"], kids).map(k => k.root), ["vps/t1"]); assert.deepEqual(liveKids([], kids), []);
});

const D = "/h/.claude/projects/-x/s1/subagents", who = () => ({ address: "t2", program: "claude" });
test("Claude Code's tasks until they hand back, or are silent for 20 min", () => {
  const lines = ["A 10000", `C 9 ${D}`, `S 9990 ${D}/agent-a.jsonl`, `S 9900 ${D}/agent-a.meta.json`, `S 9990 ${D}/agent-b.jsonl`, `S 8700 ${D}/agent-c.jsonl`, `S 9999 ${D}/agent-d.meta.json`,
    `M ${D}/agent-a.meta.json:"description":"Find \\"it\\" \\u00e9"`, `M ${D}/agent-a.meta.json:"agentType": "Explore"`, `M ${D}/agent-c.meta.json:"description":"Silent"`, `M ${D}/agent-d.meta.json:"agentType":"Plan"`, `M /elsewhere/agent-z.meta.json:"description":"no"`];
  assert.deepEqual(fileKids(lines, who).map(r => [r.id, r.name, r.role, r.since, r.file]), [["claude:t2:a", 'Find "it" é', "Explore", 9_900_000, `${D}/agent-a.jsonl`], ["claude:t2:d", "Plan", "Plan", 9_999_000, `${D}/agent-d.jsonl`]]);
  assert.deepEqual(fileKids(lines, () => undefined), []);
});
test("OMP's: at work, at rest once answered, gone once ended", () => {
  const O = "/h/.omp/agent/sessions/-x/s1", lines = ["A 10000", `O 9 ${O}`, `S 9990 ${O}/Scout.jsonl`, `S 9990 ${O}/Done.jsonl`, `S 9989 ${O}/Done.md`, `S 9990 ${O}/Again.jsonl`, `S 9900 ${O}/Again.md`, `S 9990 ${O}/Left.jsonl`, `X ${O}/Left.jsonl`, `S 9990 ${O}/changes.jsonl`];
  assert.deepEqual(fileKids(lines, who).map(r => [r.name, r.status]), [["Scout", "working"], ["Done", "idle"], ["Again", "working"]]);
});
test("the conversation of a process: what it says itself, else the only one that could be its own", () => {
  const procs = readProcs(["B 1000 100", P(42, 1, "pi"), P(44, 42, "pi"), P(45, 42, "pi", 5, 6000)]), memo = new Map(), look = said => { procKids(agent, procs, memo, 1); learn(said, [procs.all.get(44), procs.all.get(45)], memo, () => "t1"); return procKids(agent, procs, memo, 1).map(r => [r.name, r.file]); };
  const F = (n, sec, cwd = "/w") => `F ${sec} /tmp/pi-jar-scout-${n}/a.jsonl\t${JSON.stringify({ cwd })}`, J = (own, more) => `J 44 ${JSON.stringify({ v: 1, pid: 44, terminal: "t1", at: 1_002_000, file: "/s/own.jsonl", ...more })}`;
  assert.deepEqual(look(["E 44 PI_JAR_SUBAGENT_NAME=auth scout", "W 44 /w", "W 45 /w", F(1, 1002), F(2, 1003)].join("\n")), [["auth scout", null], [null, null]], "two could be: none is");
  assert.deepEqual(look(["W 44 /w", "W 45 /w", J(0, { pid: 45 }), F(1, 1001, "/other")].join("\n")), [["auth scout", null], [null, null]]);
  for (const more of [{ at: 1000 }, { terminal: "t7" }]) assert.equal(look(["W 44 /w", J(0, more)].join("\n"))[0][1], null);
  assert.deepEqual(look(["W 44 /w", "W 45 /v", J(), F(2, 1062, "/v")].join("\n")), [["auth scout", "/s/own.jsonl"], [null, "/tmp/pi-jar-scout-2/a.jsonl"]]);
});
