// kanade-go: what there is to go to, its folder, the answers of the shell, and the rows drawn.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { byId, host, makeCx, texts } from "./lib-stubs.mjs";
// The stubs know nothing of programs: here they really run.
host.exec = async (cmd, args, o = {}) => { const r = spawnSync(cmd, args, { cwd: o.cwd, encoding: "utf8", env: host.env ?? process.env }); if (r.error) throw r.error; return { code: r.status, stdout: r.stdout, stderr: r.stderr }; };
const MORE = "\nexport const closeOverlay = () => {}, exec = (...a) => h.exec(...a), hc = async () => ({ code: 1, stdout: '', stderr: '' }), agents = () => h.agents ?? [], terminals = () => h.terminals ?? [];";
registerHooks({ load: (url, context, next) => { const got = next(url, context); return url.startsWith("data:") && String(got.source).includes("export const openOverlay") ? { ...got, source: String(got.source) + MORE } : got; } });
// past.js reads through sessions.js: here, only what it asks for is kept, the rest of the real module as it is.
const PAST = `export * from "sessions-real-go"; const h = globalThis.kanadeHost;
export const listSessions = async o => { (h.sessionLists ??= []).push(o); return { sessions: h.pastSessions ?? [], more: false }; };`;
registerHooks({ resolve: (name, context, next) => {
  const from = context.parentURL ?? "";
  if (name === "./sessions.js" && from.includes("/kanade-go/past.js")) return { url: `data:text/javascript,${encodeURIComponent(PAST)}`, shortCircuit: true };
  if (name === "sessions-real-go") return { url: new URL("../mods/kanade-go/sessions.js", import.meta.url).href, shortCircuit: true };
  return next(name, context);
} });
const { first, places, search } = await import("../mods/kanade-go/sources.js"), { worldOf } = await import("../mods/kanade-go/world.js");
const { commandEntries, settingEntries } = await import("../mods/kanade-go/commands.js");
const { OPTIONS } = await import("../mods/kanade-go/options.js");
const { Words, around, readLines } = await import("../mods/kanade-go/words.js");
const { listFiles, readList } = await import("../mods/kanade-go/files.js");
const { open: openFile, placeOf, under } = await import("../mods/kanade-go/ops.js"), { askEditor } = await import("../mods/kanade-go/open.js");
const { Results } = await import("../mods/kanade-go/results.js"), { pieces } = await import("../mods/kanade-go/row.js");
const { SESSIONS } = await import("../mods/kanade-go/past.js");
const { default: Go } = await import("../mods/kanade-go/main.js");

const program = (key, more = {}) => ({ key, name: key, icon: null, tint: true, tile: null, color: null, shell: false, agent: false, ...more }), PI = program("pi", { name: "Pi", agent: true }), SH = program("shell", { name: "zsh", shell: true });
const tab = (id, active = false, name = null) => ({ id, index: 1, name: name ?? "1", named: Boolean(name), active, status: null, panes: 1 });
const space = (id, tabs, more = {}) => ({ id, index: 1, name: id, named: true, folder: `/code/${id}`, machine: null, branch: null, active: false, status: null, tabs, ...more });
const pane = (terminal, at, more = {}) => ({ pane: `p${terminal}`, terminal, tab: at, title: terminal, name: null, cwd: "/code/kanade", branch: "main", status: null, program: SH, focused: false, ...more });
const lists = { spaces: [space("kanade", [tab("a1", true), tab("a2"), tab("a3")], { active: true }), space("secret-api", [tab("b1", true, "Deploy"), tab("b2")])],
  panes: [pane("t1", "a1"), pane("t2", "a2"), pane("t3", "a3", { program: PI, status: "working", title: "✳ Split the store" }), pane("t4", "b1", { program: PI, status: "blocked" }), pane("t5", "b2")],
  terminals: [{ address: "t3", state: "live", parent: null, program: PI }, { address: "t9", state: "live", parent: "t3", program: PI, status: "blocked", name: "Look" }], kids: [], shells: [] };
const went = [], open = { iconOf: () => "house", tab: id => went.push(["tab", id]), space: id => went.push(["space", id]), helper: h => went.push(["helper", h.id]), peek: async () => [] };
const entries = () => places(worldOf(lists).spaces, open);

