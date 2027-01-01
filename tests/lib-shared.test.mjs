import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { byId, host, makeCx, tick, tree } from "./lib-stubs.mjs";
const O = await import("../lib/options.js"), F = await import("../lib/fonts.js"), M = await import("../lib/mods.js"), R = await import("../lib/right.js"), P = await import("../lib/page.js"), K = await import("../lib/kids.js");
const { moving, once } = await import("../lib/motion.js"), { sizesOf } = await import("../lib/sizes.js"), T = await import("../lib/time.js"), S = await import("../lib/segment.js"), X = await import("../lib/text.js");
const { worst, stateOf, shapeOf } = await import("../lib/bar.js"), { stripWidths, gauge } = await import("../lib/gauge.js"), I = await import("../lib/icon.js"), { paletteOf } = await import("../lib/theme.js"), { names } = await import("../lib/names.js");
const { keyText, shortcut } = await import("../lib/keys.js"), { topPane, paneMap } = await import("../lib/pane-map.js"), { hourParts, HISTORY_KEY, StateRecorder } = await import("../lib/history.js"), { listen, Signal } = await import("../lib/bus.js"), { Arms } = await import("../lib/arm.js");

beforeEach(() => Object.assign(host, { options: {}, shared: {}, files: {}, runs: [], timers: [], layout: null, writes: 0, fonts: ["Geist"], select: null }));

test("options: the default without a valid choice, and a default leaves settings.json", async () => {
  assert.equal(O.option("density"), "normal"); host.options = { density: "huge", motion: false }; assert.equal(O.option("density"), "normal"); assert.equal(O.option("motion"), false);
  host.shared.layout = "herdr-kanade"; host.files["/app/settings.json"] = '{"zoom":1,"layouts":{"other":{"a":1}}}';
  await O.setOption("density", "compact"); assert.deepEqual(JSON.parse(host.files["/app/settings.json"]), { zoom: 1, layouts: { other: { a: 1 }, "herdr-kanade": { density: "compact" } } });
  await O.setOption("density", "normal"); assert.deepEqual(JSON.parse(host.files["/app/settings.json"]), { zoom: 1, layouts: { other: { a: 1 } } });
  await assert.rejects(O.setOption("density", "huge")); host.files["/app/settings.json"] = "{oops"; await assert.rejects(O.setOption("motion", false)); assert.equal(host.files["/app/settings.json"], "{oops");
});

test("options: what Herdr accepts in a layout, and no theme nor stacked column", () => {
  const all = O.layoutOptionsOf();
  assert.equal(all.theme, undefined); assert.equal(all.right, undefined);
  for (const [key, o] of Object.entries(all)) {
    assert.match(key, /^[a-z_][a-z0-9_]*$/); assert.ok(o.label); assert.equal(o.icon, undefined);
    if (o.kind === "choice") { assert.ok(o.choices.length >= 2 && o.choices.length <= 6); assert.ok(o.choices.some(c => c.value === o.default)); for (const value of Object.keys(o.set ?? {})) assert.ok(o.choices.some(c => c.value === value)); }
    else assert.equal(typeof o.default, "boolean");
  }
  const listed = Object.values(O.SECTIONS).flatMap(s => s.keys).filter(key => Object.hasOwn(O.OPTIONS, key));
  assert.deepEqual([...listed].sort(), Object.keys(O.OPTIONS).sort(), "every option is in one section");
  assert.deepEqual(all.pane_gaps.set[0].main.content.pane, { gap: 0, corners: null, border: { width: 1, color: "border" } });
  assert.equal(O.idle("measures", { machine: false }) !== "", true); assert.equal(O.idle("density"), "");
});

test("fonts: kanade's, Herdr's or a family; one that is gone gives the default and stays chosen", () => {
  const have = ["Geist", "Comfortaa", "Fira Code"];
  assert.deepEqual(F.fontFields(null, have), { ui_font: "Geist", font: "JetBrains Mono" });
  const raw = F.withFont(F.withFont(null, "ui", "Comfortaa"), "mono", F.SAME);
  assert.deepEqual(raw, { v: 1, ui: "Comfortaa", mono: F.SAME }); assert.deepEqual(F.fontFields(raw, have), { ui_font: "Comfortaa" });
  assert.deepEqual(F.fontNow("ui", raw, ["Geist"]), { choice: "Comfortaa", family: "Geist", missing: true }); assert.match(F.fontSaid("ui", raw, ["Geist"]), /not installed/);
  assert.deepEqual(F.withFont(raw, "ui", F.OWN), { v: 1, mono: F.SAME }); assert.deepEqual(F.readFonts({ v: 1, ui: 3, mono: "" }), { v: 1 });
  const list = F.fontList("mono", null, have).map(x => x.value); assert.deepEqual(list.slice(0, 2), [F.OWN, F.SAME]); assert.ok(list.indexOf("Fira Code") < list.indexOf("Comfortaa"));
});

