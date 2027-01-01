// kanade-sessions: when it reads, the rows it makes of it, and what they do.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import { host, makeCx, texts } from "./lib-stubs.mjs";

// Herdr as lib-stubs says it, with the agents; the reading replaced whole, the rest of sessions.js as it is.
const HERDR = `export * from "herdr-stub"; const h = globalThis.kanadeHost;
export const props = () => h.props, agents = () => h.agents, panes = () => h.panes, terminals = () => [], notify = n => { h.notes.push(n); }, exec = async (c, a) => ({ code: h.gone ? 1 : 0, stdout: "", stderr: "" }), hc = async () => ({}), window = () => ({ platform: "linux", visible: true, active: h.front });`;
const SESSIONS = `export * from "sessions-real"; const h = globalThis.kanadeHost;
export const listSessions = async o => { h.lists.push(o); if (h.fails) throw new Error("away"); return { sessions: h.sessions, more: h.more }; }, liveSessions = async () => new Map(h.live), readExtract = async s => { h.reads.push(s.path); if (h.fails) throw new Error("no"); return h.extract; };`;
const url = source => `data:text/javascript,${encodeURIComponent(source)}`;
registerHooks({ resolve: (name, context, next) => {
  const from = context.parentURL ?? "";
  if (name === "herdr" && from.includes("/kanade-sessions/")) return { url: url(HERDR), shortCircuit: true };
  if (name === "herdr-stub") return next("herdr", { ...context, parentURL: import.meta.url });
  if (name === "sessions-real") return { url: new URL("../mods/kanade-sessions/sessions.js", import.meta.url).href, shortCircuit: true };
  if (name === "./sessions.js" && from.includes("/kanade-sessions/main.js")) return { url: url(SESSIONS), shortCircuit: true };
  return next(name, context);
} });
const { SessionsPage } = await import("../mods/kanade-sessions/main.js"), { foldersOf } = await import("../mods/kanade-sessions/sessions.js"), { quoted, tabName } = await import("../mods/kanade-sessions/actions.js");

const session = (n, more = {}) => ({ agent: "claude", id: `id${n}`, path: `/s/${n}`, on: null, at: Date.now() - n * 3_600_000, size: 1, cwd: "/w/atlas", branch: "main", title: `Session ${n}`, prompt: "", ...more });
const space = (id, more = {}) => ({ id, name: id, folder: `/w/${id}`, machine: null, active: true, tabs: [{ id: `${id}-tab` }], ...more });
const settle = () => new Promise(ok => setTimeout(ok, 5));
let cx;
beforeEach(() => {
  Object.assign(host, { props: null, agents: [], panes: [], notes: [], lists: [], reads: [], runs: [], timers: [], live: [], sessions: [1, 2, 3].map(n => session(n)), more: false, fails: false, gone: false, front: true, extract: { asked: "Why?", said: "Because." }, options: {}, spaces: [space("atlas")], writes: 0,
    shared: { "kanade.mods": { v: 1, on: { files: true, notes: true, sessions: true }, order: ["files", "notes", "sessions"] }, "kanade.right": { v: 1, open: true, page: { atlas: "sessions", "*": "sessions", lantern: "sessions" }, low: {} } } });
  cx = makeCx(); cx.write_to_clipboard = text => { host.copied = text; };
});
const open = async () => { const page = new SessionsPage(cx); await settle(); return page; };
const keys = page => page.rows().map(r => r.key), row = (page, key) => page.rows().find(r => r.key === key), menu = item => item.menu().rows({ go: f => f }).filter(Boolean);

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
  const page = await open(); assert.deepEqual(page.rows().map(r => [r.name, r.detail, r.icon.key]), [["Session 1", "1 h", "claude"], ["Session 2", "2 h", "claude"], ["Session 3", "3 h", "claude"]]); assert.equal(host.shared["kanade.news.sessions"].text, "3");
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
  assert.match(page.rows()[0].name, /can’t be read/);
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
  const page = await open(); row(page, "/s/2").act(cx); await settle(); host.spaces = [space("lantern")]; host.sessions = []; page.look(cx); await settle(); assert.deepEqual(page.rows().map(r => r.name), ["No sessions here"]); assert.deepEqual(host.shared["kanade.news.sessions"], { state: null });
  host.fails = true; page.due = 0; page.look(cx); await settle(); assert.match(page.rows()[0].name, /can’t be read/); host.fails = false; host.spaces = [space("atlas")]; host.sessions = [1, 2].map(n => session(n)); host.more = true; page.look(cx); assert.ok(keys(page).includes("x//s/2")); await settle();
  assert.equal(host.shared["kanade.news.sessions"].text, "2+"); row(page, "more").act(cx); await settle(); assert.equal(host.lists.at(-1).most, 400); host.spaces = []; page.look(cx); assert.equal(page.rows()[0].name, "No sessions here");
});
test("Go to asks for one: unfolded, with the keyboard on it", async () => {
  const page = await open(); host.shared["kanade.sessions.show"] = { path: "/s/3", at: Date.now() }; page.answer(cx); assert.ok(host.shared["kanade.sessions.show"], "not drawn yet"); page.render(cx); page.answer(cx); await settle();
  assert.ok(keys(page).includes("x//s/3")); assert.equal(page.nav.cursor.key, "/s/3"); assert.equal(host.shared["kanade.sessions.show"], null);
});
test("two hundred rows are quick to make, and few are drawn", async () => {
  host.sessions = Array.from({ length: 200 }, (_, n) => session(n + 1)); const page = await open(); page.render(cx); const t = performance.now(); for (let i = 0; i < 10; i++) page.render(cx); assert.ok((performance.now() - t) / 10 < 50); assert.equal(page.rows().length, 200);
});
