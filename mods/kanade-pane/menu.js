// The menus of a pane: the one of its head, and the one of a right click in its terminal. Written again at each drawing,
// from what is there now. `Send right-clicks…`, `Send back…` and `Equalize` are those of Herdr's own menu and of Power
// Tools' (pane-menu, Apache-2.0: licenses/herdr-powertools-LICENSE and -NOTICE).
import { home, notify, panes, run, spaces, terminals } from "herdr";
import { stateOf } from "./bar.js";
import { LIMIT, contextGauge, shareText } from "./context.js";
import { readDocument } from "./corner.js";
import { equalizePlan } from "./equalize.js";
import { folderOf, helpersOf, nameOf } from "./facts.js";
import { shortcut } from "./keys.js";
import { kidSnapshot, openHelper } from "./kids.js";
import { linksOf } from "./links.js";
import { hidden, names } from "./names.js";
import { changesText, filesFolder, places as repos, readChanges, sayWhere, textOf, topOf, whereNow } from "./repo.js";
import { since } from "./time.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("herdr").PaneInfo} Pane @typedef {import("./list.js").Item} Item */
/** What a menu is drawn with. `go`: does it, and the menu closes. @typedef {{ go(f: (cx: Context) => void): (cx: Context) => void, opened: Record<string, boolean>, flip(key: string, cx: Context): void, arms: import("./arm.js").Arms }} Menu */
/** @typedef {(Item | false | null | undefined)[]} Items */

/** Links in the menu. */
const LINKS = 6;

/** The space a pane is in. @param {Pane | undefined} pane */
export const spaceOf = pane => spaces().find(space => space.tabs.some(tab => tab.id === pane?.tab));

/** What is known of the repository of a pane. @param {Pane | undefined} pane */
export const whereOf = pane => whereNow(pane?.cwd, spaceOf(pane)?.machine ?? null, pane?.branch);
/** Reads it: as the pointer comes, and when the menu opens. @param {Pane} pane */
export const lookAt = pane => repos.refresh([{ dir: pane.cwd, on: spaceOf(pane)?.machine ?? null }]);
/** How much changed, with the total of Files; "" when there is no repository. In a jj one this is an operation more: only when the menu opens. @param {Pane} pane */
export async function changesOf(pane) {
  const { cwd } = pane, space = spaceOf(pane), on = space?.machine ?? null;
  if (!cwd) return "";
  return changesText(await readChanges(filesFolder(cwd, space?.folder, on ? "" : home(), cwd === space?.folder ? "" : await topOf(cwd, on) ?? ""), on));
}
/** @param {string} text */
const hide = text => names("branch", text);
/** Its row, which stays whatever comes: a menu must not move under the pointer. @param {import("./repo.js").Where | null | undefined} where @param {string} changes @returns {Item} */
function repoRow(where, changes) {
  if (where) return { key: "branch", icon: "git-branch", name: textOf(where, hide), detail: changes, title: sayWhere(where, hide), say: [sayWhere(where, hide), changes].filter(Boolean).join(", ") };
  return { key: "branch", icon: "git-branch", name: where === null ? "No repository" : "Looking for a repository…", ink: "low" };
}

/** A lone pane closes its tab. Herdr asks before that closes a space; only splits need our second press.
 * @param {Menu} m @param {Pane} target @param {number} [gap] @returns {Item} */
function closeRow(m, target, gap = 0) {
  const { pane, tab } = target, members = () => panes().filter(p => p.tab === tab);
  const alone = members().length === 1, armed = !alone && m.arms.is("close");
  const name = alone && spaceOf(target)?.tabs.length === 1 ? "Close space…" : "Close";
  return { key: "close", gap, icon: armed ? "check" : "x", name: armed ? "Press again to close it" : name, detail: armed ? "" : shortcut("pane.close"), act: cx => {
    // A split may have appeared since the menu was drawn. Never close its tab in that case.
    const now = members();
    if (!now.some(p => p.pane === pane)) return;
    if (now.length === 1) m.go(() => { run("tab.close", { id: tab }); })(cx);
    else if (m.arms.press("close", cx)) m.go(() => { run("pane.close", { pane }); })(cx);
  } };
}

