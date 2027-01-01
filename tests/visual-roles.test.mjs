import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { byId, host, texts, tree } from "./lib-stubs.mjs";
import { contrast, flat, mix } from "../lib/color.js";

const HERDR = `export * from "herdr-stub";
export const props = () => globalThis.kanadeHost.note, terminals = () => globalThis.kanadeHost.terminals ?? [], machines = () => [], closeOverlay = id => { (globalThis.kanadeHost.closed ??= []).push(id); };`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });

const { row } = await import("../lib/row.js");
const { paletteOf } = await import("../lib/theme.js");
const { segment } = await import("../lib/segment.js");
const { icon } = await import("../lib/icon.js");
const { default: Toast } = await import("../mods/kanade-toast/main.js");

// A detail can inherit ink from the row, including when the pointer is over its leading icon.
function inkOf(el, text, hover = false, inherited) {
  const ink = (hover && el.hovered?.set.text_color) || el.set.text_color || inherited;
  for (const kid of el.kids) {
    if (kid === text) return ink;
    if (kid?.kids) {
      const found = inkOf(kid, text, hover, ink);
      if (found) return found;
    }
  }
}

for (const theme of ["mocha", "dark"]) {
  const { colors: p, ...terminal } = JSON.parse(readFileSync(new URL(`../themes/kanade-${theme}.json`, import.meta.url)));
  const spec = { key: "edit", name: "Edit", detail: "F2", desc: "Rename", act() {} };
  const opts = { id: "edit", width: 280, paint: p };

  test(`${theme}: glass shows the desktop through surfaces, not through ink`, () => {
    const { colors, ...glass } = JSON.parse(readFileSync(new URL(`../themes/kanade-${theme}-glass.json`, import.meta.url)));
    assert.deepEqual(glass, terminal, "keep the terminal RGB colours and ANSI palette");
    assert.equal(colors.canvas, "#00000000");
    assert.equal(colors.background, "#00000000", "Herdr paints this beneath the columns");
    assert.equal(colors.chrome, p.chrome + "bf");
    assert.equal(colors.surface, p.surface + "cc");
    // The glass step: a lightly brightened translucent nav hover and a stronger translucent plate, in their own RGB (not the opaque theme's); popovers stay opaque.
    const glassStep = theme === "mocha" ? { hover: "#52577930", selected: "#50588860", soft: "#50588826" } : { hover: "#53546130", selected: "#51536a60", soft: "#51536a26" };
    assert.equal(colors.hover, glassStep.hover); assert.equal(colors.selected, glassStep.selected);
    assert.match(p.hover, /^#[a-f0-9]{6}$/); assert.match(p.selected, /^#[a-f0-9]{6}$/, "the opaque theme is untouched");
    for (const key of ["popover", "popover_hover", "raised"]) assert.match(colors[key], /^#[a-f0-9]{6}$/, `${key} stays opaque`);
    assert.ok(contrast(glass.foreground, flat(colors.surface, "#ffffff")) >= 4.5);
    const g = paletteOf(colors);
    assert.equal(g.background, colors.surface, "mods paint content on the pane surface");
    for (const key of ["foreground", "muted", "dim", "accent", "blocked", "working", "done", "cursor", "popover"]) assert.match(g[key], /^#[a-f0-9]{6}$/);
    for (const key of ["chrome", "background", "surface"]) {
      assert.match(g[key], /^#[a-f0-9]{8}$/);
      assert.ok(!["ff", "00"].includes(g[key].slice(-2)));
      const bright = flat(g[key], "#ffffff");
      for (const ink of ["foreground", "muted", "dim", "accent", "blocked", "working", "done"]) assert.ok(contrast(g[ink], bright) >= 4.5, `${ink} on ${key}`);
    }
    const nav = { ...opts, paint: g }, bright = flat(g.chrome, "#ffffff");
    assert.ok(contrast(inkOf(row({ ...spec, dim: true }, nav), "Edit"), bright) >= 4.5);
    assert.ok(contrast(inkOf(row({ ...spec, dimDetail: true }, nav), "F2"), bright) >= 4.5);
    // Hover and plate over chrome, worst case a white desktop seen through chrome (`bright` above): inks that stand on them stay 4.5:1, and the plate stands stronger than the hover and the soft parent ground.
    const hoverEff = flat(g.hover, bright), selEff = flat(g.selected, bright);
    assert.equal(byId(row(spec, nav), "edit/ground").hovered.set.bg, g.hover, "the nav hover ground is the translucent hover");
    for (const ink of ["muted", "dim"]) assert.ok(contrast(g[ink], hoverEff) >= 4.5, `${ink} on glass hover over bright chrome: ${contrast(g[ink], hoverEff).toFixed(2)}`);
    for (const ink of ["foreground", "muted", "dim"]) assert.ok(contrast(g[ink], selEff) >= 4.5, `${ink} on glass plate over bright chrome: ${contrast(g[ink], selEff).toFixed(2)}`);
    const darkChrome = flat(g.chrome, "#000000");
    assert.ok(contrast(flat(g.hover, darkChrome), darkChrome) < contrast(flat(g.selected, darkChrome), darkChrome), "over dark chrome, the plate stands stronger than the hover");
    const softEl = row({ ...spec, softFront: true, state: "chosen" }, nav), softBg = byId(softEl, "edit/soft")?.set.bg;
    assert.equal(softBg, glassStep.soft, "the soft parent is the plate RGB at 40% of its alpha (0x60 -> 0x26) over chrome, with no chrome mixed in");
    const softEff = flat(softBg, bright), softDark = flat(softBg, darkChrome);
    assert.ok(contrast(softDark, darkChrome) < contrast(flat(g.selected, darkChrome), darkChrome) && softDark !== flat(g.selected, darkChrome), "over dark chrome, the soft ground is weaker than the plate");
    for (const ink of ["muted", "dim"]) assert.ok(contrast(g[ink], softEff) >= 4.5, `${ink} on the glass soft ground: ${contrast(g[ink], softEff).toFixed(2)}`);
    assert.equal(byId(row(spec, { ...nav, zone: "float" }), "edit/ground").hovered.set.bg, g.popover_hover, "a float keeps the opaque popover hover");
  });

  test(`${theme}: the whole hovered menu row stays readable`, () => {
    const el = row({ ...spec, ink: "low" }, { ...opts, zone: "float" });
    const bg = byId(el, "edit/ground").hovered.set.bg;
    assert.equal(bg, p.popover_hover);
    for (const text of ["F2", "Rename", "Edit"]) {
      assert.equal(inkOf(el, text), p.dim);
      assert.ok(contrast(inkOf(el, text, true), bg) >= 4.5, text);
    }
    assert.equal(inkOf(row(spec, opts), "F2", true), p.dim);
  });

  test(`${theme}: raised rows, including a struck name in hand`, () => {
    for (const extra of [{ lifted: true, quiet: true }, { zone: "float" }]) {
      const el = row({ ...spec, gone: true, front: !extra.lifted }, { ...opts, ...extra });
      for (const text of ["F2", "Rename", "Edit"]) assert.equal(inkOf(el, text), p.muted);
    }
    assert.ok(contrast(p.muted, p.raised) >= 4.5);
  });

  test(`${theme}: a dim nav row at rest is one step darker on name and icon only, at 4.5:1 or better on chrome`, () => {
    const dark = mix(p.dim, p.chrome, 0.19);
    const dimSpec = { key: "ign", name: "ignored.log", detail: "ignored", icon: "file-text", dim: true, act() {} };
    const opts2 = { id: "ign", width: 320, paint: p };
    const el = row(dimSpec, opts2);
    assert.equal(inkOf(el, "ignored.log"), dark, "the name at rest");
    assert.ok(contrast(dark, p.chrome) >= 4.5, `darkened on chrome: ${contrast(dark, p.chrome).toFixed(2)}`);
    assert.equal(inkOf(el, "ignored"), p.dim, "the detail is not darkened");
    const baseIcon = [...tree(byId(el, "ign/a"))].find(e => e.tag === "svg");
    assert.equal(baseIcon.set.text_color, dark, "the left icon at rest");
    const trailed = row({ ...dimSpec, detail: undefined, trail: "eye-off" }, opts2);
    const eye = [...tree(trailed)].find(e => e.tag === "svg" && e.path.includes("eye-off"));
    assert.equal(eye.set.text_color, p.muted, "the eye-off trail is not darkened");
    // Under the pointer the row stands on its hover ground, in ordinary ink: the name inherits the whole-row hover.
    const ground = byId(el, "ign/ground").hovered.set.bg;
    assert.equal(ground, p.hover);
    assert.equal([...tree(el)].filter(e => e.kids.includes("ignored.log")).length, 1, "one name only, no lit copy");
    assert.equal(inkOf(el, "ignored.log", true), p.muted, "the name under the pointer, through the row's hover");
    assert.ok(contrast(p.muted, ground) >= 4.5, `name on hover: ${contrast(p.muted, ground).toFixed(2)}`);
    assert.equal(inkOf(el, "ignored", true), p.dim, "the detail stays pinned to dim on hover");
    assert.ok(contrast(p.dim, ground) >= 4.5, `pinned detail on hover: ${contrast(p.dim, ground).toFixed(2)}`);
    // Focus, current, raised and float grounds are never darkened.
    assert.equal(inkOf(row(dimSpec, { ...opts2, ring: true }), "ignored.log"), p.muted, "on the ring");
    const front = row({ ...dimSpec, front: true }, opts2);
    assert.equal(inkOf(front, "ignored.log"), p.foreground, "on the plate");
    assert.ok(contrast(p.foreground, p.selected) >= 4.5);
    assert.equal(inkOf(row(dimSpec, { ...opts2, lifted: true, quiet: true }), "ignored.log"), p.muted, "raised, in hand");
    assert.equal(inkOf(row(dimSpec, { ...opts2, zone: "float" }), "ignored.log"), p.dim, "in a float");
  });

  test(`${theme}: a dimDetail detail is darker than dim at rest, still 4.5:1 on chrome, hover and the soft front ground, and falls back to dim on the plate and a tint`, () => {
    // The approved shares are the darkest 1%-steps of `dim` toward chrome still at 4.5:1 on their rest ground:
    // 19% Mocha / 22% Dark on chrome, 14% / 17% on the soft front ground. The row picks them from the palette by contrast, never from a colour.
    const share = theme === "mocha" ? 0.19 : 0.22, softShare = theme === "mocha" ? 0.14 : 0.17;
    const darker = mix(p.dim, p.chrome, share), softDarker = mix(p.dim, p.chrome, softShare), soft = mix(p.chrome, p.selected, 0.4);
    const spec2 = { key: "ws", name: "app", detail: "develop", icon: "house", dimDetail: true, quietDetail: true, act() {} };
    const opts3 = { id: "ws", width: 272, paint: p };
    const el = row(spec2, opts3);
    assert.equal(inkOf(el, "develop"), darker, "the branch at rest on chrome, darkened to the approved share");
    assert.equal(inkOf(el, "app"), p.muted, "only the detail darkens: the name keeps its rest ink");
    assert.notEqual(darker, p.dim);
    assert.ok(contrast(darker, p.chrome) >= 4.5, `darkened detail on chrome: ${contrast(darker, p.chrome).toFixed(2)}`);
    // Whole-row hover and keyboard focus restore the ordinary detail ink, on the hover ground / chrome / soft ground; the size never follows them.
    assert.equal(inkOf(el, "develop", true), p.dim, "under the pointer the branch is restored to dim through the whole-row hover");
    assert.ok(contrast(p.dim, p.hover) >= 4.5, `dim on hover: ${contrast(p.dim, p.hover).toFixed(2)}`);
    assert.equal(inkOf(row(spec2, { ...opts3, ring: true }), "develop"), p.dim, "on the ring the branch is restored to dim");
    const detailSize = (/** @type {any} */ e, /** @type {string} */ text) => [...tree(e)].find(x => x.kids.includes(text) && x.set.text_size !== undefined)?.set.text_size;
    assert.equal(detailSize(el, "develop"), 11, "the branch is 1px under the ordinary detail (12px), at rest");
    assert.equal(detailSize(row(spec2, { ...opts3, ring: true }), "develop"), 11, "the same smaller size on the ring: nothing moves");
    assert.equal(detailSize(row({ ...spec2, front: true }, opts3), "develop"), 11, "the same smaller size on the plate: nothing moves");
    assert.equal(detailSize(row({ key: "ws", name: "app", detail: "develop", icon: "house", act() {} }, opts3), "develop"), 12, "without dimDetail the detail keeps its ordinary size");
    // On the soft front ground the rest ink steps back to the softer approved share, still 4.5:1 there and on chrome.
    const onSoft = row({ ...spec2, softFront: true }, opts3);
    assert.equal(inkOf(onSoft, "develop"), softDarker, "on the soft ground, the branch darkens only to the softer share");
    assert.ok(contrast(softDarker, soft) >= 4.5, `soft-darkened detail on the soft ground: ${contrast(softDarker, soft).toFixed(2)}`);
    assert.ok(contrast(softDarker, p.chrome) >= 4.5, `soft-darkened detail on chrome: ${contrast(softDarker, p.chrome).toFixed(2)}`);
    assert.equal(inkOf(onSoft, "develop", true), p.dim, "under the pointer on the soft ground, the branch is restored to dim");
    assert.equal(inkOf(row({ ...spec2, softFront: true }, { ...opts3, ring: true }), "develop"), p.dim, "on the ring on the soft ground, dim again");
    assert.ok(contrast(soft, p.chrome) < contrast(p.selected, p.chrome) && soft !== p.selected && soft !== p.chrome, "the soft ground stands between chrome and the plate: weaker than the terminal selection");
    const onPlate = row({ ...spec2, front: true }, opts3);
    assert.equal(inkOf(onPlate, "develop"), p.dim, "on its own plate the detail falls back to dim, quietDetail as before");
    assert.ok(contrast(p.dim, p.selected) >= 4.5, `dim on the plate: ${contrast(p.dim, p.selected).toFixed(2)}`);
    const onTint = row({ ...spec2, state: "blocked" }, opts3);
    assert.equal(inkOf(onTint, "develop"), p.dim, "on a blocked tint the detail falls back to dim too");
    assert.ok(contrast(p.dim, p.tint) >= 4.5, `dim on the tint: ${contrast(p.dim, p.tint).toFixed(2)}`);
    assert.equal(inkOf(row(spec2, { ...opts3, lifted: true, quiet: true }), "develop"), p.muted, "raised, it takes the ordinary front detail ink");
    assert.ok(contrast(p.muted, p.raised) >= 4.5);
    // The soft ground behind an active parent: present, weaker than the plate, gone where the plate or the tint speaks.
    const softEl = row({ ...spec2, softFront: true, state: "chosen" }, opts3), groundEl = byId(softEl, "ws/soft");
    assert.ok(groundEl, "the parent of the current row stands on the soft ground");
    assert.equal(groundEl.set.bg, soft); assert.deepEqual([groundEl.set.left, groundEl.set.top], [12, 1]);
    assert.ok(byId(softEl, "ws/bar"), "the active bar is still drawn");
    assert.equal(byId(softEl, "ws/ground").hovered.set.bg, p.hover, "hover still covers the soft ground whole");
    assert.equal(byId(row({ ...spec2, softFront: true, front: true }, opts3), "ws/soft"), undefined, "a front row keeps the full plate");
    assert.equal(byId(row({ ...spec2, softFront: true, state: "blocked" }, opts3), "ws/soft"), undefined, "a blocked row keeps its tint");
    assert.equal(byId(el, "ws/soft"), undefined, "opt-in only: other rows are untouched");
    // A space's hover actions (+, ...) keep their right-edge place; the brighter branch stands before them under the pointer and on the ring, only when the actual name leaves it room.
    const wordsOf = (/** @type {any} */ e) => [...tree(e)].flatMap(x => x.kids.filter(k => typeof k === "string"));
    const actSpec = { ...spec2, acts: [{ id: "new", icon: "plus", name: "New terminal here", act() {} }, { id: "more", icon: "ellipsis", name: "More", act() {} }] };
    const withActs = row(actSpec, opts3), offer = byId(withActs, "ws/b");
    assert.ok(offer && wordsOf(offer).includes("develop"), "under the pointer the branch is still there, before the actions");
    assert.equal(inkOf(withActs, "develop", true), p.dim, "the branch before the actions is the restored ink");
    assert.ok(byId(offer, "ws/act/new") && byId(offer, "ws/act/more"), "both hover actions are still there to press");
    assert.equal([...tree(offer)].find(e => e.set.right === 74 && wordsOf(e).includes("develop"))?.set.right, 74, "the branch ends 8px before the two actions at the right edge (14 + 2*26 + 8)");
    const reserved = [...tree(withActs)].filter(e => e.set.text_right && e.kids.includes("develop")).map(e => e.set.min_w).sort((a, b) => b - a)[0];
    assert.ok(reserved <= 62, `the room kept at rest is not widened for branch+actions together (kept ${reserved})`);
    assert.ok(wordsOf(byId(row(actSpec, { ...opts3, ring: true }), "ws/b")).includes("develop"), "on the ring the branch stands before the actions too");
    const crowded = row({ ...actSpec, name: "a-very-long-workspace-name-for-a-space" }, opts3), crowdedOffer = byId(crowded, "ws/b");
    assert.ok(crowdedOffer && !wordsOf(crowdedOffer).includes("develop"), "where the name leaves no room, the actions alone stand, as before");
    assert.ok(byId(crowdedOffer, "ws/act/new") && byId(crowdedOffer, "ws/act/more"), "and their targets are untouched");
    const noDim = row({ key: "ws", name: "app", detail: "develop", icon: "house", act() {}, acts: actSpec.acts }, opts3);
    assert.ok(!wordsOf(byId(noDim, "ws/b")).includes("develop"), "without dimDetail, other rows keep the actions-in-place-of-detail behaviour");
  });

  test(`${theme}: disabled segment on and off the plate`, () => {
    const { el } = segment({ choices: [["50", "50%"], ["70", "70%"]], value: "70", off: true, set: assert.fail }, { id: "height", label: "Height", paint: p });
    const on = byId(el, "height/70");
    assert.ok(contrast(on.set.text_color, byId(el, "height/plate").set.bg) >= 4.5);
    assert.equal(on.set.text_color, p.muted);
    assert.equal(byId(el, "height/50").set.text_color, p.dim);
    assert.equal(on.hovered, null);
  });
}

test("programs use only tinted masks, even for colour logos and raster assets", () => {
  for (const key of ["antigravity", "pig", "kiro", "kimi", "crush", "amp", "claude", "custom"]) {
    const el = icon({ key, icon: key === "custom" ? "custom.png" : `icons/${key}.svg`, agent: true, tint: false }, { ink: "#abcdef" });
    const picture = [...tree(el)].find(e => typeof e.path === "string");
    assert.equal(picture.tag, "svg", key);
    assert.equal(picture.set.text_color, "#abcdef");
    assert.match(picture.path, /\.svg$/);
    if (["pig", "kiro", "custom"].includes(key)) assert.match(picture.path, /\/sparkles\.svg$/);
  }
});

test("a sub-agent's finish is closed unseen; the main agent's, a need and an ordinary success stay", () => {
  host.theme = JSON.parse(readFileSync(new URL("../themes/kanade-dark.json", import.meta.url))).colors;
  const pi = { key: "pi", name: "Pi", agent: true };
  host.terminals = [{ address: "t1", state: "live", program: pi }, { address: "t2", state: "live", parent: "t1", program: pi }];
  host.closed = [];
  const note = (terminal, title, overlay) => ({ title, body: "secret-api / Deploy it", level: "warning", action: { name: "agent.focus", args: { terminal } }, overlay });
  host.note = note("t2", "Pi finished", "o-child");
  const shut = new Toast().render();
  assert.deepEqual(host.closed, ["o-child"]);
  assert.deepEqual(texts(shut), []);
  assert.equal(byId(shut, "toast"), undefined);
  for (const [only, shown] of [
    [note("t1", "Pi finished", "o-main"), ["Pi", "Task completed"]],
    [note("t2", "Pi needs you", "o-need"), ["Pi", "Input required"]],
    [{ title: "Saved", level: "success", overlay: "o-ok" }, ["Saved"]],
  ]) {
    host.note = only;
    const el = new Toast().render();
    assert.ok(byId(el, "toast"), only.title);
    for (const line of shown) assert.ok(texts(el).includes(line), line);
  }
  assert.deepEqual(host.closed, ["o-child"], "nothing else is closed");
  host.note = null; host.terminals = []; host.closed = [];
});

test("Pi finished between two sub-agents is closed unseen; the true finish, its need and another terminal's finish stay", () => {
  host.theme = JSON.parse(readFileSync(new URL("../themes/kanade-dark.json", import.meta.url))).colors;
  const pi = { key: "pi", name: "Pi", agent: true };
  const rec = (/** @type {string} */ state) => ({ app: "pi-subagents", state, title: "scout", msg: state === "done" ? "Finished" : "" });
  const main = (/** @type {Record<string, any>} */ records) => ({ address: "t1", state: "live", program: pi, report: { app: "pi", state: "idle" }, records });
  const note = (/** @type {string} */ title, /** @type {string} */ overlay) => ({ title, body: "secret-api / Deploy it", level: "warning", action: { name: "agent.focus", args: { terminal: "t1" } }, overlay });
  host.closed = [];
  // Sequential tasks: the first is done and its record stays, the second still works, so Pi's rest between them closes unseen.
  host.terminals = [main({ "subagents/run1": rec("done"), "subagents/run2": rec("working") })];
  host.note = note("Pi finished", "o-between");
  const shut = new Toast().render();
  assert.deepEqual(host.closed, ["o-between"]);
  assert.deepEqual(texts(shut), []);
  assert.equal(byId(shut, "toast"), undefined);
  // The true finish: both records done and still there, so nothing holds the banner back.
  host.terminals = [main({ "subagents/run1": rec("done"), "subagents/run2": rec("done") })];
  host.note = note("Pi finished", "o-end");
  const end = new Toast().render();
  assert.ok(byId(end, "toast"), "the true finish stays");
  assert.ok(texts(end).includes("Pi") && texts(end).includes("Task completed"));
  // A need is said even while the second record waits blocked.
  host.terminals = [main({ "subagents/run1": rec("done"), "subagents/run2": rec("blocked") })];
  host.note = note("Pi needs you", "o-need");
  const need = new Toast().render();
  assert.ok(byId(need, "toast"), "the need stays");
  assert.ok(texts(need).includes("Pi") && texts(need).includes("Input required"));
  // Not concerned: a working record on another terminal does not hold this one's true finish back.
  host.terminals = [main({ "subagents/run1": rec("done") }), { address: "t9", state: "live", program: pi, report: { app: "pi", state: "idle" }, records: { "subagents/run9": rec("working") } }];
  host.note = note("Pi finished", "o-other");
  assert.ok(byId(new Toast().render(), "toast"), "another terminal's work is not this one's");
  assert.deepEqual(host.closed, ["o-between"], "nothing else is closed");
  host.note = null; host.terminals = []; host.closed = [];
});

test("notification paths cannot opt back into full colour", () => {
  host.theme = JSON.parse(readFileSync(new URL("../themes/kanade-dark.json", import.meta.url))).colors;
  for (const icon of ["icons/antigravity.svg", "app.png"]) {
    host.note = { title: "Test", icon };
    const picture = [...tree(new Toast().render())].find(e => typeof e.path === "string");
    assert.equal(picture.tag, "svg", icon);
    assert.equal(picture.set.text_color, host.theme.muted);
    assert.match(picture.path, /\.svg$/);
  }
});
