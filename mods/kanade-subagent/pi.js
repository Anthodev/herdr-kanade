// The sub-agents that run inside Pi, or that it follows: @tintinweb/pi-subagents, nicobailon/pi-subagents. An extension that is put
// in Pi by hand writes them in ~/.cache/herdr-kanade/context/pi/<terminal>.json; without it, nothing says they are there.
//   { v: 1, terminal, pid, at, session, groupPids, subagents: [{ id, parent, title, label, name, type, status, file, output, runnerPid, stop: { channel, startedAt } }] }
// What a row is called: an explicit title or label, else name, else type (its role). Never a prompt, a description or a generated session name.
// Every row in subagents is trusted as an agent. A technical group is not written there at all; its runner, if any, is in groupPids.
// It is only read. A sub-agent that has ended isn't in it any more.
//
// From kumi 3.5.3 (MIT, see licenses/kumi-LICENSE), which writes that file: `lookPiKids()` of session-kids.js, and pi-stop.js, whose
// order to stop is the same to the letter. Changed: each once (merge.js), the file's age, types.
import { exec, home, readTextFile, writeTextFile } from "herdr";
import { once } from "./merge.js";
import { DIR, HUGE } from "./sh.js";
import { oneLine, pathOf, text } from "./words.js";

/** @typedef {import("./merge.js").Found} Found */
/** Past this many, a file isn't one of ours. */
const MOST = 400;
const ID = /^[A-Za-z0-9_-]{1,128}$/, TOKEN = /^[a-f0-9]{32}$/;
const safe = (/** @type {number} */ n) => Number.isSafeInteger(n) && n > 0;

/** A missing state in the first version meant running. Unknown states are links, not work. @param {any} s @returns {Found["status"] | null} */
function state(s) {
  if (["blocked", "needs_attention", "error"].includes(s.status)) return "blocked";
  if (["queued", "pending", "idle"].includes(s.status)) return "idle";
  if (s.status == null || ["working", "running"].includes(s.status)) return s.activityState === "needs_attention" || s.activity?.state === "needs_attention" ? "blocked" : "working";
  return null;
}

/** @typedef {{ session: string | null, found: Found[], groupPids?: Set<number>, stamp?: number }} PiReport */
/** May this report select this process? Times are from the machine being inspected.
 * @param {any} said @param {string} terminal @param {number} pid @param {number | null} born @param {number} [now] */
export function matchesPi(said, terminal, pid, born, now) {
  const stamp = said?.updatedAt ?? said?.at;
  if (said?.v !== 1 || said.terminal !== terminal || said.pid !== pid) return false;
  if (born === null && stamp == null) return true;
  return safe(stamp) && (born === null || stamp >= born - 999) && (!now || stamp <= now + 999);
}
/** What Pi's file says. Null when it can't be read: that isn't "none". @param {string} raw @param {{ address: string, terminal: string, pid: number, born: number | null, program: string, now?: number }} o `pid`, `born`: the process that runs there now @returns {PiReport | null} */
export function readPi(raw, { address, terminal, pid, born, program, now }) {
  /** @type {any} */ let said;
  if (raw.length > HUGE) return null;
  try { said = JSON.parse(raw); } catch { return null; }
  // Left by another Pi, one that died or one of another terminal.
  if (!matchesPi(said, terminal, pid, born, now)) return { session: null, found: [] };
  const session = text(said.session), list = (Array.isArray(said.subagents) ? said.subagents : []).slice(0, MOST).filter((/** @type {any} */ s) => text(s?.id) && s.id.length <= 1024 && !/\p{Cc}/u.test(s.id));
  const at = (/** @type {string} */ id) => `pi:${address}:${id}`;
  const live = new Set(), parents = new Map(), duplicates = new Set();
  for (const s of list) {
    if (parents.has(s.id)) duplicates.add(s.id);
    parents.set(s.id, s.parent);
    if (state(s)) live.add(s.id);
  }
  // Resolve only through omitted links, before deduplicating the surviving aliases.
  const parentOf = (/** @type {string} */ id) => {
    const seen = new Set([id]);
    for (let up = parents.get(id); up && !seen.has(up); up = parents.get(up)) {
      if (live.has(up)) return at(up);
      seen.add(up);
    }
    return address;
  };
  // Technical groups are left out of subagents by the extension; their runners are listed
  // here instead. Validated, and kept apart so such a process is never told as an agent.
  const groupPids = new Set((Array.isArray(said.groupPids) ? said.groupPids : []).slice(0, MOST).filter((/** @type {number} */ n) => safe(n) && n !== pid));
  const told = once(list.flatMap(/** @returns {Found | Found[]} */ (/** @type {any} */ s) => {
    const status = state(s);
    if (!status) return [];
    const role = oneLine(s.type) || null, output = pathOf(s.output, ".output"), startedAt = s.stop?.startedAt;
    const slot = session && ID.test(session) && ID.test(s.id) && !s.parent && !duplicates.has(s.id) && typeof s.stop?.channel === "string" && TOKEN.test(s.stop.channel) && safe(startedAt) && output?.endsWith(`/${session}/tasks/${s.id}.output`);
    return /** @type {Found} */ ({ id: at(s.id), root: address, parent: parentOf(s.id), name: oneLine(s.title) || oneLine(s.label) || oneLine(s.name) || role, role, program,
      status, since: safe(startedAt) ? startedAt : null, file: pathOf(s.file, ".jsonl"), output,
      ...(safe(s.runnerPid) && s.runnerPid !== pid && { runner: s.runnerPid }), ...(slot && { slot: { channel: s.stop.channel, startedAt, session, sid: s.id } }) });
  }));
  return { session, groupPids, found: told, stamp: said.updatedAt ?? said.at };
}

