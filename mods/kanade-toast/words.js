// What a notification says and where a press on it leads. Pure: the names of the moment come in as `world`.
//
// The masking of names (known, masker, the agent's own sentence) and the login command are a modified copy of `names.js` from
// Herdr Power Tools (packages/hide-names/mods/toast-names, https://github.com/stefanoginella/herdr-powertools at 4201bca,
// Copyright 2026 Stefano Ginella, Apache-2.0). Changed: shorter, on lib/names.js, a place that is gone is masked word by word.
import { branch, label, machine, path, project } from "./names.js";

/** @typedef {{ title?: unknown, body?: unknown, level?: unknown, icon?: unknown, action?: { name?: string, args?: Record<string, any> } | null }} Note */
/** @typedef {{ spaces: import("herdr").SpaceInfo[], panes: import("herdr").PaneInfo[], terminals: Record<string, any>[], machines: { name: string | null }[], home: string, quick: boolean }} World `quick`: kanade-quick is on */
/** `word`: what a press does, "" when nothing. `copy`: it puts that in the clipboard. @typedef {{ title: string, body: string, state: import("./bar.js").State | null, icon: import("./icon.js").Glyph, word: string, run: { name: string, args: Record<string, any> } | null, copy: string | null, say: string }} Told */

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
/** By the end of the command; else "Open". @type {Record<string, string>} */
const WORD = { undo: "Undo", repair: "Repair", focus: "Show", select: "Show", open: "Show", notes: "Show" };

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
    const name = String(real ?? "").trim(), other = name.length < 2 ? name : fake(name);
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

/** "<space> / <tab>" as the left column says them. @param {string} body @param {World} world */
function placeOf(body, world) {
  for (const space of world.spaces) for (const tab of space.tabs) if (body === `${space.name} / ${tab.name}`) return `${project(space.name)} / ${label(tab.name, programOf(tab.id, world))}`;
  const [space, tab, ...rest] = body.split(" / ");
  return !tab ? project(space) : rest.length ? "…" : `${project(space)} / ${label(tab)}`;
}

/** What a press runs: an agent without a pane is answered in its window, and what is gone leads nowhere. @param {Note["action"]} action @param {World} world */
function leads(action, { panes, terminals, quick }) {
  if (!action?.name) return null;
  const args = action.args ?? {}, { terminal } = args;
  if (action.name !== "agent.focus" || panes.some(p => p.terminal === terminal)) return { name: action.name, args };
  if (!terminals.some(t => t.address === terminal && t.state !== "finished")) return null;
  return quick ? { name: `kanade-quick.peek:${terminal}`, args: {} } : { name: "terminal.peek", args: { terminal } };
}

/** Pi at rest between sub-agents: its own report is idle while a `pi-subagents` record of this same terminal still works or waits. Finished records stay behind, so a done one alone never holds a finish back. @param {Record<string, any> | null | undefined} target */
function piBusy(target) {
  if (!target || !(target.report?.app === "pi" || target.app === "pi" || target.program?.key === "pi")) return false;
  const records = target.records ?? target.report?.records;
  return !!records && typeof records === "object" && Object.values(records).some(record => record?.app === "pi-subagents" && (record.state === "working" || record.state === "blocked"));
}

/** @param {Note} note @param {World} world @param {boolean} hide names are hidden @returns {Told | null} null: a sub-agent's finish, or Pi's between two, which is said nowhere */
export function tell(note, world, hide) {
  const level = String(note.level ?? "info"), action = note.action ?? null, alert = action?.name === "agent.focus" ? AGENT.exec(plain(note.title)) : null, target = alert && world.terminals.find(t => t.address === action?.args?.terminal);
  // A sub-agent is known by its terminal's parent, never by its name: its finish is not said, its need is. Pi between sub-agents is the exception that looks at the terminal's own records.
  if (alert?.[2] === "finished" && (target?.parent || piBusy(target))) return null;
  const mask = hide ? masker(world) : (/** @type {string} */ text) => text, login = LOGIN.exec(plain(note.body))?.[1];
  let title = plain(note.title), body = plain(note.body), act = leads(action, world), copy = null;
  const command = (act?.name.split(":", 1)[0] ?? "").split("."), verb = command.at(-1) ?? "";
  let word = act ? alert ? "Show" : WORD[verb] ?? "Open" : "";
  // Said once, at its place.
  if (word && body === word) body = "";
  if (login) {
    const name = hide ? machine(login) : login, swap = (/** @type {string} */ text) => hide ? text.split(login).join(name) : text;
    [title, body, word, act, copy] = [mask(swap(title)), `hc machine login ${name}`, "Copy", null, `hc machine login ${login}`];
  } else if (hide && alert) { title = `${target && !target.program?.shell ? label(alert[1], target.program?.name, target.app) : "An agent"} ${alert[2]}`; body = body && placeOf(body, world); }
  else { title = mask(title); body = mask(body); }
  if (!title) [title, body] = [body || (level === "error" ? "Something went wrong" : "Notification"), ""];
  const state = alert ? alert[2] === "needs you" ? "blocked" : "done" : STATE[level] ?? null;
  const icon = typeof note.icon === "string" && note.icon ? note.icon : target?.program ?? (login ? "log-in" : verb === "undo" ? "rotate-ccw" : OF[command[0]] ?? ICON[level] ?? ICON.info);
  return { title, body, state, icon, word, run: act, copy, say: [level === "error" && !alert && "Error", level === "warning" && "Warning", title, body, word].filter(Boolean).join(", ") };
}
