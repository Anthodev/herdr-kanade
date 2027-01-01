// kanade-side: what a row says of the repository of its space or its tab, and which folders are looked at. The words come from repo.js.
import { byId, host, makeCx, texts, tree } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const h = Object.assign(host, { exec: null, visible: true });
const HERDR = `export * from "herdr-stub"; const h = globalThis.kanadeHost;
export const exec = async (...a) => h.exec?.(...a) ?? { code: 1, stdout: "", stderr: "" }, hc = exec, window = () => ({ platform: "linux", visible: h.visible });
export const agents = () => [], machines = () => [], terminals = () => [], setAgentOrder = () => {}, knownAgents = async () => [];`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });
const { itemOf } = await import("../mods/kanade-side/rows.js"), { Column } = await import("../mods/kanade-side/column.js"), { places } = await import("../mods/kanade-side/repo.js"), { treeOf } = await import("../mods/kanade-side/tree.js"), { newMenu } = await import("../mods/kanade-side/menus.js");

const tab = (id, cwd, branch = null) => ({ id, space: "s", label: id, named: true, active: true, members: [], lead: { address: id, program: null, cwd, branch, since: null, status: null }, own: null, all: null, helpers: [], shell: null });
const space = (folder, more = {}) => ({ id: "s", name: "app", named: true, machine: null, branch: null, folder, active: true, tabs: [tab("t", folder)], ...more });
const view = { rail: false, iconOf: () => "house", editOf: () => null, dragOf: () => ({}) };
const row = (space, more = {}) => ({ key: "s-s", kind: "space", lv: 0, scope: [], state: null, space, ...more });
const item = (space, more) => itemOf(row(space, more), { ...view, ...more?.view });
h.exec = (cmd, _args, { cwd }) => { h.asked ??= []; h.asked.push(`${cmd} ${cwd}`); const marks = { "/w/lab": ["trial"], "/w/none": [] }[cwd]; return cmd === "jj" && marks ? { code: 0, stdout: `${JSON.stringify({ wc: true, id: "kkmpptxz", at: "fix@", marks })}\n`, stderr: "" } : { code: 128, stdout: "", stderr: "Error: There is no jj repo in \".\"" }; };
await places.refresh([{ dir: "/w/lab" }, { dir: "/w/none" }, { dir: "/w/plain" }]);

test("a hidden shell: hover, K and the menu keep the same terminal; Enter still shows it", () => {
  const s = space("/w/plain"), tab = s.tabs[0], key = "k-t", cx = {}, kept = [], shown = [];
  tab.shell = { address: "quick-1", program: { name: "sleep" }, since: null };
  const shell = item(s, { key, kind: "shell", tab, view: { tabAt: () => ({ tab }), keep: (...args) => kept.push(args), showQuick: (...args) => shown.push(args) } });
  shell.act(cx);
  assert.deepEqual(shown, [[tab, cx]]);
  const menu = shell.menu(), rows = () => menu.rows({ go: f => f }), [keep] = rows();
  assert.deepEqual([keep.name, keep.detail], ["Keep as a tab", "K"]);
  shell.acts[0].act(cx);
  shell.keys.k(cx);
  keep.act(cx);
  assert.deepEqual(kept, Array(3).fill(["quick-1", key, tab, cx]));
  // A new shell on the same tab must not be kept by the old menu.
  tab.shell = { ...tab.shell, address: "quick-2" };
  assert.deepEqual(rows(), []);
  keep.act(cx);
  assert.equal(kept.length, 3);
});

test("beside the name: a branch, a bookmark, a change; the tooltip always says which", () => {
  h.options = { branch: "beside" };
  for (const [s, detail, said] of [[space("/w/git", { branch: "main" }), "main", "branch main"], [space("/w/lab"), "trial", "bookmark trial, workspace fix"], [space("/w/none"), "@ kkmpptxz", "change kkmpptxz, workspace fix"]]) {
    const { detail: d, title, say, icon } = item(s); assert.deepEqual([d, title, say, icon], [detail, `app, ${s.folder}, ${said}`, `app, ${said}`, "house"]);
  }
  // Without a repository, or before it is known, the row is the same with nothing beside.
  for (const folder of ["/w/plain", "/w/unread"]) { const { detail, title, say } = item(space(folder)); assert.deepEqual([detail, title, say], ["", `app, ${folder}`, undefined]); }
  h.options = {}; const { detail, title, say } = item(space("/w/lab")); assert.deepEqual([detail, title, say], ["", "app, /w/lab, bookmark trial, workspace fix", undefined]);
  const one = tab("t", "/w/lab"); assert.equal(itemOf({ ...row(space("/w/lab")), key: "t-t", kind: "tab", tab: one }, view).title, "t, /w/lab, bookmark trial, workspace fix");
});
test("every workspace row dims its branch or bookmark; only the active workspace asks for the soft parent ground", () => {
  h.options = { branch: "beside" };
  const active = item(space("/w/lab"));
  assert.deepEqual([active.dimDetail, active.softFront, active.quietDetail], [true, true, true], "the active space: dimmed detail, soft ground behind it, quiet detail on its own plate");
  assert.deepEqual(active.acts.map(a => a.id), ["new", "more"], "its hover actions are unchanged: the branch stands before them in the row, not instead of them");
  const idle = item(space("/w/lab", { active: false }));
  assert.deepEqual([idle.dimDetail, idle.softFront], [true, false], "an inactive space dims its detail too, with no ground of its own");
  const tabItem = itemOf({ ...row(space("/w/lab")), key: "t-t", kind: "tab", tab: tab("t", "/w/lab") }, view);
  assert.deepEqual([tabItem.dimDetail, tabItem.softFront], [undefined, undefined], "terminals are neither: their detail keeps the ordinary ink, the plate is theirs");
  h.options = {};
});
test("hidden names: neither the bookmark nor the workspace, in the tooltip and read aloud too", () => {
  h.options = { branch: "beside", hide_names: true }; const said = item(space("/w/lab")), one = itemOf({ ...row(space("/w/lab")), key: "t-t", kind: "tab", tab: tab("t", "/w/lab") }, view);
  assert.doesNotMatch([said.name, said.detail, said.title, said.say, one.title].join("\n"), /trial|\/w\/|workspace fix$/m); assert.match(said.title, /, bookmark .+, workspace /); h.options = {};
});
test("only the folders that can be seen are looked at, and not at each drawing", async () => {
  const s = space("/w/lab"), far = space("/far", { id: "f", machine: "vps" }), off = space("/off", { id: "o", machine: "nas" }), rows = [row(s), { ...row(s), kind: "tab", tab: s.tabs[0] }, { ...row(s), gone: true }, row(far), row(off)];
  const column = Object.assign(Object.create(Column.prototype), { nav: { inside: false }, rail: false, rows, folders: "", floats: { call() {} }, world: { spaces: [], machines: [{ name: "vps", layout: "ready" }, { name: "nas", layout: "unavailable" }] } }), dirs = () => column.inSight().map(p => `${p.on ?? ""}:${p.dir}`);
  h.options = {}; assert.deepEqual(dirs(), []); column.nav.inside = true; assert.deepEqual(dirs(), [":/w/lab", ":/w/lab", "vps:/far"]);
  h.options = { branch: "beside" }; column.nav.inside = false; assert.deepEqual(dirs(), [":/w/lab", "vps:/far"]); column.rail = true; assert.deepEqual(dirs(), []); column.rail = false; h.visible = false; assert.deepEqual(dirs(), []); h.visible = true;
  let looks = 0; const { refresh } = places; places.refresh = async () => { looks++; return false; };
  try { for (let i = 0; i < 5; i++) column.glance(); assert.equal(looks, 1); column.glance(true); assert.equal(looks, 2); column.nav.inside = true; column.glance(); assert.equal(looks, 3); h.options = {}; column.nav.inside = false; column.glance(); column.glance(true); assert.equal(looks, 3); } finally { places.refresh = refresh; }
});

