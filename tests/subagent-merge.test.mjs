// kanade-subagent: one sub-agent, one row, whoever tells it. The shapes are those of the tests of kumi 3.5.3 (MIT).
import assert from "node:assert/strict";
import { test } from "node:test";
import { host } from "./lib-stubs.mjs";
import { herdr } from "./subagent-herdr.mjs";
herdr();
const { once, settle, inTree, kidOf } = await import("../mods/kanade-subagent/merge.js"), { readPi } = await import("../mods/kanade-subagent/pi.js");
const { fileKids } = await import("../mods/kanade-subagent/files.js"), { procKids, readProcs, learn } = await import("../mods/kanade-subagent/procs.js");
const { readKids, liveKids, stopKid, kidAsked } = await import("../mods/kanade-subagent/kids.js");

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
  const [row] = pi([{ id: "a", name: "\u001b[31mred\u001b[0m\nnext‮", type: "x".repeat(500), parent: "gone", file: "/etc/passwd", output: "/s/../x.output", runnerPid: "9", status: "running" }]).found;
  assert.equal(row.name, "red next"); assert.equal(row.role.length, 160); assert.equal(row.parent, "t1"); assert.equal(row.file, null); assert.equal(row.output, null); assert.equal(row.runner, undefined); assert.equal(row.status, "working");
  assert.deepEqual(kidOf(row, new Map(), 9).can, []);
});
test("only a detached one of this computer, with its mailbox, can be stopped in Pi", () => {
  const stop = { channel: "b".repeat(32), startedAt: 1234 }, kid = { id: "agent-1", name: "A", output: "/tmp/x/s1/tasks/agent-1.output", stop }, can = (s, o) => kidOf(pi([s], o).found[0], new Map(), 9).can;
  assert.deepEqual(can(kid), ["read", "stop"]);
  for (const other of [{ stop: { ...stop, channel: "../x" } }, { stop: { channel: stop.channel } }, { output: "/tmp/x/s2/tasks/agent-1.output" }, { stop: undefined }]) assert.deepEqual(can({ ...kid, ...other }), ["read"]);
  assert.deepEqual(can(kid, { address: "vps/t1" }), ["read"]);
});

test("a Stop request is for one launch, never just its reusable id", () => {
  const stop = { channel: "d".repeat(32), startedAt: 1234 }, row = { id: "agent-1", output: "/tmp/x/s1/tasks/agent-1.output", stop };
  const kid = published(pi([row]).found)[0];
  host.shared = { "kanade.kids": { v: 1, kids: [kid] } };
  stopKid(kid);
  assert.equal(kidAsked()?.id, kid.id);
  host.shared["kanade.kids"].kids = [{ ...kid, source: { ...kid.source, startedAt: 2345 } }];
  assert.equal(kidAsked(), null);
  assert.deepEqual(published(pi([row, row]).found)[0].can, ["read"]);
});

const P = (pid, ppid, comm, ticks = 5, born = 100, state = "S") => `P ${pid} ${ppid} ${state} ${ticks} 0 ${born} ${comm}`;
const agent = { address: "t1", pid: 42, program: "pi" };

test("only live Pi rows, in the right state, through finished ancestors in any order", () => {
  const links = Array.from({ length: 18 }, (_, i) => ({ id: "n"+i, parent: i ? "n"+(i-1) : "a", status: "done" }));
  const rows = [{ id: "b", parent: "n17", status: "needs_attention" }, ...links.reverse(), { id: "a", status: "pending" },
    { id: "c", status: "error" }, { id: "d", status: "queued" }, { id: "e", status: "running" },
    { id: "gone", status: "cancelled" }, { id: "bad\nid" }, { id: "other", status: "odd" }];
  assert.deepEqual(published(pi(rows).found).map(k => [k.id, k.parent, k.status]), [
    ["pi:t1:a", "t1", "idle"], ["pi:t1:b", "pi:t1:a", "blocked"], ["pi:t1:c", "t1", "blocked"],
    ["pi:t1:d", "t1", "idle"], ["pi:t1:e", "t1", "working"],
  ]);
  assert.equal(pi([{ id: "x", parent: "z" }, { id: "z", parent: "z", status: "done" }]).found[0].parent, "t1");
});

