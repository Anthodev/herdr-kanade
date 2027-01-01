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
function path(value) {
  if (typeof value !== "string" || value.length > 4096 || /\p{Cc}/u.test(value)) return false;
  const parts = value.split(/[\\/]/);
  if (parts.includes("..")) return false;
  if (/^[\\/]{2}/.test(value)) {
    const [host, share, ...tail] = parts.slice(2);
    return Boolean(host && share && tail.length && share.trim() === share && !/\s/.test(host)
      && parts.slice(2).every(p => p && p !== "." && !/[:*?"<>|]/.test(p)));
  }
  return value.startsWith("/") || (/^[a-z]:[\\/]/i.test(value) && !/[:*?"<>|]/.test(value.slice(2)));
}
const owned = stat => !process.getuid || stat.uid === process.getuid();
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
    if (!stat.isFile() || stat.size > limit || !owned(stat)) return;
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
    if (!stat.isDirectory() || !owned(stat) || (stat.mode & 0o022)) return;
  }
  const dest = join(dir, (child ? "proc-" + process.pid : terminal) + ".json");
  const dump = dest + "l";
  let previous, written, dumped;
  function clearDump() {
    if (dumped !== undefined && read(dump, LIMIT) === dumped) {
      try { unlinkSync(dump); } catch { return; }
    }
    dumped = undefined;
  }
  const owns = () => written !== undefined && read(dest, LIMIT) === written;
  return {
    dir, owns,
    report(manager) {
      // Only a child writes this sidecar. A formerly in-memory session can
      // acquire a real file after its first message.
      if (written && !owns()) return;
      const sessionFile = manager.getSessionFile?.(), persisted = file(sessionFile);
      const body = !sessionFile && transcript(manager.getBranch?.());
      if (body && body !== dumped) {
        if (!atomic(dump, body)) return;
        dumped = body;
      }
      this.publish({ file: persisted || (body ? dump : undefined), updatedAt: Date.now() });
      // The first sidecar can fail after the private transcript was written.
      if (!body || !written) clearDump();
    },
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
      if (!written) return clearDump();
      if (owns()) {
        clearDump();
        try { unlinkSync(dest); } catch { /* already gone */ }
      }
    },
  };
}

// A transient transcript is separate from the public context. Project text
// only; no tool payloads, custom entries, model settings or thinking blocks.
function transcript(branch) {
  const lines = [];
  let size = 0;
  for (const entry of list(branch).slice(-500).reverse()) {
    const message = entry?.message;
    if (entry?.type !== "message" || !["assistant", "user"].includes(message?.role)) continue;
    const blocks = message.content;
    const content = typeof blocks === "string" ? blocks.slice(0, 16000) :
      bounded(blocks).filter(b => b?.type === "text" && typeof b.text === "string")
        .map(b => b.text.slice(0, 16000)).join("\n").slice(0, 16000);
    if (!content) continue;
    const line = JSON.stringify({ type: "message", message: { role: message.role, content, timestamp: number(message.timestamp) } }) + "\n";
    size += Buffer.byteLength(line);
    if (size > LIMIT) break;
    lines.push(line);
  }
  return lines.reverse().join("");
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
  const tasks = bounded(args.tasks).map(task => ({ type: text(task?.agent), label: text(task?.label) }));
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

// A lane key identifies a position, not a particular runner or conversation.
// A retired binding stays inert while the parent repeats the old runId.
function laneOf(run, id, runId, source = "progress") {
  let item = run.children.get(id);
  // Snapshot-only lanes belong to the replaceable overlay, not the lasting roster.
  if (!item && source === "snapshot") return {};
  if (item?.retired && (!runId || item.retired === runId)) return;
  const previous = item?.runId || run.lanes?.get(id)?.runId;
  if (item?.retired || (previous && runId && previous !== runId)) {
    run.lanes?.delete(id);
    item = undefined;
  }
  if (!item) {
    if (!run.children.has(id) && run.children.size >= MAX) return;
    item = {};
    run.children.set(id, item);
  }
  return item;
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
  // Trace entries carry the explicit labels. The inventory, which can arrive
  // separately and in another order, has the live state and conversation.
  for (const entry of bounded(details.workflow?.trace)) {
    if (entry?.operation !== "run" || !key(entry.key)) continue;
    const item = laneOf(run, entry.key);
    if (!item || (item.runId && key(entry.runId) && entry.runId !== item.runId)) continue;
    item.label ||= text(entry.label);
    item.type ||= text(entry.agent);
  }
  const blocked = new Set();
  function update(part, i) {
    if (!part || typeof part !== "object") return;
    const index = Number.isSafeInteger(part.index) ? part.index : i;
    const id = key(part.workflowKey) || key(part.childId) || String(index);
    const item = run.mode === "single" ? run : laneOf(run, id, key(part.runId));
    if (!item) return;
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
    if (state) item.active = liveState(state) || state === "pending";
    // A summary and a live progress item can name the same lane. Missing
    // activity in the summary must not erase a request in the same update.
    if (attention(part)) blocked.add(item);
    if (state || part.activityState || part.activity) item.status =
      state === "pending" || state === "queued" ? "idle" : blocked.has(item) ? "blocked" : "working";
  }
  if (workflow) bounded(details.workflowChildren?.children).forEach(update);
  else {
    bounded(details.results).forEach((result, i) => {
      update(result, i);
      if (result?.progress) update(result.progress, result.index ?? i);
    });
    bounded(details.progress).forEach(update);
  }
  bounded(details.steps).forEach(update);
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
  // Resolve the whole graph before drawing any rows. A lane remains a link even
  // if its runner has ended, and an attached runner can itself have children.
  const owners = new Map(), steps = new Map(), rows = [];
  for (const run of runs) {
    if (run.runId) owners.set(run.runId, run);
    for (const [id, item] of run.children) {
      if (!item.runId) continue;
      const previous = steps.get(item.runId);
      if (!previous || (!previous.item.active && item.active)) steps.set(item.runId, { run, id, item });
    }
  }
  const attached = new Map(), nested = new Set(), extra = new Map();
  for (const child of runs) {
    const step = steps.get(child.runId);
    const parent = step?.run || owners.get(child.parent);
    if (!parent || parent === child) continue;
    const id = step?.id || child.workflowKey;
    const lane = parent.children.get(id);
    if (lane && (!lane.runId || lane.runId === child.runId)) attached.set(lane, child);
    else {
      if (!extra.has(parent)) extra.set(parent, []);
      extra.get(parent).push(child);
    }
    nested.add(child);
  }
  const seen = new Set();
  function visit(run, ancestor, lane) {
    if (seen.has(run) || seen.size >= MAX || rows.length >= MAX) return;
    seen.add(run);
    const single = run.mode === "single", type = single ? run.type : run.mode;
    const label = run.label || run.stepLabel || run.resource;
    let parent = ancestor;
    if (run.active !== false) {
      if (lane) {
        rows.push(lane);
        parent = lane.id;
      } else if (type && (single || label || run.file)) {
        rows.push({ id: run.id, parent, type, name: label || type, file: run.file, runnerPid: run.pid, status: stateOf(run) });
        parent = run.id;
      } else if (!single && run.pid) groupPids.push(run.pid);
    }
    // Count the original roster, not just survivors, for stable duplicate names.
    const siblings = [...run.children].map(([id, item], roster) => {
      const other = attached.get(item);
      const role = item.type || other?.type || "Sub-agent";
      const pos = item.pos ?? batchPos(id);
      return { id, item, other, role, explicit: item.label || other?.label || other?.stepLabel || other?.resource,
        pos: Number.isSafeInteger(pos) && pos > 0 ? pos : roster + 1 };
    });
    const unlabeled = new Map();
    for (const sibling of siblings) if (!sibling.explicit) unlabeled.set(sibling.role, (unlabeled.get(sibling.role) || 0) + 1);
    for (const { id, item, other, role, explicit, pos } of siblings) {
      if (rows.length >= MAX) break;
      if (item.runId && steps.get(item.runId)?.item !== item) continue;
      if (!other && (!item.active || finished.has(item.runId))) continue;
      const row = { id: run.id + "/" + id, parent, type: role,
        name: explicit || (unlabeled.get(role) > 1 ? role + " #" + pos : role),
        status: stateOf(other, item), file: item.file || other?.file, runnerPid: other?.pid || (parent ? run.pid : undefined) };
      if (other) visit(other, parent, row);
      else if (run.active !== false) rows.push(row);
    }
    for (const child of extra.get(run) || []) visit(child, parent);
  }
  for (const run of runs) if (!nested.has(run)) visit(run);
  for (const run of runs) visit(run); // malformed cycles: break at the first unvisited node
  return rows;
}

function stateOf(run, step) {
  const snapshot = run?.snapshot || step?.snapshot;
  if (snapshot === "idle") return "idle";
  if ([snapshot, step?.snapshot, run?.status, step?.status].includes("blocked")) return "blocked";
  return snapshot || run?.status || step?.status || "working";
}

// One in-flight inventory per provider. Collapse bursts into one trailing read,
// ignore an invalidated response, and retry once when activation raced startup.
function inventory(events, channel, receive, v1 = false) {
  let pending, dirty = false, generation = 0;
  function cancel() {
    pending?.();
    pending = undefined;
    dirty = false;
  }
  function request(retry = false) {
    if (pending) { dirty = true; return; }
    generation++;
    const requestId = token();
    const timer = setTimeout(() => {
      const again = dirty;
      cancel();
      if (again || !retry) request(!again);
    }, 1000).unref();
    const off = events.on(channel + ":reply:" + requestId, reply => {
      if (pending !== end || (v1 && (reply?.requestId !== requestId || reply.version !== 1 || reply.method !== "status"))) return;
      const again = dirty;
      cancel();
      if (again) return request();
      if (reply?.success === true) receive(reply.data);
    });
    function end() { clearTimeout(timer); off?.(); }
    pending = end;
    events.emit(v1 ? channel + ":request" : channel, v1 ? { version: 1, method: "status", requestId } : { requestId });
  }
  return { request, cancel, busy: () => Boolean(pending), generation: () => generation };
}

const liveState = state => state === "running" || state === "queued";
const ended = state => ["complete", "failed", "partial", "paused", "stopped", "rejected"].includes(state);
const attention = part => part?.activity?.state === "needs_attention" || part?.activityState === "needs_attention";
const MAX = 400;
const bounded = value => list(value).slice(0, MAX);

function statusOf(job) {
  try {
    const dir = lstatSync(job.dir);
    if (!dir.isDirectory() || !owned(dir)) return;
    const path = join(job.dir, "status.json"), stat = lstatSync(path);
    const stamp = [stat.ino, stat.mtimeMs, stat.size].join(":");
    if (stamp === job.stamp) return;
    const status = JSON.parse(read(path, LIMIT));
    job.stamp = stamp;
    if (status?.runId === job.runId) return status;
  } catch { /* missing, private or incomplete */ }
}

function track(pi, session, sessionFile, out, refresh) {
  const calls = new Map(), jobs = new Map(), agents = new Map(), finished = new Map();
  const belongs = data => data.sessionId === session || Boolean(sessionFile && data.sessionId === sessionFile);
  const started = new Map();
  const stops = stopMailboxes(pi, out, session, agents, started, refresh);
  const temp = process.env.PI_SUBAGENTS_TEMP_ROOT?.trim();
  const root = join(temp ? resolve(temp) : join(tmpdir(), "pi-subagents-uid-" + (process.getuid?.() ?? 0)), "async-subagent-runs");
  function finish(id, run = jobs.get(id)) {
    // A child's completion can precede its parent's next status write or an RPC reply.
    if (run) {
      // Preserve links, never the dead runner's PID, file or active state.
      const children = new Map();
      for (const [lane, item] of project(run).children) if (item.runId) {
        const child = jobs.get(item.runId);
        if (child) {
          child.parent ||= id;
          children.set(lane, { runId: item.runId, label: item.label, type: item.type });
        }
      }
      finished.set(id, { id: run.id, runId: id, mode: run.mode, parent: run.parent, active: false, children });
      jobs.delete(id);
    } else if (!finished.has(id)) finished.set(id, undefined);
    if (finished.size > MAX * 2) finished.delete(finished.keys().next().value);
  }
  function apply(job, status) {
    if (!status) return;
    if (job.restored && !belongs(status)) { finish(job.runId); return; }
    if (status.sessionId && !belongs(status)) return;
    if (status.state && !liveState(status.state)) return finish(job.runId);
    progress(job, status);
    if (attention(status)) job.status = "blocked";
    else if (job.mode !== "single" && (status.state || status.activity || status.activityState)) {
      job.status = status.state === "queued" ? "idle" : "working";
    }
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
  let lastSnapshot = -1, lanes = [];
  function restore(data) {
    const snapshot = data?.asyncSnapshot;
    if (!out.owns() || snapshot?.kind !== "pi-subagents.async-status-snapshot" ||
        snapshot.version !== 1 || !Array.isArray(snapshot.runs) || snapshot.generatedAt < lastSnapshot) return;
    if (Number.isFinite(snapshot.generatedAt)) lastSnapshot = snapshot.generatedAt;
    lanes = [];
    const seen = new Set(), live = new Set(), endedIds = new Set(), reset = new Set();
    let remaining = MAX;
    function visit(node, parent) {
      if (!node || seen.has(node) || !key(node.id) || !["step", "workflow", "subagent"].includes(node.kind) ||
          (!liveState(node.state) && !ended(node.state))) return;
      seen.add(node);
      const step = node.kind === "step";
      if (step && !parent) return;
      const self = step && node.id === "step:0" && !node.runId && parent.mode === "single";
      const lane = step ? node.id.replace(/^step:(\d+)$/, "$1") : undefined;
      const id = self ? parent.runId : step ? key(node.runId) || parent.children.get(lane)?.runId : node.id;
      const status = node.state === "queued" ? "idle" : attention(node) ? "blocked" : "working";
      let job = jobs.get(id);
      // The reply cannot speak for a run that began after its request.
      if (job?.launched === rpc.generation()) return;
      const item = step && !self ? laneOf(parent, lane, id, "snapshot") : undefined;
      if (step && !self && !item) {
        if (job && liveState(node.state)) live.add(id);
        return;
      }
      if (self) {
        if (liveState(node.state) && status === "blocked" && parent.snapshot !== "idle") parent.snapshot = status;
        job = parent;
      } else {
        if (id && !job && !finished.get(id) && valid(id)) {
          const candidate = launch("v1:" + id, {});
          Object.assign(candidate, { dir: join(root, id), runId: id, restored: true });
          const info = statusOf(candidate);
          // An inventory can include other sessions. Only a verified root
          // authorizes its descendants; never use snapshot labels or paths.
          if (info && (!belongs(info) || !modeOf(info.mode))) return;
          if (info && (ended(info.state) || finished.has(id))) {
            candidate.mode = info.mode;
            candidate.parent = key(info.parentWorkflowRunId);
            finish(id, candidate);
          } else if (info && liveState(info.state) && jobs.size < MAX) {
            jobs.set(id, candidate);
            apply(candidate, info);
            job = candidate;
          }
        }
        // A bare completion marker suppresses stale starts but proves no ownership.
        if (!parent && !job && !finished.get(id)) return;
        if (id) (liveState(node.state) ? live : endedIds).add(id);
        if (!job && id && parent && !finished.has(id) && liveState(node.state) && jobs.size < MAX) {
          job = launch("v1:" + id, { mode: node.kind === "workflow" ? "workflow" : "single", agent: text(node.agent) || item?.type || "Sub-agent" });
          Object.assign(job, { runId: id, restored: true, dir: valid(id) ? join(root, id) : undefined });
          jobs.set(id, job);
        }
        if (step && lane && parent.active !== false) {
          parent.lanes ||= new Map();
          parent.lanes.set(lane, { runId: id, type: text(node.agent), active: liveState(node.state), snapshot: status });
        }
        // A lane can itself be a parent before its runner materializes.
        // Keep a snapshot-local link; it has no directory or provider id.
        if (!id && step && liveState(node.state) && list(node.children).length) {
          job = launch(parent.id + "/" + lane, {});
          job.runId = Symbol();
          lanes.push(job);
        }
        if (job) {
          if (!reset.has(job)) {
            reset.add(job);
            job.lanes = new Map();
            job.snapshot = status;
          } else if (status === "blocked") job.snapshot = status;
        }
        // Keep the immediate owner even for a terminal self step. rowsOf
        // skips finished links when attaching survivors to a live ancestor.
        job ||= finished.get(id);
        if (parent && job && job !== parent) {
          job.parent = parent.runId;
          job.workflowKey = lane;
        }
      }
      const next = job || parent;
      for (const child of list(node.children)) {
        if (--remaining < 0) break;
        visit(child, next);
      }
    }
    for (const node of snapshot.runs) {
      if (--remaining < 0) break;
      visit(node);
    }
    for (const id of endedIds) if (!live.has(id)) finish(id);
    const omitted = snapshot.omitted;
    if (remaining >= 0 && omitted?.runs === 0 && omitted.children === 0 && !omitted.byteLimitExceeded) {
      for (const [id, job] of jobs) if (job.launched !== rpc.generation() && !live.has(id)) jobs.delete(id);
    }
    poll();
  }
  const rpc = inventory(pi.events, "subagents:rpc:v1", restore, true);
  function on(channel, fn) {
    const off = pi.events.on(channel, data => fn(data || {}));
    if (typeof off === "function") subscriptions.push(off);
  }
  const subscriptions = [];
  function retireLinks(id) {
    const ancestor = finished.get(id)?.parent;
    for (const run of [...jobs.values(), ...calls.values(), ...foreground.values(), ...lanes, ...finished.values()]) {
      if (!run) continue;
      if (run.parent === id) {
        run.parent = ancestor;
        delete run.workflowKey;
      }
      for (const [key, item] of project(run).children) {
        if (item.runId !== id) continue;
        run.lanes?.delete(key);
        if (run.children.has(key) || run.children.size < MAX) run.children.set(key, { retired: id });
      }
    }
  }
  on("subagent:async-started", data => {
    const id = key(data.id);
    if (!id || (data.sessionId && !belongs(data)) || (!jobs.has(id) && jobs.size >= MAX)) return;
    if (finished.has(id)) {
      if (!data.sessionId) return;
      retireLinks(id);
      finished.delete(id);
    }
    const job = jobs.get(id) || launch("v1:" + id, { mode: data.mode, agent: data.agent });
    job.runId = id;
    job.restored = false;
    job.launched = rpc.generation();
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
  on("subagent:child-status", () => { poll(); rpc.request(); });

  const foreground = new Map(), detached = new Set(), settled = new Set();
  on("task:subagent:lifecycle", data => {
    const id = key(data.id);
    if (!id || data.mode !== "foreground" || (data.sessionId && !belongs(data))) return;
    if (data.status === "started") {
      if (foreground.size >= MAX && !foreground.has(id)) return;
      settled.delete(id);
      const job = launch("v1:" + id, { agent: text(data.agent) || "Sub-agent" });
      Object.assign(job, { runId: id, parent: key(data.parentWorkflowRunId), workflowKey: key(data.workflowKey) });
      foreground.set(id, job);
    } else if (["completed", "failed", "aborted"].includes(data.status)) {
      // The first event carrying the tool's runId may be its late detached receipt.
      settled.add(id);
      if (settled.size > MAX * 2) settled.delete(settled.values().next().value);
      foreground.delete(id);
      detached.delete(id);
      for (const [call, run] of calls) {
        if (run.runId === id) calls.delete(call);
        for (const item of run.children.values()) if (item.runId === id) item.active = false;
      }
    }
    refresh();
  });

  // Preserve status-file metadata and launch identity. The inventory is an
  // overlay, not a second list of agents: it may precede the next disk write.
  function project(run) {
    if (!run.lanes?.size) return run;
    const children = new Map(run.children);
    for (const [key, lane] of run.lanes) {
      const item = children.get(key);
      if (item?.runId && lane.runId && item.runId !== lane.runId) continue;
      children.set(key, { ...lane, ...item, snapshot: lane.snapshot, runId: lane.runId || item?.runId,
        type: item?.type || lane.type, active: lane.active });
    }
    return { ...run, children };
  }
  function runsOf() {
    const launched = [...calls.values()].filter(run => run.visible && !jobs.has(run.runId));
    const known = new Set(launched.map(run => run.runId));
    const unbound = [...foreground.values()].filter(run => !known.has(run.runId) && !jobs.has(run.runId));
    // A standalone lifecycle announcement has no toolCallId. Hide one
    // unbound placeholder, but never borrow its label or file by guessing.
    let pending = unbound.filter(run => !run.parent && !detached.has(run.runId)).length;
    const runs = launched.filter(run => run.runId || run.mode !== "single" || pending-- <= 0);
    runs.push(...unbound, ...[...jobs.values()].map(project), ...lanes.map(project));
    // Retain only the ancestry needed by surviving descendants.
    const linked = new Set();
    for (const run of runs) {
      const bridge = finished.get(run.parent);
      if (bridge && !linked.has(bridge)) { linked.add(bridge); runs.push(bridge); }
    }
    return runs;
  }

  // @tintinweb/pi-subagents publishes flat records, including nested agents.
  // Grouping is by provider event: workflow_started is a group, created/started
  // an agent. An unlabelled, unnamed group with no conversation file is a
  // technical wrapper and is omitted here, never left for readers to guess at;
  // explicit labels and genuine workflow names survive even when literally
  // "workflow", and an actual agent of type "workflow" is just an agent.
  // A list is authoritative for agents only. Workflows have separate events,
  // and a late list must not undo newer starts, completions or disposal.
  const groups = new Set(), parents = new Map(), retired = new Map(), asked = new Set();
  let delayed;
  // Splice existing edges permanently, including links through earlier
  // completions. A later agent with the same id starts a different family.
  function detach(id) {
    const parent = parents.get(id);
    for (const links of [parents, retired]) {
      for (const [child, target] of links) if (target === id) links.set(child, child === parent ? undefined : parent);
    }
    parents.delete(id);
    if (parent && parent !== id) {
      retired.set(id, parent);
      if (retired.size > MAX) retired.delete(retired.keys().next().value);
    }
  }
  function attach(row, old) {
    // Keep the provider parent on the row for stop eligibility. A repeated
    // manager record must not undo the splice for this generation.
    if (old && old.parent === row.parent) return;
    if (!old && agents.has(row.id)) detach(row.id);
    retired.delete(row.id);
    parents.set(row.id, row.parent);
  }
  function drop(id) {
    if (agents.has(id)) detach(id);
    agents.delete(id);
    asked.delete(id);
    started.delete(id);
    groups.delete(id);
  }
  const obsolete = data => data?.startedAt && started.get(data.id) > data.startedAt;
  function agent(data, workflow = false) {
    if (!valid(data?.id) || (data.sessionId && !belongs(data)) || (!agents.has(data.id) && agents.size >= MAX)) return;
    const since = started.get(data.id);
    if (obsolete(data)) return;
    const old = since && data.startedAt && data.startedAt !== since ? undefined : agents.get(data.id);
    // Tintinweb falls back to the run id for an unnamed workflow's name.
    const named = workflow && text(data.name) && text(data.name) !== data.id ? text(data.name) : undefined;
    if (workflow && !old && !text(data.label) && !named && !file(data.sessionFile)) return;
    const type = workflow ? "workflow" : text(data.type) || old?.type || "Sub-agent";
    const row = { id: data.id, type, name: text(data.label) || named || old?.name || type,
      parent: key(data.parentAgentId) || key(data.workflowId) || old?.parent,
      status: data.status === "queued" ? "idle" : attention(data) ? "blocked" : "working", file: file(data.sessionFile) || old?.file };
    const record = liveRecord(row.id);
    if (!workflow && record && record.startedAt === data.startedAt && record.id === row.id) {
      row.file ||= file(record.sessionFile);
      if (path(record.outputFile) && record.outputFile.endsWith(".output")) row.output = record.outputFile;
      row.stop = stops.offer(row, record);
    }
    if (!old) asked.delete(row.id);
    if (workflow) groups.add(row.id);
    if (number(data.startedAt)) started.set(row.id, data.startedAt);
    attach(row, old);
    agents.set(row.id, row);
    return row;
  }
  function published(row) {
    const link = parents.get(row.id);
    const parent = retired.has(link) ? retired.get(link) : link;
    if (parent === row.id) return { ...row, parent: undefined };
    return parent === row.parent ? row : { ...row, parent };
  }
  const manager = inventory(pi.events, "subagents:rpc:list", data => {
    if (!Array.isArray(data?.agents) || !out.owns()) return;
    const live = new Set();
    for (const info of bounded(data.agents)) {
      // An older generation is not evidence that the current one disappeared.
      if (obsolete(info)) { live.add(info.id); continue; }
      if (!liveState(info?.status) || groups.has(info.id) || info.saved || info.completedAt) continue;
      const row = agent(info);
      if (row) live.add(row.id);
    }
    if (data.agents.length <= MAX) for (const id of agents.keys()) if (!groups.has(id) && !live.has(id)) drop(id);
    refresh();
  });
  function sync() {
    clearTimeout(delayed);
    manager.cancel();
    manager.request();
  }
  function upsert(data, group = false) {
    manager.cancel();
    const row = agent(data, group);
    if (!row) return;
    refresh();
    if (!group && !row.file) {
      clearTimeout(delayed);
      delayed = setTimeout(sync, 250).unref();
    }
  }
  on("subagents:created", data => upsert(data));
  on("subagents:started", data => upsert(data));
  on("subagents:workflow_started", data => upsert(data, true));
  on("subagents:usage", data => {
    const row = agents.get(data.id);
    if (!row || row.file || asked.has(data.id) || manager.busy()) return;
    asked.add(data.id);
    sync();
  });
  on("subagents:ready", () => { stops.probe(); sync(); });
  for (const event of ["completed", "failed", "workflow_settled"]) on("subagents:" + event, data => {
    if (data.sessionId && !belongs(data)) return;
    if (data.startedAt && started.has(data.id) && started.get(data.id) !== data.startedAt) return;
    manager.cancel();
    drop(data.id);
    refresh();
  });
  on("subagents:disposed", () => {
    clearTimeout(delayed);
    manager.cancel();
    stops.close();
    agents.clear();
    parents.clear();
    retired.clear();
    asked.clear();
    groups.clear();
    started.clear();
    refresh();
  });

  let timer, ticks = 0;
  function reconcile() {
    if (jobs.size) poll();
    if (++ticks % 4 === 0) {
      if (jobs.size && !rpc.busy()) rpc.request();
      if (agents.size && !manager.busy()) sync();
    }
  }
  return {
    restore() { rpc.request(); stops.probe(); sync(); },
    tool(event) {
      if (!["subagent", "subagent_workflow"].includes(event.toolName) || !key(event.toolCallId)) return;
      const id = event.toolCallId, args = event.args || {};
      if (calls.size >= MAX && !calls.has(id)) return;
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
        const run = calls.get(id), result = event.result?.details;
        const runId = run?.runId || key(result?.runId);
        if (runId && !settled.has(runId) && run?.mode === "single" && result?.results?.[0]?.detached === true) {
          run.runId = runId;
          detached.add(runId);
          foreground.set(runId, run);
        } else if (runId) foreground.delete(runId);
        calls.delete(id);
      }
      refresh();
    },
    rows() {
      if ((jobs.size || agents.size) && !timer) timer = setInterval(reconcile, 1200).unref();
      if (!jobs.size && !agents.size && timer) { clearInterval(timer); timer = undefined; }
      const groupPids = [], runs = runsOf();
      const subagents = rowsOf(runs, finished, groupPids);
      for (const row of agents.values()) if (subagents.length < MAX) subagents.push(published(row));
      return { subagents, groupPids: groupPids.length ? groupPids : undefined };
    },
    clear() {
      calls.clear();
      for (const id of foreground.keys()) if (!detached.has(id)) foreground.delete(id);
      // A missed start leaves no live row and therefore no periodic poll.
      if (!jobs.size) rpc.request();
      if (!agents.size) sync();
    },
    close() {
      clearInterval(timer);
      rpc.cancel();
      clearTimeout(delayed);
      manager.cancel();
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
function stopMailboxes(pi, out, session, agents, started, refresh) {
  const enabled = process.env.KANADE_PI_STOP === "1", terminal = process.env.HC_TERMINAL_ID;
  const boxes = new Map();
  let timer, supported = false;
  const ping = inventory(pi.events, "subagents:rpc:ping", data => {
    supported = data?.version === 2 && Array.isArray(data.features) &&
      ["list", "owned-lifecycle", "stop-settles"].every(feature => data.features.includes(feature));
    if (supported) {
      for (const row of agents.values()) {
        const record = liveRecord(row.id);
        if (eligible(row, record) && record.startedAt === started.get(row.id)) row.stop = bridge.offer(row, record);
      }
      refresh();
    }
  });
  function eligible(row, record) {
    return enabled && supported && !row.parent && record?.id === row.id && record.status === "running" &&
      record.isBackground === true && !record.saved && !record.completedAt && (record.depth === undefined || record.depth === 1) && !record.parentAgentId && !record.workflowId &&
      Number.isSafeInteger(record.startedAt) && record.startedAt > 0 &&
      row.output?.endsWith("/" + session + "/tasks/" + row.id + ".output") && row.output === record.outputFile;
  }
  function remove(box) {
    boxes.delete(box.stop.channel);
    box.off?.();
    box.verify?.cancel();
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
    const reply = createHash("sha256").update(raw).digest("hex");
    function answer(result) {
      if (boxes.has(stop.channel)) atomic(box.path, JSON.stringify({ nonce: token(), reply, result }));
    }
    box.verify = inventory(pi.events, "subagents:rpc:list", data => {
      const matches = bounded(data?.agents).filter(info => info?.id === id);
      const live = matches[0];
      if (matches.length !== 1 || data.agents.length > MAX || live.depth !== 1 || live.status !== "running" ||
          live.startedAt !== stop.startedAt || live.parentAgentId || live.workflowId || live.isBackground === false ||
          live.saved || live.completedAt || agents.get(id)?.stop !== stop || record !== liveRecord(id) ||
          record.startedAt !== stop.startedAt || !eligible(row, record) || !out.owns() ||
          Math.abs(Date.now() - order.at) > 4000) return answer("rejected");
      const requestId = token();
      box.off = pi.events.on("subagents:rpc:stop:reply:" + requestId, result => {
        box.off?.();
        answer(result?.success === false ? "rejected" : result?.success === true && result.data?.settled === true ? "settled" : "unknown");
      });
      pi.events.emit("subagents:rpc:stop", { agentId: id, requestId, settleTimeoutMs: 5000 });
    });
    box.verify.request();
  }
  function poll() {
    for (const box of boxes.values()) try { check(box); } catch { /* invalid or incomplete order */ }
  }
  const bridge = {
    probe() {
      if (!enabled) return;
      ping.cancel();
      ping.request();
    },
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
    close() { supported = false; ping.cancel(); for (const box of boxes.values()) remove(box); },
  };
  return bridge;
}

export default function kanadeContext(pi) {
  const terminal = process.env.HC_TERMINAL_ID;
  if (!valid(terminal) || /^proc-\d+$/.test(terminal)) return;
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
    if (!active || active.session !== ctx?.sessionManager?.getSessionId?.()) return;
    if (!active.tracker) {
      try { active.out.report(ctx.sessionManager); } catch { /* child without a readable branch */ }
      return;
    }
    try {
      const usage = ctx.getContextUsage();
      active.usage = { used: number(usage?.tokens), window: number(usage?.contextWindow), percent: number(usage?.percent) };
    } catch { /* model not available yet */ }
    publish();
  }
  pi.on("session_start", (_event, ctx) => {
    shutdown();
    const marker = process.env.PI_SUBAGENT_CHILD === "1" || process.env.PI_JAR_SUBAGENT_NAME || process.env.PI_JAR_CHILD;
    if (ctx.mode === "tui" && marker) return;
    const child = ctx.mode === "rpc" || Boolean(marker);
    if (!child && (ctx.mode ? ctx.mode !== "tui" : !ctx.hasUI)) return;
    const session = ctx.sessionManager.getSessionId?.(), sessionFile = ctx.sessionManager.getSessionFile?.();
    if (!valid(session) && !(child && session == null)) return;
    let out;
    try { out = publisher(terminal, session, child); } catch { return; }
    if (!out) return;
    active = { out, session };
    process.once("exit", shutdown);
    if (child) update(ctx);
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
    if (active?.session === ctx?.sessionManager?.getSessionId?.()) active?.tracker?.clear();
    update(ctx);
  });
  for (const name of ["tool_execution_start", "tool_execution_update", "tool_execution_end"]) {
    pi.on(name, (event, ctx) => {
      if (active?.session === ctx?.sessionManager?.getSessionId?.()) active?.tracker?.tool(event);
    });
  }
}
