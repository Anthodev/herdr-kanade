// Optional Pi extension. Load this file alone, e.g. pi -e ./integrations/kanade-context.js.
// Only project public activity metadata. Never serialize tool arguments, results or session names.
import { createHash, randomBytes } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const valid = value => typeof value === "string" && ID.test(value);
const key = value => typeof value === "string" && value.length <= 384 && !/[\x00-\x1f]/.test(value) && value || undefined;
const text = value => typeof value === "string" && value.slice(0, 1000).replace(/\s+/g, " ").trim().slice(0, 160) || undefined;
const list = value => Array.isArray(value) ? value : [];
const modeOf = value => ["workflow", "chain", "parallel", "single"].includes(value) ? value : undefined;
const number = value => Number.isFinite(value) && value >= 0 ? value : null;
const runner = pid => Number.isSafeInteger(pid) && pid > 0 && pid !== process.pid ? pid : undefined;
const path = value => typeof value === "string" && value.length <= 4096 && value.startsWith("/") && !/[\x00-\x1f\x7f]/.test(value) && !value.split("/").includes("..");
const file = value => path(value) && value.endsWith(".jsonl") ? value : undefined;
const token = () => randomBytes(16).toString("hex");
const LIMIT = 1 << 20;

// A cache error must not interrupt a Pi turn. Don't follow links, block on pipes or
// read unbounded status files (which may also contain a whole workflow result).
function read(path, limit) {
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > limit || stat.uid !== process.getuid()) return;
    const bytes = Buffer.alloc(stat.size);
    if (readSync(fd, bytes) === bytes.length) return bytes.toString();
  } catch { /* not available */ }
  finally { if (fd !== undefined) closeSync(fd); }
}

function atomic(dest, data) {
  const temp = dest + "." + token();
  try {
    writeFileSync(temp, data, { mode: 0o600, flag: "wx" });
    renameSync(temp, dest);
    return true;
  } catch {
    try { unlinkSync(temp); } catch { /* not created */ }
    return false;
  }
}

// A later activation may take over this terminal. Neither refresh nor remove its file.
function publisher(terminal, session, child) {
  let dir = homedir();
  for (const part of [".cache", "herdr-kanade", "context", "pi"]) {
    dir = join(dir, part);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const stat = lstatSync(dir);
    if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o022)) return;
  }
  const dest = join(dir, (child ? "proc-" + process.pid : terminal) + ".json");
  let previous, written;
  const owns = () => written !== undefined && read(dest, LIMIT) === written;
  return {
    dir, owns,
    publish(data) {
      const body = JSON.stringify(data);
      if (body === previous || (written && !owns())) return;
      const snapshot = JSON.stringify({ v: 1, terminal, pid: process.pid, at: Date.now(), session, ...data });
      if (Buffer.byteLength(snapshot) <= LIMIT && atomic(dest, snapshot)) {
        written = snapshot;
        previous = body;
      }
    },
    close() {
      if (owns()) try { unlinkSync(dest); } catch { /* already gone */ }
    },
  };
}

/* nicobailon/pi-subagents. Launch identity is the tool call (foreground), run id
 * (background), then the workflow key or launch index. Neither the order of the
 * progress array nor the agent's role identifies a child. */
// Reserved provider resource IDs (the structured tasks/chain expansions and the
// built-in parallel resource) are provenance metadata only: they say how a
// workflow was resolved, never what to display. They are checked only on a
// workflow resource/args name — never on an agent's role, name or id, and
// never over an explicit label (options.label, label, trace/step/task labels).
const builtinResource = value => ["tasks", "chain", "parallel"].includes(text(value));
const namedWorkflow = value => !builtinResource(value) ? text(value) : undefined;
const launchLabel = (args, workflow) => workflow ? text(args.options?.label) || text(args.label) || namedWorkflow(args.name) : text(args.label);
function launch(id, args, workflow = false) {
  const mode = workflow ? "workflow" : modeOf(args.mode) || (Array.isArray(args.tasks) ? "parallel" : "single");
  const tasks = list(args.tasks).map(task => ({ type: text(task?.agent), label: text(task?.label) }));
  return { id, mode, type: text(args.agent), label: launchLabel(args, workflow), tasks, children: new Map() };
}

