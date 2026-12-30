// kanade-side: tree guides — the ├─ / └─ connectors drawn in the indent before a helper's state bar.
// Pure tree math (tree.js `guided`) plus what the rows draw (rows.js items, lib/row.js rendering).
import { host, byId, texts, tree } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const HERDR = `export * from "herdr-stub"; const h = globalThis.kanadeHost;
export const exec = async (...a) => h.exec?.(...a) ?? { code: 1, stdout: "", stderr: "" }, hc = exec, window = () => ({ platform: "linux", visible: h.visible ?? true });
export const agents = () => [], machines = () => [], terminals = () => [], setAgentOrder = () => {}, knownAgents = async () => [];`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });

const { treeOf, steady } = await import("../mods/kanade-side/tree.js");
const { itemOf } = await import("../mods/kanade-side/rows.js");
const { row } = await import("../lib/row.js");
const { palette } = await import("../lib/theme.js");
const { worst } = await import("../lib/bar.js");

const helper = (id, status = "working", parent = null) => ({ id, parent, address: id, kid: null, name: id, type: null, program: null, status, since: null, cwd: null });
const tab = (id, own = null, { helpers = [], active = false, shell = null, agent = own !== null } = {}) => ({ id, space: "", label: id, named: true, active, members: [{ address: `t-${id}` }], lead: { status: own ?? (agent ? "idle" : null), program: null, cwd: null, branch: null, since: null }, own, all: worst([own, ...helpers.map(h => h.status)]), helpers, shell });
const space = (id, tabs, more = {}) => ({ id, name: id, named: true, machine: null, branch: null, folder: "", active: false, tabs, ...more });
const look = (more = {}) => ({ rail: false, tabs: "current", helpers: "everywhere", open: {}, ...more });
const keys = rows => rows.map(row => row.key), at = (rows, key) => rows.find(row => row.key === key);
const world = (spaces, machines = []) => ({ spaces, machines });
const held = (rows, w, { free = new Set(), dropped = new Set(), ...more } = {}) => steady(rows, treeOf(w, look({ held: new Map(rows.map(row => [row.key, row])), free, ...more })), { free, dropped });
const one = (helpers, more = {}) => world([space("a", [tab("a1", null, { active: true, agent: true, helpers, ...more })], { active: true })]);
const guidesOf = (rows, key) => at(rows, key)?.guides;

/* ---------- the pure tree ---------- */

test("siblings: the first helper is ├, the last └, both in the gutter of their tab (lv 1)", () => {
  const rows = treeOf(one([helper("h1"), helper("h2", "done")]), look());
  assert.deepEqual(keys(rows), ["s-a", "t-a1", "t-a1-h", "h-h1", "h-h2"], "open by itself: the hour between the tab and its helpers");
  assert.deepEqual(guidesOf(rows, "t-a1-h"), { through: [1] }, "and the tab's line goes through it");
  assert.deepEqual(guidesOf(rows, "h-h1"), { elbow: { at: 1, last: false }, through: [] });
  assert.deepEqual(guidesOf(rows, "h-h2"), { elbow: { at: 1, last: true }, through: [] });
  assert.equal(guidesOf(rows, "t-a1"), undefined, "the tab itself takes no guide: it is the parent they hang from");
  assert.equal(guidesOf(rows, "s-a"), undefined);
});

test("nested: a grandchild hangs from its parent helper at lv 2, and the tab's line passes through at lv 1 while its parent has a brother", () => {
  const kids = [helper("w"), helper("w0", "working", "w"), helper("w1", "working", "w"), helper("x")];
  const rows = treeOf(one(kids), look({ open: { "t-a1-all": true } }));
  assert.deepEqual(rows.filter(row => row.kind === "helper").map(row => [row.key, row.lv]),
    [["h-w", 2], ["h-w0", 3], ["h-w1", 3], ["h-x", 2]]);
  assert.deepEqual(guidesOf(rows, "h-w"), { elbow: { at: 1, last: false }, through: [] }, "w is not the tab's last: x follows");
  assert.deepEqual(guidesOf(rows, "h-w0"), { elbow: { at: 2, last: false }, through: [1] });
  assert.deepEqual(guidesOf(rows, "h-w1"), { elbow: { at: 2, last: true }, through: [1] }, "still under w, whose line goes on to x");
  assert.deepEqual(guidesOf(rows, "h-x"), { elbow: { at: 1, last: true }, through: [] });
});

