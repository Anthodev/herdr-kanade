// The processes of a machine, and among them the sub-agents an agent starts as its own program again, on pipes (Pi's packages
// that delegate do: pi-jar). They have no terminal, so nothing else says they are there. Pure.
//
// Modified copy of `mods/kumi-spaces/proc-kids.js` and of a part of `mods/kumi-subagent/resolve.js`, from kumi 3.5.3 (MIT, see
// licenses/kumi-LICENSE). Changed: every process read at once, with when it started; not under a name many programs share;
// a conversation is only given to a process when no other could be its own.
import { oneLine, pathOf, text } from "./words.js";

/** @typedef {{ pid: number, ppid: number, tty: string, comm: string, ticks: number, born: string, at: number | null }} Proc `born`: as the machine says it; `at`: in ms since the epoch, when that is known */
/** @typedef {{ all: Map<number, Proc>, under: Map<number, number[]>, now: number }} Procs `now`: by that machine's clock */
/** @typedef {import("./merge.js").Found} Found */

/** Through how many other programs; ms that CPU time spent counts as work: a wait on the model isn't rest; ms before one is believed. */
const DEPTH = 4, HOLD = 12_000, YOUNG = 500;
/** Said by the interpreter, not by the program: a language server is a `node` too. */
const SHARED = /^(node|bun|deno|python[\d.]*|ruby|java|mainthread|sh|bash|zsh|fish|dash|nu|pwsh|npx|uv)$/i;
const minutes = (/** @type {string} */ time) => time.split(/[-:]/).reduce((sum, n) => sum * 60 + Number(n), 0);

/** The lines A, B, P and Q of LOOK. @param {string[]} lines @returns {Procs} */
export function readProcs(lines) {
  /** @type {Map<number, Proc>} */ const all = new Map();
  let boot = 0, hz = 0, now = 0;
  for (const line of lines) {
    if (line.startsWith("A ")) now = Number(line.slice(2)) * 1000;
    if (line.startsWith("B ")) [, boot, hz] = line.split(" ").map(Number);
    let m = /^P (\d+) (\d+) (\w) (\d+) (\d+) (\d+) (.*)$/.exec(line);
    // One that has ended, and waits to be told so to its parent, isn't one any more.
    if (m && m[3] !== "Z") all.set(Number(m[1]), { pid: Number(m[1]), ppid: Number(m[2]), tty: "", ticks: Number(m[4]) + Number(m[5]), born: m[6], comm: m[7], at: boot && hz ? (boot + Number(m[6]) / hz) * 1000 : null });
    m = /^Q (\d+) +(\d+) +(\S+) +(\w+ +\w+ +\d+ +[\d:]+ +\d+) +([\d:.-]+) +(.*)$/.exec(line);
    if (m && !m[3].startsWith("Z")) all.set(Number(m[1]), { pid: Number(m[1]), ppid: Number(m[2]), tty: "", ticks: minutes(m[5]), born: m[4].replace(/ +/g, " "), comm: m[6].trim(), at: Date.parse(m[4]) || null });
  }
  /** @type {Map<number, number[]>} */ const under = new Map();
  for (const { pid, ppid } of all.values()) if (pid !== ppid) under.set(ppid, [...under.get(ppid) ?? [], pid]);
  return { all, under, now };
}

/** What is remembered of one from a look to the next. @typedef {{ ticks: number, busy: number, name: string | null, cwds: string[], file: string | null, looks: number }} Memo */
const keyOf = (/** @type {{ pid: number, born: string }} */ p) => `${p.pid}:${p.born}`;