// Pi can compile tasks[] into a workflow. Its keys, not the order of the
// progress/status array, identify the original task in that case.
const batchPos = id => {
  const task = /^task-(\d+)$/.exec(id);
  if (task) return Number(task[1]) > 0 ? Number(task[1]) : undefined;
  return /^\d+$/.test(id) ? Number(id) + 1 : undefined;
};
function applyTasks(run) {
  run.tasks.forEach((task, i) => {
    const index = String(i), id = run.mode === "workflow" ? "task-" + (i + 1) : index;
    const item = run.children.get(id) || run.children.get(index) || {};
    if (id !== index) run.children.delete(index);
    item.label = task.label || item.label;
    item.type ||= task.type;
    item.pos = i + 1;
    run.children.set(id, item);
  });
}

function inheritLaunch(job, call) {
  job.label ||= call.label;
  job.tasks = call.tasks;
  applyTasks(job);
}

function progress(run, details) {
  run.runId = key(details.runId) || key(details.workflowChildren?.workflowRunId) || run.runId;
  const previous = run.mode;
  run.mode = modeOf(details.mode) || run.mode;
  if (!run.children.size || run.mode !== previous) applyTasks(run);
  run.pid = runner(details.pid) || run.pid;
  // A resume copies a possibly prompt-derived session name into steps[0].label
  // *before* writing revivedFrom. Only normal single launches carry toolCallId,
  // even when launched inside codemode without a visible subagent tool event.
  run.toolCallId ||= key(details.toolCallId);
  if (details.revivedFrom) {
    run.revived = true;
    delete run.stepLabel;
  }
  const workflow = run.mode === "workflow";
  const resource = details.workflow?.resource;
  // Structured tasks, chains and parallels also declare themselves "named" resources.
  if (workflow && resource?.invocation === "named") run.resource ||= namedWorkflow(resource.name);
  const child = id => {
    if (!run.children.has(id)) run.children.set(id, {});
    return run.children.get(id);
  };
  // Trace entries carry the explicit labels. The inventory, which can arrive
  // separately and in another order, has the live state and conversation.
  for (const entry of list(details.workflow?.trace)) {
    if (entry?.operation !== "run" || !key(entry.key)) continue;
    const item = child(entry.key);
    item.label ||= text(entry.label);
    item.type ||= text(entry.agent);
  }
  function update(part, i) {
    if (!part || typeof part !== "object") return;
    const index = Number.isSafeInteger(part.index) ? part.index : i;
    const id = key(part.workflowKey) || key(part.childId) || String(index);
    const item = run.mode === "single" ? run : child(id);
    if (item !== run && Number.isSafeInteger(part.index) && part.index >= 0) item.pos = part.index + 1;
    // Async workflows synthesize step.label (and initially agent) from
    // workflowKey when no label was given. A matching trace label above wins.
    if (item === run) {
      if (run.toolCallId && !run.revived) run.stepLabel ||= text(part.label);
    } else if (!workflow || part.label !== id) item.label ||= text(part.label);
    if (!workflow || part.agent !== id) item.type = text(part.agent) || item.type;
    item.file = file(part.sessionFile) || item.file;
    if (item !== run) item.runId = key(part.runId) || item.runId;
    const state = part.status || part.state;
    if (state) item.active = state === "running" || state === "pending";
    item.status = state === "pending" ? "idle" : part.activityState === "needs_attention" ? "blocked" : "working";
  }
  if (workflow) list(details.workflowChildren?.children).forEach(update);
  else {
    list(details.results).forEach((result, i) => {
      update(result, i);
      if (result?.progress) update(result.progress, result.index ?? i);
    });
    list(details.progress).forEach(update);
  }
  list(details.steps).forEach(update);
}

