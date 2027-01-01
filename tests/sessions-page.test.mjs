// kanade-sessions: when it reads, the rows it makes of it, and what they do.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import { host, makeCx, texts, tick } from "./lib-stubs.mjs";

// Herdr as lib-stubs says it, with the agents; the reading replaced whole, the rest of sessions.js as it is.
const HERDR = `export * from "herdr-stub"; const h = globalThis.kanadeHost;
export const props = () => h.props, agents = () => h.agents, panes = () => h.panes, terminals = () => [], notify = n => { h.notes.push(n); }, exec = async (c, a) => ({ code: h.gone ? 1 : 0, stdout: "", stderr: "" }), hc = async () => ({}), window = () => ({ platform: "linux", visible: true, active: h.front });`;
const SESSIONS = `export * from "sessions-real"; const h = globalThis.kanadeHost;
export const listSessions = async o => { h.lists.push(o); if (h.fails) throw new Error("away"); return { sessions: h.sessions.slice(0, o.most), more: h.more || h.sessions.length > o.most }; }, liveSessions = async () => new Map(h.live), readExtract = async s => { h.reads.push(s.path); if (h.fails) throw new Error("no"); return h.extract; };`;
// The repo top the page asks for, answered by hand: a string in h.tops ("" = surely none), or a gate in h.topGates.
const REPO = `const h = globalThis.kanadeHost; export const topOf = async (dir, on) => { h.topCalls.push([dir, on ?? null]); if (h.topGates && dir in h.topGates) return h.topGates[dir].promise; return dir in (h.tops ?? {}) ? h.tops[dir] : ""; };`;
const url = source => `data:text/javascript,${encodeURIComponent(source)}`;
registerHooks({ resolve: (name, context, next) => {
  const from = context.parentURL ?? "";
  if (name === "herdr" && from.includes("/kanade-sessions/")) return { url: url(HERDR), shortCircuit: true };
  if (name === "herdr-stub") return next("herdr", { ...context, parentURL: import.meta.url });
  if (name === "sessions-real") return { url: new URL("../mods/kanade-sessions/sessions.js", import.meta.url).href, shortCircuit: true };
  if (name === "./sessions.js" && from.includes("/kanade-sessions/main.js")) return { url: url(SESSIONS), shortCircuit: true };
  if (name === "./repo.js" && from.includes("/kanade-sessions/main.js")) return { url: url(REPO), shortCircuit: true };
  return next(name, context);
} });
const { SessionsPage } = await import("../mods/kanade-sessions/main.js"), { foldersOf } = await import("../mods/kanade-sessions/sessions.js"), { quoted, tabName } = await import("../mods/kanade-sessions/actions.js");

const session = (n, more = {}) => ({ agent: "claude", id: `id${n}`, path: `/s/${n}`, on: null, at: Date.now() - n * 3_600_000, size: 1, cwd: "/w/atlas", branch: "main", title: `Session ${n}`, prompt: "", ...more });
const space = (id, more = {}) => ({ id, name: id, folder: `/w/${id}`, machine: null, active: true, tabs: [{ id: `${id}-tab` }], ...more });
const settle = () => new Promise(ok => setTimeout(ok, 5));
let cx;
beforeEach(() => {
  Object.assign(host, { props: null, agents: [], panes: [], notes: [], lists: [], reads: [], runs: [], timers: [], topCalls: [], tops: {}, topGates: null, live: [], sessions: [1, 2, 3].map(n => session(n)), more: false, fails: false, gone: false, front: true, extract: { asked: "Why?", said: "Because." }, options: {}, spaces: [space("atlas")], writes: 0,
    shared: { "kanade.mods": { v: 1, on: { files: true, notes: true, sessions: true }, order: ["files", "notes", "sessions"] }, "kanade.right": { v: 1, open: true, page: { atlas: "sessions", "*": "sessions", lantern: "sessions" }, low: {} } } });
  cx = makeCx(); cx.write_to_clipboard = text => { host.copied = text; };
});
const open = async () => { const page = new SessionsPage(cx); await settle(); return page; };
const keys = page => page.rows().map(r => r.key).filter(k => k !== "scope"), row = (page, key) => page.rows().find(r => r.key === key), none = page => row(page, "none"), menu = item => item.menu().rows({ go: f => f }).filter(Boolean);

