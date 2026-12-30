// kanade-go: a file found here can be looked at and edited in Kanade, without closing what typing means here.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { byId, host, makeCx, texts, tick, tree } from "./lib-stubs.mjs";

// What main.js asks of Herdr that the stubs don't say.
const MORE = "\nexport const terminals = () => h.terminals ?? [], agents = () => h.agents ?? [], closeOverlay = id => { (h.closed ??= []).push(id); }, exec = async () => ({ code: 1, stdout: \"\", stderr: \"\" }), hc = async () => ({ code: 1, stdout: \"\", stderr: \"\" });";
registerHooks({ load: (url, context, next) => { const got = next(url, context); return url.startsWith("data:") && String(got.source).includes("export const openOverlay") ? { ...got, source: String(got.source) + MORE } : got; } });

host.spaces = []; host.panes = []; host.terminals = []; host.focused = { pane: null, terminal: null, cwd: null }; host.shared = {}; host.closed = [];
const { default: Go } = await import("../mods/kanade-go/main.js");
const { indexOf, parse } = await import("../mods/kanade-go/match.js");
const { inspectProps, under } = await import("../mods/kanade-go/ops.js");
function search(cx, ix = null) {
  host.runs.length = 0; host.closed.length = 0; host.timers.length = 0;
  const view = new Go();
  host.checking = true; // no background indexing; the test supplies its own files
  try { view.init(null, cx); } finally { host.checking = false; }
  const go = view.view;
  go.place = { root: "/r", other: null, on: "vps" };
  go.ix = { root: "/r", vcs: "git", cut: false, ix };
  return go;
}
const go = search(makeCx());

function type(go, text, cx) {
  go.input.set_value(text);
  go.input.heard.change({}, cx);
  return go.render(cx);
}

/** A search that found one file, pointed at — as typed() leaves it. */
function pointing(file) {
  go.query = parse("a"); go.text = "a";
  go.files = [file]; go.lines = []; go.rows = []; go.keys = [];
  go.list.pointed = file.key; go.list.under = null; go.gone = false;
  go.arrange();
  assert.equal(go.list.pointed, file.key);
}

test("what a found file is looked at and edited as: its absolute path, the root, its machine, its line", () => {
  assert.deepEqual(inspectProps("src/a $b.ts", 42, { root: "/r", on: "vps" }), { file: "/r/src/a $b.ts", folder: "/r", on: "vps", line: 42 });
  assert.deepEqual(inspectProps("a.ts", null, { root: "C:\\w", on: null }), { file: "C:\\w\\a.ts", folder: "C:\\w", on: null, line: null });
  assert.equal(under("/r/", "a.ts"), "/r/a.ts");
});

test("a file row and a line row carry their props", () => {
  const file = go.fileOf("src/a $b.ts", 3, []);
  assert.deepEqual(file.inspect, { file: "/r/src/a $b.ts", folder: "/r", on: "vps", line: null });
  assert.equal(file.rel, "src/a $b.ts");
  const line = go.lineOf({ path: "src/a $b.ts", line: 42, text: "needle here", from: 0, to: 6 });
  assert.deepEqual(line.inspect, { file: "/r/src/a $b.ts", folder: "/r", on: "vps", line: 42 });
  assert.equal(line.rel, "src/a $b.ts");
});

test("homonymous text rows are told apart by the shortest distinctive parent path; the line and its menu stay readable", () => {
  const at = (path, line = 12) => ({ path, line, text: "needle here", from: 0, to: 6 });
  const rows = go.linesOf([at("src/ui/index.ts"), at("lib/ui/index.ts"), at("src/ui/other.ts"), at("solo.ts", 3)]);
  // Only the two rows that would have read alike gain a parent path, and just enough of it to tell them apart.
  assert.deepEqual(rows.map(row => row.detail), ["src/ui/index.ts:12", "lib/ui/index.ts:12", "other.ts:12", "solo.ts:3"]);
  assert.deepEqual(rows.map(row => row.name), ["needle here", "needle here", "needle here", "needle here"], "the matched line stays the name");
  assert.deepEqual(rows[0].hits, [0, 1, 2, 3, 4, 5], "the marks stay on the line");
  assert.equal(go.fileActions(rows[0]).menu.label, "src/ui/index.ts:12", "the menu is labelled by the told-apart path and line");
  assert.deepEqual(go.linesOf([at("index.ts"), at("src/index.ts")]).map(row => row.detail), ["index.ts:12", "src/index.ts:12"]);
  assert.deepEqual(go.linesOf([at("src/index.ts"), at("lib/index.ts", 4)]).map(row => row.detail), ["index.ts:12", "index.ts:4"], "different lines were never alike");
});