// Publication contract: readers trust every row in subagents[]. Published rows
// are only real agents and genuine named/labelled groups. A run is a technical
// grouping — omitted from subagents[], its runner PID diverted to groupPids —
// solely from provider metadata (the launching tool event and run.mode, plus an
// explicit label or conversation file), never from a row's name, type or id:
// a single agent whose role and name are literally "workflow" (or "parallel",
// "chain", ...), under a v1:<uuid> run id and with no file, is still published.
// No extra schema marks this; absence from subagents[] plus groupPids is it.
function rowsOf(runs, finished, groupPids) {
  // A workflow step may ALSO announce an independent async runner. Join by
  // run identity in either arrival order, keeping the step's place and label.
  const steps = new Map(), owners = new Map(), rows = [];
  for (const run of runs) {
    if (run.runId) owners.set(run.runId, run);
    for (const item of run.children.values()) if (item.runId) steps.set(item.runId, item);
  }
  const attached = new Map(), nested = new Set();
  for (const run of runs) {
    const item = steps.get(run.runId) || owners.get(run.parent)?.children.get(run.workflowKey);
    if (item && (!item.runId || item.runId === run.runId)) { attached.set(item, run); nested.add(run); }
  }
  for (const run of runs) {
    if (nested.has(run) || run.active === false) continue;
    const single = run.mode === "single", type = single ? run.type : run.mode;
    const label = run.label || run.stepLabel || run.resource;
    // Keep the workflow key in each row ID even if the group has no row.
    const parent = type && (single || label || run.file) ? run.id : undefined;
    if (parent) rows.push({ id: run.id, type, name: label || type, file: run.file, runnerPid: run.pid, status: run.status || "working" });
    else if (!single && run.pid) groupPids.push(run.pid);
    // Number only duplicate unlabeled roles, by their place in the original
    // batch. Completed steps stay in the roster, so a survivor keeps its
    // number; explicit labels and unique roles are never suffixed.
    const siblings = [...run.children].map(([id, item], roster) => {
      const other = attached.get(item);
      const role = item.type || other?.type || "Sub-agent";
      const pos = item.pos ?? batchPos(id);
      return { id, item, other, role, explicit: item.label || other?.label || other?.stepLabel || undefined,
        pos: Number.isSafeInteger(pos) && pos > 0 ? pos : roster + 1 };
    });
    const unlabeled = new Map();
    for (const sibling of siblings) if (!sibling.explicit) unlabeled.set(sibling.role, (unlabeled.get(sibling.role) || 0) + 1);
    for (const { id, item, other, role, explicit, pos } of siblings) {
      if (!other && (!item.active || finished.has(item.runId))) continue;
      rows.push({ id: run.id + "/" + id, parent, type: role,
        name: explicit || (unlabeled.get(role) > 1 ? role + " #" + pos : role),
        status: item.status || "working", file: item.file || other?.file, runnerPid: other?.pid || (parent ? run.pid : undefined) });
    }
  }
  return rows;
}

// Untargeted v1 status is a bounded inventory, not a source of names, paths
// or ownership. Replacing the subscription also cancels a late/out-of-order reply.
function inventory(events, receive) {
  let pending;
  function request() {
    pending?.();
    const requestId = token();
    const cancel = () => { clearTimeout(timer); off?.(); pending = undefined; };
    const timer = setTimeout(cancel, 5000).unref();
    const off = events.on("subagents:rpc:v1:reply:" + requestId, reply => {
      if (pending !== cancel || reply?.requestId !== requestId || reply.version !== 1 || reply.method !== "status") return;
      cancel();
      const snapshot = reply.data?.asyncSnapshot;
      if (reply.success === true && snapshot?.kind === "pi-subagents.async-status-snapshot" &&
          snapshot.version === 1 && Array.isArray(snapshot.runs)) receive(snapshot);
    });
    pending = cancel;
    events.emit("subagents:rpc:v1:request", { version: 1, method: "status", requestId });
  }
  return { request, close: () => pending?.() };
}

const liveState = state => state === "running" || state === "queued";

function snapshotRuns(snapshot) {
  const live = new Set(), ended = new Set();
  function visit(node, depth) {
    if (depth > 8 || !node || !["step", "workflow", "subagent"].includes(node.kind)) return;
    // A materialized workflow child is a step with runId, not a new
    // top-level run, and its id is a workflow key rather than a directory.
    const id = node.kind === "step" ? node.runId : node.id;
    if (valid(id)) {
      if (liveState(node.state)) live.add(id);
      else if (["complete", "failed", "partial", "paused", "stopped", "rejected"].includes(node.state)) ended.add(id);
    }
    for (const child of list(node.children)) visit(child, depth + 1);
  }
  for (const node of snapshot.runs) visit(node, 0);
  return { live, ended };
}

function statusOf(job) {
  try {
    const dir = lstatSync(job.dir);
    if (!dir.isDirectory() || dir.uid !== process.getuid()) return;
    const path = join(job.dir, "status.json"), stat = lstatSync(path);
    const stamp = [stat.ino, stat.mtimeMs, stat.size].join(":");
    if (stamp === job.stamp) return;
    const status = JSON.parse(read(path, LIMIT));
    job.stamp = stamp;
    if (status?.runId === job.runId) return status;
  } catch { /* missing, private or incomplete */ }
}

