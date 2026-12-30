import assert from "node:assert/strict";
import { test } from "node:test";

import { MANIFEST_PATH } from "../mods/kanade-update/update/blob.js";
import { HOST_MOD, InvalidPlan, foldMerges, mergeOutcome, modOf, planUpdate } from "../mods/kanade-update/update/plan.js";

const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const D = "d".repeat(64);
const FILE = "mods/kanade-x/file.js";
// Keeps kanade-x present on every side, so a missing FILE isn't a missing mod folder.
const ANCHOR = "mods/kanade-x/anchor.js";
const entry = (mode, id) => ({ mode, id });

function planOne({ l, b, n, text = true }) {
  const side = id => new Map([[ANCHOR, D], ...(id ? [[FILE, id]] : [])]);
  return planUpdate({ local: side(l), base: side(b), new: side(n), text: new Set(text ? [FILE] : []) });
}

const fileEntry = plan => plan.entries.find(item => item.path === FILE) ?? null;

test("every local · base · new case gets its action", () => {
  const cases = [
    ["added upstream", { n: A }, "take", null],
    ["deleted on both sides", { b: A }, null, null],
    ["deleted here, unchanged upstream", { b: A, n: A }, null, null],
    ["deleted here, changed upstream", { b: A, n: B }, "conflict", "deleted-locally"],
    ["local only", { l: A }, "carry", null],
    ["added on both sides, same", { l: A, n: A }, "keep", null],
    ["added on both sides, different", { l: A, n: B }, "conflict", "added-both"],
    ["unchanged here, deleted upstream", { l: A, b: A }, "delete", null],
    ["edited here, deleted upstream", { l: B, b: A }, "conflict-deleted", "deleted-upstream"],
    ["unchanged everywhere", { l: A, b: A, n: A }, "keep", null],
    ["same change on both sides", { l: B, b: A, n: B }, "keep", null],
    ["changed upstream only", { l: A, b: A, n: B }, "take", null],
    ["edited here only", { l: B, b: A, n: A }, "keep", null],
    ["changed on both sides, text", { l: B, b: A, n: C }, "merge", null],
    ["changed on both sides, binary", { l: B, b: A, n: C, text: false }, "conflict", "binary"],
  ];
  for (const [label, sides, action, kind] of cases) {
    const found = fileEntry(planOne(sides));
    if (action === null) {
      assert.equal(found, null, label);
      continue;
    }
    assert.equal(found.action, action, label);
    assert.equal(found.kind, kind, label);
    assert.deepEqual([found.localId, found.baseId, found.newId], [sides.l ?? null, sides.b ?? null, sides.n ?? null], label);
    assert.equal(found.merged, false, label);
  }
});

test("a mode change upstream is taken, kept on a local edit, and marks the mod changed", () => {
  const exec = entry("100755", A);
  const cases = [
    ["mode only, local unchanged", { l: A, b: entry("100644", A), n: exec }, "take", "100755", ["kanade-x"]],
    ["mode only, local edited", { l: B, b: entry("100644", A), n: exec }, "keep", "100755", ["kanade-x"]],
    ["content and mode, local = new", { l: A, b: entry("100644", B), n: exec }, "keep", "100755", ["kanade-x"]],
    ["no change", { l: A, b: exec, n: exec }, "keep", "100755", []],
    ["content only", { l: A, b: entry("100755", A), n: entry("100755", B) }, "take", "100755", ["kanade-x"]],
    ["ids only, mode unknown", { l: A, b: A, n: A }, "keep", null, []],
  ];
  for (const [label, sides, action, mode, replaced] of cases) {
    const plan = planOne(sides);
    assert.equal(fileEntry(plan).action, action, label);
    assert.equal(fileEntry(plan).mode, mode, label);
    assert.deepEqual(plan.mods.replaced, replaced, label);
  }
  assert.equal(fileEntry(planOne({ l: B, b: entry("100644", A) })).mode, null, "carry and conflicts keep no mode");
});

test("the local text test decides what can be merged", () => {
  const sides = { local: new Map([[FILE, B]]), base: new Map([[FILE, A]]), new: new Map([[FILE, C]]) };
  assert.equal(fileEntry(planUpdate(sides)).kind, "binary", "no text list: nothing is merged");
  assert.equal(fileEntry(planUpdate({ ...sides, text: path => path.endsWith(".js") })).action, "merge");
  assert.equal(fileEntry(planUpdate({ ...sides, text: () => false })).kind, "binary");
});

