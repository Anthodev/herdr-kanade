// The real Pi extension and Kanade readers, with only Pi's events, Herdr and HOME replaced.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import extension from "../integrations/kanade-context.js";
import { host } from "./lib-stubs.mjs";
import { herdr } from "./subagent-herdr.mjs";

herdr();
const { readPi, stopInPi } = await import("../mods/kanade-subagent/pi.js");
const { settle, kidOf } = await import("../mods/kanade-subagent/merge.js");
const { find, nothing } = await import("../mods/kanade-subagent/find.js");
const { default: pane } = await import("../mods/kanade-pane/agent-pi.js");
const { parseLive } = await import("../mods/kanade-subagent/sessions.js");
const session = "12345678-1234-1234-1234-123456789abc", sessionFile = "/fake/" + session + ".jsonl";
const privateFields = { task: "SECRET task", sessionName: "SECRET session", description: "SECRET description" };
const manager = Symbol.for("pi-subagents:manager");

function fixture(t, options = {}) {
  const home = mkdtempSync(join(tmpdir(), "kanade-context-"));
  const dir = join(home, ".cache/herdr-kanade/context/pi"), dest = join(dir, "t1.json");
  const env = { HOME: home, PI_SUBAGENTS_TEMP_ROOT: home, HC_TERMINAL_ID: "t1", PI_SUBAGENT_CHILD: "", PI_JAR_SUBAGENT_NAME: "", PI_JAR_CHILD: "", KANADE_PI_STOP: "", ...options.env };
  const saved = Object.keys(env).map(key => [key, process.env[key]]);
  Object.assign(process.env, env);
  assert.equal(homedir(), home);
  const handlers = new Map(), bus = new EventEmitter();
  const events = {
    on(name, fn) { bus.on(name, fn); return () => bus.off(name, fn); },
    emit: (name, data) => bus.emit(name, data),
  };
  const ctx = { mode: options.mode || "tui", hasUI: true, getContextUsage: () => ({ tokens: 100, contextWindow: 1000, percent: 10 }),
    sessionManager: { getSessionId: () => session, getSessionFile: () => sessionFile } };
  const send = (type, data) => handlers.get(type)?.({ type, ...data }, ctx);
  const tool = (stage, data = {}, toolCallId = "call", toolName = "subagent") =>
    send("tool_execution_" + stage, { toolName, toolCallId, ...data });
  const raw = () => {
    const data = readFileSync(dest, "utf8");
    assert.doesNotMatch(data, /SECRET/);
    return data;
  };
  const rows = () => readPi(raw(), { address: "t1", terminal: "t1", pid: process.pid, born: null, program: "pi" }).found;
  const snapshot = () => JSON.parse(raw());
  t.after(() => {
    send("session_shutdown");
    for (const [k, v] of saved) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(home, { recursive: true, force: true });
  });
  options.setup?.(home, bus);
  extension({ on: (name, fn) => handlers.set(name, fn), events });
  send("session_start", { reason: "startup" });
  return { home, dir, dest, ctx, raw, rows, snapshot, send, tool, bus };
}

test("private v1 terminal file drives the gauge and live session; reload never removes a replacement", async t => {
  const { home, dir, dest, snapshot, raw, ctx, send, bus } = fixture(t);
  const first = statSync(dest);
  assert.equal(first.mode & 0o777, 0o600);
  assert.equal(statSync(dir).mode & 0o777, 0o700);
  assert.deepEqual(readdirSync(dir), ["t1.json"]);
  assert.deepEqual(snapshot().subagents, []);
  const io = { home, terminal: async () => ({ pid: process.pid }), env: async () => ({ HC_TERMINAL_ID: "t1" }),
    readText: async path => path === dest ? raw() : null, stat: async () => first };
  const source = await pane.locate("t1", io, {});
  assert.equal(source.session, session);
  assert.deepEqual(await pane.read(source), { used: 100, window: 1000, percent: 10, at: snapshot().at });
  const line = raw().match(/"session":"[^"]*"/)[0];
  assert.equal(parseLive("--pi--\n" + dest + ":" + line + "\n").ids.get("pi t1"), session);
  ctx.getContextUsage = () => ({ tokens: null, contextWindow: 1000, percent: null });
  send("session_compact");
  assert.notEqual(statSync(dest).ino, first.ino);
  assert.equal(snapshot().used, null);
  ctx.getContextUsage = () => ({ tokens: 222, contextWindow: 1000, percent: 22.2 });
  send("turn_end");
  assert.equal(snapshot().used, 222);
  send("session_shutdown", { reason: "reload" });
  assert.equal(existsSync(dest), false);
  assert.deepEqual(bus.eventNames(), []);
  send("session_start", { reason: "reload" });
  writeFileSync(dest, "new owner");
  ctx.getContextUsage = () => undefined;
  send("agent_end");
  send("session_shutdown");
  assert.equal(raw(), "new owner");
});

for (const options of [{ mode: "print" }, { env: { HC_TERMINAL_ID: "../outside" } },
  { env: { HC_TERMINAL_ID: "" } }, { env: { PI_SUBAGENT_CHILD: "1" } }]) {
  test("not a terminal owner: " + JSON.stringify(options), t => {
    const { dir } = fixture(t, options);
    assert.equal(existsSync(dir), false);
  });
}

test("a pi-jar child reports its own session file without replacing a terminal snapshot", t => {
  const { dir, dest, send } = fixture(t, { mode: "json", env: { PI_JAR_SUBAGENT_NAME: "worker" } });
  const path = join(dir, "proc-" + process.pid + ".json");
  assert.equal(existsSync(dest), false);
  assert.equal(JSON.parse(readFileSync(path, "utf8")).file, sessionFile);
  send("session_shutdown");
  assert.equal(existsSync(path), false);
});

test("foreground singles keep their launch label, role, file and identity across partial updates", t => {
  const { tool, rows, send } = fixture(t);
  const args = { ...privateFields, agent: "scout", label: "  Audit  tests ", async: false };
  tool("start", { args });
  const id = rows()[0].id;
  tool("update", { partialResult: { details: { mode: "single", runId: "run", progress: [
    { ...privateFields, agent: "scout", index: 0, status: "running", sessionFile: "/s/first.jsonl" },
  ] } } });
  tool("update", { partialResult: { details: { mode: "single", results: [{ ...privateFields, agent: "scout", index: 0 }] } } });
  assert.deepEqual(rows().map(r => [r.id, r.name, r.role, r.file]), [[id, "Audit tests", "scout", "/s/first.jsonl"]]);
  tool("start", { args: { ...args, label: " " } }, "other");
  tool("end", { isError: true });
  assert.deepEqual(rows().map(r => r.name), ["scout"]);
  send("agent_end");
  assert.deepEqual(rows(), []);
});

test("foreground workflow labels join trace run keys to child ids, never array order, role or status text", t => {
  const { tool, rows, snapshot } = fixture(t);
  const workflow = (stage, data) => tool(stage, data, "wf", "subagent_workflow");
  const chunk = (children, trace) => workflow("update", { partialResult: { details: {
    mode: "workflow", runId: "w", workflow: { trace }, workflowChildren: { workflowRunId: "w", children },
  } } });
  const a = { childId: "test", state: "running", agent: "worker", ...privateFields };
  const b = { ...a, childId: "fix" }, c = { ...a, childId: "verify" };
  const trace = [a, b].map(({ childId }, i) => ({ operation: "run", state: "started", key: childId, label: ["Test", "Fix"][i] }));
  trace.push({ operation: "status", key: "verify", label: "SECRET not a run" });
  workflow("start", { args: { async: false, script: "SECRET", options: { label: "Release" } } });
  chunk([b, a, c], trace);
  const [parent, testRow, fixRow, verifyRow] = rows();
  assert.deepEqual([parent.name, testRow.name, fixRow.name, verifyRow.name], ["Release", "Test", "Fix", "worker"]);
  assert.equal(testRow.parent, parent.id);
  chunk([{ ...a, sessionFile: "/s/test.jsonl" }, c, b], []);
  assert.equal(rows().find(r => r.id === testRow.id).file, "/s/test.jsonl");
  assert.equal(rows().find(r => r.id === fixRow.id).name, "Fix");
  chunk([{ ...b, state: "completed" }, c, a], undefined);
  assert.equal(snapshot().subagents.length, 3);
  workflow("end");
  assert.deepEqual(rows(), []);
});

test("parallel foreground children sharing a role retain labels by stable launch index", t => {
  const { tool, rows } = fixture(t);
  const tasks = ["One", "Two"].map(label => ({ agent: "scout", label, ...privateFields }));
  tool("start", { args: { tasks, async: false } });
  const progress = [1, 0].map(index => ({ index, agent: "scout", status: "running", sessionFile: "/s/" + index + ".jsonl" }));
  tool("update", { partialResult: { details: { mode: "parallel", progress } } });
  assert.deepEqual(rows().map(r => [r.parent, r.name, r.file]), [["t1", "One", "/s/0.jsonl"], ["t1", "Two", "/s/1.jsonl"]]);
});

