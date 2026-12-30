// Asks one machine. `detect` tells its system once; `read` then asks with that system's own commands.
//
// Modified copy of `collect.js` from Herdr Power Tools (packages/machine-stats, https://github.com/stefanoginella/herdr-powertools
// at 4201bca, Copyright 2026 Stefano Ginella, Apache-2.0). Changed: every read is the same (nothing is asked apart, once),
// types, and an error says nothing of what the machine answered. See licenses/.
//
// This computer goes through sh() (sh.js), which finds Git's sh.exe on Windows; there, outside WSL, it is read as Windows, with
// typeperf. Another machine (`on`) is asked with exec() directly.
import { exec, settings, window } from "herdr";
import { EXTRA_PARTS, NVIDIA_ARGS, SH, TYPEPERF_TAIL, UNAME, WIN_EXTRA, WIN_ONCE, osFromUname, parseNvidia, parseSh, parseTypeperf, parseWinOnce, winCounters, windowsStats } from "./parse.js";
import { sh } from "./sh.js";

/** What reading a machine needs, found once. `once`: a Windows machine's (parseWinOnce). @typedef {{ os: "mac" | "linux" | "windows", once?: any, got?: Set<string>, extra?: boolean }} Info */

const TIMEOUT = 15_000;
/** After a WIN_EXTRA that failed or brought only some of its parts, how long before it is asked again. */
export const EXTRA_RETRY = 600_000;

/** It answered, but not what was asked: a machine that can't be read. */
export class Unreadable extends Error {}

/** @param {string} command @param {string[]} args @param {string | null} on */
const ask = (command, args, on) => exec(command, args, { on, timeout: TIMEOUT });
/** @param {string} script @param {string | null} on */
const shell = (script, on) => on ? ask("sh", ["-c", script], on) : sh(["-c", script], { timeout: TIMEOUT });
/** @param {string} script @param {string | null} on */
const power = (script, on) => ask("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], on);

/**
 * The machine's system. Rejects when it can't tell: the machine is away, or answers neither sh nor cmd; the caller asks again
 * later. It can take three commands, one after the other: `wanted()` is asked before each one after the first, and when the
 * answer isn't wanted any more nothing else starts, and it gives null.
 * @param {string | null} on @param {() => boolean} [wanted] @returns {Promise<Info | null>}
 */
export async function detect(on, wanted = () => true) {
  /** @type {Info["os"] | null} */ let os = !on && window()?.platform === "windows" && !settings()?.wsl ? "windows" : null;
  if (!os) {
    try { const r = await shell(UNAME, on); if (r.code === 0) os = osFromUname(r.stdout); } catch (e) { if (!on) throw e; /* No sh there, or nobody. */ }
  }
  if (!os && on) {
    if (!wanted()) return null;
    // sh comes with Git on Windows: without it, it is Windows if cmd answers.
    const r = await ask("cmd", ["/c", "ver"], on);
    if (r.code === 0 && /Windows/i.test(r.stdout)) os = "windows";
  }
  if (!os) throw new Unreadable("no system");
  if (os !== "windows") return { os };
  if (!wanted()) return null;
  const r = await power(WIN_ONCE, on);
  // Not kept: the memory's size would stay unknown.
  if (r.code !== 0) throw new Unreadable("powershell");
  const once = parseWinOnce(r.stdout);
  return { os, once: { ...once, drive: once.drive ?? "C:" } };
}

/** A Windows machine's sizes for the card, put into `info.once` for the reads to come. What came is kept, what failed is asked again with the next try. Never rejects. @param {string | null} on @param {Info} info */
export async function extras(on, info) {
  try {
    const r = await power(WIN_EXTRA, on);
    if (r.code !== 0) return;
    /** @type {any} */ const answer = parseWinOnce(r.stdout);
    info.got ??= new Set();
    for (const [part, fields] of Object.entries(EXTRA_PARTS)) {
      if (!answer.got.includes(part)) continue;
      for (const field of fields) info.once[field] = answer[field];
      info.got.add(part);
    }
    info.extra = info.got.size === Object.keys(EXTRA_PARTS).length;
  } catch { /* Too slow, or away: asked again later. */ }
}

/** One read. Rejects when the machine doesn't answer. @param {string | null} on @param {Info} info @returns {Promise<any>} parse.js's shape */
export async function read(on, info) {
  if (info.os === "windows") {
    const [perf, gpu] = await Promise.all([ask("typeperf", [...winCounters(info.once), ...TYPEPERF_TAIL], on), ask("nvidia-smi", NVIDIA_ARGS, on).catch(() => null)]);
    // typeperf ends with an error when a single counter has nothing to say just then, with every other figure there: only no figure at all is a failure.
    const sample = parseTypeperf(perf.stdout, info.once.drive, info.once.counters, info.once.seen);
    if (perf.code !== 0 && Object.values(sample).every(v => v == null)) throw new Unreadable("typeperf");
    return windowsStats(sample, parseNvidia(gpu?.code === 0 ? gpu.stdout : ""), info.once);
  }
  const r = await shell(SH, on);
  if (!r.stdout.includes("os=")) throw new Unreadable("script");
  return parseSh(r.stdout);
}
