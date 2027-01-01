// kanade-subagent on a machine: the real sh, ps, find and grep, false processes named `pi`, false files in a home of its own. No agent runs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, truncateSync, utimesSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { host } from "./lib-stubs.mjs";
import { herdr, shell } from "./subagent-herdr.mjs";
herdr();
const { find, nothing } = await import("../mods/kanade-subagent/find.js"), { readTail, look } = await import("../mods/kanade-subagent/sh.js"), { readProcs } = await import("../mods/kanade-subagent/procs.js"), { stopInPi } = await import("../mods/kanade-subagent/pi.js"), { kidOf } = await import("../mods/kanade-subagent/merge.js");

const TMP = realpathSync(mkdtempSync(join(tmpdir(), "kanade-subagent-"))), HOME = join(TMP, "home"), PI = join(HOME, ".cache/herdr-kanade/context/pi"), linux = process.platform === "linux", kids = [];
const wait = ms => new Promise(ok => setTimeout(ok, ms)), put = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); return path; };
host.exec = shell({ PATH: process.env.PATH, HOME, TMPDIR: join(TMP, "tmp") }); host.home = HOME;
beforeEach(() => { host.away = false; host.calls = []; });
after(() => { for (const kid of kids) try { process.kill(-kid.pid, "SIGKILL"); } catch { /* ended */ } rmSync(TMP, { recursive: true, force: true }); });
// A script is known by the name of its file. It waits in a builtin: nothing is left behind it.
const script = put(join(TMP, "bin/pi"), `#!/bin/bash\nmkfifo "$1.wait" 2>/dev/null; [ -n "$2" ] && { "$0" "$1.kid" "\${@:3}" & }\nread -r _ <>"$1.wait"\n`); chmodSync(script, 0o755);
const start = (n, env = {}) => { const kid = spawn(script, [join(TMP, n), "one"], { detached: true, stdio: "ignore", env: { PATH: process.env.PATH, ...env } }); kids.push(kid); return kid.pid; };
const agent = (address, tool, pid) => ({ address, tool, program: tool, names: [tool], pid }), row = (address, pid) => ({ address, pid }), procs = async () => readProcs((await look(null, { claude: false, omp: false, pi: [] })).split("\n"));

test("Pi's file and its processes, in one look; nothing once it is dead", { skip: !linux }, async () => {
  const pid = start("a", { PI_JAR_SUBAGENT_NAME: "auth scout" }); await wait(1700);
  const { under } = await procs(), [child] = under.get(pid), known = nothing(), file = join(PI, "t1.json"); host.calls = [];
  const alone = await find(null, [agent("t1", "pi", pid)], [row("t1", pid)], known);
  assert.deepEqual(alone.map(r => [r.pid, r.name, r.parent]), [[child, "auth scout", "t1"]]); assert.equal(host.calls.length, 2);
  const wf = "v1:11111111-2222-4333-8444-555555555555";
  put(file, JSON.stringify({ v: 1, terminal: "t1", pid, at: Date.now(), session: "s1", subagents: [{ id: wf, name: "workflow", type: "workflow", status: "working" }, { id: `${wf}/a`, parent: wf, name: "Auth", type: "scout", runnerPid: child, file: "/s/a.jsonl" }] }));
  // No groupPids marking: every row the file lists is told, the workflow included.
  const told = await find(null, [agent("t1", "pi", pid)], [row("t1", pid)], known); assert.deepEqual(told.map(r => [r.id, r.parent]), [[`pi:t1:${wf}`, "t1"], [`pi:t1:${wf}/a`, `pi:t1:${wf}`]]);
  // It runs in a terminal too: that one's row is there, and the step is not told again.
  assert.deepEqual((await find(null, [agent("t1", "pi", pid)], [row("t1", pid), row("t5", child)], known)).map(r => r.id), [`pi:t1:${wf}`]);
  // Cut short: what it said holds once.
  truncateSync(file, 80); assert.equal((await find(null, [agent("t1", "pi", pid)], [], known)).length, 2); assert.deepEqual((await find(null, [agent("t1", "pi", pid)], [], known)).map(r => r.pid), [child]);
  assert.deepEqual(await find(null, [agent("t1", "pi", 999_999_999)], [], nothing()), []);
  assert.deepEqual(await find(null, [], [], known), []);
});
test("Claude Code's tasks, from the session its process says; sixty of them in one look", async () => {
  const id = "12345678-1234-4234-8234-000000000001", pid = start("c"), dir = join(HOME, ".claude/projects/-code-x", id, "subagents"); await wait(100);
  put(join(HOME, `.claude/sessions/${pid}.json`), JSON.stringify({ pid, sessionId: id, cwd: "/code/x" })); put(join(HOME, ".claude/sessions/999999999.json"), JSON.stringify({ sessionId: id }));
  for (let n = 0; n < 62; n++) { put(join(dir, `agent-a${n}.jsonl`), "{}\n"); put(join(dir, `agent-a${n}.meta.json`), JSON.stringify({ agentType: "Explore", description: `Task "${n}"`, ...(n < 1 && { finished: true }) }, null, n % 2)); }
  put(join(HOME, ".claude/projects/-code-y/other/subagents/agent-z.meta.json"), "{\"description\":\"another session\"}");
  const old = new Date(Date.now() - 30 * 60_000); for (const end of ["jsonl", "meta.json"]) utimesSync(join(dir, `agent-a1.${end}`), old, old);
  host.calls = [];
  const told = await find(null, [{ ...agent("t2", "claude", pid), names: ["pi"] }], [], nothing());
  assert.equal(told.length, 60); assert.equal(host.calls.length, 1); assert.deepEqual(told.map(r => r.name).sort()[0], 'Task "10"'); assert.ok(told.every(r => r.file.startsWith(dir) && r.role === "Explore" && r.root === "t2"));
});
test("a Pi report selects its interpreter below a shell, but not another terminal's PID", async t => {
  const saved = host.exec;
  t.after(() => { host.exec = saved; });
  let parent = 42;
  const raw = JSON.stringify({ v: 1, pid: 43, terminal: "t1", at: 1_003_000, subagents: [{ id: "x" }] });
  host.exec = async () => ({ code: 0, stdout: "A 1010\nB 1000 100\nP 42 1 S 0 0 100 bash\nP 43 " + parent + " S 0 0 150 node\nT t1 " + raw });
  const read = () => find(null, [agent("t1", "pi", 42)], [row("t1", 42)], nothing());
  assert.deepEqual((await read()).map(r => r.id), ["pi:t1:x"]);
  parent = 1;
  assert.deepEqual(await read(), []);
});

