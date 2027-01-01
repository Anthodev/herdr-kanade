// The processes of a machine, and among them the sub-agents an agent starts as its own program again, on pipes (Pi's packages
// that delegate do: pi-jar). They have no terminal, so nothing else says they are there. Pure.
//
// Modified copy of `mods/kumi-spaces/proc-kids.js` and of a part of `mods/kumi-subagent/resolve.js`, from kumi 3.5.3 (MIT, see
// licenses/kumi-LICENSE). Changed: every process read at once, with when it started; not under a name many programs share;
// a conversation is only given to a process when no other could be its own.
import { oneLine, pathOf, privateDump, text } from "./words.js";

/** @typedef {{ pid: number, ppid: number, tty: string, comm: string, ticks: number, born: string, at: number | null }} Proc `born`: as the machine says it; `at`: in ms since the epoch, when that is known */
/** @typedef {{ all: Map<number, Proc>, under: Map<number, number[]>, now: number }} Procs `now`: by that machine's clock */
/** @typedef {import("./merge.js").Found} Found */

/** Traversal budget; ms that CPU time spent counts as work: a wait on the model isn't rest; ms before one is believed. */
const LIMIT = 400, HOLD = 12_000, YOUNG = 500;
/** Said by the interpreter, not by the program: a language server is a `node` too. */
const SHARED = /^(node(?:js)?(?:-\d+)?|bun|deno|python[\d.]*|ruby|java|mainthread|sh|bash|zsh|fish|dash|nu|pwsh|npx|uv)$/i;
const NODE = /^(node(?:js)?(?:-\d+)?|bun|mainthread)$/i;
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

/** What is remembered of one from a look to the next. @typedef {{ ticks: number, busy: number, name: string | null, cwds: string[], file: string | null, looks: number, root: string, owner: string, comm: string, at: number | null, confirmed: boolean, dir?: string, guessed?: boolean }} Memo */
const keyOf = (/** @type {{ pid: number, born: string }} */ p) => `${p.pid}:${p.born}`;

