import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import { byId, host, makeCx, texts, tick } from "./lib-stubs.mjs";
import { compose, find, lineStart, snapshot, target } from "../mods/kanade-editor/document.js";

// Extend the shared doubles for this test only. The native editor keeps a
// selection just like Input; the file host checks the original UTF-8 snapshot.
registerHooks({ resolve(name, context, next) {
  const resolved = next(name, context);
  if (!["gpui-base", "herdr"].includes(name)) return resolved;
  const from = JSON.stringify(resolved.url);
  const extra = name === "gpui-base" ?
    "import { Input, InputState } from " + from + "; export const Editor = Input, EditorState = {new(o) { return Object.assign(InputState.new(o), {options:o, set_soft_wrap(v) {this.wrap=v;}}); }};" :
    "const h = globalThis.kanadeHost; export const props = () => h.props, readTextFile = (...a) => h.read(...a), writeTextFile = (...a) => h.write(...a), exec = (...a) => h.exec(...a), notify = n => h.notes.push(n);";
  return { url: "data:text/javascript," + encodeURIComponent("export * from " + from + ";" + extra), shortCircuit: true };
} });
const { default: EditorTab } = await import("../mods/kanade-editor/main.js");
const { isHtml, openBrowser, previewUrl } = await import("../mods/kanade-editor/browser.js");

const file = "/dev/project/- $note.js", args = { file, folder: "/dev/project", on: null, line: 2 };
const wait = () => new Promise(resolve => setImmediate(resolve));
const reads = [], writes = [], partitions = new Map();
function storage() {
  const key = JSON.stringify(host.props);
  if (!partitions.has(key)) partitions.set(key, new Map());
  return partitions.get(key);
}
let sequence = 0;
globalThis.localStorage = {
  get length() { return storage().size; }, key: i => [...storage().keys()][i], getItem: k => storage().get(k) ?? null,
  setItem: (k, v) => storage().set(k, v), removeItem: k => storage().delete(k), flush: async () => {},
};

beforeEach(() => {
  partitions.clear(); reads.length = writes.length = 0;
  Object.assign(host, { checking: false, props: args, notes: [], spaces: [{ active: true, tabs: [] }], options: {}, timers: [], disk: "one\ntwo" });
  host.exec = async () => ({ code: 1, stdout: "", stderr: "" });
  host.read = async (...request) => { reads.push(request); return host.disk; };
  host.write = async (path, value, expected) => {
    writes.push({ path, value, expected });
    if (expected !== host.disk) throw new Error("changed");
    host.disk = value;
  };
});

async function open(name = "- $note.js", early = false) {
  const tab = new EditorTab(), cx = makeCx(), tabs = host.spaces[0].tabs;
  const entry = { id: "tb" + ++sequence, name, active: true };
  const disappear = () => tabs.splice(tabs.indexOf(entry), 1);
  const close = tab.close.bind(tab);
  tab.close = () => { disappear(); return close(); };
  tab.init(null, cx);
  if (early) tab.render(cx);
  for (const other of tabs) other.active = false;
  tabs.push(entry);
  if (early) tick(cx);
  tab.render(cx);
  tick(cx);
  await wait();
  const type = value => { tab.state.set_value(value); tab.state.heard.change({}, cx); };
  const key = keystroke => tab.render().on.on_key_down({ keystroke, key: keystroke.split("-").at(-1) }, cx);
  const menu = id => tab.menu().rows({ go: f => f, close() {} }).find(row => row?.key === id);
  return { tab, cx, key, type, menu, disappear };
}

