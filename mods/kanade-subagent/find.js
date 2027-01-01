// Looks for the sub-agents without a terminal of the agents of one machine: one command there, then two at most. Each agent's own way
// is in pi.js, files.js and procs.js; merge.js makes them one list.
import { hc } from "herdr";
import { fileKids } from "./files.js";
import { settle } from "./merge.js";
import { matchesPi, readPi } from "./pi.js";
import { forget, learn, procKids, readProcs, unknown } from "./procs.js";
import { agentPid } from "./sessions.js";
import { about, look, HUGE } from "./sh.js";
import { bareOf } from "./words.js";

/** An agent, and the process in front in its terminal. @typedef {{ address: string, tool: string, program: string, names: (string | null | undefined)[], pid: number | null }} Agent */
/** @typedef {import("./pi.js").PiReport & { pid: number, born: string, births: Map<number, string> }} Snapshot */
/** What a machine is known to have. `missed`: terminals whose file couldn't be read once. @typedef {{ memo: Map<string, import("./procs.js").Memo>, last: Map<string, Snapshot>, missed: Set<string>, blocked: Map<string, import("./kids.js").Block> }} Known */
/** @returns {Known} */
export const nothing = () => ({ memo: new Map(), last: new Map(), missed: new Set(), blocked: new Map() });

const front = async (/** @type {string} */ address) => { try { return Number(JSON.parse((await hc(["get", address, "--json"])).stdout).foreground?.pid) || null; } catch { return null; } };
export const toolOf = (/** @type {{ app?: string | null, program?: { key?: string } | null }} */ a) => ["claude", "omp", "pi"].find(tool => tool === a.program?.key || tool === a.app) ?? (a.app === "claude-code" ? "claude" : "");

/** A shell can run a Pi whose process name is just "node". Trust the report only
 * within this launcher's process tree, never for a sibling or another terminal.
 * @param {Agent} a @param {import("./procs.js").Procs} procs @param {string | undefined} raw */
function reportedPid(a, { all, now }, raw) {
  if (!a.pid || a.tool !== "pi" || !raw || raw.length > HUGE || all.get(a.pid)?.comm === "pi") return null;
  try {
    const report = JSON.parse(raw), p = all.get(report?.pid);
    if (!p || !matchesPi(report, bareOf(a.address), p.pid, p.at, now) || !/(^|\/)(?:pi|node(?:js)?(?:-\d+)?|bun|mainthread)$/i.test(p.comm)) return null;
    if (p.pid === a.pid) return p.pid;
    if (!/(^|\/)(?:sh|bash|dash|fish|nu|zsh|npx)$/.test(all.get(a.pid)?.comm ?? "")) return null;
    const seen = new Set();
    for (let up = p.ppid; up && !seen.has(up); up = all.get(up)?.ppid ?? 0) {
      if (up === a.pid) return p.pid;
      seen.add(up);
    }
  } catch { /* being written */ }
  return null;
}

/**
 * Pin each runner to the process observed for this report, including on the
 * one look where a truncated report is reused. A later PID holder is independent.
 * @param {Snapshot} report @param {import("./procs.js").Procs} procs
 */
function verified(report, { all }) {
  const valid = (/** @type {number} */ pid) => {
    const p = all.get(pid);
    if (!p || p.at === null || !report.stamp || p.at > report.stamp) return false;
    if (!report.births.has(pid)) report.births.set(pid, p.born);
    return report.births.get(pid) === p.born;
  };
  for (const pid of report.groupPids ?? []) if (!valid(pid)) report.groupPids?.delete(pid);
  return report.found.map(row => row.runner && !valid(row.runner) ? { ...row, runner: null } : row);
}

/**
 * @param {string | null} on @param {Agent[]} agents that run there
 * @param {{ address: string, pid: number | null, created?: number | null }[]} rows the terminals there that have a row: a sub-agent that runs in one isn't told again
 * @param {Known} known @param {number} [now] @returns {Promise<import("./merge.js").Found[]>}
 */