test("nested under a last helper: no through line, the └ stands on its own", () => {
  const rows = treeOf(one([helper("w"), helper("w0", "working", "w")]), look({ open: { "t-a1-all": true } }));
  assert.deepEqual(guidesOf(rows, "h-w"), { elbow: { at: 1, last: true }, through: [] });
  assert.deepEqual(guidesOf(rows, "h-w0"), { elbow: { at: 2, last: true }, through: [] });
});

test("three steps in at most: a capped grandchild stands in its parent's group, at the same gutter", () => {
  const kids = [helper("w"), helper("w0", "working", "w"), helper("w0a", "working", "w0"), helper("w1", "working", "w"), helper("x")];
  const rows = treeOf(one(kids), look({ open: { "t-a1-all": true } }));
  assert.equal(at(rows, "h-w0a").lv, 3, "the level stays capped, as before");
  assert.deepEqual(guidesOf(rows, "h-w0a"), { elbow: { at: 2, last: false }, through: [1] },
    "flattened beside w0/w1, so its elbow shares their gutter rather than running past its own bar");
  assert.deepEqual(guidesOf(rows, "h-w1"), { elbow: { at: 2, last: true }, through: [1] });
});

test("folded: no helper rows, no guides anywhere; the tab still says working for what it hides", () => {
  for (const o of [{ helpers: "folded" }, { open: { "t-a1": false } }]) {
    const rows = treeOf(one([helper("h1"), helper("h2")]), look(o));
    assert.deepEqual(keys(rows), ["s-a", "t-a1"]);
    assert.equal(at(rows, "t-a1").state, "working", "the new parent working, preserved");
    assert.equal(at(rows, "t-a1").hidden, 2);
    assert.ok(rows.every(row => row.guides === undefined));
  }
});

test("regression: plain tabs take no guide in their space's gutter, but a tab's nested helpers still hang from the tab", () => {
  const kids = [helper("w"), helper("w0", "working", "w"), helper("w1", "working", "w"), helper("x")];
  const w = world([space("a", [tab("a1"), tab("a2", null, { agent: true, helpers: kids }), tab("a3")], { active: true })]);
  const rows = treeOf(w, look({ open: { "t-a2-all": true } }));
  assert.deepEqual(keys(rows), ["s-a", "t-a1", "t-a2", "t-a2-h", "h-w", "h-w0", "h-w1", "h-x", "t-a3"]);
  for (const key of ["s-a", "t-a1", "t-a2", "t-a3"]) assert.equal(guidesOf(rows, key), undefined, `${key}: no workspace (lv 0) guide`);
  assert.deepEqual(guidesOf(rows, "t-a2-h"), { through: [1] }, "the tab's line still passes through its hour, and no space line joins it");
  assert.deepEqual(guidesOf(rows, "h-w"), { elbow: { at: 1, last: false }, through: [] });
  assert.deepEqual(guidesOf(rows, "h-w0"), { elbow: { at: 2, last: false }, through: [1] }, "nested helper: the tab's line through, correct even with tab brothers above and below");
  assert.deepEqual(guidesOf(rows, "h-w1"), { elbow: { at: 2, last: true }, through: [1] });
  assert.deepEqual(guidesOf(rows, "h-x"), { elbow: { at: 1, last: true }, through: [] });
});

test("hidden past three: the shown helpers are ├ and “more” closes the group as └", () => {
  const rows = treeOf(one(["h1", "h2", "h3", "h4"].map(id => helper(id))), look());
  assert.deepEqual(keys(rows).slice(-2), ["h-h3", "t-a1-m"]);
  assert.equal(at(rows, "t-a1-m").rest, 1);
  assert.deepEqual(guidesOf(rows, "h-h3"), { elbow: { at: 1, last: false }, through: [] }, "the line goes on, into “more”");
  assert.deepEqual(guidesOf(rows, "t-a1-m"), { elbow: { at: 1, last: true }, through: [] });
});