test("ordering third-party mods never opts them in through inherited properties", () => {
  const ids = ["constructor", "toString"], found = { v: 1, mods: ids.map(id => ({ id })) };
  const ordered = M.withOrder(null, ids);
  assert.deepEqual(M.modsOn(ordered, found), ["files", "sessions"]);
  for (const id of ids) {
    assert.equal(M.isOn(id, ordered), false);
    assert.equal(M.modsOn(M.withMod(ordered, id, true), found)[0], id);
  }
});

test("mods: on, order, someone else's", () => {
  assert.deepEqual(M.modsOn(null), ["files", "sessions"]); assert.ok(M.isOn("quota", null)); assert.equal(M.isOn("gitlab", null), false); assert.equal(M.isOn("notes", null), false, "notes is no longer a mod of the layout");
  const off = M.withMod(null, "files", false); assert.deepEqual(M.modsOn(off), ["sessions"]); assert.deepEqual(M.withMod(off, "files", true).on, {});
  const more = M.withMod(null, "gitlab", true); assert.deepEqual(M.modsOn(more), ["files", "sessions", "gitlab"]);
  assert.deepEqual(M.modsOn(more, { v: 1, mods: [] }), ["files", "sessions"], "its folder is gone"); assert.ok(M.isOn("gitlab", more)); assert.deepEqual(M.modsOn(more, { v: 1, mods: [{ id: "gitlab" }] }).at(-1), "gitlab");
  assert.deepEqual(M.withMove(more, "gitlab", -1).order, ["files", "gitlab", "sessions"]); assert.deepEqual(M.modsOn(M.withMove(null, "files", 1)), ["sessions", "files"]);
  assert.deepEqual(M.withMove(null, "files", -1).order, ["files", "sessions"]);
  assert.deepEqual(M.faceOf("gitlab-reviews", { icon: "mods/gitlab-reviews/i.svg" }), { name: "Gitlab reviews", icon: "mods/gitlab-reviews/i.svg", own: false }); assert.equal(M.faceOf("x", null).icon, "puzzle");
});

test("mods: a tab by default, per mod, kept through every other edit", () => {
  assert.deepEqual(M.readMods(null).tab, {}); assert.equal(M.tabOf("notes", null), false); assert.equal(M.tabOf("", null), false); assert.equal(M.tabOf("constructor", null), false);
  const tabbed = M.withTab(null, "notes", true); assert.equal(M.tabOf("notes", tabbed), true); assert.deepEqual(tabbed.tab, { notes: true }); assert.deepEqual(tabbed.on, {}); assert.deepEqual(tabbed.order, ["files", "sessions"]);
  // Someone else's mod, even one whose folder is gone: the choice waits for it, like `on` and `order` do.
  const external = M.withTab(tabbed, "gone-tool", true); assert.equal(M.tabOf("gone-tool", external), true); assert.equal(M.tabOf("notes", external), true);
  assert.equal(M.tabOf("notes", M.withMod(external, "files", false)), true, "turning another mod off keeps it");
  assert.equal(M.tabOf("notes", M.withMod(external, "notes", false)), true, "turning the mod itself off keeps it");
  assert.equal(M.tabOf("gone-tool", M.withOrder(external, ["sessions", "notes", "files"])), true, "reordering keeps it");
  assert.equal(M.tabOf("notes", M.withMove(external, "notes", 1)), true, "moving keeps it");
  assert.deepEqual(M.withTab(external, "notes", false).tab, { "gone-tool": true }, "false takes its entry out: the column again");
  assert.deepEqual(M.withTab(external, "", true), M.readMods(external), "no id, no change");
  assert.deepEqual(M.readMods({ v: 1, on: {}, order: [], tab: { notes: true, files: false, sessions: "yes", "": true } }).tab, { notes: true }, "only true entries, by id");
  assert.deepEqual(M.readMods({ v: 2, tab: { notes: true } }).tab, {}, "another version starts over");
  M.setTab("sessions", true); assert.equal(M.tabOf("sessions"), true); assert.equal(host.writes, 1);
  M.setTab("sessions", false); assert.equal(M.tabOf("sessions"), false); assert.deepEqual(host.shared[M.KEY].tab, {});
});

