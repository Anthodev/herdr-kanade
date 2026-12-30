// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Keys that Herdr keeps for itself (Alt+Up, Alt+Down, F2, Tab) but that a list or a panel needs: a binding in the context of the
// list wins over a global one. Herdr forgets them when keys.json changes, so they are put back then.
import { checking, keys, window } from "herdr";

/** The key contexts: a list and what it holds, a text of several lines, a panel of a mod's own (the window keeps Tab for itself). */
export const LIST = "KanadeList", TEXT = "KanadeText", PANEL = "KanadePanel";
export const ACTION = { next: "kanade.next", before: "kanade.before", up: "kanade.up", down: "kanade.down", rename: "kanade.rename", bold: "kanade.bold", code: "kanade.code" };

const BINDINGS = [
  { keystroke: "alt-up", action: ACTION.up, context: LIST }, { keystroke: "alt-down", action: ACTION.down, context: LIST },
  { keystroke: "f2", action: ACTION.rename, context: LIST },
  { keystroke: "tab", action: ACTION.next, context: PANEL }, { keystroke: "shift-tab", action: ACTION.before, context: PANEL },
  { keystroke: "ctrl-b", action: ACTION.bold, context: `${TEXT} > Input` }, { keystroke: "cmd-b", action: ACTION.bold, context: `${TEXT} > Input` },
  { keystroke: "ctrl-e", action: ACTION.code, context: `${TEXT} > Input` }, { keystroke: "cmd-e", action: ACTION.code, context: `${TEXT} > Input` },
];

/** keys.json when they were last put in: the copies of a mod share one keymap. */
let bound = "";
const sign = () => JSON.stringify(keys() ?? []);

/** @returns {string | null} what to name the wait before bindKeys(), null when they are in place */
export function unbound() {
  if (checking()) return null;
  const now = sign();
  if (now === bound) return null;
  let hash = 0;
  for (let i = 0; i < now.length; i++) hash = (hash * 31 + now.charCodeAt(i)) | 0;
  return `keys${hash}`;
}

/** Not from render(). @param {import("gpui-kit").Context} cx */
export function bindKeys(cx) {
  const now = sign();
  if (now === bound) return;
  bound = now;
  cx.bind_keys(BINDINGS);
}

/** @type {Record<string, [other: string, mac: string]>} */
const NAMES = { ctrl: ["Ctrl", "⌃"], alt: ["Alt", "⌥"], shift: ["Shift", "⇧"], cmd: ["Super", "⌘"], fn: ["Fn", "fn"], up: ["↑", "↑"], down: ["↓", "↓"], left: ["←", "←"], right: ["→", "→"],
  pageup: ["Page Up", "⇞"], pagedown: ["Page Down", "⇟"], escape: ["Esc", "⎋"], enter: ["Enter", "↩"], space: ["Space", "Space"], delete: ["Del", "⌦"], backspace: ["Backspace", "⌫"], tab: ["Tab", "⇥"] };

/** A keystroke for people: "Ctrl Shift K", "⌃⇧K". Pure. @param {string} keystroke @param {boolean} [mac] */
export function keyText(keystroke, mac = false) {
  // "-" separates and is a key too: "ctrl--".
  const parts = keystroke.endsWith("-") ? [...keystroke.slice(0, -1).split("-").filter(Boolean), "-"] : keystroke.split("-");
  return parts.map(part => NAMES[part]?.[mac ? 1 : 0] ?? (part.length === 1 || /^f\d+$/.test(part) ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1))).join(mac ? "" : " ");
}

/**
 * The shortcut of an action, as the person has it now, for the end of a menu's row; "" without one.
 * @param {string} action as in keys.json: "tab.new", "pane.split:right", "kanade-core.go" @param {string} [layout] whose own keys count too
 */
export function shortcut(action, layout = "herdr-kanade") {
  const own = `layout:${layout}`, all = keys() ?? [];
  /** @type {Map<string, string>} */ const at = new Map();
  for (const section of ["global", own]) for (const k of all) if (k.section === section) at.set(k.keys, k.action);
  const found = [...at].filter(([, a]) => a === action).map(([k]) => k);
  return found.length ? keyText(found.at(-1) ?? "", window()?.platform === "macos") : "";
}