test("Pi accepts absolute POSIX, drive and UNC paths, not devices, traversal or swapped extensions", () => {
  const parse = file => pi([{ id: "a", file, output: file }]).found[0];
  for (const f of ["/work/x.jsonl", "C:\\work files\\x.jsonl", "D:/dir/x.jsonl", "\\\\server\\share\\x.jsonl", "//server/share/x.jsonl"]) {
    assert.equal(parse(f).file, f); assert.equal(parse(f).output, null);
  }
  assert.equal(parse("/a.output").file, null);
  for (const f of ["C:x.jsonl", "c:\\..\\x.jsonl", "/a\\..\\x.jsonl", "\\\\server\\x.jsonl", "\\\\?\\C:\\x.jsonl", "//./pipe/x.jsonl", "C:\\x:stream.jsonl", "/a\nb.jsonl"]) assert.equal(parse(f).file, null, f);
});

test("two unrelated workers claiming the same file are not aliases", () => {
  const rows = [lane(1), lane(2, { file: lane(1).file, status: "blocked" })];
  const kids = published(pi([wf, ...rows]).found);
  assert.deepEqual(kids.slice(1).map(k => [k.name, k.status, k.source.file]), [["Worker 1", "working", null], ["Worker 2", "blocked", null]]);
});

test("a shared transcript does not identify a Tintinweb agent and its child", () => {
  const root = { id: "agent1", file: "/s/shared.jsonl", output: "/s/s1/tasks/agent1.output" };
  const child = { id: "agent2", parent: root.id, file: root.file, output: "/s/s1/tasks/agent2.output", activityState: "needs_attention" };
  const other = published(pi([root, { id: "batch" }, { ...child, parent: "batch" }]).found);
  assert.deepEqual(other.map(k => [k.id, k.parent, k.source.file, k.source.output]), [
    ["pi:t1:agent1", "t1", null, root.output],
    ["pi:t1:batch", "t1", null, null],
    ["pi:t1:agent2", "pi:t1:batch", null, child.output],
  ]);
  for (const rows of [[root, child], [child, root], [{ ...root, output: undefined }, { ...child, output: undefined }]]) {
    const kids = published(pi(rows).found);
    assert.deepEqual(kids.map(k => [k.id, k.parent, k.status, k.source.file, k.source.output]), [
      ["pi:t1:agent1", "t1", "working", null, rows[0].output ? root.output : null],
      ["pi:t1:agent2", "pi:t1:agent1", "blocked", null, rows[0].output ? child.output : null],
    ]);
  }
});

test("differing publisher identity invalidates persisted durations, not stable row ids", () => {
  const [row] = pi([{ id: "a" }]).found;
  const first = kidOf({ ...row, instance: "a" }, new Map(), 10);
  const next = kidOf({ ...row, instance: "b" }, new Map([[first.id, first]]), 20);
  assert.equal(first.id, next.id); assert.equal(next.since, 20);
});

test("a native transcript supplements just its own runner and never confers Stop", () => {
  const [native] = procKids(agent, readProcs([P(42, 1, "pi"), P(44, 42, "pi")]), new Map(), 1);
  native.file = "/s/only.jsonl";
  assert.deepEqual(published([native])[0].can, ["read"]);
  const one = { id: "a", runnerPid: 44, status: "blocked" };
  const [kid] = published([...pi([one]).found, native]);
  assert.deepEqual([kid.status, kid.source.file, kid.can], ["blocked", native.file, ["read"]]);
  assert.deepEqual(published([...pi([one, { ...one, id: "b" }]).found, native]).map(k => k.source.file), [null, null]);
  assert.deepEqual(published([...pi([{ id: "a", file: native.file }]).found, native]).map(k => k.id), ["pi:t1:a"]);
});