test("foreground parallel duplicates without labels are numbered by launch index despite reordered progress", t => {
  const { tool, rows } = fixture(t);
  const tasks = [{ agent: "worker" }, { agent: "worker" }, { agent: "scout" }].map(task => ({ ...task, ...privateFields }));
  tool("start", { args: { tasks, async: false } });
  const progress = [2, 0, 1].map(index => ({ index, agent: tasks[index].agent, status: "running", sessionFile: "/s/" + index + ".jsonl" }));
  tool("update", { partialResult: { details: { mode: "parallel", progress } } });
  assert.deepEqual(rows().map(r => [r.parent, r.name, r.role, r.file]),
    [["t1", "worker #1", "worker", "/s/0.jsonl"], ["t1", "worker #2", "worker", "/s/1.jsonl"], ["t1", "scout", "scout", "/s/2.jsonl"]]);
});

test("a foreground task batch can switch to generated workflow keys before its first child", t => {
  const { tool, rows } = fixture(t);
  const tasks = [{ agent: "worker", label: "Read docs", ...privateFields }];
  tool("start", { args: { tasks, async: false } });
  tool("update", { partialResult: { details: { mode: "parallel", progress: [] } } });
  assert.deepEqual(rows(), []);
  const child = { childId: "task-1", agent: "task-1", label: "task-1", state: "running", runId: "child" };
  tool("update", { partialResult: { details: { mode: "workflow", workflowChildren: { children: [child] } } } });
  assert.deepEqual(rows().map(r => [r.parent, r.name, r.role]), [["t1", "Read docs", "worker"]]);
});

function background(home, id, mode = "single") {
  const asyncDir = join(home, id);
  mkdirSync(asyncDir);
  const start = { ...privateFields, id, asyncDir, mode, sessionId: sessionFile, agent: mode === "single" ? "worker" : mode };
  const status = (steps, extra) => writeFileSync(join(asyncDir, "status.json"), JSON.stringify({
    mode, runId: id, sessionId: sessionFile, state: "running", steps, ...extra,
  }));
  return { start, status, asyncDir };
}

test("background work survives the launch turn; only a matching status can add a label and conversation", t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { home, bus, rows, send, tool } = fixture(t);
  const job = background(home, "background");
  const step = { ...privateFields, agent: "worker", status: "running", label: "Review", sessionFile: "/s/review.jsonl" };
  job.status([step], { runId: "another" });
  tool("start", { args: { agent: "worker", ...privateFields } });
  bus.emit("subagent:async-started", { ...job.start, pid: 987, toolCallId: "call" });
  tool("end", { result: { details: { asyncId: "background" } } });
  send("agent_end");
  assert.deepEqual(rows().map(r => r.name), ["worker"]);
  job.status([step]);
  t.mock.timers.tick(1300);
  assert.deepEqual(rows().map(r => [r.name, r.file, r.runner, r.slot]), [["Review", "/s/review.jsonl", 987, undefined]]);
  job.status([step], { state: "complete" });
  t.mock.timers.tick(1300);
  assert.deepEqual(rows(), []);
  bus.emit("subagent:async-started", { ...job.start, sessionId: "another-session", id: "another" });
  assert.deepEqual(rows(), []);
});

test("a resumed single never inherits a prompt via step.label, including the initial pre-runner status", t => {
  const { home, bus, rows } = fixture(t);
  const resumed = background(home, "resumed");
  const step = { agent: "worker", label: "SECRET previous task", status: "pending" };
  resumed.status([step]);
  bus.emit("subagent:async-started", { ...resumed.start, pid: 987 });
  assert.deepEqual(rows().map(r => r.name), ["worker"]);
  resumed.status([{ ...step, status: "running", sessionName: "worker: SECRET previous task" }], { revivedFrom: "old" });
  bus.emit("subagent:jobs-changed", { version: 1 });
  assert.deepEqual(rows().map(r => r.name), ["worker"]);
  const normal = background(home, "normal");
  normal.status([{ ...step, label: "Review changes" }], { toolCallId: "nested-tool-id" });
  bus.emit("subagent:async-started", { ...normal.start, toolCallId: "nested-tool-id" });
  assert.deepEqual(rows().map(r => r.name), ["worker", "Review changes"]);
});

test("subagent_workflow options.label follows the right async run even when starts are reversed", t => {
  const { home, bus, tool, rows } = fixture(t);
  const call = (id, label, async) => tool("start", { args: { script: "SECRET", async, options: { label } } }, id, "subagent_workflow");
  call("one", "Audit", false);
  assert.deepEqual(rows().map(r => r.name), ["Audit"]);
  tool("update", { partialResult: { details: { mode: "workflow", workflow: { trace: [] } } } }, "one", "subagent_workflow");
  assert.deepEqual(rows().map(r => r.name), ["Audit"]);
  tool("end", {}, "one", "subagent_workflow");
  call("two", "Build docs", true);
  call("three", "Check tests", true);
  const job = background(home, "three-job", "workflow");
  job.status([], { toolCallId: "three" });
  bus.emit("subagent:async-started", job.start);
  assert.deepEqual(rows().map(r => r.name), ["Check tests"]);
  tool("end", { result: { details: { asyncId: "three-job" } } }, "three", "subagent_workflow");
  bus.emit("subagent:async-started", background(home, "two-job", "workflow").start);
  tool("end", { result: { details: { asyncId: "two-job" } } }, "two", "subagent_workflow");
  assert.deepEqual(rows().map(r => r.name), ["Check tests", "Build docs"]);
});

const requestEvent = "subagents:rpc:v1:request";
const runNode = id => ({ kind: "subagent", state: "running", id, label: "SECRET snapshot", progressText: "SECRET" });
function reply(bus, request, runs, omitted = { runs: 0, children: 0, byteLimitExceeded: false }) {
  assert.equal(request.method, "status");
  assert.equal(request.version, 1);
  assert.equal(request.params, undefined);
  const asyncSnapshot = { kind: "pi-subagents.async-status-snapshot", version: 1, generatedAt: Date.now(), runs, omitted };
  bus.emit("subagents:rpc:v1:reply:" + request.requestId, { ...request, success: true, data: { asyncSnapshot } });
}

test("startup and reload restore active owned runs only, following materialized workflow steps by runId", t => {
  const requests = [];
  const { bus, send, rows, home } = fixture(t, { setup(home, bus) {
    const root = join(home, "async-subagent-runs");
    mkdirSync(root);
    const step = { agent: "worker", status: "running", label: "SECRET old task", sessionFile: "/s/revived.jsonl" };
    background(root, "workflow", "workflow").status([{ agent: "worker", status: "running", workflowKey: "step", runId: "child", label: "Review docs" }]);
    background(root, "child").status([step], { parentWorkflowRunId: "workflow", workflowKey: "step", revivedFrom: "previous", pid: 777 });
    background(root, "normal").status([{ ...step, label: "Audit", sessionFile: "/s/audit.jsonl" }], { toolCallId: "nested", pid: 888 });
    background(root, "other").status([step], { sessionId: "/other/session.jsonl", toolCallId: "x" });
    background(root, "unknown").status([step], { sessionId: undefined, toolCallId: "y" });
    background(root, "wrong-id").status([step], { runId: "wrong", toolCallId: "z" });
    background(root, "done").status([step], { state: "complete", toolCallId: "done" });
    bus.on(requestEvent, request => requests.push(request));
  } });
  const wf = { ...runNode("workflow"), kind: "workflow", children: [
    { ...runNode("step"), kind: "step", runId: "child" }, { ...runNode("normal"), kind: "host-step" },
  ] };
  reply(bus, requests.shift(), [wf, ...["other", "unknown", "wrong-id", "done", "../unsafe", "missing"].map(runNode)]);
  assert.deepEqual(rows().map(r => [r.parent, r.name, r.runner, r.file]), [["t1", "Review docs", 777, "/s/revived.jsonl"]]);
  send("session_shutdown", { reason: "reload" });
  send("session_start", { reason: "reload" });
  reply(bus, requests.shift(), [runNode("normal")]);
  assert.deepEqual(rows().map(r => [r.name, r.runner]), [["Audit", 888]]);
  bus.emit("subagent:jobs-changed", { version: 1 });
  reply(bus, requests.shift(), [], { runs: 1, children: 0, byteLimitExceeded: true });
  assert.equal(rows().length, 1, "an omitted run isn't a completion");
  bus.emit("subagent:jobs-changed", { version: 1 });
  reply(bus, requests.shift(), []);
  assert.deepEqual(rows(), []);
  const resumed = background(join(home, "async-subagent-runs"), "new");
  resumed.status([{ agent: "scout", status: "pending", label: "SECRET prior prompt" }]);
  bus.emit("subagents:rpc:v1:ready", { session: { sessionId: session } });
  reply(bus, requests.shift(), [runNode("new")]);
  assert.deepEqual(rows().map(r => r.name), ["scout"]);
  bus.emit("subagent:jobs-changed", { version: 1 });
  reply(bus, requests.shift(), [{ ...runNode("new"), state: "complete" }], { runs: 1, children: 0, byteLimitExceeded: true });
  assert.deepEqual(rows(), []);
  bus.emit("subagent:jobs-changed", { version: 1 });
  reply(bus, requests.shift(), [runNode("new")]);
  assert.deepEqual(rows(), [], "a late active snapshot cannot override a terminal state");
});

