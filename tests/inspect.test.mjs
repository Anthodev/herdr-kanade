// lib/inspect.js: quick look in the preview window, edit in the editor tab — one props object for both.
import assert from "node:assert/strict";
import { test } from "node:test";
import { host } from "./lib-stubs.mjs";

const { lookFile, editFile } = await import("../lib/inspect.js");

test("quick look opens kanade-preview as a window, with the props as given", () => {
  host.runs.length = 0;
  const id = lookFile({ file: "/w/src/a $b.ts", folder: "/w", on: "vps", line: 7 });
  assert.equal(id, "o1");
  assert.deepEqual(host.runs, [["overlay", {
    mod: "kanade-preview", kind: "window", key: "kanade-preview", frame: "none",
    props: { file: "/w/src/a $b.ts", folder: "/w", on: "vps", line: 7 },
  }]]);
});

test("local edits share the Files storage partition even with no line", () => {
  host.runs.length = 0;
  assert.equal(editFile({ file: "/w/a.ts", folder: "/w", on: null }), null);
  assert.deepEqual(host.runs, [["tab.new", { mod: "kanade-editor", name: "a.ts", props: { file: "/w/a.ts", folder: "/w", on: null, line: null } }]]);
});

test("the editor uses the local file's parent regardless of search root", () => {
  for (const [file, folder] of [
    ["/a", "/"], ["/dir/unix\\name", "/dir"], ["C:\\a", "C:\\"],
    ["D:/dir/a", "D:/dir"], ["\\\\host\\share\\src\\name", "\\\\host\\share\\src"],
  ]) {
    editFile({ file, folder: "different root", on: null, line: 3 });
    assert.deepEqual(host.runs.at(-1)[1].props, { file, folder, on: null, line: null });
  }
});

test("the tab uses a clean basename; the full path in the props is never rewritten", () => {
  for (const [file, name] of [
    ["/w/src/a $b.ts", "a $b.ts"],
    ["/w/unix\\name\n\u202e.ts", "unix\\name��.ts"],
    ["C:\\w\\src\\mixed/path\\file.ts", "file.ts"],
    ["\\\\host\\share\\src\\bad\u2066\x7f.ts", "bad��.ts"],
  ]) {
    host.runs.length = 0;
    const props = { file, folder: "/w", on: "vps", line: 42 };
    editFile(props);
    assert.deepEqual(host.runs, [["tab.new", { mod: "kanade-editor", name, props }]]);
  }
});

test("only explicit null selects this machine; a missing or invalid machine opens neither door", () => {
  const local = { file: "/w/a.ts", folder: "/w" };
  host.runs.length = 0;
  for (const props of [local, ...[false, 42, undefined, "", "   ", "vps\n", "a\0b", "vps\x7f", {}].map(on => ({ ...local, on }))]) {
    assert.equal(lookFile(props), null);
    assert.equal(editFile(props), null);
  }
  assert.deepEqual(host.runs, []);
});

test("local navigation travels on the tab, never in the storage partition", () => {
  host.runs.length = 0;
  lookFile({ file: "/w/a.ts", folder: "/w", on: null });
  assert.deepEqual(host.runs.at(-1)[1].props, { file: "/w/a.ts", folder: "/w", on: null });
  assert.equal(Object.hasOwn(host.runs.at(-1)[1].props, "line"), false);
  for (const [line, said] of [[null, null], [0, null], [-3, null], [2.9, 2], ["7", null], [undefined, undefined]]) {
    host.runs.length = 0;
    editFile({ file: "/w/a.ts", folder: "/w", on: null, line });
    const { props, name } = host.runs.at(-1)[1];
    assert.deepEqual(props, { file: "/w/a.ts", folder: "/w", on: null, line: null });
    assert.equal(name, said ? "a.ts:" + said : "a.ts");
  }
});

test("no file, no folder, nothing opens", () => {
  host.runs.length = 0;
  for (const props of [null, undefined, {}, { file: "", folder: "/w", on: null }, { file: "/w/a.ts", folder: "", on: null }, { file: 7, folder: "/w", on: null }]) {
    assert.equal(lookFile(props), null);
    assert.equal(editFile(props), null);
  }
  assert.deepEqual(host.runs, []);
});
