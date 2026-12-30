// Herdr broadcasts a command only to copies on screen.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { host, makeCx, tick } from "./lib-stubs.mjs";

registerHooks({ resolve(name, context, next) {
  const to = next(name, context);
  if (name !== "herdr") return to;
  const source = `export * from ${JSON.stringify(to.url)}; const h = globalThis.kanadeHost;
    export const panes = () => h.panes, closeOverlay = id => h.closed.push(id),
      agents = () => [], terminals = () => [], themes = () => [], watchFolder = async () => [];`;
  return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
} });
const { default: Core } = await import("../mods/kanade-core/main.js");
const { UNDO, offerUndo } = await import("../mods/kanade-core/undo.js");

function offer(id) {
  const cx = makeCx(), core = new Core(), by = `kanade-${id}`;
  host.checking = true; core.init(null, cx); host.checking = false;
  host.shared = { "kanade.mods": { v: 1, on: { [id]: false } } };
  host.panes = [{ tab: "origin", pane: "p", mod: by }, { tab: "other", pane: "q", mod: by }];
  host.focused = { tab: "other", pane: "q" };
  host.closed = []; host.runs = [];
  offerUndo(by, "Deleted", id === "files" ? id : null, "origin");
  return { undo: () => core.view.undo(cx), finish: () => tick(cx) };
}

for (const id of ["files", "notes"]) {
  test(`disabled ${id}: focus the originating tab before consuming Undo, without touching the column`, () => {
    const { undo, finish } = offer(id);
    undo();
    assert.deepEqual(host.runs, [["pane.focus", { pane: "p" }]]);
    assert.ok(host.shared[UNDO]); assert.deepEqual(host.closed, []);
    host.focused = { tab: "origin", pane: "p" }; finish();
    assert.deepEqual(host.runs[1], [`kanade-${id}.undo`, undefined]);
    assert.equal(host.shared[UNDO], null); assert.deepEqual(host.closed, ["n"]);
    assert.equal(host.shared["kanade.right"], undefined);
  });

  test(`disabled ${id}: failed focus, a closed tab and a replacement offer never lose Undo`, () => {
    const { undo, finish } = offer(id), first = host.shared[UNDO];
    undo(); finish();
    assert.equal(host.shared[UNDO], first);
    undo(); host.panes.shift(); host.focused.tab = "origin"; finish();
    assert.equal(host.shared[UNDO], first);
    undo();
    assert.equal(host.runs.length, 2);
    assert.deepEqual(host.closed, []); assert.equal(host.shared["kanade.right"], undefined);

    const next = offer(id);
    next.undo(); host.focused.tab = "origin";
    host.shared[UNDO] = { ...host.shared[UNDO], note: "new" };
    next.finish();
    assert.equal(host.shared[UNDO].note, "new");
    assert.equal(host.runs.length, 1); assert.deepEqual(host.closed, []);
  });
}