// Same machine clock for LOOK, ABOUT and Pi. Only the discoveries go through the real reader.
function machine(t) {
  const snapshot = { comm: "pi", stamp: 1_003_000, born: 200, file: "/s/first.jsonl" };
  const known = nothing();
  t.mock.method(host, "exec", async (_cmd, args) => {
    const { comm, stamp, born, file } = snapshot;
    const raw = JSON.stringify({ v: 1, pid: 42, terminal: "t1", at: stamp, subagents: [{ id: "x", runnerPid: 43, status: "blocked" }] });
    const sidecar = JSON.stringify({ v: 1, pid: 43, terminal: "t1", updatedAt: 1_009_000, file });
    return { code: 0, stdout: args[3] === "0"
      ? `A 1010\nB 1000 100\nP 42 1 S 0 0 100 ${comm}\nP 43 42 S 0 0 ${born} pi\nT t1 ${raw}`
      : `V 43 ${born}\nJ 43 ${sidecar}\nA 1010` };
  });
  return { snapshot, read: () => find(null, [agent("t1", "pi", 42)], [row("t1", 42)], known) };
}

test("a foreground node's own Pi report wins over its pi child", async t => {
  const { snapshot, read } = machine(t);
  snapshot.comm = "node";
  assert.deepEqual((await read()).map(r => [r.id, r.status]), [["pi:t1:x", "blocked"]]);
  snapshot.stamp = 900_000;
  assert.deepEqual(await read(), [], "an obsolete report cannot select node");
});

test("a Pi report cannot borrow a reused runner's transcript, even on a cold start", async t => {
  const { snapshot, read } = machine(t);
  assert.deepEqual((await read()).map(r => [r.id, r.file]), [["pi:t1:x", snapshot.file]]);
  snapshot.file = "/s/other.jsonl";
  // Even an ambiguous timestamp cannot overwrite an observed birth.
  for (const born of [250, 250, 350, 700]) {
    snapshot.born = born;
    const rows = await read();
    assert.equal(rows.find(r => r.id === "pi:t1:x")?.file, null);
    assert.equal(rows.find(r => r.pid === 43)?.file, snapshot.file);
  }
  const cold = await find(null, [agent("t1", "pi", 42)], [row("t1", 42)], nothing());
  assert.equal(cold.find(r => r.id === "pi:t1:x")?.file, null);
  snapshot.stamp = 1_008_000;
  assert.deepEqual((await read()).map(r => [r.id, r.file]), [["pi:t1:x", snapshot.file]]);
});

