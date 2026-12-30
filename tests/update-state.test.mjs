// What kanade.update says, read by anyone: the shape, the line, what can be done.
import assert from "node:assert/strict";
import { test } from "node:test";
import { actionsOf, busy, conflictKind, keyGroups, keysText, readUpdate, statusText } from "../mods/kanade-update/update-state.js";

const ids = raw => actionsOf(readUpdate(raw)).map(action => action.id);

test("whatever shared.json holds, it reads", () => {
  for (const raw of [undefined, null, "available", [], 42, { state: "nonsense", notes: "x", conflicts: {}, canUndo: "yes" }]) {
    const u = readUpdate(raw);
    assert.deepEqual([u.state, u.text, u.checkedAt, u.notes, u.conflicts, u.newKeys, u.canUndo], ["idle", "Not checked yet", null, [], [], [], false]);
  }
  const u = readUpdate({ state: "conflict", manual: "  ", error: "", notes: [{ version: "1.4.0", markdown: "x" }, { version: "", markdown: "x" }, { version: "1.3.1" }, null],
    conflicts: [{ path: "mods/a.js", kind: "merge" }, { path: "" }, { path: "mods/b.js" }], newKeys: [{ section: "s", key: "k", action: "a" }, { key: "k" }, "k"] });
  assert.deepEqual([u.notes.length, u.conflicts, u.newKeys.length, u.manual, u.error], [1, [{ path: "mods/a.js", kind: "merge" }, { path: "mods/b.js", kind: "" }], 1, null, null]);
});
test("one line for each state", () => {
  for (const [fields, text] of [[{ checkedAt: "2026-12-30T08:00:00Z" }, "Up to date"], [{ state: "checking" }, "Checking…"], [{ state: "available", latest: "1.4.0" }, "1.4.0 is available"],
    [{ state: "downloading", latest: "1.4.0" }, "Getting 1.4.0…"], [{ state: "staged", latest: "1.4.0" }, "1.4.0 at the next start"], [{ state: "applying", latest: "1.4.0" }, "Changing version…"],
    [{ state: "updated", installed: "1.4.0", latest: "1.5.0" }, "Updated to 1.4.0"], [{ state: "conflict", conflicts: [{ path: "a" }] }, "1 conflict with your edits"], [{ state: "conflict", conflicts: [{ path: "a" }, { path: "b" }] }, "2 conflicts with your edits"],
    [{ state: "error", error: "x" }, "Something went wrong"], [{ state: "manual", latest: "1.4.0" }, "1.4.0, by hand"]]) assert.equal(readUpdate(fields).text, text);
  assert.equal(statusText({}), "Not checked yet");
});
test("what can be done; while it works, the same in the same place, off", () => {
  assert.deepEqual(ids({}), ["check"]);
  assert.deepEqual(ids({ state: "available", latest: "1.4.0", canUndo: true }), ["apply", "undo", "check"]);
  assert.deepEqual(ids({ state: "updated", canUndo: true }), ["undo", "check"]);
  assert.deepEqual(ids({ state: "staged" }), ["apply", "check"]);
  for (const state of ["checking", "downloading", "applying"]) {
    const u = readUpdate({ state, installed: "1.3.0", latest: "1.4.0" }); assert.ok(busy(u)); assert.deepEqual(actionsOf(u).map(a => [a.id, a.off]), [["apply", true], ["check", true]]);
  }
  assert.deepEqual(actionsOf(readUpdate({ state: "checking", installed: "1.4.0", latest: "1.4.0" })).map(a => [a.id, a.off]), [["check", true]]);
});
test("conflicts in words, shortcuts ready to paste", () => {
  assert.equal(conflictKind("deleted-upstream"), "removed by the update"); assert.equal(conflictKind("constructor"), "constructor");
  const keys = [{ section: "a", key: "alt-x", action: "m.x" }, { section: "b", key: "alt-y", action: "m.y" }, { section: "a", key: "alt-z", action: "m.z" }];
  assert.deepEqual(keyGroups(keys).map(g => [g.section, g.keys.map(k => k.key)]), [["a", ["alt-x", "alt-z"]], ["b", ["alt-y"]]]);
  assert.deepEqual(JSON.parse(keysText(keys)), { a: { "alt-x": "m.x", "alt-z": "m.z" }, b: { "alt-y": "m.y" } });
});