/** The sub-agents under an agent's process. @param {{ address: string, pid: number, program: string }} agent @param {Procs} procs @param {Map<string, Memo>} memo @param {number} now @returns {Found[]} */
export function procKids({ address, pid, program }, { all, under, now: there }, memo, now) {
  const self = all.get(pid)?.comm ?? "", base = self.replace(/^.*\//, "");
  /** @type {Found[]} */ const found = [], seen = new Set([pid]);
  const walk = (/** @type {number} */ from, /** @type {string} */ parent, /** @type {number} */ depth) => {
    if (depth > DEPTH) return;
    for (const kid of under.get(from) ?? []) {
      const p = all.get(kid);
      if (!p || seen.has(kid)) continue;
      seen.add(kid);
      // Until it runs its own program, whatever an agent starts has its name.
      if (there && p.at !== null && there - p.at < YOUNG) continue;
      if (p.comm !== self) { walk(kid, parent, depth + 1); continue; }
      const key = keyOf(p), was = memo.get(key) ?? { ticks: p.ticks, busy: now, name: null, cwds: [], file: null, looks: 0 };
      if (p.ticks > was.ticks) was.busy = now;
      was.ticks = p.ticks;
      memo.set(key, was);
      const id = `proc:${address}:${key}`;
      found.push({ id, root: address, parent, name: was.name, role: null, status: now - was.busy < HOLD ? "working" : "idle", since: p.at, program, file: was.file, pid: kid,
        // Nothing but Pi is known to take its end for what it is.
        ...(program === "pi" && { end: { pid: kid, ppid: p.ppid, born: p.born, comm: p.comm } }) });
      walk(kid, id, depth + 1);
    }
  };
  if (base && !SHARED.test(base)) walk(pid, address, 1);
  return found;
}
/** Those of which more is to be asked: new, or with no conversation yet. At each look at first, then one in twelve. @param {Found[]} found @param {Procs} procs @param {Map<string, Memo>} memo */
export function unknown(found, { all }, memo) {
  return found.flatMap(({ pid }) => {
    const p = pid === undefined ? null : all.get(pid), was = p && memo.get(keyOf(p));
    if (!p || !was || was.file) return [];
    if (was.looks < 12 || was.looks % 12 === 0) return [p];
    was.looks++;
    return [];
  });
}

/** The answers of ABOUT. @param {string} said @param {Proc[]} asked @param {Map<string, Memo>} memo @param {(pid: number) => string | undefined} terminalOf the terminal its agent is in, as that machine names it */
export function learn(said, asked, memo, terminalOf) {
  const lines = said.split("\n");
  /** @type {Map<string, { path: string, cwd: string | null, at: number }>} */ const talks = new Map();
  for (const line of lines) {
    const m = /^F (\d+) ([^\t]+)\t(.*)$/.exec(line), path = pathOf(m?.[2]);
    if (!m || !path) continue;
    let head = null;
    try { head = JSON.parse(m[3]); } catch { /* cut */ }
    talks.set(path, { path, cwd: text(head?.cwd), at: Date.parse(head?.timestamp) || Number(m[1]) * 1000 });
  }
  for (const p of asked) {
    const was = memo.get(keyOf(p));
    if (!was) continue;
    was.looks++;
    /** @param {string} letter */
    const of = letter => { const start = `${letter} ${p.pid} `; return lines.filter(line => line.startsWith(start)).map(line => line.slice(start.length)); };
    const given = Object.fromEntries(of("E").map(line => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
    was.name = oneLine(given.PI_JAR_SUBAGENT_NAME) || was.name;
    was.cwds = [given.PI_JAR_WORKTREE_ROOT, ...of("W")].filter(Boolean);
    try {
      const own = JSON.parse(of("J")[0] ?? "null");
      // A number lives on after its process: it must have been written by this one.
      if (own?.v === 1 && own.pid === p.pid && own.terminal === terminalOf(p.pid) && Number.isFinite(own.at) && (p.at === null || own.at >= p.at - 1000)) was.file = pathOf(own.file);
    } catch { /* being written */ }
  }
  // pi-jar starts each in a folder of its own, and says nowhere which. Only when there is no doubt.
  const near = (/** @type {Proc} */ p) => [...talks.values()].filter(t => p.at !== null && Math.abs(t.at - p.at) <= 60_000 && t.cwd && memo.get(keyOf(p))?.cwds.includes(t.cwd));
  const taken = new Set([...memo.values()].map(m => m.file)), all = asked.map(p => ({ was: memo.get(keyOf(p)), could: near(p) }));
  for (const { was, could } of all) if (was && !was.file && could.length === 1 && !taken.has(could[0].path) && all.filter(x => x.could.includes(could[0])).length === 1) was.file = could[0].path;
}
/** Forgets those that are gone. @param {Procs} procs @param {Map<string, Memo>} memo */
export function forget({ all }, memo) { for (const key of memo.keys()) { const pid = Number(key.split(":")[0]), p = all.get(pid); if (!p || keyOf(p) !== key) memo.delete(key); } }
