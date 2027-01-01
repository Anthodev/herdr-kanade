// The menus of the column. Each is written again whenever it is drawn, from what is there now.
import { run, shared } from "herdr";
import { stateOf } from "./bar.js";
import { shortcut } from "./keys.js";
import { canStopKid, launch } from "./kids.js";
import { isOn } from "./mods.js";
import { names } from "./names.js";
import { option, setOption } from "./options.js";
import { helperName, spaceName, tabName } from "./rows.js";
import { since } from "./time.js";

/** @typedef {import("./column.js").Column} Column @typedef {import("./float.js").MenuSpec} MenuSpec @typedef {import("./float.js").MenuCtx} MenuCtx @typedef {import("./list.js").Item} Item @typedef {import("./row.js").Act} Act */

/** What a row offers under the pointer, in words; what asks for a second press asks for it here too. @param {Column} view @param {MenuCtx} m @param {string} id @param {Act[]} acts @returns {Item[]} */
const inWords = (view, m, id, acts) => acts.map(act => {
  const mark = `${id}/${act.id}`, armed = view.arms.is(mark);
  return { key: act.id, icon: armed ? "check" : act.icon, name: armed && act.sure ? act.sure : act.name, act: cx => { if (!act.sure || view.arms.press(mark, cx)) m.go(act.act)(cx); } };
});

/** Whether there is something to open: a terminal, or a conversation. @param {import("./model.js").Helper} helper */
export const canLook = helper => !helper.kid || helper.kid.can.includes("read");

/** What can be done to a sub-agent. @param {Column} view @param {import("./model.js").Helper} helper @param {import("./model.js").Tab} tab @returns {Act[]} */
export function actsOf(view, helper, tab) {
  const { address, kid } = helper, key = `h-${helper.id}`;
  /** @type {Act[]} */ const acts = address ? [{ id: "keep", icon: "panel-top", name: "Keep as a tab", act: cx => view.keep(address, key, tab, cx) }] : [];
  // Delete and the pointer share a stable List target. Its previous action belongs
  // to the previous drawing, not necessarily to the launch now under that key.
  const target = kid ? launch(kid) : address;
  if (view.list?.arms.is(`${key}/stop`)) {
    const item = view.list.item(key), old = item && "acts" in item && item.acts?.find(a => a.id === "stop");
    if (!old || !("target" in old) || old.target !== target) view.list.arms.drop();
  }
  if (!kid || kid.can.includes("stop")) {
    /** @type {Act & { target: string | null }} */
    const stop = { id: "stop", icon: "circle-stop", name: "Stop", sure: "Press again to stop it", target, act: cx => { if (!kid || canStopKid(kid)) view.stop(helper, cx); } };
    acts.push(stop);
  }
  return acts;
}

/** @param {Column} view @param {MenuCtx} m @param {import("./model.js").Helper} helper @returns {Item} */
const helperRow = (view, m, helper) => ({ key: `h-${helper.id}`, icon: helper.program ?? "bot", name: helperName(helper), state: stateOf(helper.status), detail: since(helper.since), say: `${helperName(helper)}, sub-agent`, act: canLook(helper) ? m.go(cx => view.look(helper, cx)) : undefined });

/** @param {Column} view @param {string} id @returns {MenuSpec} */
export function helperMenu(view, id) {
  view.arms.drop();
  const found = view.helperAt(id);
  return { label: found ? helperName(found.helper) : "Sub-agent", rows: m => {
    const now = view.helperAt(id);
    if (!now) return [];
    const { helper, tab } = now;
    return [canLook(helper) && { key: "look", icon: "eye", name: helper.kid ? "Read it" : "Look at it", act: m.go(cx => view.look(helper, cx)) }, ...inWords(view, m, helper.kid ? `${id}/${launch(helper.kid)}` : id, actsOf(view, helper, tab))];
  } };
}

