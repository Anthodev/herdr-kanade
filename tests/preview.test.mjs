import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import { byId, host, makeCx, texts, tree } from "./lib-stubs.mjs";
import { documentOf } from "../mods/kanade-preview/document.js";

// Exercise the view, including its async turns. Only the image asset store and host calls are fake.
const modules = {
  herdr: `export * from "stub-herdr";
    const host = globalThis.kanadeHost;
    export const props = () => host.props, exec = (...args) => host.exec(...args),
      readTextFile = (...args) => host.read(...args), closeOverlay = id => host.closed.push(id);`,
  "gpui-base": `export * from "stub-gpui-base";
    import { div, InputState } from "stub-gpui-base";
    export const EditorState = { new: opts => Object.assign(InputState.new(opts), { opts }) };
    export const Editor = { new: state => div().id("code").state(state) };
    export const TextView = { markdown: (id, value) => div().id(id).child(value) };`,
  "fs/promises": `const host = globalThis.kanadeHost;
    export const mkdir = async path => host.dirs.push(path), unlink = async path => host.assets.delete(path),
      writeFile = async (path, data) => { host.assets.set(path, data); await host.delay; };`,
};
registerHooks({ resolve(name, context, next) {
  if (name.startsWith("stub-")) return next(name.slice(5), context);
  if (!Object.hasOwn(modules, name)) return next(name, context);
  return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(modules[name]) };
} });
const { default: Preview } = await import("../mods/kanade-preview/main.js");
const { dimensions } = await import("../mods/kanade-preview/picture.js");

const target = { file: "/repo/src/index.ts", folder: "/repo", on: "other", line: 2 };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const nextTurn = () => new Promise(resolve => setImmediate(resolve));
beforeEach(() => {
  Object.assign(host, { options: {}, checking: false, writes: 0, closed: [], dirs: [], assets: new Map(), runs: [], delay: null,
    read: async () => { throw Error("Unexpected read"); }, exec: async () => { throw Error("Unexpected process"); } });
});
function show(overrides = {}) {
  const view = new Preview(), cx = makeCx();
  host.props = { ...target, overlay: "win-1", ...overrides };
  view.init(null, cx);
  const draw = () => view.render(cx);
  return { view, cx, draw, key: keystroke => draw().on.on_key_down({ keystroke }, cx) };
}

test("source: readonly native editor, exact machine, UTF-16 line range, stable Edit to a tab", async () => {
  const reads = [];
  host.read = async (...args) => { reads.push(args); return "𝛑\r\nline 2\r\nlast"; };
  const { draw, cx, view } = show();
  assert.ok(texts(draw()).includes("Reading…"));
  await nextTurn();
  const el = draw(), state = byId(el, "code").set.state;
  assert.deepEqual(reads, [[target.file, { on: "other" }]]);
  assert.equal(state.opts.readonly, true);
  assert.equal(state.opts.language, "typescript");
  assert.deepEqual(state.selected_range(), { start: 3, end: 9 });
  assert.ok(texts(el).includes("index.ts"));
  assert.ok(texts(el).includes("other · /repo/src"));
  host.options = { density: "compact", motion: false };
  assert.equal(byId(draw(), "code").set.state, state);
  assert.ok(byId(draw(), "edit"));
  assert.equal(byId(draw(), "browser"), undefined);
  byId(el, "edit").on.on_click({}, cx);
  assert.deepEqual(host.runs, [["tab.new", { mod: "kanade-editor", name: "index.ts", props: target }]]);
  assert.deepEqual(host.closed, ["win-1"]);
  assert.equal(host.writes, 0);
  await view.close();
  assert.equal(state.gone, true);
});

