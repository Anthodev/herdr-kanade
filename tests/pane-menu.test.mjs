// The corners of the window, and what the menus of a pane offer.
import { host, makeCx, tree } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// What this mod asks of Herdr besides the common stub.
const h = Object.assign(host, { panes: [], terminals: [], spaces: [], rows: [], window: { platform: "linux", buttons: true, visible: true } });
const HERDR = `export * from "herdr-stub"; const h = globalThis.kanadeHost;
export const panes = () => h.panes, terminals = () => h.terminals, spaces = () => h.spaces, window = () => h.window, exec = async (...a) => h.exec?.(...a) ?? { code: 1, stdout: "", stderr: "" }, hc = exec;
export const terminalRows = (_t, from, count) => ({ total: h.rows.length, rows: h.rows.slice(from, from + count) });`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });

const at = "../mods/kanade-pane/";
const { away, cornerButtons, roomFor, topRight } = await import(`${at}corner.js`);
const { equalizePlan } = await import(`${at}equalize.js`);
const { filesFolder } = await import(`${at}repo.js`), { folderOf, helpersOf, nameOf, telling } = await import(`${at}facts.js`);
const { changesOf, linksFor, headRows, lookAt, terminalRowsOf, whereOf } = await import(`${at}menu.js`);
const { linksIn } = await import(`${at}links.js`);
const { parseEnviron, parsePs, parseStat, descendants } = await import(`${at}context-io.js`);
const { Arms } = await import(`${at}arm.js`);

const block = (id, size) => ({ type: "block", id, content: { terminal: `t${id}` }, ...(size && { size }) }), row = (id, ...children) => ({ type: "row", id, children }), column = (id, ...children) => ({ type: "column", id, children });
const doc = root => ({ spaces: [{ id: "s", tabs: [{ id: "tab", root }] }] }), members = (...ids) => ids.map(pane => ({ pane, tab: "tab", terminal: `t${pane}`, zoomed: false, program: { key: "shell", name: "zsh", shell: true } }));

test("one pane, and only one, stands at the top right", () => {
  const cases = [[row("r", block("a")), "a"], [row("r", block("a"), block("b")), "b"], [column("r", block("a"), block("b")), "a"], [row("r", block("a"), column("c", block("b"), block("d"))), "b"],
    [column("r", row("c", block("a"), block("b")), block("d")), "b"], [column("r", row("c", block("a"), column("e", row("f", block("b"), block("d")), block("g"))), block("i")), "d"]];
  const ids = node => node.children ? node.children.flatMap(ids) : [node.id];
  for (const [root, top] of cases) assert.deepEqual(topRight(members(...ids(root)), doc(root), null), { pane: top, sure: true }, top);
});
test("a pane that fills the space has every corner; an unknown place is the first pane's", () => {
  const two = members("a", "b"); two[0].zoomed = true;
  assert.equal(topRight(two, doc(row("r", block("a"), block("b"))), null).pane, "a");
  assert.deepEqual(topRight(members("a", "b"), null, null), { pane: "a", sure: false }); assert.deepEqual(topRight([], null, null), { pane: null, sure: true });
  assert.equal(topRight(members("a", "b"), doc(row("r", block("a"), block("b", { px: 40 }))), null).pane, "a");
});
test("while the document is late, the last tree is used without the panes that went", () => {
  const old = doc(row("r", block("a"), column("c", block("b"), block("d"))));
  assert.deepEqual(topRight(members("a", "d"), old, null), { pane: "d", sure: false }); assert.deepEqual(topRight(members("a", "b", "d", "new"), old, null), { pane: "b", sure: false });
  // On another machine the document says its own ids.
  const far = members("a", "b").map(p => ({ ...p, pane: `vps/${p.pane}`, tab: "vps/tab" }));
  assert.deepEqual(topRight(far, doc(row("r", block("a"), block("b"))), "vps"), { pane: "vps/b", sure: true });
});
test("the buttons are those of the column that is away", () => {
  const layout = { id: "root", children: [{ id: "sidebar", hidden: true }, { id: "work" }, { id: "right" }] };
  assert.equal(away("sidebar", layout), true); assert.equal(away("right", layout), false); assert.equal(away("right", null), false);
  const ids = where => cornerButtons(where).flatMap(el => [...tree(el)].map(e => e.set.id)).filter(id => id && !id.includes("/"));
  assert.deepEqual(ids({ left: false, right: false }), []); assert.deepEqual(ids({ left: true, right: false }), ["unfold"]); assert.deepEqual(ids({ left: false, right: true }), ["column", "min", "max", "shut"]);
  const s = { act: 26 }; assert.deepEqual(roomFor({ left: false, right: false }, s), { left: 0, right: 0 }); assert.equal(roomFor({ left: true, right: false }, s).left, 32);
  // A Mac draws its own, on the left: more room there, none here.
  h.window = { platform: "macos", buttons: false }; assert.deepEqual(ids({ left: false, right: true }), ["column"]); assert.equal(roomFor({ left: true, right: true }, s).left, 98); h.window = { platform: "linux", buttons: true, visible: true };
});
test("equal panes: each node by how many it holds, and nothing for a tree that isn't theirs", () => {
  const root = row("r", block("a"), column("c", block("b"), block("d")));
  assert.deepEqual(equalizePlan(doc(root), "tab", null, ["a", "b", "d"]), [{ id: "a", weight: 1 }, { id: "c", weight: 2 }]); assert.deepEqual(equalizePlan(doc(row("r", block("a"), block("b"))), "tab", null, ["a", "b"]), []);
  assert.equal(equalizePlan(doc(root), "tab", null, ["a", "d", "b"]), null); assert.equal(equalizePlan(null, "tab", null, ["a"]), null); assert.equal(equalizePlan(doc(row("r", block("a"), block("b", { px: 3 }))), "tab", null, ["a", "b"]), null);
});