/** @param {Column} view @param {string} id @returns {MenuSpec} */
export function tabMenu(view, id) {
  view.arms.drop();
  const found = view.tabAt(id);
  return { label: found ? tabName(found.tab) : "Tab", rows: m => {
    const now = view.tabAt(id);
    if (!now) return [];
    const { tab } = now, gap = tab.helpers.length ? 8 : 0;
    return [
      { key: "go", icon: "corner-down-left", name: "Show", act: m.go(cx => view.showTab(tab, cx)) },
      ...tab.helpers.map((helper, i) => ({ ...helperRow(view, m, helper), gap: i ? 0 : 8 })),
      { key: "rename", gap, icon: "pen-line", name: "Rename", detail: "F2", act: m.go(cx => view.rename(`t-${id}`, cx)) },
      ...inWords(view, m, id, [{ id: "close", icon: "x", name: "Close the tab", act: cx => view.closeTab(tab, cx) }]),
    ];
  } };
}

/** @param {Column} view @param {string} id @returns {MenuSpec} */
export function spaceMenu(view, id) {
  view.arms.drop();
  const found = view.spaceAt(id);
  return { label: found ? spaceName(found) : "Space", rows: m => {
    const space = view.spaceAt(id), now = view.iconOf(id);
    if (!space) return [];
    const row = view.list.item(`s-${id}`), badge = row && "badge" in row && row.badge;
    const { rail } = view, choose = (/** @type {import("gpui-kit").Context} */ cx) => view.icons.open(cx, id);
    return [
      ...(rail ? space.tabs.map(tab => /** @type {Item} */ ({ key: `t-${tab.id}`, icon: tab.lead?.program ?? "puzzle", name: tabName(tab), state: tab.all, act: m.go(cx => view.showTab(tab, cx)) })) : []),
      { key: "new", gap: rail ? 8 : 0, icon: "plus", name: "New terminal or agent here…", act: cx => view.openNewFor(id, cx, `s-${id}`) },
      ...(badge ? [{ key: "idle", icon: badge.icon, name: badge.name, detail: "I", act: m.go(badge.act) }] : []),
      // Folded, there is no room to write in.
      !rail && { key: "rename", icon: "pen-line", name: "Rename", detail: "F2", act: m.go(cx => view.rename(`s-${id}`, cx)) },
      { key: "icon", icon: now, name: "Icon…", act: choose, keys: { right: choose } },
      ...(view.world.spaces.length > 1 ? inWords(view, m, id, [{ id: "close", icon: "x", name: "Close the space", sure: `Press again to close ${space.tabs.length > 1 ? `its ${space.tabs.length} tabs` : "it"}`, act: cx => view.closeSpace(space, cx) }]) : []),
    ];
  } };
}

/** @param {Column} view @param {string} machine @returns {MenuSpec} */
export const machineMenu = (view, machine) => ({ label: names("machine", machine), rows: m => {
  // Read again each time it is drawn, and again when a row is pressed: a machine now away, or a space no longer there, is neither offered nor run.
  const ready = () => {
    const entry = view.world.machines.find(x => x.name === machine);
    return entry ? entry.layout === "ready" : view.world.spaces.some(space => space.machine === machine);
  };
  if (!ready()) return [];
  const spaces = view.world.spaces.filter(space => space.machine === machine);
  return [
    { key: "space", icon: "folder-plus", name: "New space there", detail: spaces.length ? undefined : "opens a terminal", act: m.go(cx => { if (ready()) view.newSpace(machine, cx); }) },
    ...spaces.map((space, i) => ({ key: `s-${space.id}`, gap: i ? 0 : 8, icon: "terminal", name: `New terminal in ${spaceName(space)}`, act: m.go(cx => { const now = view.spaceAt(space.id); if (now?.machine === machine && ready()) view.newTab(now, null, cx); }) })),
  ];
} });

/**
 * A terminal, or an installed agent: in the active space, or in the space `id` — active or not.
 * The space is found again when pressed; gone, nothing starts, and no space is made in its place.
 * @param {Column} view @param {string} [id] @returns {MenuSpec}
 */
