// Core records the history even without a visible column.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { host, makeCx, tick } from "./lib-stubs.mjs";

registerHooks({ resolve(name, context, next) {
  const to = next(name, context);
  if (name !== "herdr") return to;
  const source = `export * from ${JSON.stringify(to.url)}; const h = globalThis.kanadeHost;
    export const panes = () => h.panes ?? [], closeOverlay = () => {},
      agents = () => h.agents, terminals = () => h.terminals, themes = () => [], watchFolder = async () => [];`;
  return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
} });
const { default: Core } = await import("../mods/kanade-core/main.js");

test("terminal-only changes are recorded in render order even when both paints precede the callbacks", t => {
  const now = 10 * 36e5, core = new Core(), cx = makeCx();
  t.mock.method(Date, "now", () => now);
  host.checking = true; core.init(null, cx); host.checking = false;
  core.view.look = core.view.settle = () => {};
  host.agents = [{ address: "a", status: "idle", since: now - 60_000 }];
  host.terminals = [{ address: "a", state: "live" }, { address: "b", parent: "a", state: "finished" }];
  core.render(cx); tick(cx);
  host.terminals.push({ address: "c", parent: "b", state: "live", status: "working" });
  core.render(cx);
  Date.now.mock.mockImplementation(() => now + 800);
  host.terminals.pop();
  core.render(cx); tick(cx);
  const history = host.shared["kanade.stateHistory"];
  assert.deepEqual(history.helpers?.a, [[now, "working"], [now + 800, null]]);
  core.render(cx); tick(cx);
  assert.equal(host.shared["kanade.stateHistory"], history, "an unchanged snapshot doesn't write shared state");
});

test("a native worker waiting for Pi input is not recorded as working, even after Keep", t => {
  const now = 10 * 36e5, core = new Core(), cx = makeCx();
  t.mock.method(Date, "now", () => now);
  host.checking = true; core.init(null, cx); host.checking = false;
  core.view.look = core.view.settle = () => {};
  host.shared = { "kanade.kids": { v: 1, kids: [], blocked: [{ address: "b", root: "a", pid: 43, since: now - 800 }] } };
  host.agents = [{ address: "a", status: "idle", since: now - 60_000 }];
  host.panes = [{ terminal: "a" }];
  host.terminals = [{ address: "a", state: "live" }, { address: "b", parent: "a", state: "live", status: "working", foreground: { pid: 43 } }];
  core.render(cx); tick(cx);
  assert.equal(host.shared["kanade.stateHistory"].helpers?.a, undefined);
  host.panes.push({ terminal: "b" });
  host.agents.push({ address: "b", status: "working", since: now - 60_000 });
  core.render(cx); tick(cx);
  assert.deepEqual(host.shared["kanade.stateHistory"].agents.b, [[now - 800, "blocked"]]);
});

test("keeping a terminal in its own pane ends its former parent's helper run", t => {
  const start = 10 * 36e5, core = new Core(), cx = makeCx();
  t.mock.method(Date, "now", () => start);
  host.checking = true; core.init(null, cx); host.checking = false;
  core.view.look = core.view.settle = () => {};
  host.shared = {};
  host.agents = [{ address: "a", status: "idle", since: start - 60_000 }];
  host.panes = [{ terminal: "a" }];
  host.terminals = [{ address: "c", parent: "b", state: "live", status: "working" },
    { address: "b", parent: "a", state: "finished" }, { address: "a", state: "live" }];
  core.render(cx); tick(cx);
  assert.deepEqual(host.shared["kanade.stateHistory"].helpers.a, [[start, "working"]]);
  Date.now.mock.mockImplementation(() => start + 800);
  host.panes.push({ terminal: "c" });
  host.agents.push({ address: "c", status: "working", since: start });
  host.terminals.push({ address: "d", parent: "c", state: "live", status: "working" });
  core.render(cx); tick(cx);
  assert.deepEqual(host.shared["kanade.stateHistory"].helpers, {
    a: [[start, "working"], [start + 800, null]], c: [[start + 800, "working"]],
  });
  // C stays in its pane after the agent exits; D still belongs there.
  Date.now.mock.mockImplementation(() => start + 1600);
  host.agents.pop();
  host.terminals[0].status = null;
  core.render(cx); tick(cx);
  assert.deepEqual(host.shared["kanade.stateHistory"].helpers.a, [[start, "working"], [start + 800, null]]);
});