test("the keyboard can reach Edit, return to the editor and close while it holds focus", async () => {
  host.read = async () => "one\ntwo";
  const { draw, cx } = show();
  await nextTurn();
  const el = draw(), state = byId(el, "code").set.state;
  const bindings = [];
  cx.bind_keys = more => bindings.push(...more);
  for (const child of tree(el)) if (String(child.set.id).startsWith("viewer/")) child.on.on_size_change({}, cx);
  for (const key of ["escape", "space"]) {
    assert.ok(bindings.some(binding => binding.context === "KanadePreview > Input" && binding.keystroke === key && binding.action === "kanade.preview.close"));
  }
  el.on["action:kanade.next"]({}, cx);
  assert.ok([...tree(byId(draw(), "edit"))].some(e => e.set.border === 2));
  el.on["action:kanade.before"]({}, cx);
  assert.ok(state.focused);
  el.on["action:kanade.preview.close"]({}, cx);
  assert.deepEqual(host.closed, ["win-1"]);
});

test("HTML globe opens the saved page by click or Tab and Enter, keeping Quick look intact", async () => {
  const calls = [], opened = [], url = "http://127.0.0.1:8000/x.htm?__herdr_preview=tok";
  host.read = async () => "<h1>snapshot</h1>";
  host.exec = async (cmd, argv) => {
    if (cmd !== "python3") return { code: 1, stdout: "" };
    calls.push(argv);
    return { code: 0, stdout: url };
  };
  for (const [file, on] of [["/repo/local.html", null], ["/repo/remote.HTM", "other"]]) {
    const { draw, cx, key, view } = show({ file, on });
    cx.open_url = url => opened.push(url);
    assert.equal(byId(draw(), "browser"), undefined);
    await nextTurn();
    const el = draw(), state = byId(el, "code").set.state, globe = byId(el, "browser");
    assert.equal(globe.set.accessibility_label, "Open in Browser");
    if (on) {
      const tab = el.on["action:kanade.next"];
      tab({}, cx); tab({}, cx);
      assert.ok([...tree(byId(draw(), "browser"))].some(e => e.set.border === 2));
      key("enter");
    } else globe.on.on_click({}, cx);
    globe.on.on_click({}, cx); // duplicate during lookup
    await nextTurn();
    assert.deepEqual(calls, [["/app/mods/kanade-editor/html-preview.py", "browser", file, on ?? "", ""]]);
    assert.deepEqual(opened, [url]);
    assert.deepEqual(host.closed, []);
    assert.deepEqual(host.runs, []);
    assert.equal(byId(draw(), "code").set.state, state);
    calls.length = opened.length = 0;
    await view.close();
  }
});

test("no globe on a missing file; hiding names or closing cancels pending HTML launches", async () => {
  const opened = [];
  host.read = async () => null;
  const missing = show({ file: "/repo/gone.html" });
  await nextTurn();
  assert.equal(byId(missing.draw(), "browser"), undefined);
  host.read = async () => "ok";
  for (const hide of [true, false]) {
    host.options.hide_names = false;
    const gate = Promise.withResolvers(), calls = [];
    host.exec = async cmd => {
      if (cmd !== "python3") return { code: 1, stdout: "" };
      calls.push(cmd);
      await gate.promise;
      return { code: 0, stdout: "http://127.0.0.1:8000/x.htm?__herdr_preview=tok" };
    };
    const { draw, cx, view } = show({ file: "/repo/x.htm" });
    cx.open_url = url => opened.push(url);
    await nextTurn();
    const press = byId(draw(), "browser").on.on_click;
    press({}, cx);
    await nextTurn();
    if (hide) {
      host.options.hide_names = true;
      assert.equal(byId(draw(), "browser"), undefined);
    } else await view.close();
    gate.resolve();
    await nextTurn();
    press({}, cx);
    await nextTurn();
    assert.deepEqual(calls, ["python3"]);
    assert.deepEqual(opened, []);
  }
});