export async function find(on, agents, rows, known, now = Date.now()) {
  if (!agents.length) { known.blocked.clear(); return []; }
  const all = await Promise.all(agents.map(async a => ({ ...a, pid: a.pid ?? await front(a.address) })));
  const pis = all.filter(a => a.tool === "pi" && /^[\w-]+$/.test(bareOf(a.address))), lines = (await look(on, { claude: all.some(a => a.tool === "claude"), omp: all.some(a => a.tool === "omp"), pi: pis.map(a => bareOf(a.address)) })).split("\n");
  const procs = readProcs(lines);
  const said = new Map(lines.filter(line => line.startsWith("T ")).map(line => { const end = line.indexOf(" ", 2); return [line.slice(2, end), line.slice(end + 1)]; }));
  const own = all.flatMap(a => {
    if (!a.pid) return [];
    const pid = reportedPid(a, procs, said.get(bareOf(a.address))) ?? agentPid(a.pid, a.names, procs.all), p = procs.all.get(pid);
    return p ? [{ ...a, pid: p.pid, at: p.at, born: p.born }] : [];
  });

  /** @type {import("./merge.js").Found[]} */ const told = [];
  /** @type {Map<string, string>} */ const sessions = new Map(), has = new Set(rows.map(r => r.address));
  for (const a of own) {
    const terminal = bareOf(a.address), raw = a.tool === "pi" ? said.get(terminal) : undefined, pi = raw === undefined ? null : readPi(raw, { address: a.address, terminal, pid: a.pid, born: a.at, program: a.program, now: procs.now });
    const last = known.last.get(a.address), same = last?.pid === a.pid && last.born === a.born;
    if (pi) {
      for (const row of pi.found) row.instance = JSON.stringify([a.pid, a.born, pi.session?.slice(0, 128)]);
      const births = same && last.stamp === pi.stamp && last.session === pi.session ? last.births : new Map();
      const report = { ...pi, pid: a.pid, born: a.born, births };
      told.push(...verified(report, procs));
      known.last.set(a.address, report); known.missed.delete(a.address);
      if (pi.session && has.has(a.address)) sessions.set(pi.session, sessions.has(pi.session) ? "" : a.address);
    }
    // Read while it was written: once, what it said before still holds.
    else if (raw !== undefined && !known.missed.has(a.address) && same) {
      known.missed.add(a.address); told.push(...verified(last, procs));
    }
    else known.last.delete(a.address);
  }
  const inside = new Map(own.filter(a => a.tool === "claude" || a.tool === "omp").map(a => [a.pid, a]));
  told.push(...fileKids(lines, pid => inside.get(pid)));
  // Those of Claude Code and OMP are all in their files: under their own name, a process of theirs is a helper.
  forget(procs, known.memo);
  const roots = new Set(own.map(a => a.pid));
  const ran = own.filter(a => !inside.has(a.pid)).flatMap(a => procKids(a, procs, known.memo, now, roots));
  const asked = unknown(ran, procs, known.memo);
  if (asked.length) {
    const terminals = new Map(ran.map(r => [r.pid, bareOf(r.root)]));
    learn(await about(on, asked.map(p => p.pid)).catch(() => ""), asked, known.memo, pid => terminals.get(pid));
  }
  // Parents came first. A technical runner or an interpreter that isn't Pi is only a link.
  const hidden = new Map();
  for (const row of ran) {
    const p = row.pid ? procs.all.get(row.pid) : null, was = p && known.memo.get(`${p.pid}:${p.born}`);
    row.parent = hidden.get(row.parent) ?? row.parent;
    if (!p || !was?.confirmed || known.last.get(row.root)?.groupPids?.has(p.pid)) {
      hidden.set(row.id, row.parent);
      continue;
    }
    row.name = was.name; row.file = was.file; row.birth = p.born;
    told.push(row);
  }
  for (const address of known.last.keys()) if (!all.some(a => a.address === address)) { known.last.delete(address); known.missed.delete(address); }

  /** @type {Map<number, string>} */ const pids = new Map();
  for (const { address, pid } of rows) if (pid) pids.set(pid, address);
  for (const a of own) if (has.has(a.address)) pids.set(a.pid, a.address);
  // A terminal keeps its row and actions. Carry only the request for input
  // alongside it, timed from the first observation of this launch.
  /** @type {Map<string, string>} */ const blocked = new Map();
  const found = settle(told, { pids, sessions, blocked }), previous = known.blocked;
  known.blocked = new Map();
  for (const { address, pid, created } of rows) {
    const root = blocked.get(address);
    if (!root) continue;
    const was = previous.get(address);
    const since = was?.root === root && was.pid === pid && was.created === created ? was.since : now;
    known.blocked.set(address, { address, root, pid, created, since });
  }
  return found;
}