// Draw the real column; only Herdr's snapshot and the repository reader are fake.
function agentColumn(t, options = {}) {
  const cx = makeCx(), column = new Column(cx), first = tab("a", "/w/lab"), next = tab("b", "/w/next", "main");
  first.lead.status = next.lead.status = "idle"; next.active = false;
  first.members = [first.lead]; next.members = [next.lead];
  const s = space("/w/space", { tabs: [first, next] }), looks = [];
  h.options = options;
  t.after(() => { h.options = {}; });
  t.mock.method(places, "refresh", async list => { looks.push(list); return false; });
  column.world = { spaces: [s], machines: [] };
  column.read = () => column.world;
  column.footItems = () => [];
  const draw = () => column.render(cx);
  const el = (root, id = "a") => byId(root, `spaces/t-${id}/row`);
  const hover = (inside, id = "a") => el(draw(), id).on.on_hover(inside, cx);
  return { cx, column, s, first, next, looks, draw, el, hover };
}

test("a front agent expands down inside its animated row and plate, keeping name, actions and hit target", t => {
  const { cx, column, draw, el, hover } = agentColumn(t, { branch: "tooltip" });
  const hit = root => byId(root, "spaces/t-a/hit"), slot = root => byId(root, "spaces@0/t-a");
  const before = draw();
  assert.equal(el(before).set.h, 30);
  const peek = root => byId(root, "spaces/t-a/peek");
  assert.equal(peek(before).set.opacity, 0);
  assert.equal(peek(before).set.tooltip, undefined);
  before.on.on_hover(true, cx);
  hover(true);
  const after = draw(), expanded = el(after);
  assert.deepEqual([slot(after).set.top, slot(after).set.h, expanded.set.h, byId(after, "spaces@0/t-b").set.top], [30, 50, 50, 80]);
  assert.equal(slot(after).moves.height, 200);
  assert.equal(peek(after).set.opacity, 1);
  assert.deepEqual(peek(after).moves.opacity, { duration: 220, delay: 120, easing: "ease-out" });
  assert.equal(byId(after, "spaces@0/sel1").set.h, 48);
  for (const id of ["spaces/t-a/fold", "spaces/t-a/act/close", "spaces/t-a/hit"]) assert.equal(byId(before, id).set.top, byId(after, id).set.top);
  assert.ok(texts(expanded).includes("a"));
  assert.ok(texts(expanded).includes("fix · trial"));
  assert.ok([...tree(expanded)].some(e => e.tag === "svg" && e.path.endsWith("/git-branch.svg")));
  assert.match(hit(after).set.accessibility_label, /a, bookmark trial, workspace fix, folded, current/);
  assert.equal(hit(after).set.tooltip, undefined, "a tooltip on the name would cover the new line");
  assert.ok([...tree(expanded)].some(e => e.set.tooltip === "a, /w/lab, bookmark trial, workspace fix"));
  assert.equal(column.list.wanted, null);
  hover(false);
  const left = draw();
  assert.equal(el(left).set.h, 30);
  assert.equal(peek(left).set.opacity, 0);
  assert.deepEqual(peek(left).moves.opacity, { duration: 220, delay: 0, easing: "ease-out" });
  assert.equal(peek(left).set.tooltip, undefined);
  assert.equal(hit(left).set.tooltip, hit(before).set.tooltip);
});

// The button itself is relative; its actions container and the slot position it in the list.
function closeAt(root, id) {
  const slot = byId(root, `spaces@0/t-${id}`), button = byId(slot, `spaces/t-${id}/act/close`);
  const actions = [...tree(slot)].find(el => el.kids.includes(button));
  return [actions.set.right, slot.set.top + actions.set.top];
}