test("without a word: who needs the person, what works, this space, the rest; never the tab shown", () => {
  assert.deepEqual(first([...entries(), ...commandEntries()]).map(e => e.name), ["Deploy", "Look", "Split the store", "zsh", "Next agent", "New tab", "Split right", "Split down", "Fill the space"]);
  assert.ok(!entries().some(e => e.key === "t-a1")); assert.deepEqual(first([]), []);
});
test("a row goes where it says", () => {
  for (const key of ["t-b1", "h-t9", "s-secret-api"]) entries().find(e => e.key === key).act();
  assert.deepEqual(went, [["tab", "b1"], ["helper", "t9"], ["space", "secret-api"]]);
});
test("a hidden name can't be found, nor read anywhere", () => {
  assert.equal(search(entries(), ["secret"]).length, 3); host.options = { hide_names: true };
  try {
    const all = entries();
    assert.equal(search(all, ["secret"]).length, 0); assert.equal(search(all, ["deploy"]).length, 0); assert.doesNotMatch(JSON.stringify(all.map(({ name, detail }) => [name, detail])), /secret|Deploy|Split the store|kanade|Look/);
    const { name } = all.find(e => e.key === "s-secret-api"); assert.ok(search(all, [name.toLowerCase()]).length, "the word shown finds it");
  } finally { host.options = {}; }
});
test("a line for each option, that opens its section", () => {
  const all = settingEntries(); for (const [key, { label }] of Object.entries(OPTIONS)) assert.equal(all.find(e => e.key === `o-${key}`)?.name, label);
  all.find(e => e.key === "o-updates").act(); assert.equal(host.runs.at(-1)[0], "kanade-core.settings-updates");
  host.runs.length = 0; all.find(e => e.key === "o-pane_gaps").act(); assert.equal(host.runs[0][0], "kanade-core.settings-look");
});
test("the folder is the one Files shows", () => {
  const at = (o, cwd) => placeOf({ spaces: [space("a", [tab("a1", true)], { active: true, ...o })], panes: [pane("t1", "a1", { cwd })], focused: { pane: "pt1", terminal: "t1", cwd }, home: "/home/me" });
  assert.deepEqual(at({}, "/code/a/src"), { root: "/code/a", other: "/code/a/src", on: null }); assert.equal(at({}, "/else").root, "/else");
  assert.equal(at({ folder: "/home/me" }, "/home/me/x").root, "/home/me/x"); assert.equal(at({ machine: "vps" }, null).on, "vps"); assert.equal(at({}, "/code/ab").root, "/code/ab");
  assert.equal(under("/", "a/b"), "/a/b"); assert.equal(under("/x/", "b"), "/x/b"); assert.equal(under("C:\\x", "a/b"), "C:\\x\\a\\b");
});
test("sessions in Go to follow unanimous terminals of the active space and its machine", async () => {
  const at = (o, cwd) => { const s = space("a", [tab("a1", true)], { active: true, ...o }); return [s, [pane("t1", "a1", { cwd })]]; };
  host.shared = {}; host.sessionLists = []; host.pastSessions = [{ agent: "claude", id: "1", path: "/s/1", title: "Kept" }];
  const [own, gone] = at({ folder: "/js/kumi" }, "/js/herdr-kanade");
  gone.push(pane("t2", "a1", { cwd: "/js/herdr-kanade/" }));
  assert.deepEqual(await SESSIONS.list({ space: own, panes: gone, home: "/home/me" }), host.pastSessions);
  assert.deepEqual(host.sessionLists, [{ on: null, folders: ["/js/herdr-kanade"], most: 200 }]);
  gone[0].cwd = "/else";
  assert.equal(placeOf({ spaces: [own], panes: gone, focused: { pane: "pt1", terminal: "t1", cwd: "/else" }, home: "/home/me" }).root, "/else", "Files still follows the terminal elsewhere");
  await SESSIONS.list({ space: own, panes: gone, home: "/home/me" });
  assert.deepEqual(host.sessionLists.at(-1).folders, ["/js/kumi"], "the terminals disagree");
  const [remote, far] = at({ machine: "vps", folder: "/w/a" }, "/else");
  host.sessionLists = []; await SESSIONS.list({ space: remote, panes: far, home: "/home/me" });
  assert.deepEqual(host.sessionLists, [{ on: "vps", folders: ["/w/a"], most: 200 }], "its machine and its folder");
  far.push(pane("vps/t2", "a1", { cwd: "/remote" }));
  await SESSIONS.list({ space: remote, panes: far, home: "/home/me" });
  assert.deepEqual(host.sessionLists.at(-1), { on: "vps", folders: ["/remote"], most: 200 });
  const [bare, here] = at({ folder: "/home/me" }, "/w/work");
  host.sessionLists = []; await SESSIONS.list({ space: bare, panes: here, home: "/home/me" });
  assert.deepEqual(host.sessionLists.at(-1).folders, ["/w/work"], "no folder of its own: those of its terminals, as in Sessions");
  assert.deepEqual(await SESSIONS.list({ space: null, panes: [], home: "/home/me" }), []);
});
test("the answer of the shell, whole or cut", () => {
  const place = { root: "/r", other: "/o", on: null };
  assert.deepEqual([readList("git\n\na\nb\n\n", place, 9).ix.text, readList("git\n\na\nb\n\n", place, 9).cut], ["a\nb", false]); assert.equal(readList("git\n\n\n", place, 9).ix.text, "");
  assert.deepEqual([readList("jj\nother\na\nbb\nhalf", place, 9).ix.text, readList("jj\nother\na\nbb\nhalf", place, 9).root], ["a\nbb", "/o"]);
  const three = readList("git\n\na\nb\nc\n\n", place, 2); assert.deepEqual([three.ix.text, three.cut], ["a\nb", true]);
});
test("a line found, from ripgrep and from git; bytes aren't letters", () => {
  assert.deepEqual(readLines("./b.js\x002:13:\tconst é = needle;\n./a.js\x001\x001\x00needle\n", 6).map(l => [l.path, l.line, l.text.slice(l.from, l.to)]), [["a.js", 1, "needle"], ["b.js", 2, "needle"]]);
  assert.deepEqual(readLines("a\x001:4:ééx\n", 1).map(l => l.text.slice(l.from, l.to)), ["x"]); assert.deepEqual(readLines("nothing", 1), []);
  const far = around(`${"x".repeat(100)}needle`, 100, 6); assert.equal(far.text.slice(far.from, far.to), "needle"); assert.ok(far.text.startsWith("…"));
});
test("the letters found are drawn apart, and nothing is lost", () => {
  assert.deepEqual(pieces("main.js", [0, 1]), [{ text: "ma", hit: true }, { text: "in.js", hit: false }]); assert.deepEqual(pieces("a", []), [{ text: "a", hit: false }]);
  const list = new Results(), cx = makeCx(); list.set([{ key: "k", icon: "house", name: "main.js", marks: [0, 1], detail: "src", act() {} }]);
  const el = list.draw(cx, { width: 400 }), said = texts(el); for (const part of ["ma", "in.js", "src"]) assert.ok(said.includes(part), part);
  assert.equal(byId(el, "found/k/hit").set.accessibility_label, "main.js, src");
});

