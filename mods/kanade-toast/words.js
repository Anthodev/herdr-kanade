// What a notification says and where a press on it leads. Pure: the names of the moment come in as `world`.
//
// The masking of names (known, masker, the agent's own sentence) and the login command are a modified copy of `names.js` from
// Herdr Power Tools (packages/hide-names/mods/toast-names, https://github.com/stefanoginella/herdr-powertools at 4201bca,
// Copyright 2026 Stefano Ginella, Apache-2.0). Changed: shorter, on lib/names.js, a place that is gone is masked word by word.
import { agentStatus, kinOf } from "./kin.js";
import { branch, label, machine, path, project } from "./names.js";

/** @typedef {{ title?: unknown, body?: unknown, level?: unknown, icon?: unknown, action?: { name?: string, args?: Record<string, any> } | null }} Note */
/** @typedef {{ spaces: import("herdr").SpaceInfo[], panes: import("herdr").PaneInfo[], agents: import("herdr").AgentInfo[], terminals: Record<string, any>[], machines: { name: string | null }[], home: string, quick: boolean, kidSnapshot?: typeof import("./kids.js").kidSnapshot }} World `quick`: kanade-quick is on */
/** `word`: what a press does, "" when nothing. `copy`: it puts that in the clipboard. `event` and `workspace`: the middle and bottom lines when a terminal or tool is the known source, "" otherwise — then `title` and `body` are the whole notification, as before. @typedef {{ title: string, body: string, event: string, workspace: string, state: import("./bar.js").State | null, icon: import("./icon.js").Glyph, word: string, run: { name: string, args: Record<string, any> } | null, copy: string | null, say: string }} Told */

/** Herdr's own sentence, "Pi needs you", over "<space> / <tab>". */
const AGENT = /^(.+) (needs you|finished)$/;
/** "<machine> needs login; run hc machine login <machine>": twice the same name, and nothing else rides along. */
const LOGIN = /^([A-Za-z0-9][A-Za-z0-9._-]{0,252}) needs login; run hc machine login \1$/;
const LONG = 600;
/** The mark: the shapes of DESIGN.md, the wide one only for who waits for an answer. @type {Record<string, import("./bar.js").State>} */
const STATE = { error: "late", warning: "today", success: "done" };
/** @type {Record<string, string>} */
const ICON = { error: "circle-alert", warning: "triangle-alert", success: "circle-check", info: "bell" };
/** By the mod that is called. @type {Record<string, string>} */
const OF = { "kanade-update": "download" };
/** The event of an agent, in the person's words. @type {Record<string, string>} */
const EVENT = { "needs you": "Input required", finished: "Task completed" };
/** By the end of the command; else "Open". @type {Record<string, string>} */
const WORD = { undo: "Undo", repair: "Repair", focus: "Show", select: "Show", open: "Show", notes: "Show", peek: "Show", show: "Show" };

/** One line of words: no escape sequence, no control character, nothing that turns the text around. @param {unknown} raw */
export function plain(raw) {
  const text = typeof raw === "string" ? raw : raw === null || raw === undefined ? "" : String(raw);
  const bare = text.slice(0, 4 * LONG).replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b\[[0-?]*[ -/]*[@-~]|\x1b./g, "").replace(/\s+/g, " ").replace(/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/ {2,}/g, " ").trim();
  const chars = [...bare];
  return chars.length > LONG ? `${chars.slice(0, LONG - 1).join("")}…` : bare;
}