test("crossing the bottom of a peek keeps both close targets fixed until the pointer goes back up or leaves the list", t => {
  const { cx, draw, el, next } = agentColumn(t, { motion: false });
  next.lead.cwd = "/w/lab";
  const move = (root, y) => byId(root, "spaces/scroll/box").on.on_window_mouse_move({ local_position: { x: 242, y } }, cx);
  draw().on.on_hover(true, cx);
  el(draw()).on.on_hover(true, cx);
  const expanded = draw();
  assert.deepEqual(closeAt(expanded, "a"), [14, 32]);
  assert.deepEqual(closeAt(expanded, "b"), [14, 82]);
  move(expanded, 83);
  el(expanded).on.on_hover(false, cx);
  el(expanded, "b").on.on_hover(true, cx);
  const crossed = draw();
  assert.equal(byId(crossed, "spaces/t-a/peek"), undefined);
  assert.ok(byId(crossed, "spaces/t-b/peek"));
  assert.deepEqual(closeAt(crossed, "a"), closeAt(expanded, "a"));
  assert.deepEqual(closeAt(crossed, "b"), closeAt(expanded, "b"));
  assert.deepEqual(closeAt(draw(), "b"), closeAt(expanded, "b"), "no accumulation on redraw");
  move(crossed, 8);
  el(crossed, "b").on.on_hover(false, cx);
  assert.deepEqual(closeAt(draw(), "b"), [14, 62]);
  el(draw()).on.on_hover(true, cx);
  const again = draw();
  move(again, 83);
  el(again).on.on_hover(false, cx);
  const gap = draw();
  assert.deepEqual(closeAt(gap, "b"), [14, 82]);
  move(gap, 600);
  assert.deepEqual(closeAt(draw(), "b"), [14, 62]);
});

test("pressing a non-agent below a keyboard peek does not move it before release", t => {
  const { cx, column, draw, next } = agentColumn(t, { motion: false, density: "compact" });
  next.lead.status = null;
  draw().on.on_hover(true, cx);
  column.nav.focus("t-a");
  const before = draw();
  assert.deepEqual(closeAt(before, "b"), [14, 71]);
  byId(before, "spaces/scroll/box").on.on_window_mouse_move({ local_position: { x: 120, y: 75 } }, cx);
  byId(before, "spaces/t-b/hit").on["on_mouse_down:left"]({ button: "left", local_position: { x: 120, y: 5 } }, cx);
  const down = draw();
  assert.equal(byId(down, "spaces/t-a/peek"), undefined);
  assert.deepEqual(closeAt(down, "b"), closeAt(before, "b"));
  column.list.letGo(true, cx);
  assert.deepEqual(closeAt(draw(), "b"), closeAt(before, "b"));
});

test("a cold worktree fades in even if the pointer arrives before the repository answer", t => {
  const { cx, draw, el, next, first, s } = agentColumn(t, { branch: "tooltip" });
  first.lead.status = null;
  const peek = root => byId(root, "spaces/t-b/peek"), hit = root => byId(root, "spaces/t-b/hit");
  const before = draw();
  assert.equal(byId(before, "spaces/t-a/peek"), undefined, "a plain terminal has no layer");
  assert.equal(byId(before, "spaces/s-s/peek"), undefined);
  before.on.on_hover(true, cx);
  el(draw(), "b").on.on_hover(true, cx);
  const waiting = draw();
  for (const root of [before, waiting]) {
    assert.equal(el(root, "b").set.h, 30);
    assert.equal(peek(root).set.opacity, 0);
    assert.deepEqual(peek(root).kids, []);
    assert.equal(peek(root).set.tooltip, undefined);
    assert.equal(hit(root).set.tooltip, "b, /w/next, branch main");
  }
  const get = places.get.bind(places);
  t.mock.method(places, "get", (dir, on) => dir === next.lead.cwd && on === s.machine
    ? { vcs: "git", word: "branch", text: "cached", tree: "topic" } : get(dir, on));
  const open = draw();
  assert.equal(el(open, "b").set.h, 50);
  assert.equal(peek(open).set.opacity, 1);
  assert.deepEqual(peek(open).moves.opacity, { duration: 220, delay: 120, easing: "ease-out" });
  assert.ok(texts(peek(open)).includes("topic · main"));
  assert.equal(hit(open).set.tooltip, undefined);
  assert.match(peek(open).set.tooltip, /topic/);
});

test("a late peek follows keyboard navigation even with the pointer parked in the column", t => {
  const { cx, column, draw, next } = agentColumn(t, { motion: false });
  column.nav.height = 142; // exactly three rows
  draw().on.on_hover(true, cx);
  column.nav.focus("t-a");
  draw();
  column.nav.key({ keystroke: "down" }, cx);
  draw();
  assert.equal(column.list.view.top, 0);
  next.lead.cwd = "/w/lab";
  draw();
  assert.equal(column.list.view.top, 20);
});

test("the successor of a removed agent gets its ring and context in the same drawing", t => {
  const { column, draw, s, next, looks } = agentColumn(t);
  draw(); column.nav.focus("t-a"); draw();
  next.lead.cwd = "/w/none";
  s.tabs.shift();
  const after = draw();
  assert.equal(column.nav.cursor.key, "t-b");
  assert.equal(column.ring, "t-b");
  assert.ok(byId(after, "spaces/t-b/peek"));
  assert.deepEqual(looks.at(-1), [{ dir: "/w/none", on: null }]);
});

test("only the focused lead agent asks for context without the pointer, and a late worktree opens in place", t => {
  const { cx, column, looks, draw, el, next, s } = agentColumn(t, { motion: false, density: "compact" });
  column.nav.height = 120; // room for the tab, not for its late second line
  draw(); column.nav.focus("t-b"); draw(); draw();
  assert.deepEqual(looks, [[{ dir: "/w/next", on: null }]]);
  const worktree = { vcs: "git", word: "branch", text: "cached", tree: "topic" };
  const get = places.get.bind(places);
  t.mock.method(places, "get", (dir, on) => dir === next.lead.cwd && on === s.machine ? worktree : get(dir, on));
  const root = draw(), agent = el(root, "b");
  assert.equal(agent.set.h, 44);
  assert.equal(column.list.view.top + column.list.view.height, column.list.height, "revealed the second line");
  assert.equal(byId(root, "spaces@0/t-b").moves.height, undefined);
  assert.ok(texts(agent).includes("topic · main"), "the live branch wins");
  assert.equal(looks.length, 1);
  next.lead.branch = "topic";
  assert.ok(texts(el(draw(), "b")).includes("topic"), "no duplicate");
  column.nav.handle.on = false;
  assert.equal(el(draw(), "b").set.h, 26);
  assert.deepEqual(column.inSight(), []);
  column.nav.handle.focus(); column.nav.key({ keystroke: "escape" }, cx);
  assert.equal(el(draw(), "b").set.h, 26);
});

