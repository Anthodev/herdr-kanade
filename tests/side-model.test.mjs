// kanade-side: what the column makes of Herdr's lists. Pure.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import "./lib-stubs.mjs";
const { Clock, inOrder, inTree, leadOf, movedTo, settleIcons, shellsOf, telling, worldOf } = await import("../mods/kanade-side/model.js");
const { SPACE_ICONS } = await import("../lib/icon.js");

const program = (key, more = {}) => ({ key, name: key, icon: null, tint: true, tile: null, color: null, shell: false, agent: false, ...more });
const PI = program("pi", { name: "Pi", agent: true }), SH = program("shell", { name: "zsh", shell: true }), DEV = program("pnpm");
const tab = (id, more = {}) => ({ id, index: 1, name: "1", named: false, active: true, status: null, panes: 1, ...more });
const space = (id, tabs, more = {}) => ({ id, index: 1, name: id, named: true, folder: `/code/${id}`, machine: null, branch: null, active: false, status: null, tabs, ...more });
const pane = (terminal, at, more = {}) => ({ pane: `p${terminal}`, terminal, tab: at, title: terminal, name: null, cwd: "/code/a", branch: "main", status: null, program: SH, focused: false, ...more });
const term = (address, more = {}) => ({ address, parent: null, state: "live", status: null, program: SH, created_ms: 100, status_ms: null, name: null, template: null, title: "", ...more });
const world = (o = {}) => worldOf({ spaces: [space("a", [tab("a1")])], panes: [pane("t1", "a1", { program: PI, status: "working" })], agents: [{ address: "t1", since: 50 }], terminals: [term("t1", { program: PI, status: "working" })], kids: [], shells: [], machines: [{ name: null, layout: "ready" }], clock: new Clock(), now: 1000, ...o });
const kid = (id, root, more = {}) => ({ id, root, parent: root, name: "Scout", type: null, status: "working", since: 5, program: "pi", can: ["read"], source: {}, ...more });