test("what a head says: a name someone gave, what an agent works on, a program", () => {
  const agent = { key: "claude", name: "Claude Code", agent: true }, p = more => ({ terminal: "t1", name: null, title: "", program: agent, ...more });
  assert.equal(nameOf(p({ name: " api " })), "api"); assert.equal(nameOf(p({ title: "✳ Fix the login" })), "Fix the login"); assert.equal(nameOf(p({ title: "t1" })), "Claude Code"); assert.equal(nameOf(p({ title: "me: ~/x", program: { name: "zsh", shell: true } })), "zsh");
  assert.equal(nameOf({ terminal: null, mod: "board", title: "" }), "board"); assert.equal(nameOf(undefined), "Terminal"); assert.equal(telling("~/code", "t1", agent), "");
  assert.equal(folderOf("/home/me/code", "/home/me"), "~/code"); assert.equal(folderOf("/home/me", "/home/me"), "~"); assert.equal(folderOf("/home/meg", "/home/me"), "/home/meg"); assert.equal(folderOf(null, ""), "");
  // The folder Files shows; the rest of the rule is in files-page.test.mjs, with that of Files.
  for (const [cwd, folder, shown] of [["/w/a/src", "/w/a", "/w/a"], ["/w/a", "/w/a/", "/w/a/"], ["/w/ab", "/w/a", "/w/ab"], ["/home/me/x", "/home/me", "/home/me/x"], ["/x", "/", "/x"], ["/x", "", "/x"], ["C:\\w\\a\\b", "C:\\w\\a", "C:\\w\\a"]]) assert.equal(filesFolder(cwd, folder, "/home/me", ""), shown, cwd);
});
test("sub-agents: with a terminal and no pane of their own, then without one", () => {
  const live = { state: "live", parent: "t1" }, kid = { id: "k", root: "t1", parent: "t1", name: "Look", program: "pi", status: "working", since: 5, can: ["read"] };
  const list = helpersOf("t1", [{ ...live, address: "t2", name: "one" }, { ...live, address: "t3" }, { ...live, address: "t4", state: "exited" }, { ...live, address: "t5", parent: "t2" }], [kid, { ...kid, id: "k2", parent: "k" }], new Set(["t3"]));
  assert.deepEqual(list.map(x => [x.id, Boolean(x.kid)]), [["t2", false], ["k", true]]); assert.deepEqual(helpersOf(null, [], [kid], new Set()), []);
});