function track(pi, session, sessionFile, out, refresh) {
  const calls = new Map(), jobs = new Map(), agents = new Map(), finished = new Set();
  const belongs = data => data.sessionId === session || Boolean(sessionFile && data.sessionId === sessionFile);
  const stops = stopMailboxes(pi, out, session, agents, refresh);
  const temp = process.env.PI_SUBAGENTS_TEMP_ROOT?.trim();
  const root = join(temp ? resolve(temp) : join(tmpdir(), "pi-subagents-uid-" + process.getuid()), "async-subagent-runs");
  function finish(id) {
    // A child's completion can precede its parent's next status write or an RPC reply.
    finished.add(id);
    jobs.delete(id);
  }
  function apply(job, status) {
    if (!status) return;
    if (job.restored && !belongs(status)) { jobs.delete(job.runId); return; }
    if (status.sessionId && !belongs(status)) return;
    if (status.state && !liveState(status.state)) return finish(job.runId);
    progress(job, status);
    job.parent ||= key(status.parentWorkflowRunId);
    job.workflowKey ||= key(status.workflowKey);
    const call = calls.get(job.toolCallId);
    if (call) {
      inheritLaunch(job, call);
      calls.delete(job.toolCallId);
    }
  }
  function poll() {
    for (const job of jobs.values()) if (job.dir) apply(job, statusOf(job));
    refresh();
  }
  function restore(snapshot) {
    if (!out.owns()) return;
    const { live, ended } = snapshotRuns(snapshot);
    for (const id of ended) if (!live.has(id) && jobs.get(id)?.restored) finish(id);
    for (const id of live) {
      if (jobs.has(id) || finished.has(id)) continue;
      const job = launch("v1:" + id, {});
      job.runId = id;
      job.dir = join(root, id);
      job.restored = true;
      const status = statusOf(job);
      // The public projection can include inherited sessions. Admit only
      // exact current-session matches from this user's active run files.
      if (!status || !belongs(status) || !modeOf(status.mode) || !liveState(status.state)) continue;
      jobs.set(id, job);
      apply(job, status);
    }
    const omitted = snapshot.omitted;
    if (omitted?.runs === 0 && omitted.children === 0 && !omitted.byteLimitExceeded) {
      for (const [id, job] of jobs) if (job.restored && !live.has(id)) jobs.delete(id);
    }
    poll();
  }
  const rpc = inventory(pi.events, restore);
  function on(channel, fn) {
    const off = pi.events.on(channel, data => fn(data || {}));
    if (typeof off === "function") subscriptions.push(off);
  }
  const subscriptions = [];
  on("subagent:async-started", data => {
    const id = key(data.id);
    if (!id || finished.has(id) || (data.sessionId && !belongs(data))) return;
    const job = jobs.get(id) || launch("v1:" + id, { mode: data.mode, agent: data.agent });
    job.runId = id;
    job.restored = false;
    if (path(data.asyncDir)) job.dir = data.asyncDir;
    jobs.set(id, job);
    apply(job, data);
    poll();
  });
  function complete(data) {
    const id = key(data.runId) || key(data.id);
    if (!id || (data.sessionId && !belongs(data))) return;
    finish(id);
    poll();
  }
  on("subagent:async-complete", complete);
  on("subagent:process-terminal", data => {
    if (data.childIndex === undefined && (data.state === "observed" || data.state === "not-started")) complete(data);
  });
  on("subagents:rpc:v1:ready", data => { if (!data.session?.sessionId || belongs(data.session)) rpc.request(); });
  on("subagent:jobs-changed", () => { poll(); rpc.request(); });
  on("subagent:child-status", poll);

  // @tintinweb/pi-subagents publishes flat records, including nested agents.
  // Grouping is by provider event: workflow_started is a group, created/started
  // an agent. An unlabelled, unnamed group with no conversation file is a
  // technical wrapper and is omitted here, never left for readers to guess at;
  // explicit labels and genuine workflow names survive even when literally
  // "workflow", and an actual agent of type "workflow" is just an agent.
  function agent(data, workflow = false) {
    if (!valid(data.id)) return;
    const old = agents.get(data.id);
    // Tintinweb falls back to the run id for an unnamed workflow's name.
    const named = workflow && text(data.name) && text(data.name) !== data.id ? text(data.name) : undefined;
    if (workflow && !old && !text(data.label) && !named && !file(data.sessionFile)) return;
    const type = workflow ? "workflow" : text(data.type) || old?.type || "Sub-agent";
    const row = { id: data.id, type, name: text(data.label) || named || old?.name || type,
      parent: key(data.parentAgentId) || key(data.workflowId) || old?.parent,
      status: data.status === "queued" ? "idle" : "working", file: file(data.sessionFile) || old?.file };
    const record = liveRecord(row.id);
    if (record && record.startedAt === data.startedAt) {
      row.file ||= file(record.sessionFile);
      if (path(record.outputFile) && record.outputFile.endsWith(".output")) row.output = record.outputFile;
      row.stop = stops.offer(row, record);
    }
    agents.set(row.id, row);
    refresh();
  }
  on("subagents:created", data => agent(data));
  on("subagents:started", data => agent(data));
  on("subagents:workflow_started", data => agent(data, true));
  for (const event of ["completed", "failed", "workflow_settled"]) on("subagents:" + event, data => {
    if (agents.delete(data.id)) refresh();
  });
  on("subagents:disposed", () => { agents.clear(); refresh(); });

  let timer;
  return {
    restore: rpc.request,
    tool(event) {
      if (!["subagent", "subagent_workflow"].includes(event.toolName) || !key(event.toolCallId)) return;
      const id = event.toolCallId, args = event.args || {};
      if (event.type === "tool_execution_start") {
        const run = launch("call:" + id, args, event.toolName === "subagent_workflow");
        run.visible = args.async === false;
        calls.set(id, run);
      } else if (event.type === "tool_execution_update") {
        const details = event.partialResult?.details;
        if (!details || details.asyncId || details.mode === "management") return;
        const run = calls.get(id) || launch("call:" + id, args, event.toolName === "subagent_workflow");
        run.visible = true;
        run.label ||= launchLabel(args, event.toolName === "subagent_workflow");
        progress(run, details);
        calls.set(id, run);
      } else {
        const job = jobs.get(event.result?.details?.asyncId);
        if (job && calls.has(id)) inheritLaunch(job, calls.get(id));
        calls.delete(id);
      }
      refresh();
    },
    rows() {
      if (jobs.size && !timer) timer = setInterval(poll, 1200).unref();
      if (!jobs.size && timer) { clearInterval(timer); timer = undefined; }
      const groupPids = [], runs = [...calls.values()].filter(run => run.visible).concat([...jobs.values()]);
      const subagents = [...rowsOf(runs, finished, groupPids), ...agents.values()];
      return { subagents: subagents.slice(0, 400), groupPids: groupPids.length ? groupPids.slice(0, 400) : undefined };
    },
    clear() { calls.clear(); },
    close() {
      clearInterval(timer);
      rpc.close();
      for (const off of subscriptions) off();
      stops.close();
    },
  };
}