/** What both menus do to a pane. @param {Menu} m @param {Pane} pane @returns {Items} */
function paneRows(m, { pane, tab, zoomed }) {
  const several = panes().filter(p => p.tab === tab).length > 1, act = (/** @type {string} */ name, /** @type {Record<string, any>} */ args = {}) => m.go(() => { run(name, { pane, ...args }); });
  return [
    { key: "right", gap: 8, icon: "columns-2", name: "Split right", detail: shortcut("pane.split:right"), act: act("pane.split", { direction: "right" }) },
    { key: "down", icon: "rows-2", name: "Split down", detail: shortcut("pane.split:down"), act: act("pane.split", { direction: "down" }) },
    several && { key: "zoom", icon: zoomed ? "minimize-2" : "maximize-2", name: zoomed ? "Show the others" : "Fill the space", detail: shortcut("pane.zoom"), act: act("pane.zoom") },
  ];
}

/**
 * The menu of a head.
 * @param {Menu} m @param {string} id the pane's @param {{ share: number | null, repo: boolean, changes: string }} known `repo`: when it opened, there was a repository, or it wasn't known @returns {Items}
 */
export function headRows(m, id, { share, repo, changes }) {
  const pane = panes().find(p => p.pane === id);
  if (!pane) return [];
  const { cwd, terminal } = pane, snapshot = kidSnapshot(terminals());
  const helpers = helpersOf(terminal, snapshot.terminals, snapshot.kids, new Set(panes().map(p => p.terminal)));
  const rows = /** @type {Items} */ ([
    repo && repoRow(whereOf(pane), changes),
    cwd && { key: "dir", icon: "folder", name: hidden() ? names("path", cwd, spaceOf(pane)?.name) : folderOf(cwd, home()), detail: "Copy", say: "Copy the folder", act: m.go(cx => cx.write_to_clipboard(cwd)) },
    share !== null && { key: "ctx", icon: "gauge", name: "Context", detail: `${shareText(share)} used`, say: `Context, ${shareText(share)} used, limit ${LIMIT}%`, gauge: contextGauge(share) },
  ]).filter(Boolean);
  rows.push(...helpers.map((helper, i) => /** @type {Item} */ ({ key: `h-${helper.id}`, gap: i || !rows.length ? 0 : 8, icon: helper.program ?? "bot", name: names("label", helper.name, helper.program?.name), state: stateOf(helper.status), detail: since(helper.since),
    say: `${names("label", helper.name, helper.program?.name)}, sub-agent`, act: !helper.kid || helper.kid.can.includes("read") ? m.go(() => openHelper(helper)) : undefined })));
  rows.push(...paneRows(m, pane), closeRow(m, pane));
  return rows;
}

/** Gives each pane of the tab the same room. @param {Pane} pane */
async function equalize(pane) {
  const ids = () => panes().filter(p => p.tab === pane.tab).map(p => p.pane), was = ids(), machine = spaceOf(pane)?.machine ?? null;
  const plan = equalizePlan(await readDocument(machine), pane.tab, machine, was);
  if (!plan || ids().join() !== was.join()) { notify({ title: "The panes couldn’t be made equal", body: "They changed meanwhile, or this computer didn’t say where they stand.", level: "error" }); return; }
  for (const step of plan) run("layout.resize", step);
  if (panes().some(p => p.pane === pane.pane && p.zoomed)) run("pane.zoom", { pane: pane.pane });
}

/**
 * The menu of a right click. A terminal shown outside of a tab has no pane: `target.pane` is then its block's.
 * @param {Menu} m @param {{ pane: string, terminal: string }} target @param {string[]} links those it showed when the menu opened @returns {Items}
 */