test("the file row: hover acts look and edit, Enter still picks it, the peek still unfolds", () => {
  const file = go.fileOf("src/a $b.ts", 3, []);
  pointing(file);
  const item = go.items().find(i => i.key === file.key);
  assert.deepEqual(item.acts.map(a => [a.id, a.icon, a.name]), [["look", "eye", "Quick look"], ["edit", "square-pen", "Edit file"]]);
  assert.equal(typeof item.act, "function");
  assert.equal(typeof item.unfold, "function");

  host.runs.length = 0; host.closed.length = 0;
  item.acts[0].act(makeCx());
  assert.equal(host.closed.length, 1);
  assert.deepEqual(host.runs, [["overlay", { mod: "kanade-preview", kind: "window", key: "kanade-preview", frame: "none", props: file.inspect }]]);

  go.gone = false; host.runs.length = 0; host.closed.length = 0;
  item.acts[1].act(makeCx());
  assert.equal(host.closed.length, 1);
  assert.deepEqual(host.runs, [["tab.new", { mod: "kanade-editor", name: "a $b.ts", props: file.inspect }]]);
});

test("the keyboard's way in is the pointed row's, on a chord; other rows open nothing", () => {
  const file = go.fileOf("src/a $b.ts", 3, []);
  pointing(file);
  host.runs.length = 0; host.closed.length = 0;
  go.inspectPointed("look", makeCx());
  assert.deepEqual(host.runs, [["overlay", { mod: "kanade-preview", kind: "window", key: "kanade-preview", frame: "none", props: file.inspect }]]);

  go.gone = false; go.list.pointed = "nothing-here"; host.runs.length = 0;
  go.inspectPointed("edit", makeCx());
  assert.deepEqual(host.runs, []);
});

test("rendered: look and edit are actions on chords, and nothing a letter or Space could be is an action", () => {
  const file = go.fileOf("src/a $b.ts", 3, []);
  pointing(file);
  const cx = makeCx();
  const root = go.render(cx);
  const actions = [...tree(root)].flatMap(e => Object.keys(e.on ?? {}).filter(k => k.startsWith("action:")));
  assert.ok(actions.includes("action:kanade.go.look"), actions.join(" "));
  assert.ok(actions.includes("action:kanade.go.edit"), actions.join(" "));
  for (const plain of ["action:space", "action:a", "action:e", "action:o"]) assert.ok(!actions.includes(plain), plain);
  // ...and the field still hears typing and Enter, as it did.
  assert.equal(typeof go.input.heard.change, "function");
  assert.equal(typeof go.input.heard.submit, "function");

  host.runs.length = 0; host.closed.length = 0;
  const look = [...tree(root)].find(e => e.on?.["action:kanade.go.look"]);
  look.on["action:kanade.go.look"]({}, cx);
  assert.deepEqual(host.runs, [["overlay", { mod: "kanade-preview", kind: "window", key: "kanade-preview", frame: "none", props: file.inspect }]]);
});

test("each ranked result keeps its own line through successive searches, including removing the suffix", () => {
  for (const [typed, kind, expected] of [["index.ts:42", "look", 42], ["index.ts:4", "edit", 4], ["index.ts", "look", null]]) {
    const cx = makeCx(), go = search(cx, indexOf("src/index.ts"));
    for (const text of ["index.ts:42", "index.ts:4", "index.ts"]) {
      const root = type(go, text, cx);
      if (text !== typed) continue;
      root.on["action:kanade.go." + kind]({}, cx);
      assert.equal(host.runs[0][0], kind === "look" ? "overlay" : "tab.new");
      assert.deepEqual(host.runs[0][1].props, { file: "/r/src/index.ts", folder: "/r", on: "vps", line: expected });
      break;
    }
  }
});