test("late status replies and stale snapshots cannot resurrect completed or previous-session jobs", t => {
  const requests = [];
  const { bus, send, rows } = fixture(t, { setup(home, bus) {
    const root = join(home, "async-subagent-runs");
    mkdirSync(root);
    background(root, "stale").status([{ agent: "worker", status: "running" }]);
    bus.on(requestEvent, request => requests.push(request));
  } });
  bus.emit("subagent:jobs-changed", { version: 1 });
  reply(bus, requests.shift(), [runNode("stale")]);
  assert.deepEqual(rows(), []);
  bus.emit("subagent:async-complete", { runId: "stale", sessionId: session });
  reply(bus, requests.shift(), [runNode("stale")]);
  assert.deepEqual(rows(), []);
  bus.emit("subagent:jobs-changed", { version: 1 });
  send("session_shutdown");
  send("session_start");
  reply(bus, requests.shift(), [runNode("stale")]);
  assert.deepEqual(rows(), []);
  send("session_shutdown");
  assert.deepEqual(bus.eventNames(), [requestEvent]);
});

test("a background workflow key used as a placeholder is not a label; explicit trace labels still count", t => {
  const { home, bus, rows } = fixture(t);
  const job = background(home, "workflow", "workflow");
  const steps = ["first", "second", "third"].map(workflowKey => ({
    ...privateFields, workflowKey, label: workflowKey, agent: "reviewer", status: "running",
  }));
  steps[2].label = "Review docs";
  job.status(steps, { workflow: { trace: [{ operation: "run", key: "second", label: "second" }] } });
  bus.emit("subagent:async-started", job.start);
  assert.deepEqual(rows().map(r => r.name).sort(), ["Review docs", "reviewer", "second"]);
  writeFileSync(join(job.asyncDir, "status.json"), "{");
  bus.emit("subagent:jobs-changed");
  assert.equal(rows().length, 3);
  bus.emit("subagent:async-complete", { runId: "workflow" });
  assert.deepEqual(rows(), []);
});

for (const labels of ["none", "launch", "status"]) test("compiled workflow shows only its two agents; labels from " + labels, t => {
  const { home, bus, rows, snapshot, tool, send } = fixture(t);
  const job = background(home, "batch", "workflow"), names = labels === "none" ? ["debbuger", "debbuger"] : ["Read logs", "Check tests"];
  const tasks = names.map(name => ({ ...privateFields, agent: "debbuger", label: labels === "launch" ? name : undefined }));
  if (labels !== "status") tool("start", { args: { tasks } });
  const steps = [1, 2].map(n => ({
    ...privateFields, agent: "debbuger", workflowKey: "task-" + n, label: labels === "status" ? names[n - 1] : "task-" + n, status: "running",
    parentWorkflowRunId: "batch", runId: "child-" + n, sessionFile: "/s/child-" + n + ".jsonl",
  }));
  const workflow = { resource: { kind: "workflow", invocation: "named", name: "tasks" }, trace: [] };
  job.status([...steps].reverse(), { workflow, toolCallId: "call", pid: process.pid });
  bus.emit("subagent:async-started", { ...job.start, pid: process.pid });
  if (labels !== "status") tool("end", { result: { details: { asyncId: "batch" } } });
  send("agent_end");
  const check = () => {
    assert.equal(snapshot().subagents.length, 2);
    assert.deepEqual(rows().map(r => [r.id, r.parent, r.name, r.role, r.file]).sort(), steps.map((step, i) =>
      ["pi:t1:v1:batch/" + step.workflowKey, "t1", labels === "none" ? names[i] + " #" + (i + 1) : names[i], "debbuger", step.sessionFile]));
  };
  check();
  const processes = [];
  for (const [i, step] of steps.entries()) {
    const child = background(home, step.runId), pid = process.pid + 1 + i;
    child.status([{ ...privateFields, agent: step.agent, sessionFile: step.sessionFile, status: "running" }],
      { pid, workflowKey: step.workflowKey, parentWorkflowRunId: "batch" });
    bus.emit("subagent:async-started", { ...child.start, agent: step.agent, pid });
    processes.push({ id: "p" + i, pid, root: "t1", parent: "t1" });
    check();
    const actual = settle([...rows(), ...processes], { pids: new Map(), sessions: new Map() });
    assert.equal(actual.length, 2);
    assert.equal(actual.find(r => r.file === step.sessionFile).runner, pid);
  }
  for (const step of steps) bus.emit("subagent:async-complete", { runId: step.runId });
  assert.deepEqual(rows(), []);
  bus.emit("subagent:async-complete", { runId: "batch" });
  assert.deepEqual(rows(), []);
});

test("named parallel workflow is structural: three direct children and no wrapper, through cache/readPi and reload", t => {
  const requests = [];
  const { home, bus, send, tool, rows, snapshot } = fixture(t, { setup(home, bus) {
    mkdirSync(join(home, "async-subagent-runs"));
    bus.on(requestEvent, request => requests.push(request));
  } });
  requests.shift(); // Startup inventory request; the reload below answers its own.
  const agents = ["implementer", "implementer-hard", "implementer-hard"];
  const steps = agents.map((agent, i) => {
    const workflowKey = "task-" + (i + 1);
    return { ...privateFields, workflowKey, label: workflowKey, agent, status: "running",
      runId: "child-" + (i + 1), sessionFile: "/s/child-" + (i + 1) + ".jsonl" };
  });
  const parallel = { kind: "workflow", name: "parallel", version: 1, invocation: "named", expansion: "resolved",
    id: "f47ac10b-58cc-4372-a567-0e02b2c3d479" };
  const trace = agents.map((_, i) => ({ operation: "run", key: "task-" + (i + 1), state: "started" }));
  const job = background(join(home, "async-subagent-runs"), "parallel-job", "workflow");
  job.status(steps, { workflow: { resource: parallel, trace }, toolCallId: "call-parallel" });
  tool("start", { args: { name: "parallel", async: true, ...privateFields } }, "call-parallel", "subagent_workflow");
  bus.emit("subagent:async-started", job.start);
  tool("end", { result: { details: { asyncId: "parallel-job" } } }, "call-parallel", "subagent_workflow");
  send("agent_end");
  const directNames = ["implementer", "implementer-hard #2", "implementer-hard #3"];
  const direct = steps.map((step, i) => ["pi:t1:v1:parallel-job/" + step.workflowKey, "t1", directNames[i], agents[i], step.sessionFile]);
  const checkDirect = () => {
    assert.equal(snapshot().subagents.length, 3, "no parallel wrapper row in the cache");
    assert.deepEqual(rows().map(r => [r.id, r.parent, r.name, r.role, r.file]), direct);
  };
  checkDirect();
  send("session_shutdown", { reason: "reload" });
  send("session_start", { reason: "reload" });
  reply(bus, requests.shift(), [{ ...runNode("parallel-job"), kind: "workflow" }]);
  checkDirect();
  bus.emit("subagent:async-complete", { runId: "child-2" });
  assert.deepEqual(rows().map(r => [r.name, r.role]), [["implementer", "implementer"], ["implementer-hard #3", "implementer-hard"]],
    "completing #2 does not renumber #3");
  bus.emit("subagent:async-complete", { runId: "parallel-job" });
  assert.deepEqual(rows(), []);

  // Explicit overrides still win over the structural name/resource.
  tool("start", { args: { name: "parallel", async: false, script: "SECRET", options: { label: "Explicit batch" } } }, "explicit", "subagent_workflow");
  tool("update", { partialResult: { details: {
    mode: "workflow", runId: "explicit-run",
    workflow: { resource: parallel, trace: [
      { operation: "run", key: "task-1", label: "Explicit task one" },
      { operation: "run", key: "task-2" },
    ] },
    workflowChildren: { workflowRunId: "explicit-run", children: [
      { childId: "task-1", agent: "implementer", label: "task-1", state: "running", sessionFile: "/s/explicit-1.jsonl" },
      { childId: "task-2", agent: "implementer-hard", label: "Explicit task two", state: "running", sessionFile: "/s/explicit-2.jsonl" },
    ] },
  } } }, "explicit", "subagent_workflow");
  const [wrapper, first, second] = rows();
  assert.deepEqual([wrapper.name, first.name, second.name], ["Explicit batch", "Explicit task one", "Explicit task two"]);
  assert.deepEqual([first.parent, second.parent], [wrapper.id, wrapper.id]);
  assert.deepEqual([first.role, second.role], ["implementer", "implementer-hard"]);
  tool("end", {}, "explicit", "subagent_workflow");
  send("agent_end");
  assert.deepEqual(rows(), []);

  // A genuine named workflow keeps its wrapper through args.name alone.
  tool("start", { args: { name: "Audit workflow", async: false, script: "SECRET" } }, "genuine", "subagent_workflow");
  tool("update", { partialResult: { details: { mode: "workflow", runId: "genuine-run",
    workflowChildren: { children: [{ childId: "task-1", agent: "scout", label: "task-1", state: "running" }] } } } }, "genuine", "subagent_workflow");
  const [genuine, only] = rows();
  assert.deepEqual([genuine.name, only.name, only.parent], ["Audit workflow", "scout", genuine.id]);
  tool("end", {}, "genuine", "subagent_workflow");
  send("agent_end");
  assert.deepEqual(rows(), []);
});

