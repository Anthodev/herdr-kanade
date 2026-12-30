// One sub-agent, one row. The same one may be told twice: as a step of its workflow and by itself, by Pi and by the list of processes,
// or by one of them when it has a terminal too. Only what can't be two agents' joins them: a conversation, a process. Never a name,
// a role or a title. Pure.
import { bareOf, machineOf } from "./words.js";

/**
 * One as a source tells it. `parent`: an id, or the terminal. `role`: its kind. `runner`: the process that runs it, when Pi says so; `pid`: the one it is.
 * `end`: how its process is told from another, to end it; `slot`: where Pi takes the order to stop it.
 * @typedef {{ id: string, root: string, parent: string, name: string | null, role: string | null, status: "working" | "blocked" | "idle", since: number | null, program: string,
 *   file?: string | null, output?: string | null, runner?: number, pid?: number, end?: { pid: number, ppid: number, born: string, comm: string }, slot?: { channel: string, startedAt: number, session: string, sid: string } }} Found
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
  kept.role ??= gone.role; kept.file ??= gone.file; kept.output ??= gone.output; kept.runner ??= gone.runner; kept.slot ??= gone.slot; kept.since ??= gone.since;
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
  for (const key of /** @type {const} */ (["file", "output"])) {
    /** @type {Map<string, string>} */ const by = new Map();
    for (const row of [...rows.values()]) {
      const path = row[key], was = path ? rows.get(by.get(path) ?? "") : null;
      if (!path) continue;
      if (!was) { by.set(path, row.id); continue; }
      const [kept, gone] = pair(was, row);
      join(rows, kept, gone); by.set(path, kept.id);
    }
  }
  /** @type {Map<number, Found[]>} */ const runs = new Map();
  for (const row of rows.values()) if (row.runner) runs.set(row.runner, [...runs.get(row.runner) ?? [], row]);
  for (const both of runs.values()) {
    // One process may go through several steps: only a step and the same one told by itself are sure.
    const step = both.find(r => r.parent !== r.root), alone = both.find(r => r.parent === r.root);
    if (both.length === 2 && step && alone && !comesFrom(rows, step, alone.id) && !(step.file && alone.file) && rows.has(step.id) && rows.has(alone.id)) join(rows, step, alone);
  }
  return [...rows.values()];
}

/**
 * Those of all sources, for one machine. The row of Pi stands for its process; the row of a terminal, for both.
 * @param {Found[]} told @param {{ pids: Map<number, string>, sessions: Map<string, string> }} terminals which have a row of their own: by process, by Pi's session
 * @returns {Found[]} parents first
 */
export function settle(told, { pids, sessions }) {
  /** Where those under one that isn't a row go. @type {Map<string, { parent: string, root: string | null }>} */ const moved = new Map();
  /** @type {Map<string, Found[]>} */ const runs = new Map();
  for (const row of told) if (row.runner) { const key = `${row.root} ${row.runner}`; runs.set(key, [...runs.get(key) ?? [], row]); }
  let rows = told.filter(row => {
    const by = row.pid ? runs.get(`${row.root} ${row.pid}`) : null;
    if (!by) return true;
    // Of two steps in one process, nobody knows whose these are: they go where both are.
    moved.set(row.id, { parent: by.length === 1 ? by[0].id : by.every(r => r.parent === by[0].parent) ? by[0].parent : row.root, root: null });
    return false;
  });
  rows = rows.filter(row => {
    const session = row.file ? /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?=\.jsonl$)/.exec(row.file)?.[0] : null;
    const own = pids.get(row.pid ?? row.runner ?? 0) ?? (session ? sessions.get(session) : undefined);
    if (!own || own === row.root) return true;
    moved.set(row.id, { parent: own, root: own });
    return false;
  });
  const by = new Map(rows.map(row => [row.id, row]));
  rows = rows.map(row => {
    let to = { parent: row.parent, root: /** @type {string | null} */ (null) };
    for (let n = 0; n < 9; n++) { const next = moved.get(to.parent); if (!next) break; to = { parent: next.parent, root: next.root ?? to.root }; }
    return { ...row, parent: by.has(to.parent) || to.root ? to.parent : row.root, root: to.root ?? row.root };
  });
  return inTree(rows);
}

/** Each after the one it comes from, and in the same terminal; otherwise as they came. @param {Found[]} rows @returns {Found[]} */
export function inTree(rows) {
  /** @type {Map<string, Found[]>} */ const under = new Map(), ids = new Set(rows.map(r => r.id));
  /** @type {Found[]} */ const out = [], done = new Set();
  for (const row of rows) if (ids.has(row.parent)) under.set(row.parent, [...under.get(row.parent) ?? [], row]);
  const add = (/** @type {Found} */ row, /** @type {string} */ parent, /** @type {string} */ root) => {
    if (done.has(row.id)) return;
    done.add(row.id); out.push({ ...row, parent, root });
    for (const kid of under.get(row.id) ?? []) add(kid, row.id, root);
  };
  for (const row of rows) if (!ids.has(row.parent)) add(row, row.parent, row.root);
  // Two that say they started each other: neither is lost.
  for (const row of rows) add(row, row.root, row.root);
  return out;
}

/** @param {Found} row @param {Map<string, Kid>} before those that were published @param {number} now @returns {Kid} */
export function kidOf(row, before, now) {
  const { id, root, parent, role, status, program, end, slot } = row, was = before.get(id), name = row.name ?? role, here = machineOf(root) === null;
  /** @type {("read" | "stop")[]} */ const can = [];
  if (row.file || row.output) can.push("read");
  // Pi's own order goes through a file only this computer can write.
  if (end || (slot && here)) can.push("stop");
  return { id, root, parent, name: name ?? "Sub-agent", type: role === name ? null : role, status, since: was ? was.status === status ? was.since : now : row.since ?? now, program, can,
    source: { file: row.file ?? null, output: row.output ?? null, ...(end && { pid: end.pid, ppid: end.ppid, born: end.born, comm: end.comm }), ...(slot && here && { channel: slot.channel, startedAt: slot.startedAt, session: slot.session, sid: slot.sid, terminal: bareOf(root) }) } };
}
