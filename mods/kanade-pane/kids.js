// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The sub-agents that have no terminal: Pi's in its own process, Claude Code's tasks. kanade-subagent finds them and
// publishes them; kanade-side lists them with the others, under their parent's tab. Each can be written without the other.
//
// shared "kanade.kids" = { v: 1, kids: Kid[], blocked?: Block[] }, parents before their children, written only when something changed.
// It outlives Herdr: a kid whose `root` is no longer a live terminal is not to be shown, and liveKids() sees to it.
// shared "kanade.kids.ask" = { id, act: "stop", at, launch }: what someone asks of kanade-subagent.
import { openOverlay, run, setShared, shared } from "herdr";
import { isOn } from "./mods.js";

export const KEY = "kanade.kids", ASK = "kanade.kids.ask";
/** The mod that finds them, and shows one's conversation. */
export const MOD = "kanade-subagent";
/** A request older than that was meant for a mod that wasn't there. */
const ASK_MS = 10_000;

/**
 * @typedef {object} Kid
 * @property {string} id stable for as long as it lives, unique, never a terminal's address: "claude:t7:ab12"
 * @property {string} root the terminal it lives in, as agents() names it (`machine/t7` elsewhere)
 * @property {string} parent `root`, or the id of another kid
 * @property {string} name what it was asked, in a few words @property {string | null} type its kind ("scout"), for the detail
 * @property {"working" | "blocked" | "done" | "idle"} status @property {number | null} since when that began, in ms since the epoch
 * @property {string} program key of Herdr's program table ("claude", "pi"), for its icon
 * @property {("read" | "stop")[]} can what may be done to it
 * @property {Record<string, string | number | null>} source where kanade-subagent reads it (file, pid…): nobody else's business
 */

const STATUS = new Set(["working", "blocked", "done", "idle"]);
const text = (/** @type {unknown} */ value) => typeof value === "string" && value ? value : null;

/** What is published, whatever is in there. @param {unknown} [raw] @returns {Kid[]} */
export function readKids(raw = shared(KEY)) {
  const list = /** @type {any} */ (raw)?.v === 1 && Array.isArray(/** @type {any} */ (raw).kids) ? /** @type {any} */ (raw).kids : [], seen = new Map();
  /** @type {Kid[]} */ const kids = [];
  for (const kid of list) {
    const id = text(kid?.id), root = text(kid?.root);
    if (!id || !root || seen.has(id) || !STATUS.has(kid.status)) continue;
    seen.set(id, root);
    kids.push({
      id, root, parent: seen.get(kid.parent) === root && kid.parent !== id ? kid.parent : root, name: text(kid.name) ?? "Sub-agent", type: text(kid.type), status: kid.status,
      since: Number.isFinite(kid.since) ? kid.since : null, program: text(kid.program) ?? "agent",
      can: Array.isArray(kid.can) ? kid.can.filter((/** @type {unknown} */ act) => act === "read" || (act === "stop" && !root.includes("/") && typeof kid.source?.channel === "string" && /^[a-f0-9]{32}$/.test(kid.source.channel) && Number.isSafeInteger(kid.source.startedAt))) : [], source: kid.source && typeof kid.source === "object" ? kid.source : {},
    });
  }
  return kids;
}

/** Those whose terminal is still there. @param {Iterable<string>} addresses of agents() or terminals() @param {Kid[]} [kids] */
export function liveKids(addresses, kids = readKids()) {
  const there = new Set(addresses);
  return kids.filter(kid => there.has(kid.root));
}
/** All those of a terminal, however deep. @param {string} root @param {Kid[]} [kids] */
export const kidsOf = (root, kids = readKids()) => kids.filter(kid => kid.root === root);
/** Those right under a terminal or another kid. @param {string} parent @param {Kid[]} [kids] */
export const kidsUnder = (parent, kids = readKids()) => kids.filter(kid => kid.parent === parent);

