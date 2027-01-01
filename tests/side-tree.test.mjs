// kanade-side: which rows the column shows, and what holds while the pointer is in it. Pure.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib-stubs.mjs";
const { ANY, agentOrder, spaced, steady, treeOf } = await import("../mods/kanade-side/tree.js");
const { worst } = await import("../lib/bar.js");

const helper = (id, status = "working", parent = null) => ({ id, parent, address: id, kid: null, name: id, type: null, program: null, status, since: null, cwd: null });
const tab = (id, own = null, { helpers = [], active = false, shell = null, agent = own !== null } = {}) => ({ id, space: "", label: id, named: true, active, members: [{ address: `t-${id}`, status: own ?? (agent ? "idle" : null) }], lead: { status: own ?? (agent ? "idle" : null) }, own, all: worst([own, ...helpers.map(h => h.status)]), helpers: helpers.map(h => ({ ...h, owner: `t-${id}` })), shell });
const space = (id, tabs, more = {}) => ({ id, name: id, named: true, machine: null, branch: null, folder: "", active: false, tabs, ...more });
const look = (more = {}) => ({ rail: false, tabs: "current", helpers: "everywhere", open: {}, ...more });
const keys = rows => rows.map(row => row.key), at = (rows, key) => rows.find(row => row.key === key);
const world = (spaces, machines = []) => ({ spaces, machines });
const two = (own = null, more = {}) => world([space("a", [tab("a1", null, { active: true }), tab("a2")], { active: true }), space("b", [tab("b1", null, { active: true }), tab("b2", own, more)])]);
/** One more look with the pointer in the column. */
const held = (rows, w, { free = new Set(), dropped = new Set(), ...more } = {}) => steady(rows, treeOf(w, look({ held: new Map(rows.map(row => [row.key, row])), free, ...more })), { free, dropped });