/* ---------- to stop one ---------- */

/** ms the order is good for; ms its answer is waited for. */
const FRESH = 4000, WAIT = 8500;

/** The mailbox: Pi leaves a word in it, that the order must repeat. @param {string} path */
async function slotAt(path) {
  const raw = await readTextFile(path).catch(/** @returns {null} */ () => null);
  if (!raw || raw.length > 256) return null;
  try { const said = JSON.parse(raw); return typeof said?.nonce === "string" && TOKEN.test(said.nonce) && said.address === undefined ? { nonce: said.nonce, reply: said.reply, result: said.result, raw } : null; } catch { return null; }
}
/** Thirty-two letters drawn at random, and the mark of an order. */
const RANDOM = "od -An -N16 -tx1 /dev/urandom | tr -d ' \\n'", MARK = `if command -v sha256sum >/dev/null; then printf %s "$1" | sha256sum; else printf %s "$1" | shasum -a 256; fi`;

/** Asks Pi to end one, and waits for it to say so. "" once done, else why not. @param {import("./kids.js").Kid} kid @param {(ms: number) => Promise<unknown>} sleep @param {() => number} [now] */
export async function stopInPi({ source }, sleep, now = Date.now) {
  const { channel, startedAt, session, sid, terminal, output } = source, start = now(), no = "Pi doesn’t offer to stop it now.";
  if (![terminal, session, sid].every(x => typeof x === "string" && ID.test(x)) || typeof channel !== "string" || !TOKEN.test(channel)) return no;
  // As it stands now, not as it was when the row was drawn.
  const base = `${home()}/${DIR}`, raw = await readTextFile(`${base}/${terminal}.json`).catch(/** @returns {null} */ () => null);
  /** @type {any} */ let said = null;
  try { said = JSON.parse(raw ?? "null"); } catch { /* being written */ }
  const same = (Array.isArray(said?.subagents) ? said.subagents : []).filter((/** @type {any} */ s) => s?.id === sid), one = same[0];
  if (said?.v !== 1 || said.terminal !== terminal || said.session !== session || same.length !== 1 || !state(one) || one.parent || one.output !== output || one.stop?.channel !== channel || one.stop?.startedAt !== startedAt) return no;
  const path = `${base}/.stop-${channel}/request`, slot = await slotAt(path), requestId = (await exec("sh", ["-c", RANDOM], { timeout: 2000 })).stdout.trim();
  if (!slot || !TOKEN.test(requestId)) return no;
  const order = JSON.stringify({ nonce: slot.nonce, requestId, session, address: `pi:${terminal}:${sid}`, startedAt, at: now() });
  const mark = (await exec("sh", ["-c", MARK, "sh", order], { timeout: 2000 })).stdout.slice(0, 64);
  if (now() - start > FRESH || !/^[a-f0-9]{64}$/.test(mark)) return no;
  // Only if nobody else wrote there first.
  try { await writeTextFile(path, order, slot.raw); } catch { return no; }
  while (now() - start < WAIT) {
    await sleep(400);
    const answer = await slotAt(path);
    if (answer?.reply === mark) return answer.result === "settled" ? "" : answer.result === "rejected" ? "Pi refused to stop it." : "Pi didn’t say that it stopped.";
  }
  return "Pi didn’t answer.";
}