function scenario() {
  const tabs = path => `mods/kanade-update/${path}`;
  const local = new Map([
    [tabs("main.js"), A], [tabs("install/VERSION"), A], [tabs("gpui-kit.d.ts"), D], [MANIFEST_PATH, C],
    ["mods/kanade-view/main.js", A],
    ["mods/kanade-same/main.js", A],
    ["mods/kanade-old/main.js", A], ["mods/kanade-old/gpui-kit.d.ts", D],
    ["mods/kanade-mine/main.js", C],
    ["mods/kanade-edit/main.js", B], ["mods/kanade-edit/icon.png", A],
  ]);
  const base = new Map([
    [tabs("main.js"), entry("100644", A)], [tabs("install/VERSION"), entry("100644", A)],
    ["mods/kanade-view/main.js", entry("100644", A)],
    ["mods/kanade-same/main.js", entry("100644", A)],
    ["mods/kanade-old/main.js", entry("100644", A)],
    ["mods/kanade-gone/main.js", entry("100644", A)],
    ["mods/kanade-edit/main.js", entry("100644", A)], ["mods/kanade-edit/icon.png", entry("100644", A)],
  ]);
  const next = new Map([
    [tabs("main.js"), entry("100644", B)], [tabs("install/VERSION"), entry("100644", B)], [tabs("update/plan.js"), entry("100644", C)],
    ["mods/kanade-view/main.js", entry("100644", B)],
    ["mods/kanade-same/main.js", entry("100644", A)],
    ["mods/kanade-new/main.js", entry("100644", C)], ["mods/kanade-new/run.sh", entry("100755", D)],
    ["mods/kanade-gone/main.js", entry("100644", B)],
    ["mods/kanade-edit/main.js", entry("100644", C)], ["mods/kanade-edit/icon.png", entry("100644", A)],
  ]);
  return { local, base, new: next, text: new Set(["mods/kanade-edit/main.js"]) };
}

test("a release plan: mods added, replaced (kanade-update last), removed, absent; the person's mod untouched", () => {
  const plan = planUpdate(scenario());
  assert.deepEqual(plan.entries.map(item => [item.path, item.action]), [
    ["mods/kanade-edit/icon.png", "keep"],
    ["mods/kanade-edit/main.js", "merge"],
    ["mods/kanade-mine/main.js", "carry"],
    ["mods/kanade-new/main.js", "take"],
    ["mods/kanade-new/run.sh", "take"],
    ["mods/kanade-old/gpui-kit.d.ts", "delete"],
    ["mods/kanade-old/main.js", "delete"],
    ["mods/kanade-same/main.js", "keep"],
    ["mods/kanade-update/gpui-kit.d.ts", "carry"],
    ["mods/kanade-update/install/VERSION", "take"],
    ["mods/kanade-update/install/manifest.txt", "take"],
    ["mods/kanade-update/main.js", "take"],
    ["mods/kanade-update/update/plan.js", "take"],
    ["mods/kanade-view/main.js", "take"],
  ]);
  assert.deepEqual(plan.mods, {
    added: ["kanade-new"], replaced: ["kanade-edit", "kanade-view", HOST_MOD], removed: ["kanade-old"], absent: ["kanade-gone"],
  });
  assert.deepEqual(plan.pending, ["mods/kanade-edit/main.js"]);
  assert.deepEqual(plan.conflicts, []);
  assert.equal(plan.ready, false);
  const runSh = plan.entries.find(item => item.path === "mods/kanade-new/run.sh");
  assert.deepEqual(runSh, {
    path: "mods/kanade-new/run.sh", mod: "kanade-new", action: "take", localId: null, baseId: null, newId: D, mode: "100755",
    kind: null, merged: false,
  });
  const manifest = plan.entries.find(item => item.path === MANIFEST_PATH);
  assert.deepEqual([manifest.localId, manifest.baseId, manifest.newId], [C, null, null]);
});