test("a Pi request for attention follows its native terminal without publishing a second row", async t => {
  const { default: Subagent } = await import("../mods/kanade-subagent/main.js");
  const mod = new Subagent(), m = { known: nothing(), found: [] };
  mod.all.set("", m); mod.turn = () => {};
  host.shared = {};
  host.agents = [{ address: "t1", app: "pi", program: { key: "pi" } }];
  host.panes = [{ terminal: "t1" }];
  host.terminals = [{ address: "t1", state: "live", foreground: { pid: 42 } },
    { address: "t2", parent: "t1", state: "live", status: "working", foreground: { pid: 43 } }];
  let attention = true;
  t.mock.method(host, "exec", async (_cmd, args) => {
    const raw = JSON.stringify({ v: 1, pid: 42, terminal: "t1", at: 1_003_000,
      subagents: [{ id: "x", runnerPid: 43, activityState: attention ? "needs_attention" : "working" }] });
    return { code: 0, stdout: args[3] === "0" ? `A 1010\nB 1000 100\nP 42 1 S 0 0 100 pi\nP 43 42 S 0 0 200 pi\nT t1 ${raw}` : "" };
  });
  const scan = async () => {
    let pending = Promise.resolve();
    mod.ask("", m, { spawn(f) { pending = f(); } });
    await pending;
    assert.equal(m.fails, 0);
    return host.shared["kanade.kids"];
  };
  const first = await scan();
  assert.equal(first?.blocked?.[0]?.address, "t2");
  assert.deepEqual(first.kids, []);
  assert.equal(await scan(), first, "no write on unchanged attention");
  attention = false;
  assert.equal((await scan()).blocked?.length ?? 0, 0);
});

test("a persistent sidecar is rechecked when Pi switches sessions in place", async t => {
  const { snapshot, read } = machine(t);
  assert.equal((await read())[0].file, snapshot.file);
  snapshot.file = "/s/next.jsonl";
  let found;
  for (let n = 0; n < 13; n++) found = await read();
  assert.equal(found[0].file, snapshot.file);
});

for (const flags of [["--no-session"], ["--session", "/fake/actual.jsonl"], ["--session-id", "actual"], ["--session=/fake/actual.jsonl"], ["--session-id=actual"]]) {
  test(`real ${flags[0]} argv forbids a nearby Pi-jar guess but accepts a sidecar`, { skip: !linux }, async () => {
    const { about } = await import("../mods/kanade-subagent/sh.js");
    const { learn, procKids } = await import("../mods/kanade-subagent/procs.js");
    const cli = put(join(TMP, "rpc/pi-coding-agent/dist/cli.js"), "setInterval(() => {}, 5000);");
    const child = spawn(process.execPath, [cli, "--mode", "rpc", ...flags], { detached: true, stdio: "ignore", cwd: TMP });
    kids.push(child);
    const { pid } = child, snapshot = await procs(), p = snapshot.all.get(pid), memo = new Map();
    snapshot.now = 0;
    const rows = () => procKids(agent("t1", "pi", process.pid), snapshot, memo, 1, new Set([process.pid])).find(r => r.pid === pid);
    rows();
    const raw = await about(null, [pid]);
    assert.match(raw, new RegExp("I " + pid + " pi"));
    // A sibling in the same probe might cause the general folder scan.
    learn(raw + `\nF ${Math.floor(p.at / 1000)} /tmp/pi-jar-scout-fake/x.jsonl\t${JSON.stringify({ cwd: TMP })}`, [p], memo, () => "t1");
    assert.equal(rows().file, null);
    const file = join(PI, "proc-" + pid + ".jsonl");
    put(join(PI, "proc-" + pid + ".json"), JSON.stringify({ v: 1, pid, terminal: "t1", updatedAt: Date.now(), file }));
    learn(await about(null, [pid]), [p], memo, () => "t1");
    assert.equal(rows().file, file);
  });
}

test("a partial report never inherits the previous holder of a PID", async t => {
  const saved = host.exec, known = nothing();
  t.after(() => { host.exec = saved; });
  let born = 100, raw = JSON.stringify({ v: 1, pid: 42, terminal: "t1", at: 1_003_000, subagents: [{ id: "x" }] });
  host.exec = async () => ({ code: 0, stdout: "A 1010\nB 1000 100\nP 42 1 S 0 0 " + born + " pi\nT t1 " + raw });
  const read = () => find(null, [agent("t1", "pi", 42)], [row("t1", 42)], known);
  assert.equal((await read()).length, 1);
  raw = "{"; born = 700;
  assert.deepEqual(await read(), []);
});