test("complete UTF-8 snapshots preserve BOM, final newlines, tabs, whitespace and line endings", () => {
  for (const raw of ["", "\ufeff", "\r\n", "\t𐀀 \n\n", "a\rb\r", "\ufeffa\r\nb\t  \r\n", "a\r\nb", "é"]) {
    const base = snapshot(raw);
    assert.equal(compose(base, base.text), raw);
  }
  assert.equal(compose(snapshot("\ufeff1\r\n2"), "first\nsecond\n"), "\ufefffirst\r\nsecond\r\n");
  assert.throws(() => compose(snapshot("a\nb\r\n"), "x"), /Mixed/);
  assert.throws(() => snapshot("a\0b"), /UTF-8/);
  for (const value of ["\u001b[0m", "\ud800", "\ufffd", "𐀀".repeat(131073), "a".repeat(524289)])
    assert.throws(() => compose(snapshot(""), value), /UTF-8|512/);
  assert.equal(snapshot("𐀀".repeat(131072)).text.length, 262144);
  assert.throws(() => compose(snapshot("\ufeffa\r\n"), "\n".repeat(262144)), /512/);
});

test("paths are data; malformed props, checks, missing and binary files never yield a writable state", async () => {
  for (const p of [null, { ...args, on: undefined }, { ...args, on: false }, { ...args, on: " " }, { ...args, file: "rel" }, { ...args, file: "/a\0b" }])
    assert.equal(target(p), null);
  assert.equal(target({ ...args, file: "C:\\project\\a" }).file, "C:\\project\\a");
  host.checking = true;
  (await open()).tab.render();
  assert.equal(reads.length, 0);
  host.checking = false;
  for (const disk of [null, "x\0", "\ufffd", "é".repeat(262145)]) {
    host.disk = disk;
    const { tab, key } = await open();
    assert.equal(tab.state, null);
    assert.ok(tab.message);
    key("ctrl-s");
  }
  assert.equal(writes.length, 0);
});

test("keyboard and menu save exact bytes; redraw, wrapping, find and undo preserve one native control", async () => {
  const original = "\ufeff𐀀\r\nneedle\r\nneedle  ";
  host.disk = original;
  const { tab, cx, type, key, menu } = await open(), state = tab.state;
  assert.deepEqual(reads, [[file, { on: null }]]);
  assert.equal(state.options.font_family, "Mono");
  assert.equal(state.options.language, "javascript");
  assert.deepEqual(state.selected_range(), { start: 3, end: 3 });
  assert.ok(byId(tab.render(), "save"));
  assert.ok(texts(tab.render()).includes("- $note.js"));
  menu("wrap").act(cx);
  assert.ok(state.wrap);
  key("ctrl-f");
  tab.query.set_value("needle");
  tab.query.heard.submit({}, cx);
  assert.deepEqual(state.selected_range(), { start: 3, end: 9 });
  tab.query.heard.submit({ shift: true }, cx);
  assert.deepEqual(state.selected_range(), { start: 10, end: 16 });
  key("escape");
  assert.ok(!tab.finding && state.focused);
  type("typed");
  assert.ok(tab.dirty);
  type(tab.base.text); // native undo
  assert.ok(!tab.dirty);
  key("cmd-s");
  assert.equal(writes.length, 0);
  type("é\n");
  key("ctrl-s");
  await wait();
  assert.deepEqual(writes, [{ path: file, expected: original, value: "\ufeffé\r\n" }]);
  assert.equal(tab.state, state);
  assert.equal(tab.dirty, false);
  type("é\nmore");
  menu("save").act(cx);
  await wait();
  assert.equal(host.disk, "\ufeffé\r\nmore");
  assert.ok(!host.writes);
  tab.close();
  assert.ok(state.gone && tab.query.gone);
  assert.equal(storage().size, 0);
});

test("Hide names hides the native controls and search without dropping an edit", async () => {
  const { tab, type, key, cx } = await open(), state = tab.state;
  type("private");
  key("ctrl-f");
  tab.query.set_value("query");
  host.options.hide_names = true;
  assert.deepEqual(texts(tab.render()), ["Editor hidden with names · Unsaved"]);
  tab.save(cx); tab.reload(cx); tab.reload(cx);
  assert.equal(writes.length, 0);
  assert.equal(reads.length, 1);
  host.options.hide_names = false;
  assert.ok(byId(tab.render(), "finder"));
  assert.equal(tab.state, state);
  assert.equal(state.value(), "private");
  assert.equal(tab.query.value(), "query");
});