test("a tab is called after who needs someone most, unless it was named", () => {
  const panes = [pane("t1", "a1"), pane("t2", "a1", { program: PI, status: "working", title: "✳ Split the store" }), pane("t3", "a1", { program: PI, status: "blocked", title: "Migrate" })];
  const [a1] = world({ panes }).spaces[0].tabs;
  assert.equal(a1.label, "Migrate"); assert.equal(a1.own, "blocked"); assert.equal(a1.lead.address, "t3");
  assert.equal(world({ panes: panes.slice(0, 2) }).spaces[0].tabs[0].label, "Split the store");
  assert.equal(world({ panes, spaces: [space("a", [tab("a1", { named: true, name: "Mine" })])] }).spaces[0].tabs[0].label, "Mine");
  assert.equal(world({ panes, spaces: [space("a", [tab("a1", { named: true, name: "2 · code" })])] }).spaces[0].tabs[0].label, "Migrate", "a number isn't a name");
  assert.equal(leadOf([]), null);
});
test("a title that says nothing gives way to the program", () => {
  for (const title of ["", "t1", "Pi", "pi", "~/code/a", "/srv", "me@host", null]) assert.equal(telling(title, "t1", PI), "", String(title));
  assert.equal(telling("⠋ Fix [it]", "t1", PI), "Fix [it]");
});
test("sub-agents live in the tab of the pane they come from, however deep, with a terminal or without", () => {
  const terminals = [term("t1", { program: PI }), term("t2", { parent: "t1", program: PI, status: "working", name: "Look" }), term("t3", { parent: "t2", program: PI, status: "blocked" }), term("t4", { parent: "t1", state: "finished", status: "done" }), term("t9", { parent: "gone", status: "working" })];
  const [a1] = world({ terminals, kids: [kid("k1", "t1"), kid("k2", "t3")] }).spaces[0].tabs;
  assert.deepEqual(a1.helpers.map(h => [h.id, h.name, h.address]), [["t2", "Look", "t2"], ["t3", "Pi", "t3"], ["k2", "Scout", null], ["k1", "Scout", null]]);
  assert.equal(a1.own, "working"); assert.equal(a1.all, "blocked"); assert.equal(a1.helpers[3].program, PI, "the icon of its program");
});
const flow = () => [kid("w", "t1", { name: "Vérifier la migration", type: "workflow" }), ...["Relire le schéma", "Écrire l’essai", "Chercher les appels", "Mesurer", "Comparer", "Résumer"].map((name, i) => kid(`w${i}`, "t1", { name, parent: "w", type: "reviewer", status: i === 4 ? "blocked" : "working" })), kid("w0a", "t1", { name: "Lire un fichier", parent: "w0", can: [] })];
test("those without a terminal keep their tree: each stands right before those it started", () => {
  const [a1] = world({ kids: flow() }).spaces[0].tabs;
  assert.deepEqual(a1.helpers.map(h => [h.id, h.parent]), [["w", null], ["w0", "w"], ["w0a", "w0"], ["w1", "w"], ["w2", "w"], ["w3", "w"], ["w4", "w"], ["w5", "w"]]);
  assert.equal(a1.all, "blocked"); assert.equal(a1.helpers[0].name, "Vérifier la migration");
  assert.deepEqual(inTree([{ id: "a", parent: "b" }, { id: "b", parent: "a" }, { id: "c", parent: "t1" }]).map(h => [h.id, h.parent]), [["c", null], ["a", null], ["b", null]], "a loop loses none");
});
test("a kid whose program nobody runs has its agent's icon, never a shell's", () => {
  const of = program => world({ terminals: [term("t1", { program })], kids: [kid("k", "t1", { program: "other" })] }).spaces[0].tabs[0].helpers[0].program;
  assert.equal(of(PI), PI); assert.equal(of(SH), null);
});
test("one that was given a pane is a tab like the others", () => {
  const spaces = [space("a", [tab("a1"), tab("a2", { active: false })])], terminals = [term("t1", { program: PI }), term("t2", { parent: "t1", program: PI })];
  assert.deepEqual(world({ spaces, terminals, panes: [pane("t1", "a1"), pane("t2", "a2")] }).spaces[0].tabs.map(t => t.helpers.length), [0, 0]);
});
test("on another computer, addresses and parents have its name", () => {
  const terminals = [term("box/t1", { program: PI }), term("box/t2", { parent: "box/t1", program: PI, status: "done" })], w = world({ spaces: [space("box/a", [tab("box/a1")], { machine: "box" })], panes: [pane("box/t1", "box/a1")], terminals, machines: [{ name: null, layout: "ready" }, { name: "box", layout: "ready" }] });
  assert.equal(w.spaces[0].tabs[0].all, "done"); assert.deepEqual(w.machines, [{ name: "box", layout: "ready" }]);
});
test("a hidden shell speaks only while a program runs in it, and is no sub-agent", () => {
  const shells = shellsOf({ v: 1, shells: [{ tab: "a1", terminal: "t5", shown: false }] }), at = (program, shells_ = shells) => world({ terminals: [term("t1", { program: PI }), term("t5", { parent: "t1", program })], shells: shells_ }).spaces[0].tabs[0];
  assert.equal(at(SH).shell, null); assert.equal(at(DEV).shell.program, DEV); assert.equal(at(DEV).helpers.length, 0);
  assert.equal(at(DEV, [{ ...shells[0], shown: true }]).shell, null, "it is on screen");
  for (const raw of [null, {}, { v: 1, shells: "x" }, { v: 1, shells: [{ tab: 3 }, null] }, { v: 2, shells }]) assert.deepEqual(shellsOf(raw), []);
});
test("a hidden shell given a pane is a tab like the others, and an address isn't its name", () => {
  const spaces = [space("a", [tab("a1"), tab("a2", { named: true, name: "t5" })])], o = { spaces, panes: [pane("t1", "a1"), pane("t5", "a2", { program: DEV })], terminals: [term("t1"), term("t5", { program: DEV })], shells: shellsOf({ v: 1, shells: [{ tab: "a1", terminal: "t5", shown: false }] }) };
  const [a1, a2] = world(o).spaces[0].tabs; assert.equal(a1.shell, null); assert.equal(a2.label, "pnpm"); assert.equal(a2.named, false);
});
test("what Herdr doesn't date is dated from when it was seen to change", () => {
  const clock = new Clock();
  assert.equal(clock.since("t2", "working", 1000, 400), 400); assert.equal(clock.since("t2", "working", 2000, 400), 400); assert.equal(clock.since("t2", "done", 3000, 400), 3000); assert.equal(clock.since("t3", "idle", 9), 9);
});
test("each space gets an icon once, and keeps it", () => {
  const one = settleIcons(null, ["a", "b"]); assert.deepEqual(one, { a: SPACE_ICONS[0], b: SPACE_ICONS[1] });
  assert.equal(settleIcons(one, ["b"]), one, "nothing new: nothing to write"); assert.deepEqual(settleIcons(one, ["b", "c"]), { ...one, c: SPACE_ICONS[0] });
  assert.equal(settleIcons({ a: "not-an-icon" }, ["a"]).a, SPACE_ICONS[0]);
});
test("the space icons are every shipped name, the first 24 as before", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const shipped = readFileSync(join(root, "scripts/icons.txt"), "utf8").split("\n").filter(line => line.trim() && !line.startsWith("#")).map(line => line.split("=")[0].trim());
  const first = ["house", "lamp", "map", "flame", "pickaxe", "bird", "route", "vault", "feather", "mountain", "leaf", "telescope", "coffee", "headphones", "camera", "rocket", "compass", "tent", "fish", "cat", "package", "ship", "puzzle", "sprout"];
  assert.deepEqual([...SPACE_ICONS].slice(0, 24), first, "the first 24 keep their place");
  assert.deepEqual([...SPACE_ICONS], [...first, ...shipped.filter(name => !first.includes(name))], "every shipped name, aliases included, once");
  assert.equal(new Set(SPACE_ICONS).size, SPACE_ICONS.length);
  for (const name of SPACE_ICONS) assert.ok(existsSync(join(root, "mods/kanade-core/icons/lucide", `${name}.svg`)), name);
  const kept = { a: "circle-alert", b: "terminal" };
  assert.equal(settleIcons(kept, ["a", "b"]), kept, "a saved new icon, alias included, is kept");
  assert.deepEqual(settleIcons({ a: "circle-alert" }, ["a", "b"]), { a: "circle-alert", b: SPACE_ICONS[0] });
  const ids = Array.from({ length: 30 }, (_, i) => `s${i}`), many = settleIcons(null, ids);
  assert.deepEqual(ids.map(id => many[id]), [...SPACE_ICONS].slice(0, 30), "allocation goes on past the first 24");
  assert.equal(new Set(ids.map(id => many[id])).size, 30);
});
test("an order asked for moves only its own", () => {
  assert.deepEqual(inOrder([{ id: "a" }, { id: "x" }, { id: "b" }], ["b", "a"]).map(s => s.id), ["b", "x", "a"]); assert.deepEqual(inOrder([{ id: "a" }], ["gone", "a"]).map(s => s.id), ["a"]);
  assert.deepEqual(movedTo(["a", "b", "c"], "a", "c", true), ["b", "c", "a"]); assert.deepEqual(movedTo(["a", "b", "c"], "c", "a", false), ["c", "a", "b"]); assert.deepEqual(movedTo(["a", "b"], "a", "z", true), ["a", "b"]);
});