/** A request for input folded into a native terminal, never a second kid.
 * @typedef {{ address: string, root: string, pid: number | null, created?: number | null, since: number }} Block */
/** @param {any} raw @returns {Block[]} */
const blocksOf = raw => raw?.v === 1 && Array.isArray(raw.blocked) ? raw.blocked : [];

/** One read for both sources. A persisted request must not follow a terminal
 * address to another process or survive its publisher.
 * @param {Record<string, any>[]} terminals @param {unknown} [raw] */
export function kidSnapshot(terminals, raw = shared(KEY)) {
  const live = new Map();
  for (const t of terminals) if (t.state === "live") live.set(t.address, t);
  /** @type {Map<string, number>} */ const blocked = new Map();
  for (const b of blocksOf(raw)) {
    if (!text(b?.address) || !text(b.root)) continue;
    const t = live.get(b.address);
    if (!t || !live.has(b.root) || !Number.isFinite(b.since) || (t.foreground?.pid ?? null) !== b.pid || (t.created_ms ?? null) !== (b.created ?? null)) continue;
    blocked.set(b.address, b.since);
  }
  const kids = readKids(raw).filter(kid => live.has(kid.root));
  if (blocked.size) terminals = terminals.map(t => blocked.has(t.address) && t.state === "live" && t.status !== "blocked"
    ? { ...t, status: "blocked", status_ms: blocked.get(t.address) } : t);
  return { terminals, kids, blocked };
}

/** For kanade-subagent alone. @param {Kid[]} kids @param {Block[]} [blocked] */
export function publishKids(kids, blocked = []) {
  const next = readKids({ v: 1, kids }), old = shared(KEY);
  const fields = ["address", "root", "pid", "created", "since"];
  if (JSON.stringify(next) !== JSON.stringify(readKids(old)) || JSON.stringify(blocked, fields) !== JSON.stringify(blocksOf(old), fields)) {
    setShared(KEY, { v: 1, kids: next, ...(blocked.length && { blocked }) });
  }
}

/** Opens a kid's conversation, to read. @param {Kid} kid */
export const openKid = kid => openOverlay({ mod: MOD, kind: "window", key: MOD, frame: "none", width: 0.56, height: 0.72, props: { kid: kid.id } });
/** Opens any sub-agent: its terminal over the rest, to answer it, else its conversation. Herdr's own window when kanade-quick is off. @param {{ address: string | null, kid: Kid | null }} helper */
export function openHelper({ address, kid }) {
  if (kid) openKid(kid); else if (address && isOn("quick")) run(`kanade-quick.peek:${address}`); else if (address) run("terminal.peek", { terminal: address });
}
/** A provider may launch a different run under the same id before the request is taken. @param {Kid} kid */
export const launch = ({ root, source }) => JSON.stringify([root, source.channel, source.session, source.startedAt]);
/** A callback can outlive the row that offered it. @param {Kid} kid */
export const canStopKid = kid => readKids().some(k => k.id === kid.id && k.can.includes("stop") && launch(k) === launch(kid));
/** Asks kanade-subagent to end a kid. @param {Kid} kid */
export const stopKid = kid => setShared(ASK, { id: kid.id, act: "stop", at: Date.now(), launch: launch(kid) });
/** For kanade-subagent: what is asked, once done `setShared(ASK, null)`. @param {unknown} [raw] @param {number} [now] @returns {{ id: string, act: "stop" } | null} */
export function kidAsked(raw = shared(ASK), now = Date.now()) {
  const ask = /** @type {any} */ (raw);
  if (ask?.act !== "stop" || !text(ask.id) || !Number.isFinite(ask.at) || now - ask.at >= ASK_MS || now < ask.at - 1000) return null;
  const kid = readKids().find(k => k.id === ask.id);
  return kid && ask.launch === launch(kid) ? { id: ask.id, act: "stop" } : null;
}
