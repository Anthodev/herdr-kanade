// layouts/herdr-kanade.json, and what kanade-core makes of it.
//   KANADE_WRITE=1 node --test tests/layout.test.mjs   writes it again from mods/kanade-core/base.js, and the themes there
import "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url)), read = path => readFileSync(root + path, "utf8");
const { LAYOUT, STACKS, baseLayout, find, nodes } = await import("../mods/kanade-core/base.js");
const { compose, sameLayout, undock } = await import("../mods/kanade-core/compose.js");
const { print } = await import("../mods/kanade-core/install.js");
const { OPTIONS, layoutOptionsOf } = await import("../lib/options.js");
const { MODS } = await import("../lib/mods.js");
const file = `layouts/${LAYOUT}.json`, themes = ["kanade-mocha.json", "kanade-dark.json"];

if (process.env.KANADE_WRITE) {
  writeFileSync(root + file, print(baseLayout()));
  for (const name of themes) writeFileSync(`${root}mods/kanade-core/themes/${name}`, read(`themes/${name}`));
}

test("the layout and the themes in kanade-core are those of the repository", () => {
  assert.equal(read(file), print(baseLayout()), "KANADE_WRITE=1 node --test tests/layout.test.mjs");
  for (const name of themes) assert.equal(read(`mods/kanade-core/themes/${name}`), read(`themes/${name}`), name);
});
test("its options are the table of lib/options.js, with what each sets", () => {
  const { options } = JSON.parse(read(file));
  assert.deepEqual(options, JSON.parse(JSON.stringify(layoutOptionsOf()))); assert.deepEqual(Object.keys(options), Object.keys(OPTIONS));
  const tree = baseLayout(), set = Object.values(options).flatMap(o => Object.values(o.set ?? {}));
  assert.ok(set.length >= 5);
  for (const patch of set) for (const [id, fields] of Object.entries(patch)) {
    assert.ok(find(tree, id), id);
    // Herdr would then refuse layout.resize on it.
    if (id === "sidebar" || id === "right") assert.equal(fields.size, undefined);
  }
  assert.deepEqual(options.pane_gaps.set["0"].main.content.pane, { gap: 0, corners: null, border: { width: 1, color: "border" } });
  for (const { kind, choices, default: def } of Object.values(options)) if (kind === "choice") { assert.ok(choices.length >= 2 && choices.length <= 6); assert.ok(choices.some(c => c.value === def)); }
});
test("every node has its own id, every mod is there, and nothing hides a mod without a view", () => {
  const tree = baseLayout(), all = [...nodes(tree)], ids = all.map(n => n.id);
  assert.ok(ids.every(Boolean)); assert.equal(new Set(ids).size, ids.length);
  const mods = new Set([tree.toast, tree.terminal_menu, find(tree, "main").content.pane.header.content.mod, ...all.map(n => n.content?.mod).filter(Boolean)]);
  for (const mod of mods) assert.ok(existsSync(`${root}mods/${mod}/main.js`), mod);
  const work = find(tree, "work"), unseen = all.filter(n => n.size?.px === 0);
  assert.equal(unseen.length, 6); assert.equal(work.gap, undefined); assert.ok(!work.hidden && !tree.hidden);
  for (const node of unseen) assert.ok(work.children.includes(node), node.id);
  for (const { blocks } of Object.values(MODS)) for (const id of blocks) assert.ok(find(tree, id), id);
  assert.ok(find(tree, "right-lower").hidden); assert.deepEqual(find(tree, STACKS.lower).children, []);
});

const all = ["files", "sessions"], there = [...new Set([...nodes(baseLayout())].map(n => n.content?.mod).filter(Boolean)), "guest"];
const made = (o = {}) => compose(baseLayout(), { theme: "kanade-mocha", themes: ["graphite", "kanade-mocha", "kanade-dark"], fonts: { ui_font: "Geist", font: "JetBrains Mono" }, off: [], right: all, there, lower: [], active: {}, now: null, ...o });
const pages = (tree, half) => find(tree, STACKS[half]).children.map(c => c.id);