test("live descendants keep the nearest surviving helper and pane across finished links, in any order", async () => {
  const { helpersOf, paneState } = await import("../mods/kanade-pane/facts.js");
  for (const status of ["error", "needs_attention", "blocked"]) {
    const terminals = [term("c", { parent: "b", status }), term("b", { parent: "a", state: "exited" }),
      term("a", { parent: "t1", status: "idle" }), term("d", { parent: "e", status: "working" }), term("e", { parent: "t1", state: "finished" })];
    const [tab] = world({ terminals }).spaces[0].tabs;
    assert.deepEqual(tab.helpers.map(h => [h.id, h.parent, h.status]), [["a", null, "idle"], ["c", "a", "blocked"], ["d", null, "working"]]);
    assert.equal(tab.all, "blocked");
    assert.deepEqual(helpersOf("t1", terminals, [], new Set(["t1"])).map(h => h.id), ["a", "d"]);
    const root = pane("t1", "a1", { status: "idle" });
    assert.equal(paneState(root, terminals, [], [root]), "blocked");
    assert.equal(paneState(root, terminals, [], [root, pane("a", "a2")]), "working", "a detached pane owns its branch");
  }
});

test("Pi attention overrides one native row and its time in the tab, pane head and menu", async () => {
  const { kidSnapshot } = await import("../lib/kids.js");
  const { helpersOf, paneState } = await import("../mods/kanade-pane/facts.js");
  const root = pane("t1", "a1", { status: "idle" }), kept = pane("t2", "a2", { status: "working" });
  const worker = term("t2", { parent: "t1", status: "working", foreground: { pid: 43 }, status_ms: 10 });
  const terminals = [term("t1"), worker];
  const raw = { v: 1, kids: [], blocked: [{ address: "t2", root: "t1", pid: 43, created: 100, since: 500 }] };
  const snapshot = kidSnapshot(terminals, raw);
  const [first] = world({ panes: [root], ...snapshot }).spaces[0].tabs;
  const details = list => list.map(h => [h.id, h.status, h.since, h.kid]);
  assert.deepEqual(details(first.helpers), [["t2", "blocked", 500, null]]);
  assert.equal(first.all, "blocked");
  assert.deepEqual(details(helpersOf("t1", snapshot.terminals, snapshot.kids, new Set(["t1"]))), details(first.helpers));
  assert.equal(paneState(root, snapshot.terminals, snapshot.kids, [root]), "blocked");
  const [a, b] = world({ spaces: [space("a", [tab("a1"), tab("a2")])], panes: [root, kept], ...snapshot }).spaces[0].tabs;
  assert.deepEqual([a.helpers.length, a.all, b.helpers.length, b.own, b.lead.since], [0, null, 0, "blocked", 500]);
  assert.equal(paneState(kept, snapshot.terminals, snapshot.kids, [root, kept]), "blocked");
  assert.equal(worker.status, "working", "the native snapshot is immutable");
  for (const list of [[worker], [term("t1"), { ...worker, foreground: { pid: 99 } }], [term("t1"), { ...worker, created_ms: 900 }]]) {
    assert.equal(kidSnapshot(list, raw).blocked.size, 0, "no stale or reused terminal");
  }
});

test("a deep tree reads each terminal link once and ignores disconnected cycles", () => {
  let reads = 0;
  const chain = Array.from({ length: 12000 }, (_, i) => {
    const node = term("c" + i, { status: "working" });
    Object.defineProperty(node, "parent", { get() { ++reads; return i ? "c" + (i - 1) : "t1"; } });
    return node;
  });
  const [tab] = world({ terminals: [...chain.reverse(), term("x", { parent: "y" }), term("y", { parent: "x" })] }).spaces[0].tabs;
  assert.equal(tab.helpers.length, chain.length);
  assert.equal(tab.helpers.at(-1).id, "c11999");
  assert.ok(reads <= chain.length, String(reads));
});