test("a narrow row keeps the tree, not the suffix; hiding names also covers speech and tooltips", t => {
  const { column, draw, el, first } = agentColumn(t, { branch: "beside" });
  draw(); column.nav.focus("t-a"); column.nav.width = 138;
  assert.ok(texts(el(draw())).includes("fix"));
  column.nav.width = 272;
  h.options.hide_names = true;
  const agent = el(draw());
  assert.equal(agent.set.h, 50);
  assert.doesNotMatch(JSON.stringify([...tree(agent)].map(e => e.set)) + texts(agent).join(), /\/w\/lab|trial|\bfix\b(?!\/)/);
  h.options.hide_names = false;
  first.lead.cwd = "/w/none";
  assert.ok(texts(el(draw())).includes("fix"), "a change ID isn't a bookmark");
  first.lead.cwd = "/w/plain"; first.lead.branch = "feature";
  assert.equal(el(draw()).set.h, 30, "an ordinary branch isn't a worktree");
  first.lead.cwd = "/w/lab"; first.lead.status = null;
  assert.equal(el(draw()).set.h, 30, "no status, no agent");
  first.lead.status = "idle"; column.nav.width = 56;
  const rail = draw();
  assert.equal(column.list.has("t-a"), false, "rail");
  assert.equal(byId(rail, "spaces/t-a/peek"), undefined, "not even on its way out");
});

test("helpers and quick shells never borrow the lead's context; the hour and its guide follow the frame", t => {
  const { column, first, draw } = agentColumn(t);
  first.helpers = [{ id: "child", parent: null, address: "child", name: "child", status: "working", cwd: "/w/lab" }];
  first.shell = { address: "quick", program: { name: "sleep" }, since: null };
  draw(); column.nav.focus("t-a");
  const open = draw();
  assert.equal(byId(open, "spaces@0/t-a-h").set.top, 80);
  assert.ok(byId(open, "hour t-a-h/guide/1"));
  for (const key of ["h-child", "k-a"]) {
    column.nav.focus(key);
    const child = byId(draw(), `spaces/${key}/row`);
    assert.equal(child.set.h, 30);
    assert.equal(byId(child, `spaces/${key}/peek`), undefined, "actions can fade, but only an agent peeks");
    assert.deepEqual(column.inSight(), []);
  }
});

test("renaming a neighbour keeps the close offer live without expanding the agent or replacing the input", t => {
  const { cx, column, draw, el, hover } = agentColumn(t);
  draw().on.on_hover(true, cx);
  column.rename("t-b", cx);
  byId(draw(), "spaces/t-b/begin0").on.on_size_change({}, cx);
  const { fields } = column, { state } = fields.field;
  fields.set("spaces/t-b", "draft");
  state.set_selected_range({ start: 2, end: 4 });
  const before = draw();
  assert.equal(el(before, "b").on.on_hover, undefined);
  hover(true);
  for (const root of [draw(), draw()]) {
    const offer = byId(root, "spaces/t-a/b");
    assert.equal(offer.set.opacity, 1);
    assert.ok(byId(offer, "spaces/t-a/act/close"));
    assert.deepEqual(closeAt(root, "a"), closeAt(before, "a"));
    assert.equal(byId(root, "spaces/t-a/peek").set.opacity, 0);
    assert.equal(el(root).set.h, 30);
  }
  hover(false);
  assert.equal(byId(draw(), "spaces/t-a/b").set.opacity, 0);
  assert.equal(fields.field.state, state);
  assert.equal(fields.value("spaces/t-b"), "draft");
  assert.deepEqual(state.selected_range(), { start: 2, end: 4 });
});

test("late leave from a neighbour cannot close the next agent; no expansion while editing or dragging", t => {
  const { cx, column, draw, el, hover, next } = agentColumn(t);
  next.lead.cwd = "/w/lab";
  draw().on.on_hover(true, cx);
  hover(true); hover(true, "b"); hover(false);
  assert.deepEqual([el(draw()).set.h, el(draw(), "b").set.h], [30, 50]);
  column.editing = "t-b";
  assert.equal(el(draw(), "b").set.h, 30);
  column.editing = null;
  column.list.hand = { key: "t-a", on: true, y: 30 };
  assert.equal(el(draw(), "b").set.h, 30);
  column.list.hand = null;
  draw().on.on_hover(false, cx);
  assert.equal(el(draw(), "b").set.h, 30);
});

const remote = (id, name, machine = "vps") => ({ ...space(`/w/${id}`, { id, name, machine }) });
function machineView(spacesList, { rail = false } = {}) {
  const opened = [], tabs = [], spacesMade = [], cx = {};
  const view = {
    rail, fold: () => {}, iconOf: () => "house", editOf: () => null, dragOf: () => ({}),
    list: { menu: (c, key) => opened.push([c, key]) },
    world: { spaces: spacesList, machines: [{ name: "vps", layout: "ready" }, { name: "nas", layout: "ready" }] },
    spaceAt: id => view.world.spaces.find(s => s.id === id) ?? null,
    newTab: (sp, argv, c) => tabs.push([sp, argv, c]),
    newSpace: (machine, c, argv) => spacesMade.push([machine, c, argv]),
  };
  return { view, opened, tabs, spacesMade, cx };
}
const machineRow = (view, layout = "ready") => itemOf({ key: "m-vps", kind: "machine", lv: 0, scope: [], state: null, machine: "vps", layout, open: true, folds: true }, view);
const menuRows = menu => menu.rows({ go: f => f, opened: {} });

test("a ready remote machine: the hover + opens its menu, as the Menu key does", () => {
  h.options = {};
  const alpha = remote("a1", "alpha"), beta = remote("b2", "beta"), { view, opened, cx } = machineView([alpha, beta]);
  const item = machineRow(view);
  assert.deepEqual(item.acts.map(({ id, icon, name }) => ({ id, icon, name })), [{ id: "new", icon: "plus", name: "New space or terminal there" }]);
  item.acts[0].act(cx);
  assert.deepEqual(opened, [[cx, "m-vps"]]);
  // Keyboard/menu access: the row carries that same menu (Menu and Shift-F10 go through list.menu).
  assert.equal(typeof item.menu, "function");
  const menu = item.menu();
  assert.equal(menu.label, "vps");
  assert.deepEqual(menuRows(menu).map(r => r.name), ["New space there", "New terminal in alpha", "New terminal in beta"]);
});

