// kanade-files: what is read of a folder, the rows made from it, and Undo, to the byte, with the real sh, git and jj.
import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { host, makeCx, texts, tree } from "./lib-stubs.mjs";

const TMP = mkdtempSync(join(tmpdir(), "kanade-files-"));
after(() => rmSync(TMP, { recursive: true, force: true }));
// No configuration of the person running this.
const env = { ...process.env, HOME: TMP, XDG_CONFIG_HOME: join(TMP, "config"), XDG_STATE_HOME: join(TMP, "state"), GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", JJ_USER: "B", JJ_EMAIL: "b@example.invalid" };
for (const key of Object.keys(env)) if (/^GIT_(?!CONFIG)/.test(key)) delete env[key];
Object.assign(host, { calls: 0, exec: (cmd, args = [], { cwd } = {}) => new Promise((ok, no) => {
  host.calls++;
  execFile(cmd, args, { cwd, env, maxBuffer: 8 * 1024 * 1024 }, (e, stdout, stderr) => e && typeof e.code !== "number" ? no(e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ? new Error("stdout exceeded") : e) : ok({ code: e?.code ?? 0, stdout, stderr }));
}) });
// Herdr as lib-stubs says it, and what only this mod asks of it.
const HERDR = `const h = globalThis.kanadeHost;
export const props = () => h.props, settings = () => ({}), home = () => "/home/me", appHome = () => h.appHome, window = () => ({ platform: "linux", active: true }), readTextFile = async () => null, exec = (...a) => h.exec(...a), layoutOptions = () => h.options;
export const agents = () => h.agents ?? [], panes = () => h.panes ?? [], spaces = () => h.spaces ?? [], focused = () => h.focused, run = (n, a) => { h.runs.push([n, a]); }, notify = n => { (h.notes ??= []).push(n); }, checking = () => false, nextCommand = () => new Promise(() => {}), openOverlay = o => { h.runs.push(["overlay", o]); return "o1"; };
export const theme = () => null, shared = k => h.shared[k] ?? null, setShared = (k, v) => { h.shared[k] = structuredClone(v); }, watchFolder = () => { throw new Error("no watch"); }, keys = () => [], layout = () => null, writeTextFile = async () => {};`;
const url = `data:text/javascript,${encodeURIComponent(HERDR)}`;
registerHooks({ resolve: (name, context, next) => name === "herdr" && context.parentURL?.includes("/kanade-files/") ? { url, shortCircuit: true } : next(name, context) });
host.appHome = join(TMP, "app");
const mod = name => import(`../mods/kanade-files/${name}.js`);
const P = await mod("parse"), T = await mod("paths"), R = await mod("rows"), D = await mod("disk"), F = await mod("diff"), G = await mod("git"), X = await mod("discard"), W = await mod("where"), Repo = await mod("repo"), A = await mod("actions"), Pace = await mod("pace"), Sz = await mod("sizes"), { Folder } = await mod("folder"), { codeBlock } = await mod("code"), { default: Files } = await mod("main");

const rest = async () => {};
const state = (files, more = {}) => { const s = Object.assign(P.emptyState(true), { repo: true }, more); for (const [rel, letter, add = 0, del = 0] of files) { P.mark(s, rel, letter); if (add || del) P.addLines(s, rel, add, del); } return s; };
const listing = (...names) => D.parseListing(names.map(n => (n.endsWith("/") ? `d${n.slice(0, -1)}` : `f${n}`) + "\0").join(""));
const known = (s, listings = {}, more = {}) => ({ state: s, listings: new Map(Object.entries(listings)), errors: new Map(), contents: new Map(), open: new Set(), shut: new Set(), files: new Set(), wide: new Map(), only: false, ...more });
const drawn = lines => lines.map(l => `${"  ".repeat(l.lv)}${l.kind === "folder" ? `${l.name}${l.open ? "/" : ""}` : l.kind === "file" ? `${l.name}${l.letter ? ` ${l.letter}` : ""}` : `<${l.kind}>`}`);

test("a Files tab remembers the source pane's nested repository, not the first terminal, and stops following other tabs", () => {
  const was = { spaces: host.spaces, focused: host.focused, panes: host.panes, props: host.props };
  try {
    host.props = { part: "tab", source: "p2" };
    host.focused = { space: "a", pane: "files", tab: "t3" };
    host.spaces = [{ id: "a", active: true, machine: "box", folder: "/w", tabs: [{ id: "t1" }, { id: "t2" }, { id: "t3" }] }];
    host.panes = [{ tab: "t1", pane: "p1", terminal: "box/first", cwd: "/w" }, { tab: "t2", pane: "p2", terminal: "box/next", cwd: "/w/nested/src" }, { tab: "t3", pane: "files", terminal: null }];
    const cx = makeCx(), view = new Files();
    cx.spawn = () => {};
    view.init(null, cx);
    view.render(cx);
    view.view.tops.put("/w/nested/src", "box", "/w/nested");
    assert.equal(view.view.place().root, "/w/nested");
    assert.equal(view.view.place().on, "box");
    host.focused = { tab: "t1", pane: "p1" };
    assert.equal(view.view.place(), null);
  } finally { Object.assign(host, was); }
});

test("opening Files from a mod-only pane inherits the nested repo remembered by the column", () => {
  const was = { spaces: host.spaces, focused: host.focused, panes: host.panes, props: host.props };
  try {
    host.spaces = [{ id: "s", active: true, machine: "box", folder: "/w", tabs: ["first", "next", "mod", "files"].map(id => ({ id })) }];
    host.panes = [{ tab: "first", pane: "p1", terminal: "box/t1", cwd: "/w" }, { tab: "next", pane: "p2", terminal: "box/t2", cwd: "/w/nested/src" },
      { tab: "mod", pane: "p3", terminal: null }, { tab: "files", pane: "p4", terminal: null }];
    const cx = makeCx(), side = new Files(), tab = new Files();
    cx.spawn = () => {};
    host.props = { part: "page" };
    host.focused = { tab: "next", pane: "p2" };
    side.init(null, cx);
    side.view.tops.put("/w/nested/src", "box", "/w/nested");
    assert.equal(side.view.place().root, "/w/nested");
    host.focused = { tab: "mod", pane: "p3" };
    assert.equal(side.view.place().root, "/w/nested");
    host.props = { part: "tab", source: "p3" };
    host.focused = { tab: "files", pane: "p4" };
    tab.init(null, cx); tab.render(cx);
    tab.view.tops.put("/w/nested/src", "box", "/w/nested");
    assert.equal(tab.view.place().root, "/w/nested");
    host.focused = { tab: "first", pane: "p1" };
    assert.equal(side.view.place().root, "/w");
    host.focused = { tab: "files", pane: "p4" };
    assert.equal(tab.view.place().root, "/w/nested", "an existing tab retains its own location");
  } finally { Object.assign(host, was); }
});

test("finishing an Undo in one Files copy preserves a later discard in another", async () => {
  const was = { props: host.props, exec: host.exec, shared: host.shared, focused: host.focused };
  try {
    const cx = makeCx(), side = new Files(), tab = new Files(), older = Promise.withResolvers();
    cx.spawn = () => {};
    host.shared = { [X.GIVEN]: { v: 1, id: "older", on: null, top: "/w", paths: ["a"] } };
    host.props = { part: "page" }; side.init(null, cx);
    host.props = { part: "tab" }; host.focused = { tab: "files" }; tab.init(null, cx); tab.render(cx);
    tab.view.folder = { state: state([["b", "M"]], { top: "/w" }), on: null, read() {} };
    let task;
    cx.spawn = f => { task = f(cx); };
    host.exec = () => older.promise;
    side.view.undo(cx);
    const undo = task;
    host.exec = async () => ({ code: 0 });
    tab.view.discard("b", cx);
    host.focused = { tab: "elsewhere" };
    await task;
    const later = host.shared[X.GIVEN];
    assert.deepEqual(later.paths, ["b"]);
    assert.equal(host.shared["kanade.undo"].tab, "files");
    older.resolve({ code: 0 }); await undo;
    assert.deepEqual(host.shared[X.GIVEN], later);
    side.view.undo(cx); await task;
    assert.equal(host.shared[X.GIVEN], null);
  } finally { Object.assign(host, was); }
});

/* ---------- pure ---------- */

test("git status: every kind, names with spaces, line breaks and leading dashes, and the folder shown alone", async () => {
  const s = Object.assign(P.emptyState(true), { repo: true, prefix: "app/" }), h = "0".repeat(40);
  const outside = await P.parseStatus(["# branch.oid abcdef1234567", "# branch.head feat/x y", `1 .M N... 100644 100644 100644 ${h} ${h} app/a b.ts`, `1 .D N... 100644 100644 000000 ${h} ${h} app/lib/gone.ts`, `2 R. N... 100644 100644 100644 ${h} ${h} R090 app/new.ts`, "old/name.ts",
    `u UU N... 100644 100644 100644 100644 ${h} ${h} ${h} app/both.ts`, `1 .M S..U 160000 160000 160000 ${h} ${h} app/sub`, "? app/new\nline", "? app/-rf", "? app/nested/", "? app/é/ü.txt", ""].join("\0"), s, rest);
  assert.equal(outside, 0); assert.equal(s.branch, "feat/x y");
  assert.deepEqual([...s.files], [["a b.ts", "M"], ["lib/gone.ts", "D"], ["new.ts", "R"], ["both.ts", "U"], ["sub", "M"], ["new\nline", "?"], ["-rf", "?"], ["nested", "?"], ["é/ü.txt", "?"]]);
  assert.equal(s.from.get("new.ts"), "old/name.ts"); assert.deepEqual([...s.folders], ["sub", "nested"]); assert.deepEqual([...s.gone.get("lib")], [["gone.ts", false]]); assert.deepEqual([...s.gone.get("")], [["lib", true]]);
  await P.parseNumstat("3\t1\tapp/a b.ts\0-\t-\tapp/both.ts\0" + "5\t2\t\0old/name.ts\0app/new.ts\0" + "9\t9\tother/x\0", s, rest);
  assert.deepEqual(s.lines.get(""), [8, 3]); assert.ok(s.binary.has("both.ts")); assert.equal(P.totalText(s), "9 files +8 −3");
  assert.equal(await P.parseStatus("? elsewhere\0", Object.assign(P.emptyState(), { prefix: "app/" })), 1);
});
test("what is taken out of the index alone isn't deleted; the total and the branch in words", async () => {
  const s = Object.assign(P.emptyState(true), { repo: true }), h = "0".repeat(40);
  await P.parseStatus(`# branch.oid 0123456789ab\0# branch.head (detached)\x001 D. N... 100644 000000 000000 ${h} ${h} kept.txt\0? kept.txt\0`, s, rest);
  assert.equal(s.files.get("kept.txt"), "M"); assert.equal(s.gone.get("").size, 0); assert.equal(P.branchText(s), "01234567");
  assert.equal(P.totalText(state([])), "no changes"); assert.equal(P.totalText(state([["a", "A", 1]])), "1 file +1"); assert.equal(P.totalText(state([["a", "D", 0, 2]], { cut: true })), "1+ files −2");
});
test("line counts as detail runs: signs and words kept, only the counts coloured", () => {
  const plain = d => typeof d === "string" ? d : d.map(p => p.text).join("");
  assert.deepEqual(P.linesDetail([104, 14]), [{ text: "+104", tone: "added" }, { text: " " }, { text: "−14", tone: "removed" }]);
  assert.deepEqual(P.linesDetail([5, 0]), [{ text: "+5", tone: "added" }]);
  assert.deepEqual(P.linesDetail([0, 3]), [{ text: "−3", tone: "removed" }]);
  assert.deepEqual(P.linesDetail([0, 0]), []); assert.deepEqual(P.linesDetail(undefined), []);
  for (const v of [[104, 14], [5, 0], [0, 3], [0, 0], undefined]) assert.equal(plain(P.linesDetail(v)), P.linesOf(v));
  assert.deepEqual(P.totalDetail(state([["a", "M", 3, 2]])), [{ text: "1 file" }, { text: " " }, { text: "+3", tone: "added" }, { text: " " }, { text: "−2", tone: "removed" }]);
  // The `+` of "20000+ files" counts files, not added lines: it stays neutral.
  assert.deepEqual(P.totalDetail(state([["a", "D", 0, 2]], { cut: true })), [{ text: "1+ files" }, { text: " " }, { text: "−2", tone: "removed" }]);
  assert.equal(P.totalDetail(state([])), "no changes");
  for (const s of [state([]), state([["a", "A", 1]]), state([["a", "M", 3, 2], ["b", "D", 0, 4]]), state([["a", "D", 0, 2]], { cut: true }), state([["a", "A"], ["b", "M"]])]) assert.equal(plain(P.totalDetail(s)), P.totalText(s));
});
test("line counts in columns: the widest counts below the total set the columns; a missing side reserves its column empty", () => {
  const plain = d => typeof d === "string" ? d : d.map(p => p.text).join("");
  // Ten folders of 900 added / 5 removed each: the rows take 3 and 1 figures, the total 4 and 2 — the columns are the rows'.
  const wide = state(Array.from({ length: 10 }, (_, i) => [`d${i}/f`, "M", 900, 5]));
  assert.deepEqual(P.lineCols(wide), [3, 1]);
  assert.deepEqual(P.lineCols(state([])), [1, 1]);
  const cols = [30, 24];
  assert.deepEqual(P.linesDetail([5, 0], cols), [{ text: "+5", tone: "added", w: 30 }, { text: " " }, { text: "", tone: "removed", w: 24 }], "a plus alone still keeps the separator: its + ends where a two-sided + ends");
  assert.deepEqual(P.linesDetail([0, 3], cols), [{ text: "", tone: "added", w: 30 }, { text: "−3", tone: "removed", w: 24 }]);
  assert.deepEqual(P.linesDetail([5, 3], cols), [{ text: "+5", tone: "added", w: 30 }, { text: " " }, { text: "−3", tone: "removed", w: 24 }]);
  assert.deepEqual(P.linesDetail([0, 0], cols), [], "a reserved column is not a count");
  for (const v of [[5, 0], [0, 3], [5, 3], [0, 0], undefined]) assert.equal(plain(P.linesDetail(v, cols)).trimEnd(), P.linesOf(v), "joined, the words are the ones read aloud: a plus-only separator is trailing whitespace only");
  assert.deepEqual(P.totalDetail(state([["a", "A", 5]]), cols), [{ text: "1 file" }, { text: " " }, { text: "+5", tone: "added", w: 30 }, { text: " " }, { text: "", tone: "removed", w: 24 }]);
});
test("the branch, folder and file rows carry the coloured counts; their spoken form and the neutral details don't move", () => {
  const was = host.focused; host.spaces = []; host.panes = []; host.agents = []; host.focused = { pane: null, terminal: null, cwd: null };
  try {
    const view = new Files(); view.init(null, makeCx());
    const s = Object.assign(P.emptyState(true), { repo: true, branch: "main" });
    P.mark(s, "src/a.js", "M"); P.addLines(s, "src/a.js", 3, 2); P.mark(s, "src/b.js", "D"); P.addLines(s, "src/b.js", 0, 4); s.binary.add("bin.dat");
    const folder = { state: s, root: "/w", on: null, only: false, files: new Set() }, page = view.view;
    const branch = page.branchRow(folder);
    assert.deepEqual(branch.detail, [{ text: "2 files" }, { text: " " }, { text: "+3", tone: "added" }, { text: " " }, { text: "−6", tone: "removed" }]);
    assert.equal(branch.say, "main, 2 files changed, 3 lines added, 6 removed");
    const dir = page.rowOf(folder, { kind: "folder", rel: "src", lv: 0, open: false, gone: false, ignored: false, name: "src", end: "src" }, 0);
    assert.deepEqual(dir.detail, [{ text: "+3", tone: "added" }, { text: " " }, { text: "−6", tone: "removed" }]);
    assert.equal(dir.say, "src, folder, 2 files changed");
    const file = page.rowOf(folder, { kind: "file", rel: "src/a.js", lv: 1, letter: "M", name: "a.js", own: false, dim: false, broken: false, ignored: false }, 0);
    assert.deepEqual(file.detail, [{ text: "+3", tone: "added" }, { text: " " }, { text: "−2", tone: "removed" }]);
    assert.equal(file.say, "a.js, +3 −2");
    assert.equal(page.rowOf(folder, { kind: "file", rel: "bin.dat", lv: 0, letter: "M", name: "bin.dat", own: false, dim: false, broken: false, ignored: false }, 0).detail, "binary");
  } finally { host.focused = was; }
});
test("ignored files and folders, descendants included: dim row with an eye-off trail where no detail stands, no repetitive detail, path in the tooltip and ignored in what is read aloud; changed files are untouched, ordinary folders at rest ink", () => {
  const was = host.focused; host.spaces = []; host.panes = []; host.agents = []; host.focused = { pane: null, terminal: null, cwd: null };
  try {
    const view = new Files(); view.init(null, makeCx());
    const s = Object.assign(P.emptyState(true), { repo: true, branch: "main" });
    P.mark(s, "tmp/kept.js", "M"); P.addLines(s, "tmp/kept.js", 2, 1); P.mark(s, "src/gone.js", "D");
    const folder = { state: s, root: "/w", on: null, only: false, files: new Set() }, page = view.view;
    // The ignored folder itself, and what a folder's counts still say inside it.
    const dir = page.rowOf(folder, { kind: "folder", rel: "tmp", end: "tmp", name: "tmp", lv: 0, open: false, gone: false, dim: true, ignored: true }, 0);
    assert.deepEqual([dir.dim, dir.detail, dir.say, dir.title, dir.ink, dir.trail], [true, [{ text: "+2", tone: "added" }, { text: " " }, { text: "−1", tone: "removed" }], "tmp, folder, ignored, 1 file changed", "tmp, ignored", "rest", undefined], "its counts keep the right side: no trail over them");
    // A descendant folder: same style, the full path kept, and no “ignored” written on every line.
    const sub = page.rowOf(folder, { kind: "folder", rel: "tmp/sub", end: "tmp/sub/deep", name: "sub/deep", lv: 1, open: false, gone: false, dim: true, ignored: false }, 0);
    assert.deepEqual([sub.dim, sub.detail, sub.say, sub.title, sub.trail], [true, "", "sub/deep, folder, ignored", "tmp/sub/deep, ignored", "eye-off"], "no detail at the right: the eye-off stands there");
    const open = page.rowOf(folder, { kind: "folder", rel: "tmp", end: "tmp", name: "tmp", lv: 0, open: true, gone: false, dim: true, ignored: true }, 0);
    assert.deepEqual([open.detail, open.trail], ["", "eye-off"], "open, its counts are below it: no detail here either");
    const file = page.rowOf(folder, { kind: "file", rel: "tmp/x.log", lv: 1, letter: null, name: "x.log", own: false, dim: true, ignored: false, broken: false }, 0);
    assert.deepEqual([file.dim, file.detail, file.say, file.title, file.ink, file.state, file.trail], [true, "", "x.log, ignored", "tmp/x.log, ignored", "low", null, "eye-off"]);
    const direct = page.rowOf(folder, { kind: "file", rel: "out", lv: 0, letter: null, name: "out", own: false, dim: true, ignored: true, broken: false }, 0);
    assert.deepEqual([direct.dim, direct.detail, direct.say, direct.title, direct.trail], [true, "", "out, ignored", "out, ignored", "eye-off"]);
    // A broken link inside an ignored folder keeps its own detail, and says both.
    const broken = page.rowOf(folder, { kind: "file", rel: "tmp/dead", lv: 1, letter: null, name: "dead", own: false, dim: true, ignored: false, broken: true }, 0);
    assert.deepEqual([broken.dim, broken.detail, broken.say, broken.title, broken.trail], [true, "broken link", "dead, ignored, broken link", "tmp/dead, ignored", undefined], "its own detail stands at the right instead");
    // Ordinary rows: nothing moves. A changed file keeps its mark, ink and coloured counts; a deleted one its strike.
    const plain = page.rowOf(folder, { kind: "file", rel: "src/a.js", lv: 1, letter: null, name: "a.js", own: false, dim: false, ignored: false, broken: false }, 0);
    assert.deepEqual([plain.dim, plain.detail, plain.say, plain.title, plain.ink, plain.trail], [false, "", "a.js", undefined, "rest", undefined]);
    const kept = page.rowOf(folder, { kind: "file", rel: "tmp/kept.js", lv: 1, letter: "M", name: "kept.js", own: false, dim: false, ignored: false, broken: false }, 0);
    assert.deepEqual([kept.dim, kept.detail, kept.say, kept.title, kept.ink, kept.state, kept.trail], [false, [{ text: "+2", tone: "added" }, { text: " " }, { text: "−1", tone: "removed" }], "kept.js, +2 −1", undefined, "front", "modified", undefined]);
    // A changed file inside an ignored folder: its counts stand at the right, so no trail joins them.
    const counted = page.rowOf(folder, { kind: "file", rel: "tmp/kept.js", lv: 1, letter: "M", name: "kept.js", own: false, dim: true, ignored: false, broken: false }, 0);
    assert.deepEqual([counted.detail, counted.trail], [[{ text: "+2", tone: "added" }, { text: " " }, { text: "−1", tone: "removed" }], undefined]);
    const gone = page.rowOf(folder, { kind: "file", rel: "src/gone.js", lv: 1, letter: "D", name: "gone.js", own: false, dim: false, ignored: false, broken: false }, 0);
    assert.deepEqual([gone.dim, gone.detail, gone.say, gone.gone, gone.trail], [false, "", "gone.js, deleted", true, undefined]);
    const ordinary = page.rowOf(folder, { kind: "folder", rel: "src/ui", end: "src/ui", name: "ui", lv: 1, open: false, gone: false, dim: false, ignored: false }, 0);
    assert.deepEqual([ordinary.dim, ordinary.detail, ordinary.say, ordinary.title, ordinary.ink, ordinary.trail], [false, "", "ui, folder", "src/ui", "rest", undefined], "an ordinary folder is at rest ink now, apart from the dim ignored ones");
    const goneDir = page.rowOf(folder, { kind: "folder", rel: "old", end: "old", name: "old", lv: 0, open: false, gone: true, dim: false, ignored: false }, 0);
    assert.deepEqual([goneDir.ink, goneDir.gone, goneDir.trail], ["low", true, undefined], "a gone folder keeps the low ink");
  } finally { host.focused = was; }
});
test("the +/- columns are measured for the panel: widest counts below the total set them, a single-sided file reserves the missing column, under 300px nothing is reserved; folders a subtle weight, files keep their extension, and the tree rests lower under the branch", () => {
  const was = host.focused; host.spaces = []; host.panes = []; host.agents = []; host.focused = { pane: null, terminal: null, cwd: null };
  try {
    const view = new Files(); view.init(null, makeCx());
    const page = view.view, s = Object.assign(P.emptyState(true), { repo: true, branch: "main" });
    P.mark(s, "src/a.js", "M"); P.addLines(s, "src/a.js", 5, 0); P.mark(s, "src/b.js", "M"); P.addLines(s, "src/b.js", 123, 45);
    const folder = { state: s, root: "/w", on: null, only: false, files: new Set() };
    page.nav.width = 320;
    const cols = page.colsOf(s);
    // src aggregated below the total: +128 / −45, three and two figures.
    assert.ok(cols && cols[0] > cols[1] && cols[1] > 0, "the added column is the wider of the two here");
    const only = page.rowOf(folder, { kind: "file", rel: "src/a.js", lv: 1, letter: "M", name: "a.js", own: false, dim: false, broken: false, ignored: false }, 0, cols);
    assert.deepEqual(only.detail, [{ text: "+5", tone: "added", w: cols[0] }, { text: " " }, { text: "", tone: "removed", w: cols[1] }], "no removal: its column stands empty, where other rows' removals stand, separator kept");
    assert.equal(only.say, "a.js, +5", "the separator changes nothing read aloud");
    assert.equal(only.keepExt, true, "a file row keeps its extension under a cut");
    const both = page.rowOf(folder, { kind: "file", rel: "src/b.js", lv: 1, letter: "M", name: "b.js", own: false, dim: false, broken: false, ignored: false }, 0, cols);
    assert.deepEqual(both.detail, [{ text: "+123", tone: "added", w: cols[0] }, { text: " " }, { text: "−45", tone: "removed", w: cols[1] }]);
    const own = page.rowOf(folder, { kind: "file", rel: "nested", lv: 0, letter: "M", name: "nested", own: true, dim: false, broken: false, ignored: false }, 0, cols);
    assert.equal(own.keepExt, undefined, "a nested repository shown as a folder keeps no extension");
    const dir = page.rowOf(folder, { kind: "folder", rel: "src", lv: 0, open: false, gone: false, ignored: false, name: "src", end: "src" }, 0, cols);
    assert.deepEqual([dir.weight, dir.keepExt, dir.detail], [500, undefined, [{ text: "+128", tone: "added", w: cols[0] }, { text: " " }, { text: "−45", tone: "removed", w: cols[1] }]], "a folder is a touch heavier, and its counts stand in the same columns");
    // Narrow panel: no column is reserved, and a row built without columns is as it was.
    page.nav.width = 280;
    assert.equal(page.colsOf(s), undefined);
    assert.deepEqual(page.rowOf(folder, { kind: "file", rel: "src/a.js", lv: 1, letter: "M", name: "a.js", own: false, dim: false, broken: false, ignored: false }, 0).detail, [{ text: "+5", tone: "added" }]);
    // The built page: the branch row's counts stand in the columns too, and the tree rests 10px under it.
    const built = new Folder("k", "/w", null); built.state = s; built.ready = true;
    built.listings = new Map([["", listing("src/")], ["src", listing("a.js", "b.js")]]);
    page.folder = built; page.nav.width = 320;
    const items = page.build();
    assert.deepEqual([items[0].key, items[1].key, items[1].gap], ["branch", "d/src", 10]);
    assert.ok(items[0].detail.some(part => part.text === "+128" && part.w === cols[0]), "the total stands in the added column");
    assert.deepEqual(items[1].detail, dir.detail);
  } finally { host.focused = was; }
});
test("change bars stand at 12px in Files only: the same +8 shift at every level, not cumulative, and nothing else moves", async () => {
  const was = host.focused; host.spaces = []; host.panes = []; host.agents = []; host.focused = { pane: null, terminal: null, cwd: null };
  try {
    const Lib = await import("../lib/sizes.js");
    for (const density of ["normal", "compact"]) {
      assert.equal(Sz.sizesOf(density).x.bar, 12, `${density}: Files' own gutter`);
      assert.equal(Lib.sizesOf(density).x.bar, 4, `${density}: the shared gutter every other mod uses is untouched`);
      assert.deepEqual([Sz.sizesOf(density).x.inset, Sz.sizesOf(density).x.icon, Sz.sizesOf(density).x.name, Sz.sizesOf(density).x.level], [12, 20, 46, 26], `${density}: targets, icons, names and the level step stay where they were`);
    }
    const view = new Files(); view.init(null, makeCx());
    const s = Object.assign(P.emptyState(true), { repo: true, branch: "main" });
    P.mark(s, "src/a.js", "M"); for (let lv = 0; lv <= 3; lv++) P.mark(s, `f${lv}.js`, "M");
    const folder = { state: s, root: "/w", on: null, only: false, files: new Set() }, page = view.view;
    const dir = page.rowOf(folder, { kind: "folder", rel: "src", lv: 0, open: false, gone: false, dim: false, ignored: false, name: "src", end: "src" }, 0);
    const files = [0, 1, 2, 3].map(lv => page.rowOf(folder, { kind: "file", rel: `f${lv}.js`, lv, letter: "M", name: `f${lv}.js`, own: false, dim: false, broken: false, ignored: false }, 0));
    page.list.set([dir, ...files]);
    const drawnList = page.list.draw(makeCx(), { width: 320 }), every = [...tree(drawnList)];
    const bars = every.filter(e => e.set.id?.endsWith("/bar")).map(e => [e.set.id, e.set.left]);
    assert.deepEqual(bars.map(([, left]) => left), [12, 12, 38, 64, 90], "12px at level 0 (folder and file), then the usual 26px step: the +8 shift is the same at every level, not cumulative");
    const hits = every.filter(e => e.set.id?.endsWith("/hit")).map(e => e.set.left);
    assert.deepEqual(hits, [12, 12, 38, 64, 90], "the hit targets (and with them icons and names) did not move");
  } finally { host.focused = was; }
});
test("Files offers saved HTML in the menu only, rechecking the file, view and Hide names", async () => {
  const was = { exec: host.exec, props: host.props, options: host.options, spaces: host.spaces, focused: host.focused, notes: host.notes, shared: host.shared };
  try {
    const url = "http://127.0.0.1:8000/a.htm?__herdr_preview=token", calls = [], opened = [];
    host.props = { part: "page" }; host.options = {}; host.notes = []; host.shared = {};
    host.focused = { pane: null, terminal: null, cwd: null };
    let task, answer;
    host.exec = async (cmd, argv) => {
      if (cmd !== "python3") return { code: 1, stdout: "" };
      calls.push(argv);
      await answer.promise;
      return { code: 0, stdout: url };
    };
    for (const on of [null, "vps"]) {
      host.spaces = [{ active: true, id: "html", folder: "/w", machine: on, tabs: [] }];
      const cx = makeCx(), view = new Files();
      cx.spawn = () => {};
      view.init(null, cx);
      const page = view.view, folder = new Folder(page.place().key, "/w", on);
      page.folder = folder;
      const rel = "a.HtMl", file = { kind: "file", rel, name: rel, lv: 0, letter: null, own: false };
      folder.listings.set("", listing(rel));
      page.can = { agent: "t1", opens: true, editor: true };
      const row = page.rowOf(folder, file, 0), browser = row => row.menu().rows({ go: f => f }).find(r => r?.key === "browser");
      assert.deepEqual(row.acts.map(a => a.id), ["look", "edit", "open"]);
      for (const change of [{ rel: "a.xhtml" }, { letter: "D" }, { own: true }, { kind: "folder", end: rel }])
        assert.equal(browser(page.rowOf(folder, { ...file, ...change }, 0)), undefined);
      const action = browser(row);
      assert.equal(action.name, "Open in Browser");
      assert.equal(action.icon, "globe");
      cx.spawn = f => { task = f(cx); };
      cx.open_url = url => opened.push(url);
      const press = () => action.act(cx);
      host.options.hide_names = true;
      assert.equal(browser(row), undefined);
      press();
      host.options.hide_names = false;
      answer = Promise.withResolvers();
      press(); press();
      answer.resolve(); await task;
      assert.deepEqual(calls, [[join(host.appHome, "mods/kanade-editor/html-preview.py"), "browser", "/w/" + rel, on ?? "", ""]]);
      assert.deepEqual(opened, [url]);
      calls.length = opened.length = 0;
      for (const cancel of ["hide", "collapse", "delete", "switch", "close"]) {
        answer = Promise.withResolvers();
        press();
        await new Promise(resolve => setImmediate(resolve));
        if (cancel === "hide") host.options.hide_names = true;
        if (cancel === "collapse") host.shared["kanade.right"] = { v: 1, open: false };
        if (cancel === "delete") folder.state.files.set(rel, "D");
        if (cancel === "switch") page.folder = null;
        if (cancel === "close") view.close();
        answer.resolve(); await task;
        press();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(calls.length, 1, cancel);
        assert.deepEqual(opened, []);
        calls.length = 0;
        host.options.hide_names = false; host.shared = {}; folder.state.files.clear(); page.folder = folder;
      }
    }
    assert.deepEqual(host.notes, []);
  } finally { Object.assign(host, was); }
});

test("a file row: quick look on Space and edit on E, in the acts and the menu; the diff still unfolds; what is gone or a folder is not looked at", () => {
  const was = host.focused; host.spaces = []; host.panes = []; host.agents = []; host.focused = { pane: null, terminal: null, cwd: null };
  try {
    const view = new Files(); view.init(null, makeCx());
    const s = Object.assign(P.emptyState(true), { repo: true, branch: "main" });
    P.mark(s, "src/a.js", "M"); P.addLines(s, "src/a.js", 3, 2); P.mark(s, "src/gone.js", "D");
    const folder = { state: s, root: "/w", on: "vps", only: false, files: new Set() }, page = view.view;
    page.can = { agent: "vps/t1", opens: true, editor: true };
    const file = page.rowOf(folder, { kind: "file", rel: "src/a.js", lv: 1, letter: "M", name: "a.js", own: false, dim: false, broken: false, ignored: false }, 0);
    const props = { file: "/w/src/a.js", folder: "/w", on: "vps", line: null };
    // Inspect the actual buttons: the shared row silently caps the hover strip at three.
    const cx = makeCx();
    page.list.set([file]);
    const buttons = [...tree(page.list.draw(cx, { width: 320 }))].filter(e => e.set.id?.includes("/act/"));
    assert.deepEqual(buttons.map(e => [e.set.id.split("/").at(-1), e.set.accessibility_label]), [
      ["look", "Quick look"], ["edit", "Edit file"], ["open", "Open in the editor"],
    ]);
    host.runs.length = 0; buttons[2].on.on_click({}, cx);
    assert.equal(host.runs[0][0], "tab.new");
    assert.equal(host.runs[0][1].argv.at(-2), props.file);
    host.runs.length = 0; file.keys.space(makeCx());
    assert.deepEqual(host.runs, [["overlay", { mod: "kanade-preview", kind: "window", key: "kanade-preview", frame: "none", props }]]);
    host.runs.length = 0; file.keys.e(makeCx());
    assert.deepEqual(host.runs, [["tab.new", { mod: "kanade-editor", name: "a.js", props }]]);
    // Mention stays available beside all the hover actions, copy and discard.
    const rows = file.menu().rows({ go: f => f });
    assert.deepEqual(rows.map(r => [r.key, r.detail ?? ""]), [["look", "Space"], ["edit", "E"], ["mention", ""], ["open", ""], ["copy", ""], ["discard", ""]]);
    host.runs.length = 0; rows.find(r => r.key === "look").act(makeCx());
    assert.deepEqual(host.runs, [["overlay", { mod: "kanade-preview", kind: "window", key: "kanade-preview", frame: "none", props }]]);
    // Pressing the row still unfolds its diff; Space no longer has to wait for it.
    assert.equal(typeof file.act, "function"); assert.equal(file.open, false);
    const gone = page.rowOf(folder, { kind: "file", rel: "src/gone.js", lv: 1, letter: "D", name: "gone.js", own: false, dim: false, broken: false, ignored: false }, 0);
    assert.deepEqual([gone.acts.map(a => a.id), gone.keys], [["mention"], undefined]);
    const own = page.rowOf(folder, { kind: "file", rel: "nested", lv: 0, letter: "M", name: "nested", own: true, dim: false, broken: false, ignored: false }, 0);
    assert.deepEqual([own.acts.map(a => a.id), own.keys], [["mention"], undefined]);
    const dir = page.rowOf(folder, { kind: "folder", rel: "src", lv: 0, open: false, gone: false, ignored: false, name: "src", end: "src" }, 0);
    assert.deepEqual([dir.acts, dir.keys], [undefined, undefined]); // a folder keeps its menu, and nothing to look at
    assert.deepEqual(dir.menu().rows({ go: f => f }).filter(Boolean).map(r => r.key), ["mention", "copy"]); // no discard, as before
  } finally { host.focused = was; }
});
test("when the last change goes, Only changes is off: the plain tree unfolds and its More files widens; while changes remain, the filtered tree still folds its own way", () => {
  const was = host.focused; host.spaces = []; host.panes = []; host.agents = []; host.focused = { pane: null, terminal: null, cwd: null };
  try {
    const view = new Files(); view.init(null, makeCx());
    const page = view.view, folder = new Folder("k", "/w", null), cx = { ...makeCx(), spawn: () => ({ cancel() {} }) };
    folder.state = state([]); folder.ready = true; folder.only = true;
    folder.listings = new Map([["", listing("docs/", ...Array.from({ length: 500 }, (_, i) => `f${i}`))], ["docs", listing("x")]]);
    page.folder = folder;
    const items = page.build();
    // The tree, not the changed files alone: no way back at the bottom, and no filter toggle on the branch without changes.
    assert.ok(items.some(i => i.key === "d/docs")); assert.ok(!items.some(i => i.key === "rest")); assert.deepEqual(page.branchRow(folder).acts, []);
    // Unfolding a folder works in the tree's own set, and switches the stale filter off for good.
    items.find(i => i.key === "d/docs").act(cx);
    assert.deepEqual([folder.only, folder.open.has("docs"), folder.shut.has("docs")], [false, true, false]);
    // More files in the plain tree is a stop that widens its folder, and says files, not changed files.
    const more = items.find(i => i.key === "m/");
    assert.deepEqual([more.name, typeof more.act], ["301 more files", "function"]);
    more.act(cx);
    assert.equal(folder.wide.get(""), R.WIDER); assert.equal(R.treeRows(folder).filter(l => l.kind === "file").length, 501);
    // While changes remain, the filter is really on: folders fold in shut, and More files stays a dead end there.
    const filtered = new Folder("k2", "/w", null); filtered.state = state([["src/a.js", "M"]]); filtered.only = true;
    filtered.flipFolder("src", cx);
    assert.deepEqual([filtered.only, filtered.open.has("src"), filtered.shut.has("src")], [true, false, true]);
    const dead = page.rowOf(filtered, { kind: "more", rel: "", lv: 0, more: 10, changed: 10 }, 0);
    assert.deepEqual([dead.name, dead.act, dead.title], ["10 more changed files", undefined, "Too many to show here"]);
  } finally { host.focused = was; }
});
test("twenty thousand files give the hand back, and stop at the limit", async () => {
  let rests = 0;
  const s = Object.assign(P.emptyState(true), { repo: true }), text = Array.from({ length: P.MOST + 50 }, (_, i) => `? d${i % 300}/s${i % 7}/f${i}\0`).join("");
  await P.parseStatus(text, s, async () => { rests++; });
  assert.equal(s.files.size, P.MOST); assert.ok(s.cut); assert.match(P.totalText(s), /^20000\+ files/); assert.ok(rests >= 0);
  const lines = R.changedRows(known(s, {}, { only: true })); assert.ok(lines.length < 3000); assert.equal(lines.at(-1).kind, "more"); assert.equal(lines.at(-1).more, P.MOST - R.ONLY);
});
test("names: natural order, folders first, and nothing breaks a line or turns it around", () => {
  assert.deepEqual(listing("file10", "File2", "z/", "É/", "d/", "e").list.map(e => e.name), ["d", "É", "z", "e", "File2", "file10"]);
  assert.equal(T.plain("a\nb\u202ec\td"), "a↵b\ufffdc  d"); assert.equal(D.parseListing("fa\0+\0").more, true); assert.deepEqual(D.parseListing("Bx\0").list[0].broken, true);
  assert.equal(T.relTo("/a/b", "/a/bc"), null); assert.equal(T.relTo("/a/b/", "/a/b"), ""); assert.equal(T.relTo("C:\\x", "c:\\x\\y"), null); assert.equal(T.join("C:\\x", "a/b"), "C:\\x\\a\\b"); assert.equal(T.join("/", "a"), "/a");
});
test("the tree: folders on demand, one that holds a single folder is written with it, what is deleted, three steps at most", () => {
  const s = state([["src/ui/Gone.tsx", "D", 0, 9], ["src/ui/a.ts", "M", 1, 1], ["old/x", "D", 0, 2]]);
  const k = known(s, { "": listing("src/", "docs/", "README.md"), src: listing("ui/"), "src/ui": listing("a.ts") }, { open: new Set(["src"]) });
  assert.deepEqual(drawn(R.treeRows(k)), ["docs", "old", "src/ui/", "  a.ts M", "  Gone.tsx D", "README.md"]);
  assert.equal(R.treeRows(k)[1].gone, true); k.open.clear(); assert.deepEqual(drawn(R.treeRows(k)), ["docs", "old", "src", "README.md"]);
  const deep = known(state([]), { "": listing("a/", "z"), a: listing("b/", "1"), "a/b": listing("c/", "2"), "a/b/c": listing("d/", "3"), "a/b/c/d": listing("e/", "4"), "a/b/c/d/e": listing("5") }, { open: new Set(["a", "a/b", "a/b/c", "a/b/c/d", "a/b/c/d/e"]) });
  assert.deepEqual(drawn(R.treeRows(deep)), ["a/", "  b/", "    c/", "      d/", "      4", "      d/e/", "      5", "      3", "    2", "  1", "z"]);
});
test("the tree: a large folder says what is left, and how much of it changed", () => {
  const names = Array.from({ length: 500 }, (_, i) => `f${i}`), k = known(state([["f499", "M", 1]]), { "": listing(...names) });
  const lines = R.treeRows(k); assert.equal(lines.length, R.SHOWN + 1); assert.deepEqual([lines.at(-1).more, lines.at(-1).changed], [300, 1]);
  k.wide.set("", R.WIDER); assert.equal(R.treeRows(k).length, 500);
  k.listings.set("e", listing()); k.listings.set("", listing("e/", "bad/")); k.errors.set("bad", "You may not read it"); k.open = new Set(["e", "bad"]); assert.deepEqual(drawn(R.treeRows(k)).slice(0, 4), ["bad/", "  <say>", "e/", "  <say>"]);
});
test("the changed files alone, unfolded until folded; ignored files are told", () => {
  const s = state([["db/m/014.sql", "A", 57], ["db/m/015.sql", "M", 1], ["a/b/c.ts", "M"], ["z", "?"]]), k = known(s, {}, { only: true });
  assert.deepEqual(drawn(R.changedRows(k)), ["a/b/", "  c.ts M", "db/m/", "  014.sql A", "  015.sql M", "z ?"]);
  k.shut.add("db"); assert.deepEqual(drawn(R.changedRows(k)), ["a/b/", "  c.ts M", "db/m", "z ?"]);
  s.ignored.add("dist"); s.forced.add("dist").add("dist/kept"); s.ignored.add("tmp"); k.listings = new Map([["", listing("dist/", "tmp/")], ["tmp", listing("x", "y")]]); k.open.add("tmp");
  assert.deepEqual(R.treeRows(k).filter(l => l.kind !== "say").map(l => [l.name, l.dim, l.ignored]), [["a", false, false], ["db", false, false], ["dist", false, false], ["tmp", true, true], ["x", true, false], ["y", true, false]].filter(([n]) => !["a", "db"].includes(n)));
});
test("what the watch says and nobody sees", () => {
  const s = state([]), open = new Map([["", 1], ["src", 1]]); s.ignored.add("dist");
  assert.ok(R.unseen("dist/a/b", s, open)); assert.ok(!R.unseen("dist", s, open)); assert.ok(!R.unseen("src/a", s, open)); assert.ok(!R.unseen("lib/a", s, open)); assert.ok(!R.unseen(".git/HEAD", s, open)); assert.ok(R.unseen(".git/index.lock", s, open));
  s.jj = true; assert.ok(R.unseen(".jj/working_copy/x", s, open)); assert.ok(!R.unseen(".jj/repo/op_heads/heads/ab12", s, open));
});
test("a diff, a preview, and what can't be shown", () => {
  const patch = "diff --git a/x b/x\nindex 1..2 100644\n--- a/x\n+++ b/x\n@@ -1,3 +1,3 @@ f\n a\n-b\r\n+++c\n@@ -9 +9 @@\n--- d\n\\ No newline at end of file\n+e\n";
  assert.deepEqual(F.parsePatch(patch, 80), { lines: [" a", "-b", "+++c", "~", "--- d", "+e"], more: 0, why: "" }); assert.deepEqual(F.parsePatch(patch, 2), { lines: [" a", "-b"], more: 3, why: "" });
  assert.equal(F.parsePatch("diff --git a/x b/x\nBinary files a/x and b/x differ\n", 9).why, "Binary file"); assert.equal(F.parsePatch("diff --git a/x b/y\nsimilarity index 100%\nrename from x\nrename to y\n", 9).why, "Renamed, nothing else changed");
  assert.equal(F.parsePatch("diff --git a/x b/x\nold mode 100644\nnew mode 100755\n", 9).why, "Only its permissions changed");
  assert.deepEqual(F.parseText("a\nb\nc\n", 2), { lines: [" a", " b"], more: 1, why: "" }); assert.equal(F.parseText("", 2).why, "Empty file"); assert.deepEqual(F.parseText("a\nb\ncut", 9, { whole: false, total: 50 }), { lines: [" a", " b"], more: 48, why: "" });
  assert.equal(F.parsePeek("b2048", 9).why, "Binary file, 2 KB"); assert.equal(F.parsePeek("g", 9).why, "It isn’t there any more"); assert.equal(F.parseText("x".repeat(9999), 9).lines[0].length, 301);
  assert.equal(F.fileset('a "b"\\c\n'), 'root-file:"a \\"b\\"\\\\c\\n"');
});
test("code is drawn by blocks; far from what is seen only its room is kept", () => {
  const content = { lines: Array.from({ length: 45 }, (_, i) => `${i % 2 ? "+" : "-"}line ${i}`), more: 0, why: "" }, k = known(state([["a", "M", 1]]), { "": listing("a") }, { files: new Set(["a"]), contents: new Map([["a", content]]) }), codes = R.treeRows(k).filter(l => l.kind === "code");
  assert.deepEqual(codes.map(c => [c.from, c.to]), [[0, 20], [20, 40], [40, 45]]);
  const list = { slots: new Map([["c", { y: 5000, h: 400 }]]), view: { top: 0, height: 800 } }, block = codeBlock(list, "c", codes[0]); assert.equal(texts(block.draw()).length, 0); assert.equal(block.h, 404);
  list.view.top = 4600; assert.equal(texts(block.draw()).length, 20); assert.equal([...tree(block.draw())].filter(e => e.set.line_through).length, 10);
});
test("which folder: the space's, the repository of the pane once out of it, when it begins lower, or when the space says little", () => {
  const space = (folder, more) => ({ id: "s", active: true, folder, machine: null, tabs: [{ id: "t" }], ...more }), pane = (cwd, more) => ({ pane: "p", terminal: "t1", tab: "t", cwd, branch: null, ...more }), focus = { pane: "p", terminal: "t1", cwd: null };
  const at = (s, p, { last = new Map(), tops = {}, focused = focus } = {}) => { const r = W.placeOf({ spaces: [s], panes: p ? [p] : [], focused, home: "/home/me" }, last, dir => dir in tops ? tops[dir] : ""); return r && [r.root, r.on, ...(r.sure ? [] : ["?"])]; };
  assert.deepEqual(at(space("/w/app"), pane("/w/app/src")), ["/w/app", null]); assert.deepEqual(at(space("/w/app"), pane("/w/application")), ["/w/application", null]); assert.deepEqual(at(space("/home/me"), pane("/home/me/x")), ["/home/me/x", null]);
  // Several repositories in the space: that of the pane, from its top, whatever Herdr says of a branch.
  for (const branch of [null, "main"]) { const tops = { "/w/app": "/w/app", "/w/app/src": "/w/app", "/w/lib/x": "/w/lib" }; for (const [cwd, root] of [["/w/app", "/w/app"], ["/w/app/src", "/w/app"], ["/w/lib/x", "/w/lib"], ["/w/notes", "/w"], ["/w", "/w"]]) assert.deepEqual(at(space("/w"), pane(cwd, { branch }), { tops }), [root, null], cwd); }
  // Not known yet: said so. Nothing to ask for the folder of the space itself.
  assert.deepEqual(at(space("/w"), pane("/w/app"), { tops: { "/w/app": undefined } }), ["/w", null, "?"]); assert.deepEqual(at(space("/w"), pane("/w"), { tops: { "/w": undefined } }), ["/w", null]);
  // Home on another machine is a folder as any other.
  assert.deepEqual(at(space("/home/me", { machine: "vps" }), pane("/home/me/x")), ["/home/me", "vps"]);
  assert.deepEqual(at(space("/srv", { machine: "vps" }), pane("/srv/x")), ["/srv", "vps"]); assert.deepEqual(at(space("/w/app"), pane(null, { terminal: null }), { last: new Map([["s", { cwd: "/elsewhere", on: null }]]) }), ["/elsewhere", null]);
  assert.equal(at(space(""), null), null); assert.deepEqual(at(space("/w/app"), null, { focused: { pane: null, terminal: "vps/t3", cwd: "/r" } }), ["/r", "vps"]);
});
test("the folder shown for a pane, here and in the menu of its head", () => {
  for (const [cwd, folder, top, shown] of [["/w/a/src", "/w/a", "/w/a", "/w/a"], ["/w/a/sub/x", "/w/a", "/w/a/sub", "/w/a/sub"], ["/m/pkg/a", "/m/pkg", "/m", "/m/pkg"], ["/w/ab", "/w/a", "", "/w/ab"], ["/else/r/src", "/w", "/else/r", "/else/r"], ["/home/me/r/src", "/home/me/", "/home/me/r", "/home/me/r"], ["/home/me/x", "/home/me", "/home/me", "/home/me/x"], ["/x/y", "/", "/", "/x/y"], ["/home/me/x", "", "/home", "/home/me/x"],
    ["C:\\w\\r\\src", "C:\\w", "C:/w/r", "C:\\w\\r"], ["C:\\w\\r", "C:\\w\\r", "C:/w/r", "C:\\w\\r"], ["/w/a\\b/c", "/w", "/w/a\\b", "/w/a\\b"]]) assert.equal(Repo.filesFolder(cwd, folder, "/home/me", top), shown, `${cwd} in ${folder}`);
});
test("where repositories begin: one read at a time, not again at once, and no answer keeps what was known", async () => {
  let now = 0, said = "/r", reads = 0; const tops = new W.Tops(async () => { reads++; return said; }, () => now);
  assert.equal(tops.get("/r/a", null), undefined); assert.deepEqual(await Promise.all([tops.refresh("/r/a", null), tops.refresh("/r/a", null)]), [true, false]); assert.equal(tops.get("/r/a", null), "/r"); assert.equal(tops.get("/r/a", "vps"), undefined);
  await tops.refresh("/r/a", null); assert.equal(reads, 1); now = 20_000; assert.equal(await tops.refresh("/r/a", null), false); assert.equal(reads, 2);
  said = undefined; now = 40_000; assert.equal(await tops.refresh("/r/a", null), false); assert.equal(tops.get("/r/a", null), "/r"); assert.equal(await tops.refresh("/gone", null), true); assert.equal(tops.get("/gone", null), "");
  tops.put("/r/a", null, ""); assert.equal(tops.get("/r/a", null), ""); for (let i = 0; i < 200; i++) tops.put(`/d${i}`, null, ""); assert.equal(tops.seen.size, 100);
});
test("mentioning: from the agent's folder, quoted, never a line break, and not an agent that waits", () => {
  assert.equal(A.mentionOf("/w/a/b.ts", "/w"), "@a/b.ts "); assert.equal(A.mentionOf("/w/a b.ts", "/w"), '@"a b.ts" '); assert.equal(A.mentionOf("/x/y", "/w"), "@/x/y "); assert.equal(A.mentionOf("/w/a\nb", "/w"), null); assert.equal(A.mentionOf("/w", "/w"), "@/w ");
  host.focused = { tab: "t", pane: "p1" }; host.agents = [{ address: "t2", tab: "t", pane: "p2", status: "idle" }]; assert.equal(A.agentHere(null), "t2"); assert.equal(A.agentHere("vps"), null);
  host.agents.push({ address: "t1", tab: "t", pane: "p1", status: "blocked" }); assert.equal(A.agentHere(null), null); host.agents = [{ address: "vps/t1", tab: "t", pane: "p1", status: "working" }]; assert.equal(A.agentHere("vps"), "vps/t1"); host.agents = [];
});
test("the clock: in front only, slower after a slow read, at once on a change", () => {
  const p = Pace.newPace(0); assert.equal(Pace.due(p, true, 100, false), false); assert.equal(Pace.due(p, true, Pace.POLL, false), true); assert.equal(Pace.due(p, false, 1e9, false), false);
  assert.equal(Pace.changed(p, false, 0), false); assert.equal(Pace.due(p, true, 1, true), true); Pace.started(p); assert.equal(Pace.due(p, true, 1e9, false), false); Pace.ended(p, 2000, 0, true); assert.equal(p.watchAt, 10_000); assert.equal(Pace.changed(p, true, 5000), false); assert.equal(Pace.due(p, true, 10_000, true), true);
});

/* ---------- with the real programs ---------- */

const sh = (cwd, cmd, args) => execFileSync(cmd, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] }), git = (cwd, ...args) => sh(cwd, "git", args).toString();
let count = 0;
const repo = () => { const dir = join(TMP, `r${count++}`); mkdirSync(dir, { recursive: true }); git(dir, "init", "-q", "-b", "main"); git(dir, "config", "user.name", "B"); git(dir, "config", "user.email", "b@example.invalid"); /* `git commit` would start it behind our back, and it writes in .git */ git(dir, "config", "maintenance.auto", "false"); return dir; };
const read = (root, base = null) => G.readState(root, null, base, rest);
/** All that Undo must bring back: bytes, kind, mode, date to the second, and the index. */
const print = (dir, rels, jj = false) => JSON.stringify([rels.map(rel => { const at = join(dir, rel); if (!existsSync(at) && !lstatSync(at, { throwIfNoEntry: false })) return null; const st = lstatSync(at); return st.isSymbolicLink() ? ["link", readlinkSync(at)] : [st.mode, Math.floor(st.mtimeMs / 1000), readFileSync(at).toString("base64")]; }), jj ? "" : git(dir, "ls-files", "-s", "-z")]);
const ODD = ["-rf", "a b.txt", "é à.txt", "new\nline.txt", 'quo"te\\.txt', ":(top)x", "*", "sub dir/-x"];

