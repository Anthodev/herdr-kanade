// kanade-core without a window: what it writes and never writes, what it finds, what it asks of the layout.
import "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { baseLayout, find, STACKS } = await import("../mods/kanade-core/base.js");
const { compose, sameLayout } = await import("../mods/kanade-core/compose.js");
const { parse, paths, print, settleLayout, settleThemes } = await import("../mods/kanade-core/install.js");
const { findMods } = await import("../mods/kanade-core/found.js");
const { isOn, modsOn, withMod } = await import("../mods/kanade-core/mods.js");
const { Follow, STRIP_MS, activeOf, lowerOf, readSide } = await import("../mods/kanade-core/follow.js");

const home = "/app", at = paths(home), theme = name => readFileSync(`${root}themes/kanade-${name}.json`, "utf8");
/** Herdr's files: a write that doesn't know what is there is refused. `cut`: stops before that many writes. */
function disk(files = {}, cut = Infinity) {
  const io = { files: { ...files }, wrote: [],
    read: async path => io.files[path] ?? null,
    write: async (path, text, old) => { if (io.wrote.length >= cut) throw new Error("stopped"); if ((io.files[path] ?? null) !== old) throw new Error("The file changed outside Herdr"); io.files[path] = text; io.wrote.push(path); },
    list: async path => [...new Set(Object.keys(io.files).filter(file => file.startsWith(`${path}/`)).map(file => file.slice(path.length + 1).split("/")[0]))] };
  return io;
}
const shipped = Object.fromEntries(["mocha", "dark", "mocha-glass", "dark-glass"].map(name => [`${home}/mods/kanade-core/themes/kanade-${name}.json`, theme(name)]));
const there = ["core", "files", "machine", "notes", "pane", "quick", "quota", "sessions", "side", "strip", "subagent", "update"].map(id => `kanade-${id}`);
const make = (o = {}) => now => compose(baseLayout(), { theme: "kanade-mocha", themes: ["kanade-mocha"], fonts: {}, off: [], right: ["files", "sessions"], there, lower: [], active: {}, now, ...o });

