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
  const env = { HOME: home, PI_SUBAGENTS_TEMP_ROOT: home, HC_TERMINAL_ID: "t1", PI_SUBAGENT_CHILD: "", PI_JAR_SUBAGENT_NAME: "", KANADE_PI_STOP: "", ...options.env };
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

for (const options of [{ mode: "rpc" }, { mode: "print" }, { env: { HC_TERMINAL_ID: "../outside" } },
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
    const other = { v: 1, terminal: "t2", pid: second.pid, groupPids: [unrelated] };
    context = ["A 1000", proc(process.pid, 1), proc(group, process.pid), proc(second.pid, 1), ...extra,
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
  let record = { id: "a1", type: "worker", startedAt: 123, status: "running", isBackground: true, outputFile: "/fake/" + session + "/tasks/a1.output" };
  globalThis[manager] = { getRecord: () => record };
  t.after(() => { delete globalThis[manager]; });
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
  const record = { id: "a1", type: "worker", startedAt: 123, status: "running", outputFile: "/fake/" + session + "/tasks/a1.output" };
  globalThis[manager] = { getRecord: () => record };
  t.after(() => { delete globalThis[manager]; });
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