test("mods: an icon chosen for a mod, else its own; reset brings its own back", () => {
  assert.equal(M.MOD_ICONS, "kanade.modIcons");
  assert.deepEqual(M.readModIcons({ files: "folder-open", gitlab: "nope", x: 3, "": "house" }), { files: "folder-open" });
  assert.deepEqual(M.readModIcons(null), {}); assert.deepEqual(M.readModIcons(["house"]), {}); assert.deepEqual(M.readModIcons("house"), {});
  assert.equal(M.modIconOf("files", { files: "house" }), "house"); assert.equal(M.modIconOf("toString", {}), undefined); assert.equal(M.modIconOf("constructor", {}), undefined);
  const chosen = M.withModIcon(null, "notes", "lamp"); assert.deepEqual(chosen, { notes: "lamp" });
  assert.deepEqual(M.withModIcon(chosen, "notes", null), {}); assert.deepEqual(M.withModIcon(chosen, "notes", undefined), {});
  assert.deepEqual(M.withModIcon(chosen, "notes", "nope"), chosen); assert.deepEqual(M.withModIcon(chosen, "", "house"), chosen); assert.deepEqual(M.withModIcon(chosen, "notes", ""), chosen);
  const proto = M.withModIcon(null, "__proto__", "house");
  assert.equal(Object.hasOwn(proto, "__proto__"), true); assert.equal(proto["__proto__"], "house"); assert.equal(Object.getPrototypeOf(proto), Object.prototype); assert.equal({}.house, undefined);
  assert.equal(JSON.parse(JSON.stringify(proto))["__proto__"], "house");
  M.setModIcon("files", "house"); assert.equal(host.writes, 1); assert.deepEqual(host.shared[M.MOD_ICONS], { files: "house" });
  M.setModIcon("files", "house"); M.setModIcon("files", "nope"); M.setModIcons({ files: "house", extra: "nope" }); assert.equal(host.writes, 1, "unchanged writes nothing");
  M.setModIcon("files", null); assert.equal(host.writes, 2); assert.deepEqual(host.shared[M.MOD_ICONS], {});
  M.setModIcon("files", null); assert.equal(host.writes, 2, "resetting with no override writes nothing");
  assert.equal(M.faceOf("files").icon, "folder");
  host.shared[M.MOD_ICONS] = { files: "lamp", gitlab: "rocket", "gitlab-reviews": "nope" };
  assert.deepEqual(M.faceOf("files"), { name: "Files", icon: "lamp", own: true });
  assert.equal(M.faceOf("gitlab", { icon: "mods/gitlab/i.svg" }).icon, "rocket");
  assert.equal(M.faceOf("gitlab-reviews", { icon: "mods/gitlab/i.svg" }).icon, "mods/gitlab/i.svg", "an icon a space cannot have is not taken");
  assert.equal(M.faceOf("gitlab", { icon: "mods/gitlab/i.svg" }, null, {}).icon, "mods/gitlab/i.svg", "reset: its own svg again");
  assert.equal(M.faceOf("files", undefined, undefined, {}).icon, "folder", "reset: a builtin's own again");
  assert.equal(M.faceOf("constructor", null, null, {}).icon, "puzzle");
});

