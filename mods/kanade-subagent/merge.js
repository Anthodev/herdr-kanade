// One sub-agent, one row. The same one may be told twice: as a step of its workflow and by itself, by Pi and by the list of processes,
// or by one of them when it has a terminal too. Only what can't be two agents' joins them: a conversation, a process. Never a name,
// a role or a title. Pure.
import { bareOf, machineOf } from "./words.js";

/**
 * One as a source tells it. `parent`: an id, or the terminal. `role`: its kind. `runner`: the process that runs it, when Pi says so (null if that process is gone); `pid`: the one it is.
 * `instance`: its publishing process and session; `slot`: where Pi takes the order to stop it.
 * @typedef {{ id: string, root: string, parent: string, name: string | null, role: string | null, status: "working" | "blocked" | "idle", since: number | null, program: string,
 *   file?: string | null, output?: string | null, runner?: number | null, pid?: number, instance?: string, birth?: string, slot?: { channel: string, startedAt: number, session: string, sid: string } }} Found
 */
/** @typedef {import("./kids.js").Kid} Kid */

/** Whether one comes from another, however far. @param {Map<string, Found>} rows @param {Found} row @param {string} id */
function comesFrom(rows, row, id) {
  const seen = new Set();
  for (let up = row.parent; up && !seen.has(up); up = rows.get(up)?.parent ?? "") { if (up === id) return true; seen.add(up); }
  return false;
}
/** @param {Map<string, Found>} rows @param {Found} kept @param {Found} gone */
function join(rows, kept, gone) {
  if (gone.name && gone.name !== gone.role && (!kept.name || kept.name === kept.role)) kept.name = gone.name;
  kept.role ??= gone.role; kept.file ??= gone.file; kept.output ??= gone.output; kept.runner ??= gone.runner; kept.since ??= gone.since;
  if (gone.status !== "idle" && kept.status !== "blocked") kept.status = gone.status;
  rows.delete(gone.id);
  for (const row of rows.values()) if (row.parent === gone.id && row !== kept) row.parent = kept.id;
}

/** What one source tells, each once: a step keeps its place in its workflow, and takes in what is said of it elsewhere. @param {Found[]} list of one terminal @returns {Found[]} */
export function once(list) {
  /** @type {Map<string, Found>} */ const rows = new Map();
  for (const row of list) { const was = rows.get(row.id); if (was) join(rows, was, { ...row, id: "" }); else rows.set(row.id, { ...row }); }
  /** Which of two is the row: the one the other comes from, else the one that has a place. @param {Found} a @param {Found} b @returns {[Found, Found]} */
  const pair = (a, b) => comesFrom(rows, a, b.id) ? [b, a] : comesFrom(rows, b, a.id) || a.parent !== a.root || b.parent === b.root ? [a, b] : [b, a];
  // Legacy nicobailon reports can repeat a step as a standalone v1 run.
  // Tintinweb rows, even a parent and child, have independent identities.
  /** @type {Map<string, Found[]>} */ const files = new Map();
  for (const row of rows.values()) if (row.file) {
    const claims = files.get(row.file) ?? [];
    claims.push(row); files.set(row.file, claims);
  }
  for (const claims of files.values()) {
    if (claims.length !== 2) continue;
    const [a, b] = claims;
    if (!claims.every(r => r.id.startsWith(`pi:${r.root}:v1:`)) || !claims.some(r => r.id.startsWith(r.parent + "/"))) continue;
    if (a.runner && b.runner && a.runner !== b.runner || a.output && b.output && a.output !== b.output) continue;
    if ((a.parent === a.root) !== (b.parent === b.root) || comesFrom(rows, a, b.id) || comesFrom(rows, b, a.id)) join(rows, ...pair(a, b));
  }
  /** @type {Map<number, Found[]>} */ const runs = new Map();
  for (const row of rows.values()) if (row.runner) runs.set(row.runner, [...runs.get(row.runner) ?? [], row]);
  for (const both of runs.values()) {
    // One process may go through several steps: only a step and the same one told by itself are sure.
    const step = both.find(r => r.parent !== r.root), alone = both.find(r => r.parent === r.root);
    if (both.length === 2 && step && alone && !comesFrom(rows, step, alone.id) && !(step.file && alone.file) && !(step.output && alone.output) && rows.has(step.id) && rows.has(alone.id)) join(rows, step, alone);
  }
  // Check paths only after joining: clearing one early can erase evidence
  // that two rows in the same process have distinct transcripts.
  const found = [...rows.values()];
  rejectConflicts(found);
  return found;
}

/** Reject competing claims across terminals after consuming proven aliases.
 * An ambiguous output cannot authorize a mailbox either. @param {Found[]} rows */
function rejectConflicts(rows) {
  for (const key of /** @type {const} */ (["file", "output"])) {
    /** @type {Map<string, Found>} */ const first = new Map();
    for (const row of rows) {
      const path = row[key];
      if (!path) continue;
      const other = first.get(path);
      if (!other) { first.set(path, row); continue; }
      row[key] = other[key] = null;
      if (key === "output") { delete row.slot; delete other.slot; }
    }
  }
}