test("oversized paste fails closed with a warning and can be undone", async () => {
  const { tab, type, key } = await open();
  type("a".repeat(524289));
  key("ctrl-s");
  assert.match(tab.message, /before closing/);
  assert.equal(writes.length, 0);
  type(tab.base.text);
  assert.ok(!tab.dirty && !tab.message);
});

test("a slow reload does not steal focus or revive a closed tab", async () => {
  const { tab, cx } = await open();
  tab.handle.on = false;
  tab.state.heard.focus();
  tab.reload(cx);
  tab.state.heard.blur();
  await wait();
  assert.ok(!tab.state.focused);
  tab.reload(cx);
  const old = tab.state;
  tab.close();
  await wait();
  assert.equal(tab.state, old);
  assert.ok(old.gone);
});

test("line and find offsets use UTF-16, clamp and wrap without interpreting patterns", () => {
  assert.equal(lineStart("a\n𐀀\nb", Number.MAX_SAFE_INTEGER), 5);
  assert.equal(lineStart("a\nb", 0), 0);
  assert.equal(lineStart("a\nb", 1.5), 0);
  assert.deepEqual(find("a.*b", ".*", { start: 1, end: 3 }), { start: 1, end: 3 });
  assert.equal(find("a.*b", "", { start: 0, end: 0 }), null);
  assert.equal(find("a.*b", "A", { start: 0, end: 0 }), null);
});

test("mixed endings and remote text are read-only even when a command goes around the UI", async () => {
  for (const on of [null, "machine"]) {
    host.props = { ...args, on };
    host.disk = on ? "hello\n" : "mixed\r\nhere\n";
    const { tab, key, menu } = await open();
    assert.equal(reads.at(-1)[1].on, on);
    assert.equal(tab.state.options.readonly, true);
    assert.equal(menu("save"), undefined);
    assert.equal(byId(tab.render(), "save"), undefined);
    tab.state.set_value("no");
    key("ctrl-s");
    tab.close();
  }
  host.read = async () => { throw new Error("secret/path"); };
  const { tab } = await open();
  assert.equal(tab.state, null);
  assert.doesNotMatch(tab.message, /secret/);
  assert.equal(writes.length + storage().size, 0);
});

test("stale or deleted originals are never overwritten, even after close and recovery", async () => {
  const original = host.disk;
  const a = await open();
  a.type("unsaved");
  host.disk = "one\r\ntwo";
  a.key("ctrl-s");
  await wait();
  assert.match(a.tab.message, /Not saved/);
  assert.ok(a.tab.dirty);
  a.tab.close();
  assert.equal(storage().size, 1);
  host.disk = null;
  const b = await open();
  assert.equal(b.tab.state.value(), "unsaved");
  assert.match(b.tab.message, /restored/);
  b.key("ctrl-s");
  await wait();
  assert.deepEqual(writes.map(w => w.expected), [original, original]);
  assert.equal(host.disk, null);
  assert.ok(b.tab.dirty);
  assert.equal(storage().size, 1);
});

test("reload requires a second press, keeps edits during the read and survives read failures", async () => {
  const { tab, type, cx, menu } = await open(), state = tab.state;
  type("a");
  menu("reload").act(cx);
  assert.match(menu("reload").name, /again/);
  type("b"); // invalidates confirmation
  tab.reload(cx);
  assert.equal(reads.length, 1);
  tab.reload(cx);
  type("c");
  await wait();
  assert.equal(tab.state, state);
  assert.equal(tab.state.value(), "c");
  assert.match(tab.message, /cancelled/);
  host.disk = "\0";
  tab.reload(cx); tab.reload(cx);
  await wait();
  assert.equal(tab.state, state);
  host.disk = "fresh";
  tab.reload(cx); tab.reload(cx);
  await wait();
  assert.ok(state.gone);
  assert.equal(tab.state.value(), "fresh");
  assert.equal(tab.dirty, false);
});