test("a shell in the quick terminal closes the tab's group after its helpers", () => {
  const rows = treeOf(one([helper("h1")], { shell: { address: "q", program: { name: "sleep" }, since: null } }), look());
  assert.deepEqual(keys(rows), ["s-a", "t-a1", "t-a1-h", "h-h1", "k-a1"]);
  assert.deepEqual(guidesOf(rows, "h-h1"), { elbow: { at: 1, last: false }, through: [] });
  assert.deepEqual(guidesOf(rows, "k-a1"), { elbow: { at: 1, last: true }, through: [] });
});

test("on another computer the gutter is the tab's own level (lv 2), not the space's", () => {
  const w = world([space("x", [tab("x1", null, { helpers: [helper("h1"), helper("h2")] })], { machine: "box" })], [{ name: "box", layout: "ready" }]);
  const rows = treeOf(w, look({ open: { "m-box": true } }));
  assert.deepEqual(rows.filter(row => row.kind === "helper").map(row => [row.key, row.lv]), [["h-h1", 3], ["h-h2", 3]]);
  assert.deepEqual(guidesOf(rows, "h-h1"), { elbow: { at: 2, last: false }, through: [] });
  assert.deepEqual(guidesOf(rows, "h-h2"), { elbow: { at: 2, last: true }, through: [] });
});

test("held under the pointer: the guides stay with their rows, gone rows included", () => {
  const rows = treeOf(one([helper("h1"), helper("h2")]), look());
  const now = held(rows, one([helper("h1", "done")]));
  assert.deepEqual(keys(now), keys(rows), "no row comes or goes");
  assert.equal(at(now, "h-h2").gone, true);
  assert.deepEqual(guidesOf(now, "h-h1"), guidesOf(rows, "h-h1"));
  assert.deepEqual(guidesOf(now, "h-h2"), { elbow: { at: 1, last: true }, through: [] }, "its place, and its └, are kept");
  const rest = held(rows, one([helper("h1", "idle"), helper("h2", "blocked")]));
  assert.deepEqual(rest.map(row => row.guides), rows.map(row => row.guides), "a change of state alone moves no guide");
});

test("the last hour stands between the tab and its helpers: the tab's line passes through it, only when helpers follow", () => {
  const rows = treeOf(one([helper("h1"), helper("h2")]), look({ open: { "t-a1": true } }));
  assert.deepEqual(keys(rows), ["s-a", "t-a1", "t-a1-h", "h-h1", "h-h2"]);
  assert.deepEqual(guidesOf(rows, "t-a1-h"), { through: [1] });
  const bare = treeOf(one([]), look({ open: { "t-a1": true } }));
  assert.deepEqual(keys(bare), ["s-a", "t-a1", "t-a1-h"]);
  assert.equal(guidesOf(bare, "t-a1-h"), undefined, "nothing hangs below: no line dangles");
});

