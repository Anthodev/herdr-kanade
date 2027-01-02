// kanade-settings: every choice, its default and the way back; the order of the mods; the rows made from lib/options.js.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { registerHooks } from "node:module";
import { host, makeCx } from "./lib-stubs.mjs";

// updates() and closeOverlay() are asked for by this mod alone.
registerHooks({ load(url, context, next) {
  const out = next(url, context);
  return url.startsWith("data:") && decodeURIComponent(url).includes("export const theme = ") ? { ...out, source: `${out.source}\nexport const updates = () => h.updates ?? null, closeOverlay = () => {};` } : out;
} });
const from = "../mods/kanade-settings/";
const { choices, choose, changed, keysOf, modeNow, setMode, setTheme, themeNow, toDefault, turn, reset, takeBack } = await import(`${from}choices.js`);
const { columnChanged, columnOf, columnReset, modsBack, moved, reordered, rightBack, sameFrom, turned } = await import(`${from}column.js`);
const { familiesFor } = await import(`${from}font-section.js`), { ROW_GAP, GROUP_GAP, rowsIn, sectionsNow } = await import(`${from}sections.js`);
const { OPTIONS, SECTIONS } = await import(`${from}options.js`), { MODS } = await import(`${from}mods.js`);
const { detectedQuotas, hiddenWindowIds, quotaWindowId, setHiddenQuotas } = await import(`${from}quota-hidden.js`);
const quotaOf = providers => { host.shared["kanade.quota"] = { v: 1, providers }; };
const detected = () => quotaOf([{ id: "codex", name: "Codex", windows: [{ id: "codex:primary", name: "5 hours" }, { id: "codex:secondary", name: "Week" }] }, { id: "claude", name: "Claude Code", windows: [{ id: "session", name: "5 hours" }] }, { id: "future-one", name: "Future <One>", windows: [] }]);
const HIDDEN = "kanade.side.hiddenQuotas", HWINDOWS = "kanade.side.hiddenQuotaWindows";

const FILE = "/app/settings.json", found = { v: 1, mods: [{ id: "reviews", name: "Reviews", overlay: false, author: "Ines M." }, { id: "ports", name: "Ports", overlay: false }, { id: "pop", name: "Pop", overlay: true }] };
const file = () => JSON.parse(host.files[FILE] ?? "{}"), right = (page = {}, low = {}) => ({ v: 1, open: true, page, low });
/** What Herdr does once the file is written. */
const follow = async () => { await choices.queue; host.options = { ...file().layouts?.["herdr-kanade"] }; choices.settle(); };
const win = (open = {}) => ({ open: { ...open }, find: {}, all: {}, finding: "", held: null, inside: false, kept: [], flip(key) { this.open[key] = !this.open[key]; }, pick(f) { f(); } });
/** A window with these quota providers unfolded. */
const quotaWin = (...ids) => win(Object.fromEntries(ids.map(id => [`o-quota:${id}`, true])));
const cx = makeCx();
beforeEach(async () => { await choices.queue; choices.pending.clear(); choices.trouble = ""; Object.assign(host, { options: {}, shared: {}, files: {}, runs: [], spaces: [{ id: "a" }, { id: "b" }], focused: { space: "a", pane: "p1" }, settings: { ...host.settings, theme: "kanade-mocha" }, updates: { mode: "auto" }, fonts: ["Geist"] }); });