test("giving up a change and Undo, to the byte: every kind of change, every kind of name", async () => {
  const dir = repo(), blob = Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 7919) % 256));
  mkdirSync(join(dir, "sub dir")); for (const rel of [...ODD, "gone", "gone2", "partly", "bin", "mode", "tolink", "old", "retyped"]) writeFileSync(join(dir, rel), rel === "old" ? "one\ntwo\nthree\nfour\n" : `first ${rel}\n`);
  git(dir, "add", "-A"); git(dir, "commit", "-qm", "one");
  const first = Object.fromEntries(readdirSync(dir).filter(n => lstatSync(join(dir, n)).isFile()).map(n => [n, readFileSync(join(dir, n))]));
  for (const rel of ODD) writeFileSync(join(dir, rel), `second\r\nno end ${rel}`);
  rmSync(join(dir, "gone")); git(dir, "rm", "-q", "gone2"); writeFileSync(join(dir, "partly"), "staged\n"); git(dir, "add", "partly"); writeFileSync(join(dir, "partly"), "staged, then more\n");
  writeFileSync(join(dir, "bin"), blob); chmodSync(join(dir, "mode"), 0o755); rmSync(join(dir, "tolink")); symlinkSync("nowhere at all\n", join(dir, "tolink")); git(dir, "mv", "old", "sub dir/new name"); writeFileSync(join(dir, "sub dir/new name"), "one\ntwo\nthree\nfour\nfive\n");
  writeFileSync(join(dir, "staged new"), "x"); git(dir, "add", "staged new"); writeFileSync(join(dir, "staged new"), "xy"); writeFileSync(join(dir, "never tracked"), blob, { mode: 0o600 }); mkdirSync(join(dir, "fresh")); writeFileSync(join(dir, "fresh/-n"), "");
  const s = await read(dir), rels = [...s.files.keys()];
  assert.equal(s.files.get("sub dir/new name"), "R"); assert.equal(s.files.get("never tracked"), "?"); assert.equal(s.files.get("staged new"), "A"); assert.equal(rels.length, ODD.length + 9 + 1, rels.join());
  for (const rel of rels) {
    const own = [rel, s.from.get(rel)].filter(Boolean), before = print(dir, own), all = git(dir, "status", "--porcelain=v2", "-z", "-uall");
    const given = await X.giveUp(s, rel, null);
    const now = await read(dir); assert.ok(!own.some(p => now.files.has(p)), `${rel} is given up`); assert.equal(now.files.size, rels.length - 1, rel);
    if (first[rel]) assert.deepEqual(readFileSync(join(dir, rel)), first[rel], rel); else if ("A?R".includes(s.files.get(rel))) assert.ok(!existsSync(join(dir, rel)), rel);
    await X.takeBack(JSON.parse(JSON.stringify(given)));
    assert.equal(print(dir, own), before, rel); assert.equal(git(dir, "status", "--porcelain=v2", "-z", "-uall"), all, rel);
  }
  assert.deepEqual(readdirSync(dir).filter(n => n.startsWith(".kanade")), []);
});
test("Undo doesn't write over what came since, and says where the copy is; nothing changes when git can't", async () => {
  const dir = repo(); writeFileSync(join(dir, "a"), "1\n"); git(dir, "add", "a"); git(dir, "commit", "-qm", "one"); writeFileSync(join(dir, "a"), "mine\n");
  let s = await read(dir); const given = await X.giveUp(s, "a", null); writeFileSync(join(dir, "a"), "later\n");
  await assert.rejects(X.takeBack(given), e => { const at = /What you gave up is in (.+)$/.exec(e.message)?.[1]; assert.equal(readFileSync(join(at, "1.before"), "utf8"), "mine\n"); return /changed since/.test(e.message); });
  assert.equal(readFileSync(join(dir, "a"), "utf8"), "later\n"); assert.equal(statSync(join(host.appHome, "kanade/files")).mode & 0o777, 0o700);
  s = await read(dir); writeFileSync(join(dir, ".git/index.lock"), ""); await assert.rejects(X.giveUp(s, "a", null), /Nothing was changed/); assert.equal(readFileSync(join(dir, "a"), "utf8"), "later\n"); rmSync(join(dir, ".git/index.lock"));
  assert.equal(X.canDiscard(state([["a", "U"]]), "a", null), false); assert.equal(X.canDiscard(state([]), "a", null), false);
  // Another machine keeps its copies in its own state folder.
  const far = await X.giveUp(s, "a", "vps"); assert.ok(existsSync(join(TMP, "state/kanade/files", far.id, "1.before"))); await X.takeBack(far); assert.equal(readFileSync(join(dir, "a"), "utf8"), "later\n");
});
test("before the first commit, in a folder of the repository, in one git ignores, and outside any", async () => {
  const dir = repo(); mkdirSync(join(dir, "in/deep"), { recursive: true }); mkdirSync(join(dir, "out")); writeFileSync(join(dir, "in/deep/a"), "1\n2\n"); writeFileSync(join(dir, "in/b"), "1\n"); writeFileSync(join(dir, "top"), "1\n"); writeFileSync(join(dir, ".gitignore"), "out\n*.log\n"); writeFileSync(join(dir, "in/x.log"), ""); git(dir, "add", "in/deep/a");
  const s = await read(join(dir, "in")); assert.ok(s.unborn); assert.deepEqual([...s.files], [["deep/a", "A"], ["b", "?"]]); assert.deepEqual(s.lines.get(""), [3, 0]); assert.ok(s.ignored.has("x.log")); assert.equal(s.prefix, "in/");
  assert.deepEqual((await F.readContent(join(dir, "in"), null, "deep/a", s, 80)).lines, ["+1", "+2"]); assert.deepEqual((await F.readContent(join(dir, "in"), null, "b", s, 80)).lines, ["+1"]);
  const was = print(dir, ["in/deep/a"]), given = await X.giveUp(s, "deep/a", null); assert.ok(!existsSync(join(dir, "in/deep/a"))); await X.takeBack(given); assert.equal(print(dir, ["in/deep/a"]), was);
  assert.ok((await read(join(dir, "out"))).rootIgnored); const none = join(TMP, "plain"); mkdirSync(none); const p = await read(none); assert.ok(p.known && !p.repo && !p.failed);
  // The repository read before is gone: found out, not believed.
  assert.equal((await read(none, G.baseOf(s))).repo, false);
});
test("the top of a repository: below it, in one inside another, in a worktree, and outside any; the lines of new files with odd names", async () => {
  const dir = repo(), inner = join(dir, "vendor/in"); writeFileSync(join(dir, "a"), "1\n"); git(dir, "add", "a"); git(dir, "commit", "-qm", "one"); mkdirSync(join(inner, "src"), { recursive: true }); git(inner, "init", "-q"); git(dir, "worktree", "add", "-q", join(dir, ".trees/fix"));
  assert.deepEqual(await Promise.all([dir, join(dir, "vendor"), join(inner, "src"), join(dir, ".trees/fix"), TMP, join(TMP, "nowhere")].map(d => Repo.topOf(d, null))), [dir, dir, inner, join(dir, ".trees/fix"), "", undefined]);
  for (const rel of ODD.slice(0, -1)) writeFileSync(join(dir, rel), "1\n2\n"); const s = await read(dir); for (const rel of ODD.slice(0, -1)) assert.deepEqual(s.lines.get(rel), [2, 0], rel);
});
test("reading never writes in the repository", async () => {
  const dir = repo(); writeFileSync(join(dir, "a"), "1\n"); git(dir, "add", "a"); git(dir, "commit", "-qm", "one"); writeFileSync(join(dir, "a"), "1\n");
  const mark = () => readdirSync(join(dir, ".git"), { recursive: true }).map(f => { const st = statSync(join(dir, ".git", f)); return `${f} ${st.mtimeMs} ${st.size}`; }).join("\n"), before = mark();
  const s = await read(dir); await F.readContent(dir, null, "a", s, 80); assert.equal(mark(), before);
});
test("the files as they are: binary, empty, a pipe, a link to nothing, a very long one", async () => {
  const dir = join(TMP, "odd"); mkdirSync(join(dir, "in"), { recursive: true }); writeFileSync(join(dir, "bin"), Buffer.from([1, 0, 2])); writeFileSync(join(dir, "empty"), ""); symlinkSync("no", join(dir, "dead")); symlinkSync("in", join(dir, "way")); sh(dir, "mkfifo", ["pipe"]); writeFileSync(join(dir, "long"), Array.from({ length: 100_000 }, (_, i) => `line ${i}`).join("\n") + "\n"); writeFileSync(join(dir, "-n\nb"), "x");
  const list = await D.listFolder(dir, null); assert.deepEqual(list.list.map(e => [e.name, e.dir, e.broken]), [["in", true, false], ["way", true, false], ["-n\nb", false, false], ["bin", false, false], ["dead", false, true], ["empty", false, false], ["long", false, false], ["pipe", false, false]]);
  const none = P.emptyState(true), show = rel => F.readContent(dir, null, rel, none, 80);
  assert.equal((await show("bin")).why, "Binary file, 3 bytes"); assert.equal((await show("empty")).why, "Empty file"); assert.equal((await show("dead")).why, "A link that points nowhere"); assert.equal((await show("pipe")).why, "Not a file that can be read");
  const long = await show("long"); assert.equal(long.lines.length, 80); assert.equal(long.more, 100_000 - 80);
  // Gone, and a file read as a folder, say the same; a folder that may not be read says so. Root reads past permissions, and Windows has no such modes.
  await assert.rejects(D.listFolder(join(dir, "nope"), null), /isn’t there/); await assert.rejects(D.listFolder(join(dir, "bin"), null), /isn’t there/);
  if (process.platform !== "win32" && process.getuid?.() !== 0) {
    const locked = join(dir, "locked"), child = join(locked, "child");
    mkdirSync(child, { recursive: true });
    try {
      chmodSync(locked, 0o111);
      await assert.rejects(D.listFolder(locked, null), /may not read/);
      chmodSync(locked, 0o000);
      await assert.rejects(D.listFolder(locked, null), /may not read/);
      await assert.rejects(D.listFolder(child, null), /may not read/);
    } finally { chmodSync(locked, 0o755); }
  }
  assert.deepEqual((await show("-n\nb")).lines, [" x"]);
});
test("a folder: unfolded on demand, read again, changed while it shows", async () => {
  const dir = repo(); mkdirSync(join(dir, "src/ui"), { recursive: true }); mkdirSync(join(dir, "docs")); writeFileSync(join(dir, "src/ui/a.ts"), "1\n2\n"); writeFileSync(join(dir, "docs/x"), "x\n"); git(dir, "add", "-A"); git(dir, "commit", "-qm", "one"); writeFileSync(join(dir, "src/ui/a.ts"), "1\n3\n");
  const jobs = [], cx = { ...makeCx(), sleep: async () => {}, spawn: f => { jobs.push(f(cx)); return { cancel() {} }; } }, settle = async () => { while (jobs.length) await jobs.shift(); }, folder = new Folder("k", dir, null);
  let done = 0; folder.read(cx, () => { done++; }); await settle(); assert.equal(done, 1);
  assert.deepEqual(drawn(R.treeRows(folder)), ["docs", "src/ui/", "  a.ts M"]); folder.flipFile("src/ui/a.ts", cx); folder.flipFolder("docs", cx); await settle(); assert.deepEqual(folder.contents.get("src/ui/a.ts").lines, [" 1", "-2", "+3"]); assert.ok(drawn(R.treeRows(folder)).includes("  x"));
  // Same count of lines, other words.
  writeFileSync(join(dir, "src/ui/a.ts"), "1\n4\n"); folder.read(cx, () => {}); await settle(); assert.deepEqual(folder.contents.get("src/ui/a.ts").lines, [" 1", "-2", "+4"]);
  rmSync(join(dir, "docs"), { recursive: true }); folder.read(cx, () => {}); await settle(); assert.ok(drawn(R.treeRows(folder)).includes("  x D"));
  rmSync(dir, { recursive: true }); folder.read(cx, () => {}); await settle(); assert.deepEqual(R.treeRows(folder).map(l => l.text), ["It isn’t there any more"]);
});
test("Only changes when the last change goes away: a read again switches the filter off, and the tree unfolds", async () => {
  const dir = repo(); mkdirSync(join(dir, "docs")); writeFileSync(join(dir, "a"), "1\n"); writeFileSync(join(dir, "docs/x"), "x\n"); git(dir, "add", "-A"); git(dir, "commit", "-qm", "one"); writeFileSync(join(dir, "a"), "2\n");
  const jobs = [], cx = { ...makeCx(), sleep: async () => {}, spawn: f => { jobs.push(f(cx)); return { cancel() {} }; } }, settle = async () => { while (jobs.length) await jobs.shift(); }, folder = new Folder("k", dir, null);
  folder.read(cx, () => {}); await settle(); assert.equal(folder.state.files.size, 1);
  folder.only = true; folder.rev++;
  assert.deepEqual(drawn(R.changedRows(folder)), ["a M"]);
  writeFileSync(join(dir, "a"), "1\n"); folder.read(cx, () => {}); await settle();
  assert.equal(folder.state.files.size, 0); assert.equal(folder.only, false);
  assert.deepEqual(drawn(R.treeRows(folder)), ["docs", "a"]);
  folder.flipFolder("docs", cx); await settle();
  assert.deepEqual(drawn(R.treeRows(folder)), ["docs/", "  x", "a"]); assert.ok(!folder.shut.has("docs"));
});
test("jj: where a repository begins, with or without .git, without an operation more; a folder that is gone isn't a missing jj", { skip: spawnSync("jj", ["--version"]).error && "no jj" }, async () => {
  for (const how of ["--colocate", "--no-colocate"]) {
    const dir = join(TMP, `top${how}`), ops = () => sh(dir, "jj", ["--ignore-working-copy", "op", "log", "--no-graph", "-T", 'id ++ "\\n"']).toString(); mkdirSync(join(dir, "src"), { recursive: true }); sh(dir, "jj", ["git", "init", how]); writeFileSync(join(dir, "src/new"), "1\n");
    const before = ops(); assert.equal(await Repo.topOf(join(TMP, "gone"), null), undefined); assert.equal(await Repo.topOf(join(dir, "src"), null), dir); assert.equal(ops(), before); assert.equal((await read(dir)).jj, true);
    // Two operations at once: where the commits are is still found, so git still says what is ignored.
    writeFileSync(join(dir, ".gitignore"), "out\n"); writeFileSync(join(dir, "out"), ""); sh(dir, "jj", ["st"]); sh(dir, "jj", ["--at-op=@-", "describe", "-m", "x"]); assert.equal(readdirSync(join(dir, ".jj/repo/op_heads/heads")).length, 2);
    const s = await read(dir); assert.equal(s.pre.length, 2); assert.ok(s.ignored.has("out"));
  }
});
test("jj, sharing its folder with git: bookmark, kinds, a diff, and Undo to the byte", { skip: spawnSync("jj", ["--version"]).error && "no jj" }, async () => {
  const dir = join(TMP, "jj"); mkdirSync(join(dir, "lib"), { recursive: true }); const jj = (...args) => sh(dir, "jj", args).toString();
  writeFileSync(join(dir, "a.txt"), "a\nb\n"); writeFileSync(join(dir, "é à.txt"), "keep me\nas I am\n"); writeFileSync(join(dir, "gone"), "g\n"); writeFileSync(join(dir, ".gitignore"), "out\n"); writeFileSync(join(dir, "out"), "o"); jj("git", "init", "--colocate"); jj("commit", "-m", "one"); jj("bookmark", "create", "-r", "@-", "main line".replace(" ", "-"));
  writeFileSync(join(dir, "a.txt"), "a\r\nB"); writeFileSync(join(dir, "lib/-new\n\"x\""), "n\n"); rmSync(join(dir, "gone")); rmSync(join(dir, "é à.txt")); writeFileSync(join(dir, "ü.txt"), "keep me\nas I am\n");
  const s = await read(dir), rels = [...s.files.keys()]; assert.ok(s.jj && s.repo); assert.equal(s.branch, "main-line"); assert.deepEqual([...s.files].sort(), [["a.txt", "M"], ["gone", "D"], ["lib/-new\n\"x\"", "A"], ["ü.txt", "R"]]); assert.equal(s.from.get("ü.txt"), "é à.txt"); assert.ok(s.ignored.has("out"));
  assert.deepEqual((await F.readContent(dir, null, "a.txt", s, 80)).lines, ["-a", "-b", "+a", "+B"]); assert.deepEqual((await F.readContent(dir, null, "lib/-new\n\"x\"", s, 80)).lines, ["+n"]); assert.equal((await F.readContent(dir, null, "ü.txt", s, 80)).why, "Renamed, nothing else changed");
  for (const rel of rels) { const own = [rel, s.from.get(rel)].filter(Boolean), before = print(dir, own, true), given = await X.giveUp(s, rel, null), now = await read(dir); assert.ok(!own.some(p => now.files.has(p)), rel); assert.equal(now.files.size, rels.length - 1); await X.takeBack(given); assert.equal(print(dir, own, true), before, rel); assert.deepEqual([...(await read(dir)).files].sort(), [...s.files].sort()); }
});