const CHAR = "\\p{L}\\p{N}_", escape = (/** @type {string} */ text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const programOf = (/** @type {string} */ tab, /** @type {World} */ { panes }) => (panes.find(p => p.tab === tab && p.program?.agent) ?? panes.find(p => p.tab === tab))?.program?.name;

/** Every real name on screen, in lower case, with the made-up one it has elsewhere. @param {World} world @returns {Map<string, string>} */
export function known(world) {
  /** @type {Map<string, string>} */ const map = new Map();
  const add = (/** @type {string | null | undefined} */ real, /** @type {(name: string) => string} */ fake) => {
    const name = plain(real), other = name.length < 2 ? name : fake(name);
    if (other !== name && !map.has(name.toLowerCase())) map.set(name.toLowerCase(), other);
  };
  const { spaces, panes, terminals, machines } = world;
  for (const s of spaces) add(s.name, project);
  for (const m of [...machines.map(m => m.name), ...spaces.map(s => s.machine)]) add(m, machine);
  for (const { branch: name } of [...spaces, ...panes]) add(name, branch);
  for (const s of spaces) for (const tab of s.tabs) add(tab.name, name => label(name, programOf(tab.id, world)));
  for (const t of [...panes, ...terminals]) add(t.name, name => label(name, t.program?.name));
  return map;
}

/** Gives any text back without a real name in it: whole words only, and folders after the person's own. @param {World} world @returns {(text: string) => string} */
export function masker(world) {
  const map = known(world), reals = [...map.keys()].sort((a, b) => b.length - a.length), home = world.home.replace(/\/+$/, "");
  const names = reals.length ? new RegExp(`(^|[^${CHAR}])(${reals.map(escape).join("|")})(?![${CHAR}])`, "giu") : null;
  const folders = home.length > 1 ? new RegExp(`${escape(home)}(?:/[^\\s'"\`:;,()<>]*)?(?![${CHAR}.-])`, "gu") : null;
  return text => {
    const short = folders ? text.replace(folders, folder => path(folder, home)) : text;
    return names ? short.replace(names, (_all, before, name) => before + (map.get(name.toLowerCase()) ?? name)) : short;
  };
}

/** The workspace a terminal sits in, by its pane's space; else a known space named first in the body. An agent's body is Herdr's "<space> / <tab>", so its first words may be trusted (`trustBody`); another notification's body is its own text, trusted only when it names a known space. Never a branch, never a tab. @param {World} world @param {Record<string, any> | null} pane @param {string} body @param {boolean} trustBody */
function workspaceOf(world, pane, body, trustBody) {
  const space = pane ? world.spaces.find(sp => sp.tabs.some(t => t.id === pane.tab)) : null;
  if (space?.name) return space.name;
  const first = String(body ?? "").split(" / ")[0]?.trim() ?? "";
  return first && (trustBody || world.spaces.some(sp => plain(sp.name) === first)) ? first : "";
}

/** "<space> / <tab>" exactly as the world has it, or the workspace alone: a body that only says where. @param {string} text @param {World} world @param {string} workspace */
function knownPlace(text, world, workspace) {
  return Boolean(text) && (text === plain(workspace) || world.spaces.some(sp => sp.tabs.some(t => text === plain(`${sp.name} / ${t.name}`))));
}

/** The terminal or pane a press would show, and the program it runs — the reliable source of a notification, when there is one. Only an action that shows or focuses its target can make that target the sender: Undo, kill and the like stay generic however they are aimed, and a target that is gone names nobody. A known terminal whose program is a shell, or absent, is a plain terminal — still a source. @param {World} world @param {Note["action"]} action @param {{ name: string, args: Record<string, any> } | null} act @returns {{ program: Record<string, any> | null, pane: Record<string, any> | null, terminal: Record<string, any> | null } | null} */
function sourceOf(world, action, act) {
  const name = act?.name ?? "", args = action?.args ?? {};
  const named = name.startsWith("kanade-quick.peek:") ? name.slice("kanade-quick.peek:".length) : "";
  if (!named && !["agent.focus", "pane.focus", "terminal.peek", "terminal.show"].includes(name)) return null;
  const address = named || (typeof args.terminal === "string" ? args.terminal : "");
  // For terminal.show the pane is the destination, not the sender.
  let pane = null;
  if (address) pane = world.panes.find(p => p.terminal === address) ?? null;
  else if (name === "pane.focus" && typeof args.pane === "string") pane = world.panes.find(p => p.pane === args.pane) ?? null;
  const terminal = (address ? world.terminals.find(t => t.address === address) : undefined) ?? (pane?.terminal ? world.terminals.find(t => t.address === pane.terminal) : undefined) ?? null;
  return terminal || pane?.terminal ? { program: pane?.program ?? terminal?.program ?? null, pane, terminal } : null;
}

/** A terminal still there to be shown or answered: it is in the list, and unfinished ones only where answering is the point. @param {World} world @param {unknown} address @param {boolean} live */
const terminalThere = ({ panes = [], terminals = [] }, address, live) => typeof address === "string" && !!address && (panes.some(p => p.terminal === address) || terminals.some(t => t.address === address && (!live || t.state !== "finished")));
/** A pane still there, by its pane id or by the terminal it shows. @param {World} world @param {Record<string, any>} args */
const paneThere = (world, args) => (typeof args.pane === "string" && (world.panes ?? []).some(p => p.pane === args.pane)) || terminalThere(world, args.terminal, true) || (args.pane === undefined && args.terminal === undefined);
/** A tab id works across spaces, but an index skips settled tabs and stays in the shown space. Agent order belongs to Herdr; only its length matters. @param {World} world @param {Record<string, any>} args @param {"tab" | "space" | "agent"} what */
function selectThere(world, args, what) {
  const spaces = world.spaces ?? [];
  if (what !== "agent" && typeof args.id === "string") return what === "tab" ? spaces.some(s => (s.tabs ?? []).some(t => t.id === args.id)) : spaces.some(s => s.id === args.id);
  if (!Number.isInteger(args.index) || args.index < 1) return false;
  if (what === "agent") return args.index <= (world.agents ?? []).length;
  if (what === "space") return args.index <= spaces.length;
  return args.index <= (spaces.find(s => s.active)?.tabs ?? []).filter(t => !t.settled).length;
}
/** The shell can be back at the same address before the notification closes. @param {World} world @param {Record<string, any>} args */
function focusAgent(world, args) {
  const { terminal } = args;
  if (typeof terminal !== "string" || !terminal) return null;
  const pane = world.panes.find(p => p.terminal === terminal), term = world.terminals.find(t => t.address === terminal);
  if (term?.state === "finished" || term?.program?.shell || pane?.program?.shell) return null;
  if (!(term?.status || term?.report?.state || pane?.status || (term?.program ?? pane?.program)?.agent)) return null;
  if (pane) return { name: "agent.focus", args };
  return world.quick ? { name: `kanade-quick.peek:${terminal}`, args: {} } : { name: "terminal.peek", args: { terminal } };
}
/** What a press runs: an agent without a pane is answered in its window, and what is gone leads nowhere. A navigation action is kept only while its named target is still there — a pane, a tab, a space, a terminal, an agent to answer; anything else is kept as posted. Checked at the drawing and re-checked at the press (main.js), so a target that dies in between runs nothing. @param {Note["action"]} action @param {World} world @returns {{ name: string, args: Record<string, any> } | null} */
export function leads(action, world) {
  if (!action?.name) return null;
  const args = action.args ?? {}, keep = { name: action.name, args };
  const named = action.name.startsWith("kanade-quick.peek:") ? action.name.slice("kanade-quick.peek:".length) : null;
  if (named !== null) return terminalThere(world, named, true) ? keep : null;
  if (action.name === "agent.focus") return focusAgent(world, args);
  if (action.name === "agent.select") return selectThere(world, args, "agent") ? keep : null;
  if (action.name === "pane.focus") return paneThere(world, args) ? keep : null;
  if (action.name === "tab.select") return selectThere(world, args, "tab") ? keep : null;
  if (action.name === "space.select") return selectThere(world, args, "space") ? keep : null;
  if (action.name === "terminal.peek") return terminalThere(world, args.terminal, false) ? keep : null;
  if (action.name === "terminal.show") return (args.terminal === undefined || terminalThere(world, args.terminal, false)) && (args.pane === undefined || (world.panes ?? []).some(p => p.pane === args.pane)) ? keep : null;
  return keep;
}

/** @param {string | null | undefined} status */
const busy = status => status === "working" || agentStatus(status) === "blocked";

/** nicobailon's OSC 7501 uses the first 12 undashed run characters and a sibling record per workflow key.
 * Don't guess hashed keys, foreground calls, or another provider's ids. @param {import("./kids.js").Kid} kid */
function oscKey(kid) {
  const prefix = `pi:${kid.root}:v1:`;
  if (!kid.id.startsWith(prefix)) return null;
  const match = /^([A-Za-z0-9_-]+)(?:\/([A-Za-z0-9_+-]{1,19}))?$/.exec(kid.id.slice(prefix.length));
  if (!match) return null;
  const run = match[1].replace(/-/g, "").slice(0, 12);
  if (!run) return null;
  return `${kid.root}:subagents/${run}${match[2] ? "." + match[2] : ""}`;
}

/** @param {Record<string, any>} terminal @param {Set<string>} done */
function busyRecords(terminal, done) {
  const records = terminal.records ?? terminal.report?.records;
  if (!records || typeof records !== "object") return false;
  for (const [id, record] of Object.entries(records)) {
    if (record?.app !== "pi-subagents") continue;
    // In this protocol error means failed, not waiting for input.
    if (record.state !== "error" && busy(record.state)) return true;
    if (record.state === "done") done.add(`${terminal.address}:${id}`);
  }
  return false;
}

/** Pi can report idle while a record, a native descendant or a kid without a terminal still works or waits. Finished terminals may link a live child to this pane. @param {Record<string, any> | null | undefined} target @param {World} world */
function piBusy(target, world) {
  if (!target || !(target.report?.app === "pi" || target.app === "pi" || target.program?.key === "pi")) return false;
  const done = new Set();
  if (busyRecords(target, done)) return true;
  const roots = new Set([target.address]);
  for (const pane of world.panes) if (pane.terminal) roots.add(pane.terminal);
  const { live, owner } = kinOf(world.terminals, roots);
  for (const child of live.values()) {
    if (child.address === target.address || owner.get(child.address) !== target.address) continue;
    if (busy(child.status ?? child.report?.state) || busyRecords(child, done)) return true;
  }
  if (target.state !== "live" || !world.kidSnapshot) return false;
  return busyKids(world.kidSnapshot(world.terminals), owner, target.address, done);
}

/** The poll may trail OSC. A shortened id can supersede only one kid, even if its namesake is idle.
 * @param {ReturnType<typeof import("./kids.js").kidSnapshot>} snapshot @param {Map<string, string>} owner @param {string} root @param {Set<string>} done */
function busyKids({ kids, blocked }, owner, root, done) {
  for (const address of blocked.keys()) if (owner.get(address) === root) return true;
  /** @type {Map<string, boolean>} */ const claimed = new Map();
  for (const kid of kids) {
    if (owner.get(kid.root) !== root) continue;
    const active = busy(kid.status), key = done.size ? oscKey(kid) : null;
    if (!key || !done.has(key)) {
      if (active) return true;
      continue;
    }
    if (claimed.has(key) && (active || claimed.get(key))) return true;
    claimed.set(key, active);
  }
  return false;
}

/** @param {Note} note @param {World} world @param {boolean} hide names are hidden @returns {Told | null} null: a sub-agent's finish, or Pi's between two, which is said nowhere */
export function tell(note, world, hide) {
  const level = String(note.level ?? "info"), action = note.action ?? null, alert = action?.name === "agent.focus" ? AGENT.exec(plain(note.title)) : null, target = alert && world.terminals.find(t => t.address === action?.args?.terminal);
  // A sub-agent is known by its terminal's parent, never by its name: its finish is not said, its need is.
  // An error is never held back: a failed finish is said even of a sub-agent, even between two of Pi's.
  if (level !== "error" && alert?.[2] === "finished" && (target?.parent || piBusy(target, world))) return null;
  const mask = hide ? masker(world) : (/** @type {string} */ text) => text, login = LOGIN.exec(plain(note.body))?.[1];
  let title = plain(note.title), body = plain(note.body), act = leads(action, world), copy = null;
  const command = (act?.name.split(":", 1)[0] ?? "").split("."), verb = command.at(-1) ?? "";
  let word = act ? alert ? "Show" : WORD[verb] ?? "Open" : "";
  // Said once, at its place.
  if (word && body === word) body = "";
  let event = "", workspace = "", source = null;
  if (login) {
    const name = hide ? machine(login) : login, swap = (/** @type {string} */ text) => hide ? text.split(login).join(name) : text;
    [title, body, word, act, copy] = [mask(swap(title)), `hc machine login ${name}`, "Copy", null, `hc machine login ${login}`];
  } else if (alert) {
    const pane = target?.address ? world.panes.find(p => p.terminal === target.address) ?? null : null;
    title = hide ? target && !target.program?.shell ? label(alert[1], target.program?.name, target.app) : "An agent" : alert[1];
    if (hide && mask(title) !== title) title = "An agent";
    event = level === "error" && alert[2] === "finished" ? "Task failed" : EVENT[alert[2]] ?? "";
    const raw = workspaceOf(world, pane, body, true);
    workspace = hide ? project(raw) : plain(raw);
    body = "";
    source = target?.program ?? pane?.program ?? null;
  } else {
    const found = sourceOf(world, action, act);
    if (found) {
      const raw = workspaceOf(world, found.pane, body, false);
      const programName = plain(found.program?.name);
      const message = knownPlace(body, world, raw) ? "" : mask(body);
      event = message && title === programName ? message : [mask(title), message].filter(Boolean).join(": ");
      // A shell, no program, or a program whose name is itself a name to hide: a plain terminal, headed Terminal with the terminal icon — never the raw sensitive word.
      const plainTerminal = !programName || found.program?.shell || (hide && mask(programName) !== programName);
      title = plainTerminal ? "Terminal" : programName; workspace = hide ? project(raw) : plain(raw); body = ""; source = plainTerminal ? "terminal" : found.program;
    } else { title = mask(title); body = mask(body); }
  }
  if (!title) [title, body] = [body || (level === "error" ? "Something went wrong" : "Notification"), ""];
  const state = alert ? alert[2] === "needs you" ? "blocked" : level === "error" ? "late" : "done" : STATE[level] ?? null;
  const icon = source ?? (typeof note.icon === "string" && note.icon ? note.icon : target?.program ?? (login ? "log-in" : verb === "undo" ? "rotate-ccw" : OF[command[0]] ?? ICON[level] ?? ICON.info));
  const sourced = Boolean(event || workspace || source);
  return { title, body, event, workspace, state, icon, word, run: act, copy, say: [level === "error" && "Error", level === "warning" && "Warning", title, sourced ? event : body, workspace, word].filter(Boolean).join(", ") };
}