test("duplicate unlabeled steps keep batch numbers beside explicit labels and unique roles", t => {
  const { home, bus, rows } = fixture(t);
  const job = background(home, "mixed", "workflow");
  const roles = ["reviewer", "reviewer", "reviewer", "scout"], labels = [undefined, "Security check", undefined, undefined];
  const steps = roles.map((agent, i) => ({
    ...privateFields, workflowKey: "task-" + (i + 1), label: labels[i] || "task-" + (i + 1), agent, status: "running",
    runId: "mixed-child-" + (i + 1), sessionFile: "/s/mixed-" + (i + 1) + ".jsonl",
  }));
  job.status([...steps].reverse(), { workflow: { trace: [] } });
  bus.emit("subagent:async-started", job.start);
  const byId = () => [...rows()].sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(byId().map(r => [r.id, r.name, r.role, r.file]), [
    ["pi:t1:v1:mixed/task-1", "reviewer #1", "reviewer", "/s/mixed-1.jsonl"],
    ["pi:t1:v1:mixed/task-2", "Security check", "reviewer", "/s/mixed-2.jsonl"],
    ["pi:t1:v1:mixed/task-3", "reviewer #3", "reviewer", "/s/mixed-3.jsonl"],
    ["pi:t1:v1:mixed/task-4", "scout", "scout", "/s/mixed-4.jsonl"],
  ]);
  bus.emit("subagent:async-complete", { runId: "mixed-child-1" });
  assert.deepEqual(byId().map(r => r.name), ["Security check", "reviewer #3", "scout"],
    "a completed duplicate does not renumber its survivors");
  bus.emit("subagent:async-complete", { runId: "mixed" });
  assert.deepEqual(rows(), []);
});

test("hidden workflow runners never return as process rows, even between steps or across one missed read", async t => {
  const { home, bus, raw } = fixture(t);
  const job = background(home, "wf", "workflow"), child = background(home, "child");
  const group = process.pid + 1, pid = group + 1, unrelated = pid + 1;
  job.status([], { pid: group });
  bus.emit("subagent:async-started", job.start);
  const proc = (id, parent) => "P " + id + " " + parent + " S 1 1 100 pi";
  const known = nothing(), agent = { address: "t1", tool: "pi", program: "pi", names: ["pi"], pid: process.pid };
  let context;
  host.exec = async () => ({ code: 0, stdout: context });
  t.after(() => { delete host.exec; });
  const second = { ...agent, address: "t2", pid: unrelated + 1 };
  const scan = (snapshot, extra = []) => {
    const now = Math.floor(Date.now() / 1000);
    const other = { v: 1, terminal: "t2", pid: second.pid, at: now * 1000, groupPids: [unrelated] };
    context = ["A " + now, "B " + (now - 60) + " 100", proc(process.pid, 1), proc(group, process.pid), proc(second.pid, 1), ...extra,
      "T t1 " + snapshot, "T t2 " + JSON.stringify(other)].join("\n");
    return find(null, [agent, second], [], known);
  };
  assert.deepEqual(await scan(raw()), []);
  job.status([{ workflowKey: "task-1", label: "task-1", agent: "worker", runId: "child", status: "running" }], { pid: group });
  child.status([{ agent: "worker", status: "running", sessionFile: "/s/work.jsonl" }], { pid });
  bus.emit("subagent:async-started", child.start);
  const extra = [proc(pid, group), proc(unrelated, process.pid)];
  for (const data of [raw(), "{"]) {
    const found = await scan(data, extra);
    assert.deepEqual(found.map(r => [r.name, r.pid, r.parent]), [["worker", undefined, "t1"], [null, unrelated, "t1"]]);
  }
  assert.deepEqual((await scan("{")).map(row => row.pid), [group]);
  bus.emit("subagent:async-complete", { runId: "child" });
  bus.emit("subagent:async-complete", { runId: "wf" });
  assert.deepEqual((await scan(raw())).map(row => row.pid), [group]);
});

for (const childFirst of [true, false]) test("one workflow step per runner, child first: " + childFirst, t => {
  const { home, bus, rows, snapshot } = fixture(t);
  const parent = background(home, "workflow", "workflow"), child = background(home, "child");
  const step = { ...privateFields, workflowKey: "audit", childId: "audit", agent: "worker", label: "Audit", runId: "child", status: "running" };
  parent.status([step], { workflow: { resource: { kind: "workflow", invocation: "named", name: "Review" } }, workflowChildren: { children: [{ childId: "audit", agent: "worker", state: "running", runId: "child" }] } });
  child.status([{ ...privateFields, agent: "worker", sessionFile: "/s/audit.jsonl", status: "running" }]);
  const starts = [{ ...parent.start, pid: process.pid }, { ...child.start, parentWorkflowRunId: "workflow", workflowKey: "audit", pid: 999 }];
  for (const data of childFirst ? starts.reverse() : starts) bus.emit("subagent:async-started", data);
  assert.equal(snapshot().subagents.length, 2);
  const [root, row] = rows();
  assert.deepEqual([row.parent, row.name, row.role, row.runner, row.file], [root.id, "Audit", "worker", 999, "/s/audit.jsonl"]);
  const actual = settle([...rows(), { id: "process", pid: 999, root: "t1", parent: "t1" }], { pids: new Map(), sessions: new Map() });
  assert.deepEqual(actual.map(r => r.name), ["Review", "Audit"]);
  if (childFirst) parent.status([{ ...step, status: "completed" }]);
  bus.emit("subagent:async-complete", { runId: "child" });
  assert.deepEqual(rows().map(r => r.name), ["Review"]);
  bus.emit("subagent:async-complete", { runId: "workflow" });
  assert.deepEqual(rows(), []);
});

test("tintinweb groups need an explicit label; nested agents still belong to their workflow", t => {
  const { bus, rows } = fixture(t);
  bus.emit("subagents:workflow_started", { id: "batch", ...privateFields });
  bus.emit("subagents:started", { id: "child", type: "worker", workflowId: "batch", ...privateFields });
  assert.deepEqual(rows().map(r => [r.parent, r.name]), [["t1", "worker"]]);
  bus.emit("subagents:workflow_started", { id: "batch", label: "Check docs" });
  const [child, group] = rows();
  assert.equal(group.name, "Check docs");
  assert.equal(child.parent, group.id);
});

test("tintinweb lifecycle keeps parentage, ignores descriptions and does not grant stop by default", t => {
  const { bus, rows } = fixture(t);
  const data = { ...privateFields, id: "agent1", type: "worker", status: "running", startedAt: 123 };
  const record = { ...data, isBackground: true, outputFile: "/tmp/" + session + "/tasks/agent1.output" };
  globalThis[manager] = { getRecord: id => id === record.id ? record : undefined };
  t.after(() => { delete globalThis[manager]; });
  bus.emit("subagents:created", data);
  bus.emit("subagents:started", data);
  bus.emit("subagents:started", { ...data, id: "agent2", parentAgentId: "agent1", type: "scout", sessionFile: "/s/child.jsonl" });
  const [parent, child] = rows();
  assert.equal(parent.slot, undefined);
  assert.equal(parent.output, record.outputFile);
  assert.equal(parent.name, "worker");
  assert.equal(child.parent, parent.id);
  bus.emit("subagents:failed", { id: "agent2" });
  bus.emit("subagents:completed", { id: "agent1" });
  assert.deepEqual(rows(), []);
});