test("the current space shows its tabs, another only those where something happens", () => {
  assert.deepEqual(keys(treeOf(two(), look())), ["s-a", "t-a1", "t-a2", "s-b"]);
  assert.deepEqual(keys(treeOf(two("working"), look())), ["s-a", "t-a1", "t-a2", "s-b", "t-b2"]);
  assert.deepEqual(keys(treeOf(two(), look({ tabs: "every" }))), ["s-a", "t-a1", "t-a2", "s-b", "t-b1", "t-b2"]);
  assert.deepEqual(keys(treeOf(two(), look({ open: { "s-a": false, "s-b": true } }))), ["s-a", "t-a1", "s-b", "t-b1", "t-b2"], "by hand; the current tab stays");
});
test("idle panes are counted once, not terminals, helpers, busy agents or programs with no status", () => {
  const split = tab("b2", null, { agent: true, helpers: [helper("kid", "idle")] });
  split.members.push({ status: "idle" }, { status: null, program: { agent: true } });
  const busy = tab("b3", "working");
  busy.members.push({ status: "idle" });
  const rest = world([space("a", [tab("a1", null, { active: true, agent: true })], { active: true }),
    space("b", [tab("b1", null, { active: true }), split, busy, tab("b4", "done"), tab("b5", "blocked")])]);
  const rows = treeOf(rest, look());
  assert.deepEqual(keys(rows), ["s-a", "t-a1", "s-b", "t-b3", "t-b4", "t-b5"]);
  assert.deepEqual(at(rows, "s-a").idle, { count: 1, keys: ["t-a1"], action: "find" });
  assert.deepEqual(at(rows, "s-b").idle, { count: 3, keys: ["t-b2", "t-b3"], action: "show" });
  assert.equal(at(treeOf(two("working", { helpers: [helper("kid", "idle")] }), look()), "s-b").idle, undefined);
  const open = { "s-b": false }, expanded = treeOf(rest, look({ open, showIdle: new Set(["b"]) }));
  assert.deepEqual(keys(expanded), ["s-a", "t-a1", "s-b", "t-b2", "t-b3", "t-b4", "t-b5"]);
  assert.deepEqual([at(expanded, "s-b").open, at(expanded, "s-b").idle.action, at(expanded, "t-b2").state], [false, "hide", null]);
  assert.deepEqual(keys(treeOf(rest, look({ open }))), keys(rows));
  for (const o of [{ open: { "s-b": true } }, { tabs: "every" }]) {
    const all = treeOf(rest, look(o));
    assert.deepEqual(keys(all).slice(3), ["t-b1", "t-b2", "t-b3", "t-b4", "t-b5"]);
    assert.equal(at(all, "s-b").idle.action, "find");
  }
  // Their sub-agents still follow the helpers option and a fold of the tab itself.
  const busyRest = world([space("a", [tab("a1", null, { active: true })], { active: true }), space("b", [tab("b2", null, { agent: true, helpers: [helper("h1", "blocked")] })])]);
  for (const o of [{ helpers: "folded" }, { helpers: "current" }, { open: { "t-b2": false } }]) {
    const shown = treeOf(busyRest, look(o));
    assert.deepEqual([keys(shown).includes("t-b2"), shown.some(row => row.kind === "helper"), at(shown, "t-b2").hidden, at(shown, "t-b2").state], [true, false, 1, "blocked"], "the tab stays, what it holds is folded, and the waiting still rises");
  }
  // The rail draws no tabs at all, and a folded machine says nothing for a resting agent.
  const rail = treeOf(rest, look({ rail: true })); assert.deepEqual([keys(rail), at(rail, "s-b").state], [["s-a", "s-b"], "blocked"]);
  const far = world([space("a", [tab("a1", null, { active: true })], { active: true }), space("x", [tab("x1", null, { agent: true }), tab("x2")], { machine: "box" })], [{ name: "box", layout: "ready" }]);
  assert.deepEqual([keys(treeOf(far, look())), at(treeOf(far, look()), "m-box").state], [["s-a", "t-a1", "m-box"], null]);
  const remote = treeOf(far, look({ open: { "m-box": true } }));
  assert.deepEqual(keys(remote), ["s-a", "t-a1", "m-box", "s-x"]);
  assert.equal(at(remote, "s-x").idle.count, 1);
  assert.deepEqual(keys(treeOf(far, look({ open: { "m-box": true }, showIdle: new Set(["x"]) }))), [...keys(remote), "t-x1"]);
});
test("an idle agent whose sub-agent still works is not counted idle on its space, and is again when the last one stops", () => {
  const withHelpers = (helpers, extra = []) => world([
    space("a", [tab("a1", null, { active: true })], { active: true }),
    space("b", [tab("b1", null, { active: true }), tab("b2", null, { agent: true, helpers }), ...extra]),
  ]);
  const working = treeOf(withHelpers([helper("h1")]), look());
  assert.equal(at(working, "s-b").idle, undefined, "no idle badge while the sub-agent works");
  assert.deepEqual([at(working, "t-b2").state, at(working, "h-h1").state], ["working", "working"], "the agent indicator still says working");
  const nested = treeOf(withHelpers([helper("mid", "idle"), helper("gc", "working", "mid")]), look());
  assert.equal(at(nested, "s-b").idle, undefined, "a working grandchild under an idle intermediate");
  assert.equal(at(nested, "t-b2").state, "working");
  const sibling = treeOf(withHelpers([helper("h1")], [tab("b3", null, { agent: true })]), look());
  assert.deepEqual(at(sibling, "s-b").idle, { count: 1, keys: ["t-b3"], action: "show" }, "only the working sub-agent's parent is uncounted; another idle tab still is");
  const stopped = treeOf(withHelpers([helper("h1", "idle")]), look());
  assert.deepEqual(at(stopped, "s-b").idle, { count: 1, keys: ["t-b2"], action: "show" }, "the last sub-agent stopped: idle again");
  const restored = at(held(working, withHelpers([helper("h1", "idle")])), "s-b").idle;
  assert.deepEqual([restored?.count, restored?.keys], [1, ["t-b2"]], "under the pointer too, once it stops");
});
test("under the pointer a resting agent waits to appear, stays when it closes, and a fold there answers at once", () => {
  const atRest = agent => world([space("a", [tab("a1", null, { active: true })], { active: true }), space("b", [tab("b1", null, { active: true }), tab("b2", null, { agent })])]);
  const rows = treeOf(atRest(false), look());
  assert.deepEqual(keys(rows), ["s-a", "t-a1", "s-b"], "no agent yet: nothing to show");
  assert.deepEqual(keys(held(rows, atRest(true))), keys(rows), "opened under the pointer: it waits like any other row");
  assert.deepEqual(keys(treeOf(atRest(true), look())), keys(rows), "stays folded once the pointer leaves");
  const showIdle = new Set(["b"]), free = new Set(["idle:t-b2"]);
  const shown = held(rows, atRest(true), { showIdle, free });
  assert.deepEqual(keys(shown), [...keys(rows), "t-b2"]);
  const swapped = atRest(false);
  swapped.spaces[1].tabs = [tab("b1", null, { agent: true }), tab("b2", "working")];
  const waiting = held(shown, swapped, { showIdle });
  assert.equal(at(waiting, "s-b").idle.action, "show", "the new idle tab is still hidden under the pointer");
  assert.ok(keys(held(waiting, swapped, { showIdle, free: new Set(["idle:t-b1"]) })).includes("t-b1"));
  const change = atRest(true);
  change.spaces[1].tabs.push(tab("new", "blocked"));
  const targeted = held(rows, change, { showIdle, free, open: { "t-b2": true } });
  assert.deepEqual(keys(targeted), [...keys(shown), "t-b2-h"], "only the requested tab and its hour appear");
  assert.equal(at(targeted, "s-b").state, "blocked", "a sibling's new activity stays on the space");
  assert.deepEqual(keys(held(targeted, change, { free })), keys(rows), "folding removes the hour too");
  assert.deepEqual(keys(held(shown, atRest(true), { free })), keys(rows), "hidden at once");
  const changes = held(shown, atRest(false), { showIdle });
  assert.deepEqual(keys(changes), keys(shown), "closed under the pointer: its row stays");
  assert.equal(at(changes, "s-b").idle, undefined);
  const active = treeOf(two("working"), look());
  assert.deepEqual(keys(held(active, atRest(true))), keys(active), "a working agent that rests stays under the pointer");
});
test("a space says what it hides, never what is seen just below", () => {
  assert.equal(at(treeOf(two("blocked"), look()), "s-b").state, null);
  const rail = treeOf(two("blocked"), look({ rail: true })); assert.deepEqual(keys(rail), ["s-a", "s-b"]); assert.equal(at(rail, "s-b").state, "blocked"); assert.equal(at(rail, "s-a").front, true);
  assert.equal(at(treeOf(two(), look()), "s-a").front, false, "its tab is");
});
test("three sub-agents with a state, then how many more", () => {
  const five = ["h1", "h2", "h3", "h4", "h5"].map((id, i) => helper(id, i === 4 ? "blocked" : "working")), w = two("working", { helpers: [helper("h0", "idle"), ...five] }), rows = treeOf(w, look());
  assert.deepEqual(keys(rows).slice(4), ["t-b2", "t-b2-h", "h-h1", "h-h2", "h-h5", "t-b2-m"], "the one that waits is one of them, under the last hour");
  assert.equal(at(rows, "t-b2-m").rest, 2); assert.equal(at(rows, "t-b2-m").state, "working"); assert.equal(at(rows, "t-b2").state, "working");
  assert.equal(treeOf(w, look({ open: { "t-b2-all": true } })).filter(row => row.kind === "helper").length, 5);
  assert.deepEqual(keys(treeOf(w, look({ open: { "t-b2": true } }))).slice(4, 7), ["t-b2", "t-b2-h", "h-h0"], "unfolded: the last hour, and those at rest");
});
test("a workflow: three at most, the one that waits among them, and three steps in at most", () => {
  const kids = [helper("w"), helper("w0", "working", "w"), helper("w0a", "working", "w0"), helper("w1", "working", "w"), helper("w2", "working", "w"), helper("w3", "working", "w"), helper("w4", "blocked", "w"), helper("w5", "working", "w")], w = two("working", { helpers: kids }), rows = treeOf(w, look());
  assert.deepEqual(rows.slice(6).map(row => [row.key, row.lv]), [["h-w", 2], ["h-w0", 3], ["h-w4", 3], ["t-b2-m", 2]]); assert.equal(at(rows, "t-b2-m").rest, 5); assert.equal(at(rows, "t-b2-m").state, "working");
  const all = treeOf(w, look({ open: { "t-b2-all": true } })); assert.equal(at(all, "h-w0a").lv, 3, "deeper stays there"); assert.equal(all.filter(row => row.kind === "helper").length, 8);
  const alone = treeOf(two("working", { helpers: kids.map((h, i) => i === 6 ? h : { ...h, status: "idle" }) }), look()); assert.equal(at(alone, "h-w4").lv, 2, "without its parent, it takes its place");
  assert.equal(at(treeOf(w, look({ helpers: "folded" })), "t-b2").state, "blocked"); assert.equal(at(treeOf(w, look({ helpers: "folded" })), "t-b2").hidden, 8);
  const calm = held(rows, two("working", { helpers: kids.map((h, i) => ({ ...h, status: i === 3 ? "blocked" : "working" })) })); assert.deepEqual(calm.map(row => [row.key, row.lv]), rows.map(row => [row.key, row.lv])); assert.equal(at(calm, "t-b2-m").state, "blocked", "it waits below, and says so");
});
test("folded, the tab says how many and what they need, by hand or by the option", () => {
  const w = two("working", { helpers: [helper("h1"), helper("h2", "blocked")] });
  for (const o of [{ open: { "t-b2": false } }, { helpers: "folded" }, { helpers: "current" }]) { const row = at(treeOf(w, look(o)), "t-b2"); assert.deepEqual([row.hidden, row.state, row.open], [2, "blocked", false]); }
  assert.equal(at(treeOf(w, look({ helpers: "folded", open: { "t-b2": true } })), "t-b2").hidden, 0);
});
test("an agent unfolded, by itself or by hand, shows one last hour before its sub-agents; folded, neither", () => {
  const one = helpers => world([space("a", [tab("a1", null, { active: true, agent: true, helpers })], { active: true })]);
  const hours = rows => rows.filter(row => row.kind === "hour").map(row => row.key);
  // By itself: a working sub-agent opens the tab — and its hour — a resting one closes both again.
  let rows = treeOf(one([]), look()); assert.deepEqual([keys(rows), at(rows, "t-a1").open, hours(rows)], [["s-a", "t-a1"], false, []], "no sub-agent yet: closed, no hour");
  rows = treeOf(one([helper("p"), helper("c", "working", "p")]), look());
  assert.deepEqual(keys(rows), ["s-a", "t-a1", "t-a1-h", "h-p", "h-c"], "spawned, nested: the hour first, once");
  assert.deepEqual([at(rows, "t-a1").open, hours(rows), at(rows, "h-c").lv], [true, ["t-a1-h"], 3]);
  rows = treeOf(one([helper("p", "idle"), helper("c", "idle", "p")]), look());
  assert.deepEqual([keys(rows), at(rows, "t-a1").open, hours(rows)], [["s-a", "t-a1"], false, []], "finished: closed again, no hour left behind");
  // By hand, before any spawn: the hour alone, then those at rest too; folded by hand: neither.
  const manual = { open: { "t-a1": true } };
  rows = treeOf(one([]), look(manual)); assert.deepEqual([keys(rows), at(rows, "t-a1").open], [["s-a", "t-a1", "t-a1-h"], true], "unfolded before the spawn: its hour alone");
  rows = treeOf(one([helper("p", "idle"), helper("c", "working", "p")]), look(manual));
  assert.deepEqual([keys(rows), hours(rows)], [["s-a", "t-a1", "t-a1-h", "h-p", "h-c"], ["t-a1-h"]], "unfolded by hand: every sub-agent, resting included");
  rows = treeOf(one([helper("p"), helper("c", "working", "p")]), look({ open: { "t-a1": false } }));
  assert.deepEqual([keys(rows), at(rows, "t-a1").open, at(rows, "t-a1").hidden, hours(rows)], [["s-a", "t-a1"], false, 2, []], "folded by hand: neither the hour nor the sub-agents, only the count");
  // “More”, unfolded by itself, is open too; the folded option is closed unless by hand.
  const four = ["1", "2", "3", "4"].map(id => helper(id));
  rows = treeOf(one(four), look({ open: { "t-a1-all": true } })); assert.deepEqual([keys(rows)[2], hours(rows), at(rows, "t-a1").open, rows.some(row => row.kind === "more")], ["t-a1-h", ["t-a1-h"], true, false]);
  rows = treeOf(one(four), look({ helpers: "folded" })); assert.deepEqual([hours(rows), at(rows, "t-a1").open, at(rows, "t-a1").hidden], [[], false, 4]);
  rows = treeOf(one(four), look({ helpers: "folded", open: { "t-a1": true } })); assert.deepEqual([at(rows, "t-a1-h")?.kind, at(rows, "t-a1").hidden], ["hour", 0], "by hand beats the option");
  // No agent, no hour — by itself or by hand; its sub-agents are still rows.
  const plain = helpers => world([space("a", [tab("a1", null, { active: true, helpers })], { active: true })]);
  rows = treeOf(plain([helper("p")]), look()); assert.deepEqual([keys(rows), hours(rows), at(rows, "t-a1").open], [["s-a", "t-a1", "h-p"], [], true]);
  rows = treeOf(plain([helper("p", "idle")]), look({ open: { "t-a1": true } })); assert.deepEqual([keys(rows), hours(rows)], [["s-a", "t-a1", "h-p"], []]);
});
test("under the pointer the hour stays or waits with its sub-agents; asked for, it answers at once", () => {
  const one = helpers => world([space("a", [tab("a1", null, { active: true, agent: true, helpers })], { active: true })]);
  const hours = rows => rows.filter(row => row.kind === "hour").length;
  // Spawned under the pointer: counted on the tab, no row comes or goes — the hour included.
  let rows = treeOf(one([]), look());
  let now = held(rows, one([helper("h1")]));
  assert.deepEqual([keys(now), at(now, "t-a1").open, at(now, "t-a1").hidden, hours(now)], [keys(rows), false, 1, 0], "by itself, the spawn waits below the pointer");
  assert.deepEqual(keys(treeOf(one([helper("h1")]), look())), ["s-a", "t-a1", "t-a1-h", "h-h1"], "and its hour comes with it when the pointer leaves");
  // Unfolded by hand before the spawn, the hour is already there and the spawn waits under it.
  rows = treeOf(one([]), look({ open: { "t-a1": true } }));
  now = held(rows, one([helper("h1")]), { open: { "t-a1": true } });
  assert.deepEqual([keys(now), at(now, "t-a1").hidden, hours(now)], [keys(rows), 1, 1], "the hour stays, the new sub-agent is only counted");
  now = held(now, one([helper("h1")]), { free: new Set(["t-a1"]), open: { "t-a1": true } });
  assert.deepEqual([keys(now), hours(now)], [["s-a", "t-a1", "t-a1-h", "h-h1"], 1], "asked for there: the sub-agent joins its hour, once");
  // Finished under the pointer: the helper and its hour keep their places, state updated.
  rows = treeOf(one([helper("h1")]), look());
  now = held(rows, one([helper("h1", "idle")]));
  assert.deepEqual([keys(now), hours(now), at(now, "h-h1").state], [keys(rows), 1, null]);
  // Asked for there: unfolding before any spawn, and folding what was open, both answer at once.
  rows = treeOf(one([]), look());
  now = held(rows, one([]), { free: new Set(["t-a1"]), open: { "t-a1": true } });
  assert.deepEqual([keys(now), at(now, "t-a1").open, hours(now)], [["s-a", "t-a1", "t-a1-h"], true, 1]);
  rows = treeOf(one([helper("h1")]), look());
  now = held(rows, one([helper("h1")]), { free: new Set(["t-a1"]), open: { "t-a1": false } });
  assert.deepEqual([keys(now), at(now, "t-a1").open, at(now, "t-a1").hidden, hours(now)], [["s-a", "t-a1"], false, 1, 0], "folded there: neither the hour nor the sub-agent stays, not even as a place");
});
test("under the pointer, the last sub-agent gone altogether leaves the chevron open on its hour; one press folds it", () => {
  const one = helpers => world([space("a", [tab("a1", null, { active: true, agent: true, helpers })], { active: true })]);
  // Opened by itself: a working sub-agent opened the tab and its hour.
  const rows = treeOf(one([helper("h1")]), look());
  assert.deepEqual([keys(rows), at(rows, "t-a1").open], [["s-a", "t-a1", "t-a1-h", "h-h1"], true]);
  // Gone altogether — not merely idle: the helper keeps its place, empty, and the hour stays.
  const now = held(rows, one([]));
  assert.deepEqual(keys(now), keys(rows), "steady: no row comes or goes");
  assert.equal(at(now, "h-h1")?.gone, true);
  assert.equal(now.some(row => row.kind === "hour"), true, "the hour that stays");
  assert.equal(at(now, "t-a1").open, true, "the chevron follows the hour that stays, not the sub-agents that are gone");
  // Idle is another thing: the sub-agent itself stays, whole.
  const resting = held(rows, one([helper("h1", "idle")]));
  assert.deepEqual([keys(resting), at(resting, "h-h1")?.gone, at(resting, "t-a1").open], [keys(rows), undefined, true]);
  // First press there (open with no sub-agent left: rows.js folds to “never touched”, asked for there): folds at once.
  const folded = held(now, one([]), { free: new Set(["t-a1"]), open: {} });
  assert.deepEqual([keys(folded), at(folded, "t-a1").open], [["s-a", "t-a1"], false]);
});
test("the main agent says working while a sub-agent works, even in sight; when it stops, it stops", () => {
  const atWork = world([space("a", [tab("a1", null, { active: true, agent: true, helpers: [helper("h1")] })], { active: true })]), rows = treeOf(atWork, look());
  assert.deepEqual(keys(rows), ["s-a", "t-a1", "t-a1-h", "h-h1"], "open by itself: the hour before the sub-agent");
  assert.deepEqual([at(rows, "t-a1").front, at(rows, "t-a1").tab.lead.status, at(rows, "t-a1").tab.own, at(rows, "t-a1").state, at(rows, "h-h1").state], [true, "idle", null, "working", "working"], "the selected parent is idle; its work is the visible sub-agent's");
  assert.equal(at(treeOf(two(null, { agent: true, helpers: [helper("h1")] }), look()), "t-b2").state, "working", "in another space too");
  const stopped = world([space("a", [tab("a1", null, { active: true, agent: true, helpers: [helper("h1", "idle")] })], { active: true })]);
  assert.equal(at(treeOf(stopped, look()), "t-a1").state, null, "stopped: nothing says working");
  assert.equal(at(treeOf(stopped, look({ open: { "t-a1": true } })), "t-a1").state, null, "unfolded and stopped: no state");
  assert.equal(at(held(rows, stopped), "t-a1").state, null, "under the pointer too");
  const nested = treeOf(two(null, { agent: true, helpers: [helper("mid", "idle"), helper("gc", "working", "mid"), helper("sib", "idle")] }), look({ open: { "t-b2": true } }));
  assert.deepEqual([at(nested, "t-b2").state, at(nested, "h-gc")?.state, at(nested, "h-mid")?.state], ["working", "working", null], "sole working grandchild under an idle intermediate, unfolded beside idle siblings");
});
test("that working does not move the others: blocked first, folded and a visible done or blocked as before", () => {
  assert.equal(at(treeOf(two("blocked", { helpers: [helper("h1")] }), look()), "t-b2").state, "blocked", "the main agent's own blocked outranks a working sub-agent");
  assert.equal(at(treeOf(two("done", { helpers: [helper("h1")] }), look()), "t-b2").state, "done", "and its own done does");
  for (const status of ["blocked", "done"]) { const rows = treeOf(two(null, { agent: true, helpers: [helper("h1", status)] }), look()); assert.deepEqual([at(rows, "t-b2").state, at(rows, "h-h1").state], [null, status], `a visible ${status} sub-agent is not doubled`); }
  const folded = treeOf(two(null, { agent: true, helpers: [helper("h1"), helper("h2", "blocked")] }), look({ helpers: "folded" }));
  assert.deepEqual([at(folded, "t-b2").hidden, at(folded, "t-b2").state], [2, "blocked"], "folded: the count stays, and the urgent hidden state still rises");
  const many = treeOf(two(null, { agent: true, helpers: ["1", "2", "3", "4"].map(id => helper(id)) }), look());
  assert.deepEqual(keys(many).slice(4), ["t-b2", "t-b2-h", "h-1", "h-2", "h-3", "t-b2-m"]);
  assert.deepEqual([at(many, "t-b2").state, at(many, "t-b2").hidden, at(many, "t-b2-m").rest, at(many, "t-b2-m").state], ["working", 0, 1, "working"], "past three: “more” still carries the rest, the main agent works");
});
test("a program in a hidden shell shows its tab and one row under it", () => {
  assert.deepEqual(keys(treeOf(two(null, { shell: { address: "t9", program: {}, since: null } }), look())).slice(3), ["s-b", "t-b2", "k-b2"]);
});
test("another computer: folded, it says the worst of what is there", () => {
  const w = world([space("a", [tab("a1", null, { active: true })], { active: true }), space("x", [tab("x1", "done")], { machine: "box" })], [{ name: "box", layout: "ready" }, { name: "far", layout: "unavailable" }]);
  const rows = treeOf(w, look()); assert.deepEqual(keys(rows), ["s-a", "t-a1", "m-box", "m-far"]); assert.equal(at(rows, "m-box").state, "done"); assert.equal(at(rows, "m-far").folds, false);
  const open = treeOf(w, look({ open: { "m-box": true } })); assert.deepEqual(open.slice(2).map(row => [row.key, row.lv]), [["m-box", 0], ["s-x", 1], ["t-x1", 2], ["m-far", 0]]); assert.equal(at(open, "m-box").state, null); assert.deepEqual(at(open, "t-x1").scope, ["m-box", "s-x"]);
});