test("the machine menu: New space there stays; a terminal names its space, and no other machine's", () => {
  h.options = {};
  const alpha = remote("a1", "alpha"), beta = remote("b2", "beta"), nas = remote("n1", "gamma", "nas"), local = space("/w/local", { id: "l1", name: "here", machine: null });
  const one = machineView([alpha]), oneRows = menuRows(machineRow(one.view).menu());
  assert.deepEqual(oneRows.map(r => r.name), ["New space there", "New terminal in alpha"]);
  const { view, tabs, spacesMade, cx } = machineView([local, alpha, nas, beta]), rows = menuRows(machineRow(view).menu());
  assert.deepEqual(rows.map(r => [r.key, r.name]), [["space", "New space there"], ["s-a1", "New terminal in alpha"], ["s-b2", "New terminal in beta"]]);
  assert.deepEqual(tabs, []); // Opening the menu chooses nothing: neither a space here, nor one on another machine.
  rows[2].act(cx);
  assert.deepEqual(tabs, [[beta, null, cx]]);
  rows[0].act(cx);
  assert.deepEqual(spacesMade, [["vps", cx, undefined]]);
  // No space there yet: space.new already opens a terminal, and the entry says so instead of offering a target.
  const none = machineView([]), only = menuRows(machineRow(none.view).menu());
  assert.deepEqual(only.map(r => r.name), ["New space there"]);
  assert.match(only[0].detail, /terminal/);
  only[0].act(none.cx);
  assert.deepEqual(none.spacesMade, [["vps", none.cx, undefined]]);
  assert.deepEqual(none.tabs, []);
});

test("the machine menu re-reads its targets: gone, moved or away is neither offered nor run", () => {
  h.options = {};
  const alpha = remote("a1", "alpha"), beta = remote("b2", "beta");
  const { view, tabs, spacesMade, cx } = machineView([alpha, beta]), menu = machineRow(view).menu(), rows = menuRows(menu);
  view.world.spaces = [alpha, { ...beta, machine: "nas" }];
  assert.deepEqual(menuRows(menu).map(r => r.name), ["New space there", "New terminal in alpha"]);
  rows[2].act(cx); // The entry made for beta, pressed after beta left this machine.
  assert.deepEqual(tabs, []);
  view.world.spaces = [];
  assert.deepEqual(menuRows(menu).map(r => r.name), ["New space there"]);
  rows[1].act(cx);
  assert.deepEqual(tabs, []);
  view.world.machines = [];
  assert.deepEqual(menuRows(menu), []);
  rows[0].act(cx);
  assert.deepEqual(spacesMade, []);
  view.world.spaces = [alpha]; // An implicit machine still exists through its spaces.
  assert.equal(menuRows(menu).length, 2);
  view.world.machines = [{ name: "vps", layout: "unavailable" }];
  assert.deepEqual(menuRows(menu), []);
  rows[0].act(cx); // Even New space there runs nothing on a machine now away.
  assert.deepEqual(spacesMade, []);
  // Away or connecting: no +, no menu. In the rail: no +, but the menu stays.
  for (const [layout, detail] of [["unavailable", "offline"], ["loading", "connecting…"]]) {
    const item = machineRow(view, layout);
    assert.deepEqual([item.detail, item.menu], [detail, undefined]);
    assert.deepEqual(item.acts ?? [], []);
  }
  const railItem = machineRow(machineView([alpha], { rail: true }).view);
  assert.deepEqual(railItem.acts ?? [], []);
  assert.equal(typeof railItem.menu, "function");
});

test("the main agent's row says working for a working sub-agent, seen or folded, and keeps its +n", () => {
  h.options = {};
  const helper = status => ({ id: "h1", parent: null, address: "h1", kid: null, name: "h1", type: null, program: null, status, since: null, cwd: null });
  const main = status => ({ id: "t1", space: "s1", label: "main", named: true, active: true, members: [], lead: { address: "t1", program: null, cwd: null, branch: null, since: null, status: "idle" }, own: null, all: status === "working" ? "working" : null, helpers: [helper(status)], shell: null });
  const worldOf = status => ({ spaces: [{ id: "s1", name: "s1", named: true, machine: null, branch: null, folder: "", active: true, tabs: [main(status)] }], machines: [] });
  const tabItem = (status, helpers) => itemOf(treeOf(worldOf(status), { rail: false, tabs: "current", helpers, open: {} }).find(row => row.kind === "tab"), view);
  const seen = tabItem("working", "everywhere");
  assert.deepEqual([seen.state, seen.front, seen.detail], ["working", true, ""], "selected, idle, its sub-agent in sight below");
  const folded = tabItem("working", "folded");
  assert.deepEqual([folded.state, folded.detail], ["working", "+1"]);
  assert.match(folded.say, /1 sub-agent/);
  assert.equal(tabItem("idle", "everywhere").state, null, "stopped: still");
});