test("save serializes requests without swallowing edits, including on close", async () => {
  const { tab, type, key, cx } = await open();
  type("first");
  key("ctrl-s"); key("ctrl-s"); tab.reload(cx);
  type("second");
  await wait();
  assert.equal(host.disk, "first");
  assert.equal(tab.base.raw, "first");
  assert.ok(tab.dirty);
  assert.equal(reads.length, 1);
  assert.equal(writes.length, 1);
  key("ctrl-s");
  type("third");
  tab.close();
  const reopened = await open();
  assert.equal(reopened.tab.state.value(), "third");
  assert.equal(reopened.tab.base.raw, "second");
  reopened.key("cmd-s");
  await wait();
  assert.equal(host.disk, "third");
});

test("an undo during save survives an unreadable reopen and saves against the landed bytes", async () => {
  const original = "\ufeffone\r\ntwo", replacement = "\ufeffnew\r\ntext";
  host.disk = original;
  const { read, write } = host, gate = Promise.withResolvers();
  host.write = async (...request) => { await gate.promise; return write(...request); };
  const a = await open();
  a.type("new\ntext");
  a.key("ctrl-s");
  a.type("one\ntwo"); // native undo before the write lands
  a.tab.close();
  assert.equal(host.disk, original);
  gate.resolve();
  await wait();
  assert.equal(host.disk, replacement);

  host.read = async () => { throw new Error("temporarily unavailable"); };
  const b = await open();
  assert.equal(b.tab.state.value(), "one\ntwo");
  assert.match(b.tab.message, /unavailable/);
  b.tab.close();

  host.read = read;
  const c = await open();
  assert.equal(c.tab.state.value(), "one\ntwo");
  assert.equal(c.tab.base.raw, replacement);
  assert.ok(c.tab.dirty);
  c.key("ctrl-s");
  await wait();
  assert.deepEqual(writes.at(-1), { path: file, expected: replacement, value: original });
  c.tab.close();
  assert.equal(storage().size, 0);
});