test("divided terminals keep the space folder; without one, use their folders", () => {
  const panes = [{ terminal: "t1", tab: "atlas-tab", cwd: "/w/atlas/src" }, { terminal: "t4", tab: "atlas-tab", cwd: "/w/foreign" }, { terminal: "t2", tab: "other", cwd: "/w/other" }, { terminal: "vps/t3", tab: "atlas-tab", cwd: "/far" }, { terminal: null, tab: "atlas-tab" }];
  assert.deepEqual(foldersOf(space("atlas"), panes, "/home/me"), ["/w/atlas"], "a terminal gone to another project doesn't widen it");
  assert.deepEqual(foldersOf(space("atlas", { folder: "/w/atlas/" }), panes, "/home/me"), ["/w/atlas"]);
  assert.deepEqual(foldersOf(space("atlas", { folder: "/home/me" }), panes, "/home/me"), ["/w/atlas/src", "/w/foreign"], "no folder of its own: those of its terminals");
  assert.deepEqual(foldersOf(space("atlas", { folder: "/" }), panes, "/home/me"), ["/w/atlas/src", "/w/foreign"]);
  assert.deepEqual(foldersOf(space("atlas", { folder: "" }), panes, "/home/me"), ["/w/atlas/src", "/w/foreign"]);
  assert.deepEqual(foldersOf(space("atlas", { folder: "" }), [], "/home/me"), ["~"]);
  assert.deepEqual(foldersOf(space("atlas", { folder: "/" }), [], "/home/me"), ["/"], "root is not the home");
});
test("only unanimous terminals outside the space folder replace it", () => {
  const at = (...paths) => foldersOf(space("atlas", { folder: "/w/atlas/" }), paths.map((cwd, i) => ({ terminal: `t${i}`, tab: "atlas-tab", cwd })), "/home/me");
  assert.deepEqual(at(), ["/w/atlas"]);
  assert.deepEqual(at("/w/atlas/src/"), ["/w/atlas"], "a descendant doesn't narrow the scope");
  assert.deepEqual(at("/w/atlas-old/"), ["/w/atlas-old"], "a shared prefix is not a descendant");
  assert.deepEqual(at("/other", "/another"), ["/w/atlas"]);
  assert.deepEqual(at("/home/me/"), ["/home/me"]);
  assert.deepEqual(at("/"), ["/"]);
  assert.deepEqual(at("/other", null), ["/w/atlas"], "a terminal with no cwd cannot confirm the move");
});
test("Sessions follows both terminals of the space, ignoring other tabs and machines", async () => {
  host.shared["kanade.right"].page["herdr-kanade"] = "sessions";
  host.spaces = [space("herdr-kanade", { folder: "/js/kumi", tabs: [{ id: "a" }, { id: "b" }] })];
  host.panes = [{ terminal: "t1", tab: "a", cwd: "/js/herdr-kanade" }, { terminal: "t2", tab: "b", cwd: "/js/herdr-kanade/" },
    { terminal: "t3", tab: "c", cwd: "/else" }, { terminal: "vps/t4", tab: "a", cwd: "/else" }, { terminal: null, tab: "a", cwd: "/else" }];
  await open(); assert.deepEqual(host.lists[0].folders, ["/js/herdr-kanade"]);
});
test("reads for the folder of the open space alone", async () => {
  host.panes = [{ terminal: "t1", tab: "atlas-tab", cwd: "/w/atlas/src" }, { terminal: "t2", tab: "atlas-tab", cwd: "/w/foreign" }];
  await open(); assert.deepEqual(host.lists[0].folders, ["/w/atlas"]);
});
test("a row for each: agent, title, age; the title of the page counts them", async () => {
  const page = await open(); assert.deepEqual(page.rows().filter(r => r.key.startsWith("/s/")).map(r => [r.name, r.detail, r.icon.key]), [["Session 1", "1 h", "claude"], ["Session 2", "2 h", "claude"], ["Session 3", "3 h", "claude"]]); assert.equal(host.shared["kanade.news.sessions"].text, "3");
});
test("no work while nobody looks: another page, the column closed, the window behind", async () => {
  host.shared["kanade.right"].page.atlas = "files"; const page = await open(); assert.equal(host.lists.length, 0);
  host.shared["kanade.right"].page.atlas = "sessions"; host.front = false; page.look(cx); await settle(); assert.equal(host.lists.length, 0);
  host.front = true; host.shared["kanade.right"].open = false; page.look(cx); await settle(); assert.equal(host.lists.length, 0);
  host.shared["kanade.right"].open = true; page.look(cx); await settle(); assert.equal(host.lists.length, 1); page.look(cx); await settle(); assert.equal(host.lists.length, 1, "not due");
  host.agents = [{ address: "t1", app: "pi", status: "working" }]; page.look(cx); await settle(); assert.equal(host.lists.length, 2, "an agent came"); page.due = 0; page.look(cx); await settle(); assert.equal(host.lists.length, 3);
});
test("a Sessions tab reads only in front, ignores sidebar slides and never answers for the column", async () => {
  host.props = { part: "tab" };
  host.focused = { space: "atlas", tab: "old-tab" };
  host.shared["kanade.right"].open = false;
  host.shared["kanade.mods"].on.sessions = false;
  host.shared["kanade.slide"] = { phase: "out", from: "sessions", to: "files", dir: 1, n: 1, at: Date.now() };
  host.shared["kanade.sessions.show"] = { path: "/s/3", at: Date.now() };
  const page = await open();
  assert.equal(host.lists.length, 1);
  // Herdr publishes the new focus after starting the view, before its first draw.
  host.focused.tab = "sessions-tab";
  assert.ok(texts(page.render(cx)).includes("Session 1"));
  assert.equal(host.timers.some(t => t.ms === 0), false);
  assert.equal(host.writes, 0);
  page.due = 0;
  host.front = false; page.look(cx);
  host.front = true; host.focused.tab = "other"; page.look(cx);
  assert.equal(host.lists.length, 1);
  host.focused.tab = "sessions-tab"; page.look(cx);
  assert.equal(host.lists.length, 2);
});

