// kanade-quick: one shell for each tab whatever happens, and which window is open.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import "./lib-stubs.mjs";
const { Quick, machineOf, spaceOf, windows } = await import("../mods/kanade-quick/controller.js");

const LABEL = "kanade.quick";
/** A Herdr with a core that starts terminals, and lists them only at the next sleep(). */
function herdr(o = {}) {
  const h = { tab: "a1", late: [], runs: [], calls: [], notes: [], closed: [], writes: 0, kept: null, time: 0, n: 0, ready: true, answer: null,
    tabs: { a: ["a1", "a2"], "vps/b": ["vps/b1"] }, panes: [{ pane: "p1", terminal: "t1", tab: "a1", cwd: "/code/a" }, { pane: "p2", terminal: "t2", tab: "a1", cwd: "/code/a/src" }], terminals: [], ...o };
  const machine = id => machineOf(id), host = {
    spaces: () => Object.entries(h.tabs).map(([id, tabs]) => ({ id, machine: machine(id), folder: `/folder/${id}`, active: tabs.includes(h.tab), tabs: tabs.map(id => ({ id, active: id === h.tab })) })),
    panes: () => h.panes, terminals: () => h.terminals, focused: () => ({ pane: "p2" }), machines: () => [{ name: null, layout: h.ready ? "ready" : "loading" }, { name: "vps", layout: h.vps ?? "ready" }],
    hc: async args => {
      h.calls.push(args); if (h.answer) return h.answer;
      if (args[0] === "ls") return { code: 0, stderr: "", stdout: JSON.stringify({ terminals: [...h.terminals, ...h.late].filter(t => `${LABEL}=${t.labels?.[LABEL]}` === args[3]) }) };
      if (args[0] === "label") { delete h.terminals.find(t => t.address === args[1]).labels[LABEL]; return { code: 0, stdout: "", stderr: "" }; }
      const on = args.includes("--on") ? `${args.at(-1)}/` : "", address = `${on}t${10 + h.n++}`;
      h.late.push({ address, state: "live", created_ms: h.n, labels: { [LABEL]: args[args.indexOf("--label") + 1].split("=")[1] } });
      return { code: 0, stderr: "", stdout: JSON.stringify({ address }) };
    },
    sleep: async () => { h.terminals.push(...h.late.splice(0)); }, now: () => h.time, look: () => ({ head: 40, share: 0.7, width: 1100, height: 700 }),
    openOverlay: spec => { const id = `o${++h.n}`; h.last = { id, ...spec }; return id; }, closeOverlay: id => h.closed.push(id), notify: note => h.notes.push(note), shared: () => h.kept, setShared: (_key, value) => { h.kept = value; h.writes++; },
    run: (name, args) => { h.runs.push([name, args]); if (name === "terminal.kill") h.terminals = h.terminals.filter(t => t.address !== args.terminal); },
  };
  return Object.assign(h, { quick: new Quick(host) });
}
const started = h => h.calls.filter(args => args[0] === "run"), shown = h => h.kept.shells.map(s => [s.tab, s.terminal, s.shown]);
beforeEach(() => windows.clear());