test("Markdown is selectable, with no active HTML, images or links; M and the segment return to the same source", async () => {
  const source = "# Hello\n![x](https://img)\n<img src='file:///tmp/x'>\n[link](mailto:test)";
  host.read = async () => source;
  const { draw, cx, key } = show({ file: "/repo/README.MD", line: null, on: null });
  await nextTurn();
  const el = draw(), markdown = byId(el, "markdown");
  assert.equal(markdown.set.raw_html, false);
  assert.equal(markdown.set.selectable, true);
  assert.ok(!texts(markdown).join("").includes("!["));
  markdown.on.on_link_click("file:///example", cx);
  assert.deepEqual(host.runs, []);
  assert.ok(byId(el, "reading/scroll"));
  key("pagedown");
  assert.ok(cx.stopped);
  key("m");
  const state = byId(draw(), "code").set.state;
  assert.equal(state.value(), source);
  byId(draw(), "mode/preview").on.on_click({}, cx);
  assert.ok(byId(draw(), "markdown"));
  byId(draw(), "mode/source").on.on_click({}, cx);
  assert.equal(byId(draw(), "code").set.state, state);
  key("space");
  assert.deepEqual(host.closed, ["win-1"]);
});

test("a Markdown line opens in source; Escape dismisses even while names are hidden", async () => {
  host.read = async () => "# Title\nsecret";
  const { draw, key } = show({ file: "/repo/secret.md" });
  await nextTurn();
  assert.ok(byId(draw(), "code"));
  host.options.hide_names = true;
  const el = draw();
  assert.ok(!byId(el, "code") && !byId(el, "markdown") && !byId(el, "edit"));
  assert.doesNotMatch(texts(el).join(" "), /secret|repo/);
  key("e"); key("escape");
  assert.deepEqual(host.runs, []);
  assert.deepEqual(host.closed, ["win-1"]);
});

test("formatted JSON preserves long integers, duplicate keys, strings and order; malformed and deep stay source", async () => {
  const text = '{"99":9007199254740993,"0":[{"x":true},{}],"0":"} , { [ ]"}';
  host.read = async () => text;
  const { draw, key } = show({ file: "/repo/x.json", line: null });
  await nextTurn();
  const formatted = byId(draw(), "code").set.state.value();
  assert.match(formatted, /\n  "99": 9007199254740993,/);
  assert.equal(formatted.match(/"0":/g).length, 2);
  assert.deepEqual(JSON.parse(formatted), JSON.parse(text));
  key("m");
  assert.equal(byId(draw(), "code").set.state.value(), text);
  for (const bad of ["{", "[".repeat(99) + "]".repeat(99)]) assert.equal(documentOf("x.json", bad).json, "");
});

test("binary, missing, empty, large and remote errors are distinct and never echo host output", async () => {
  for (const [result, message] of [
    ["abc\0\xff", "No text preview"], [null, "File not found"], ["", "Empty file"],
    [Error("too large"), "1 MiB"], [Error("ssh denied: secret"), "remote file"],
  ]) {
    host.read = async () => { if (result instanceof Error) throw result; return result; };
    const { draw } = show();
    await nextTurn();
    const lines = texts(draw()).join(" ");
    assert.ok(lines.includes(message), lines);
    assert.doesNotMatch(lines, /secret/);
  }
  const doc = documentOf("large.md", "x".repeat(300000));
  assert.equal(doc.source.length, 256 * 1024);
  assert.equal(doc.markdown, "");
  assert.match(doc.note, /start/);
});

test("no reads during check or with malformed props, and dismiss while reading suppresses late results", async () => {
  let calls = 0;
  const wait = Promise.withResolvers();
  host.read = async () => { calls++; return wait.promise; };
  host.checking = true;
  show().draw();
  host.checking = false;
  show({ file: "relative" }).draw();
  show({ on: 42 }).draw();
  assert.equal(calls, 0);
  const { cx, key, draw, view } = show();
  key("escape");
  const before = cx.notified;
  await view.close();
  wait.resolve("late");
  await nextTurn();
  assert.equal(calls, 1);
  assert.equal(cx.notified, before);
  assert.ok(!byId(draw(), "code"));
});

