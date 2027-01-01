// lib/sessions.js: the panel's scope helpers. "space" (the default here, unlike Kumi's
// "repository") lists only the shown space's folders, "repository" also the repos those
// folders are in, "all" every session on the machine. Pure here; the page is in
// sessions-page.test.mjs, the reading through listSessions in lib-sessions.test.mjs.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import "./lib-stubs.mjs"; // sets globalThis.kanadeHost for the stub below

const HERDR = `const h = globalThis.kanadeHost;
export const exec = async () => ({ code: 0, stdout: "", stderr: "" }), home = () => "/home/me", appHome = () => "/app", settings = () => ({}), window = () => ({ platform: "linux" }), readTextFile = async () => null;
export const agents = () => [], terminals = () => [], hc = async () => ({ stdout: "" }), setShared = (k, v) => { h.shared[k] = v; };`;
const url = `data:text/javascript,${encodeURIComponent(HERDR)}`;
registerHooks({ resolve: (name, context, next) => name === "herdr" && /\/lib\/(repo|sessions)\.js/.test(context.parentURL ?? "") ? { url, shortCircuit: true } : next(name, context) });
const S = await import("../lib/sessions.js");
const { SCOPES, SCOPE_LABELS, scopeOf, sameFolders, scopedRoots, topKey, unaskedTops, settleTops } = S;
const topsOf = (pairs, on = null) => new Map(pairs.map(([f, t]) => [topKey(on, f), t]));

test("the scopes in panel order, labelled as the panel shows them", () => {
  assert.deepEqual(SCOPES, ["space", "repository", "all"]);
  assert.deepEqual(SCOPE_LABELS, [["space", "Space"], ["repository", "Repository"], ["all", "All"]]);
});

test("scopeOf: space is the default, repository and all are explicit, anything else is space", () => {
  for (const bad of [undefined, null, "", "bogus", "Repository", 0, {}]) assert.equal(scopeOf(bad), "space", String(bad));
  assert.equal(scopeOf("space"), "space"); assert.equal(scopeOf("repository"), "repository"); assert.equal(scopeOf("all"), "all");
});

test("scopedRoots: space is strict even with a top known, repository dedupes widened roots, all is null", () => {
  const folders = ["/repo/sub"], tops = topsOf([["/repo/sub", "/repo"]]);
  assert.equal(scopedRoots("all", folders, tops), null);
  assert.deepEqual(scopedRoots("space", folders, tops), ["/repo/sub"], "no repo widening, whatever git answered");
  assert.deepEqual(scopedRoots("repository", folders, tops), ["/repo/sub", "/repo"]);
  assert.deepEqual(scopedRoots("repository", folders, new Map()), ["/repo/sub"], "before git answers, the folder itself");
  assert.deepEqual(scopedRoots("repository", ["/repo", "/repo/sub"], tops), ["/repo", "/repo/sub"]);
  assert.deepEqual(scopedRoots("repository", folders, topsOf([["/repo/sub", ""]])), ["/repo/sub"], "sure: no repository");
  assert.deepEqual(scopedRoots("bogus", folders, tops), ["/repo/sub"], "an unknown scope is space");
});

test("scopedRoots: no folders is empty, never everything, under space and repository", () => {
  const tops = topsOf([["/old/sub", "/old"]]);
  assert.deepEqual(scopedRoots("space", [], tops), []);
  assert.deepEqual(scopedRoots("repository", [], tops), []);
  assert.deepEqual(scopedRoots("space", null, tops), []);
  assert.equal(scopedRoots("all", [], tops), null);
});

test("scopedRoots: a top is that machine's only, and a stale top of a folder not shown never widens", () => {
  const remote = topsOf([["/repo/sub", "/repo"]], "vps");
  assert.deepEqual(scopedRoots("repository", ["/repo/sub"], remote), ["/repo/sub"], "vps's answer does not widen the local list");
  assert.deepEqual(scopedRoots("repository", ["/repo/sub"], remote, "vps"), ["/repo/sub", "/repo"]);
  assert.deepEqual(scopedRoots("repository", ["/repo/other"], topsOf([["/repo/sub", "/repo"]])), ["/repo/other"]);
});