function liveRecord(id) {
  try { return globalThis[Symbol.for("pi-subagents:manager")]?.getRecord?.(id); }
  catch { return undefined; }
}

// The only stop capability: an opted-in, detached, top-level tintinweb agent
// still owned by this manager. Never signal a pid or type into a terminal.
function stopMailboxes(pi, out, session, agents, refresh) {
  const enabled = process.env.KANADE_PI_STOP === "1", terminal = process.env.HC_TERMINAL_ID;
  const boxes = new Map();
  let timer;
  function eligible(row, record) {
    return enabled && !row.parent && record?.id === row.id && record.status === "running" &&
      record.isBackground === true && !record.parentAgentId && !record.workflowId &&
      Number.isSafeInteger(record.startedAt) && record.startedAt > 0 &&
      row.output?.endsWith("/" + session + "/tasks/" + row.id + ".output") && row.output === record.outputFile;
  }
  function remove(box) {
    boxes.delete(box.stop.channel);
    box.off?.();
    try { unlinkSync(box.path); rmdirSync(box.dir); } catch { /* gone */ }
    if (!boxes.size) { clearInterval(timer); timer = undefined; }
  }
  function check(box) {
    const { id, stop, record } = box, row = agents.get(id);
    if (box.expires && Date.now() < box.expires) return;
    if (box.expires || row?.stop !== stop || record !== liveRecord(id) || record.startedAt !== stop.startedAt || !eligible(row, record)) {
      remove(box);
      if (row?.stop === stop) { delete row.stop; refresh(); }
      return;
    }
    const raw = read(box.path, 1024);
    if (!raw || raw === box.initial) return;
    const order = JSON.parse(raw);
    if (order?.nonce !== box.nonce || typeof order.requestId !== "string" || !/^[0-9a-f]{32}$/.test(order.requestId) ||
        order.session !== session || order.address !== "pi:" + terminal + ":" + id ||
        order.startedAt !== stop.startedAt || !Number.isSafeInteger(order.at) ||
        Math.abs(Date.now() - order.at) > 4000 || !out.owns()) return;

    // Consume this nonce before invoking the RPC. Keep the reply available even
    // if 'completed' fires synchronously during the stop.
    box.expires = Date.now() + 10_000;
    const requestId = token(), reply = createHash("sha256").update(raw).digest("hex");
    box.off = pi.events.on("subagents:rpc:stop:reply:" + requestId, result => {
      box.off?.();
      if (boxes.has(stop.channel)) atomic(box.path, JSON.stringify({ nonce: token(), reply,
        result: !result?.success ? "rejected" : result.data?.settled ? "settled" : "unknown" }));
    });
    pi.events.emit("subagents:rpc:stop", { agentId: id, requestId, settleTimeoutMs: 5000 });
  }
  function poll() {
    for (const box of boxes.values()) try { check(box); } catch { /* invalid or incomplete order */ }
  }
  return {
    offer(row, record) {
      if (!eligible(row, record)) return;
      const old = agents.get(row.id)?.stop;
      if (old && boxes.get(old.channel)?.record === record && old.startedAt === record.startedAt) return old;
      const stop = { channel: token(), startedAt: record.startedAt };
      const dir = join(out.dir, ".stop-" + stop.channel), path = join(dir, "request");
      const nonce = token(), initial = JSON.stringify({ nonce });
      try { mkdirSync(dir, { mode: 0o700 }); } catch { return; }
      if (!atomic(path, initial)) { try { rmdirSync(dir); } catch { /* gone */ } return; }
      boxes.set(stop.channel, { id: row.id, record, dir, path, nonce, initial, stop });
      timer ||= setInterval(poll, 400).unref();
      return stop;
    },
    close() { for (const box of boxes.values()) remove(box); },
  };
}