test("PID sidecars must match this lifetime, terminal and any private dump filename", () => {
  const proc = readProcs(["B 1000 100", P(42, 1, "pi"), P(44, 42, "pi")]), path = "/home/a/.cache/herdr-kanade/context/pi/proc-44.jsonl";
  const get = more => {
    const memo = new Map(), rows = () => procKids(agent, proc, memo, 1);
    rows();
    const data = { v: 1, pid: 44, terminal: "t1", updatedAt: 1_003_000, file: path, ...more };
    learn("J 44 " + JSON.stringify(data) + "\nA 1003", [proc.all.get(44)], memo, () => "t1");
    return rows()[0].file;
  };
  assert.equal(get({}), path);
  for (const more of [{ updatedAt: 1_005_000 }, { updatedAt: 999_000 }, { pid: 9 }, { terminal: "t2" }, { file: path.replace("44", "45") }, { file: "/tmp/proc-44.jsonl" }]) assert.equal(get(more), null);
  assert.equal(get({ updatedAt: undefined, at: 1_007_000 }), null);
});

test("scoped pi-jar discovery does not guess another worker's file, even when only one is found", () => {
  const procs = readProcs(["B 1000 100", P(42, 1, "pi"), P(44, 42, "pi")]), memo = new Map(), rows = () => procKids(agent, procs, memo, 1);
  rows();
  const scan = lines => { learn(lines.join("\n"), [procs.all.get(44)], memo, () => "t1"); return rows()[0].file; };
  const path = "/tmp/pi-jar-fork-123/a.jsonl", f = "F 1001 " + path + "\t" + JSON.stringify({ cwd: "/w" });
  assert.equal(scan(["W 44 /w", "D 44 /tmp/pi-jar-fork-else", f]), null);
  assert.equal(scan(["W 44 /w", "D 44 ", f]), null);
  assert.equal(scan(["D 44 /tmp/pi-jar-fork-123", f]), path);
});

test("machine-wide claims are checked after consolidating Pi and its own runner", () => {
  const file = "/s/shared.jsonl", output = "/s/s1/tasks/x.output", stop = { channel: "a".repeat(32), startedAt: 100 };
  const a = pi([{ id: "x", runnerPid: 44, file, output, stop }]).found[0];
  const b = pi([{ id: "x", file, output, stop }], { address: "t2" }).found[0];
  const [runner] = procKids(agent, readProcs([P(42, 1, "pi"), P(44, 42, "pi")]), new Map(), 1);
  runner.file = file;
  assert.deepEqual(published([a, runner]).map(k => k.can), [["read", "stop"]]);
  assert.deepEqual(published([a, b, runner]).map(k => [k.source.file, k.source.output, k.can]), [[null, null, []], [null, null, []]]);
  assert.deepEqual(published([b, runner]).map(k => k.source.file), [null, null]);
  const foreign = { ...runner, root: "t2", parent: "t2", pid: 45, id: "proc:t2:45:100" };
  assert.deepEqual(published([a, runner, foreign]).map(k => k.source.file), [null, null]);
  assert.deepEqual(published([{ ...a, file: null }, runner, b]).map(k => k.source.file), [null, null]);
});

test("a confirmed orphan keeps its root only during both process lifetimes", () => {
  const memo = new Map(), first = P(42, 1, "pi"), child = P(44, 43, "pi");
  const scan = (...lines) => procKids(agent, readProcs(lines), memo, 1).map(r => [r.pid, r.parent]);
  assert.deepEqual(scan(first, P(43, 42, "pi"), child), [[43, "t1"], [44, "proc:t1:43:100"]]);
  assert.deepEqual(scan(first, P(44, 1, "pi")), [[44, "t1"]]);
  assert.deepEqual(scan(first, P(44, 1, "pi", 5, 800)), []);
  assert.deepEqual(scan(P(42, 1, "pi", 5, 800), P(44, 1, "pi")), []);
});

test("process depth does not truncate nested workers", () => {
  const procs = readProcs(Array.from({ length: 24 }, (_, i) => P(42+i, 41+i, "pi")));
  assert.equal(procKids(agent, procs, new Map(), 1).length, 23);
});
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