test("sameFolders compares folders structurally, not by their joined string", () => {
  assert.equal(sameFolders([], []), true);
  assert.equal(sameFolders(["/a,b", "/c"], ["/a,b", "/c"]), true);
  assert.equal(sameFolders(["/a,b", "/c"], ["/a", "b,/c"]), false, "a join with commas would conflate these");
  assert.equal(sameFolders([], [""]), false);
  assert.equal(sameFolders(["/a"], ["/a", "/b"]), false);
  assert.equal(sameFolders(["/b", "/a"], ["/a", "/b"]), false, "order is part of the folders");
  assert.equal(sameFolders(null, []), true); assert.equal(sameFolders(["/a"], null), false);
});

const deferred = () => { let resolve, reject; const promise = new Promise((res, rej) => { resolve = res; reject = rej; }); return { promise, resolve, reject }; };
const tick = () => new Promise(ok => setImmediate(ok));

test("tops in flight are separate from answers: A to B to A widens the space shown again", async () => {
  const a = ["/repo/sub", "/repo/z-other"], b = ["/elsewhere/x", "/repo/sub"];
  const gates = new Map([...a, ...b].map(f => [f, deferred()]));
  const tops = new Map(), pending = new Set(), seen = [];
  let current = a;
  const onSettled = () => seen.push(scopedRoots("repository", current, tops));
  const askedA = unaskedTops(tops, pending, a);
  assert.deepEqual(askedA, a); assert.equal(tops.size, 0, "pending is not a resolved root"); assert.deepEqual([...pending].sort(), [...a].map(f => topKey(null, f)).sort());
  const settlingA = settleTops(tops, pending, askedA, f => gates.get(f).promise, onSettled);
  current = b;
  const askedB = unaskedTops(tops, pending, b);
  assert.deepEqual(askedB, ["/elsewhere/x"], "the shared folder is already being asked, not asked again");
  const settlingB = settleTops(tops, pending, askedB, f => gates.get(f).promise, onSettled);
  current = a;
  gates.get("/repo/sub").resolve("/repo"); await tick(); await tick();
  assert.deepEqual(seen.at(-1), ["/repo/sub", "/repo", "/repo/z-other"], "the answer rescopes what is current now, not a stale snapshot");
  assert.equal(pending.has(topKey(null, "/repo/sub")), false);
  assert.equal(pending.has(topKey(null, "/repo/z-other")), true, "the rest is still in flight");
  gates.get("/repo/z-other").resolve("/repo"); gates.get("/elsewhere/x").resolve("/elsewhere/x");
  await Promise.all([settlingA, settlingB]);
  assert.equal(pending.size, 0);
  assert.deepEqual(unaskedTops(tops, pending, a), [], "a resolved folder is not asked again");
  assert.deepEqual(scopedRoots("repository", a, tops), ["/repo/sub", "/repo", "/repo/z-other"]);
});

test("an answer that cannot be had settles as the folder alone, and is not asked again", async () => {
  const tops = new Map(), pending = new Set();
  await settleTops(tops, pending, unaskedTops(tops, pending, ["/gone", "/shy", "/away"]), async f => {
    if (f === "/gone") throw new Error("no such folder");
    if (f === "/shy") return undefined; // topOf unsure: machine away, timed out
    return ""; // sure: no repository there
  }, null);
  assert.equal(pending.size, 0);
  assert.deepEqual(scopedRoots("repository", ["/gone", "/shy", "/away"], tops), ["/gone", "/shy", "/away"]);
  assert.deepEqual(unaskedTops(tops, pending, ["/gone", "/shy", "/away"]), [], "no retry loop for an unanswered folder");
});

test("tops are asked per machine: the same folder on two machines is two questions", async () => {
  const tops = new Map(), pending = new Set(), asked = [];
  const lookup = async (f, on) => { asked.push([f, on]); return on === "vps" ? "/repo" : "/local-repo"; };
  await settleTops(tops, pending, unaskedTops(tops, pending, ["/repo/sub"], "vps"), lookup, null, "vps");
  const localAsked = unaskedTops(tops, pending, ["/repo/sub"]);
  assert.deepEqual(localAsked, ["/repo/sub"], "local still unasked");
  await settleTops(tops, pending, localAsked, lookup, null);
  assert.deepEqual(asked, [["/repo/sub", "vps"], ["/repo/sub", null]]);
  assert.deepEqual(scopedRoots("repository", ["/repo/sub"], tops), ["/repo/sub", "/local-repo"]);
  assert.deepEqual(scopedRoots("repository", ["/repo/sub"], tops, "vps"), ["/repo/sub", "/repo"]);
});
