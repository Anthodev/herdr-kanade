// The rows of tree.js as List draws them: words, inks, what each one does. The real names stop here.
import { div } from "gpui-kit";
import { home } from "herdr";
import { hourStrip } from "./gauge.js";
import { hourParts, shownAge } from "./history.js";
import { MODS } from "./mods.js";
import { actsOf, canLook, helperMenu, machineMenu, spaceMenu, tabMenu } from "./menus.js";
import { hidden, names } from "./names.js";
import { option } from "./options.js";
import { sayWhere, textOf, whereNow } from "./repo.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";
import { ago, since } from "./time.js";

/** @typedef {import("./tree.js").Row} Row @typedef {import("./list.js").Item} Item @typedef {import("./column.js").Column} Column */

const HOUR = { h: 32, top: 9 };
/** Between two details. */
const GAP = " ";
const IDLE = { find: "Find", show: "Show", hide: "Hide" };

/** @param {number} n @param {string} one */
export const some = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const spaceName = (/** @type {{ name: string }} */ space) => names("space", space.name);
export const tabName = (/** @type {import("./model.js").Tab} */ tab) => names("label", tab.label, tab.lead?.program?.name);
export const helperName = (/** @type {import("./model.js").Helper} */ helper) => names("label", helper.name, helper.program?.name);

/** A folder as people write it. @param {string | null | undefined} path @param {string} [space] its space's name @returns {string} */
export function folder(path, space) {
  if (!path) return "";
  const own = home();
  return hidden() ? names("path", path, space) : path === own ? "~" : own && path.startsWith(`${own}/`) ? `~${path.slice(own.length)}` : path;
}
/** @param {string} text */
const hide = text => names("branch", text);
/** "bookmark main, workspace fix". @param {import("./repo.js").Where | null | undefined} where */
const said = where => where ? sayWhere(where, hide) : "";
/** @param {(string | null | undefined | false)[]} parts */
const line = parts => parts.filter(Boolean).join(", ");

/** @param {Row} row @param {Column} view @param {Record<string, string>} [icons] the icons assigned for this drawing @returns {Item} */
export function itemOf(row, view, icons) {
  const { key, lv, gap, state, guides } = row, base = { key, lv, gap, state, front: row.front, ...(guides && { guides }) };
  if (row.kind === "hour") return hourOf(row, view.history);
  if (row.gone) icons = undefined; // A held row is no longer part of the current assignment.
  /** @type {import("./row.js").RowSpec} */ const item = row.kind === "space" ? ofSpace(row, view, icons) : row.kind === "machine" ? ofMachine(row, view) : ofTab(row, view);
  if (!row.gone) return { ...item, ...base };
  // Its place alone is kept, for as long as the pointer is here.
  return { ...base, icon: item.icon, name: item.name, ink: "low", detail: row.kind === "more" ? "" : "gone" };
}

/** @param {Row} row @param {unknown} history @returns {Item} */
function hourOf({ key, lv, gap, activity, gone, guides }, history) {
  const s = sizes(), left = s.x.name + s.x.level * lv, address = activity?.address;
  return { key, gap, h: HOUR.h, draw: width => {
    const box = div().relative().w_full().h(HOUR.h).child(div().absolute().left(left).top(HOUR.top)
      .child(gone || !address ? div() : hourStrip(hourParts(history, address), { id: `hour ${key}`, width: Math.max(0, width - left - s.x.end) })));
    // Its tab's tree line goes straight through, down to the helpers under it.
    for (const at of guides?.through ?? []) box.child(div().id(`hour ${key}/guide/${at}`).absolute().left(s.x.bar + s.x.level * at).top(0).bottom(0).w(1).bg(palette().border));
    return box;
  } };
}

/** @param {Row} row @param {Column} view @param {Record<string, string>} [icons] @returns {import("./row.js").RowSpec} */
function ofSpace({ key, space, open, folds, idle }, view, icons) {
  if (!space) throw new Error(key);
  const { rail } = view, name = spaceName(space), where = whereNow(space.folder, space.machine, space.branch), beside = option("branch") === "beside", running = space.tabs.flatMap(tab => tab.shell ? [`${tab.shell.program.name} running`] : []);
  const detail = beside && where ? textOf(where, hide) : "", count = idle && some(idle.count, "idle agent");
  const badge = !rail && idle ? { icon: "bot", count: idle.count, name: `${IDLE[idle.action]} ${count}`, act: (/** @type {import("gpui-kit").Context} */ cx) => view.idleTabs(space.id, cx) } : undefined;
  return {
    key, name, icon: icons?.[space.id] ?? view.iconOf(space.id), head: space.active, quietDetail: true, dimDetail: true, softFront: space.active, ink: space.active ? "front" : "rest", detail, say: beside && where ? line([name, said(where)]) : undefined, open,
    badge, title: rail ? line([name, count, ...running]) : line([name, folder(space.folder, space.name), said(where)]),
    act: cx => view.showSpace(space, cx), unfold: folds ? cx => view.fold(key, !open, cx) : undefined, menu: () => spaceMenu(view, space.id),
    acts: rail ? [] : [{ id: "new", icon: "plus", name: "New terminal or agent here", act: cx => view.openNewFor(space.id, cx, key) }, { id: "more", icon: "ellipsis", name: "More", act: cx => view.list.menu(cx, key) }],
    edit: view.editOf(key, space, name), keys: { ...(badge && { i: badge.act }), f2: cx => view.rename(key, cx), n: cx => view.openNewFor(space.id, cx, key, true) }, ...view.dragOf("space", space.id, space.machine ?? ""),
  };
}