test("open by itself: one hour, nested helpers keep their guides, and nothing moves under the pointer", () => {
  const rows = treeOf(one([helper("w"), helper("w0", "working", "w"), helper("w1", "working", "w"), helper("x")]), look({ open: { "t-a1-all": true } }));
  assert.deepEqual(keys(rows), ["s-a", "t-a1", "t-a1-h", "h-w", "h-w0", "h-w1", "h-x"], "“more” unfolded: the hour once, before the whole group");
  assert.equal(rows.filter(row => row.kind === "hour").length, 1, "nested or not, never one per sub-agent");
  assert.deepEqual(guidesOf(rows, "t-a1-h"), { through: [1] });
  assert.deepEqual(guidesOf(rows, "h-w0"), { elbow: { at: 2, last: false }, through: [1] }, "the group below is unchanged by the hour above it");
  assert.deepEqual(guidesOf(rows, "h-x"), { elbow: { at: 1, last: true }, through: [] });
  // Folded, by hand or by itself at rest: neither the hour nor any guide.
  for (const o of [{ open: { "t-a1": false } }, { helpers: "folded" }]) { const shut = treeOf(one([helper("h1")]), look(o)); assert.deepEqual(keys(shut), ["s-a", "t-a1"]); assert.ok(shut.every(row => row.guides === undefined)); }
  const rest = treeOf(one([helper("h1", "idle")]), look()); assert.deepEqual(keys(rest), ["s-a", "t-a1"], "finished by itself: closed, no hour");
  // Spawned or finished under the pointer: keys and guides are kept, the new one is only counted.
  const auto = treeOf(one([helper("h1"), helper("h2")]), look());
  const spawned = held(auto, one([helper("h1"), helper("h2"), helper("h3")]));
  assert.deepEqual(keys(spawned), keys(auto)); assert.deepEqual(spawned.map(row => row.guides), auto.map(row => row.guides));
  assert.equal(at(spawned, "t-a1").hidden, 1);
  const finished = held(auto, one([helper("h1", "idle"), helper("h2", "idle")]));
  assert.deepEqual(keys(finished), keys(auto), "the hour and its helpers stay under the pointer");
  assert.deepEqual(finished.map(row => row.guides), auto.map(row => row.guides));
  // No agent: helpers and their guides, but no hour between the tab and them.
  const plain = world([space("a", [tab("a1", null, { active: true, helpers: [helper("h1"), helper("h2")] })], { active: true })]);
  const noAgent = treeOf(plain, look());
  assert.deepEqual(keys(noAgent), ["s-a", "t-a1", "h-h1", "h-h2"]);
  assert.deepEqual(guidesOf(noAgent, "h-h2"), { elbow: { at: 1, last: true }, through: [] });
});

/* ---------- what the rows draw ---------- */

const view = { rail: false, iconOf: () => "house", editOf: () => null, dragOf: () => ({}), look: () => {}, keep: () => {}, stop: () => {} };
const PAINT = { dim: "#404040", muted: "#020202", foreground: "#030303", accent: "#040404", tint: "#050505", raised: "#060606", input: "#070707", done: "#080808", blocked: "#090909", chrome: "#0a0a0a", hover: "#0b0b0b", selected: "#0c0c0c", popover: "#0d0d0d", popover_hover: "#0e0e0e", border: "#112233", working: "#223344" };
const drawn = (spec, o = {}) => row(spec, { id: "x", width: 272, paint: PAINT, ...o });
const segments = el => { const box = byId(el, "x/guides"); return box ? box.kids : []; };
const verticals = el => segments(el).filter(seg => seg.set.w === 1);
const armOf = el => segments(el).find(seg => seg.set.h === 1 && seg.set.w > 1);

test("items carry the guides their row was given, gone ones too", () => {
  const rows = treeOf(one([helper("h1"), helper("h2")]), look());
  for (const r of rows.filter(row => row.kind === "helper")) assert.deepEqual(itemOf(r, view).guides, r.guides);
  const now = held(rows, one([helper("h1")])), gone = now.find(row => row.key === "h-h2"), item = itemOf(gone, view);
  assert.deepEqual([item.guides, item.ink, item.name], [gone.guides, "low", "h2"], "kept place: same guides, same words, low ink as before");
});