test("an option shows at once, is written, and leaves nothing at its default", async () => {
  for (const [key, o] of Object.entries(OPTIONS)) {
    const other = o.kind === "switch" ? !o.default : o.choices.find(choice => choice.value !== o.default).value;
    choose(key, other); assert.equal(choices.of(key), other, key); assert.ok(changed(key), key);
    await follow(); assert.deepEqual(file(), { layouts: { "herdr-kanade": { [key]: other } } }, key); assert.equal(choices.of(key), other, key);
    toDefault([key]); await follow(); assert.deepEqual(file(), {}, key); assert.ok(!changed(key), key);
  }
});
test("two quick choices end on the last, and what someone else wrote stays", async () => {
  host.files[FILE] = JSON.stringify({ zoom: 1.2, layouts: { other: { a: 1 } } });
  choose("density", "compact"); choose("density", "normal"); choose("strip", "bottom"); await choices.queue;
  assert.deepEqual(file(), { zoom: 1.2, layouts: { other: { a: 1 }, "herdr-kanade": { strip: "bottom" } } });
});
test("a file that isn't JSON is left alone: the choice goes back and says why", async () => {
  host.files[FILE] = "{ oops"; choose("motion", false); assert.equal(choices.of("motion"), false);
  await choices.queue; assert.equal(host.files[FILE], "{ oops"); assert.equal(choices.of("motion"), true); assert.match(choices.trouble, /valid JSON/);
  host.files[FILE] = "{}"; choose("motion", false); await choices.queue; assert.equal(choices.trouble, ""); assert.equal(file().layouts["herdr-kanade"].motion, false);
});
test("a write that never answers doesn't hold the next ones", async () => {
  choices.queue = new Promise(() => {}); choices.left = 1; choices.asked = Date.now() - 5000;
  choose("strip", "bottom"); await choices.queue; assert.equal(file().layouts["herdr-kanade"].strip, "bottom"); assert.equal(choices.left, 0);
});
test("the theme: null at its default, asked again when Herdr's own covers it", () => {
  setTheme("kanade-dark"); assert.equal(host.shared["kanade.theme"].name, "kanade-dark"); assert.ok(changed("theme"));
  setTheme("kanade-mocha"); assert.equal(host.shared["kanade.theme"], null);
  const now = Date.now; Date.now = () => now() + 60_000;
  try {
    host.settings.theme = "nord"; assert.deepEqual(themeNow(), { name: "kanade-mocha", over: "nord" }); assert.ok(changed("theme"));
    setTheme("kanade-mocha"); assert.ok(host.shared["kanade.theme"].at); assert.equal(themeNow().over, "");
  } finally { Date.now = now; }
});
test("the updates: what kanade-update would do alone is the default", () => {
  assert.equal(modeNow(), "notify"); setMode("auto"); assert.deepEqual(host.shared["kanade.updates"], { v: 1, mode: "auto" }); setMode("notify"); assert.equal(host.shared["kanade.updates"], null);
  host.updates = { mode: "off" }; assert.equal(modeNow(), "off"); setMode("notify"); assert.deepEqual(host.shared["kanade.updates"], { v: 1, mode: "notify" });
  assert.match(readFileSync(new URL("../mods/kanade-update/update/release.js", import.meta.url), "utf8"), /if \(herdrUpdates\?\.mode === "off" \|\| herdrUpdates\?\.off_because\) return "off";/);
});
test("the column: someone else's mods where they stand, one that is gone if it was on, an overlay offered off", () => {
  assert.deepEqual(columnOf(null, found).map(m => [m.id, m.on, m.author]), [["files", true, "Kanade"], ["sessions", true, "Kanade"], ["reviews", false, "Ines M."], ["ports", false, ""], ["pop", false, ""]]);
  const raw = { v: 1, on: { old: true, gone: false }, order: ["old", "gone", "sessions"] };
  assert.deepEqual(columnOf(raw, found).map(m => m.id).slice(0, 2), ["old", "sessions"]); assert.ok(columnOf(raw, found)[0].gone); assert.ok(!columnOf(raw, null)[0].gone);
  assert.ok(columnOf({ v: 1, on: { pop: true }, order: ["pop"] }, found).some(m => m.id === "pop"));
});
test("turned on, a mod stays where it was shown; moved, those not shown keep their place", () => {
  const on = turned(null, found, "ports", true); assert.deepEqual(columnOf(on, found).map(m => m.id), columnOf(null, found).map(m => m.id)); assert.equal(on.on.ports, true); assert.equal(on.on.reviews, undefined);
  const list = ["files", "notes", "sessions"]; assert.deepEqual(moved(list, "files", "sessions", true), ["notes", "sessions", "files"]); assert.deepEqual(moved(list, "sessions", "files", false), ["sessions", "files", "notes"]); assert.equal(moved(list, "files", "x", true), list);
  assert.deepEqual(reordered({ v: 1, on: {}, order: ["files", "gone", "notes", "sessions"] }, null, ["sessions", "files", "notes"]).order, ["sessions", "gone", "files", "notes"]);
});
test("a reset of the mods, then its undo: only what was chosen since stays", async () => {
  host.shared["kanade.found"] = found; host.shared["kanade.mods"] = { v: 1, on: { reviews: true, files: false, machine: false }, order: ["reviews", "files", "sessions"] }; host.shared["kanade.right"] = right({ a: "reviews", b: "sessions" });
  const was = structuredClone(host.shared); host.options = { quick_size: "75" }; host.files[FILE] = JSON.stringify({ layouts: { "herdr-kanade": { quick_size: "75" } } });
  reset("mods", "Mods"); await follow();
  assert.deepEqual(host.shared["kanade.mods"], { v: 1, on: {}, order: ["files", "sessions", "reviews"], tab: {} }); assert.deepEqual(file(), {}); assert.ok(!keysOf("mods").some(changed)); assert.notEqual(host.shared["kanade.right"].page.a, "reviews");
  // kanade-core may show another one meanwhile; the person turns one off.
  host.shared["kanade.right"].page.a = "files"; turn("files", false);
  await takeBack(); await follow();
  assert.deepEqual(host.shared["kanade.mods"], { v: 1, on: { reviews: true, files: false, machine: false }, order: was["kanade.mods"].order, tab: {} }); assert.deepEqual(host.shared["kanade.right"].page, { a: "reviews", b: "sessions" }); assert.equal(file().layouts["herdr-kanade"].quick_size, "75");
  await takeBack(); assert.equal(host.shared["kanade.mods"].on.files, false);
});
test("what a space shows goes back unless it was changed since", () => {
  const was = right({ a: "x", b: "notes" }), left = right({ a: "notes", b: "files" }), on = ["files", "notes", "sessions"];
  assert.deepEqual(rightBack(right({ a: "sessions", b: "sessions" }), was, left, on).page, { a: "x", b: "sessions" }); assert.deepEqual(rightBack(left, was, left, on).page, was.page);
  assert.ok(!columnChanged(null)); assert.ok(columnChanged({ v: 1, on: {}, order: ["notes"] })); assert.ok(!columnChanged({ v: 1, on: { machine: false }, order: [] }));
  assert.equal(columnReset({ v: 1, on: { machine: false }, order: [] }, { right: right(), on, follow: "space" }, ["a"]).mods.on.machine, false);
  assert.deepEqual(modsBack({ v: 1, on: {}, order: on }, { v: 1, on: { files: false }, order: on }, { v: 1, on: {}, order: on }).on, { files: false });
});
test("same everywhere starts with what is on screen", async () => {
  host.shared["kanade.right"] = right({ a: "sessions", b: "files", "*": "files" }, { "*": "files" }); choose("follow", "same"); await choices.queue;
  assert.equal(host.shared["kanade.right"].page["*"], "sessions"); assert.equal(host.shared["kanade.right"].low["*"], undefined); assert.equal(sameFrom({ right: right(), on: [], follow: "space" }, "notes", "files").low["*"], "files");
});