/** The sub-agents under an agent's process. @param {{ address: string, pid: number, program: string }} agent @param {Procs} procs @param {Map<string, Memo>} memo @param {number} now @param {Set<number>} [roots] during discovery, probe interpreters too, stopping at other terminals @returns {Found[]} */
export function procKids({ address, pid, program }, { all, under, now: there }, memo, now, roots) {
  const root = all.get(pid), self = root?.comm ?? "", base = self.replace(/^.*\//, "");
  /** @type {Found[]} */ const found = [], seen = new Set([pid]);
  if (!root || !base || (SHARED.test(base) && !(roots && program === "pi"))) return found;
  const owner = keyOf(root);
  const prior = (/** @type {Proc} */ p) => {
    const was = memo.get(keyOf(p));
    return was && was.root === address && was.owner === owner && was.comm === p.comm && p.ticks >= was.ticks ? was : null;
  };
  /** @type {{ pid: number, parent: string }[]} */ const stack = [];
  // init adopts surviving workers, but has no evidence about their original
  // terminal. Only follow a link already established during both lifetimes.
  for (const orphan of under.get(1) ?? []) {
    const p = all.get(orphan);
    if (p && prior(p)?.confirmed) stack.push({ pid: orphan, parent: address });
  }
  stack.push({ pid, parent: address });
  while (stack.length && seen.size <= LIMIT) {
    const next = stack.pop();
    if (!next) break;
    let parent = next.parent;
    if (next.pid !== pid) {
      const p = all.get(next.pid);
      if (!p || seen.has(p.pid) || roots?.has(p.pid)) continue;
      seen.add(p.pid);
      // A fork can briefly have the name of its parent before exec.
      if (there && p.at !== null && there - p.at < YOUNG) continue;
      const name = p.comm.replace(/^.*\//, "");
      const known = (p.comm === self && !SHARED.test(base)) || (program === "pi" && name === "pi");
      if (known || (roots && program === "pi" && NODE.test(name))) {
        const key = keyOf(p);
        let was = prior(p);
        if (!was) {
          was = { root: address, owner, comm: p.comm, at: p.at, confirmed: known, ticks: p.ticks, busy: now, name: null, cwds: [], file: null, looks: 0 };
          memo.set(key, was);
        }
        if (p.ticks > was.ticks) was.busy = now;
        was.ticks = p.ticks;
        const id = "proc:" + address + ":" + key;
        found.push({ id, root: address, parent, name: was.name, role: null, status: now - was.busy < HOLD ? "working" : "idle", since: p.at, program, file: was.file, pid: p.pid });
        parent = id;
      }
    }
    const children = under.get(next.pid) ?? [];
    for (let i = Math.min(children.length, LIMIT) - 1; i >= 0; i--) stack.push({ pid: children[i], parent });
  }
  return found;
}
/** Probe frequently during discovery. Even a persistent session can change in place: recheck every twelfth look. @param {Found[]} found @param {Procs} procs @param {Map<string, Memo>} memo */
export function unknown(found, { all }, memo) {
  return found.flatMap(({ pid }) => {
    const p = pid === undefined ? null : all.get(pid), was = p && memo.get(keyOf(p));
    if (!p || !was) return [];
    const persistent = was.file && !was.guessed && !privateDump(was.file);
    if ((!persistent && was.looks < 12) || was.looks % 12 === 0) return [p];
    was.looks++;
    return [];
  });
}

/** The metadata of an old occupant of a reused pid isn't evidence. Dates are the other machine's, not ours.
 * @param {any} own @param {Proc} p @param {string | undefined} root @param {number} now */
function sidecar(own, p, root, now) {
  const at = own?.updatedAt ?? own?.at;
  if (!root || own?.v !== 1 || own.pid !== p.pid || own.terminal !== root || !Number.isFinite(at)
      || p.at === null || at < p.at - 999 || (now && at > now + 999)) return null;
  const path = pathOf(own.file, ".jsonl");
  if (path && /[\\/]proc-\d+\.jsonl$/.test(path) && !(privateDump(path) && path.endsWith("/proc-" + p.pid + ".jsonl"))) return null;
  return path;
}

/** The answers of ABOUT. @param {string} said @param {Proc[]} asked @param {Map<string, Memo>} memo @param {(pid: number) => string | undefined} terminalOf the terminal its agent is in, as that machine names it */
export function learn(said, asked, memo, terminalOf) {
  if (!said) return;
  const lines = said.split("\n"), now = Number(lines.find(l => l.startsWith("A "))?.slice(2)) * 1000;
  /** @type {Map<number, string[]>} */ const replies = new Map();
  /** @type {Map<string, { path: string, cwd: string | null, at: number }>} */ const talks = new Map();
  for (const line of lines) {
    const reply = /^[VEWJID] (\d+) /.exec(line);
    if (reply) {
      const pid = Number(reply[1]), fields = replies.get(pid) ?? [];
      fields.push(line); replies.set(pid, fields);
      continue;
    }
    const m = /^F (\d+) ([^\t]+)\t(.*)$/.exec(line), path = pathOf(m?.[2], ".jsonl");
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
    const of = letter => { const start = `${letter} ${p.pid} `; return (replies.get(p.pid) ?? []).filter(line => line.startsWith(start)).map(line => line.slice(start.length)); };
    const born = of("V")[0];
    if (born !== undefined && born !== p.born) { was.file = null; was.confirmed = false; continue; }
    let file = null;
    try { file = sidecar(JSON.parse(of("J")[0] ?? "null"), p, terminalOf(p.pid), now); } catch { /* being written */ }
    if (file || of("I")[0] === "pi") was.confirmed = true;
    if (!was.confirmed) continue;
    const given = Object.fromEntries(of("E").map(line => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
    was.name = oneLine(given.PI_JAR_SUBAGENT_NAME) || was.name;
    was.cwds = [given.PI_JAR_WORKTREE_ROOT, ...of("W")].filter(Boolean);
    was.dir = of("D")[0]?.replace(/\/$/, "");
    was.file = file;
    was.guessed = false;
  }
  // An explicit session directory is exclusive. Never widen a missing, invalid or empty one.
  // Count every potential owner, including a sibling that was not probed this time.
  const candidates = [...talks.values()], taken = new Set();
  for (const was of memo.values()) {
    // Reconsider a prior guess when a new worker appears between scheduled probes.
    if (was.guessed && was.file && talks.has(was.file)) was.file = null;
    if (was.file) taken.add(was.file);
  }
  /** @type {Map<string, Memo[]>} */ const owners = new Map();
  for (const was of memo.values()) {
    if (!was.confirmed) continue;
    const near = candidates.filter(t => was.dir !== undefined ? was.dir && t.path.slice(0, t.path.lastIndexOf("/")) === was.dir
      : was.at !== null && Math.abs(t.at - was.at) <= 60_000 && t.cwd && was.cwds.includes(t.cwd));
    for (const t of near) {
      const list = owners.get(t.path) ?? [];
      list.push(was); owners.set(t.path, list);
    }
    if (near.length > 1) for (const t of near) taken.add(t.path);
  }
  for (const [path, list] of owners) {
    if (list.length !== 1 || taken.has(path)) continue;
    const [was] = list;
    if (!was.file) { was.file = path; was.guessed = true; }
  }
}
/** Forgets those that are gone. @param {Procs} procs @param {Map<string, Memo>} memo */
export function forget({ all }, memo) { for (const key of memo.keys()) { const pid = Number(key.split(":")[0]), p = all.get(pid); if (!p || keyOf(p) !== key) memo.delete(key); } }