test("open on the tab row is its hour drawn: by itself, by hand, folded, and never without an agent", () => {
  h.options = {};
  const aid = (id, status = "working", parent = null) => ({ id, parent, address: id, kid: null, name: id, type: null, program: null, status, since: null, cwd: null });
  const mk = (helpers, agent = true) => ({ spaces: [{ id: "s1", name: "s1", named: true, machine: null, branch: null, folder: "", active: true, tabs: [{ id: "t1", space: "s1", label: "main", named: true, active: true, members: [], lead: { address: "t1", program: null, cwd: null, branch: null, since: null, status: agent ? "idle" : null }, own: null, all: null, helpers, shell: null }] }], machines: [] });
  const rowsOf = (w, o = {}) => treeOf(w, { rail: false, tabs: "current", helpers: "everywhere", open: {}, ...o });
  const hours = rows => rows.filter(row => row.kind === "hour");
  const calls = [], folding = { ...view, fold: (key, on) => calls.push([key, on]) }, press = item => { calls.length = 0; item.unfold({}); return [...calls]; };
  const tabItemOf = rows => { const row = rows.find(r => r.kind === "tab"), item = itemOf(row, folding); return { row, item, asked: press(item) }; };
  // Spawned by itself: the chevron (open) and the keyboard's unfold agree with the hour drawn under it.
  let rows = rowsOf(mk([aid("h1")]));
  assert.deepEqual(rows.map(row => row.key), ["s-s1", "t-t1", "t-t1-h", "h-h1"], "the hour, once, before the sub-agent; every key unchanged");
  let { item, asked } = tabItemOf(rows);
  assert.deepEqual([item.open, item.unfold !== undefined, asked, hours(rows).map(row => row.key)], [true, true, [["t-t1", false]], ["t-t1-h"]]);
  const hourItem = itemOf(hours(rows)[0], folding);
  assert.deepEqual([hourItem.key, typeof hourItem.draw], ["t-t1-h", "function"], "the same row the manual unfold draws");
  // Finished by itself: closed again, no hour; the keyboard unfolding asks for open.
  rows = rowsOf(mk([aid("h1", "idle")]));
  ({ item, asked } = tabItemOf(rows));
  assert.deepEqual([rows.map(row => row.key), item.open, hours(rows), asked], [["s-s1", "t-t1"], false, [], [["t-t1", true]]]);
  // By hand before any spawn: open with its hour alone; folding it back from the keyboard clears the choice.
  rows = rowsOf(mk([]), { open: { "t-t1": true } });
  ({ item, asked } = tabItemOf(rows));
  assert.deepEqual([rows.map(row => row.key), item.open, hours(rows).map(row => row.key), asked], [["s-s1", "t-t1", "t-t1-h"], true, ["t-t1-h"], [["t-t1", null]]]);
  // Folded by hand: neither, and the +n is the detail the chevron and the count both read.
  rows = rowsOf(mk([aid("h1")]), { open: { "t-t1": false } });
  ({ item, asked } = tabItemOf(rows));
  assert.deepEqual([rows.map(row => row.key), item.open, item.detail, hours(rows), asked], [["s-s1", "t-t1"], false, "+1", [], [["t-t1", true]]]);
  // “More” by itself: open, its hour, and every busy sub-agent.
  rows = rowsOf(mk([aid("h1"), aid("h2"), aid("h3"), aid("h4")]), { open: { "t-t1-all": true } });
  assert.deepEqual([rows.map(row => row.key), tabItemOf(rows).item.open], [["s-s1", "t-t1", "t-t1-h", "h-h1", "h-h2", "h-h3", "h-h4"], true]);
  // No agent: sub-agents may open the chevron, but no hour is ever drawn for them.
  rows = rowsOf(mk([aid("h1")], false));
  assert.deepEqual([rows.map(row => row.key), tabItemOf(rows).item.open, hours(rows)], [["s-s1", "t-t1", "h-h1"], true, []]);
  rows = rowsOf(mk([aid("h1", "idle")], false), { open: { "t-t1": true } });
  assert.deepEqual([rows.map(row => row.key), hours(rows)], [["s-s1", "t-t1", "h-h1"], []]);
});

test("the idle badge follows row entry and exit, keyboard focus and the column leaving, only without a visible branch", t => {
  const { cx, column, draw, s } = agentColumn(t, { branch: "tooltip" });
  s.branch = "main";
  const header = () => byId(draw(), "spaces/s-s/row");
  const face = () => byId(header(), "spaces/s-s/badge/face");
  draw().on.on_hover(true, cx);
  const rest = face().set.left, hover = header().on.on_hover;
  assert.ok(rest > 0);
  const before = cx.notified;
  hover(true, cx); hover(true, cx);
  assert.equal(cx.notified, before + 1, "only the change of target redraws");
  assert.equal(face().set.left, 0);
  hover(false, cx);
  assert.equal(face().set.left, rest);
  assert.equal(face().moves.left.delay, 220);
  hover(true, cx);
  assert.equal(face().set.left, 0);
  assert.equal(face().moves.left, 200, "re-entry overrides the delayed return immediately");
  draw().on.on_hover(false, cx);
  assert.equal(face().set.left, rest, "even if the row missed its leave");
  column.nav.focus("s-s");
  assert.equal(face().set.left, 0, "the ring also clears the actions");
  h.options.branch = "beside";
  assert.equal(face(), undefined);
  assert.equal(typeof header().on.on_hover, "function", "the static badge stays put but the actions still fade");
  assert.ok(byId(header(), "spaces/s-s/badge"));
});

test("the idle badge, I and the menu toggle just idle tabs, without selecting or changing a saved fold", t => {
  const { cx, column, draw, first, next, s } = agentColumn(t, { motion: false });
  s.active = false;
  s.tabs.unshift(tab("plain", "/w"));
  first.members.push({ status: "idle" });
  column.open["s-s"] = false;
  const header = () => column.list.item("s-s"), keys = () => column.rows.map(r => r.key);
  const runs = h.runs.length;
  draw().on.on_hover(true, cx);
  draw();
  const badge = header().badge, menu = header().menu(), idle = () => menuRows(menu).find(r => r?.key === "idle");
  assert.deepEqual([badge.icon, badge.count, badge.name, idle().detail, keys()], ["bot", 3, "Show 3 idle agents", "I", ["s-s"]]);
  badge.act(cx);
  draw();
  assert.deepEqual(keys(), ["s-s", "t-a", "t-b"]);
  assert.deepEqual([header().open, idle().name], [false, "Hide 3 idle agents"]);
  idle().act(cx);
  draw();
  assert.deepEqual(keys(), ["s-s"]);
  column.nav.focus("s-s");
  assert.ok(column.nav.key({ keystroke: "i" }, cx));
  draw();
  assert.deepEqual(keys(), ["s-s", "t-a", "t-b"]);
  assert.equal(column.open["s-s"], false);
  assert.equal(h.runs.length, runs);
  header().unfold(cx); draw();
  assert.deepEqual(keys(), ["s-s", "t-plain", "t-a", "t-b"]);
  header().unfold(cx); draw();
  assert.deepEqual(keys(), ["s-s"], "the chevron folds the entire space again");
  first.members = []; next.members = [];
  draw();
  assert.deepEqual([header().badge, header().keys.i, idle()], [undefined, undefined, undefined]);
  badge.act(cx); draw();
  assert.deepEqual(keys(), ["s-s"], "stale button after idle agents disappeared");
});