test("remote image read is bounded and keeps the file name out of shell syntax, with one asset until close", async () => {
  const file = "/repo/☃ '$(echo x).png";
  let request;
  host.exec = async (...args) => { request = args; return { code: 0, stdout: png.toString("base64") }; };
  const { draw, view } = show({ file });
  await nextTurn();
  const [cmd, args, opts] = request;
  assert.equal(cmd, "sh");
  assert.equal(args.at(-1), file);
  assert.ok(!args[1].includes(file));
  assert.match(args[1], /head -c 4194305/);
  assert.deepEqual(opts, { on: "other", timeout: 8000 });
  const image = [...tree(draw())].find(e => e.tag === "image");
  assert.match(image.path, /^kanade\/preview\/[a-z\d-]+\.png$/);
  assert.deepEqual(host.assets.get("/app/" + image.path), png);
  await view.close();
  assert.equal(host.assets.size, 0);
});

test("dimensions come from the image, never its extension; reject incomplete and animated files", () => {
  // Solid 7 × 3 grey rectangles.
  const jpg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAADAAcBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AJ//Z", "base64");
  const webp = Buffer.from("UklGRiQAAABXRUJQVlA4IBgAAABQAQCdASoHAAMAAgA0JaQABHQAAP5oAAA=", "base64");
  for (const [bytes, ext] of [[jpg, "jpg"], [webp, "webp"]]) {
    assert.deepEqual(dimensions(bytes), { ext, width: 7, height: 3 });
    assert.equal(dimensions(bytes.subarray(0, -2)), null);
  }
  const extended = Buffer.concat([webp.subarray(0, 12), Buffer.from("565038580a00000000000000060000020000", "hex"), webp.subarray(12)]);
  extended.writeUInt32LE(extended.length - 8, 4);
  assert.deepEqual(dimensions(extended), dimensions(webp));
  extended[24] = 4;
  assert.equal(dimensions(extended), null); // canvas differs from the frame
  extended[24] = 6; extended[20] = 2;
  assert.equal(dimensions(extended), null);
  const animated = Buffer.from(png);
  animated.write("acTL", 37);
  assert.equal(dimensions(animated), null);
});

test("Windows image reads pass the encoded path as data to the right machine; failed writes are removed", async () => {
  const file = String.raw`D:\work\a' $(x).png`;
  let request;
  host.exec = async (...args) => { request = args; return { code: 0, stdout: png.toString("base64") }; };
  host.delay = { then: (_resolve, reject) => reject(Error("full")) };
  const { draw } = show({ file });
  await nextTurn();
  const [cmd, args, opts] = request;
  assert.equal(cmd, "powershell.exe");
  assert.equal(opts.on, "other");
  const script = Buffer.from(args.at(-1), "base64").toString("utf16le");
  assert.ok(!script.includes(file));
  assert.ok(script.includes(Buffer.from(file, "utf16le").toString("base64")));
  assert.match(script, /\$size -gt 4194304/);
  assert.match(texts(draw()).join(" "), /Couldn’t read this remote file/);
  assert.equal(host.assets.size, 0);
});

test("closing during image staging cleans up; unsupported and oversized inputs are not staged", async () => {
  const write = Promise.withResolvers();
  host.delay = write.promise;
  host.exec = async () => ({ code: 0, stdout: png.toString("base64") });
  const { view } = show({ file: "/repo/first.png" });
  await nextTurn();
  assert.equal(host.assets.size, 1);
  await view.close();
  write.resolve();
  await nextTurn();
  assert.equal(host.assets.size, 0);
  const huge = Buffer.from(png);
  huge.writeUInt32BE(5000, 16); huge.writeUInt32BE(5000, 20);
  for (const data of [huge, Buffer.from("<svg/>"), png.subarray(0, 30), Buffer.alloc((4 << 20) + 1)]) {
    host.exec = async () => ({ code: 0, stdout: data.toString("base64") });
    const { draw } = show({ file: "/repo/second.png" });
    await nextTurn();
    assert.equal(host.assets.size, 0);
    assert.match(texts(draw()).join(" "), /megapixels|still PNG|4 MiB/);
  }
  assert.deepEqual(dimensions(png), { width: 1, height: 1, ext: "png" });
});