test("an unresolved undo needs confirmation to discard and survives a failed reload", async () => {
  const original = host.disk;
  const a = await open();
  a.type("");
  a.key("ctrl-s");
  a.type(original);
  a.tab.close();
  host.disk = null;
  const b = await open();
  b.tab.reload(b.cx);
  assert.match(b.menu("reload").name, /again/);
  const read = host.read;
  host.read = () => { throw new Error("temporarily unavailable"); };
  b.tab.reload(b.cx);
  await wait();
  assert.equal(b.tab.state.value(), original);
  assert.match(b.tab.message, /Can't read/);
  b.tab.close();

  host.read = read;
  host.disk = "someone else's version";
  const c = await open();
  assert.equal(c.tab.state.value(), original);
  assert.equal(c.tab.base.raw, original);
  c.tab.reload(c.cx); c.tab.reload(c.cx);
  await wait();
  assert.equal(c.tab.state.value(), host.disk);
  c.tab.close();
  assert.equal(storage().size, 0);
});

test("closing during a save retry keeps the previous write until its bytes are verified", async () => {
  const a = await open();
  a.type("landed");
  a.key("ctrl-s");
  a.type("later edit");
  a.tab.close();
  const read = host.read;
  host.read = async () => null;
  const b = await open();
  b.key("ctrl-s");
  b.tab.close();
  host.read = read;
  const c = await open();
  assert.equal(c.tab.state.value(), "later edit");
  assert.equal(c.tab.base.raw, "landed");
});

test("a save retry verifies the previous write without adopting unrelated changes", async () => {
  const a = await open();
  a.type("landed");
  a.key("ctrl-s");
  a.type("later edit");
  a.tab.close();
  host.disk = "someone else's version";
  const b = await open();
  b.key("ctrl-s");
  await wait();
  assert.equal(host.disk, "someone else's version");
  assert.ok(b.tab.dirty);
  host.disk = "landed";
  b.key("ctrl-s");
  await wait();
  assert.equal(host.disk, "later edit");
  b.tab.close();
  assert.equal(storage().size, 0);
});

test("two tabs on the same file cannot replace each other's closed drafts", async () => {
  const a = await open(), b = await open();
  a.type("a"); b.type("b");
  a.tab.close(); b.tab.close();
  assert.equal(storage().size, 2);
  const first = await open(), second = await open();
  assert.deepEqual([first.tab.state.value(), second.tab.state.value()].sort(), ["a", "b"]);
  assert.equal(storage().size, 2);
  assert.equal((await open()).tab.state.value(), host.disk);
  first.type(first.tab.base.text);
  assert.equal(storage().size, 1);
  second.disappear();
  assert.equal((await open()).tab.state.value(), second.tab.state.value());
});

test("storage failure warns without exposing data and a later checkpoint can retry", async t => {
  const a = await open();
  const fail = t.mock.method(localStorage, "setItem", () => { throw Error("secret/path"); });
  a.type("unsaved");
  assert.ok(byId(a.tab.render(), "recovery"));
  assert.doesNotMatch(texts(a.tab.render()).join(" "), /secret/);
  assert.equal(writes.length, 0);
  fail.mock.restore();
  a.type("latest");
  assert.ok(!byId(a.tab.render(), "recovery"));
  a.disappear();
  assert.equal((await open()).tab.state.value(), "latest");
});

test("a missing storage key may be undefined; allocation is bounded", async t => {
  let probes = 0;
  t.mock.method(localStorage, "getItem", key => {
    if (++probes > 4) throw Error("unbounded slot search");
    return storage().get(key);
  });
  const a = await open();
  a.type("unsaved");
  assert.equal(storage().size, 1);
  assert.ok(probes <= 4);
});

test("checkpoint before close, both navigation directions, no borrowing an open tab's draft", async () => {
  const { editFile } = await import("../lib/inspect.js");
  host.disk = "one\ntwo\nthree";
  const launch = async line => {
    editFile({ ...args, folder: line ? "/dev" : args.folder, line });
    const { props, name } = host.runs.at(-1)[1];
    host.props = props;
    return open(name);
  };
  const a = await launch(3), partition = host.props;
  assert.equal(a.tab.state.selected_range().start, 8);
  a.type("one\ntwo\nthree!");
  a.type("one\ntwo\nthree!!");
  assert.equal(storage().size, 1);
  assert.equal((await launch(null)).tab.state.value(), host.disk);
  assert.deepEqual(host.props, partition);
  a.disappear(); // no close callback
  const b = await launch(null);
  assert.equal(b.tab.state.value(), "one\ntwo\nthree!!");
  assert.equal(b.tab.state.selected_range().start, 0);
  assert.ok(b.tab.restored);
  b.disappear();
  const c = await launch(3);
  assert.equal(c.tab.state.selected_range().start, 8);
  assert.equal(c.tab.state.value(), "one\ntwo\nthree!!");
  assert.equal(storage().size, 1);
  assert.equal(writes.length, 0);
  assert.ok(!host.writes);
  c.key("ctrl-s");
  await wait();
  assert.equal(storage().size, 0);
  c.disappear();
  assert.equal((await launch(null)).tab.restored, false);
});

test("only a matching tab label supplies the line; legacy explicit lines still win", async () => {
  host.disk = "a\nb\nc";
  host.props = { ...args, file: "/w/name:2", line: null };
  for (const [label, expected] of [["name:2", 0], ["other:3", 0], ["name:2:3", 4]]) {
    const { tab } = await open(label);
    assert.equal(tab.state.selected_range().start, expected);
  }
  host.props = args;
  assert.equal((await open("- $note.js:3")).tab.state.selected_range().start, 2);
});

test("a legacy closed draft keeps its original base and is removed only after confirmed reload", async () => {
  storage().set("closed/0", JSON.stringify({ file, raw: "old", text: "legacy", pending: null }));
  host.props = { ...args, line: null };
  assert.equal((await open()).tab.restored, false);
  host.props = args; // direct reopen with the old props reaches the old private store
  const a = await open();
  assert.equal(a.tab.state.value(), "legacy");
  a.tab.reload(a.cx);
  assert.equal(storage().size, 1);
  a.tab.reload(a.cx);
  await wait();
  assert.equal(storage().size, 0);
  assert.equal(a.tab.state.value(), host.disk);
});

test("a previous owner's late save callback cannot remove the next owner's edits", async () => {
  const { write } = host, gate = Promise.withResolvers();
  host.write = async (...request) => { await gate.promise; return write(...request); };
  const a = await open();
  a.type("B");
  a.key("ctrl-s");
  a.disappear();
  const b = await open();
  b.type("C");
  gate.resolve();
  await wait();
  assert.equal(host.disk, "B");
  b.disappear();
  const c = await open();
  assert.equal(c.tab.state.value(), "C");
  assert.equal(c.tab.base.raw, "B");
});

test("an early paint before tab publication cannot claim another tab's draft or line", async () => {
  host.disk = "a\nb\nc";
  host.props = { ...args, line: null };
  const a = await open("- $note.js:2");
  a.type("other");
  const b = await open("- $note.js:3", true);
  assert.equal(b.tab.state.value(), host.disk);
  assert.equal(b.tab.state.selected_range().start, 4);
  assert.notEqual(a.tab.owner, b.tab.owner);
});

const preview = "http://127.0.0.1:54321/page/index.html?__herdr_preview=tok_ABC-123";
// The helper runs locally; the repository lookup (jj, then git) tops the file's folder.
function browserExec(calls, { url = preview, code = 0, fail = false, gate = null } = {}) {
  host.exec = async (cmd, argv, opts) => {
    calls.push({ cmd, argv, opts });
    if (cmd === "jj") return { code: 1, stdout: "", stderr: "no jj" };
    if (cmd === "git") return { code: 0, stdout: "/dev/project\n/dev/project/.git\nabc\nrefs/heads/main\n", stderr: "" };
    if (cmd === "python3") {
      if (gate) await gate.promise;
      if (fail) throw new Error("secret/path");
      return { code, stdout: code === 0 ? url + "\n" : "", stderr: code === 0 ? "" : "secret/path" };
    }
    return { code: 1, stdout: "", stderr: "" };
  };
}
const pythonCalls = calls => calls.filter(c => c.cmd === "python3");
const settle = async () => { await wait(); await wait(); };

test("browser helper: only .html/.htm, only the loopback token URL, root as the fourth argument", async () => {
  for (const [path, expected] of [["/a/index.html", true], ["/a/index.htm", true], ["/a/PAGE.HTML", true], ["/a/x.xhtml", false], ["/a/index.html.bak", false], ["/a/html", false]])
    assert.equal(isHtml(path), expected, path);
  assert.equal(previewUrl("  " + preview + "\n"), preview);
  for (const bad of ["", "nope", preview.replace("127.0.0.1", "localhost"), preview.replace("http:", "https:"),
    preview.replace("54321", "99999"), preview.replace("?__herdr_preview=tok_ABC-123", ""), preview + "&x=1", preview + "#frag",
    "http://127.0.0.1:54321/a b.html?__herdr_preview=tok"])
    assert.equal(previewUrl(bad), null, bad);

  const calls = [];
  browserExec(calls);
  assert.equal(await openBrowser("/dev/project/page/index.html", null), preview);
  assert.deepEqual(pythonCalls(calls).map(c => c.argv), [["/app/mods/kanade-editor/html-preview.py", "browser", "/dev/project/page/index.html", "", "/dev/project"]]);
  assert.equal(calls.find(c => c.cmd === "git").opts.cwd, "/dev/project/page");

  calls.length = 0;
  assert.equal(await openBrowser("/srv/site/index.htm", "machine"), preview);
  assert.deepEqual(pythonCalls(calls)[0].argv.slice(1), ["browser", "/srv/site/index.htm", "machine", "/dev/project"]);
  assert.equal(calls.find(c => c.cmd === "git").opts.on, "machine");

  browserExec([], { code: 1 });
  await assert.rejects(openBrowser("/dev/project/page/index.html", null));
  browserExec([], { url: "http://127.0.0.1:1/x?__herdr_preview=" });
  await assert.rejects(openBrowser("/dev/project/page/index.html", null));
  browserExec([], { fail: true });
  await assert.rejects(openBrowser("/dev/project/page/index.html", null));
});

test("open in browser: toolbar at width, menu always for loaded HTML, saved file only, draft untouched", async () => {
  const path = "/dev/project/page/index.html", calls = [], opened = [];
  host.props = { ...args, file: path };
  host.disk = "<h1>saved</h1>\n";
  browserExec(calls);
  const { tab, cx, type, menu } = await open("index.html");
  cx.open_url = url => opened.push(url);
  assert.ok(byId(tab.render(), "browser"));
  assert.equal(menu("browser").name, "Open in Browser");
  assert.equal(menu("browser").detail, undefined);
  tab.width = 320;
  assert.equal(byId(tab.render(), "browser"), undefined);
  assert.ok(menu("browser"));
  tab.width = 600;

  type("<h1>draft</h1>");
  assert.equal(menu("browser").detail, "Saved file");
  menu("browser").act(cx);
  await settle();
  assert.deepEqual(opened, [preview]);
  assert.deepEqual(pythonCalls(calls).map(c => c.argv), [["/app/mods/kanade-editor/html-preview.py", "browser", path, "", "/dev/project"]]);
  assert.equal(writes.length, 0);
  assert.equal(host.disk, "<h1>saved</h1>\n");
  assert.equal(tab.state.value(), "<h1>draft</h1>");
  assert.ok(tab.dirty);
});

test("browser failures notify without replacing a draft warning, even on retry", async () => {
  const calls = [], opened = [];
  host.props = { ...args, file: "/dev/project/page/index.HTML" };
  host.disk = "<p>saved</p>\n";
  browserExec(calls, { code: 1 });
  const { tab, cx, type, menu } = await open("index.HTML");
  cx.open_url = url => opened.push(url);
  const draft = "a".repeat(524289);
  menu("browser").act(cx);
  type(draft);
  const warning = tab.message;
  assert.match(warning, /before closing/);
  await settle();
  assert.deepEqual(opened, []);
  assert.equal(host.notes.length, 1);
  assert.match(host.notes[0].title, /Couldn't open in browser/);
  assert.doesNotMatch(JSON.stringify(host.notes), /secret/);
  assert.equal(tab.message, warning);
  assert.equal(tab.state.value(), draft);
  assert.ok(tab.dirty);
  assert.equal(writes.length, 0);

  browserExec(calls);
  menu("browser").act(cx);
  await settle();
  assert.deepEqual(opened, [preview]);
  assert.equal(tab.message, warning);
  assert.equal(host.notes.length, 1);
  assert.ok(tab.dirty);

  cx.open_url = () => { throw new Error("no handler"); };
  menu("browser").act(cx);
  await settle();
  assert.equal(host.notes.length, 2);
  assert.deepEqual(host.notes[1], host.notes[0]);
  assert.equal(tab.message, warning);
  assert.equal(tab.state.value(), draft);
});

test("open in browser is absent for other files and unloaded HTML, present for remote HTML", async () => {
  const calls = [], opened = [];
  browserExec(calls);
  const js = await open();
  js.cx.open_url = url => opened.push(url);
  assert.equal(byId(js.tab.render(), "browser"), undefined);
  assert.equal(js.menu("browser"), undefined);
  js.tab.openInBrowser(js.cx);
  assert.equal(pythonCalls(calls).length, 0);
  js.tab.close();

  host.props = { ...args, file: "/dev/project/page/index.html" };
  host.disk = null;
  const unloaded = await open("index.html");
  unloaded.cx.open_url = url => opened.push(url);
  assert.equal(unloaded.tab.state, null);
  assert.equal(byId(unloaded.tab.render(), "browser"), undefined);
  assert.equal(unloaded.menu("browser"), undefined);
  unloaded.tab.openInBrowser(unloaded.cx);
  await settle();
  assert.equal(pythonCalls(calls).length, 0);
  assert.match(unloaded.tab.message, /not found/i);
  unloaded.tab.close();

  host.props = { ...args, file: "/srv/site/index.htm", on: "machine" };
  host.disk = "<p>remote</p>\n";
  const remote = await open("index.htm");
  remote.cx.open_url = url => opened.push(url);
  assert.equal(remote.tab.state.options.readonly, true);
  assert.equal(remote.menu("save"), undefined);
  assert.ok(byId(remote.tab.render(), "browser"));
  assert.ok(remote.menu("browser"));
  remote.menu("browser").act(remote.cx);
  await settle();
  assert.deepEqual(opened, [preview]);
  assert.deepEqual(pythonCalls(calls).at(-1).argv.slice(1), ["browser", "/srv/site/index.htm", "machine", "/dev/project"]);
  assert.equal(writes.length, 0);
});

test("a second open press while the helper starts does not start it twice", async () => {
  const calls = [], opened = [], gate = Promise.withResolvers();
  host.props = { ...args, file: "/dev/project/page/index.html" };
  host.disk = "<p>x</p>\n";
  browserExec(calls, { gate });
  const { tab, cx, menu } = await open("index.html");
  cx.open_url = url => opened.push(url);
  menu("browser").act(cx);
  menu("browser").act(cx);
  tab.openInBrowser(cx);
  await settle();
  assert.equal(pythonCalls(calls).length, 1);
  gate.resolve();
  await settle();
  assert.deepEqual(opened, [preview]);
  assert.equal(pythonCalls(calls).length, 1);
});

test("a stale editor or Hide names during repository discovery stops before starting Python", async () => {
  const calls = [], opened = [];
  host.props = { ...args, file: "/dev/project/page/index.html" };
  browserExec(calls);
  const { tab, cx, menu } = await open("index.html");
  cx.open_url = url => opened.push(url);
  const press = menu("browser").act;
  press(cx);
  host.options.hide_names = true;
  await settle();
  press(cx);
  host.options.hide_names = false;
  press(cx);
  tab.close();
  await settle();
  assert.deepEqual(pythonCalls(calls), []);
  assert.deepEqual(opened, []);
  assert.deepEqual(host.notes, []);
});

test("enabling Hide names while the preview starts prevents opening", async () => {
  const calls = [], opened = [], gate = Promise.withResolvers();
  host.props = { ...args, file: "/dev/project/page/index.html" };
  host.disk = "<p>x</p>\n";
  browserExec(calls, { gate });
  const { tab, cx, menu } = await open("index.html");
  cx.open_url = url => opened.push(url);
  menu("browser").act(cx);
  await settle();
  assert.equal(pythonCalls(calls).length, 1);
  host.options.hide_names = true;
  gate.resolve();
  await settle();
  assert.deepEqual(opened, []);
  assert.equal(tab.message, "");
  assert.equal(menu("browser"), undefined);
  host.options.hide_names = false;
  menu("browser").act(cx);
  await settle();
  assert.deepEqual(opened, [preview]);
});

test("undo during save remains recoverable if reopened before the write lands", async () => {
  const { write, disk } = host, gate = Promise.withResolvers();
  host.write = async (...request) => { await gate.promise; return write(...request); };
  const a = await open();
  a.type("new");
  a.key("ctrl-s");
  a.type(disk);
  a.disappear();
  const b = await open();
  assert.ok(b.tab.dirty);
  b.key("ctrl-s");
  await wait();
  assert.ok(b.tab.dirty);
  assert.equal(storage().size, 1);
  b.disappear();
  gate.resolve();
  await wait();
  const c = await open();
  assert.equal(c.tab.state.value(), disk);
  assert.equal(c.tab.base.raw, "new");
  assert.equal(storage().size, 1);
});