test("a fake Pi node child is identified by its entry point, not inherited environment", { skip: !linux }, async () => {
  const cli = put(join(TMP, "pi-coding-agent/dist/cli.js"), `const { spawn } = require("node:child_process");
if (!process.argv[2]) {
  spawn(process.execPath, [__filename, "--session-dir", process.env.JAR, "--prompt", "private argument"]);
  spawn(process.execPath, ["-e", "setInterval(() => {}, 5000)"]);
}
setInterval(() => {}, 5000);`);
  const jar = join(TMP, "other folder/pi-jar-fork-123"), path = put(join(jar, "own.jsonl"), "{}\n");
  const child = spawn(process.execPath, [cli], { detached: true, stdio: "ignore", env: { JAR: jar, PI_JAR_CHILD: "1", PI_JAR_SUBAGENT_NAME: "Scout" } });
  kids.push(child); await wait(1800);
  const known = nothing(), { pid } = child, read = () => find(null, [agent("t1", "pi", pid)], [row("t1", pid)], known);
  for (const result of [await read(), await read()]) {
    assert.deepEqual(result.map(r => [r.name, r.file]), [["Scout", path]]);
    assert.ok(!JSON.stringify(result).includes("private argument"));
  }
});

test("a machine that doesn't answer rejects, and is asked there", async () => {
  host.away = true; await assert.rejects(find("vps", [agent("vps/t1", "pi", 4)], [], nothing())); assert.equal(host.calls[0][2], "vps");
});