test("a replaced tintinweb record invalidates an outstanding stop even when its id was reused", t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { bus, rows, dir } = fixture(t, { env: { KANADE_PI_STOP: "1" } });
  let record = { id: "a1", type: "worker", depth: 1, startedAt: 123, status: "running", isBackground: true, outputFile: "/fake/" + session + "/tasks/a1.output" };
  globalThis[manager] = { getRecord: () => record };
  t.after(() => { delete globalThis[manager]; });
  stopSupport(bus, () => [record]);
  bus.emit("subagents:ready");
  bus.emit("subagents:started", record);
  const path = join(dir, ".stop-" + rows()[0].slot.channel, "request"), { nonce } = JSON.parse(readFileSync(path, "utf8"));
  let requests = 0;
  bus.on("subagents:rpc:stop", () => requests++);
  writeFileSync(path, JSON.stringify({ nonce, session, startedAt: 123, address: "pi:t1:a1", at: Date.now(), requestId: "a".repeat(32) }));
  record = { ...record };
  t.mock.timers.tick(500);
  assert.equal(requests, 0);
  assert.equal(rows()[0].slot, undefined);
  assert.equal(existsSync(path), false);
});

test("only an opted-in, still-owned detached tintinweb agent can answer the existing local stop protocol", async t => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 50_000 });
  const { bus, rows, home, dir } = fixture(t, { env: { KANADE_PI_STOP: "1" } });
  const record = { id: "a1", type: "worker", depth: 1, startedAt: 123, status: "running", outputFile: "/fake/" + session + "/tasks/a1.output" };
  globalThis[manager] = { getRecord: () => record };
  t.after(() => { delete globalThis[manager]; });
  stopSupport(bus, () => [record]);
  bus.emit("subagents:ready");
  bus.emit("subagents:started", record);
  assert.equal(rows()[0].slot, undefined);
  record.isBackground = true;
  bus.emit("subagents:created", record);
  const kid = kidOf(rows()[0], new Map(), 123);
  assert.ok(kid.can.includes("stop"));
  const path = join(dir, ".stop-" + kid.source.channel, "request"), initial = JSON.parse(readFileSync(path, "utf8"));
  const stopped = [];
  bus.on("subagents:rpc:stop", ({ requestId, agentId }) => {
    stopped.push(agentId);
    bus.emit("subagents:completed", { id: agentId });
    bus.emit("subagents:rpc:stop:reply:" + requestId, { success: true, data: { settled: true } });
  });
  writeFileSync(path, JSON.stringify({ ...initial, session, startedAt: 123, address: "pi:t1:a1", at: Date.now() - 6000, requestId: "a".repeat(32) }));
  t.mock.timers.tick(500);
  assert.deepEqual(stopped, []);
  writeFileSync(path, JSON.stringify(initial));
  host.home = home;
  host.files = new Proxy({}, { get: (_, p) => readFileSync(p, "utf8"), set: (_, p, data) => { writeFileSync(p, data); return true; } });
  host.exec = async (_cmd, args) => ({ stdout: args.length === 2 ? "b".repeat(32) : createHash("sha256").update(args.at(-1)).digest("hex") });
  t.after(() => { host.files = {}; delete host.home; delete host.exec; });
  assert.equal(await stopInPi(kid, async ms => t.mock.timers.tick(ms)), "");
  assert.deepEqual(stopped, ["a1"]);
  t.mock.timers.tick(11000);
  assert.equal(existsSync(path), false);
});

// A single nicobailon run is an agent whatever its role/name say: mode "single"
// from the provider decides, never the agent's name, type or v1:<uuid> id.
for (const [i, role] of ["workflow", "parallel", "chain", "tasks"].entries())
  test("single nicobailon agent named " + role + " is published end-to-end, no file, no groupPid", t => {
    const requests = [];
    const id = "123e4567-e89b-11d3-a456-426614174000", pid = process.pid + 1000 + i;
    const { bus, snapshot, rows } = fixture(t, { setup(home, bus) {
      const root = join(home, "async-subagent-runs");
      mkdirSync(root);
      background(root, id, "single").status([{ agent: role, label: role, status: "running" }], { pid });
      bus.on(requestEvent, request => requests.push(request));
    } });
    reply(bus, requests.shift(), [runNode(id)]);
    assert.deepEqual(snapshot().subagents, [{ id: "v1:" + id, type: role, name: role, runnerPid: pid, status: "working" }]);
    assert.equal(snapshot().groupPids, undefined, "a single agent's runner is not a group pid");
    assert.deepEqual(rows().map(r => [r.id, r.parent, r.name, r.role, r.file, r.runner]),
      [["pi:t1:v1:" + id, "t1", role, role, null, pid]]);
  });

test("tintinweb: agent called workflow is an agent, structural wrappers omitted, explicit workflow label survives", t => {
  const { bus, snapshot, rows } = fixture(t);
  bus.emit("subagents:started", { id: "actual", type: "workflow", label: "workflow", status: "running", startedAt: 123 });
  bus.emit("subagents:started", { id: "actual-parallel", type: "parallel", label: "parallel", status: "running", startedAt: 124 });
  bus.emit("subagents:workflow_started", { id: "batch" });
  bus.emit("subagents:started", { id: "child", type: "worker", workflowId: "batch", status: "running", startedAt: 125 });
  bus.emit("subagents:workflow_started", { id: "labelled", label: "workflow" });
  bus.emit("subagents:workflow_started", { id: "named", name: "Genuine tintin workflow" });
  bus.emit("subagents:workflow_started", { id: "unnamed", name: "unnamed" });
  const published = snapshot().subagents;
  assert.deepEqual(published.map(r => [r.id, r.type, r.name, r.parent]), [
    ["actual", "workflow", "workflow", undefined],
    ["actual-parallel", "parallel", "parallel", undefined],
    ["child", "worker", "worker", "batch"],
    ["labelled", "workflow", "workflow", undefined],
    ["named", "workflow", "Genuine tintin workflow", undefined],
  ]);
  assert.equal(published.some(r => r.id === "batch"), false, "no structural wrapper row");
  assert.equal(published.some(r => r.id === "unnamed"), false, "the id fallback name is not a genuine name");
  assert.equal(snapshot().groupPids, undefined);
  assert.deepEqual(rows().map(r => [r.id, r.parent, r.name, r.role]), [
    ["pi:t1:actual", "t1", "workflow", "workflow"],
    ["pi:t1:actual-parallel", "t1", "parallel", "parallel"],
    ["pi:t1:child", "t1", "worker", "worker"],
    ["pi:t1:labelled", "t1", "workflow", "workflow"],
    ["pi:t1:named", "t1", "Genuine tintin workflow", "workflow"],
  ]);
});

const lifecycle = "task:subagent:lifecycle";
const listEvent = "subagents:rpc:list";
const needs = { activity: { state: "needs_attention" } };

function managerReply(bus, request, agents) {
  bus.emit(listEvent + ":reply:" + request.requestId, { success: true, data: { agents } });
}

function stopSupport(bus, records) {
  bus.on("subagents:rpc:ping", ({ requestId }) => bus.emit("subagents:rpc:ping:reply:" + requestId, {
    success: true, data: { version: 2, features: ["list", "owned-lifecycle", "stop-settles"] },
  }));
  bus.on(listEvent, request => managerReply(bus, request, records()));
}

test("snapshot attention reaches direct runs, internal self steps and independently reported workflow children", t => {
  const requests = [];
  const { bus, snapshot } = fixture(t, { setup(home, bus) {
    const root = join(home, "async-subagent-runs");
    mkdirSync(root);
    for (const id of ["direct", "self", "worker", "queued"]) background(root, id).status([{ agent: id, status: "running" }]);
    background(root, "workflow", "workflow").status([{ workflowKey: "lane", runId: "worker", status: "running", agent: "worker" }]);
    bus.on(requestEvent, request => requests.push(request));
  } });
  const wf = { ...runNode("workflow"), kind: "workflow", children: [{ ...runNode("lane"), kind: "step", runId: "worker" }] };
  reply(bus, requests.shift(), [
    { ...runNode("worker"), ...needs }, { ...runNode("direct"), ...needs },
    { ...runNode("self"), children: [{ ...runNode("step:0"), kind: "step", ...needs }] },
    wf, { ...runNode("queued"), state: "queued", ...needs },
  ]);
  assert.deepEqual(snapshot().subagents.map(r => [r.id, r.status]).sort(), [
    ["v1:direct", "blocked"], ["v1:queued", "idle"], ["v1:self", "blocked"], ["v1:workflow/lane", "blocked"],
  ]);
});

test("nested inventory under an owned root follows missing status files, terminal links and cycles with a node budget", t => {
  const requests = [];
  const { bus, snapshot } = fixture(t, { setup(home, bus) {
    const root = join(home, "async-subagent-runs");
    mkdirSync(root);
    background(root, "root").status([{ agent: "worker", status: "running" }]);
    bus.on(requestEvent, request => requests.push(request));
  } });
  const root = runNode("root");
  let node = root;
  for (let i = 0; i < 15; i++) {
    node.children = [{ ...runNode("n" + i), agent: "worker", state: i === 13 ? "complete" : "running" }];
    node = node.children[0];
  }
  Object.assign(node, needs, { children: [root] });
  reply(bus, requests.shift(), [root]);
  const rows = snapshot().subagents;
  assert.equal(rows.length, 15);
  assert.equal(rows.at(-1).parent, rows.at(-2).id);
  assert.equal(rows.at(-1).status, "blocked");
  bus.emit("subagent:jobs-changed", {});
  root.children = Array.from({ length: 2000 }, (_, i) => ({ ...runNode("extra" + i), agent: "worker" }));
  reply(bus, requests.shift(), [root]);
  assert.equal(snapshot().subagents.length, 400);
});