test("right: a page for each space, a half below, and what takes the place of what goes", () => {
  const on = ["files", "notes", "sessions"], o = (right, more) => ({ right: R.readRight(right), on, follow: "space", ...more });
  assert.equal(R.pageNow("s", o(null)), "files"); let r = R.withPage("s", "notes", o(null)); assert.equal(R.pageNow("s", o(r)), "notes"); assert.equal(R.pageNow("t", o(r)), "files");
  r = R.withLow("s", "notes", o(r)); assert.deepEqual([R.pageNow("s", o(r)), R.lowNow("s", o(r))], ["sessions", "notes"]); r = R.withSwap("s", o(r)); assert.deepEqual([R.pageNow("s", o(r)), R.lowNow("s", o(r))], ["notes", "sessions"]);
  assert.equal(R.pageNow("s", o(R.withPage("s", "sessions", o(r)))), "notes", "the one below stays there");
  const left = { on: ["files", "sessions"] }; r = R.withoutMod("notes", o(r)); assert.deepEqual([R.pageNow("s", o(r, left)), R.lowNow("s", o(r, left))], ["files", "sessions"]);
  assert.equal(R.lowNow("s", o(R.withLow("s", null, o(r)))), null); assert.equal(R.lowNow("s", o(r, { on: ["sessions"] })), null); assert.equal(R.noBelow(true, o(r, { on: ["files"] })), "needs two mods");
  assert.equal(R.pageNow("any", o({ v: 1, page: { "*": "notes" } }, { follow: "same" })), "notes");
  assert.equal(R.withHeld(["a", "b"], o(null)).page.b, "files"); assert.equal(R.pageNow("s", o(null, { on: [] })), null);
});

test("news: written once for the same words; someone else's are read as they are", () => {
  R.publish("files", { text: "3 to do", state: "late" }); R.publish("files", { text: "3 to do", state: "late" }); assert.equal(host.writes, 1); assert.deepEqual(host.shared["kanade.news.files"], { text: "3 to do", state: "late" });
  host.shared["gitlab.news"] = { text: "2", state: "purple", rev: 4 }; assert.deepEqual(R.newsOf("gitlab"), { text: "2", state: null, rev: 4 }); assert.equal(R.markOf(R.newsOf("gitlab")), "4");
});

test("page: axis keeps position and opacity together, not the generic slide or hover timings", () => {
  const page = new P.Page("a"), draw = () => byId(page.root("page", 320), "page/a");
  host.shared[P.KEY] = { stack: "x", phase: "out", from: "a", to: "b", dir: 1, n: 1, at: Date.now() };
  const out = { duration: 60, easing: "ease-in" }, enter = { duration: 160, easing: "ease-out" };
  assert.deepEqual(draw().moves, { left: out, opacity: out });
  host.shared[P.KEY].phase = "back";
  assert.deepEqual(draw().moves, { left: enter, opacity: enter });
  host.options.motion = false;
  assert.deepEqual(draw().moves, {});
});

test("page: out, in, back, and at rest whatever was missed", () => {
  const s = { stack: "x", phase: "out", from: "a", to: "b", dir: 1, n: 3, at: 1000 };
  assert.deepEqual(P.stand(s, "a", 0, 1010), { left: -24, opacity: 0, ms: 60, easing: "ease-in" }); assert.equal(P.stand(s, "b", 0, 1010).left, 0);
  assert.equal(P.stand({ ...s, phase: "in" }, "b", 2, 1010).left, 40); assert.equal(P.stand({ ...s, phase: "in", dir: -1 }, "b", 2, 1010).left, -40);
  assert.equal(P.stand({ ...s, phase: "in" }, "b", 3, 1010).opacity, 1, "laid out: it comes to rest"); assert.equal(P.stand({ ...s, phase: "back" }, "a", 0, 1010).opacity, 1); assert.equal(P.stand(s, "a", 0, 1400).opacity, 1, "late"); assert.equal(P.readSlide({ phase: "in" }), null);
});

const strip = slides => { host.layout = { children: [{ id: "st", active: "a", children: [] }] }; host.select = ({ child }) => { host.layout.children[0].active = child; }; const cx = makeCx(); return { cx, pages: new P.Pages({ stack: "st", slides }) }; };
test("strip: the last click wins, and a page asked back while it leaves is told so", () => {
  let { cx, pages } = strip(); pages.go("b", 1, cx); assert.equal(pages.now(), "b"); assert.equal(pages.shown(), "a"); assert.equal(host.shared[P.KEY].phase, "out");
  pages.go("c", 1, cx); assert.equal(host.timers.length, 1, "one wait"); tick(cx); assert.equal(pages.shown(), "c"); assert.equal(host.shared[P.KEY].to, "c"); tick(cx); assert.equal(host.shared[P.KEY], null);
  ({ cx, pages } = strip()); pages.go("b", 1, cx); pages.go("a", -1, cx); tick(cx); assert.equal(pages.shown(), "a"); assert.equal(host.shared[P.KEY].phase, "back");
});
test("strip: nobody waits for a page that doesn't slide, nor without motion", () => {
  let { cx, pages } = strip(id => id !== "a"); pages.go("b", 1, cx); assert.equal(pages.shown(), "b"); assert.equal(host.shared[P.KEY].phase, "in");
  host.options = { motion: false }; host.shared = {}; ({ cx, pages } = strip()); pages.go("b", 1, cx); assert.equal(pages.shown(), "b"); assert.equal(host.shared[P.KEY] ?? null, null);
});