test("themes: put there, brought up to date, an edited one left alone", async () => {
  const io = disk(shipped); assert.deepEqual(await settleThemes(io, home), ["kanade-mocha", "kanade-dark", "kanade-mocha-glass", "kanade-dark-glass"]); assert.equal(io.files[`${home}/themes/kanade-mocha.json`], theme("mocha"));
  const count = io.wrote.length; assert.deepEqual(await settleThemes(io, home), []); assert.equal(io.wrote.length, count, "nothing new, nothing written");
  io.files[`${home}/mods/kanade-core/themes/kanade-mocha.json`] = "next"; io.files[`${home}/mods/kanade-core/themes/kanade-dark.json`] = "next"; io.files[`${home}/themes/kanade-dark.json`] = "mine";
  assert.deepEqual(await settleThemes(io, home), ["kanade-mocha"]); assert.equal(io.files[`${home}/themes/kanade-dark.json`], "mine");
});
test("the layout: a copy of the one that ships is taken over, then follows", async () => {
  const io = disk({ [at.layout]: print(baseLayout()) }); assert.equal((await settleLayout(io, home, make())).status, "written");
  assert.equal(parse(io.files[at.layout]).theme, "kanade-mocha"); const count = io.wrote.length;
  assert.equal((await settleLayout(io, home, make())).status, "same"); assert.equal(io.wrote.length, count);
  assert.equal((await settleLayout(disk(), home, make())).status, "written", "missing");
});
test("the layout: changed by hand it is left as it is; a repair keeps it in backups/", async () => {
  const io = disk({ [at.layout]: print(baseLayout()) }); await settleLayout(io, home, make());
  const mine = io.files[at.layout] = print({ ...parse(io.files[at.layout]), font_size: 15 }), before = { ...io.files };
  assert.equal((await settleLayout(io, home, make({ theme: "x" }))).status, "edited"); assert.deepEqual(io.files, before);
  const { status, backup } = await settleLayout(io, home, make(), { repair: true, date: "2026-01-01" }); assert.equal(status, "written"); assert.equal(backup, `${home}/kanade/backups/2026-01-01/herdr-kanade.json`); assert.equal(io.files[backup], mine);
  io.files[at.layout] = "{ broken"; assert.equal((await settleLayout(io, home, make())).status, "edited"); assert.equal((await settleLayout(io, home, make(), { repair: true, date: "2026-01-01" })).backup, `${home}/kanade/backups/2026-01-01/herdr-kanade.2.json`);
});
test("the layout: stopped between any two writes, it is still known", async () => {
  const from = disk({ [at.layout]: print(baseLayout()) }); await settleLayout(from, home, make());
  for (let cut = 0; cut < 3; cut++) {
    const io = disk(from.files, cut); await assert.rejects(settleLayout(io, home, make({ off: ["quota"] })), /stopped/);
    const after = disk(io.files); assert.equal((await settleLayout(after, home, make({ off: ["quota"] }))).status, "written", `after ${cut}`); assert.equal(find(parse(after.files[at.layout]), "quota"), null);
    const back = disk(io.files); await settleLayout(back, home, make()); assert.ok(sameLayout(parse(back.files[at.layout]), make()(null)), `another choice after ${cut}`);
  }
});
test("the layout: someone writes it meanwhile, nothing of theirs is lost", async () => {
  const io = disk({ [at.layout]: print(baseLayout()) }); await settleLayout(io, home, make());
  const { write } = io, mine = print({ ...parse(io.files[at.layout]), font_size: 15 }); let once = true;
  io.write = async (path, text, old) => { if (path === at.layout && once) { once = false; io.files[path] = mine; } return write(path, text, old); };
  assert.equal((await settleLayout(io, home, make({ off: ["quota"] }))).status, "edited"); assert.equal(io.files[at.layout], mine);
});
test("someone else's mods: by their mod.json, never kanade's, another layout's, Herdr's, or one without a view", async () => {
  const mod = (id, about = {}, file = "main.js") => ({ [`${home}/mods/${id}/mod.json`]: typeof about === "string" ? about : JSON.stringify(about), [`${home}/mods/${id}/${file}`]: "throw new Error('run')" });
  const io = disk({ ...mod("guest", { title: "Guest" }), ...mod("herdr-jj", { title: "Jujutsu", place: "none", overlay: { kind: "dialog", width: 9 } }), ...mod("over", { place: "none", overlay: { width: 9 } }), ...mod("kanade-side"), ...mod("kumi-notes"), ...mod("files"), ...mod("later"), ...mod("links", {}, "link.js"), ...mod("signed", { title: "Signed", author: " Ada " }), ...mod("npm", { author: { name: "Bo" } }), ...mod("odd", { author: 3 }), ...mod("broken", "{"), [`${home}/installed.json`]: '{"later":{},"layout:main":{}}' });
  const { found, there } = await findMods(io, home); assert.deepEqual(found, [{ id: "guest", name: "Guest", overlay: false }, { id: "herdr-jj", name: "Jujutsu", overlay: true }, { id: "npm", name: "", overlay: false, author: "Bo" }, { id: "odd", name: "", overlay: false }, { id: "over", name: "", overlay: true }, { id: "signed", name: "Signed", overlay: false, author: "Ada" }]); assert.equal(there.length, 12);
});