test("├ and └ are drawn, not written: 1 px neutral segments in the indent, ending before the state bar", () => {
  host.options = {};
  const rows = treeOf(one([helper("h1"), helper("h2", "done")]), look());
  const item = key => itemOf(at(rows, key), view);
  const mid = drawn(item("h-h1")), last = drawn(item("h-h2"));
  // lv 2: bar at 4 + 2·26 = 56, its gutter column for a child of the lv-1 tab at 4 + 26 = 30.
  assert.deepEqual(verticals(mid).map(seg => [seg.set.left, seg.set.top, seg.set.h, seg.set.w, seg.set.bg]),
    [[30, 0, 30, 1, PAINT.border]], "├: the line goes through the whole row, in the border role");
  assert.deepEqual([armOf(mid).set.left, armOf(mid).set.top, armOf(mid).set.w, armOf(mid).set.h, armOf(mid).set.bg],
    [30, 15, 24, 1, PAINT.border], "the arm runs from the corner to 2 px before the bar (56 − 2 − 30 = 24)");
  assert.deepEqual(verticals(last).map(seg => [seg.set.left, seg.set.h]), [[30, 15]], "└: the line stops at the arm, the top half only");
  for (const el of [mid, last]) {
    assert.ok(!texts(el).some(t => /[├└]/.test(t)), "no unicode text hack");
    assert.ok(byId(el, "x/bar"), "the state bar is still there");
    assert.ok(tree(el).some(e => e.tag === "svg"), "the icon is still there");
  }
  assert.equal(byId(mid, "x/bar").set.left, 56); assert.equal(byId(last, "x/bar").set.left, 56);
});

test("nested: the ancestor line passes straight through a grandchild's row, in its own gutter", () => {
  host.options = {};
  const kids = [helper("w"), helper("w0", "working", "w"), helper("w1", "working", "w"), helper("x")];
  const rows = treeOf(one(kids), look({ open: { "t-a1-all": true } })), el = drawn(itemOf(at(rows, "h-w0"), view));
  assert.deepEqual(verticals(el).map(seg => [seg.set.left, seg.set.h]).sort((a, b) => a[0] - b[0]),
    [[30, 30], [56, 30]], "through at the tab's gutter (30) and its own corner at w's (56), both full height");
  assert.deepEqual([armOf(el).set.left, armOf(el).set.w], [56, 24], "the arm ends before its bar at 82");
  assert.equal(byId(el, "x/bar").set.left, 82);
});

test("the guides stop nothing: the hit target is the row's own, exactly where it was without guides", () => {
  host.options = {};
  const rows = treeOf(one([helper("h1")]), look()), spec = itemOf(at(rows, "h-h1"), view), el = drawn(spec);
  const bare = drawn({ ...spec, guides: undefined });
  for (const e of [el, bare]) assert.ok(byId(e, "x/hit"));
  assert.equal(byId(el, "x/hit").set.left, byId(bare, "x/hit").set.left, "same target, same left (12 + 2·26)");
  assert.deepEqual(Object.keys(byId(el, "x/hit").on).sort(), Object.keys(byId(bare, "x/hit").on).sort());
  assert.ok([...tree(byId(el, "x/guides"))].every(e => !Object.keys(e.on).length), "no guide element takes a press");
  assert.equal(byId(el, "x/hit").set.accessibility_label, byId(bare, "x/hit").set.accessibility_label, "the guides say nothing");
});

test("density and rail: compact halves the row and the └ with it; a rail draws no guides at all", () => {
  const rows = treeOf(one([helper("h1"), helper("h2")]), look()), spec = itemOf(at(rows, "h-h2"), view);
  host.options = { density: "compact" };
  try {
    const el = drawn(spec);
    assert.deepEqual([armOf(el).set.top, verticals(el)[0].set.h], [13, 13], "26 px row: arm at its middle, └ the top half");
  } finally { host.options = {}; }
  assert.equal(byId(drawn(spec, { rail: true, width: 56 }), "x/guides"), undefined, "in a rail there is no indent to draw in");
  assert.equal(byId(drawn({ ...spec, guides: undefined }), "x/guides"), undefined, "opt-in only: other rows are untouched");
});

test("the last hour draws the through line locally, in the border role, over its whole height", () => {
  host.options = {};
  const rows = treeOf(one([helper("h1")]), look({ open: { "t-a1": true } })), item = itemOf(at(rows, "t-a1-h"), view);
  assert.equal(typeof item.draw, "function");
  const el = item.draw(272), line = [...tree(el)].find(e => e.set.left === 30 && e.set.w === 1 && e.set.top === 0);
  assert.ok(line, "a 1 px line at the tab's gutter");
  assert.equal(line.set.bg, palette().border);
  assert.ok(!texts(el).some(t => /[├└]/.test(t)));
});