test("while the pointer is there no row comes or goes: what changes shows above", () => {
  const rows = treeOf(two(), look()), now = held(rows, two("blocked"));
  assert.deepEqual(keys(now), keys(rows)); assert.equal(at(now, "s-b").state, "blocked");
  const busy = treeOf(two("working", { helpers: [helper("h1")] }), look()), rest = held(busy, two(null, { helpers: [helper("h1", "idle"), helper("h2")], agent: true }));
  assert.deepEqual(keys(rest), keys(busy)); assert.equal(at(rest, "h-h1").state, null); assert.deepEqual([at(rest, "t-b2").hidden, at(rest, "t-b2").state], [1, "working"], "the new one is only counted");
});
test("what is gone keeps its place, empty, until the pointer leaves", () => {
  const rows = treeOf(two("working", { helpers: [helper("h1"), helper("h2")] }), look()), now = held(rows, two("working", { helpers: [helper("h2")] }));
  assert.deepEqual(keys(now), keys(rows)); assert.equal(at(now, "h-h1").gone, true); assert.equal(at(now, "h-h1").state, null);
  const again = held(now, two()); assert.deepEqual(keys(again), keys(rows)); assert.equal(at(again, "h-h2").gone, true, "twice in a row too");
  const none = held(rows, world([two().spaces[0]])); assert.deepEqual(keys(none), keys(rows)); assert.equal(at(none, "s-b").gone, true);
});
test("what the person closes there goes at once, with what it held", () => {
  const w = two("working", { helpers: [helper("h1")] }), rows = treeOf(w, look()), left = world([w.spaces[0], { ...w.spaces[1], tabs: w.spaces[1].tabs.slice(0, 1) }]);
  assert.deepEqual(keys(held(rows, left, { dropped: new Set(["t-b2"]) })), ["s-a", "t-a1", "t-a2", "s-b"]);
  assert.deepEqual(keys(held(rows, world([w.spaces[0]]), { dropped: new Set(["s-b"]) })), ["s-a", "t-a1", "t-a2"]);
});
test("what they unfold answers at once, and nothing else moves", () => {
  const rows = treeOf(two(), look()), other = two("working"); other.spaces[0].tabs.push(tab("a3", "working"));
  assert.deepEqual(keys(held(rows, other, { free: new Set(["s-b"]), open: { "s-b": true } })), ["s-a", "t-a1", "t-a2", "s-b", "t-b1", "t-b2"], "a3 waits");
  const open = treeOf(two(), look({ open: { "s-b": true } })); assert.deepEqual(keys(held(open, two(), { free: new Set(["s-b"]), open: { "s-b": false } })), keys(rows));
  const more = two("working", { helpers: ["1", "2", "3", "4"].map(id => helper(id)) }), few = treeOf(more, look()); assert.deepEqual(keys(held(few, more, { free: new Set(["t-b2"]), open: { "t-b2-all": true } })).slice(5), ["t-b2-h", "h-1", "h-2", "h-3", "h-4"], "“more” unfolded: all of them, and its hour");
});
test("a new space or tab asked for comes in its place; another waits", () => {
  const rows = treeOf(two(), look()), w = two(); w.spaces.splice(1, 0, space("n", [tab("n1")]));
  assert.deepEqual(keys(held(rows, w)), keys(rows)); assert.deepEqual(keys(held(rows, w, { free: new Set([ANY]) })), ["s-a", "t-a1", "t-a2", "s-n", "s-b"]);
});
test("another space becomes the current one elsewhere: its own row takes the plate, none opens", () => {
  const rows = treeOf(two(), look()), w = two(); w.spaces[0].active = false; w.spaces[1].active = true;
  const now = held(rows, w); assert.deepEqual(keys(now), keys(rows)); assert.equal(at(now, "s-b").front, true); assert.equal(at(now, "s-b").open, false, "it says what is shown");
  assert.equal(now.filter(row => row.front).length, 1);
});
test("another order elsewhere waits too", () => {
  const rows = treeOf(two(), look()), w = two(); w.spaces.reverse(); assert.deepEqual(keys(held(rows, w)), keys(rows));
});
test("the active space stands as the current choice, unless something it hides speaks louder", () => {
  const rows = treeOf(two(), look()); assert.equal(at(rows, "s-a").state, "chosen"); assert.equal(at(rows, "s-b").state, null);
  assert.equal(at(treeOf(two(), look({ rail: true })), "s-a").state, "chosen", "in the rail too, where its row carries the plate");
  const hiding = two(); hiding.spaces[0].tabs[1] = tab("a2", "blocked");
  assert.equal(at(treeOf(hiding, look({ rail: true })), "s-a").state, "blocked", "in the rail its tabs are hidden, and a blocked one outranks the choice");
});
test("a space unfolded with nothing under it still stands apart from the next", () => {
  const w = world([space("a", [], { active: true }), space("b", [tab("b1")])]);
  assert.deepEqual(spaced(treeOf(w, look()), false).map(row => [row.key, row.gap]), [["s-a", 0], ["s-b", 12]]);
});
test("spaces stand apart when they show something", () => {
  const w = two("working"); w.spaces.push(space("c", [tab("c1")]), space("d", [tab("d1")]), space("x", [tab("x1")], { machine: "box" }));
  assert.deepEqual(spaced(treeOf(w, look({ open: { "m-box": true } })), false).map(row => [row.key, row.gap]), [["s-a", 0], ["t-a1", 0], ["t-a2", 0], ["s-b", 12], ["t-b2", 0], ["s-c", 12], ["s-d", 0], ["m-box", 6], ["s-x", 0]]);
});
test("the agents are gone through in the order they are shown", () => {
  const w = world([space("x", [tab("x1")], { machine: "box" }), space("a", [tab("a1"), tab("a2")])]); assert.deepEqual(agentOrder(w, ["t-x1", "t-a2", "t-a1"]), ["t-a1", "t-a2", "t-x1"]); assert.deepEqual(agentOrder(w, ["t-a2"]), ["t-a2"]);
});
test("a storm of changes under the pointer never moves a row", () => {
  let seed = 7; const dice = n => { seed = seed * 16807 % 2147483647; return seed % n; }, states = [null, "working", "blocked", "done"];
  const random = () => world(Array.from({ length: 1 + dice(6) }, (_, s) => space(`s${s}`, Array.from({ length: 1 + dice(5) }, (_, t) => tab(`s${s}t${t}`, states[dice(4)], { active: t === 0, helpers: Array.from({ length: dice(6) }, (_, h) => helper(`s${s}t${t}h${h}`, states[dice(4)] ?? "idle")), shell: dice(5) ? null : { address: "q", program: {}, since: null } })), { active: s === dice(3), machine: s > 3 ? "box" : null })));
  for (let run = 0; run < 60; run++) {
    const first = spaced(treeOf(random(), look()), false); let rows = first;
    for (let i = 0; i < 12; i++) { rows = held(rows, random()); assert.deepEqual(keys(rows), keys(first)); assert.equal(new Set(keys(rows)).size, rows.length); }
  }
});

test("an idle agent with a blocked descendant isn't idle; an unrelated split still is", async () => {
  const { worldOf } = await import("../mods/kanade-side/model.js");
  const w = worldOf({ spaces: [space("a", [tab("a1")])], panes: ["p", "q"].map(terminal => ({ terminal, tab: "a1", status: "idle" })),
    terminals: [{ address: "b", parent: "p", state: "finished" }, { address: "c", parent: "b", state: "live", status: "blocked" }], kids: [], shells: [] });
  assert.equal(at(treeOf(w, look()), "s-a").idle.count, 1);
  w.spaces[0].tabs[0].members.pop();
  assert.equal(at(treeOf(w, look()), "s-a").idle, undefined);
});