test("every key of a section has its row, a new option too", () => {
  OPTIONS.brand_new = { kind: "switch", label: "Brand new", icon: "zap", default: false }; SECTIONS.look.keys.push("brand_new");
  try {
    for (const { id } of sectionsNow()) { const keys = rowsIn(id, win()).map(row => row.key); assert.equal(new Set(keys).size, keys.length); for (const key of SECTIONS[id]?.keys ?? []) assert.ok(keys.includes(key.startsWith("mod:") ? `m-${key.slice(4)}` : `o-${key}`), key); }
    for (const id of Object.keys(MODS)) assert.ok(rowsIn("mods", win()).some(row => row.key === `m-${id}`), id);
  } finally { delete OPTIONS.brand_new; SECTIONS.look.keys.pop(); }
  assert.deepEqual(sectionsNow().map(s => s.id), ["look", "spaces", "right", "mods", "updates"]); host.shared["kanade.mods"] = { v: 1, on: { notes: false }, order: [] }; assert.ok(!sectionsNow().some(s => s.id === "notes"), "no Notes section, on or off");
});
test("a changed row offers its default three ways; a useless one says why and keeps its value", () => {
  host.options = { density: "compact", measures: "all" }; host.shared["kanade.mods"] = { v: 1, on: { machine: false }, order: [] };
  const row = rowsIn("look", win()).find(r => r.key === "o-density"); assert.equal(row.acts[0].id, "back"); assert.ok(row.keys.delete && row.keys.backspace && row.menu); assert.equal(rowsIn("look", win()).find(r => r.key === "o-strip"), undefined);
  const off = rowsIn("spaces", win()).find(r => r.key === "o-measures"); assert.equal(off.act, undefined); assert.equal(off.seg.off, true); assert.equal(off.seg.value, "all"); assert.match(off.desc, /machine row is off/);
});
test("an overlay in settings is offered off, any overlay, and chosen it turns on", () => {
  host.shared["kanade.found"] = { v: 1, mods: [{ id: "herdr-jj", name: "Jujutsu", overlay: true }, { id: "dialog", name: "Dialog", overlay: true }] };
  const rows = () => rowsIn("mods", win());
  for (const id of ["herdr-jj", "dialog"]) { const row = rows().find(r => r.key === `m-${id}`); assert.ok(row, id); assert.equal(row.check, false, id); }
  assert.equal(host.shared["kanade.mods"], undefined, "nothing turns it on by itself");
  rows().find(r => r.key === "m-herdr-jj").act(cx);
  assert.equal(host.shared["kanade.mods"].on["herdr-jj"], true); assert.equal(rows().find(r => r.key === "m-herdr-jj").check, true); assert.equal(rows().find(r => r.key === "m-dialog").check, false, "the other overlay stays off");
});
test("a mod opens a tab by default: in its Mods menu, kept through edits, reset and undo", async () => {
  host.shared["kanade.found"] = found;
  const row = id => rowsIn("mods", win()).find(r => r.key === `m-${id}`);
  const tabRow = id => row(id).menu.rows({ go: f => f }).find(r => r.key === "tab-default");
  assert.equal(row("notes"), undefined, "Notes is not offered any more");
  assert.equal(tabRow("sessions").name, "Open in tab by default"); assert.equal(tabRow("sessions").check, false);
  assert.equal(tabRow("quota"), undefined, "not a mod of the right column: nothing to open");
  tabRow("sessions").act(cx);
  assert.deepEqual(host.shared["kanade.mods"].tab, { sessions: true }); assert.equal(tabRow("sessions").check, true);
  tabRow("reviews").act(cx);
  assert.deepEqual(host.shared["kanade.mods"].tab, { sessions: true, reviews: true });
  assert.equal(host.shared["kanade.mods"].on.reviews, undefined, "setting it does not turn it on");
  assert.ok(columnChanged(host.shared["kanade.mods"]));
  turn("files", false); assert.deepEqual(host.shared["kanade.mods"].tab, { sessions: true, reviews: true }, "turning a mod off keeps it");
  assert.deepEqual(reordered(host.shared["kanade.mods"], found, ["sessions", "files"]).tab, { sessions: true, reviews: true }, "and so does reordering");
  reset("mods", "Mods"); await follow();
  assert.deepEqual(host.shared["kanade.mods"].tab, {}, "back to the defaults: the column again");
  await takeBack(); await follow();
  assert.deepEqual(host.shared["kanade.mods"].tab, { sessions: true, reviews: true }, "undone, it is back");
});
test("someone else's mod says so, and nothing turns it on by itself", () => {
  host.shared["kanade.found"] = found; const row = rowsIn("mods", win()).find(r => r.key === "m-reviews");
  assert.match(row.desc, /Someone else’s code/); assert.equal(row.check, false); assert.equal(host.shared["kanade.mods"], undefined); row.act(cx); assert.equal(host.shared["kanade.mods"].on.reviews, true);
});
test("a font: a few at first, what is typed, all of them; one that is gone keeps its choice", () => {
  const names = Array.from({ length: 200 }, (_, i) => ({ value: `F${i}`, label: `Family ${i}` })), list = [{ value: "@kanade", label: "Geist" }, { value: "@herdr", label: "Same as Herdr" }, ...names];
  assert.equal(familiesFor(list, "", "F150", false).length, 11); assert.equal(familiesFor(list, "", "F150", false).at(-1).value, "F150"); assert.equal(familiesFor(list, "", "@kanade", true), list); assert.deepEqual(familiesFor(list, " 15  fam", "", false).map(f => f.value), ["F15", "F115", ...Array.from({ length: 10 }, (_, i) => `F15${i}`)]); assert.equal(familiesFor(list, "zz", "", false).length, 0);
  host.shared["kanade.fonts"] = { v: 1, mono: "Gone Mono" }; const row = rowsIn("look", win()).find(r => r.key === "o-font:mono"); assert.equal(row.detail, "Gone Mono, not installed"); assert.match(row.desc, /JetBrains Mono stands in/); assert.equal(host.shared["kanade.fonts"].mono, "Gone Mono");
  toDefault(["font:mono"]); assert.deepEqual(host.shared["kanade.fonts"], { v: 1 });
});
test("updates: the line of kanade-update as it is; under the pointer an action that is over keeps its place, dead", () => {
  const w = win(), keys = () => rowsIn("updates", w).map(r => r.key);
  host.shared["kanade.update"] = { v: 1, state: "available", latest: "1.2.0", installed: "1.1.0", canUndo: true, notes: [{ version: "1.2.0", markdown: "x" }] };
  assert.deepEqual(keys(), ["o-updates", "u-now", "u-check", "u-apply", "u-undo", "u-notes"]); assert.equal(rowsIn("updates", w)[1].detail, "1.2.0 is available"); rowsIn("updates", w)[3].act(); assert.equal(host.runs.at(-1)[0], "kanade-update.apply");
  w.inside = true; host.shared["kanade.update"] = { v: 1, state: "updated", installed: "1.2.0", canUndo: true }; assert.deepEqual(keys(), ["o-updates", "u-now", "u-check", "u-apply", "u-undo", "u-notes"]);
  const n = host.runs.length; rowsIn("updates", w)[3].act(); assert.equal(host.runs.length, n); w.inside = false; assert.deepEqual(keys(), ["o-updates", "u-now", "u-check", "u-undo"]);
  w.inside = true; host.shared["kanade.update"] = { v: 1, state: "available", latest: "1.3.0", canUndo: true, error: "no" }; assert.deepEqual(keys(), ["o-updates", "u-now", "u-check", "u-undo", "u-apply", "u-notes"]); assert.equal(rowsIn("updates", w).at(-1).desc, "no");
});
test("quotas in Spaces: only the detected providers listed under Quotas, shown by default, toggled both ways", () => {
  detected();
  const found = detectedQuotas(), at = keysOf("spaces").indexOf("mod:quota");
  assert.deepEqual(found.map(p => p.id), ["codex", "claude", "future-one"], "in the summary's order, a future provider included without any list here");
  assert.deepEqual(keysOf("spaces").slice(at, at + 7), ["mod:quota", "quota:codex", `quota-window:${quotaWindowId("codex", "codex:primary")}`, `quota-window:${quotaWindowId("codex", "codex:secondary")}`, "quota:claude", `quota-window:${quotaWindowId("claude", "session")}`, "quota:future-one"], "each provider, then its windows");
  for (const key of keysOf("spaces")) assert.ok(rowsIn("spaces", quotaWin("codex", "claude", "future-one")).some(r => r.key === (key.startsWith("mod:") ? `m-${key.slice(4)}` : `o-${key}`)), key);
  const row = id => rowsIn("spaces", win()).find(r => r.key === `o-quota:${id}`);
  assert.deepEqual(found.map(p => [row(p.id).key, row(p.id).lv, row(p.id).icon, row(p.id).name, row(p.id).detail, row(p.id).check]),
    found.map(p => [`o-quota:${p.id}`, 1, "eye", p.name, "Visible", true]));
  assert.equal(row("antigravity"), undefined, "not detected, no row");
  row("codex").act(cx);
  assert.deepEqual([host.shared[HIDDEN], changed("quota:codex"), row("codex").check, row("codex").detail, row("codex").icon], [["codex"], true, false, "Hidden", "eye-off"]);
  assert.ok(row("codex"), "hidden, still detected and listed");
  row("codex").act(cx);
  assert.deepEqual([host.shared[HIDDEN], changed("quota:codex"), row("codex").detail], [[], false, "Visible"]);
  for (const { id } of found) row(id).act(cx);
  assert.deepEqual(host.shared[HIDDEN], found.map(p => p.id), "all detected hidden at once");
  row("claude").act(cx);
  assert.deepEqual(host.shared[HIDDEN], found.filter(p => p.id !== "claude").map(p => p.id), "and one back on its own");
});
test("quotas in Spaces: none detected, no provider rows — absent, empty or malformed alike", () => {
  for (const odd of [null, 3, "x", {}, { v: 2, providers: [{ id: "codex", name: "Codex" }] }, { v: 1, providers: [] }, { v: 1, providers: [null, { id: "", name: "No" }, { id: "codex" }] }]) {
    host.shared = odd === null ? {} : { "kanade.quota": odd };
    assert.deepEqual(keysOf("spaces").filter(key => key.startsWith("quota:")), [], JSON.stringify(odd));
    assert.deepEqual(rowsIn("spaces", win()).filter(r => r.key.startsWith("o-quota:")), [], JSON.stringify(odd));
    assert.ok(rowsIn("spaces", win()).some(r => r.key === "m-quota"), "Quotas itself stands");
  }
});
test("quotas: a provider gone for a while loses its row, not its choice — other changes keep it, its return too", async () => {
  detected();
  const row = id => rowsIn("spaces", win()).find(r => r.key === `o-quota:${id}`);
  row("codex").act(cx); row("claude").act(cx);
  assert.deepEqual(host.shared[HIDDEN], ["codex", "claude"]);
  quotaOf([{ id: "claude", name: "Claude Code" }]);
  assert.equal(row("codex"), undefined, "gone: no row");
  row("claude").act(cx);
  assert.deepEqual(host.shared[HIDDEN], ["codex"], "toggling another keeps the absent choice");
  choose("density", "compact"); await follow();
  assert.deepEqual(host.shared[HIDDEN], ["codex"], "and another setting changing does too");
  row("claude").act(cx);
  reset("spaces", "Spaces"); await follow();
  assert.deepEqual(host.shared[HIDDEN], ["codex"], "a Spaces reset while it is gone shows the detected ones and keeps its id");
  detected();
  assert.deepEqual([row("codex").detail, row("codex").check], ["Hidden", false], "back: hidden again, without being asked");
  await takeBack(); await follow();
  assert.deepEqual(host.shared[HIDDEN], ["codex", "claude"], "the undo re-hides claude beside the kept choice");
});
test("a hidden provider's row offers its default by pointer, key and menu", () => {
  detected();
  const row = () => rowsIn("spaces", win()).find(r => r.key === "o-quota:codex");
  for (const back of [r => r.acts[0].act(cx) && r.acts[0].id, r => { r.keys.delete(cx); }, r => { r.keys.backspace(cx); }, r => { r.menu.rows({ go: f => f })[0].act(cx); }]) {
    host.shared[HIDDEN] = ["codex"];
    const r = row();
    assert.deepEqual([r.acts[0].icon, r.acts[0].name, Boolean(r.keys.delete && r.keys.backspace), r.menu.rows({ go: f => f })[0].detail], ["rotate-ccw", "Back to default", true, "Del"]);
    back(r);
    assert.deepEqual([host.shared[HIDDEN], row().acts], [[], undefined], "shown again, in every way");
  }
});
test("quotas: a Spaces reset shows the detected ones, its undo re-hides only those still shown, beside what changed since", async () => {
  detected();
  host.shared[HIDDEN] = ["ghost", "claude"];
  reset("spaces", "Spaces"); await follow();
  assert.deepEqual([host.shared[HIDDEN], keysOf("spaces").some(changed)], [["ghost"], false], "shown, and an undetected id kept");
  rowsIn("spaces", win()).find(r => r.key === "o-quota:codex").act(cx);
  assert.deepEqual(host.shared[HIDDEN], ["ghost", "codex"]);
  await takeBack(); await follow();
  assert.deepEqual(host.shared[HIDDEN], ["ghost", "codex", "claude"], "claude re-hidden, codex's later hiding kept");
  const writes = host.writes ?? 0;
  await takeBack(); await follow();
  assert.equal(host.writes ?? 0, writes, "a second undo does nothing, and writes nothing");
  toDefault(["quota:future-one"]); setHiddenQuotas(["claude", "codex", "ghost"]);
  assert.equal(host.writes ?? 0, writes, "nothing to change writes nothing");
});
test("quota windows in Spaces: under their provider, shown by default, toggled on their own", () => {
  detected();
  const row = wid => rowsIn("spaces", quotaWin("codex", "claude")).find(r => r.key === `o-quota-window:${wid}`);
  const primary = row(quotaWindowId("codex", "codex:primary"));
  assert.deepEqual([primary.lv, primary.icon, primary.name, primary.detail, primary.check], [2, "eye", "5 hours", "Visible", true]);
  assert.equal(row(quotaWindowId("codex", "codex:secondary")).name, "Week");
  assert.equal(rowsIn("spaces", win()).filter(r => r.key.startsWith("o-quota-window:future-one")).length, 0, "a provider without windows lists none");
  primary.act(cx);
  assert.deepEqual([host.shared[HWINDOWS], changed(`quota-window:${quotaWindowId("codex", "codex:primary")}`)], [[quotaWindowId("codex", "codex:primary")], true]);
  assert.deepEqual([row(quotaWindowId("codex", "codex:primary")).detail, row(quotaWindowId("codex", "codex:primary")).check, row(quotaWindowId("codex", "codex:primary")).icon], ["Hidden", false, "eye-off"]);
  assert.deepEqual([host.shared[HIDDEN], row(quotaWindowId("codex", "codex:secondary")).check], [undefined, true], "the provider and the other window stand");
  row(quotaWindowId("codex", "codex:primary")).act(cx);
  assert.deepEqual([host.shared[HWINDOWS], row(quotaWindowId("codex", "codex:primary")).detail], [[], "Visible"]);
});
test("quota windows: under a hidden provider the row says so, cannot be toggled, and its own choice stands", () => {
  detected();
  const row = wid => rowsIn("spaces", quotaWin("codex")).find(r => r.key === `o-quota-window:${wid}`), wid = quotaWindowId("codex", "codex:primary");
  row(wid).act(cx);
  rowsIn("spaces", win()).find(r => r.key === "o-quota:codex").act(cx);
  const under = row(wid);
  assert.deepEqual([under.detail, under.check, under.act], ["With provider", false, undefined]);
  assert.match(under.desc, /provider is hidden/);
  assert.deepEqual(host.shared[HWINDOWS], [wid], "the window's own hiding is kept under the provider's");
  rowsIn("spaces", win()).find(r => r.key === "o-quota:codex").act(cx);
  assert.deepEqual([row(wid).detail, row(wid).check], ["Hidden", false], "the provider back: the window is hidden still, on its own");
  host.shared[HIDDEN] = ["codex"];
  assert.deepEqual([row(quotaWindowId("codex", "codex:secondary")).detail, row(quotaWindowId("codex", "codex:secondary")).check], ["With provider", false], "even a shown window reads as hidden with its provider — never as visible");
});
test("quota windows: a Spaces reset shows provider and windows; its undo re-hides only those still shown", async () => {
  detected();
  host.shared[HIDDEN] = ["claude", "ghost"];
  host.shared[HWINDOWS] = [quotaWindowId("codex", "codex:primary"), quotaWindowId("ghost", "w")];
  reset("spaces", "Spaces"); await follow();
  assert.deepEqual([host.shared[HIDDEN], host.shared[HWINDOWS]], [["ghost"], [quotaWindowId("ghost", "w")]], "shown, undetected choices kept");
  assert.ok(!keysOf("spaces").some(changed));
  rowsIn("spaces", quotaWin("claude")).find(r => r.key === `o-quota-window:${quotaWindowId("claude", "session")}`).act(cx);
  await takeBack(); await follow();
  assert.deepEqual(host.shared[HIDDEN], ["ghost", "claude"], "the provider re-hidden");
  assert.deepEqual(host.shared[HWINDOWS], [quotaWindowId("ghost", "w"), quotaWindowId("claude", "session"), quotaWindowId("codex", "codex:primary")], "the window re-hidden beside the one hidden since");
});
test("quota windows: a gone window loses its row, not its choice", () => {
  detected();
  const row = wid => rowsIn("spaces", quotaWin("codex")).find(r => r.key === `o-quota-window:${wid}`), wid = quotaWindowId("codex", "codex:primary");
  row(wid).act(cx);
  quotaOf([{ id: "codex", name: "Codex", windows: [{ id: "codex:secondary", name: "Week" }] }]);
  assert.equal(row(wid), undefined, "gone: no row");
  assert.deepEqual(hiddenWindowIds(), [wid], "its choice is kept");
  row(quotaWindowId("codex", "codex:secondary")).act(cx);
  assert.deepEqual(host.shared[HWINDOWS], [wid, quotaWindowId("codex", "codex:secondary")], "toggling another keeps it");
  detected();
  assert.deepEqual([row(wid).detail, row(wid).check], ["Hidden", false], "back: hidden again, without being asked");
});
test("a hidden window's row offers its default by pointer, key and menu", () => {
  detected();
  const row = () => rowsIn("spaces", quotaWin("codex")).find(r => r.key === `o-quota-window:${quotaWindowId("codex", "codex:primary")}`);
  for (const back of [r => r.acts[0].act(cx) && r.acts[0].id, r => { r.keys.delete(cx); }, r => { r.keys.backspace(cx); }, r => { r.menu.rows({ go: f => f })[0].act(cx); }]) {
    host.shared[HWINDOWS] = [quotaWindowId("codex", "codex:primary")];
    const r = row();
    assert.deepEqual([r.acts[0].icon, r.acts[0].name, Boolean(r.keys.delete && r.keys.backspace), r.menu.rows({ go: f => f })[0].detail], ["rotate-ccw", "Back to default", true, "Del"]);
    back(r);
    assert.deepEqual([host.shared[HWINDOWS], row().acts], [[], undefined], "shown again, in every way");
  }
});
test("a window dropped too low opens where a few rows can be used, whatever the height", async () => {
  const { lowest } = await import(`${from}window.js`); assert.equal(lowest(900), 610); assert.ok(lowest(700) < lowest(900)); assert.equal(lowest(200), 0);
});
test("the dialog: 640 wide at most, and no taller than 700, 80% of the window, or the room below where it stands", async () => {
  const { MARGIN, SETTINGS_WIDTH, SETTINGS_MAX_HEIGHT, settingsWidth, settingsMaxHeight } = await import(`${from}window.js`);
  assert.equal(SETTINGS_WIDTH, 640);
  for (const width of [1440, 680, 656, 600, 320]) {
    assert.equal(settingsWidth(width) + 2 * MARGIN, Math.min(680, width), "both shadow margins fit");
  }
  assert.equal(SETTINGS_MAX_HEIGHT, 700);
  assert.equal(settingsMaxHeight(900, 106), 700, "the cap, under 80% and under the room below");
  assert.equal(settingsMaxHeight(700, 78), 560, "80% of a short window");
  assert.equal(settingsMaxHeight(801, 0), 640, "80%, rounded down");
  assert.equal(settingsMaxHeight(1200, 900), 272, "only the room below the anchor, footer included in what the room must hold");
  assert.equal(settingsMaxHeight(900, 106, 100), 666, "lifted down while standing there, it takes less");
});
test("every page breathes: room above each row, more between groups", () => {
  detected();
  for (const { id } of sectionsNow()) {
    const rows = rowsIn(id, quotaWin("codex", "claude"));
    assert.ok(rows.length, id);
    for (const row of rows) assert.ok((row.gap ?? 0) >= ROW_GAP, `${id} ${row.key}`);
  }
  const spaces = rowsIn("spaces", quotaWin("codex"));
  assert.ok(spaces.find(r => r.key === "m-quota").gap >= GROUP_GAP, "before the Quotas group");
  assert.ok(spaces.find(r => r.key === "o-quota:codex").gap >= 10, "before the first provider");
  assert.ok(rowsIn("mods", win()).find(r => r.key === "group-Elsewhere").gap >= GROUP_GAP, "the Elsewhere group");
  host.shared["kanade.update"] = { v: 1, state: "available", latest: "1.2.0", installed: "1.1.0", canUndo: true, notes: [{ version: "1.2.0", markdown: "x" }] };
  assert.ok(rowsIn("updates", win()).find(r => r.key === "u-check").gap >= GROUP_GAP, "the update actions stand apart from the state");
});
test("quotas in Spaces: folded by default, unfolding and showing are independent, no chevron without windows", () => {
  detected();
  const w = win(), rows = () => rowsIn("spaces", w), codex = () => rows().find(r => r.key === "o-quota:codex");
  assert.equal(rows().some(r => r.key.startsWith("o-quota-window:")), false, "no window row while folded");
  assert.deepEqual([codex().open, typeof codex().unfold, codex().detail], [false, "function", "Visible"]);
  assert.match(codex().title, /unfold to choose its windows/);
  const future = rows().find(r => r.key === "o-quota:future-one");
  assert.deepEqual([future.unfold, future.open], [undefined, undefined], "nothing to unfold, no chevron");
  codex().unfold(cx);
  assert.deepEqual([w.open["o-quota:codex"], codex().open, host.shared[HIDDEN]], [true, true, undefined], "unfolding hides nothing");
  assert.ok(rows().some(r => r.key === `o-quota-window:${quotaWindowId("codex", "codex:primary")}`));
  codex().act(cx);
  assert.deepEqual([host.shared[HIDDEN], w.open["o-quota:codex"], codex().open], [["codex"], true, true], "hiding leaves it unfolded");
  assert.deepEqual([rows().find(r => r.key === `o-quota-window:${quotaWindowId("codex", "codex:primary")}`).detail, rows().find(r => r.key === `o-quota-window:${quotaWindowId("codex", "codex:primary")}`).act], ["With provider", undefined]);
  codex().unfold(cx);
  assert.deepEqual([codex().open, w.open["o-quota:codex"], rows().some(r => r.key.startsWith("o-quota-window:"))], [false, false, false], "folded again, its windows gone");
  codex().act(cx);
  assert.deepEqual([host.shared[HIDDEN], codex().detail, w.open["o-quota:codex"]], [[], "Visible", false], "shown again, still folded");
});
test("quotas in Spaces: Right unfolds and Left folds on the row, Enter and Space show and hide, all without crossing", async () => {
  const { Nav } = await import(`${from}nav.js`), { List } = await import(`${from}list.js`);
  detected();
  const w = win(), list = new List({ id: "kbd" }), nav = new Nav(cx, () => [list], {}), show = () => list.set(rowsIn("spaces", w));
  show(); nav.focus("o-quota:codex");
  assert.equal(nav.step("right", false, cx), true); assert.deepEqual([w.open["o-quota:codex"], host.shared[HIDDEN]], [true, undefined], "Right unfolds only");
  show(); assert.equal(nav.step("enter", false, cx), true); assert.deepEqual([host.shared[HIDDEN], w.open["o-quota:codex"]], [["codex"], true], "Enter hides only");
  show(); assert.equal(nav.step("left", false, cx), true); assert.deepEqual([w.open["o-quota:codex"], host.shared[HIDDEN]], [false, ["codex"]], "Left folds only");
  show(); assert.equal(nav.step("space", false, cx), true); assert.deepEqual([host.shared[HIDDEN], Boolean(w.open["o-quota:codex"])], [[], false], "Space shows only");
  show(); nav.focus("o-quota:future-one"); assert.equal(nav.step("right", false, cx), false, "Right on a provider without windows does nothing");
});