/** @param {Row} row @param {Column} view @returns {import("./row.js").RowSpec} */
function ofMachine({ key, machine = "", layout, open, folds }, view) {
  const name = names("machine", machine), away = layout === "unavailable" ? "offline" : layout === "loading" ? "connecting…" : "", turn = folds ? (/** @type {any} */ cx) => view.fold(key, !open, cx) : undefined;
  return { key, name, icon: "server", ink: open && !away ? "rest" : "low", detail: away, say: `${name}, another computer`, title: line([name, away]), open, act: turn ?? (view.rail ? cx => view.fold(key, !open, cx) : undefined), unfold: turn, menu: away ? undefined : () => machineMenu(view, machine),
    acts: away || view.rail ? [] : [{ id: "new", icon: "plus", name: "New space or terminal there", act: cx => view.list.menu(cx, key) }] };
}

/** Only a named branch or bookmark adds to the tree. Changes and detached commits stay in the tooltip.
 * @param {import("./repo.js").Where} where */
function peekOf(where) {
  const text = hide(where.tree ?? ""), ref = where.word === "branch" || where.word === "bookmark" ? textOf(where, hide) : "";
  return { icon: "git-branch", text, extra: ref !== text ? ref : "" };
}

/** A folded alert belongs to the helper, not the pane. For work the
 * recorder joins consecutive turns of the same pane and its descendants.
 * @param {Row} row @param {unknown} history */
function tabAge({ state, datedBy, activity: pane }, history) {
  if (!state) return "";
  const now = Date.now();
  if (state !== "working" || !pane?.address || !pane.status) return since(datedBy ? datedBy.since : pane?.since, now);
  const age = shownAge({ address: pane.address, status: pane.status, since: pane.since }, state, history, now, datedBy?.since);
  if (!age && !datedBy?.since && pane.status !== "working") return "";
  return ago(age);
}

/** @param {Row} row @param {Column} view @returns {import("./row.js").RowSpec} */
function ofTab(row, view) {
  const { key, kind, space, tab, helper, open, folds, rest = 0, hidden: under = 0 } = row;
  if (!space || !tab) throw new Error(key);
  if (kind === "more") return { key, icon: "ellipsis", name: `${rest} more`, ink: "low", say: `${some(rest, "more sub-agent")}, show`, act: cx => view.fold(`t-${tab.id}-all`, true, cx, `t-${tab.id}`) };
  if (kind === "shell" && tab.shell) {
    const { program, address } = tab.shell;
    // The menu can outlive the shell; the row key identifies its tab, not its terminal.
    const live = () => view.tabAt(tab.id)?.tab.shell?.address === address;
    /** @type {import("./row.js").Act} */
    const keep = { id: "keep", icon: "panel-top", name: "Keep as a tab", act: cx => { if (live()) view.keep(address, key, tab, cx); } };
    return { key, icon: program, name: program.name, detail: since(tab.shell.since), say: `${program.name}, in the quick terminal`, title: `${program.name}, in the ${MODS.quick.name.toLowerCase()}`, act: cx => view.showQuick(tab, cx),
      acts: [keep], keys: { k: keep.act }, menu: () => ({ label: program.name, rows: m => live() ? [{ key: keep.id, icon: keep.icon, name: keep.name, detail: "K", act: m.go(keep.act) }] : [] }) };
  }
  if (helper) {
    const name = helperName(helper), acts = actsOf(view, helper, tab), reads = canLook(helper);
    return { key, icon: helper.program ?? "bot", name, detail: since(helper.since), say: `${name}, sub-agent`, title: line([name, helper.type, folder(helper.cwd, space.name)]), act: reads ? cx => view.look(helper, cx) : undefined,
      menu: reads || acts.length ? () => helperMenu(view, helper.id) : undefined, acts, keys: acts.some(act => act.id === "stop") ? { delete: cx => view.twice(key, "stop", cx) } : undefined };
  }
  // Closed on its last hour alone, a tab still shows the sub-agents to come.
  const name = tabName(tab), lead = tab.lead, count = under ? some(under, "sub-agent") : "", age = tabAge(row, view.history);
  const where = whereNow(lead?.cwd, space.machine, lead?.branch), context = said(where);
  const canPeek = lead?.status && lead.cwd && !view.rail;
  const tree = canPeek && where?.tree?.trim() ? where : null;
  // Column chooses which peeks to show once it knows the keyboard stops in this drawing.
  const peek = tree ? peekOf(tree) : undefined;
  return {
    key, name, icon: lead?.program ?? "puzzle", detail: [under && `+${under}`, age].filter(Boolean).join(GAP), say: line([name, count, tree && context]), title: line([name, count, folder(lead?.cwd, space.name), context]), open,
    peek, closedPeek: canPeek && !tree ? null : undefined,
    act: cx => view.showTab(tab, cx), unfold: folds ? cx => view.fold(key, open && !tab.helpers.length ? null : !open, cx) : undefined, menu: () => tabMenu(view, tab.id),
    acts: [{ id: "close", icon: "x", name: "Close the tab", act: cx => view.closeTab(tab, cx) }], middle: (/** @type {import("gpui-kit").Context} */ cx) => view.closeTab(tab, cx),
    edit: view.editOf(key, { name: tab.label, named: tab.named }, name), keys: { f2: cx => view.rename(key, cx), delete: cx => view.closeTab(tab, cx) }, ...view.dragOf("tab", tab.id, space.id),
  };
}