const has = cmd => spawnSync(cmd, ["--version"]).status === 0;
test("the files of a folder: git, jj with and without .git, neither; what is ignored isn't there", { skip: !has("git") }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "kanade-go-")), env = { ...process.env, JJ_CONFIG: "/dev/null", JJ_USER: "a", JJ_EMAIL: "a@example.invalid", GIT_CONFIG_NOSYSTEM: "1", HOME: dir }; host.env = env;
  const make = name => { const at = join(dir, name); mkdirSync(join(at, "sub"), { recursive: true }); for (const [file, text] of [[".gitignore", "no\n"], ["a b.txt", "x"], ["sub/é.txt", "x"], ["no", "x"], ["gone", "x"]]) writeFileSync(join(at, file), text); return at; };
  const sh = (at, line) => execFileSync("sh", ["-c", line], { cwd: at, env, stdio: "pipe" }), list = async (root, terms) => { const l = await listFiles({ root, other: null, on: null }, terms); return [l.vcs, l.ix.text.split("\n")]; };
  try {
    const git = make("git"); sh(git, "git init -q && git add -A && rm gone && echo x >new"); assert.deepEqual(await list(git), ["git", [".gitignore", "a b.txt", "new", "sub/é.txt"]]); assert.deepEqual(await list(join(git, "sub")), ["git", ["é.txt"]]);
    assert.deepEqual(await list(git, ["ab"]), ["git", ["a b.txt"]]); assert.equal((await listFiles({ root: dir, other: git, on: null })).root, git);
    const none = make("none"); assert.deepEqual((await list(none))[1], [".gitignore", "a b.txt", "gone", "no", "sub/é.txt"]);
    if (has("jj")) for (const how of ["--colocate", "--no-colocate"]) { const jj = make(`jj${how}`); sh(jj, `jj git init --quiet ${how} && jj st >/dev/null && echo x >new`); assert.deepEqual(await list(jj), ["jj", [".gitignore", "a b.txt", "gone", "new", "sub/é.txt"]], how); assert.deepEqual((await list(join(jj, "sub")))[1], ["é.txt"], how);
      sh(jj, "mkdir vendor && cd vendor && git init -q && echo x >own"); assert.deepEqual(await list(join(jj, "vendor")), ["git", ["own"]], "a git repository in it is read as itself"); }
  } finally { host.env = null; rmSync(dir, { recursive: true, force: true }); }
});