test("kids: read whatever is there, only those whose terminal lives, written when changed", () => {
  const kid = { id: "claude:t7:1", root: "t7", parent: "t7", name: "Look", type: "scout", status: "working", since: 5, program: "claude", can: ["read", "rm"], source: { file: "/x" } };
  K.publishKids([kid, { ...kid, id: "2", parent: "claude:t7:1" }]); K.publishKids([kid, { ...kid, id: "2", parent: "claude:t7:1" }]); assert.equal(host.writes, 1);
  assert.deepEqual(K.readKids().map(k => k.parent), ["t7", "claude:t7:1"]); assert.deepEqual(K.readKids()[0].can, ["read"]); assert.equal(K.liveKids(["t8"]).length, 0); assert.equal(K.kidsUnder("t7").length, 1); assert.equal(K.kidsOf("t7").length, 2);
  assert.deepEqual(K.readKids({ v: 1, kids: [null, { id: "x" }, { ...kid, status: "?" }] }), []); assert.deepEqual(K.readKids({ v: 2 }), []);
  K.stopKid(kid); assert.equal(K.kidAsked()?.id, kid.id); assert.equal(K.kidAsked(host.shared[K.ASK], Date.now() + 20_000), null);
});

test("states: the most urgent, and their shapes tell them apart without colour", () => {
  assert.equal(worst(["working", null, "done"]), "done"); assert.equal(worst(["done", "blocked"]), "blocked"); assert.equal(worst(["idle", "late"]), null); assert.equal(stateOf("idle"), null);
  const s = sizesOf("normal"); assert.deepEqual(["working", "blocked", "done"].map(x => shapeOf(x, s)).map(x => [x.width, x.height]), [[3, 10], [5, 28], [3, 22]]); assert.equal(shapeOf("late", s).width, 3);
});

test("sizes: targets of 24 px at least", () => { for (const d of ["normal", "compact"]) { const s = sizesOf(d); assert.ok(Math.min(s.row - 2, s.act, s.seg, s.tool) >= 24); } assert.equal(sizesOf("?").row, 30); });
test("times: minutes, never seconds", () => { assert.deepEqual([0, 59e3, 60e3, 3599e3, 36e5, 864e5].map(T.ago), ["now", "now", "1 min", "59 min", "1 h", "1 d"]); assert.equal(T.ago(null), ""); assert.equal(T.since(0), ""); });
test("motion is read once for a drawing", () => { assert.equal(once(() => { host.options = { motion: false }; return moving(); }), true); assert.equal(moving(), false); });

