// kanade-go: what is found, in which order, and what stays in place. Pure.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib-stubs.mjs";
const { SHOWN, blend, hitsOf, indexOf, lowerOf, parse, pattern, rank, steady, worth } = await import("../mods/kanade-go/match.js");

const all = steps => { let step = steps.next(), n = 0; while (!step.done) { step = steps.next(); n++; } return Object.assign(step.value, { steps: n }); };
const files = (paths, text, recent) => all(rank(indexOf(paths.join("\n")), parse(text).terms, 30, recent)).map(f => f.path);
const PATHS = ["README.md", "lib/list.js", "lib/row.js", "mods/kanade-go/main.js", "mods/kanade-go/match.js", "mods/kanade-side/main.js", "mods/kanade-side/model.js", "src/domain/Users.ts", "tests/lib-list.test.mjs"];

test("a query is words, and a line at its end", () => {
  assert.deepEqual(parse("  Go main.js:12 "), { terms: ["go", "main.js"], line: 12 });
  assert.deepEqual(parse("main.js:12:5"), { terms: ["main.js"], line: 12 });
  assert.deepEqual(parse("./a/b:"), { terms: ["a/b"], line: null }); assert.deepEqual(parse(" "), { terms: [], line: null });
});
test("the name first, then the folders, then letters in order", () => {
  assert.deepEqual(files(PATHS, "main"), ["mods/kanade-go/main.js", "mods/kanade-side/main.js", "src/domain/Users.ts"]);
  assert.deepEqual(files(PATHS, "side ma"), ["mods/kanade-side/main.js"], "every word, in any order");
  assert.equal(files(PATHS, "users")[0], "src/domain/Users.ts"); assert.equal(files(PATHS, "rdme")[0], "README.md"); assert.equal(files(PATHS, "kgm")[0], "mods/kanade-go/main.js");
  assert.deepEqual(files(PATHS, "kanade-go/ma"), ["mods/kanade-go/main.js", "mods/kanade-go/match.js"]);
  assert.deepEqual(files(PATHS, "main", new Set(["mods/kanade-side/main.js"]))[0], "mods/kanade-side/main.js", "among equals the one opened lately");
  assert.deepEqual(files(PATHS, "zzz"), []); assert.deepEqual(files([], "a"), []); assert.deepEqual(files(PATHS, ""), []);
});
test("letters far apart are no match", () => {
  assert.equal(worth("apps/planner-export/src/widget/lexer-export7513.tsx", 31, ["needle5"]), -1);
  assert.equal(worth("show the hour", 0, ["re"]), -1); assert.ok(worth("split right", 0, ["sr"]) > 0);
});
test("the same as looking at every path, whatever is typed", () => {
  const paths = Array.from({ length: 3000 }, (_, i) => `p${i % 7}/${["user", "cache", "Index", "été"][i % 4]}-${i.toString(36)}/f${(i * 7919) % 3000}.${i % 3 ? "ts" : "md"}`).sort();
  for (const text of ["e", "us 1", "f29", "ts", "dex/f", "été", "p3/user", "x9", "cmd"]) {
    const { terms } = parse(text), slow = paths.map(path => ({ path, v: worth(lowerOf(path), path.lastIndexOf("/") + 1, terms) })).filter(f => f.v >= 0).sort((a, b) => b.v - a.v || a.path.length - b.path.length || (a.path < b.path ? -1 : 1)).slice(0, 30);
    assert.deepEqual(files(paths, text), slow.map(f => f.path), text);
  }
});
test("it can be left between two steps", () => { assert.ok(all(rank(indexOf(Array.from({ length: 3000 }, (_, i) => `a${i}`).join("\n")), ["a"], 30)).steps >= 25); });
test("the letters found are those of the name", () => {
  assert.deepEqual(hitsOf("lib/list.js", 4, ["lib", "st"]), [2, 3]); assert.deepEqual(hitsOf("lib/list.js", 4, ["li", "lis"]), [0, 1, 2]);
  assert.equal(lowerOf("İA").length, 2);
});
test("lines come after the names that hold the words, before letters apart; each has its share", () => {
  const f = (key, v) => ({ key, v }), out = blend([f("own", 1200)], [f("best", 1400), f("folder", 600), f("apart", 300)], [f("line", 500)]);
  assert.deepEqual(out.map(r => r.key), ["best", "own", "folder", "line", "apart"]);
  const many = blend([], Array.from({ length: 30 }, (_, i) => f(`f${i}`, 1300)), Array.from({ length: 200 }, (_, i) => f(`l${i}`, 500)));
  assert.equal(many.length, SHOWN.files + SHOWN.lines); assert.equal(many[0].key, "f0");
});
test("what is chosen, or under the pointer, stays where it is while answers come in", () => {
  const rows = (...keys) => keys.map(key => ({ key })), keys = list => list.map(row => row.key).join("");
  assert.equal(keys(steady([], rows("a", "b"), [null, null])), "ab");
  assert.equal(keys(steady(["b", "d"], rows("a", "b", "c", "d"), ["b", null])), "bacd");
  assert.equal(keys(steady(["b", "d", "e"], rows("a", "b", "c", "d", "e"), ["b", "d"])), "bdace");
  assert.equal(keys(steady(["b", "d", "e"], rows("a", "d", "e"), ["b", "e"])), "dea", "what is gone goes");
});
test("a word is no pattern", () => { assert.equal(pattern("a.b"), "a.*[.].*b"); assert.equal(pattern("^\\"), "\\^.*\\\\"); });