test("a completed root and its self step keep a blocked descendant through inventory and reload", t => {
  const requests = [];
  let b;
  const { bus, send, snapshot } = fixture(t, { setup(home, bus) {
    const root = join(home, "async-subagent-runs");
    mkdirSync(root);
    b = background(root, "b");
    b.status([{ agent: "worker", status: "running" }]);
    background(root, "foreign").status([], { sessionId: "other", state: "complete" });
    bus.on(requestEvent, request => requests.push(request));
  } });
  const tree = (id, state) => ({ ...runNode(id), state, children: [
    { ...runNode("step:0"), kind: "step", state, children: [{ ...runNode(id + "-child"), agent: "scout", ...needs }] },
  ] });
  reply(bus, requests.shift(), [tree("b", "running")]);
  const [parent, child] = snapshot().subagents;
  assert.equal(child.parent, parent.id);
  const check = () => assert.deepEqual(snapshot().subagents.map(r => [r.id, r.parent, r.status]),
    [["v1:b-child", undefined, "blocked"]]);
  bus.emit("subagent:async-complete", { runId: "b", sessionId: session });
  check();
  b.status([], { state: "complete" });
  const inventory = () => reply(bus, requests.shift(), [tree("b", "complete"), tree("foreign", "complete"), tree("unknown", "complete")]);
  bus.emit("subagent:jobs-changed");
  inventory();
  check();
  send("session_shutdown", { reason: "reload" });
  send("session_start", { reason: "reload" });
  bus.emit("subagent:async-complete", { runId: "unknown" });
  inventory();
  check();
});

test("a completed run restored separately links its self step's child to the live ancestor", t => {
  const requests = [];
  const { bus, snapshot } = fixture(t, { setup(home, bus) {
    const root = join(home, "async-subagent-runs");
    mkdirSync(root);
    background(root, "a").status([{ agent: "worker", status: "running" }]);
    background(root, "b").status([], { state: "complete", parentWorkflowRunId: "a" });
    bus.on(requestEvent, request => requests.push(request));
  } });
  reply(bus, requests.shift(), [
    { ...runNode("b"), state: "complete", children: [
      { ...runNode("step:0"), kind: "step", state: "complete", children: [{ ...runNode("c"), agent: "scout", ...needs }] },
    ] }, runNode("a"),
  ]);
  assert.deepEqual(snapshot().subagents.map(r => [r.id, r.parent, r.status]), [
    ["v1:a", undefined, "working"], ["v1:c", "v1:a", "blocked"],
  ]);
});

test("nested materialized workflows retain descendants after their parent exits; reused id starts clean", t => {
  const { home, bus, snapshot } = fixture(t);
  const a = background(home, "a", "workflow"), b = background(home, "b", "workflow"), c = background(home, "c");
  const named = name => ({ workflow: { resource: { invocation: "named", name } } });
  a.status([{ workflowKey: "lane", runId: "b", status: "running", label: "Middle" }], named("Outer"));
  b.status([{ workflowKey: "leaf", runId: "c", status: "running", label: "Inner" }], named("Middle"));
  c.status([{ agent: "scout", status: "running", activityState: "needs_attention" }]);
  for (const job of [c, b, a]) bus.emit("subagent:async-started", job.start);
  const [outer, middle, leaf] = snapshot().subagents;
  assert.equal(leaf?.parent, middle.id);
  assert.equal(leaf.status, "blocked");
  bus.emit("subagent:async-complete", { runId: "b" });
  assert.deepEqual(snapshot().subagents, [outer, { ...leaf, parent: outer.id }]);
  bus.emit("subagent:async-complete", { runId: "c" });
  bus.emit("subagent:async-started", { id: "c", mode: "single", agent: "other", sessionId: session });
  assert.deepEqual(snapshot().subagents.map(r => [r.name, r.status]), [["Outer", "working"], ["other", "working"]]);
});

test("a reused run ID cannot inherit a previous workflow lane or transcript", t => {
  const requests = [];
  const { home, bus, snapshot } = fixture(t, { setup(_, bus) { bus.on(requestEvent, request => requests.push(request)); } });
  const wf = background(home, "w", "workflow"), child = background(home, "c");
  const info = { workflow: { resource: { invocation: "named", name: "Outer" } } };
  const old = { workflowKey: "k", runId: "c", label: "Old", agent: "old", sessionFile: "/old.jsonl", status: "running" };
  wf.status([old], info);
  bus.emit("subagent:async-started", wf.start);
  bus.emit("subagent:async-started", child.start);
  reply(bus, requests.shift(), []);
  const inventory = () => {
    bus.emit("subagent:jobs-changed");
    reply(bus, requests.shift(), [{ ...runNode("w"), kind: "workflow",
      children: [{ ...runNode("k"), kind: "step", runId: "c" }] }, runNode("c")]);
  };
  inventory();
  const [outer, previous] = snapshot().subagents;
  assert.equal(previous.file, "/old.jsonl");
  bus.emit("subagent:async-complete", { runId: "c" });
  child.status([{ agent: "new", status: "running", sessionFile: "/new.jsonl" }]);
  bus.emit("subagent:async-started", child.start);
  const current = { id: "v1:c", name: "new", type: "new", status: "working", file: "/new.jsonl" };
  assert.deepEqual(snapshot().subagents, [outer, current]);
  wf.status([old], { ...info, pid: 987 });
  inventory();
  assert.deepEqual(snapshot().subagents, [{ ...outer, runnerPid: 987 }, current]);
});

test("replacing the run in a workflow lane clears its previous title, status and file", t => {
  const { home, bus, snapshot } = fixture(t);
  const wf = background(home, "w", "workflow");
  const step = { workflowKey: "k", status: "running" };
  wf.status([{ ...step, runId: "c", label: "Old", agent: "old", sessionFile: "/old.jsonl", ...needs }]);
  bus.emit("subagent:async-started", wf.start);
  const [previous] = snapshot().subagents;
  assert.equal(previous.status, "blocked");
  wf.status([{ ...step, runId: "d", agent: "new" }], {
    workflow: { trace: [{ operation: "run", key: "k", runId: "c", label: "Old" }] },
  });
  bus.emit("subagent:jobs-changed");
  assert.deepEqual(snapshot().subagents, [{ id: previous.id, type: "new", name: "new", status: "working" }]);
});

test("a workflow snapshot can replace a lane before the status file catches up", t => {
  const requests = [];
  const { bus, snapshot } = fixture(t, { setup(home, bus) {
    const root = join(home, "async-subagent-runs");
    mkdirSync(root);
    background(root, "w", "workflow").status([{ workflowKey: "k", agent: "old", runId: "c",
      label: "Old", status: "running", sessionFile: "/old.jsonl" }]);
    bus.on(requestEvent, request => requests.push(request));
  } });
  const inventory = (runId, agent) => reply(bus, requests.shift(), [
    { ...runNode("w"), kind: "workflow", children: [{ ...runNode("k"), kind: "step", runId, agent }] },
  ]);
  inventory("c", "old");
  assert.equal(snapshot().subagents[0].file, "/old.jsonl");
  bus.emit("subagent:jobs-changed");
  inventory("d", "new");
  assert.deepEqual(snapshot().subagents, [{ id: "v1:w/k", type: "new", name: "new", status: "working" }]);
});

test("a named workflow leaves attention when its status and snapshot return to active", t => {
  const requests = [];
  let wf;
  const { bus, snapshot } = fixture(t, { setup(home, bus) {
    const root = join(home, "async-subagent-runs");
    mkdirSync(root);
    wf = background(root, "w", "workflow");
    bus.on(requestEvent, request => requests.push(request));
  } });
  const update = activity => wf.status([], { workflow: { resource: { invocation: "named", name: "Outer" } }, activity });
  const node = { ...runNode("w"), kind: "workflow" };
  update(needs.activity);
  reply(bus, requests.shift(), [{ ...node, ...needs }]);
  assert.equal(snapshot().subagents[0].status, "blocked");
  update({ state: "active" });
  bus.emit("subagent:jobs-changed");
  reply(bus, requests.shift(), [node]);
  assert.equal(snapshot().subagents[0].status, "working");
});