test("the manifest is always taken while the new release ships kanade-update", () => {
  const tabs = "mods/kanade-update/main.js";
  const missing = planUpdate({ local: new Map([[tabs, A]]), base: new Map([[tabs, A]]), new: new Map([[tabs, A]]) });
  assert.deepEqual(missing.entries.map(item => [item.path, item.action]), [[MANIFEST_PATH, "take"], [tabs, "keep"]]);
  const listed = planUpdate({ local: new Map([[MANIFEST_PATH, A]]), base: new Map([[MANIFEST_PATH, A]]), new: new Map([[MANIFEST_PATH, A]]) });
  assert.equal(listed.entries[0].action, "take");
  const none = planUpdate({ local: new Map([[FILE, A]]), base: new Map([[FILE, A]]), new: new Map([[FILE, A]]) });
  assert.equal(none.entries.some(item => item.path === MANIFEST_PATH), false);
});

test("an edited file in a mod the new release drops blocks the update", () => {
  const old = "mods/kanade-old/main.js";
  const plan = planUpdate({ local: new Map([[old, B]]), base: new Map([[old, A]]), new: new Map([[FILE, A]]) });
  assert.deepEqual(plan.conflicts, [{ path: old, kind: "deleted-upstream" }]);
  assert.deepEqual(plan.mods.removed, ["kanade-old"]);
  assert.equal(plan.ready, false);
});

test("the same inputs in any order give the same plan", () => {
  const shuffled = map => new Map([...map].toReversed());
  const input = scenario();
  const again = { ...input, local: shuffled(input.local), base: shuffled(input.base), new: shuffled(input.new) };
  assert.deepEqual(planUpdate(again), planUpdate(input));
});

test("merge outcomes fold in: clean merges, conflicts block, missing ones stay pending", () => {
  const plan = planUpdate(scenario());
  const path = "mods/kanade-edit/main.js";
  const clean = foldMerges(plan, new Map([[path, "clean"]]));
  assert.equal(clean.entries.find(item => item.path === path).merged, true);
  assert.deepEqual([clean.pending, clean.conflicts, clean.ready], [[], [], true]);
  assert.deepEqual(clean.mods, plan.mods);
  const conflict = foldMerges(plan, new Map([[path, "conflict"]]));
  assert.deepEqual([conflict.conflicts, conflict.ready], [[{ path, kind: "merge" }], false]);
  assert.equal(conflict.entries.find(item => item.path === path).action, "conflict");
  assert.deepEqual(foldMerges(plan, new Map([[path, "failed"]])).conflicts, [{ path, kind: "merge-failed" }]);
  assert.deepEqual(foldMerges(plan, new Map()), plan);
  assert.deepEqual(foldMerges(conflict, new Map([[path, "clean"]])), conflict, "a folded merge stays folded");
  assert.deepEqual(foldMerges(clean, new Map([[path, "clean"]])), clean);
  assert.deepEqual(foldMerges(plan, new Map([["mods/kanade-same/main.js", "conflict"]])), plan, "only merges take outcomes");
  assert.equal(plan.entries.find(item => item.path === path).merged, false, "the plan itself is untouched");
  assert.throws(() => foldMerges(plan, new Map([[path, "ok"]])), InvalidPlan);
});

test("git merge-file exit codes map to outcomes", () => {
  const cases = [[0, "clean"], [1, "conflict"], [5, "conflict"], [127, "conflict"], [128, "failed"], [255, "failed"],
    [-1, "failed"], [1.5, "failed"], [Number.NaN, "failed"], [null, "failed"], [undefined, "failed"], ["0", "failed"]];
  for (const [code, outcome] of cases) assert.equal(mergeOutcome(code), outcome, String(code));
});

test("bad planner input is refused", () => {
  const good = new Map([[FILE, A]]);
  const cases = [
    ["object instead of a Map", { local: { [FILE]: A }, base: good, new: good }],
    ["missing side", { local: good, base: good }],
    ["path outside mods", { local: new Map([["README.md", A]]), base: good, new: good }],
    ["traversal", { local: good, base: new Map([["mods/kanade-x/../../etc/passwd", A]]), new: good }],
    ["sha1 id", { local: good, base: good, new: new Map([[FILE, "a".repeat(40)]]) }],
    ["object without id", { local: good, base: new Map([[FILE, { mode: "100644" }]]), new: good }],
    ["numeric mode", { local: good, base: new Map([[FILE, { id: A, mode: 100644 }]]), new: good }],
  ];
  for (const [label, input] of cases) assert.throws(() => planUpdate(input), InvalidPlan, label);
  assert.equal(modOf("mods/kanade-update/update/plan.js"), "kanade-update");
  assert.deepEqual(planUpdate({ local: new Map([[FILE, null]]), base: new Map([[FILE, undefined]]), new: new Map() }).entries, []);
});
