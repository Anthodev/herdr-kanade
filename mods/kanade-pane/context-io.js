// What context.js reads with, on Herdr's side: programs of the computer, hc, readTextFile(). Paths go to them as
// arguments, never in a shell's code; each call ends by itself; a failure gives null, never an error in
// `herdr-app status`. Nothing is written. On Windows most of these programs are missing: no share there.
//
// Modified copy of Herdr Roundup 0.12.0 (roundup-pane, https://github.com/carstenlucke/herdr-roundup, Apache-2.0),
// by way of the author's kumi. Changed: /proc before ps on Linux, nothing is removed nor searched by age, types. See
// licenses/herdr-roundup-LICENSE.
import { readdir } from "fs/promises";
import { exec, hc, home, readTextFile } from "herdr";
import { STRATEGIES } from "./context.js";

const SHORT = 5_000, LONG = 10_000;
/** A little under what exec() gives: past it, the output was cut. */
const MOST = 8 * 1024 * 1024 - 1024;

/** @param {string} program @param {string[]} args @param {{ timeout?: number, codes?: number[] }} [o] */
async function out(program, args, { timeout = LONG, codes = [0] } = {}) {
  try { const r = await exec(program, args, { timeout }); return codes.includes(r.code) && r.stdout.length < MOST ? r.stdout : null; } catch { return null; }
}

/** The only variables that are kept. */
const KEYS = () => ["HC_TERMINAL_ID", ...STRATEGIES.flatMap(s => s.envKeys ?? [])];
/** Linux's own list. @param {string | null} text @param {string[]} [keys] */
export function parseEnviron(text, keys = KEYS()) {
  if (!text) return null;
  const all = text.split("\0").map(pair => /** @type {[string, string]} */ ([pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)]));
  return Object.fromEntries(all.filter(([key]) => keys.includes(key)));
}
/** `ps -E`: the arguments, then the variables, with spaces between them. The last of a name is the variable's. @param {string | null} text @param {string[]} [keys] */
export function parsePs(text, keys = KEYS()) {
  if (text === null) return null;
  /** @type {Record<string, string>} */ const env = {};
  for (const key of keys) { const last = [...text.matchAll(new RegExp(`(?:^|\\s)${key}=([^\\n]*?)(?=\\s+[A-Za-z_]\\w*=|\\s*(?:\\n|$))`, "g"))].at(-1); if (last) env[key] = last[1]; }
  return env;
}

/** Size, and time in seconds. @param {string | null} text @returns {import("./locate.js").Stat | null} */
export function parseStat(text) {
  const m = /^(\d+) (\d+(?:\.\d+)?)\s*$/.exec(text ?? "");
  return m ? { size: Number(m[1]), mtime: Math.round(Number(m[2]) * 1000) } : null;
}

/** A process and those under it, four deep, from `ps -Ao pid=,ppid=`. @param {string | null} text @param {number} pid */
export function descendants(text, pid, depth = 4) {
  if (text === null) return null;
  /** @type {Map<number, number[]>} */ const kids = new Map();
  for (const line of text.split("\n")) { const [id, parent] = line.trim().split(/\s+/).map(Number); if (id > 0 && parent > 0) kids.set(parent, [...(kids.get(parent) ?? []), id]); }
  const all = new Set([pid]);
  for (let level = [pid]; depth > 0 && level.length; depth--) { level = level.flatMap(id => kids.get(id) ?? []).filter(id => !all.has(id)); for (const id of level) all.add(id); }
  return [...all];
}

/** @type {"mac" | "gnu" | null} */ let statForm = null;
/** @param {string} path */
async function stat(path) {
  if (statForm !== "mac") {
    const text = await out("stat", ["-c", "%s %.9Y", path], { timeout: SHORT }), st = parseStat(text);
    if (st) { statForm = "gnu"; return st; }
    if (statForm) return null;
  }
  const st = parseStat(await out("stat", ["-f", "%z %Fm", path], { timeout: SHORT }));
  if (st) statForm = "mac";
  return st;
}

/** @param {string} path */
const readText = async path => { try { return await readTextFile(path); } catch { return null; } };

/** @param {(ms: number, f: () => void) => { cancel(): void }} after hc() has no time limit of its own @returns {import("./locate.js").IO} */
export function makeIo(after) {
  return {
    home: home(), now: () => Date.now(), stat, readText,
    async terminal(terminal) {
      /** @type {{ cancel(): void } | null} */ let timer = null;
      try {
        const late = new Promise(resolve => { timer = after(SHORT, () => resolve(null)); });
        const r = /** @type {any} */ (await Promise.race([hc(["get", terminal, "--json"]), late]));
        if (r?.code !== 0) return null;
        const j = JSON.parse(r.stdout);
        return { pid: j.foreground?.pid ?? null, created: j.created_ms ?? null, title: String(j.title ?? "") };
      } catch { return null; } finally { /** @type {any} */ (timer)?.cancel(); }
    },
    env: async pid => parseEnviron(await readText(`/proc/${pid}/environ`)) ?? parsePs(await out("ps", ["-wwE", "-p", String(pid), "-o", "command="], { timeout: SHORT })),
    async tail(path, bytes) {
      const st = await stat(path), text = st && await out("tail", ["-c", String(bytes), path]);
      if (!st || typeof text !== "string") return null;
      // Read from its beginning, unless it grew past that meanwhile.
      const now = st.size > bytes ? st : await stat(path);
      return now && { text, whole: now.size <= bytes };
    },
    head: (path, bytes) => out("head", ["-c", String(bytes), path]),
    async list(dir) { try { return await readdir(dir); } catch { return null; } },
    async openFiles(pid) {
      const pids = descendants(await out("ps", ["-Ao", "pid=,ppid="], { timeout: SHORT }), pid);
      // 1: one of them is gone meanwhile. No names of hosts nor ports: they can take seconds.
      const text = pids && await out("lsof", ["-n", "-P", "-w", "-Fn", "-p", pids.join(",")], { codes: [0, 1] });
      return typeof text === "string" ? text.split("\n").filter(line => line.startsWith("n/")).map(line => line.slice(1)) : null;
    },
    async lastLinesWith(path, text, re, max, n) {
      const program = "length($0) < max && index($0, t) && $0 ~ re { l[c++ % n] = $0 } END { for (i = 1; i <= n && i <= c; i++) print l[(c - i) % n] }";
      const lines = await out("awk", ["-v", `max=${max}`, "-v", `t=${text}`, "-v", `re=${re}`, "-v", `n=${n}`, program, path]);
      return lines === null ? null : lines.split("\n").filter(Boolean);
    },
  };
}