test("opened, hidden, opened again: the same shell, in the folder of the pane in front", async () => {
  const h = herdr();
  await h.quick.toggle();
  assert.deepEqual(started(h), [["run", "--bg", "--no-parent", "--keep", "--json", "--label", "kanade.quick=a1", "--cwd", "/code/a/src"]]);
  assert.deepEqual(shown(h), [["a1", "t10", true]]); assert.equal(h.last.width, 0.7); assert.equal(h.last.layout.children[1].content.terminal, "t10");
  await h.quick.toggle(); assert.deepEqual(shown(h), [["a1", "t10", false]]); assert.equal(windows.size, 0);
  await h.quick.toggle(); assert.deepEqual(shown(h), [["a1", "t10", true]]); assert.equal(started(h).length, 1); assert.deepEqual(h.runs, []);
});
test("ten presses at once start one shell", async () => {
  const h = herdr(); await Promise.all(Array.from({ length: 10 }, () => h.quick.toggle()));
  assert.equal(started(h).length, 1); assert.equal(windows.size, 1);
});
test("one that the core has and Herdr doesn't list yet is taken back", async () => {
  const h = herdr(); h.late.push({ address: "t7", state: "live", labels: { [LABEL]: "a1" } });
  await h.quick.toggle(); assert.equal(started(h).length, 0); assert.deepEqual(shown(h), [["a1", "t7", true]]);
});
test("gone elsewhere meanwhile, it waits hidden; another tab hides the window", async () => {
  const h = herdr(), press = h.quick.toggle(); h.tab = "a2"; await press;
  assert.equal(windows.size, 0); assert.deepEqual(shown(h), [["a1", "t10", false]]);
  await h.quick.toggle(); assert.deepEqual(shown(h), [["a1", "t10", false], ["a2", "t11", true]]);
  h.tab = "a1"; h.quick.check(); assert.equal(windows.size, 0); assert.deepEqual(shown(h).map(s => s[2]), [false, false]);
});
test("its tab closed, it ends, but not at the first look nor while the tabs aren't known", async () => {
  const h = herdr(); await h.quick.toggle(); h.tabs.a = ["a2"]; h.tab = "a2";
  h.ready = false; h.quick.check(); h.time = 9000; h.quick.check(); assert.deepEqual(h.runs, []);
  h.ready = true; assert.equal(h.quick.check(), true); assert.deepEqual(h.runs, []); h.time += 1500; h.quick.check();
  assert.deepEqual(h.runs, [["terminal.kill", { terminal: "t10" }]]); assert.equal(h.quick.check(), false); assert.deepEqual(h.kept.shells, []);
});
test("a tab that comes back in time keeps its shell", async () => {
  const h = herdr(); await h.quick.toggle(); h.tabs.a = ["a2"]; h.quick.check(); h.time = 1000; h.tabs.a = ["a1", "a2"]; h.quick.check(); h.time = 9000; h.quick.check(); assert.deepEqual(h.runs, []);
});
test("given a pane it is a terminal like the others, and the tab gets a new one", async () => {
  const h = herdr(); await h.quick.toggle(); await h.quick.toggle(); h.panes.push({ pane: "p3", terminal: "t10", tab: "a2" });
  h.quick.check(); assert.deepEqual(h.kept.shells, []); h.time = 2000; h.quick.check(); assert.deepEqual(h.calls.at(-1), ["label", "t10", "kanade.quick="]); assert.deepEqual(h.runs, []);
  await h.quick.toggle(); assert.equal(started(h).length, 2);
});
test("on another machine, the shell is there; a machine that is away keeps its shells", async () => {
  const h = herdr({ tab: "vps/b1" }); await h.quick.toggle();
  assert.deepEqual(started(h)[0].slice(5), ["--label", "kanade.quick=b1", "--cwd", "/folder/vps/b", "--on", "vps"]); assert.deepEqual(shown(h), [["vps/b1", "vps/t10", true]]);
  h.vps = "loading"; h.tabs["vps/b"] = []; h.tab = "a1"; h.quick.check(); h.time = 9000; h.quick.check(); assert.deepEqual(h.runs, []);
});
test("what fails is said, and the next press tries again", async () => {
  const h = herdr({ answer: { code: 1, stdout: "", stderr: '{"error":{"message":"no such folder"}}' } }); await h.quick.toggle();
  assert.deepEqual(h.notes, [{ title: "The quick terminal couldn’t start", body: "no such folder", level: "error" }]);
  h.answer = null; await h.quick.toggle(); assert.equal(windows.size, 1);
  h.tab = "none"; h.notes = []; await h.quick.toggle(); assert.equal(h.notes[0].title, "The quick terminal needs a tab");
});
test("written only when it changed", async () => {
  const h = herdr(); h.quick.check(); assert.equal(h.writes, 0); await h.quick.toggle(); const { writes } = h; h.quick.check(); h.quick.check(); assert.equal(h.writes, writes);
});
test("a sub-agent: its window, its pane when it has one, or word that it ended", async () => {
  const h = herdr({ terminals: [{ address: "t5", state: "live", parent: "t1" }, { address: "t6", state: "finished" }] });
  await h.quick.toggle(); h.quick.peek("t5"); assert.deepEqual([...windows.values()].map(w => w.kind), ["peek"]); assert.deepEqual([h.last.width, h.last.height], [760, 420]);
  h.tab = "a2"; h.quick.check(); assert.equal(windows.size, 1, "not of a tab");
  h.quick.peek("t2"); assert.deepEqual(h.runs, [["pane.focus", { terminal: "t2" }]]); h.quick.peek("t6"); h.quick.peek(""); assert.equal(h.notes.length, 2);
});
test("the space of a sub-agent is its parent's", () => {
  const spaces = [{ id: "a", tabs: [{ id: "a1" }] }], panes = [{ terminal: "t1", tab: "a1" }], terminals = [{ address: "t2", parent: "t1" }, { address: "t3", parent: "t2" }, { address: "x", parent: "y" }, { address: "y", parent: "x" }];
  assert.equal(spaceOf("t3", { spaces, panes, terminals }).id, "a"); assert.equal(spaceOf("x", { spaces, panes, terminals }), null); assert.equal(spaceOf(null, { spaces, panes, terminals }), null);
});
