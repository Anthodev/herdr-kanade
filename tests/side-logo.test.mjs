// kanade-side: Herdr's own mark, centred on the whole head — passive, so the head still drags the window over it,
// and gone when the tools around it would be crowded (a rail, or the Mac's system buttons close behind the fold).
// At the normal width its name stands beside it as one centred group; narrower, the mark stands alone.
import { byId, host, makeCx, texts, tree } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const HERDR = `export * from "herdr-stub";
export const agents = () => [], machines = () => [], terminals = () => [], setAgentOrder = () => {}, knownAgents = async () => [], exec = async () => {};`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });
const { Top, LOGO, LOGO_NAME, LOGO_SIZE, logoHere, nameHere } = await import("../mods/kanade-side/top.js");

const root = fileURLToPath(new URL("..", import.meta.url)), read = path => readFileSync(join(root, path), "utf8");
const WIDE = ["fold", "settings", "menu"];
const setup = (width, mac = false) => {
  host.platform = mac ? "macos" : "linux"; host.options = {};
  const cx = makeCx(), top = new Top(cx); top.nav.width = width;
  return { cx, top };
};
/** The head's own row: the only element padded 14 px a side and pushed down 12. @param {any} el */
const rowOf = el => [...tree(el)].find(e => e.set.pt === 12 && e.set.px === 14);
const imageOf = el => [...tree(el)].find(e => e.tag === "image");
/** The visible name's element, when it is there. @param {any} el */
const nameOf = el => [...tree(el)].find(e => e.kids.includes("Herdr"));

test("wide: equal sides centre the fixed mark on the whole head", () => {
  const { top } = setup(272);
  assert.deepEqual(top.tools, WIDE); // the mark is no tool: the keyboard still walks fold, settings, Menu
  const el = top.render(), row = rowOf(el);
  assert.ok(row);
  // Nav.attach appends its own children after ours: the first three kids form the header.
  const [left, middle, right] = row.kids;
  for (const share of [left, right]) assert.equal(share.set.flex_1, true);
  assert.equal(middle.set.flex_none, true);
  assert.equal(right.set.justify_end, true);
  assert.ok(byId(left, "fold"));
  assert.ok(byId(right, "menu"));
  assert.equal(byId(el, "settings"), undefined); // its place stands empty until hover or keyboard: unchanged
  const mark = imageOf(middle);
  assert.ok(mark);
  assert.equal(mark.path, LOGO);
  assert.equal(mark.set.w, LOGO_SIZE); assert.equal(mark.set.h, LOGO_SIZE);
  assert.equal(middle.set.pt, 3); // (28 - 22) / 2: centred on the tools' own centre line
  // The name stands beside the mark, as one group in the same centred middle.
  assert.equal(LOGO_NAME, "Herdr");
  const group = middle.kids[0];
  assert.equal(group.set.items_center, true); assert.equal(group.set.gap, 4);
  assert.ok(imageOf(group));
  assert.deepEqual(texts(middle), ["Herdr"]);
  const word = nameOf(middle);
  assert.ok(word);
  assert.equal(word.set.text_size, 12); assert.equal(word.set.font_weight, 550); assert.equal(word.set.flex_none, true); assert.equal(word.set.whitespace_nowrap, true);
});

test("the mark holds nothing: no click, no press, no id — the head drags the window over it", () => {
  const { top } = setup(272), el = top.render(), middle = rowOf(el).kids[1];
  // With the name showing, the word carries it: no image label repeating it.
  assert.equal([...tree(el)].find(e => e.set.role === "image"), undefined);
  for (const e of tree(middle)) { assert.equal(e.set.id, undefined); assert.deepEqual(Object.keys(e.on), []); }
});

test("the mark alone carries the name: an image label, and no word beside it", () => {
  const { top } = setup(190), el = top.render();
  const wrap = [...tree(el)].find(e => e.set.role === "image");
  assert.ok(wrap);
  assert.equal(wrap.set.accessibility_label, "Herdr");
  assert.equal(wrap.set.id, undefined);
  assert.equal(nameOf(el), undefined);
  for (const e of [wrap, imageOf(el)]) assert.deepEqual(Object.keys(e.on), []);
});

test("on a Mac the system's buttons keep their room, and the mark is still centred at full width", () => {
  const { top } = setup(272, true), el = top.render();
  const row = rowOf(el), [left, middle] = row.kids;
  assert.equal([...tree(left)].find(e => e.set.ml !== undefined).set.ml, 66);
  assert.ok(imageOf(middle));
  assert.deepEqual(texts(middle), ["Herdr"]); // the group, name included, still fits at the normal width on a Mac
  assert.ok(byId(el, "fold")); assert.ok(byId(el, "menu"));
});

test("where the tools would crowd it, the mark gives way — the tools stay", () => {
  for (const [width, mac] of [[140, false], [200, true]]) {
    const { top } = setup(width, mac), el = top.render();
    assert.equal(imageOf(el), undefined, `${width}px`);
    assert.ok(byId(el, "fold"), `${width}px fold`); assert.ok(byId(el, "menu"), `${width}px menu`);
  }
});

