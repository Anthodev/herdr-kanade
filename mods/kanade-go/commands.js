// What can be done from "Go to": Herdr's commands and kanade's own, every setting, the mods of the right column.
import { focused, run, shared, spaces } from "herdr";
import { shortcut } from "./keys.js";
import { MODS, faceOf, isOn, modsOn } from "./mods.js";
import { OPTIONS, SECTIONS, option, said } from "./options.js";
import { lowNow, newsOf, setRight, withPage } from "./right.js";
import { entry } from "./sources.js";
import { readUpdate } from "./update-state.js";

/** @typedef {import("./sources.js").Entry} Entry */
/** `action`: as in keys.json, for its shortcut and what it runs. `id`: absent, the command can always be given. @type {[icon: string, name: string, action: string, id?: string][]} */
const COMMANDS = [["bot", "Next agent", "agent.next"], ["plus", "New tab", "tab.new"], ["columns-2", "Split right", "pane.split:right"], ["rows-2", "Split down", "pane.split:down"], ["maximize-2", "Fill the space", "pane.zoom"],
  ["panel-left", "Fold the column", "kanade-core.fold"], ["panel-right", "Files and sessions", "kanade-core.right"], ["terminal", "Quick terminal", "kanade-quick.toggle", "quick"], ["folder-plus", "New space", "space.new"],
  ["sliders-horizontal", "Layout settings", "kanade-core.settings"], ["eye-off", "Hide or show the names", "kanade-core.hide-names"], ["undo-2", "Undo", "kanade-core.undo", "undo"], ["rows-2", "Even the two halves", "kanade-core.reset-split", "halves"],
  ["download", "Look for updates", "kanade-update.check"], ["wrench", "Repair the layout", "kanade-core.repair"]];
/** The settings chosen elsewhere than in the options. @type {Record<string, [icon: string, name: string]>} */
const OTHERS = { theme: ["palette", "Theme"], "font:ui": ["type", "Interface font"], "font:mono": ["type", "Terminal font"] };
const onOff = (/** @type {boolean} */ on) => on ? "On" : "Off";
/** As long as kanade-core takes back what was done. */
const UNDO_MS = 600_000;

/** @returns {Entry[]} */
export function commandEntries() {
  const space = focused()?.space ?? "", last = /** @type {any} */ (shared("kanade.undo")), undo = last?.v === 1 && Date.now() - last.at < UNDO_MS && typeof last.name === "string" ? last.name : "";
  const can = (/** @type {string | undefined} */ id) => !id || (id === "undo" ? Boolean(undo) : id === "halves" ? Boolean(lowNow(space)) : isOn(id));
  return COMMANDS.filter(([, , , id]) => can(id)).map(([icon, name, action, id]) => {
    const [command, direction] = action.split(":");
    return entry({ key: `c-${action}`, kind: "command", icon, name, detail: (id === "undo" && undo) || shortcut(action) || "command", act: () => { run(command, direction ? { direction } : {}); } });
  });
}

/** A line for each setting, that opens its section. @returns {Entry[]} */
export function settingEntries() {
  const updates = entry({ key: "o-updates", kind: "setting", icon: "bell", name: "Updates", detail: readUpdate(shared("kanade.update")).text, act: () => { run("kanade-core.settings-updates"); } });
  return [...Object.entries(SECTIONS).flatMap(([id, section]) => section.keys.map(key => {
    const mod = key.startsWith("mod:") ? key.slice(4) : "", own = Object.hasOwn(OPTIONS, key) ? /** @type {import("./options.js").OptionKey} */ (key) : null;
    const [icon, name] = mod ? [MODS[mod].icon, MODS[mod].name] : own ? [OPTIONS[own].icon, OPTIONS[own].label] : OTHERS[key], value = mod ? onOff(isOn(mod)) : own ? said(own, option(own)) : "";
    return entry({ key: `o-${key}`, kind: "setting", icon, name, detail: [section.name, value].filter(Boolean).join(": "), act: () => { run(`kanade-core.settings-${id}`); } });
  })), updates];
}

/** The mods that are on. @returns {Entry[]} */
export const modEntries = () => modsOn().map(id => {
  const { name, icon } = faceOf(id);
  return entry({ key: `m-${id}`, kind: "mod", icon, name: `Show ${name}`, detail: newsOf(id).text ?? "", act: () => { setRight(withPage(focused()?.space ?? spaces().find(s => s.active)?.id ?? "", id)); } });
});