test("a discovered overlay: metadata kept, off until chosen, then a page of the right column", async () => {
  const mod = (id, about) => ({ [`${home}/mods/${id}/mod.json`]: JSON.stringify(about), [`${home}/mods/${id}/main.js`]: "" });
  const { found } = await findMods(disk({ ...mod("dialog", { title: "Dialog", place: "none", overlay: { kind: "dialog" } }), ...mod("herdr-jj", { title: "Jujutsu", place: "none", overlay: { kind: "dialog" } }) }), home), published = { v: 1, mods: found };
  assert.deepEqual(found.map(m => [m.id, m.overlay]), [["dialog", true], ["herdr-jj", true]], "an overlay is still said to be one");
  for (const id of ["dialog", "herdr-jj"]) { assert.equal(isOn(id, null), false); assert.ok(!modsOn(null, published).includes(id), "nothing turns it on by itself"); }
  const on = withMod(null, "herdr-jj", true); assert.ok(modsOn(on, published).includes("herdr-jj")); assert.ok(!modsOn(on, published).includes("dialog"));
  assert.ok(modsOn(withMod(null, "dialog", true), published).includes("dialog"), "any overlay, not one mod");
  const tree = compose(baseLayout(), { theme: "kanade-mocha", themes: ["kanade-mocha"], fonts: {}, off: [], right: modsOn(on, published), there: [...there, "dialog", "herdr-jj"], lower: [], active: {}, now: null });
  assert.deepEqual(find(tree, STACKS.upper).children.find((/** @type {any} */ page) => page.id === "herdr-jj"), { id: "herdr-jj", type: "block", hidden: true, content: { mod: "herdr-jj" } });
});

/* ---------- the window ---------- */