export function terminalRowsOf(m, target, links) {
  const pane = panes().find(p => p.pane === target.pane), all = terminals(), term = all.find(t => t.address === target.terminal), parent = term?.parent && all.find(t => t.address === term.parent);
  // Herdr gives copy, paste and find to the pane in front, never to a window over it: there, only the keys reach the right one.
  // These go to the terminal in front. Once the menu is closed the one before has the keyboard again: copy and paste come first.
  const front = () => { if (pane) run("pane.focus", { pane: pane.pane }); };
  const there = (/** @type {string} */ name) => (/** @type {Context} */ cx) => { front(); run(name); m.go(front)(cx); };
  const selected = Boolean(term?.selection), secret = hidden(), several = links.length > 1, toProgram = term?.labels?.["herdr.right-click"] === "program";
  const open = (/** @type {string} */ link) => m.go(cx => cx.open_url(link)), unfold = (/** @type {Context} */ cx) => m.flip("links", cx);
  return [
    pane && { key: "copy", icon: "copy", name: "Copy", detail: selected ? shortcut("terminal.copy") : "nothing selected", ink: selected ? "rest" : "low", act: selected ? there("terminal.copy") : undefined },
    pane && { key: "paste", icon: "clipboard", name: "Paste", detail: shortcut("terminal.paste"), act: there("terminal.paste") },
    links.length === 1 && { key: "link", icon: "external-link", name: "Open the link", detail: secret ? "" : bare(links[0]), title: secret ? "" : links[0], act: open(links[0]) },
    several && { key: "links", icon: "external-link", name: "Open a link", detail: `${links.length}`, act: unfold, unfold, open: Boolean(m.opened.links) },
    ...(several && m.opened.links ? links.slice(0, LINKS).map((link, i) => /** @type {Item} */ ({ key: `link ${link}`, lv: 1, name: secret ? `Link ${i + 1}` : bare(link), title: secret ? "" : link, act: open(link) })) : []),
    { key: "all", gap: pane || links.length ? 8 : 0, icon: "type", name: "Select all", detail: shortcut("terminal.select_all"), act: m.go(() => { run("terminal.select_all", { terminal: target.terminal }); }) },
    pane && { key: "find", icon: "search", name: "Find", detail: shortcut("terminal.search"), act: m.go(() => { front(); run("terminal.search"); }) },
    ...(pane ? paneRows(m, pane) : []),
    // A menu that closes takes its tasks with it: this one closes once it is done.
    pane && panes().filter(p => p.tab === pane.tab).length > 1 && { key: "equal", icon: "equal", name: "Equalize the panes", act: cx => { cx.spawn(async cx => { await equalize(pane); m.go(() => {})(/** @type {any} */ (cx)); }); } },
    pane && { key: "rename", icon: "pen-line", name: "Rename", detail: shortcut("pane.rename"), act: m.go(() => { run("pane.rename", { pane: pane.pane }); }) },
    term && { key: "clicks", gap: 8, icon: "mouse-pointer-click", name: toProgram ? "Right click opens this menu" : "Send right clicks to the program", title: "Shift and a right click always open this menu", act: m.go(() => { run("terminal.right_click", { terminal: target.terminal, to: toProgram ? "menu" : "program" }); }) },
    parent && pane && { key: "back", icon: "undo-2", name: "Send back to its agent", detail: names("label", parent.name || telling(parent), parent.program?.name), act: m.go(() => { run("terminal.park", { terminal: target.terminal }); }) },
    pane && closeRow(m, pane, term ? 0 : 8),
  ];
}
const telling = (/** @type {any} */ t) => nameOf(/** @type {any} */ ({ terminal: t.address, title: t.title, program: t.program }));
/** A link without what they all begin with. @param {string} link */
const bare = link => link.replace(/^https?:\/\//i, "");
/** The links to offer, read once: a menu must not change under the pointer. @param {{ pane: string, terminal: string }} target */
export const linksFor = target => linksOf(terminals().find(t => t.address === target.terminal), panes().find(p => p.pane === target.pane));