/**
 * Those of all sources, for one machine. The row of Pi stands for its process; the row of a terminal, for both.
 * @param {Found[]} told @param {{ pids: Map<number, string>, sessions: Map<string, string>, blocked?: Map<string, string> }} terminals which have a row of their own: by process, by Pi's session
 * @returns {Found[]} parents first
 */
export function settle(told, { pids, sessions, blocked }) {
  /** Where those under one that isn't a row go. @type {Map<string, { parent: string, root: string | null }>} */ const moved = new Map();
  // Don't enrich the cached snapshot: if a process goes away, its file must go with it.
  told = told.map(row => ({ ...row }));
  /** @type {Map<string, Found[]>} */ const runs = new Map();
  /** @type {Map<string, Found[]>} */ const files = new Map();
  for (const row of told) if (row.file) {
    const list = files.get(row.file) ?? [];
    list.push(row); files.set(row.file, list);
  }
  for (const row of told) if (row.runner) { const key = `${row.root} ${row.runner}`; runs.set(key, [...runs.get(key) ?? [], row]); }
  let rows = told.filter(row => {
    if (!row.pid) return true;
    const matches = row.file ? files.get(row.file) ?? [] : [];
    const other = matches.find(r => !r.pid && r.root === row.root && r.runner === undefined);
    const by = runs.get(`${row.root} ${row.pid}`) ?? (other && matches.length === 2 ? [other] : null);
    if (!by) return true;
    if (by.length === 1 && row.file && (!by[0].file || by[0].file === row.file)) {
      by[0].file = row.file; by[0].birth = row.birth;
      row.file = null;
    }
    // Of two steps in one process, nobody knows whose these are: they go where both are.
    moved.set(row.id, { parent: by.length === 1 ? by[0].id : by.every(r => r.parent === by[0].parent) ? by[0].parent : row.root, root: null });
    return false;
  });
  rejectConflicts(told);
  rows = rows.filter(row => {
    const session = row.file ? /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?=\.jsonl$)/.exec(row.file)?.[0] : null;
    const own = pids.get(row.pid ?? row.runner ?? 0) ?? (session ? sessions.get(session) : undefined);
    if (!own || own === row.root) return true;
    if (row.status === "blocked") blocked?.set(own, row.root);
    moved.set(row.id, { parent: own, root: own });
    return false;
  });
  const by = new Map(rows.map(row => [row.id, row]));
  rows = rows.map(row => {
    let to = { parent: row.parent, root: /** @type {string | null} */ (null) };
    const seen = new Set();
    while (!seen.has(to.parent)) {
      seen.add(to.parent);
      const next = moved.get(to.parent);
      if (!next) break;
      to = { parent: next.parent, root: next.root ?? to.root };
    }
    return { ...row, parent: by.has(to.parent) || to.root ? to.parent : row.root, root: to.root ?? row.root };
  });
  return inTree(rows);
}

/** Each after the one it comes from, and in the same terminal; otherwise as they came. @param {Found[]} rows @returns {Found[]} */
export function inTree(rows) {
  /** @type {Map<string, Found[]>} */ const under = new Map(), ids = new Set(rows.map(r => r.id));
  /** @type {Found[]} */ const out = [], done = new Set();
  for (const row of rows) if (ids.has(row.parent)) {
    const children = under.get(row.parent) ?? [];
    children.push(row); under.set(row.parent, children);
  }
  const add = (/** @type {Found} */ row, /** @type {string} */ parent, /** @type {string} */ root) => {
    if (done.has(row.id)) return;
    const stack = [{ ...row, parent, root }];
    while (stack.length) {
      const current = stack.pop();
      if (!current || done.has(current.id)) continue;
      done.add(current.id); out.push(current);
      const children = under.get(current.id) ?? [];
      for (let i = children.length - 1; i >= 0; i--) stack.push({ ...children[i], root });
    }
  };
  for (const row of rows) if (!ids.has(row.parent)) add(row, row.parent, row.root);
  // Two that say they started each other: neither is lost.
  for (const row of rows) add(row, row.root, row.root);
  return out;
}

/** @param {Found} row @param {Map<string, Kid>} before those that were published @param {number} now @returns {Kid} */
export function kidOf(row, before, now) {
  const { id, root, parent, role, status, program, instance, slot } = row, previous = before.get(id), name = row.name ?? role, here = machineOf(root) === null;
  const was = previous?.root === root && previous.source.instance === instance && (!slot || previous.source.startedAt === slot.startedAt) ? previous : null;
  const targeted = slot && here && parent === root && id === `pi:${root}:${slot.sid}`;
  /** @type {("read" | "stop")[]} */ const can = [];
  if (row.file || row.output) can.push("read");
  // Pi's own order goes through a file only this computer can write.
  if (targeted) can.push("stop");
  return { id, root, parent, name: name ?? "Sub-agent", type: role === name ? null : role, status, since: was ? was.status === status ? was.since : now : row.since ?? now, program, can,
    source: { file: row.file ?? null, output: row.output ?? null, ...(instance && { instance }), ...(row.birth && { birth: row.birth }), ...(targeted && { channel: slot.channel, startedAt: slot.startedAt, session: slot.session, sid: slot.sid, terminal: bareOf(root) }) } };
}