test("one that runs says so and leads to its tab; it can still be forked", async () => {
  host.live = [["id2", "t9"]]; host.agents = [{ address: "t9", app: "claude-code", status: "blocked" }]; const page = await open(), item = row(page, "/s/2");
  assert.equal(item.detail, "running"); assert.equal(item.state, "blocked"); assert.equal(item.acts[0].id, "show"); item.acts[0].act(cx); assert.deepEqual(host.runs, [["agent.focus", { terminal: "t9" }]]);
  assert.deepEqual(menu(item).map(r => r.key), ["show", "fork", "extract", "command", "id"]); host.agents = []; assert.equal(row(page, "/s/2").acts[0].id, "resume");
});
test("resumed by its own command, in its folder; twice in a row is once; a folder that is gone is said", async () => {
  const page = await open(), item = row(page, "/s/1"); item.acts[0].act(cx); item.acts[0].act(cx); await settle();
  assert.deepEqual(host.runs, [["tab.new", { name: "Session 1", space: "atlas", folder: "/w/atlas", argv: ["claude", "--resume", "id1"] }]]);
  host.runs = []; page.resumed.at = 0; menu(item).find(r => r.key === "beside").act(cx); await settle(); assert.deepEqual(host.runs, [["terminal.open", { argv: ["claude", "--resume", "id1"], folder: "/w/atlas", place: "right" }]]);
  host.runs = []; host.gone = true; page.resumed.at = 0; item.acts[0].act(cx); await settle(); assert.deepEqual(host.runs, []); assert.match(host.notes[0].title, /gone/);
});
test("the menu copies the command, the id and the extract", async () => {
  const rows = menu(row(await open(), "/s/1")), press = async key => { rows.find(r => r.key === key).act(cx); await settle(); return host.copied; };
  assert.equal(await press("command"), "claude --resume id1"); assert.equal(await press("id"), "id1"); assert.equal(await press("extract"), "Why?\n\nBecause.");
  assert.equal(quoted(["pi", "--session", "/a b/it's"]), `pi --session '/a b/it'\\''s'`); assert.equal(tabName({ title: "x".repeat(40) }, true).length, 38);
});
test("an extract unfolds under its row, without markup, and is let go when it folds", async () => {
  host.extract = { asked: "Session 1", said: "# Done\n\n**All** of `it`\n```js\ncode\n```" }; const page = await open(); row(page, "/s/1").act(cx); await settle();
  assert.deepEqual(keys(page), ["/s/1", "x//s/1", "/s/2", "/s/3"]); assert.deepEqual(texts(row(page, "x//s/1").draw(300)), ["Done\nAll of it\ncode", "Claude Code · main"]);
  row(page, "/s/1").act(cx); assert.deepEqual(keys(page), ["/s/1", "/s/2", "/s/3"]); assert.equal(page.now.extracts.size, 0);
  host.fails = true; row(page, "/s/3").act(cx); await settle(); assert.match(texts(row(page, "x//s/3").draw(300))[0], /can’t be read/);
});
test("nothing moves under the pointer: newer ones wait for it to leave", async () => {
  const page = await open(); page.nav.inside = true; host.sessions = [session(0), session(3), session(1)]; page.due = 0; page.look(cx); await settle();
  assert.deepEqual(keys(page), ["/s/1", "/s/2", "/s/3"], "one that is gone too"); page.nav.inside = false; page.render(cx); assert.deepEqual(keys(page), ["/s/0", "/s/3", "/s/1"]);
});
test("a new scope in the same space drops the old rows even under the pointer or on failure", async () => {
  const page = await open(); page.nav.inside = true;
  host.panes = [{ terminal: "t1", tab: "atlas-tab", cwd: "/new" }];
  host.sessions = [session(4, { cwd: "/new" })]; page.look(cx);
  assert.deepEqual(keys(page), [], "no old rows while reading");
  await settle(); assert.deepEqual(keys(page), ["/s/4"]);
  host.panes = []; host.fails = true; page.look(cx); await settle();
  assert.match(none(page).name, /can’t be read/);
  assert.deepEqual(host.shared["kanade.news.sessions"], { state: null });
});
test("a read in flight cannot restore rows after the same space changes scope", async () => {
  const page = await open();
  page.due = 0; page.look(cx);
  host.spaces[0].folder = "/next"; host.sessions = [session(5, { cwd: "/next" })]; page.look(cx);
  await settle(); assert.deepEqual(host.lists.at(-1).folders, ["/next"]); assert.deepEqual(keys(page), ["/s/5"]);
});
test("names hidden: neither the title, the branch, nor what was said", async () => {
  host.options.hide_names = true; const page = await open(); row(page, "/s/1").act(cx); await settle(); const said = [row(page, "/s/1").name, row(page, "/s/1").say, menu(row(page, "/s/1")), row(page, "/s/1").menu().label, ...texts(row(page, "x//s/1").draw(300))].join();
  assert.doesNotMatch(said, /Session 1|Why|Because/); assert.match(said, /hidden/);
});
test("each space keeps its own; nothing, a machine that doesn't answer, and more than two hundred", async () => {
  const page = await open(); row(page, "/s/2").act(cx); await settle(); host.spaces = [space("lantern")]; host.sessions = []; page.look(cx); await settle(); assert.deepEqual(page.rows().filter(r => r.key === "none").map(r => r.name), ["No sessions here"]); assert.match(none(page).title, /folders of this space/); assert.deepEqual(host.shared["kanade.news.sessions"], { state: null });
  host.fails = true; page.due = 0; page.look(cx); await settle(); assert.match(none(page).name, /can’t be read/); host.fails = false; host.spaces = [space("atlas")]; host.sessions = [1, 2].map(n => session(n)); host.more = true; page.look(cx); assert.ok(keys(page).includes("x//s/2")); await settle();
  assert.equal(host.shared["kanade.news.sessions"].text, "2+"); row(page, "more").act(cx); await settle(); assert.equal(host.lists.at(-1).most, 400); host.spaces = []; page.look(cx); assert.equal(none(page).name, "No sessions here");
});
test("Go to asks for one: unfolded, with the keyboard on it", async () => {
  const page = await open(); host.shared["kanade.sessions.show"] = { path: "/s/3", at: Date.now() }; page.answer(cx); assert.ok(host.shared["kanade.sessions.show"], "not drawn yet"); page.render(cx); page.answer(cx); await settle();
  assert.ok(keys(page).includes("x//s/3")); assert.equal(page.nav.cursor.key, "/s/3"); assert.equal(host.shared["kanade.sessions.show"], null);
});
for (const scope of ["all", "repository"]) test(`Go to finds a Space session beyond the first two pages of ${scope}`, async () => {
  host.shared["kanade.sessions.scope"] = scope; host.tops = { "/w/atlas": "/w" };
  host.sessions = [...Array.from({ length: 400 }, (_, n) => session(n, { cwd: "/w/other" })), session(401)];
  const page = await open(); assert.ok(page.now.more); assert.ok(!page.now.sessions.has("/s/401"));
  host.shared["kanade.sessions.show"] = { path: "/s/401", at: Date.now() };
  for (let i = 0; i < 3; i++) { page.render(cx); tick(cx); await settle(); }
  assert.equal(page.nav.cursor?.key, "/s/401"); assert.ok(keys(page).includes("x//s/401"));
  assert.equal(host.shared["kanade.sessions.show"], null);
  assert.deepEqual(host.lists.at(-1).folders, scope === "all" ? null : ["/w/atlas", "/w"]);
});
test("Go to doesn't page on an expired request, or loop on a failed read", async () => {
  host.shared["kanade.sessions.scope"] = "all"; host.more = true;
  const page = await open(); host.shared["kanade.sessions.show"] = { path: "/s/4", at: Date.now() - 20_000 };
  page.answer(cx); assert.equal(host.lists.length, 1);
  host.shared["kanade.sessions.show"] = { path: "/s/4", at: Date.now() }; host.fails = true;
  page.answer(cx); page.answer(cx); await settle(); page.answer(cx);
  assert.equal(host.lists.length, 2); assert.equal(page.now.most, 400); assert.equal(page.nav.cursor, null);
});
test("Scope above the list: space by default, a stored choice honoured, junk is space; all reads everywhere on the machine", async () => {
  const page = await open();
  assert.deepEqual(host.lists[0].folders, ["/w/atlas"]);
  const seg = row(page, "scope"); assert.equal(seg.name, "Scope"); assert.equal(seg.seg.value, "space");
  assert.deepEqual(seg.seg.choices, [["space", "Space"], ["repository", "Repository"], ["all", "All"]]);
  seg.seg.set("all", cx); await settle();
  assert.equal(host.shared["kanade.sessions.scope"], "all"); assert.equal(host.lists.at(-1).folders, null); assert.equal(row(page, "scope").seg.value, "all");
  row(page, "scope").seg.set("space", cx); await settle();
  assert.deepEqual(host.lists.at(-1).folders, ["/w/atlas"]); assert.equal(host.shared["kanade.sessions.scope"], "space");
  host.shared["kanade.sessions.scope"] = "bogus"; page.look(cx); await settle();
  assert.equal(row(page, "scope").seg.value, "space", "an unknown stored scope is space"); assert.deepEqual(host.lists.at(-1).folders, ["/w/atlas"]);
});
test("Scope repository widens to the repo top once, keeps the unfolded session and the cursor by path", async () => {
  host.tops = { "/w/atlas": "/w" };
  const page = await open(); row(page, "/s/2").act(cx); await settle(); page.render(cx); page.nav.focus("/s/2");
  host.sessions = [session(0), ...host.sessions];
  row(page, "scope").seg.set("repository", cx);
  page.render(cx); assert.deepEqual(keys(page), [], "only Scope while loading");
  await settle(); await settle();
  assert.deepEqual(host.topCalls, [["/w/atlas", null]]);
  assert.deepEqual(host.lists.at(-1).folders, ["/w/atlas", "/w"]);
  assert.ok(keys(page).includes("x//s/2"), "still unfolded after widening");
  page.render(cx); assert.equal(page.nav.cursor?.key, "/s/2", "still selected, by path");
  page.look(cx); await settle(); assert.equal(host.topCalls.length, 1, "a resolved top is not asked again");
});
for (const top of ["/w", ""]) test(`Repository keeps paths until a delayed lookup settles ${top ? "with" : "without"} a wider root`, async () => {
  const gate = Promise.withResolvers(), sibling = session(2, { cwd: "/w/sibling" });
  host.shared["kanade.sessions.scope"] = "all"; host.topGates = { "/w/atlas": gate }; host.sessions = [sibling];
  const page = await open(); row(page, sibling.path).act(cx); await settle(); page.render(cx); page.nav.focus(sibling.path);
  host.sessions = []; page.setScope("repository", cx); page.render(cx); await settle(); page.render(cx);
  assert.deepEqual(host.lists.at(-1).folders, ["/w/atlas"]); assert.deepEqual(keys(page), ["none"]);
  if (top) host.sessions = [sibling];
  gate.resolve(top); await settle(); page.render(cx);
  if (!top) {
    // No new roots, so no second list. A later unrelated read must not revive the selection.
    assert.equal(host.lists.length, 2);
    host.sessions = [{ ...sibling, cwd: "/w/atlas" }]; page.due = 0; page.look(cx); await settle(); page.render(cx);
  }
  assert.deepEqual([page.nav.cursor.key, ...keys(page)], top ? ["/s/2", "/s/2", "x//s/2"] : ["scope", "/s/2"]);
});
for (const move of [false, true]) test(`Older sessions restores unfolded paths and ${move ? "respects a new selection" : "restores the selection"}`, async () => {
  const older = session(201); host.sessions = [older];
  const page = await open(); row(page, older.path).act(cx); await settle(); page.render(cx); page.nav.focus(older.path);
  host.sessions = [...Array.from({ length: 200 }, (_, n) => session(n, { cwd: "/w/other" })), { ...older, size: 2 }];
  host.extract = { asked: "", said: "Updated" };
  page.setScope("all", cx); page.render(cx); await settle(); page.render(cx);
  assert.equal(row(page, older.path), undefined); assert.equal(page.nav.cursor.key, "scope");
  if (move) page.nav.focus("/s/1");
  row(page, "more").act(cx); await settle(); page.render(cx);
  assert.deepEqual([page.nav.cursor.key, row(page, older.path).open], [move ? "/s/1" : older.path, true]);
  assert.equal(texts(row(page, "x//s/201").draw(300))[0], "Updated");
});
test("a cursor lost on narrowing isn't restored by a later unrelated read", async () => {
  host.shared["kanade.sessions.scope"] = "all";
  const page = await open(); page.render(cx); page.nav.focus("/s/2");
  host.sessions = [session(1)]; page.setScope("space", cx); page.render(cx); await settle(); page.render(cx);
  assert.equal(page.nav.cursor.key, "scope");
  host.sessions.push(session(2)); page.due = 0; page.look(cx); await settle(); page.render(cx);
  assert.equal(page.nav.cursor.key, "scope");
});
test("a late extract cannot replace the answer from a new scope, even for the same file version", async () => {
  const page = await open(), old = Promise.withResolvers(), fresh = Promise.withResolvers();
  host.extract = old.promise; row(page, "/s/2").act(cx);
  host.extract = fresh.promise; page.setScope("all", cx); await settle();
  assert.deepEqual(host.reads, ["/s/2", "/s/2"]);
  fresh.resolve({ asked: "", said: "New" }); await settle();
  old.resolve({ asked: "", said: "Old" }); await settle();
  assert.equal(texts(row(page, "x//s/2").draw(300))[0], "New");
});
test("a late extract cannot replace a newer file version in the same scope", async () => {
  const page = await open(), old = Promise.withResolvers();
  host.extract = old.promise; row(page, "/s/2").act(cx);
  host.sessions[1] = { ...host.sessions[1], size: 2 }; // Same timestamp, more was written.
  host.extract = { asked: "", said: "New" }; page.due = 0; page.look(cx); await settle();
  old.resolve({ asked: "", said: "Old" }); await settle();
  assert.equal(texts(row(page, "x//s/2").draw(300))[0], "New");
});
test("a scope change refreshes an open extract under the pointer", async () => {
  const page = await open(); row(page, "/s/2").act(cx); await settle();
  page.nav.inside = true;
  host.sessions[1] = { ...host.sessions[1], at: Date.now() }; host.extract = { asked: "", said: "Changed" };
  page.setScope("all", cx); await settle();
  assert.equal(texts(row(page, "x//s/2").draw(300))[0], "Changed");
});
test("Scope repository without a repository asks once and stays narrow", async () => {
  const page = await open(); row(page, "scope").seg.set("repository", cx); await settle(); await settle();
  assert.deepEqual(host.topCalls, [["/w/atlas", null]]); assert.deepEqual(host.lists.at(-1).folders, ["/w/atlas"]);
  page.look(cx); await settle(); assert.equal(host.topCalls.length, 1);
});
test("Scope repository: A to B to A while git is in flight widens the space shown again", async () => {
  host.shared["kanade.sessions.scope"] = "repository";
  const gate = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
  host.topGates = { "/w/atlas": gate(), "/w/beta": gate() };
  const page = await open(); await settle();
  assert.deepEqual(host.topCalls, [["/w/atlas", null]]);
  host.shared["kanade.right"].page.beta = "sessions";
  host.spaces = [space("beta")]; host.panes = [{ terminal: "t1", tab: "beta-tab", cwd: "/w/beta" }]; page.look(cx); await settle();
  assert.deepEqual(host.lists.at(-1).folders, ["/w/beta"], "narrow until git answers");
  host.spaces = [space("atlas")]; host.panes = [{ terminal: "t1", tab: "atlas-tab", cwd: "/w/atlas/src" }]; page.look(cx); await settle();
  host.topGates["/w/atlas"].resolve("/w"); await settle(); await settle();
  assert.deepEqual(host.lists.at(-1).folders, ["/w/atlas", "/w"], "A widened again, not narrowed for good");
  host.topGates["/w/beta"].resolve("/w"); await settle(); await settle();
  assert.deepEqual(host.lists.at(-1).folders, ["/w/atlas", "/w"], "B's late answer does not rescope A");
  assert.deepEqual(host.topCalls.filter(([dir]) => dir === "/w/atlas").length, 1, "the shared folder was asked once");
});
test("Scope: no space shown lists nothing under space, and everything locally under all", async () => {
  host.spaces = [];
  const page = await open(); assert.equal(host.lists.length, 0); assert.equal(none(page).name, "No sessions here"); assert.equal(row(page, "scope").seg.value, "space");
  row(page, "scope").seg.set("all", cx); await settle();
  assert.deepEqual(host.lists.at(-1), { on: null, folders: null, most: 200 }); assert.deepEqual(keys(page), ["/s/1", "/s/2", "/s/3"]);
  host.spaces = [space("atlas")]; page.look(cx); await settle();
  assert.equal(host.lists.at(-1).folders, null, "all stays all, on that space's machine"); assert.equal(host.lists.at(-1).on, null);
});
test("Scope repository on another machine asks there, and reads there", async () => {
  host.shared["kanade.sessions.scope"] = "repository"; host.tops = { "/far/proj": "/far" };
  host.spaces = [space("atlas", { machine: "vps", folder: "/far/proj" })];
  host.panes = [{ terminal: "vps/t1", tab: "atlas-tab", cwd: "/far/proj/src" }];
  await open(); await settle(); await settle();
  assert.deepEqual(host.topCalls, [["/far/proj", "vps"]]);
  assert.deepEqual(host.lists.at(-1), { on: "vps", folders: ["/far/proj", "/far"], most: 200 });
  assert.deepEqual(host.lists[0].folders, ["/far/proj"], "narrow first, widened when git answered");
});
test("Scope: the empty text follows the scope", async () => {
  host.sessions = [];
  const page = await open(); assert.match(none(page).title, /folders of this space/);
  row(page, "scope").seg.set("repository", cx); await settle(); assert.match(none(page).title, /folders and their repositories/);
  row(page, "scope").seg.set("all", cx); await settle(); assert.match(none(page).title, /on this machine/);
});
test("two hundred rows are quick to make, and few are drawn", async () => {
  host.sessions = Array.from({ length: 200 }, (_, n) => session(n + 1)); const page = await open(); page.render(cx); const t = performance.now(); for (let i = 0; i < 10; i++) page.render(cx); assert.ok((performance.now() - t) / 10 < 50); assert.equal(page.rows().filter(r => r.key.startsWith("/s/")).length, 200); assert.equal(page.rows().length, 201, "the Scope row above them");
});