const cells = text => ({ cells: [...text].map(c => ({ text: c, wide: false })), wrapped: false });
const menu = (opened = {}) => { const m = { arms: new Arms(), opened, flip: key => { opened[key] = !opened[key]; }, go: f => cx => { m.closed = true; f(cx); } }; return m; };
const keys = rows => rows.filter(Boolean).map(r => r.key), find = (rows, key) => rows.find(r => r && r.key === key);
function scene(ids = ["a", "b"]) {
  h.panes = members(...ids); Object.assign(h.panes[0], { cwd: "/home/me/code", branch: "main" }); h.terminals = h.panes.map(p => ({ address: p.terminal, rows: 5, state: "live" })); h.spaces = [{ id: "s", name: "code", machine: null, tabs: [{ id: "tab" }] }];
  h.keys = [{ section: "global", keys: "ctrl-alt-r", action: "pane.split:right" }]; h.runs = []; h.shared = {}; h.options = {}; h.rows = [];
}
test("the menu of a head: branch, folder, context, sub-agents, then what can be done, with the person's keys", () => {
  scene(); h.terminals.push({ address: "t9", parent: "ta", state: "live", name: "helper", status: "blocked" });
  const cx = { ...makeCx(), write_to_clipboard: text => { h.copied = text; } }, m = menu(), rows = headRows(m, "a", { share: 85, repo: true, changes: "2 files +3" });
  assert.deepEqual(keys(rows), ["branch", "dir", "ctx", "h-t9", "right", "down", "zoom", "close"]); assert.equal(find(rows, "right").detail, "Ctrl Alt R"); assert.equal(find(rows, "down").detail, "");
  assert.equal(find(rows, "ctx").detail, "85% used"); assert.equal(find(rows, "ctx").gauge.past, true); assert.equal(find(rows, "h-t9").state, "blocked");
  find(rows, "dir").act(cx); assert.equal(h.copied, "/home/me/code");
  find(rows, "h-t9").act(cx); assert.equal(h.runs.at(-1)[0], "kanade-quick.peek:t9");
  h.shared = { "kanade.mods": { v: 1, on: { quick: false }, order: [] } }; find(rows, "h-t9").act(cx); assert.deepEqual(h.runs.at(-1), ["terminal.peek", { terminal: "t9" }]);
  scene(["a"]); assert.deepEqual(keys(headRows(menu(), "a", { share: null, repo: true, changes: "" })), ["branch", "dir", "right", "down", "close"]); assert.deepEqual(headRows(menu(), "gone", { share: null, repo: true, changes: "" }), []);
});
/** jj says this of a folder; the other ones have no repository. */
const inJj = places => { h.asked = []; h.exec = (cmd, args, { cwd }) => { h.asked.push([cmd, args, cwd]); const said = cmd === "jj" && places[cwd]; return said ? { code: 0, stdout: args.at(-1) === "root" ? `${said.top ?? cwd}\n` : `${JSON.stringify(args.some(a => a.includes("stat")) ? said.total : { wc: true, id: "kkmpptxz", at: "", marks: [], ...said })}\n`, stderr: "" } : { code: cmd === "jj" ? 1 : 128, stdout: "", stderr: cmd === "jj" ? "Error: There is no jj repo in \".\"" : "fatal: not a git repository" }; }; };
test("the repository in the menu of a head: the right word, its place kept, no row without one", async () => {
  const at = (cwd, repo = true, changes = "") => { scene(["a"]); Object.assign(h.panes[0], { cwd, branch: null }); return find(headRows(menu(), "a", { share: null, repo, changes }), "branch"); }, said = row => [row.name, row.detail, row.title, row.say];
  inJj({ "/w/jj": { marks: ["trial"], at: "fix@" }, "/w/none": {} });
  for (const cwd of ["/w/jj", "/w/none", "/w/plain"]) { const row = at(cwd); assert.match(row.name, /^Looking/); assert.equal(whereOf(h.panes[0]), undefined); await lookAt(h.panes[0]); assert.equal(at(cwd).icon, row.icon); }
  assert.deepEqual(said(at("/w/jj", true, "2 files +3 −1")), ["trial", "2 files +3 −1", "bookmark trial, workspace fix", "bookmark trial, workspace fix, 2 files +3 −1"]);
  assert.deepEqual(said(at("/w/none", true, "no changes")), ["@ kkmpptxz", "no changes", "change kkmpptxz", "change kkmpptxz, no changes"]);
  assert.equal(at("/w/plain").name, "No repository"); assert.equal(at("/w/plain", false), undefined); assert.equal(whereOf(h.panes[0]), null); assert.equal(whereOf(undefined), null);
  // git: Herdr's branch, before anything is read.
  scene(["a"]); assert.equal(find(headRows(menu(), "a", { share: null, repo: true, changes: "" }), "branch").say, "branch main");
  at("/w/jj"); h.options = { hide_names: true };
  const secret = find(headRows(menu(), "a", { share: null, repo: true, changes: "" }), "branch"); assert.doesNotMatch(said(secret).join("\n"), /trial|workspace fix$/m); assert.match(secret.say, /^bookmark .+, workspace /); h.options = {}; h.exec = null;
});
test("how much changed: the folder of Files, unless the pane is in a repository of its own; nothing written but there", async () => {
  const total = n => ({ files: Array.from({ length: n }, (_, i) => `f${i}`), conflicts: [], stat: [] }), quiet = ([, args]) => args.includes("--ignore-working-copy");
  inJj({ "/r/app": { marks: ["m"], total: total(3) }, "/r/app/src": { marks: ["m"], total: total(1), top: "/r/app" }, "/r/app/inner": { marks: ["m"], total: total(2) }, "/r/app/inner/lib": { marks: ["m"], total: total(1), top: "/r/app/inner" }, "/r/out": { marks: [], total: total(4) }, "/r/out/lib": { marks: [], total: total(1), top: "/r/out" } });
  const at = async cwd => { scene(["a"]); Object.assign(h.panes[0], { cwd, branch: null }); h.spaces[0].folder = "/r/app"; h.asked = []; const text = await changesOf(h.panes[0]); return [text, h.asked.filter(call => call[0] === "jj" && !quiet(call)).map(call => call[2])]; };
  assert.deepEqual(await at("/r/app"), ["3 files", ["/r/app"]]); assert.deepEqual(await at("/r/app/src"), ["3 files", ["/r/app"]]); // The same words in both: only where it begins tells them apart.
  assert.deepEqual(await at("/r/app/inner"), ["2 files", ["/r/app/inner"]]); assert.deepEqual(await at("/r/app/inner/lib"), ["2 files", ["/r/app/inner"]]); assert.deepEqual(await at("/r/out/lib"), ["4 files", ["/r/out"]]); assert.deepEqual((await at("/r/else"))[0], "");
  h.asked = []; await lookAt({ ...h.panes[0], cwd: "/r/new" }); assert.ok(h.asked.length > 0 && h.asked.filter(([cmd]) => cmd === "jj").every(quiet)); h.exec = null;
});
const paneMenus = [m => headRows(m, "a", { share: null, repo: true, changes: "" }), m => terminalRowsOf(m, { pane: "a", terminal: "ta" }, [])];
test("closing a split still asks twice, even zoomed, in both menus", () => {
  for (const rowsOf of paneMenus) for (const zoomed of [false, true]) {
    scene(); h.panes[0].zoomed = zoomed; const cx = makeCx(), m = menu();
    find(rowsOf(m), "close").act(cx); assert.deepEqual(h.runs, []); assert.ok(!m.closed); assert.equal(find(rowsOf(m), "close").name, "Press again to close it");
    find(rowsOf(m), "close").act(cx); assert.deepEqual(h.runs, [["pane.close", { pane: "a" }]]); assert.ok(m.closed);
  }
});
test("both menus close a lone pane as its tab on the first press, leaving the last tab's confirmation to Herdr", () => {
  for (const rowsOf of paneMenus) for (const last of [false, true]) {
    scene(["a"]); const m = menu();
    if (!last) h.spaces[0].tabs.push({ id: "other", settled: true });
    h.spaces.unshift({ id: "front", active: true, tabs: [{ id: "shown" }] });
    h.panes.unshift({ pane: "b", tab: "shown", focused: true });
    h.keys.push({ section: "global", keys: "ctrl-shift-x", action: "pane.close" });
    const close = find(rowsOf(m), "close");
    assert.equal(close.name, last ? "Close space…" : "Close"); assert.equal(close.detail, "Ctrl Shift X");
    close.act(makeCx()); assert.ok(m.closed); assert.deepEqual(h.runs, [["tab.close", { id: "tab" }]]);
  }
});
test("Close checks the clicked pane again: a new split survives and a missing target closes nothing", () => {
  for (const rowsOf of paneMenus) {
    scene(["a"]); const m = menu(), cx = makeCx(), close = find(rowsOf(m), "close");
    h.panes.push(...members("b")); close.act(cx);
    assert.deepEqual(h.runs, []); assert.ok(!m.closed);
    h.panes.shift(); close.act(cx); assert.deepEqual(h.runs, []);
    scene(); const split = find(rowsOf(menu()), "close"); h.panes.pop(); split.act(cx);
    assert.deepEqual(h.runs, [["tab.close", { id: "tab" }]]);
  }
});
test("a right click in a window over the rest: nothing that would go to the pane behind", () => {
  scene(); h.terminals.push({ address: "t9", rows: 5, state: "live" });
  assert.deepEqual(keys(terminalRowsOf(menu(), { pane: "block-1", terminal: "t9" }, [])), ["all", "clicks"]);
});
test("a right click: what goes to the terminal in front goes to the one that was pressed", () => {
  scene(); const cx = makeCx(), target = { pane: "b", terminal: "tb" }, rows = terminalRowsOf(menu(), target, []);
  assert.equal(find(rows, "copy").act, undefined); assert.equal(find(rows, "copy").detail, "nothing selected");
  find(rows, "paste").act(cx); assert.deepEqual(h.runs.map(([name]) => name), ["pane.focus", "terminal.paste", "pane.focus"]); assert.equal(h.runs[0][1].pane, "b");
  h.terminals[1].selection = { start: { row: 0, col: 0 }, end: { row: 0, col: 3 } }; assert.ok(find(terminalRowsOf(menu(), target, []), "copy").act);
});
test("links: those written, without the sentence around them; one opens at once, several unfold", () => {
  assert.deepEqual(linksIn("see https://a.dev/x_(y)?q=1, or (http://localhost:5173/z). https://a.dev/x_(y)?q=1 file:///etc javascript:1 https://"), ["https://a.dev/x_(y)?q=1", "http://localhost:5173/z"]);
  scene(); h.rows = [cells("go to https://exa"), cells("mple.dev/a ")]; h.rows[0].wrapped = true;
  const target = { pane: "a", terminal: "ta" }, opened = [], cx = { ...makeCx(), open_url: url => opened.push(url) };
  assert.deepEqual(linksFor(target), ["https://example.dev/a"]);
  find(terminalRowsOf(menu(), target, linksFor(target)), "link").act(cx); assert.deepEqual(opened, ["https://example.dev/a"]);
  const m = menu(), two = ["https://a.dev", "https://b.dev"]; assert.ok(!keys(terminalRowsOf(m, target, two)).includes("link https://a.dev")); find(terminalRowsOf(m, target, two), "links").act(cx); assert.equal(find(terminalRowsOf(m, target, two), "link https://b.dev").name, "b.dev");
});
test("hidden names: nothing of the person's is written in a menu", () => {
  scene(); h.options = { hide_names: true }; h.panes[0].branch = "secret-branch"; h.terminals.push({ address: "t9", parent: "ta", state: "live", name: "secret helper" });
  const said = JSON.stringify([headRows(menu(), "a", { share: 10, repo: true, changes: "" }), terminalRowsOf(menu({ links: true }), { pane: "a", terminal: "ta" }, ["https://secret.dev", "https://secret.org"])].map(rows => rows.filter(Boolean).map(({ name, detail, title, say }) => ({ name, detail, title, say }))));
  assert.doesNotMatch(said, /secret|\/home|~\/code/);
  h.options = {};
});
test("what the programs of the computer answer", () => {
  assert.deepEqual(parseEnviron("A=1\0HC_TERMINAL_ID=t1\0TOKEN=x=y\0", ["HC_TERMINAL_ID"]), { HC_TERMINAL_ID: "t1" }); assert.equal(parseEnviron(null, []), null);
  assert.deepEqual(parsePs("claude HOME=x HC_TERMINAL_ID=t1 CLAUDE_CONFIG_DIR=/a b/c SECRET=1\n", ["HC_TERMINAL_ID", "CLAUDE_CONFIG_DIR"]), { HC_TERMINAL_ID: "t1", CLAUDE_CONFIG_DIR: "/a b/c" });
  assert.deepEqual(parseStat("12 1.5\n"), { size: 12, mtime: 1500 }); assert.equal(parseStat("no"), null); assert.deepEqual(descendants("1 0\n 10 1\n11 10\n12 11\n13 1\n", 10), [10, 11, 12]);
});