test("in an open space the badge cycles the visible idle tabs without switching tabs; rail keeps its menu", t => {
  const { cx, column, draw, s, first } = agentColumn(t, { motion: false });
  s.tabs.splice(1, 0, tab("plain", "/w"));
  first.members.push({ status: "idle" });
  const runs = h.runs.length, header = () => column.list.item("s-s");
  draw();
  assert.equal(header().badge.name, "Find 3 idle agents");
  for (const expected of ["t-a", "t-b", "t-a"]) {
    header().badge.act(cx); draw();
    assert.equal(column.ring, expected);
  }
  s.active = false; h.options = { tabs: "every" };
  draw();
  menuRows(header().menu()).find(r => r?.key === "idle").act(cx); draw();
  assert.equal(column.ring, "t-b");
  assert.equal(h.runs.length, runs);
  column.nav.width = 56;
  draw();
  assert.deepEqual([header().badge, header().keys.i, header().title], [undefined, undefined, "app, 3 idle agents"]);
  assert.deepEqual(menuRows(header().menu()).filter(r => r && r.key.startsWith("t-")).map(r => r.key), ["t-a", "t-plain", "t-b"]);
});

test("a space's + and N open its dedicated creation menu, unlike …; for that space even inactive, re-read when pressed", () => {
  h.options = {};
  const cx = {}, opened = [], created = [], made = [], spacesMade = [], looked = [], askedFor = [];
  const pi = { key: "pi", name: "Pi", run: ["pi"], installed: true }, old = { key: "old", name: "Old", run: ["old"], installed: false };
  const inactive = space("/w/inactive", { id: "s2", name: "far", machine: "vps", active: false }), other = space("/w/other", { id: "s3", name: "near", machine: null, active: true });
  const v = {
    rail: false, fold: () => {}, iconOf: () => "house", editOf: () => null, dragOf: () => ({}), rename: () => {}, closeSpace: () => {},
    list: { item: () => null, menu: (c, key, byKeys) => opened.push([c, key, byKeys]) }, arms: { drop: () => {}, is: () => false }, icons: { open: () => {} },
    openNewFor: (id, c, key, byKeys) => created.push([id, c, key, byKeys]),
    agents: { look: m => looked.push(m), of: m => { askedFor.push(m); return { list: [pi, old], failed: false }; } },
    world: { spaces: [inactive, other], machines: [] }, spaceAt: id => v.world.spaces.find(s => s.id === id) ?? null,
    newTab: (sp, argv, c) => made.push([sp, argv, c]), newSpace: (m, c, argv) => spacesMade.push([m, c, argv]),
  };
  const item = itemOf(row(inactive, { key: "s-s2" }), v);
  assert.deepEqual(item.acts.map(({ id, name }) => ({ id, name })), [{ id: "new", name: "New terminal or agent here" }, { id: "more", name: "More" }]);
  item.acts[0].act(cx); item.keys.n(cx); item.acts[1].act(cx);
  assert.deepEqual(created, [["s2", cx, "s-s2", undefined], ["s2", cx, "s-s2", true]], "the + by pointer and N by keyboard open the creation menu");
  assert.deepEqual(opened, [[cx, "s-s2", undefined]], "… alone opens the space's own menu: not the same");
  assert.deepEqual(made, []);
  const menu = newMenu(v, "s2"), rows = menuRows(menu);
  assert.equal(menu.label, "New in far");
  assert.deepEqual(looked, ["vps"]); assert.deepEqual(askedFor, ["vps"]);
  assert.deepEqual(rows.filter(Boolean).map(r => r.name), ["Terminal", "Pi"], "as the global +, less Space; installed agents of this space's machine, not ones that are not");
  const spaceRows = menuRows(item.menu());
  assert.deepEqual(spaceRows.filter(Boolean).map(r => r.name), ["New terminal or agent here…", "Rename", "Icon…", "Close the space"], "the … menu offers the choice, by opening the same dedicated menu");
  spaceRows[0].act(cx);
  assert.equal(created.length, 3); assert.deepEqual(created[2], ["s2", cx, "s-s2", undefined]);
  const fresh = { ...inactive };
  v.world.spaces = [fresh, other];
  rows[0].act(cx); rows[1].act(cx);
  assert.deepEqual(made, [[fresh, null, cx], [fresh, ["pi"], cx]], "pressed for the space now there, though inactive");
  v.agents.of = () => ({ list: [], failed: false });
  assert.equal(menuRows(menu)[1].name, "Looking for agents…");
  v.world.spaces = [other];
  rows[0].act(cx); rows[1].act(cx);
  assert.equal(made.length, 2, "a space gone since the menu was drawn starts nothing");
  assert.deepEqual(spacesMade, [], "and no space is made in its place");
  assert.deepEqual(menuRows(menu), []);
});

test("the global choice re-reads its space when pressed; gone, it starts nothing unless there was no space to begin with", () => {
  h.options = {};
  const cx = {}, made = [], spacesMade = [];
  const active = space("/w/active", { id: "s9", name: "here", machine: null, active: true });
  const v = { agents: { look: () => {}, of: () => ({ list: [], failed: false }) }, world: { spaces: [active], machines: [] }, spaceAt: id => v.world.spaces.find(s => s.id === id) ?? null, newTab: (sp, argv, c) => made.push([sp, argv, c]), newSpace: (m, c, argv) => spacesMade.push([m, c, argv]) };
  const [terminal] = menuRows(newMenu(v));
  const fresh = { ...active };
  v.world.spaces = [fresh];
  terminal.act(cx);
  assert.deepEqual(made, [[fresh, null, cx]]);
  v.world.spaces = [];
  terminal.act(cx);
  assert.deepEqual(made, [[fresh, null, cx]], "the space it was opened for is gone: nothing starts");
  assert.deepEqual(spacesMade, []);
  const [first] = menuRows(newMenu(v));
  first.act(cx);
  assert.deepEqual(spacesMade, [[null, cx, null]], "opened with no space at all: a space is made, as before");
});