test("a Pi process alone never authorizes a signal, even with its birth and parent known", { skip: !linux }, async () => {
  const pid = start("e"); await wait(1700);
  const [worker] = await find(null, [agent("t3", "pi", pid)], [row("t3", pid)], nothing());
  assert.equal((await procs()).all.get(worker.pid).ppid, pid);
  assert.equal(kidOf(worker, new Map(), Date.now()).can.includes("stop"), false);
  assert.equal(host.calls.some(([, args]) => args.some(arg => arg.includes("kill -TERM"))), false);
});
test("Pi sub-agents: an explicit title or label first, then name, then role; never a prompt, a description or a generated session name", async () => {
  const { readPi } = await import("../mods/kanade-subagent/pi.js"), names = subs => readPi(JSON.stringify({ v: 1, terminal: "t1", pid: 42, at: Date.now(), session: "s1", subagents: subs }), { address: "t1", terminal: "t1", pid: 42, born: null, program: "pi" }).found.map(r => [r.name, r.role]);
  assert.deepEqual(names([{ id: "a", title: "T", label: "L", name: "N", type: "scout" }]), [["T", "scout"]]);
  assert.deepEqual(names([{ id: "a", label: "L", name: "N", type: "scout" }]), [["L", "scout"]]);
  assert.deepEqual(names([{ id: "a", title: "  ", label: "L", name: "N", type: "scout" }]), [["L", "scout"]]);
  assert.deepEqual(names([{ id: "a", name: "N", type: "scout" }]), [["N", "scout"]]);
  assert.deepEqual(names([{ id: "a", type: "scout" }]), [["scout", "scout"]]);
  assert.deepEqual(names([{ id: "a", type: "scout", prompt: "do it", description: "described", sessionName: "generated" }]), [["scout", "scout"]]);
  assert.deepEqual(names([{ id: "a", prompt: "do it", description: "described", sessionName: "generated" }]), [[null, null]]);
});
test("Pi rows are trusted as written: a v1 run id, a workflow/parallel/chain type and no file hide nothing", async () => {
  const { readPi } = await import("../mods/kanade-subagent/pi.js"), read = (subs, more = {}) => readPi(JSON.stringify({ v: 1, terminal: "t1", pid: 42, at: Date.now(), session: "s1", ...more, subagents: subs }), { address: "t1", terminal: "t1", pid: 42, born: null, program: "pi" });
  const group = "v1:11111111-2222-4333-8444-555555555555", other = "v1:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const child = { id: `${group}/task-1`, parent: group, name: "Auth scout", type: "scout", status: "working", file: "/s/task-1.jsonl", runnerPid: 101 };
  // Named and typed, without a file or a conversation of its own: the extension only writes
  // such a row for a group it means to show, so it stands with its runner, its child under it.
  for (const type of ["workflow", "parallel", "chain"]) {
    const report = read([{ id: group, type, name: "Audit workflow", status: "working", runnerPid: 77 }, child]);
    assert.deepEqual(report.found.map(r => [r.id, r.parent, r.name, r.role, r.runner]), [[`pi:t1:${group}`, "t1", "Audit workflow", type, 77], [`pi:t1:${child.id}`, `pi:t1:${group}`, "Auth scout", "scout", 101]], type);
    assert.deepEqual([...report.groupPids], []);
  }
  // A single v1 agent, named, with nothing else about it.
  assert.deepEqual(read([{ id: other, name: "Auth scout", type: "scout", status: "working" }]).found.map(r => [r.id, r.parent, r.name]), [[`pi:t1:${other}`, "t1", "Auth scout"]]);
  // Unmarked legacy ambiguity: shaped exactly like an old technical group, but the file
  // carries no groupPids for it, so it is told as written — once, however often repeated.
  const legacy = { id: group, type: "workflow", name: "workflow", status: "working", runnerPid: 77 };
  const told = read([legacy, legacy, child, child]);
  assert.deepEqual(told.found.map(r => [r.id, r.parent, r.name, r.runner]), [[`pi:t1:${group}`, "t1", "workflow", 77], [`pi:t1:${child.id}`, `pi:t1:${group}`, "Auth scout", 101]]);
  assert.deepEqual([...told.groupPids], []);
  // A title names the group, and a step also told by itself is still its step, once, under it.
  const titled = read([{ id: group, type: "parallel", title: "Audit batch", status: "working" }, child, { id: "v1:child-1", name: "worker", type: "scout", status: "working", runnerPid: 101 }]);
  assert.deepEqual(titled.found.map(r => [r.id, r.parent, r.name, r.role]), [[`pi:t1:${group}`, "t1", "Audit batch", "parallel"], [`pi:t1:${child.id}`, `pi:t1:${group}`, "Auth scout", "scout"]]);
  assert.deepEqual(read([{ id: "gone", type: "scout", status: "done" }]).found, []);
});
test("the file's groupPids hide their runners, validated; tintinweb's flat rows keep their parentage", async () => {
  const { readPi } = await import("../mods/kanade-subagent/pi.js"), read = (subs, more = {}) => readPi(JSON.stringify({ v: 1, terminal: "t1", pid: 42, at: Date.now(), session: "s1", ...more, subagents: subs }), { address: "t1", terminal: "t1", pid: 42, born: null, program: "pi" });
  // Real marking, as the extension writes it: no group row, the steps at the root, the
  // group's runner listed apart — found once, however often written, and never Pi's own pid.
  const steps = [1, 2].map(n => ({ id: `v1:batch/task-${n}`, name: `Worker ${n}`, type: "worker", status: "working", file: `/s/worker-${n}.jsonl`, runnerPid: 100 + n }));
  const marked = read(steps, { groupPids: [88, 88, 42, -1, 1.5, "99", null, 9007199254740992] });
  assert.deepEqual(marked.found.map(r => [r.id, r.parent, r.runner]), steps.map((s, i) => [`pi:t1:${s.id}`, "t1", 101 + i]));
  assert.deepEqual([...marked.groupPids], [88]);
  // Between launches there may be no steps at all: the runner is still only hidden.
  const empty = read([], { groupPids: [88] });
  assert.deepEqual([empty.found, [...empty.groupPids]], [[], [88]]);
  assert.deepEqual([...read(steps, { groupPids: "88" }).groupPids], []);
  // @tintinweb/pi-subagents, as the extension passes its flat records through: a labelled
  // workflow, its agent, a nested agent and a lone one keep exactly the parentage written.
  const tinted = read([
    { id: "batch", type: "workflow", name: "Check docs", status: "working" },
    { id: "agent1", parent: "batch", type: "worker", name: "worker", status: "working", file: "/s/agent1.jsonl" },
    { id: "agent2", parent: "agent1", type: "scout", name: "scout", status: "working" },
    { id: "solo", type: "reviewer", status: "working" },
  ]);
  assert.deepEqual(tinted.found.map(r => [r.id, r.parent, r.name, r.role]), [["pi:t1:batch", "t1", "Check docs", "workflow"], ["pi:t1:agent1", "pi:t1:batch", "worker", "worker"], ["pi:t1:agent2", "pi:t1:agent1", "scout", "scout"], ["pi:t1:solo", "t1", "reviewer", "reviewer"]]);
  assert.deepEqual([...tinted.groupPids], []);
});
test("the order to Pi: as it stands at that moment, once, and believed only by its own answer", async () => {
  const channel = "b".repeat(32), nonce = "a".repeat(32), box = `${PI}/.stop-${channel}/request`, own = { id: "agent-1", name: "A", output: "/tmp/x/s1/tasks/agent-1.output", stop: { channel, startedAt: 1234 } }, file = `${PI}/t1.json`, mark = said => createHash("sha256").update(said).digest("hex");
  const { readPi } = await import("../mods/kanade-subagent/pi.js"), said = more => JSON.stringify({ v: 1, terminal: "t1", pid: 42, session: "s1", subagents: [{ ...own, ...more }] }), kid = kidOf(readPi(said(), { address: "t1", terminal: "t1", pid: 42, born: null, program: "pi" }).found[0], new Map(), 1);
  const go = async (then, more) => { host.files = { [file]: said(more), [box]: JSON.stringify({ nonce }) }; let clock = Date.now(), n = 0; const why = await stopInPi(kid, async ms => { clock += ms; if (!n++) then?.(host.files[box]); }, () => clock); return [why, host.files[box]]; };
  const answer = (result, of = x => x) => said => { host.files[box] = JSON.stringify({ nonce: "c".repeat(32), reply: mark(of(said)), result }); };
  const [why] = await go(said => { const order = JSON.parse(said); assert.deepEqual(Object.keys(order), ["nonce", "requestId", "session", "address", "startedAt", "at"]); assert.equal(order.address, "pi:t1:agent-1"); assert.equal(order.nonce, nonce); answer("settled")(said); });
  assert.equal(why, "");
  assert.match((await go(answer("rejected")))[0], /refused/); assert.match((await go(answer("unconfirmed")))[0], /didn’t say/); assert.match((await go(answer("settled", x => `${x} `)))[0], /didn’t answer/);
  for (const more of [{ stop: undefined }, { stop: { channel, startedAt: 9 } }, { parent: "x" }, { output: "/tmp/x/s1/tasks/other.output" }]) { const [why, left] = await go(null, more); assert.match(why, /doesn’t offer/); assert.equal(left, JSON.stringify({ nonce }), "nothing written"); }
});