export default function kanadeContext(pi) {
  const terminal = process.env.HC_TERMINAL_ID;
  if (!valid(terminal) || /^proc-\d+$/.test(terminal) || process.env.PI_SUBAGENT_CHILD === "1") return;
  let active;
  function shutdown() {
    if (!active) return;
    process.off("exit", shutdown);
    active.tracker?.close();
    active.out.close();
    active = undefined;
  }
  function publish() {
    if (active?.tracker) active.out.publish({ ...active.usage, ...active.tracker.rows() });
  }
  function update(ctx) {
    if (!active?.tracker) return;
    try {
      const usage = ctx.getContextUsage();
      active.usage = { used: number(usage?.tokens), window: number(usage?.contextWindow), percent: number(usage?.percent) };
    } catch { /* model not available yet */ }
    publish();
  }
  pi.on("session_start", (_event, ctx) => {
    shutdown();
    const child = Boolean(process.env.PI_JAR_SUBAGENT_NAME);
    if (!child && (ctx.mode ? ctx.mode !== "tui" : !ctx.hasUI)) return;
    const session = ctx.sessionManager.getSessionId(), sessionFile = ctx.sessionManager.getSessionFile?.();
    if (!valid(session)) return;
    let out;
    try { out = publisher(terminal, session, child); } catch { return; }
    if (!out) return;
    active = { out };
    process.once("exit", shutdown);
    if (child) out.publish({ file: file(sessionFile) });
    else {
      active.tracker = track(pi, session, sessionFile, out, publish);
      update(ctx);
      active.tracker.restore();
    }
  });
  pi.on("session_shutdown", shutdown);
  for (const name of ["message_end", "turn_end", "model_select", "session_compact", "session_tree"]) {
    pi.on(name, (_event, ctx) => update(ctx));
  }
  pi.on("agent_end", (_event, ctx) => {
    active?.tracker?.clear();
    update(ctx);
  });
  for (const name of ["tool_execution_start", "tool_execution_update", "tool_execution_end"]) {
    pi.on(name, event => active?.tracker?.tool(event));
  }
}