test("a silent status RPC retries, obsolete requests cannot overwrite newer lifecycle events", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const requests = [];
  const { bus, snapshot } = fixture(t, { setup(home, bus) {
    const root = join(home, "async-subagent-runs");
    mkdirSync(root);
    background(root, "active").status([{ agent: "worker", status: "running" }]);
    bus.on(requestEvent, request => requests.push(request));
  } });
  t.mock.timers.tick(1100);
  assert.equal(requests.length, 2);
  reply(bus, requests[1], [runNode("active")]);
  reply(bus, requests[0], []);
  assert.equal(snapshot().subagents.length, 1);
  for (let i = 0; i < 10; i++) bus.emit("subagent:jobs-changed", {});
  assert.equal(requests.length, 3);
  reply(bus, requests[2], []);
  assert.equal(requests.length, 4);
  assert.equal(snapshot().subagents.length, 1);
  reply(bus, requests[3], []);
  assert.deepEqual(snapshot().subagents, []);
});

test("foreground lifecycle merges by identity, detached outlives tool and turn, interruption removes orphans", t => {
  const { send, tool, bus, snapshot } = fixture(t);
  const data = { mode: "foreground", id: "child", agent: "worker", ...privateFields };
  tool("start", { args: { async: false, agent: "worker", label: "First" } });
  bus.emit(lifecycle, { ...data, status: "started" });
  assert.equal(snapshot().subagents.length, 1);
  const details = { runId: data.id, mode: "single" };
  tool("update", { partialResult: { details: { ...details, progress: [{ agent: "worker", sessionFile: "/s/job.jsonl" }] } } });
  assert.equal(snapshot().subagents.length, 1);
  tool("end", { result: { details: { ...details, results: [{ detached: true }] } } });
  bus.emit(lifecycle, { ...data, id: "orphan", status: "started" });
  assert.equal(snapshot().subagents.length, 2);
  send("agent_end");
  assert.deepEqual(snapshot().subagents.map(r => [r.name, r.file]), [["First", "/s/job.jsonl"]]);
  bus.emit(lifecycle, { ...data, status: "failed" });
  assert.deepEqual(snapshot().subagents, []);
});

test("a late detached receipt cannot resurrect a finished foreground launch without progress", t => {
  const { send, tool, bus, snapshot } = fixture(t);
  const data = { mode: "foreground", id: "child", agent: "worker" };
  const start = () => {
    tool("start", { args: { async: false, agent: "worker" } });
    bus.emit(lifecycle, { ...data, status: "started" });
  };
  const receipt = () => tool("end", { result: { details: { runId: data.id, results: [{ detached: true }] } } });
  start();
  bus.emit(lifecycle, { ...data, status: "completed" });
  receipt();
  send("agent_end");
  assert.deepEqual(snapshot().subagents, []);
  start();
  receipt();
  send("agent_end");
  assert.equal(snapshot().subagents.length, 1);
});

test("Tintinweb lists with an obsolete generation do not retire a newer agent", t => {
  const requests = [];
  const { bus, snapshot } = fixture(t, { setup(_, bus) { bus.on(listEvent, request => requests.push(request)); } });
  const old = { id: "a", type: "old", startedAt: 12, status: "running", sessionFile: "/old.jsonl" };
  managerReply(bus, requests.shift(), [old]);
  bus.emit("subagents:started", { id: "a", type: "new", startedAt: 13, status: "running" });
  const current = snapshot().subagents;
  for (const info of [old, { ...old, status: "completed", completedAt: 13 }]) {
    bus.emit("subagents:ready");
    managerReply(bus, requests.shift(), [info]);
    assert.deepEqual(snapshot().subagents, current);
  }
  bus.emit("subagents:ready");
  managerReply(bus, requests.shift(), []);
  assert.deepEqual(snapshot().subagents, []);
});

test("Tintinweb manager lists recover a missed start, refresh files, reject stale replies and retire missing agents", t => {
  const requests = [];
  const { bus, snapshot } = fixture(t, { setup(_, bus) { bus.on(listEvent, request => requests.push(request)); } });
  const info = { id: "agent", type: "helper", status: "running", startedAt: 12, ...privateFields };
  managerReply(bus, requests.shift(), [info]);
  assert.equal(snapshot().subagents[0].name, "helper");
  bus.emit("subagents:usage", { id: info.id });
  managerReply(bus, requests.shift(), [{ ...info, sessionFile: "/s/ready.jsonl" }]);
  assert.equal(snapshot().subagents[0].file, "/s/ready.jsonl");
  bus.emit("subagents:ready");
  bus.emit("subagents:started", { ...info, startedAt: 13 });
  managerReply(bus, requests.shift(), []);
  assert.equal(snapshot().subagents.length, 1);
  assert.equal(snapshot().subagents[0].file, undefined);
  bus.emit("subagents:ready");
  managerReply(bus, requests.shift(), []);
  assert.deepEqual(snapshot().subagents, []);
  bus.emit("subagents:ready");
  bus.emit("subagents:disposed");
  managerReply(bus, requests.shift(), [info]);
  assert.deepEqual(snapshot().subagents, []);
});

test("Tintinweb splices terminal parents and ignores obsolete completion after id reuse", t => {
  const { bus, snapshot } = fixture(t);
  const emit = (id, parentAgentId, startedAt = 42) => bus.emit("subagents:started", { id, parentAgentId, startedAt, status: "running" });
  emit("a"); emit("b", "a"); emit("c", "b");
  bus.emit("subagents:completed", { id: "b" });
  assert.equal(snapshot().subagents[1].parent, "a");
  emit("c", "a", 45);
  bus.emit("subagents:completed", { id: "c", startedAt: 42 });
  assert.equal(snapshot().subagents.length, 2);
});

test("Tintinweb never moves a surviving child to a replacement parent, even on a list refresh", t => {
  const requests = [];
  const { bus, snapshot } = fixture(t, { setup(_, bus) { bus.on(listEvent, request => requests.push(request)); } });
  const a = { id: "a", startedAt: 1, status: "running" };
  const b = { id: "b", parentAgentId: "a", startedAt: 2, status: "running" };
  const c = { id: "c", parentAgentId: "b", startedAt: 3, status: "running", ...needs };
  managerReply(bus, requests.shift(), [a, b, c]);
  const check = () => assert.deepEqual(snapshot().subagents.filter(r => r.id === "c").map(r => [r.parent, r.status]),
    [["a", "blocked"]]);
  bus.emit("subagents:completed", b);
  check();
  const replacement = { id: "b", startedAt: 4, status: "running" };
  bus.emit("subagents:started", replacement);
  check();
  bus.emit("subagents:ready");
  managerReply(bus, requests.shift(), [c, replacement, a, { ...c, id: "d", startedAt: 5 }]);
  check();
  assert.equal(snapshot().subagents.find(r => r.id === "d").parent, "b");
});

test("Tintinweb stop requires capability and a fresh unique record, never just a manager entry", t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { bus, rows, dir } = fixture(t, { env: { KANADE_PI_STOP: "1" } });
  const record = { id: "a1", type: "worker", startedAt: 123, status: "running", depth: 1, isBackground: true, outputFile: "/fake/" + session + "/tasks/a1.output" };
  globalThis[manager] = { getRecord: () => record };
  t.after(() => { delete globalThis[manager]; });
  bus.emit("subagents:started", record);
  assert.equal(rows()[0].slot, undefined);
  stopSupport(bus, () => [record, record]);
  bus.emit("subagents:ready");
  bus.emit("subagents:started", record);
  const path = join(dir, ".stop-" + rows()[0].slot.channel, "request"), { nonce } = JSON.parse(readFileSync(path, "utf8"));
  let requests = 0;
  bus.on("subagents:rpc:stop", () => requests++);
  writeFileSync(path, JSON.stringify({ nonce, session, startedAt: 123, address: "pi:t1:a1", at: Date.now(), requestId: "a".repeat(32) }));
  t.mock.timers.tick(500);
  assert.equal(requests, 0);
});

test("session paths allow drive and UNC, but not traversal, device paths or relative files", t => {
  const { bus, snapshot } = fixture(t);
  const paths = ["C:\\sessions\\a.jsonl", "\\\\host\\share\\b.jsonl", "/s/c.jsonl", "/s/../x.jsonl", "C:x.jsonl",
    "\\\\?\\C:\\x.jsonl", "\\\\.\\share\\x.jsonl", "\\\\host\\file.jsonl", "D:\\..\\x.jsonl", "a.jsonl"];
  paths.forEach((sessionFile, i) => bus.emit("subagents:started", { id: "a" + i, status: "running", sessionFile }));
  assert.deepEqual(snapshot().subagents.map(r => r.file).filter(Boolean), paths.slice(0, 3));
});