test("words are found by ripgrep, by git without it, and what is ignored isn't", { skip: !has("git") || !has("rg") }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "kanade-go-")), at = join(dir, "x"), bin = join(dir, "bin"); mkdirSync(at); mkdirSync(join(at, ".jj")); mkdirSync(bin);
  for (const [file, text] of [[".gitignore", "no\n"], ["a b.txt", "one\na Needle $(x)\n"], ["no", "needle\n"], [".jj/z", "needle\n"]]) writeFileSync(join(at, file), text);
  const tools = ["sh", "head", "cat", "rm", "git"]; for (const tool of tools) symlinkSync(execFileSync("sh", ["-c", `command -v ${tool}`], { encoding: "utf8" }).trim(), join(bin, tool));
  try {
    const base = { ...process.env, HOME: dir, TMPDIR: dir, GIT_CONFIG_NOSYSTEM: "1" };
    for (const env of [base, { ...base, PATH: bin }]) { host.env = env; assert.deepEqual((await new Words("needle $(x)", { root: at, on: null }).found).map(l => [l.path, l.line, l.text.slice(l.from, l.to)]), [["a b.txt", 2, "Needle $(x)"]]); }
    rmSync(join(bin, "git")); await assert.rejects(new Words("needle", { root: at, on: null }).found, /needs ripgrep/);
  } finally { host.env = null; rmSync(dir, { recursive: true, force: true }); }
});
test("a file opens at its line, in the way of each editor", async () => {
  const dir = mkdtempSync(join(tmpdir(), "kanade-go-"));
  try {
    host.env = { ...process.env, VISUAL: "", EDITOR: "vim" }; await askEditor(); host.spaces = lists.spaces;
    for (const [editor, line, said] of [["vim -p", 7, "-p +7 /r/a $b.js"], ["code --wait", 7, "--wait --goto /r/a $b.js:7"], ["hx", 7, "/r/a $b.js:7"], ["other", 7, "/r/a $b.js"], ["vim", null, "/r/a $b.js"]]) {
      const name = editor.split(" ")[0]; writeFileSync(join(dir, name), '#!/bin/sh\necho "$*"\n', { mode: 0o755 });
      host.runs.length = 0; openFile("a $b.js", line, { root: "/r", on: null });
      const [command, { argv, space: id, folder }] = host.runs[0]; assert.deepEqual([command, id, folder], ["tab.new", "kanade", "/r"]);
      assert.equal(spawnSync(argv[0], argv.slice(1), { encoding: "utf8", env: { ...process.env, VISUAL: "", EDITOR: `${dir}/${editor}` } }).stdout.trim(), said);
    }
  } finally { host.env = null; host.spaces = []; rmSync(dir, { recursive: true, force: true }); }
});

function openGo(t, folder) {
  t.mock.method(host, "exec", async () => ({ code: 0, stdout: "", stderr: "" }));
  host.spaces = [space("a", [], { active: true, folder })];
  host.shared = {}; host.sessionLists = []; host.pastSessions = [{ agent: "claude", at: Date.now(), path: "/s/1", title: "Kept" }];
  const cx = makeCx(), view = new Go();
  view.init(null, cx);
  return { go: view.view, cx, done: new Promise(resolve => setImmediate(resolve)) };
}

test("Go to reads home sessions even without a folder for file search", async t => {
  const { go, done } = openGo(t, "");
  await done;
  assert.equal(go.place, null);
  assert.deepEqual(host.sessionLists, [{ on: null, folders: ["~"], most: 200 }]);
  assert.ok(go.entries().some(e => e.key === "p-/s/1"));
});

test("Go to discards a session read finished in another space, even with the same folder", async t => {
  const { go, done } = openGo(t, "/work");
  assert.equal(host.sessionLists.length, 1);
  host.spaces[0].id = "b";
  await done;
  host.spaces[0].id = "a";
  assert.ok(!go.entries().some(e => e.kind === "session"));
});

test("Go to hides stale sessions and cannot pick them between draws", async t => {
  const { go, cx, done } = openGo(t, "/work");
  await done;
  go.input.set_value("Kept"); go.input.heard.change({}, cx); go.render(cx);
  assert.equal(go.list.pointed, "p-/s/1");
  host.spaces[0].folder = "/next";
  go.input.heard.submit({}, cx);
  assert.equal(go.gone, false);
  go.render(cx);
  assert.ok(!go.rows.some(e => e.kind === "session"));
  assert.equal(host.sessionLists.length, 1, "no read during render");
});

test("Go to offers the live grandchild itself and not its finished parent", () => {
  const terminals = [{ address: "b", parent: "t3", state: "finished" }, { address: "c", parent: "b", state: "live", status: "needs_attention" }];
  const opened = [], rows = places(worldOf({ ...lists, terminals }).spaces, { ...open, helper: h => opened.push(h.address) });
  assert.ok(!rows.some(e => e.key === "h-b"));
  const child = first(rows).find(e => e.key === "h-c");
  assert.equal(child.state, "blocked");
  child.act();
  assert.deepEqual(opened, ["c"]);
  const panes = lists.panes.map(p => p.terminal === "t3" ? { ...p, status: "idle" } : p);
  terminals[1].status = "working";
  const active = places(worldOf({ ...lists, terminals, panes }).spaces, open);
  assert.equal(first(active).find(e => e.key === "t-a3").state, "working");
});