test("while ranking the new query neither inspection shortcut can open the previous result", async () => {
  const cx = makeCx(), go = search(cx, indexOf("index.ts\nother.ts"));
  const old = type(go, "index.ts:42", cx);
  assert.equal(go.list.pointed, "f-index.ts");
  let rank;
  cx.spawn = f => { rank = f; };
  const pending = type(go, "other.ts:4", cx);
  assert.notEqual(go.shown, go.turn);
  pending.on["action:kanade.go.edit"]({}, cx);
  pending.on["action:kanade.go.look"]({}, cx);
  const oldButton = byId(old, go.list.rowId("f-index.ts") + "/act/edit");
  oldButton.on.on_click({}, cx);
  assert.deepEqual(host.runs, []);
  assert.deepEqual(host.closed, []);
  await rank(cx);
  const current = go.render(cx);
  oldButton.on.on_click({}, cx);
  assert.deepEqual(host.runs, []);
  current.on["action:kanade.go.edit"]({}, cx);
  assert.deepEqual(host.runs, [["tab.new", { mod: "kanade-editor", name: "other.ts", props: { file: "/r/other.ts", folder: "/r", on: "vps", line: 4 } }]]);
});

test("a right click on a line opens its menu; Edit uses that line and not the pointed file", async () => {
  const cx = makeCx(), go = search(cx, indexOf("index.ts"));
  type(go, "index.ts:4", cx);
  const line = go.lineOf({ path: "other.ts", line: 12, text: "index.ts", from: 0, to: 8 });
  go.lines = [line];
  const root = go.render(cx);
  assert.equal(go.list.pointed, "f-index.ts");
  byId(root, go.list.rowId(line.key) + "/hit").on["on_mouse_down:right"]({ button: "right", local_position: { x: 10, y: 8 } }, cx);
  const menu = go.floats.current;
  assert.equal(menu.byKeys, false);
  assert.deepEqual(menu.at, { x: 10, y: 8 });
  const plate = menu.view.render(cx);
  for (const hint of ["Quick look", "Ctrl O", "Edit file", "Ctrl E"]) assert.ok(texts(plate).includes(hint), hint);
  byId(plate, menu.view.list.rowId("edit") + "/hit").on.on_click({}, cx);
  await Promise.resolve();
  assert.equal(go.floats.isOpen(), false);
  assert.deepEqual(host.runs, [["tab.new", { mod: "kanade-editor", name: "other.ts", props: line.inspect }]]);
});

test("Menu and Shift+F10 open the pointed result's menu; blur does not steal focus and Escape returns to the field", () => {
  for (const key of ["menu", "shift-f10"]) {
    const cx = makeCx(), go = search(cx, indexOf("index.ts"));
    const root = type(go, "index.ts:42", cx);
    if (key === "menu") root.on.on_key_down({ key, keystroke: key }, cx);
    else root.on["action:kanade.go.menu"]({}, cx);
    const menu = go.floats.current;
    assert.equal(menu.byKeys, true);
    assert.ok([...tree(go.render(cx))].some(e => e.tag === "popup"));
    assert.deepEqual(menu.spec.rows({ go: f => f }).map(r => r.key), ["look", "edit"]);
    go.input.focused = false;
    go.input.heard.blur({}, cx);
    tick(cx);
    assert.equal(go.input.focused, false);
    menu.view.nav.key({ keystroke: "escape" }, cx);
    assert.equal(go.input.focused, true);
    assert.equal(go.input.value(), "index.ts:42");
    assert.deepEqual(host.closed, []);
  }
});

test("typing, Space included, still goes to the search", async () => {
  pointing(go.fileOf("src/a $b.ts", 3, []));
  go.input.set_value("src a");
  const cx = makeCx();
  go.input.heard.change({}, cx);
  assert.equal(go.text, "src a"); // the Space went into the search, not into a shortcut
  tick(cx); // the patience that lets the rows answer the new text
  assert.deepEqual(go.query.terms, ["src", "a"]);
});