test("below the name's room the mark stands alone — the tools stay", () => {
  for (const [width, mac] of [[190, false], [199, false], [260, true], [271, true]]) {
    const { top } = setup(width, mac), el = top.render();
    assert.ok(imageOf(el), `${width}px`); assert.equal(nameOf(el), undefined, `${width}px`);
    assert.ok(byId(el, "fold"), `${width}px fold`); assert.ok(byId(el, "menu"), `${width}px menu`);
  }
});

test("a rail holds no mark: only the fold, and on a Mac not even that (the system's buttons are there)", () => {
  let { top } = setup(80); let el = top.render();
  assert.deepEqual(top.tools, ["fold"]);
  assert.equal(imageOf(el), undefined); assert.equal(nameOf(el), undefined); assert.ok(byId(el, "fold")); assert.equal(byId(el, "menu"), undefined);
  ({ top } = setup(84, true)); el = top.render();
  assert.deepEqual(top.tools, []);
  assert.equal(imageOf(el), undefined); assert.equal(nameOf(el), undefined); assert.equal(byId(el, "fold"), undefined);
});

test("logoHere: the boundary, with and without the Mac's buttons", () => {
  // Reserve the wider group on both sides: 58 for settings and menu, or 94 for Mac controls and fold.
  assert.equal(logoHere(182, false, WIDE, 28), true);
  assert.equal(logoHere(181, false, WIDE, 28), false);
  assert.equal(logoHere(254, true, WIDE, 28), true);
  assert.equal(logoHere(253, true, WIDE, 28), false);
  assert.equal(logoHere(119, false, WIDE, 28), false); // a rail, whatever fits
  assert.equal(logoHere(84, true, [], 28), false);
});

test("nameHere: the name joins the mark at the normal 272 px — on a Mac too — and below that the mark stands alone", () => {
  // The wider group reserved on the tighter side: 272 on a Mac (the fold behind the system's buttons), 200 without.
  assert.equal(nameHere(272, false, WIDE, 28), true);
  assert.equal(nameHere(272, true, WIDE, 28), true);
  assert.equal(nameHere(200, false, WIDE, 28), true);
  assert.equal(nameHere(199, false, WIDE, 28), false);
  assert.equal(nameHere(271, true, WIDE, 28), false);
  assert.equal(nameHere(119, false, WIDE, 28), false); // a rail, whatever fits
  assert.equal(nameHere(84, true, [], 28), false);
  for (const width of [182, 200, 254, 272, 400]) for (const mac of [false, true])
    if (nameHere(width, mac, WIDE, 28)) assert.ok(logoHere(width, mac, WIDE, 28), `${width}px: the name never without the mark`);
});

test("both densities: the head stays 44 px, the tools 28, and the mark the same box on the same centre line, its name at the density's small size", () => {
  for (const [options, small] of [[{}, 12], [{ density: "compact" }, 11.5]]) {
    const { top } = setup(272); host.options = options;
    const el = top.render(), mark = imageOf(el), middle = rowOf(el).kids[1];
    assert.ok(mark);
    assert.equal(mark.set.w, LOGO_SIZE); assert.equal(mark.set.h, LOGO_SIZE);
    assert.equal(middle.set.pt, 3);
    assert.deepEqual(texts(middle), ["Herdr"]);
    assert.equal(nameOf(middle).set.text_size, small);
  }
  host.options = {};
});

test("the asset is the installed Herdr app's own, verbatim — and its licence travels with the mod", () => {
  const svg = read(LOGO);
  // SHA-256 of herdr-app.svg as the installed app ships it: a changed copy must change this on purpose.
  assert.equal(createHash("sha256").update(svg).digest("hex"), "8408cbea998f7f4260052f7605869aaa9de2997824ae67773d2069a26aa672f7");
  assert.match(svg, /id="ram"/); assert.match(svg, /Apache-2\.0/);
  const notice = read("licenses/herdr-logo-NOTICE");
  assert.match(notice, /adapted from https:\/\/github\.com\/herdrdev\/herdr\/blob\/HEAD\/assets\/logo\.svg/);
  assert.match(notice, /Apache License, Version 2\.0/);
  assert.equal(read("mods/kanade-side/licenses/herdr-logo-NOTICE"), notice);
  assert.equal(read("mods/kanade-side/licenses/herdr-LICENSE"), read("licenses/herdr-LICENSE"));
  const about = JSON.parse(read("mods/kanade-side/mod.json"));
  assert.equal(about.logo.file, "herdr.svg");
  assert.equal(LOGO, `mods/kanade-side/${about.logo.file}`);
  assert.equal(about.logo.license, "Apache-2.0");
  assert.equal(about.logo.notice, "licenses/herdr-logo-NOTICE");
});