test("the theme: at the root, Herdr's own until ours is known, the same name written otherwise when it is asked again", () => {
  assert.equal(made().theme, "kanade-mocha"); assert.equal(made({ themes: ["graphite"] }).theme, "graphite"); assert.equal(made({ theme: "gone" }).theme, "kanade-mocha");
  const now = made({ theme: "kanade-dark" }); assert.equal(made({ theme: "kanade-dark", now }).theme, "kanade-dark");
  const again = made({ theme: "kanade-dark", now, again: true }); assert.deepEqual(again.theme, { light: "kanade-dark", dark: "kanade-dark" });
  assert.deepEqual(made({ theme: "kanade-dark", now: again }).theme, again.theme); assert.equal(made({ theme: "kanade-dark", now: again, again: true }).theme, "kanade-dark");
});
test("the fonts: at the root, or left to Herdr", () => {
  const tree = made({ fonts: { font: "Fira Code" } }); assert.equal(tree.font, "Fira Code"); assert.ok(!("ui_font" in tree));
});
test("a mod that is off, or whose folder is gone, leaves the layout with all its blocks", () => {
  const off = made({ off: ["files", "quota"], right: ["sessions"] }); for (const id of ["files", "quota"]) assert.equal(find(off, id), null, id);
  assert.ok(find(off, "machine")); assert.deepEqual(pages(off, "upper"), ["sessions"]);
  assert.equal(find(made({ there: there.filter(m => m !== "kanade-machine") }), "machine"), null);
  const none = made({ off: all, right: [] }); assert.deepEqual(pages(none, "upper"), []); assert.equal(find(none, STACKS.upper).active, undefined);
});
test("someone else's mod joins hidden, where it is asked for, and only while its folder is there", () => {
  const tree = made({ right: ["guest", ...all] }); assert.deepEqual(find(tree, "guest"), { id: "guest", type: "block", hidden: true, content: { mod: "guest" } }); assert.deepEqual(pages(tree, "upper"), ["guest", ...all]);
  assert.equal(find(made({ right: ["gone", ...all] }), "gone"), null);
});
test("the halves: a mod stands in one, the page of each is kept while it is there", () => {
  const tree = made({ lower: ["sessions"], active: { upper: "files", lower: "sessions" } });
  assert.deepEqual([pages(tree, "upper"), pages(tree, "lower")], [["files"], ["sessions"]]); assert.equal(find(tree, STACKS.upper).active, "files"); assert.equal(find(tree, STACKS.lower).active, "sessions");
  const after = made({ now: tree }); assert.equal(find(after, STACKS.upper).active, "files"); assert.equal(find(after, STACKS.lower).active, undefined);
});
test("Herdr's link handlers are kept and are no edit; anything else is one", () => {
  const now = { ...made(), link_handlers: ["a", "b"] }; assert.deepEqual(made({ now }).link_handlers, ["a", "b"]);
  assert.ok(sameLayout(now, made())); assert.ok(!sameLayout({ ...now, font_size: 14 }, made())); assert.ok(!sameLayout(null, null));
});
test("a layout Herdr wrote again is no edit: other order, numbers in 32 bits", () => {
  const written = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(made()).reverse()), (_key, value) => typeof value === "number" ? Math.fround(value) : value));
  assert.equal(find(written, "main").content.pane.veil, 0.11999999731779099); assert.ok(sameLayout(written, made()));
  find(written, "main").content.pane.veil = 0.13; assert.ok(!sameLayout(written, made()));
});
test("a mod Herdr docked by itself is taken out, beside everything or around it", () => {
  const tree = made(), guest = { id: "b1", type: "block", size: { px: 320 }, content: { mod: "guest" } };
  assert.deepEqual(undock(tree), { tree, docked: [] });
  const beside = undock({ ...tree, children: [...tree.children, guest] }); assert.deepEqual(beside.docked, ["guest"]); assert.ok(sameLayout(beside.tree, tree));
  const { options, toast, terminal_menu, ...rest } = tree, above = undock({ id: "r1", type: "column", divider: { width: 1, color: "border" }, options, toast, terminal_menu, children: [guest, rest] });
  assert.deepEqual(above.docked, ["guest"]); assert.ok(sameLayout(above.tree, tree));
});