export function newMenu(view, id) {
  const space = id ? view.spaceAt(id) : view.world.spaces.find(space => space.active), machine = space?.machine ?? null;
  view.agents.look(machine);
  return { label: id && space ? `New in ${spaceName(space)}` : "New", rows: m => {
    const on = id ? view.spaceAt(id) : space;
    if (id && !on) return [];
    const { list, failed } = view.agents.of(on?.machine ?? machine), there = list.filter(agent => agent.installed), start = (/** @type {string[] | null} */ argv) => m.go(cx => {
      const now = on ? view.spaceAt(on.id) : null;
      if (now) view.newTab(now, argv, cx);
      else if (!id && !space) view.newSpace(machine, cx, argv);
    });
    return [
      { key: "shell", icon: "terminal", name: "Terminal", detail: id ? undefined : shortcut("tab.new") || "new tab", act: start(null) },
      ...there.map(agent => ({ key: `agent ${agent.key}`, icon: agent, name: agent.name, act: start(agent.run) })),
      !there.length && { key: "none", icon: "bot", name: failed ? "The agents couldn’t be looked for" : list.length ? "No agent is installed" : "Looking for agents…", ink: "low" },
      !id && { key: "space", gap: 8, icon: "folder", name: "Space", detail: "new", act: m.go(cx => view.newSpace(machine, cx)) },
    ];
  } };
}

/** The shortcuts worth knowing. @type {[icon: string, name: string, action: string][]} */
const KEYS = [["search", "Go to", "kanade-core.go"], ["bot", "Next agent", "agent.next"], ["plus", "New tab", "tab.new"], ["columns-2", "Split right", "pane.split:right"], ["rows-2", "Split down", "pane.split:down"],
  ["maximize-2", "Fill the space", "pane.zoom"], ["panel-left", "Fold the column", "kanade-core.fold"], ["panel-right", "Files and sessions", "kanade-core.right"], ["terminal", "Quick terminal", "kanade-quick.toggle"], ["sliders-horizontal", "Layout settings", "kanade-core.settings"]];

/** What kanade-update last said: `{ state, latest }`. @returns {[detail: string, command: string]} */
function updates() {
  const { state, latest } = /** @type {any} */ (shared("kanade.update")) ?? {};
  if (state === "available" || state === "staged") return [typeof latest === "string" ? `${latest} is out` : "one is out", "notes"];
  return [state === "downloading" || state === "applying" ? "installing…" : state === "checking" ? "looking…" : state === "error" ? "failed" : state ? "Up to date" : "", "check"];
}

/** What is asked for often; the rest is in the settings. @returns {MenuSpec} */
export const mainMenu = () => ({ label: "Menu", rows: m => {
  const quick = isOn("quick"), hide = option("hide_names"), [news, command] = updates(), keys = (/** @type {import("gpui-kit").Context} */ cx) => m.flip("keys", cx), ask = (/** @type {string} */ name) => m.go(() => { run(name); });
  return [
    { key: "quick", icon: "terminal", name: "Quick terminal", detail: quick ? shortcut("kanade-quick.toggle") : "Off", act: ask(quick ? "kanade-quick.toggle" : "kanade-core.settings-mods") },
    { key: "find", icon: "text-search", name: "Search in files", detail: shortcut("kanade-core.go"), act: ask("kanade-core.go") },
    { key: "hide", icon: "eye-off", name: "Hide names", detail: hide ? "On" : "Off", check: hide, act: () => { setOption("hide_names", !hide).catch(e => console.error(e)); } },
    { key: "settings", gap: 8, icon: "sliders-horizontal", name: "Layout settings…", detail: shortcut("kanade-core.settings"), act: ask("kanade-core.settings") },
    { key: "herdr-settings", icon: "settings", name: "Herdr settings…", detail: shortcut("app.settings"), act: ask("app.settings") },
    { key: "keys", icon: "keyboard", name: "Shortcuts", act: keys, unfold: keys, open: Boolean(m.opened.keys) },
    ...(m.opened.keys ? KEYS.flatMap(([icon, name, action]) => { const detail = shortcut(action); return detail ? [/** @type {Item} */ ({ key: `k ${action}`, lv: 1, icon, name, detail })] : []; }) : []),
    { key: "update", icon: "download", name: "Updates", detail: news, act: ask(`kanade-update.${command}`) },
  ];
} });