test("text: measured in the font in use, and larger than any usual font until then", () => {
  assert.equal(X.measured(), false); assert.ok(X.textWidth("Weekly", 13) > 13 * 6 * 0.6); const cx = makeCx(), [box] = X.ruler("r");
  for (const e of tree(box)) if (e.on.on_size_change) e.on.on_size_change({ width: e.kids[0].length * 100 }, cx);
  assert.ok(X.measured()); assert.equal(cx.notified, 1); assert.equal(X.textWidth("abcd", 10), 20); assert.equal(X.ruler("r").length, 0); assert.ok(X.textWidth("中", 10) > 10);
});
test("segments: as wide as their words, then tighter, never under 28 px", () => {
  assert.deepEqual(S.choiceWidths([5, 60]), [28, 78]); assert.deepEqual(S.choiceWidths([60, 60], 140), [68, 68]); assert.ok(S.choiceWidths([200, 60, 5], 200).every(w => w >= 28));
  assert.equal(S.beside({ value: "a", choices: [["a", ""], ["b", ""]], set() {} }, 1), "b"); assert.equal(S.beside({ value: "a", choices: [["a", ""]], off: true, set() {} }, 1), null);
});
test("gauges: the notch, the crossed limit, an hour as wide as its room", () => {
  const root = gauge({ value: 86, limit: 80, past: true }, { id: "g", width: 200, notch: "#111111" }); assert.equal(byId(root, "g/value").set.w, 172); assert.equal(byId(root, "g/past").set.opacity, 1); assert.equal(root.kids.at(-1).set.left, 158);
  assert.equal(Math.round(stripWidths([1, 0.01, 59], 206).reduce((a, b) => a + b, 0)), 202); assert.ok(stripWidths([1, 0.01, 59], 206).every(w => w >= 2));
});
test("icons: a file by its name, a space's own and nobody else's", () => {
  assert.deepEqual(["a/b.test.ts", "x.tsx", "README.md", "Makefile", ".env.local"].map(p => I.fileIcon(p)), ["flask-conical", "atom", "book-open", "file-text", "key-round"]); assert.equal(I.fileIcon("src", true, true), "folder-open");
  const order = ["a", "b", "c"], all = order.map(id => I.spaceIcon(id, { b: "house" }, order)); assert.equal(all[1], "house"); assert.equal(new Set(all).size, 3); assert.equal(I.spaceIcon("a", { b: "house" }, order), all[0]); assert.equal(I.drawing({ key: "shell", icon: "x.svg" }).path.endsWith("terminal.svg"), true);
});
test("colours: kanade's two own are worked out for another theme, and nothing is missing without one", () => { const p = paletteOf({ chrome: "#000000", blocked: "#ff0000", popover: "#000000", raised: "#ffffff" }); assert.equal(p.tint, "#1c0000"); assert.equal(p.popover_hover, "#808080"); assert.ok(Object.values(paletteOf(null)).every(c => /^#/.test(c))); });
test("names: the real ones, or always the same made-up one", () => { assert.equal(names("space", "secret"), "secret"); host.options = { hide_names: true }; assert.notEqual(names("space", "secret"), "secret"); assert.equal(names("space", "secret"), names("project", "Secret ")); assert.equal(names("branch", "main"), "main"); assert.equal(names("label", "Claude Code", "Claude Code"), "Claude Code"); assert.equal(names("path", "/home/me"), "~"); assert.ok(!names("path", "/home/me/secret/x", "secret").includes("secret")); });
test("shortcuts: as the person has them, the layout's own first", () => { host.keys = [{ section: "global", keys: "ctrl-shift-t", action: "tab.new" }, { section: "layout:herdr-kanade", keys: "ctrl-shift-k", action: "kanade-core.go" }, { section: "global", keys: "ctrl-shift-k", action: "mod.open:picker" }]; assert.equal(shortcut("tab.new"), "Ctrl Shift T"); assert.equal(shortcut("kanade-core.go"), "Ctrl Shift K"); assert.equal(shortcut("mod.open:picker"), ""); assert.equal(keyText("ctrl--"), "Ctrl -"); assert.equal(keyText("cmd-shift-up", true), "⌘⇧↑"); });
test("panes: the one in the top corner", () => { const leaf = id => ({ id, type: "block", content: { terminal: id } }), map = paneMap({ type: "column", children: [{ type: "row", children: [leaf("a"), leaf("b")] }, leaf("c")] }); assert.equal(topPane(map), "b"); assert.equal(topPane(map, "left"), "a"); assert.equal(topPane(null), null); assert.equal(paneMap({ type: "stack" }), null); });
test("history: an hour, with its holes", () => { const now = 36e5 * 10, rec = new StateRecorder(), h = rec.observe(null, [{ address: "t1", status: "working", since: now - 6e5 }], now); assert.equal(HISTORY_KEY, "kanade.stateHistory"); assert.deepEqual(hourParts(h, "t1", now).map(([s, m]) => [s, Math.round(m)]), [[null, 50], ["working", 10]]); assert.equal(hourParts(null, "t1", now)[0][1], 60); });
test("signals run in the view that listens, one failure doesn't stop it", async () => { const cx = makeCx(), s = new Signal(), got = [], error = console.error; console.error = () => {}; listen(cx, s, v => { if (v === 1) throw new Error("x"); got.push(v); }); s.send(1); s.send(2); await new Promise(r => setTimeout(r, 5)); s.send(3); await new Promise(r => setTimeout(r, 5)); console.error = error; assert.deepEqual(got, [2, 3]); });
test("arms: one at a time, 4 s", () => { const real = Date.now; let now = 1; Date.now = () => now; try { const cx = makeCx(), a = new Arms(); assert.equal(a.press("x", cx), false); assert.equal(a.press("y", cx), false); assert.equal(a.press("y", cx), true); a.press("y", cx); now += 4001; assert.equal(a.press("y", cx), false); } finally { Date.now = real; } });
test("a listener stops when it is told to, or when its view is gone; an error says what it is", async () => {
  const cx = makeCx(), s = new Signal(), got = [], said = [], error = console.error, wait = () => new Promise(r => setTimeout(r, 5)); console.error = text => said.push(text);
  const stop = listen(cx, s, v => { if (v === 1) throw new TypeError("no such row"); got.push(v); }); s.send(1); await wait(); assert.match(said[0], /^TypeError: no such row/);
  s.send(2); await wait(); stop(); assert.equal(s.ears.size, 0); s.send(3); await wait(); assert.deepEqual(got, [2]);
  const gone = { ...cx, phase() { throw new Error("released"); } }; gone.spawn = f => { f(gone); }; listen(gone, s, () => { throw new Error("released"); }); s.send(4); await wait(); console.error = error; assert.equal(s.ears.size, 0); assert.equal(said.length, 1);
});
test("strip: the space changes while a page leaves: its own is there at once, with nothing left to play", () => {
  const { cx, pages } = strip(); pages.go("b", 1, cx); host.layout.children[0].active = "c"; pages.give("c"); assert.equal(pages.now(), "c"); tick(cx);
  assert.equal(pages.shown(), "c"); assert.equal(host.shared[P.KEY], null); assert.equal(pages.now(), "c"); pages.go("a", -1, cx); tick(cx); assert.equal(host.shared[P.KEY].phase, "in", "and the next one plays");
});
test("someone else's mod: named by its button, else by what kanade-core found, else by its folder", () => {
  const found = { v: 1, mods: [{ id: "x-reviews", name: " From the file ", overlay: false }, { id: "bare_one", name: "" }] };
  assert.equal(M.faceOf("x-reviews", null, found).name, "From the file"); assert.equal(M.faceOf("x-reviews", { name: "Reviews" }, found).name, "Reviews"); assert.equal(M.faceOf("x-reviews", { name: " " }, found).name, "From the file");
  assert.equal(M.faceOf("bare_one", null, found).name, "Bare one"); host.shared[M.FOUND] = found; assert.equal(M.faceOf("x-reviews").name, "From the file");
});
test("right: too short a window has no lower half; it is kept, and comes back with the room", () => {
  const tree = { children: [{ id: "right-head", size: { px: 77 } }, { id: "right-foot", size: { px: 46 }, hidden: true }] }; assert.deepEqual([R.roomy(tree, 357), R.roomy(tree, 356), R.roomy(tree, undefined)], [true, false, true]);
  const o = { right: R.readRight({ v: 1, page: { s: "files" }, low: { s: "notes" } }), on: ["files", "notes"], follow: "space" }; assert.equal(R.lowNow("s", o), "notes");
  const short = { ...o, roomy: false }; assert.equal(R.lowNow("s", short), null); assert.equal(R.pageNow("s", short), "files"); assert.equal(R.pageNow("s", { ...short, right: R.withPage("s", "notes", short) }), "notes", "it can be shown above"); assert.equal(R.withPage("s", "files", short).low.s, "notes");
});
test("icons: Codex too in one ink", () => { const d = I.drawing({ key: "codex", icon: "icons/codex.svg", tint: false }); assert.equal(d.ink, true); assert.match(d.path, /^mods\/kanade-core\/icons\/logos\/codex\.svg$/); });

test("history follows a live grandchild across a finished link, never counting that link alone", async () => {
  const { helpedAgents, shownAge } = await import("../lib/history.js");
  const start = 10 * 36e5, agent = { address: "a", status: "idle", since: start - 60_000 }, recorder = new StateRecorder();
  const b = { address: "b", parent: "a", state: "finished", status: "working" }, c = { address: "c", parent: "b", state: "live", status: "working" };
  const working = helpedAgents([agent], [c, b]);
  assert.ok(working.has("a"));
  const history = recorder.observe(null, [agent], start, working);
  assert.equal(shownAge(agent, "working", history, start + 60_000), 60_000);
  const stopped = helpedAgents([agent], [b]);
  assert.equal(stopped.size, 0);
  const next = recorder.observe(history, [agent], start + 60_000, stopped);
  assert.equal(hourParts(next, "a", start + 90_000).at(-2)[0], "working");
  assert.equal(shownAge(agent, "idle", next, start + 90_000), 30_000);
});