test("closing a tab is at once by ×, Delete, middle and menu; never confirmed, so a last tab is Herdr's to ask", () => {
  h.options = {};
  const cx = { notify() {} }, closed = [];
  const t1 = tab("t1", "/w/x"), sp2 = space("/w/x", { tabs: [t1, tab("t2", "/w/x")] });
  const v = { rail: false, fold: () => {}, editOf: () => null, dragOf: () => ({}), rename: () => {}, showTab: () => {}, twice: () => { throw new Error("a second press"); }, closeTab: (t, c) => closed.push([t, c]), arms: { drop: () => {}, is: () => false }, tabAt: id => sp2.tabs.some(t => t.id === id) ? { space: sp2, tab: t1 } : null };
  const item = itemOf({ key: "t-t1", kind: "tab", lv: 1, scope: [], state: null, space: sp2, tab: t1 }, v);
  assert.equal(item.acts[0].sure, undefined);
  item.acts[0].act(cx); item.keys.delete(cx); item.middle(cx);
  const close = menuRows(item.menu()).find(r => r.key === "close");
  assert.deepEqual([close.name, close.sure], ["Close the tab", undefined]);
  close.act(cx);
  assert.deepEqual(closed, [[t1, cx], [t1, cx], [t1, cx], [t1, cx]], "each path, on the first press");
  const col = Object.create(Column.prototype);
  col.world = { spaces: [sp2], machines: [] }; col.dropped = new Set();
  h.runs.length = 0;
  col.closeTab(t1, cx);
  assert.deepEqual(h.runs, [["tab.close", { id: "t1" }]], "ordinary: not confirmed either, in case it is the last tab by then");
  assert.ok(col.dropped.has("t-t1"));
  h.runs.length = 0; col.dropped.clear();
  col.world = { spaces: [{ ...sp2, tabs: [t1] }], machines: [] };
  col.closeTab(t1, cx);
  assert.deepEqual(h.runs, [["tab.close", { id: "t1" }]]);
  assert.equal(col.dropped.size, 0, "not dropped before the answer");
  h.runs.length = 0;
  col.world = { spaces: [], machines: [] };
  col.closeTab(t1, cx);
  assert.deepEqual(h.runs, [], "a tab gone since its row was drawn closes nothing");
});

test("a new tab names its space at the host even when inactive, and a gone space starts nothing", () => {
  h.options = {};
  const cx = { notify() {}, timer: { after() {} } }, col = Object.create(Column.prototype), opened = [];
  const inactive = space("/w/inact", { id: "s7", active: false });
  Object.assign(col, { world: { spaces: [inactive], machines: [] }, waits: [], nav: { keyboard: true }, dropped: new Set(), agents: { look() {}, of: () => ({ list: [], failed: false }) }, floats: { open: (_c, slot, spec, at, byKeys) => opened.push([slot, spec.label, at, byKeys]) }, list: { width: 272, rowId: key => `spaces/${key}`, item: key => ({ key, lv: 0 }) } });
  col.openNewFor("s7", cx, "s-s7", true);
  assert.deepEqual([opened[0][0], opened[0][1], opened[0][3]], ["spaces/s-s7/menu", "New in app", true]);
  assert.equal(typeof opened[0][2].y, "number");
  col.openNewFor("gone", cx, "s-gone");
  assert.equal(opened.length, 1, "a gone space opens no creation menu");
  h.runs.length = 0;
  col.newTab(inactive, null, cx);
  assert.deepEqual(h.runs, [["tab.new", { space: "s7" }]]);
  h.runs.length = 0;
  col.newTab({ ...inactive, id: "gone" }, ["pi"], cx);
  assert.deepEqual(h.runs, []);
});

test("the tab dates the state it shows, not a resting pane underneath it", () => {
  const now = Date.now(), s = space("/w/plain"), t = s.tabs[0];
  Object.assign(t.lead, { status: "idle", since: now - 20 * 60_000 });
  const detail = (status, helpers, history) => {
    t.helpers = [{ id: "c", parent: null, owner: "t", status, since: now - 3 * 60_000 }];
    const row = treeOf({ spaces: [s], machines: [] }, { rail: false, tabs: "current", helpers, open: {} }).find(r => r.kind === "tab");
    return itemOf(row, { ...view, history }).detail;
  };
  assert.equal(detail("working", "everywhere"), "3 min");
  assert.equal(detail("working", "everywhere", { v: 1, helpers: { t: [[now - 8 * 60_000, "working"]] } }), "8 min");
  assert.match(detail("blocked", "folded"), /^\+1\s+3 min$/);
});

test("a helper's earlier start never dates the tab before its agent was unblocked", ctx => {
  const now = 10 * 36e5, ago = minutes => now - minutes * 60_000, s = space("/w/plain"), t = s.tabs[0];
  ctx.mock.method(Date, "now", () => now);
  Object.assign(t.lead, { status: "idle", since: ago(2) });
  t.members = [t.lead];
  t.helpers = [{ id: "c", parent: null, owner: "t", status: "working", since: ago(10) }];
  const history = { v: 1, agents: { t: [[ago(5), "blocked"], [ago(2), "idle"]] }, helpers: { t: [[ago(10), "working"]] } };
  const rows = treeOf({ spaces: [s], machines: [] }, { rail: false, tabs: "current", helpers: "everywhere", open: {} });
  const detail = () => itemOf(rows.find(r => r.kind === "tab"), { ...view, history }).detail;
  assert.equal(detail(), "2 min");
  history.agents.t[1][0] = now;
  assert.equal(detail(), "now");
});

test("the hour and duration follow the working helper's pane, not the first idle pane", ctx => {
  const now = 10 * 36e5, s = space("/w/plain"), t = s.tabs[0];
  ctx.mock.method(Date, "now", () => now);
  Object.assign(t.lead, { address: "q", status: "idle" });
  t.members = [t.lead, { address: "a", status: "idle" }];
  t.helpers = [{ id: "c", parent: null, owner: "a", status: "working", since: now - 60_000 }];
  const history = { v: 1, agents: { q: [[now - 36e5, "idle"]], a: [[now - 36e5, "idle"]] }, helpers: { a: [[now - 8 * 60_000, "working"]] } };
  const rows = treeOf({ spaces: [s], machines: [] }, { rail: false, tabs: "current", helpers: "everywhere", open: {} });
  const shown = kind => itemOf(rows.find(r => r.kind === kind), { ...view, history });
  assert.equal(shown("tab").detail, "8 min");
  const strip = byId(shown("hour").draw(300), "hour t-t-h");
  assert.deepEqual(strip.kids.map(part => part.set.h), [2, 5], "idle then working");
});