/** A window that does what it is asked, as Herdr would. */
function stage(o = {}) {
  const layout = o.layout ?? make()(null), follow = new Follow(); let clock = 1000;
  const now = { layout, space: "a", right: { right: { v: 1, open: true, page: {}, low: {} }, on: ["files", "sessions"], follow: "space" }, side: readSide(null), foldTo: "icons", wide: false, mac: false, ...o };
  const apply = out => { if (out.right) now.right = { ...now.right, right: out.right }; if (out.side) now.side = out.side;
    for (const [name, { id, px, stack, child }] of out.runs) { if (name === "layout.show" || name === "layout.hide") find(layout, id).hidden = name === "layout.hide"; else if (name === "layout.resize") find(layout, id).size = { px }; else find(layout, stack).active = child; } };
  const s = { now, layout, at: id => find(layout, id), look(ms = 500) { clock += ms; const out = follow.look({ ...now, at: clock }); apply(out); return out; }, rest() { s.look(); const out = s.look(); assert.deepEqual(out.runs, [], "at rest"); return s; }, side: () => [Boolean(find(layout, "sidebar").hidden), find(layout, "sidebar").size.px] };
  return s;
}
test("at rest it asks for nothing", () => { const s = stage().rest(); assert.equal(s.at("work-left").hidden, true); assert.equal(s.at("work-right").hidden, true); });
test("a closed column leaves a margin, both ways to close it", () => {
  const s = stage().rest(); s.now.right.right.open = false; s.rest(); assert.equal(s.at("right").hidden, true); assert.equal(s.at("work-right").hidden, false);
  s.at("right").hidden = false; s.rest(); assert.equal(s.now.right.right.open, true, "opened by Herdr's own command"); assert.equal(s.at("work-right").hidden, true);
});
test("folded: a rail, or nothing and a margin; its width comes back", () => {
  const s = stage().rest(); s.at("sidebar").size.px = 330; s.rest(); s.now.side = { ...s.now.side, folded: true }; s.rest(); assert.deepEqual(s.side(), [false, 56]); assert.equal(s.now.side.width, 330); assert.equal(s.at("work-left").hidden, true);
  s.now.foldTo = "nothing"; s.rest(); assert.equal(s.at("sidebar").hidden, true); assert.equal(s.at("work-left").hidden, false);
  s.now.side = { ...s.now.side, folded: false }; s.rest(); assert.deepEqual(s.side(), [false, 330]);
  s.at("sidebar").size.px = 60; s.rest(); assert.equal(s.now.side.folded, true, "dragged to the rail");
  assert.equal(stage({ mac: true, side: { v: 1, folded: true, width: null } }).rest().side()[1], 84);
});
test("Glass replaces closed-column margins with split margins, never adding both", () => {
  const layout = make({ glass: true, themes: ["kanade-mocha-glass"] })(null);
  const s = stage({ layout, glassSplit: false, foldTo: "nothing" });
  const margins = () => ["work-left", "work-right", "kanade-work-top", "kanade-work-bottom"].filter(id => !s.at(id).hidden);
  s.at("work-left").hidden = false; // Saved Show from the opaque layout.
  s.now.side.folded = true; s.now.right.right.open = false;
  s.rest(); assert.deepEqual(margins(), []);
  s.now.glassSplit = true;
  s.rest(); assert.equal(margins().length, 4);
  s.now.side.folded = false; s.now.right.right.open = true;
  s.rest(); assert.equal(margins().length, 4);
  s.now.glassSplit = false; s.look();
  s.at("right").hidden = true; s.look(10);
  assert.equal(s.now.right.right.open, false, "a margin change doesn't swallow a column toggle");
  assert.deepEqual(margins(), []);
});
test("a wide window: our widths change with it, the person's don't", () => {
  const s = stage().rest(); s.now.wide = true; s.rest(); assert.deepEqual([s.side()[1], s.at("right").size.px], [304, 368]);
  s.at("right").size.px = 400; s.now.wide = false; s.rest(); assert.deepEqual([s.side()[1], s.at("right").size.px], [272, 400]);
});
test("a page asked for is the strip's to play, then done without; in another space, at once", () => {
  const s = stage().rest(), { right } = s.now.right; right.page.a = "sessions"; const out = s.look(50); assert.deepEqual(out.runs, []); assert.ok(out.wait > 0 && out.wait <= STRIP_MS);
  assert.deepEqual(s.look(STRIP_MS + 1).runs, [["layout.select", { stack: STACKS.upper, child: "sessions" }]]); s.rest();
  s.now.space = "b"; assert.deepEqual(s.look(5).runs, [["layout.select", { stack: STACKS.upper, child: "files" }]]);
});
test("a page chosen with Herdr's own command is kept, for that space", () => { const s = stage().rest(); s.at(STACKS.upper).active = "sessions"; s.rest(); assert.deepEqual(s.now.right.right.page, { a: "sessions" }); });
test("a mod asked for in the other half needs the file; it stays there until it is asked for above", () => {
  const s = stage().rest(), on = s.now.right.on; s.now.right.right.low.a = "sessions"; const out = s.look(); assert.ok(out.move); assert.equal(s.at("right-lower").hidden, true, "not opened empty");
  assert.deepEqual(lowerOf(s.layout, on, "files", "sessions"), ["sessions"]);
  const [note] = s.at(STACKS.upper).children.splice(1, 1); s.at(STACKS.lower).children.push(note); s.rest(); assert.equal(s.at("right-lower").hidden, false); assert.equal(activeOf(s.layout, STACKS.lower), "sessions");
  s.now.right.right.low = {}; s.rest(); assert.equal(s.at("right-lower").hidden, true); assert.deepEqual(lowerOf(s.layout, on, "files", null), ["sessions"]); assert.deepEqual(lowerOf(s.layout, on, "sessions", null), []);
});
test("a mod of someone else is shown once in the layout: it is born hidden", () => { const s = stage().rest(); s.at(STACKS.upper).children.push({ id: "guest", type: "block", hidden: true, content: { mod: "guest" } }); assert.deepEqual(s.look().runs, [["layout.show", { id: "guest" }]]); });
test("a window too short closes the lower half, and gives it back with the room", () => {
  const s = stage().rest(), [note] = s.at(STACKS.upper).children.splice(1, 1); s.at(STACKS.lower).children.push(note); s.now.right.right.low.a = "sessions"; s.rest(); assert.equal(s.at("right-lower").hidden, false);
  s.now.right = { ...s.now.right, roomy: false }; assert.deepEqual(s.look().runs, [["layout.hide", { id: "right-lower" }]]); s.rest(); assert.equal(s.now.right.right.low.a, "sessions", "the choice stays");
  s.now.right = { ...s.now.right, roomy: true }; assert.deepEqual(s.look().runs, [["layout.show", { id: "right-lower" }]]); s.rest(); assert.equal(activeOf(s.layout, STACKS.lower), "sessions");
});