test("no-session RPC child publishes only bounded message text, refreshes and removes its private dump", t => {
  const { dir, dest, send, ctx } = fixture(t, { mode: "rpc" });
  send("session_shutdown");
  ctx.sessionManager.getSessionFile = () => undefined;
  const branch = [{ type: "message", message: { role: "assistant", content: [
    { type: "text", text: "Hello" }, { type: "toolCall", arguments: privateFields }, { type: "thinking", thinking: "SECRET" },
  ] } }, { type: "custom", data: privateFields }];
  ctx.sessionManager.getBranch = () => branch;
  send("session_start");
  const name = join(dir, "proc-" + process.pid);
  const sidecar = JSON.parse(readFileSync(name + ".json", "utf8"));
  assert.equal(existsSync(dest), false);
  assert.equal(sidecar.file, name + ".jsonl");
  assert.equal(sidecar.pid, process.pid);
  assert.ok(sidecar.updatedAt > 0);
  assert.equal(statSync(sidecar.file).mode & 0o777, 0o600);
  assert.match(readFileSync(sidecar.file, "utf8"), /Hello/);
  assert.doesNotMatch(readFileSync(sidecar.file, "utf8"), /SECRET/);
  branch.push({ type: "message", message: { role: "assistant", content: "Bye" } });
  send("agent_end");
  assert.match(readFileSync(sidecar.file, "utf8"), /Bye/);
  ctx.sessionManager.getSessionFile = () => "/s/now-persisted.jsonl";
  send("turn_end");
  assert.equal(existsSync(sidecar.file), false);
  assert.equal(JSON.parse(readFileSync(name + ".json", "utf8")).file, "/s/now-persisted.jsonl");
  send("session_shutdown");
  assert.deepEqual(readdirSync(dir), []);
});

test("a failed first sidecar rolls back the private dump and allows retry", t => {
  const { dir, send, ctx } = fixture(t, { mode: "rpc" });
  send("session_shutdown");
  const dest = join(dir, "proc-" + process.pid + ".json");
  mkdirSync(dest);
  ctx.sessionManager.getSessionFile = () => undefined;
  ctx.sessionManager.getBranch = () => [{ type: "message", message: { role: "user", content: "Question" } }];
  send("session_start");
  assert.equal(existsSync(dest + "l"), false);
  assert.ok(statSync(dest).isDirectory());
  rmSync(dest, { recursive: true });
  send("turn_end");
  assert.equal(JSON.parse(readFileSync(dest, "utf8")).file, dest + "l");
  assert.match(readFileSync(dest + "l", "utf8"), /Question/);
  send("session_shutdown");
  assert.deepEqual(readdirSync(dir), []);
});

test("snapshot-only intermediate lanes keep their own parentage without a runner id", t => {
  const requests = [];
  const { bus, snapshot } = fixture(t, { setup(home, bus) {
    const root = join(home, "async-subagent-runs");
    mkdirSync(root);
    background(root, "workflow", "workflow").status([{ workflowKey: "lane", agent: "worker", label: "Middle", status: "running" }],
      { workflow: { resource: { invocation: "named", name: "Outer" } } });
    bus.on(requestEvent, request => requests.push(request));
  } });
  const wf = { ...runNode("workflow"), kind: "workflow", children: [
    { ...runNode("lane"), kind: "step", children: [{ ...runNode("leaf"), agent: "scout", ...needs }] },
  ] };
  reply(bus, requests.shift(), [wf]);
  const [a, b, c] = snapshot().subagents;
  assert.equal(b.parent, a.id);
  assert.equal(c.parent, b.id);
  assert.equal(c.status, "blocked");
});

test("a full fresh inventory repairs missing background completions but never an in-flight start", t => {
  const requests = [];
  const { bus, snapshot } = fixture(t, { setup(_, bus) { bus.on(requestEvent, request => requests.push(request)); } });
  bus.emit("subagent:async-started", { id: "worker", sessionId: session, mode: "single", agent: "worker" });
  reply(bus, requests.shift(), []);
  assert.equal(snapshot().subagents.length, 1);
  bus.emit("subagent:jobs-changed", {});
  reply(bus, requests.shift(), []);
  assert.equal(snapshot().subagents.length, 0);
});

test("a stop receipt without settled true is unknown, never a successful termination", t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const record = { id: "a1", type: "worker", depth: 1, startedAt: 123, status: "running", isBackground: true, outputFile: "/fake/" + session + "/tasks/a1.output" };
  globalThis[manager] = { getRecord: () => record };
  t.after(() => { delete globalThis[manager]; });
  const { bus, rows, dir } = fixture(t, { env: { KANADE_PI_STOP: "1" }, setup(_, bus) { stopSupport(bus, () => [record]); } });
  const path = join(dir, ".stop-" + rows()[0].slot.channel, "request"), { nonce } = JSON.parse(readFileSync(path, "utf8"));
  bus.on("subagents:rpc:stop", ({ requestId }) => bus.emit("subagents:rpc:stop:reply:" + requestId, { success: true, data: { settled: 1 } }));
  writeFileSync(path, JSON.stringify({ nonce, session, startedAt: 123, address: "pi:t1:a1", at: Date.now(), requestId: "a".repeat(32) }));
  t.mock.timers.tick(500);
  assert.equal(JSON.parse(readFileSync(path, "utf8")).result, "unknown");
  assert.equal(rows().length, 1);
});

test("RPC child without a persistent session id never claims a host context", t => {
  const { dir, dest, send, ctx } = fixture(t, { mode: "rpc" });
  send("session_shutdown");
  delete ctx.sessionManager.getSessionId;
  send("session_start");
  assert.equal(existsSync(dest), false);
  assert.equal(JSON.parse(readFileSync(join(dir, "proc-" + process.pid + ".json"), "utf8")).file, sessionFile);
  send("session_shutdown");
  assert.deepEqual(readdirSync(dir), []);
});

test("a later summary must not erase a blocked lane in the same foreground update", t => {
  const { tool, snapshot } = fixture(t);
  const child = { childId: "lane", agent: "worker", state: "running" };
  const emit = activityState => tool("update", { partialResult: { details: { mode: "workflow",
    workflowChildren: { children: [{ ...child, activityState }] },
    steps: [{ workflowKey: "lane", agent: "worker", status: "running" }],
  } } }, "call", "subagent_workflow");
  emit("needs_attention");
  assert.equal(snapshot().subagents[0].status, "blocked");
  emit("active");
  assert.equal(snapshot().subagents[0].status, "working");
});

test("repeated workflow lanes for a single runner never produce two rows", t => {
  const { home, bus, snapshot } = fixture(t);
  const parent = background(home, "workflow", "workflow"), child = background(home, "worker");
  parent.status(["first", "second"].map(workflowKey => ({ workflowKey, agent: "worker", status: "running", runId: "worker" })));
  bus.emit("subagent:async-started", parent.start);
  assert.equal(snapshot().subagents.length, 1);
  bus.emit("subagent:async-started", child.start);
  assert.equal(snapshot().subagents.length, 1);
});

test("usage bursts do not continuously replay the manager list, a delayed file still arrives", t => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const record = { id: "worker", type: "review", status: "running", startedAt: 12 };
  let lists = 0;
  const { bus, snapshot } = fixture(t, { setup(_, bus) {
    bus.on(listEvent, req => { lists++; managerReply(bus, req, [record]); });
  } });
  for (let i = 0; i < 10; i++) bus.emit("subagents:usage", { id: record.id });
  assert.equal(lists, 2);
  record.sessionFile = "/s/file.jsonl";
  t.mock.timers.tick(5000);
  assert.equal(snapshot().subagents[0].file, record.sessionFile);
});

test("agent_end reconciles both providers after a missed launch without clearing background work", t => {
  const starts = [], lists = [];
  const { bus, send, snapshot } = fixture(t, { setup(home, bus) {
    const root = join(home, "async-subagent-runs");
    mkdirSync(root);
    background(root, "active").status([{ agent: "worker", status: "running" }]);
    bus.on(requestEvent, request => starts.push(request));
    bus.on(listEvent, request => lists.push(request));
  } });
  reply(bus, starts.shift(), []);
  managerReply(bus, lists.shift(), []);
  send("agent_end");
  reply(bus, starts.shift(), [runNode("active")]);
  managerReply(bus, lists.shift(), [{ id: "another", type: "helper", status: "running" }]);
  assert.deepEqual(snapshot().subagents.map(r => r.name), ["worker", "helper"]);
});

test("a PI_JAR_CHILD cannot overwrite or clean up another owner’s replacement", t => {
  const { send, dir, ctx } = fixture(t, { mode: "json", env: { PI_JAR_CHILD: "1" } });
  const name = join(dir, "proc-" + process.pid);
  ctx.sessionManager.getSessionFile = () => undefined;
  ctx.sessionManager.getBranch = () => [{ type: "message", message: { role: "user", content: "Question" } }];
  send("turn_end");
  assert.equal(existsSync(name + ".jsonl"), true);
  writeFileSync(name + ".jsonl", "replacement");
  writeFileSync(name + ".json", "new owner");
  send("agent_end");
  send("session_shutdown");
  assert.equal(readFileSync(name + ".jsonl", "utf8"), "replacement");
  assert.equal(readFileSync(name + ".json", "utf8"), "new owner");
});
