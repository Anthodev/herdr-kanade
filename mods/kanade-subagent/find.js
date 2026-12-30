// Looks for the sub-agents without a terminal of the agents of one machine: one command there, then two at most. Each agent's own way
// is in pi.js, files.js and procs.js; merge.js makes them one list.
import { hc } from "herdr";
import { fileKids } from "./files.js";
import { settle } from "./merge.js";
import { readPi } from "./pi.js";
import { forget, learn, procKids, readProcs, unknown } from "./procs.js";
import { agentPid } from "./sessions.js";
import { about, look } from "./sh.js";
import { bareOf } from "./words.js";

/** An agent, and the process in front in its terminal. @typedef {{ address: string, tool: string, program: string, names: (string | null | undefined)[], pid: number | null }} Agent */
/** What a machine is known to have. `missed`: terminals whose file couldn't be read once. @typedef {{ memo: Map<string, import("./procs.js").Memo>, last: Map<string, import("./pi.js").PiReport & { pid: number }>, missed: Set<string> }} Known */
/** @returns {Known} */
export const nothing = () => ({ memo: new Map(), last: new Map(), missed: new Set() });

const front = async (/** @type {string} */ address) => { try { return Number(JSON.parse((await hc(["get", address, "--json"])).stdout).foreground?.pid) || null; } catch { return null; } };
export const toolOf = (/** @type {{ app?: string | null, program?: { key?: string } | null }} */ a) => ["claude", "omp", "pi"].find(tool => tool === a.program?.key || tool === a.app) ?? (a.app === "claude-code" ? "claude" : "");

/**
 * @param {string | null} on @param {Agent[]} agents that run there
 * @param {{ address: string, pid: number | null }[]} rows the terminals there that have a row: a sub-agent that runs in one isn't told again
 * @param {Known} known @param {number} [now] @returns {Promise<import("./merge.js").Found[]>}
 */
export async function find(on, agents, rows, known, now = Date.now()) {
  if (!agents.length) return [];
  const all = await Promise.all(agents.map(async a => ({ ...a, pid: a.pid ?? await front(a.address) })));
  const pis = all.filter(a => a.tool === "pi" && /^[\w-]+$/.test(bareOf(a.address))), lines = (await look(on, { claude: all.some(a => a.tool === "claude"), omp: all.some(a => a.tool === "omp"), pi: pis.map(a => bareOf(a.address)) })).split("\n");
  const procs = readProcs(lines);
  // A shell may have started it, and be the one in front.
  const own = all.flatMap(a => { const pid = a.pid && agentPid(a.pid, a.names, procs.all), p = pid ? procs.all.get(pid) : null; return p ? [{ ...a, pid: p.pid, at: p.at }] : []; });
  const said = new Map(lines.filter(line => line.startsWith("T ")).map(line => { const end = line.indexOf(" ", 2); return [line.slice(2, end), line.slice(end + 1)]; }));

  /** @type {import("./merge.js").Found[]} */ const told = [];
  /** @type {Map<string, string>} */ const sessions = new Map(), has = new Set(rows.map(r => r.address));
  for (const a of own) {
    const terminal = bareOf(a.address), raw = a.tool === "pi" ? said.get(terminal) : undefined, pi = raw === undefined ? null : readPi(raw, { address: a.address, terminal, pid: a.pid, born: a.at, program: a.program });
    if (pi) { told.push(...pi.found); known.last.set(a.address, { ...pi, pid: a.pid }); known.missed.delete(a.address); if (pi.session && has.has(a.address)) sessions.set(pi.session, a.address); }
    // Read while it was written: once, what it said before still holds.
    else if (raw !== undefined && !known.missed.has(a.address) && known.last.get(a.address)?.pid === a.pid) {
      known.missed.add(a.address); told.push(...known.last.get(a.address)?.found ?? []);
    }
    else known.last.delete(a.address);
  }
  const inside = new Map(own.filter(a => a.tool === "claude" || a.tool === "omp").map(a => [a.pid, a]));
  told.push(...fileKids(lines, pid => inside.get(pid)));
  // Those of Claude Code and OMP are all in their files: under their own name, a process of theirs is a helper.
  const ran = own.filter(a => !inside.has(a.pid)).flatMap(a => procKids(a, procs, known.memo, now))
    .filter(row => !row.pid || !known.last.get(row.root)?.groupPids?.has(row.pid));
  const asked = unknown(ran, procs, known.memo);
  if (asked.length) {
    const roots = new Map(ran.map(r => [r.pid, bareOf(r.root)]));
    learn(await about(on, asked.map(p => p.pid)).catch(() => ""), asked, known.memo, pid => roots.get(pid));
    for (const row of ran) { const p = row.pid ? procs.all.get(row.pid) : null, was = p && known.memo.get(`${p.pid}:${p.born}`); if (was) { row.name = was.name; row.file = was.file; } }
  }
  forget(procs, known.memo);
  for (const address of known.last.keys()) if (!all.some(a => a.address === address)) { known.last.delete(address); known.missed.delete(address); }

  /** @type {Map<number, string>} */ const pids = new Map();
  for (const { address, pid } of rows) if (pid) pids.set(pid, address);
  for (const a of own) if (has.has(a.address)) pids.set(a.pid, a.address);
  return settle([...told, ...ran], { pids, sessions });
}