test("a PID dump cannot be opened with a stale birth or without its proof", { skip: !linux }, async () => {
  const pid = start("dump"); await wait(1700);
  const snapshot = await procs(), [child] = snapshot.under.get(pid), born = snapshot.all.get(child).born;
  const path = put(join(PI, "proc-" + child + ".jsonl"), "{}\n");
  put(join(PI, "proc-" + child + ".json"), JSON.stringify({ v: 1, pid: child, terminal: "t4", updatedAt: Date.now(), file: path }));
  const [found] = await find(null, [agent("t4", "pi", pid)], [row("t4", pid)], nothing());
  assert.equal(found.file, path); assert.equal(found.birth, born);
  const read = birth => readTail(null, path, { from: 0, inode: "", most: 256, birth });
  assert.equal((await read(born)).text, "{}\n");
  await assert.rejects(read());
  await assert.rejects(read(born + "9"));
});

test("a file is read by its end, then only what is added, whole lines", async () => {
  const path = join(TMP, "a b'c.jsonl"), read = (from, inode, most = 100) => readTail(null, path, { from, inode, most });
  assert.deepEqual(await read(0, ""), { missing: true });
  writeFileSync(path, `${"x".repeat(150)}é\n{"a":1}\n`); let p = await read(0, "");
  assert.equal(p.size, 161); assert.equal(p.from, 61); assert.equal(p.next, 161); assert.equal(p.again, true); assert.ok(p.text.endsWith('{"a":1}\n'));
  assert.deepEqual([(await read(p.next, p.inode)).text, (await read(p.next, p.inode)).again], ["", false]);
  appendFileSync(path, '{"b":2}\n{"é'); const q = await read(p.next, p.inode); assert.equal(q.text, '{"b":2}\n'); assert.equal(q.next, 169);
  appendFileSync(path, '":3}\n'); assert.equal((await read(q.next, q.inode)).text, '{"é":3}\n');
  truncateSync(path, 20); assert.equal((await read(q.next, q.inode)).again, true);
  writeFileSync(`${path}.new`, "{}\n".repeat(20)); renameSync(`${path}.new`, path); assert.equal((await read(3, q.inode)).again, true);
  await assert.rejects(readTail(null, TMP, { from: 0, inode: "", most: 10 }));
});
