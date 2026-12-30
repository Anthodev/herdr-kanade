// kanade-strip: what fits, where an arrow goes, the halves, hiding and its undo, someone else's mods and their news.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { byId, host, makeCx, texts, tick, tree } from "./lib-stubs.mjs";

const store = {};
globalThis.localStorage = { getItem: key => store[key] ?? null, setItem: (key, value) => { store[key] = String(value); } };
const at = name => import(`../mods/kanade-strip/${name}.js`);
const { Strip, beside, fit, moved, tall } = await at("strip"), { roomy, withBack } = await at("halves"), { face, known, look, unseen, urgent } = await at("welcome"), { modMenu, modsMenu, moreMenu, woven } = await at("menus");
const { withLow, withoutMod } = await at("right"), { Floats } = await at("float");

const m = { opened: {}, flip() {}, go: f => f, close() {} }, keys = spec => spec.rows(m).filter(Boolean).map(row => row.key);
const found = (...ids) => ({ v: 1, mods: ids.map(id => ({ id, name: "", overlay: false })) });
beforeEach(() => { host.options = {}; host.spaces = [{ id: "a" }, { id: "b" }]; host.shared = {}; host.writes = 0; host.layout = null; host.focused = { space: "a", pane: "p1" }; host.runs = []; host.timers = []; });

test("one that hides others takes a place too", () => {
  const ids = [..."abcdefghijkl"];
  assert.deepEqual(fit(ids.slice(0, 7), 320, 36), { shown: ids.slice(0, 7), more: [] });
  assert.deepEqual(fit(ids, 320, 36), { shown: ids.slice(0, 6), more: ids.slice(6) });
  assert.deepEqual(fit(ids, 60, 36), { shown: [], more: ids });
  assert.deepEqual(fit([], 320, 36), { shown: [], more: [] });
});
test("an arrow goes round, and never to the one below", () => {
  const ids = ["a", "b", "c", "d"];
  assert.equal(beside(ids, "a", "b", "right"), "c"); assert.equal(beside(ids, "a", null, "left"), "d"); assert.equal(beside(ids, "d", null, "right"), "a");
  assert.equal(beside(ids, "c", "a", "home"), "b"); assert.equal(beside(ids, "b", "d", "end"), "c"); assert.equal(beside(ids, "a", null, "up"), null); assert.equal(beside([], null, null, "end"), null);
});
test("dragged, one changes place and the others keep their order; those that are off stay where they were", () => {
  assert.deepEqual(moved(["a", "b", "c"], "a", 2), ["b", "c", "a"]); assert.deepEqual(moved(["a", "b", "c"], "c", 0), ["c", "a", "b"]);
  assert.deepEqual(woven(["a", "off", "b", "c"], ["c", "a", "b"]), ["c", "off", "a", "b"]);
});
test("a drag moves under the pointer, says the order once, and its click isn't one", () => {
  const cx = makeCx(), done = [], picked = [], strip = new Strip({ floats: new Floats(cx), pick: id => picked.push(id), menu: () => ({ label: "", rows: () => [] }), mods: modsMenu, more: () => ({ label: "", rows: () => [] }), reorder: ids => done.push(ids), up: () => false });
  const slots = ["a", "b", "c"].map(id => ({ id, name: id, icon: "folder", state: null })), draw = () => strip.draw({ slots, page: "a", low: "b", width: 320, ring: false, hidden: null });
  const move = x => ({ pressed_button: "left", position: { x, y: 0 } }), icon = byId(draw(), "strip/a");
  icon.on["on_mouse_down:left"]({ position: { x: 20, y: 0 } }, cx); assert.equal(cx.stopped, 1, "the window would move");
  strip.carry(move(22), cx); assert.equal(strip.hand.on, false);
  strip.carry(move(95), cx); assert.deepEqual(strip.hand.order, ["b", "c", "a"]); assert.equal(byId(draw(), "strip/b").set.left, 10);
  strip.letGo(true, cx); assert.deepEqual(done, [["b", "c", "a"]]); icon.on.on_click({}, cx); assert.deepEqual(picked, []);
  strip.press("a", 10, { position: { x: 20, y: 0 } }, cx); strip.carry(move(95), cx); strip.letGo(false, cx); assert.equal(done.length, 1, "Escape puts it back");
  slots.length = 0; assert.ok(byId(draw(), "choose"), "no mod: a way to the menu");
});
test("both halves need 140 px", () => {
  const tree = { id: "right", children: [{ id: "right-head", size: { px: 77 } }, { id: "right-foot", size: { px: 46 }, hidden: true }] };
  assert.equal(roomy(tree, 700), true); assert.equal(roomy(tree, 357), true); assert.equal(roomy(tree, 356), false); assert.equal(roomy(tree, undefined), true);
  tree.children[1].hidden = false; assert.equal(roomy(tree, 380), false);
});
test("undone, a hidden mod is back where it was, and what was chosen since stays", () => {
  const right = { v: 1, open: true, page: { a: "files", b: "notes" }, low: { b: "files" } }, on = ["files", "notes", "sessions"], after = withoutMod("files", { right, on, follow: "space" });
  assert.deepEqual(after.page, { a: "notes", b: "notes" }); assert.deepEqual(after.low, {});
  assert.deepEqual(withBack(right, after, after), right);
  assert.deepEqual(withBack(right, after, { ...after, page: { ...after.page, a: "sessions" } }).page, { a: "sessions", b: "notes" });
});
test("someone else's mod is named by its button, else by its mod.json, else by its folder", () => {
  host.shared = { "kanade.found": { v: 1, mods: [{ id: "x-reviews", name: "From the file", overlay: false }, { id: "bare_one", name: "", overlay: false }, { id: "sheet", name: "Sheet", overlay: true }] } };
  assert.equal(face("x-reviews").name, "From the file"); assert.equal(face("bare_one").name, "Bare one"); assert.equal(face("bare_one").icon, "puzzle");
  host.shared["x-reviews.button"] = { name: "Reviews", icon: "mods/x-reviews/i.svg" };
  assert.deepEqual(face("x-reviews"), { name: "Reviews", icon: "mods/x-reviews/i.svg", own: false });
  assert.deepEqual(known(), ["files", "sessions", "x-reviews", "bare_one", "sheet"]);
});
test("showing a mod puts out its mark until it says something else; kanade's own speak of one space", () => {
  const cx = makeCx(), news = { text: "3", state: "late" };
  assert.equal(unseen("files", "a", news), "late"); look("files", "a", news, cx); look("files", "a", news, cx); assert.equal(host.timers.length, 1);
  assert.equal(unseen("files", "a", news), null); assert.equal(unseen("files", "b", news), "late"); assert.equal(unseen("files", "a", { text: "4", state: "late" }), "late");
  look("x", "a", { state: "done", rev: 1 }, cx); assert.equal(unseen("x", "b", { state: "done", rev: 1 }), null); assert.equal(unseen("x", "b", { state: "done", rev: 2 }), "done");
  tick(cx); assert.equal(Object.keys(JSON.parse(store.seen)).length, 2); assert.equal(host.writes ?? 0, 0, "nothing in shared");
  assert.equal(urgent([null, "working", "blocked"]), "blocked"); assert.equal(urgent([null]), null);
});
test("the menu of a mod says what it can't do", () => {
  assert.deepEqual(keys(modMenu("files", () => {})), ["below", "tab-files", "default-tab:files", "left-files", "right-files", "icon-files", "hide", "mods"]);
  assert.equal(modMenu("files", () => {}).rows(m).find(row => row?.key === "left-files").detail, "first");
  host.shared["kanade.right"] = withLow("a", "sessions");
  assert.deepEqual(keys(modMenu("sessions", () => {})), ["swap", "one", "reset", "tab-sessions", "default-tab:sessions", "left-sessions", "right-sessions", "icon-sessions", "hide", "mods"]);
  host.shared["kanade.mods"] = { v: 1, on: { sessions: false }, order: [] };
  const alone = modMenu("files", () => {}).rows(m).find(row => row?.key === "below"); assert.equal(alone.detail, "needs two mods"); assert.equal(alone.act, undefined);
});
test("Mods shows origin and state inline, with newly found mods last until moved", () => {
  assert.deepEqual(keys(modsMenu()), ["files", "sessions", "all"]);
  host.shared["kanade.found"] = found("music", "dialog");
  const rows = modsMenu().rows(m).filter(Boolean);
  assert.deepEqual(rows.map(row => row.key).slice(2), ["external:music", "external:dialog", "all"]);
  assert.equal(rows[0].detail, "Kanade  On"); assert.equal(rows[3].detail, "From others  Off");
  rows[3].act();
  assert.equal(modsMenu().rows(m)[3].detail, "From others  On");
  assert.equal(tall(modsMenu()), 12 + 5 * 30 + 8);
});
test("an overlay is offered off in the Mods menu, any overlay, and chosen it turns on", () => {
  host.shared["kanade.found"] = { v: 1, mods: [{ id: "herdr-jj", name: "Jujutsu", overlay: true }, { id: "dialog", name: "Dialog", overlay: true }] };
  assert.deepEqual(known().slice(2), ["herdr-jj", "dialog"]); assert.equal(face("herdr-jj").name, "Jujutsu");
  const row = modsMenu().rows(m).filter(Boolean).find(r => r.key === "external:herdr-jj");
  assert.equal(row.check, false); assert.equal(host.shared["kanade.mods"], undefined, "nothing turns it on by itself");
  row.act();
  assert.equal(modsMenu().rows(m).find(r => r.key === "external:herdr-jj").check, true); assert.equal(modsMenu().rows(m).find(r => r.key === "external:dialog").check, false, "the other overlay stays off");
});
test("discovered ids cannot duplicate built-ins, other mods or selector actions", () => {
  host.shared["kanade.mods"] = { v: 1, on: { notes: false, panel: true }, order: ["sessions", "panel", "files"] };
  host.shared["kanade.found"] = found("all", "notes", "all", "machine", "group-Kanade", "left-files", "from-panel");
  host.shared["kanade.found"].mods.push({ id: "panel", overlay: true }, { id: "dialog", overlay: true });
  assert.deepEqual(known(), ["sessions", "panel", "files", "all", "notes", "group-Kanade", "left-files", "from-panel", "dialog"]);
  const rows = modsMenu().rows({ ...m, opened: { files: true, "external:panel": true } }).filter(Boolean);
  assert.equal(new Set(rows.map(row => row.key)).size, rows.length);
});
test("Open in tab needs an active space, including at the moment of opening", () => {
  const tab = () => modMenu("files", () => {}).rows(m).find(r => r?.key === "tab-files");
  assert.equal(tab().name, "Open in tab");
  assert.equal(tab().act, undefined);
  assert.equal(tab().ink, "low");
  host.spaces = [{ id: "a", active: true }];
  const press = tab().act;
  host.spaces = [];
  press();
  assert.deepEqual(host.runs, []);
  assert.equal(host.writes, 0);
});

test("Open in tab from the strip uses the native mod, not a second sidebar selection", async () => {
  host.spaces = [{ id: "a", active: true }];
  host.shared["kanade.right"] = withLow("a", "sessions");
  for (const [id, name] of [["files", "Files"], ["sessions", "Sessions"]]) {
    const p = await popup(id);
    p.click(`tab-${id}`); await Promise.resolve();
    assert.equal(p.floats.isOpen(), false);
    assert.deepEqual(host.runs.pop(), ["tab.new", { name, space: "a", mod: `kanade-${id}`, props: { part: "tab", ...(id === "files" && { source: "p1" }) } }]);
  }
  assert.equal(host.writes, 0);
});

test("Choose mods still opens a built-in tab with every mod off, and a removed discovery cannot launch", async () => {
  host.spaces = [{ id: "a", active: true }];
  host.shared["kanade.mods"] = { v: 1, on: { files: false, sessions: false }, order: [] };
  host.shared["kanade.found"] = found("extra");
  const stale = modsMenu().rows({ ...m, opened: { "external:extra": true } }).find(row => row.key === "tab-extra");
  host.shared["kanade.found"] = found();
  stale.act();
  assert.deepEqual(host.runs, []);
  const p = await popup();
  p.type("sessions"); p.key("tab"); p.key("right"); await Promise.resolve();
  p.key("down"); p.key("enter"); await Promise.resolve();
  assert.deepEqual(host.runs.at(-1), ["tab.new", { name: "Sessions", mod: "kanade-sessions", space: "a", props: { part: "tab" } }]);
  assert.equal(host.writes, 0);
});

test("expanded mods keep separate keys for Files preferences and default-files actions", () => {
  host.shared["kanade.found"] = found("default-files");
  const rows = modsMenu().rows({ ...m, opened: { files: true, "external:default-files": true } });
  assert.equal(rows.filter(row => row.name === "Open in tab").length, 2);
  assert.equal(new Set(rows.map(row => row.key)).size, rows.length);
});

test("Enter and Space on overflow open its menu even when the current mod defaults to tabs", async () => {
  host.spaces = [{ id: "a", active: true }];
  host.shared["kanade.mods"] = { v: 1, tab: { files: true, notes: true, sessions: true } };
  const { default: RightColumn } = await at("main");
  for (const keystroke of ["enter", "space"]) {
    const cx = makeCx(), column = cx.new(RightColumn);
    column.view.nav.width = 60;
    const root = column.render(cx);
    column.view.nav.focus();
    root.on.on_key_down({ keystroke }, cx);
    assert.deepEqual(host.runs, []);
    assert.ok(column.view.floats.isOpen("more"));
  }
});

test("Open in tab by default: a toggle in the Mods menu and the icon's menu, the inverse action follows it", () => {
  const open = id => modsMenu().rows({ ...m, opened: { [id]: true } }).filter(Boolean);
  const flip = id => open(id).find(r => r.key === `default-tab:${id}`);
  assert.equal(flip("sessions").name, "Open in tab by default"); assert.equal(flip("sessions").check, false);
  assert.ok(open("sessions").some(r => r.key === "tab-sessions"), "Open in tab stays in Mods, on or off");
  let menu = modMenu("sessions", () => {}).rows(m).filter(Boolean);
  assert.ok(menu.some(r => r.key === "tab-sessions") && !menu.some(r => r.key === "sidebar-sessions"), "sidebar by default: the icon's menu opens a tab");
  assert.equal(menu.find(r => r.key === "default-tab:sessions").check, false);
  flip("sessions").act();
  assert.deepEqual(host.shared["kanade.mods"].tab, { sessions: true });
  menu = modMenu("sessions", () => {}).rows(m).filter(Boolean);
  assert.ok(!menu.some(r => r.key === "tab-sessions"), "tab by default: Open in tab gives way to its inverse");
  const show = menu.find(r => r.key === "sidebar-sessions");
  assert.equal(show.name, "Show in sidebar"); assert.equal(menu.find(r => r.key === "default-tab:sessions").check, true);
  show.act(); assert.equal(host.shared["kanade.right"].page.a, "sessions");
  menu.find(r => r.key === "default-tab:sessions").act(); assert.deepEqual(host.shared["kanade.mods"].tab, {});
  // Off in the column: the toggle is still there, and setting it does not turn the mod on.
  host.shared["kanade.mods"] = { v: 1, on: { sessions: false }, order: [], tab: {} };
  flip("sessions").act();
  assert.deepEqual(host.shared["kanade.mods"].tab, { sessions: true }); assert.equal(host.shared["kanade.mods"].on.sessions, false);
});

test("a mod that opens a tab by default: click, overflow and Enter open a tab; arrows and Shift-click don't", async () => {
  host.spaces = [{ id: "a", active: true }];
  host.shared["kanade.mods"] = { v: 1, on: {}, order: [], tab: { sessions: true, files: true } };
  const { default: RightColumn } = await at("main"), cx = makeCx(), column = cx.new(RightColumn), root = column.render(cx);
  column.view.nav.focus();
  root.on.on_key_down({ keystroke: "right" }, cx);
  assert.deepEqual(host.runs, [], "an arrow shows the next mod in the column, never a tab");
  assert.equal(host.shared["kanade.right"].page.a, "sessions");
  root.on.on_key_down({ keystroke: "enter" }, cx); await Promise.resolve();
  assert.deepEqual(host.runs.at(-1), ["tab.new", { name: "Sessions", space: "a", mod: "kanade-sessions", props: { part: "tab" } }]);
  host.runs = [];
  byId(root, "strip/files").on.on_click({}, cx);
  assert.deepEqual(host.runs, [["tab.new", { name: "Files", space: "a", mod: "kanade-files", props: { part: "tab", source: "p1" } }]], "a plain click, with Files starting where the person was");
  assert.equal(host.shared["kanade.right"].page.a, "sessions", "the column did not move");
  host.runs = [];
  byId(root, "strip/sessions").on.on_click({ modifiers: { shift: true } }, cx);
  assert.deepEqual(host.runs, [], "Shift-click is still the split"); assert.equal(host.shared["kanade.right"].low.a, "sessions");
  moreMenu(() => ["sessions"]).rows(m)[0].act();
  assert.equal(host.runs.at(-1)[0], "tab.new", "the overflow follows the choice too");
  host.runs = [];
  moreMenu(() => ["files"]).rows(m)[0].act();
  assert.deepEqual(host.runs.at(-1), ["tab.new", { name: "Files", space: "a", mod: "kanade-files", props: { part: "tab", source: "p1" } }]);
});

test("sidebar by default as before, and with no active space a tab-by-default mod opens nothing", async () => {
  host.spaces = [{ id: "a", active: true }];
  const { default: RightColumn } = await at("main"), cx = makeCx(), column = cx.new(RightColumn), root = column.render(cx);
  byId(root, "strip/sessions").on.on_click({}, cx);
  assert.deepEqual(host.runs, []); assert.equal(host.shared["kanade.right"].page.a, "sessions", "a plain click still shows it in the column");
  moreMenu(() => ["sessions"]).rows(m)[0].act();
  assert.equal(host.shared["kanade.right"].page.a, "sessions", "and so does the overflow");
  host.shared["kanade.mods"] = { v: 1, on: {}, order: [], tab: { sessions: true } };
  host.spaces = [{ id: "a" }];
  const again = cx.new(RightColumn), root2 = again.render(cx); again.view.nav.focus();
  const writes = host.writes;
  byId(root2, "strip/sessions").on.on_click({}, cx);
  root2.on.on_key_down({ keystroke: "enter" }, cx); await Promise.resolve();
  assert.deepEqual(host.runs, [], "no active space: no tab, no crash");
  assert.equal(host.writes, writes); assert.equal(host.shared["kanade.right"].page.a, "sessions", "the column was left as it was");
});

test("a filtered, disabled overlay opens by keyboard with its own id, live name and no Kanade props", async () => {
  host.spaces = [{ id: "a", active: true }];
  host.shared["kanade.found"] = { v: 1, mods: [{ id: "tab-files", name: "Original", overlay: true }] };
  host.shared["tab-files.button"] = { name: "Reviews" };
  const p = await popup();
  p.type("reviews"); p.key("tab"); p.key("right"); await Promise.resolve();
  p.key("down");
  assert.equal(p.menu.nav.cursor.key, "tab-tab-files");
  p.key("enter"); await Promise.resolve();
  assert.deepEqual(host.runs, [["pane.focus", { pane: "p1" }], ["tab.new", { name: "Reviews", mod: "tab-files", space: "a" }]]);
  assert.equal(p.floats.isOpen(), false);
  assert.equal(host.writes, 0);
});

// Use the popup's listeners, including the trip through Floats.call to the owner.
async function popup(id) {
  const { default: RightColumn } = await at("main"), cx = makeCx(), column = cx.new(RightColumn);
  const root = column.render(cx), { floats } = column.view;
  if (id) byId(root, `strip/${id}`).on["on_mouse_down:right"]({ local_position: { x: 8, y: 12 } }, cx);
  else (byId(root, "all") ?? byId(root, "choose")).on.on_click({}, cx);
  const menu = floats.current.view, draw = () => floats.current.view.render(cx), input = column.view.search;
  // Only one of the native field and the menu can have focus.
  const born = () => {
    const { handle } = floats.current.view.nav;
    input.focus = () => { input.focused = true; handle.on = false; };
    handle.focus = () => { input.focused = false; handle.on = true; };
    byId(draw(), "born").on.on_size_change({}, cx);
  };
  born();
  const hit = key => byId(draw(), `menu/${key}/hit`).on, list = () => byId(draw(), `menu@${menu.list.epoch}`).on;
  return {
    input, menu, cx,
    type(value) { input.set_value(value); input.heard.change({}, cx); },
    action(name) { draw().on[`action:kanade.${name}`]({}, cx); },
    reopen() { column.view.strip.openMods(cx, true); born(); },
    keys() { draw(); return menu.list.items.filter(row => row.check !== undefined && !row.lv).map(row => row.key); },
    press(key) { hit(key)["on_mouse_down:left"]({ button: "left", local_position: { y: 10 } }, cx); },
    sideways(key, dx) {
      // The press is local to the inset row target; the move is local to the whole list.
      const z = host.settings.zoom, x = dx < 0 ? 240 : 60, y = menu.list.slots.get(key).y * z + 10;
      hit(key)["on_mouse_down:left"]({ button: "left", position: { x: 500, y: 200 }, local_position: { x, y: 10 } }, cx);
      list().on_window_mouse_move({ pressed_button: "left", position: { x: 500 + dx, y: 201 }, local_position: { x: x + 12 * z + dx, y: y + 1 } }, cx);
    },
    over(key, below = false) {
      const events = list(), { y, h } = menu.list.slots.get(key);
      events.on_window_mouse_move({ pressed_button: "left", local_position: { y: y + (below ? h - 2 : 2) } }, cx);
    },
    release() { list()["on_window_mouse_up:left"]({}, cx); },
    lost() { list().on_window_mouse_move({ pressed_button: null }, cx); },
    click(key) { hit(key).on_click({}, cx); },
    pick(name) { byId(draw(), `icon ${name}`).on.on_click({}, cx); },
    key(keystroke) { draw().on.on_key_down({ keystroke }, cx); },
    draw, floats,
  };
}

test("Mods search stays above a long scrolled list and matches live names and folder ids, including disabled overlays", async () => {
  const ids = Array.from({ length: 200 }, (_, i) => `addon-${i}`);
  host.shared["kanade.found"] = found(...ids);
  Object.assign(host.shared["kanade.found"].mods[199], { name: "Archived", overlay: true });
  host.shared["addon-199.button"] = { name: "Code Review" };
  host.shared["kanade.mods"] = { v: 1, on: { sessions: false }, order: ["sessions", "files"] };
  const p = await popup(), start = p.keys(), { input, menu, cx } = p;
  const root = p.draw(), scroll = byId(root, "menu/scroll");
  assert.ok(input.focused && byId(root, "menu-search"));
  assert.equal(byId(scroll, "menu-search"), undefined);
  assert.equal(scroll.set.h + 36 + 12, 900 - 16);
  assert.equal(byId(root, "rows").set.h, Math.min(900 - 16, tall(p.floats.current.spec)));
  menu.list.scroller.y = 3600;
  assert.equal(byId(p.draw(), "menu/files/hit"), undefined);
  const before = cx.notified;
  p.type("  CoDe ReViEw ");
  assert.ok(cx.notified > before);
  assert.deepEqual(p.keys(), ["external:addon-199"]);
  assert.equal(menu.list.view.top, 0);
  assert.equal(menu.list.items[0].check, false);
  assert.ok(byId(p.draw(), "menu/external:addon-199/hit"));
  input.set_selected_range({ start: 5, end: 7 });
  host.shared["addon-199.button"].name = "Inspector";
  assert.deepEqual(p.keys(), []);
  assert.ok(texts(p.draw()).includes("No matching mods"));
  assert.equal(p.floats.current.spec.search, input);
  assert.equal(input.value(), "  CoDe ReViEw ");
  assert.deepEqual(input.selected_range(), { start: 5, end: 7 });
  assert.equal(input.focused, true);
  p.type("ADDON-199"); assert.deepEqual(p.keys(), ["external:addon-199"]);
  p.type("SeSsIoNs"); assert.deepEqual(p.keys(), ["sessions"]);
  byId(p.draw(), "clear-search").on.on_click({}, cx);
  assert.deepEqual(p.keys(), start);
  assert.equal(input.focused, true);
  assert.ok(menu.list.items[0].grip);
  p.type("no result"); p.key("escape");
  assert.equal(input.value(), "");
  assert.deepEqual(p.keys(), start);
  assert.equal(host.writes, 0);
  p.type("not retained");
  p.draw().on.on_mouse_down_out({}, cx);
  p.reopen();
  assert.equal(input.value(), "");
  assert.equal(input.focused, true);
  assert.ok(byId(p.draw(), "menu/sessions/hit"));
  p.key("escape");
  assert.equal(p.floats.isOpen(), false);
  assert.equal(host.writes, 0);
});

// One frame's listeners can see typing, navigation and activation in that order.
for (const via of ["tab", "down"]) {
  test(`Mods ${via} and Enter before redraw use the new results and retain their cursor`, async () => {
    const p = await popup(), { on } = p.draw();
    p.type("  SeSsIoNs ");
    if (via === "tab") on["action:kanade.next"]({}, p.cx);
    else on.on_key_down({ keystroke: via }, p.cx);
    on.on_key_down({ keystroke: "enter" }, p.cx);
    await Promise.resolve();
    assert.deepEqual(host.shared["kanade.mods"].on, { sessions: false });
    p.draw();
    assert.equal(p.menu.nav.cursor.key, "sessions");
    assert.equal(p.input.focused, false);
  });

  test(`Mods ${via} and Enter before an empty result is drawn don't activate a mod or settings`, async () => {
    const p = await popup(), { on } = p.draw();
    p.type("no such mod");
    on.on_key_down({ keystroke: via }, p.cx);
    on.on_key_down({ keystroke: "enter" }, p.cx);
    await Promise.resolve();
    assert.equal(host.writes, 0);
    assert.deepEqual(host.runs, []);
    assert.deepEqual(p.keys(), []);
    assert.equal(p.input.focused, true);
  });
}

test("strip navigation and bound moves resume as soon as the Mods menu starts closing", async () => {
  const { default: RightColumn } = await at("main"), cx = makeCx(), column = cx.new(RightColumn);
  const { nav, floats } = column.view, root = column.render(cx);
  nav.focus();
  byId(root, "all").on.on_click({}, cx);
  const panel = floats.current.view.render(cx);
  byId(panel, "born").on.on_size_change({}, cx);
  root.on.on_key_down({ keystroke: "right" }, cx);
  root.on["action:kanade.down"]({}, cx);
  assert.equal(host.writes, 0);
  panel.on.on_key_down({ keystroke: "escape" }, cx);
  assert.ok(floats.current.closing && nav.handle.is_focused());
  root.on.on_key_down({ keystroke: "right" }, cx);
  assert.equal(host.shared["kanade.right"]?.page.a, "sessions");
  root.on["action:kanade.down"]({}, cx);
  assert.deepEqual(host.shared["kanade.mods"].order, ["files", "sessions"]);
});

test("Mods search owns typing, Tab and arrows reach results and back, filtered moves stay off", async () => {
  host.shared["kanade.found"] = found("files-tool");
  host.shared["kanade.found"].mods[0].overlay = true;
  const p = await popup(), { input, menu } = p;
  p.action("next"); p.key("down");
  assert.equal(menu.nav.cursor.key, "sessions");
  p.action("before");
  assert.equal(input.focused, true);
  p.key("space"); p.key("enter"); p.key("right"); p.action("down");
  await Promise.resolve();
  assert.deepEqual(menu.open().opened, {});
  assert.equal(host.writes, 0);
  p.type("FiLeS");
  assert.deepEqual(p.keys(), ["files", "external:files-tool"]);
  assert.ok(menu.list.items.every(row => !row.grip && !row.drag && !row.drop && !row.move));
  p.key("down"); assert.equal(menu.nav.cursor.key, "files");
  p.key("up"); assert.equal(input.focused, true);
  p.key("tab"); p.key("right"); await Promise.resolve();
  assert.ok(byId(p.draw(), "menu/icon-files/hit"));
  assert.equal(byId(p.draw(), "menu/left-files/hit"), undefined);
  p.key("alt-down"); p.action("down"); p.key("left"); await Promise.resolve();
  assert.equal(host.writes, 0);
  p.key("down"); p.key("space"); await Promise.resolve();
  assert.equal(host.shared["kanade.mods"].on["files-tool"], true);
  assert.equal(host.writes, 1);
  assert.equal(input.value(), "FiLeS");
  assert.equal(menu.nav.cursor.key, "external:files-tool");
  p.key("shift-tab"); assert.equal(input.focused, true);
  p.type("not found"); p.key("enter");
  assert.ok(texts(p.draw()).includes("All settings…"));
  assert.deepEqual(host.runs, []);
  p.action("next"); p.key("enter"); await Promise.resolve();
  assert.equal(p.floats.isOpen(), false);
  assert.equal(host.runs.at(-1)[0], "kanade-core.settings-mods");
});

test("a filtered mod still opens its icon picker; neither a mod's own menu nor the picker gets the Mods search", async () => {
  const own = await popup("files");
  assert.equal(byId(own.draw(), "menu-search"), undefined);
  own.click("mods"); await Promise.resolve();
  const menu = own.floats.current.view;
  byId(own.draw(), "born").on.on_size_change({}, own.cx);
  own.type("sessions"); own.key("tab"); own.key("right"); await Promise.resolve();
  assert.equal(menu.list.items[0].key, "sessions");
  own.click("icon-sessions"); await Promise.resolve();
  assert.ok(byId(own.draw(), "icon-search"));
  assert.equal(byId(own.draw(), "menu-search"), undefined);
  own.key("tab"); own.key("home"); own.key("enter"); await Promise.resolve();
  assert.deepEqual(host.shared, { "kanade.modIcons": { sessions: "house" } });
});

test("right-clicking an icon opens the space-style picker in place, then Reset restores the default", async () => {
  const p = await popup("files"), menu = p.floats.current;
  assert.ok(!texts(p.draw()).includes("Reset icon"));
  p.click("icon-files"); await Promise.resolve();
  assert.equal(p.draw().set.accessibility_label, "Mod icon");
  assert.equal(p.floats.current.slot, menu.slot);
  assert.deepEqual(p.floats.current.at, menu.at);
  assert.ok(byId(p.draw(), "icon-search"));
  assert.equal(byId(p.draw(), "icon folder").set.aria_selected, true);
  p.key("tab"); p.key("home");
  assert.equal(host.writes, 0);
  p.pick("lamp"); await Promise.resolve();
  assert.equal(p.floats.isOpen(), false);
  assert.deepEqual(host.shared, { "kanade.modIcons": { files: "lamp" } });
  assert.equal(face("files").icon, "lamp");
  const reset = await popup("files");
  assert.ok(texts(reset.draw()).includes("Reset icon"));
  reset.click("reset-icon-files"); await Promise.resolve();
  assert.equal(face("files").icon, "folder");
  assert.equal(host.writes, 2);
});

test("Mods can change a disabled overlay icon by keyboard and reset to its live button without enabling it", async () => {
  host.shared["kanade.found"] = found("icon-files", "reset-icon-files");
  host.shared["kanade.found"].mods[0].overlay = true;
  host.shared["icon-files.button"] = { icon: "mods/icon-files/custom.svg" };
  host.shared["kanade.modIcons"] = { files: "lamp" };
  const p = await popup();
  p.key("tab"); p.key("right"); await Promise.resolve();
  assert.ok(byId(p.draw(), "menu/reset-icon-files/hit"));
  p.key("end"); p.key("up"); p.key("up"); p.key("right"); await Promise.resolve();
  assert.ok(texts(p.draw()).includes("mods/icon-files"));
  p.key("down"); p.key("down"); p.key("right"); await Promise.resolve();
  assert.equal(p.draw().set.accessibility_label, "Mod icon");
  p.key("tab"); p.key("home"); p.key("enter"); await Promise.resolve();
  assert.deepEqual(host.shared["kanade.modIcons"], { files: "lamp", "icon-files": "house" });
  assert.equal(face("icon-files").icon, "house");
  const reset = await popup();
  reset.key("tab"); reset.key("end"); reset.key("up"); reset.key("up"); reset.key("right"); await Promise.resolve();
  reset.click("reset-icon-icon-files"); await Promise.resolve();
  assert.equal(face("icon-files").icon, "mods/icon-files/custom.svg");
  assert.deepEqual(host.shared["kanade.modIcons"], { files: "lamp" });
  assert.equal(host.shared["kanade.mods"], undefined);
  assert.equal(host.writes, 2);
});

test("a disabled built-in offers Icon; a disappearing external and Escape leave preferences alone", async () => {
  host.shared["kanade.mods"] = { v: 1, on: { files: false }, order: [] };
  host.shared["kanade.found"] = found("extra");
  const p = await popup();
  p.key("tab"); p.key("right"); await Promise.resolve();
  p.click("icon-files"); await Promise.resolve();
  assert.ok(byId(p.draw(), "icon-grid"));
  p.key("escape"); await Promise.resolve();
  assert.equal(p.floats.isOpen(), false);
  const external = await popup();
  external.key("tab"); external.key("end"); external.key("up"); external.key("right"); await Promise.resolve();
  external.click("icon-extra"); await Promise.resolve();
  host.shared["kanade.found"] = found();
  external.pick("house"); await Promise.resolve();
  assert.equal(host.writes, 0);
});

test("Mods previews disabled overlays among built-ins, then commits once without toggling or changing either half", async () => {
  host.shared["kanade.found"] = found("all", "left-files");
  host.shared["kanade.found"].mods[0].overlay = true;
  const on = { notes: false, gone: true, "left-files": true };
  host.shared["kanade.mods"] = { v: 1, on, order: ["files", "gone", "left-files", "notes", "sessions"] };
  host.shared["kanade.right"] = { v: 1, open: true, page: { a: "files", b: "left-files" }, low: { a: "sessions" } };
  const p = await popup();
  assert.deepEqual(p.keys(), ["files", "external:left-files", "sessions", "external:all"]);
  p.press("external:all"); p.over("sessions"); await Promise.resolve();
  assert.deepEqual(p.keys(), ["files", "external:left-files", "external:all", "sessions"]);
  p.over("files", true); await Promise.resolve();
  assert.deepEqual(p.keys(), ["files", "external:all", "external:left-files", "sessions"]);
  assert.equal(host.writes, 0);
  p.release(); p.click("external:all"); await Promise.resolve();
  assert.equal(host.writes, 1);
  assert.deepEqual(host.shared["kanade.mods"], { v: 1, on, order: ["files", "gone", "all", "notes", "left-files", "sessions"], tab: {} });
  assert.deepEqual((await popup()).keys(), p.keys());
  p.press("external:all"); p.release(); p.click("external:all"); await Promise.resolve();
  assert.equal(host.shared["kanade.mods"].on.all, true, "the next real click still works");
});

test("filtered Sessions ignores a swipe in either direction but accepts a subsequent click", async () => {
  const p = await popup();
  p.type("Sessions");
  assert.deepEqual(p.keys(), ["sessions"]);
  for (const dx of [180, -180, 5]) {
    p.sideways("sessions", dx);
    assert.equal(p.menu.list.hand?.on, false, "never lift the filtered row");
    p.release(); p.click("sessions"); await Promise.resolve();
    assert.equal(host.writes, 0);
  }
  p.sideways("sessions", 4); p.release(); p.click("sessions"); await Promise.resolve();
  assert.deepEqual(host.shared["kanade.mods"].on, { sessions: false });
  assert.deepEqual(host.shared["kanade.mods"].order, ["files", "sessions"]);
});

test("dragging sideways cannot turn on a third-party mod; small movement at zoom still clicks", async t => {
  const key = "external:extra", zoom = host.settings.zoom;
  t.after(() => { host.settings.zoom = zoom; });
  host.shared["kanade.found"] = found("extra");
  const p = await popup();
  for (const [z, dx, writes] of [[1, 150, 0], [2, -10, 0], [2, 9, 1]]) {
    host.settings.zoom = z;
    p.sideways(key, dx); p.release(); p.click(key); await Promise.resolve();
    assert.equal(host.writes, writes, `moved ${dx} pixels at zoom ${z}`);
  }
  assert.equal(host.shared["kanade.mods"].on.extra, true);
});

test("reordering holds the visible fallback when a saved page is unavailable", async () => {
  const { pageNow } = await at("right");
  host.shared["kanade.found"] = found();
  host.shared["kanade.mods"] = { v: 1, on: { gone: true }, order: ["files", "gone", "sessions"] };
  host.shared["kanade.right"] = { v: 1, open: true, page: { a: "gone", b: "sessions" }, low: { b: "files" } };
  assert.equal(pageNow("a"), "files");
  const p = await popup();
  p.press("sessions"); p.over("files"); p.release(); await Promise.resolve();
  assert.deepEqual(host.shared["kanade.mods"], { v: 1, on: { gone: true }, order: ["sessions", "gone", "files"], tab: {} });
  assert.equal(pageNow("a"), "files");
  assert.deepEqual(host.shared["kanade.right"], { v: 1, open: true, page: { a: "files", b: "sessions" }, low: { b: "files" } });
});

test("holding a shared page skips the lower half and saves nothing new if every page is off", async () => {
  const { withHeld } = await at("right"), right = { v: 1, open: true, page: { a: "gone", "*": "gone" }, low: { "*": "files" } };
  const shared = { right, follow: "same", on: ["files", "notes", "sessions"] };
  assert.deepEqual(withHeld(["a"], shared), { ...right, page: { a: "gone", "*": "notes" } });
  assert.deepEqual(withHeld(["a"], { ...shared, on: [] }), right);
});

test("Mods cancels on Escape or a lost release; returning to the start is also write-free", async () => {
  const p = await popup(), start = p.keys();
  for (const end of ["escape", "lost", "return"]) {
    p.press("files"); p.over("sessions", true); await Promise.resolve();
    assert.deepEqual(p.keys(), ["sessions", "files"]);
    if (end === "escape") p.key("escape");
    if (end === "lost") p.lost();
    if (end === "return") { p.over("sessions"); await Promise.resolve(); p.click("files"); p.release(); }
    await Promise.resolve();
    assert.deepEqual(p.keys(), start);
    assert.equal(host.writes, 0);
  }
});

test("Choose mods reorders a disabled built-in with Motion off, even when everything is off", async () => {
  host.options = { motion: false, density: "compact" };
  const on = { files: false, sessions: false };
  host.shared["kanade.mods"] = { v: 1, on, order: [] };
  host.shared["kanade.found"] = found("reviews");
  const p = await popup();
  p.key("tab"); p.key("alt-up"); await Promise.resolve();
  assert.equal(host.writes, 0, "an arrow at the end does nothing");
  p.press("files"); p.over("external:reviews", true); p.release(); await Promise.resolve();
  assert.deepEqual(host.shared["kanade.mods"], { v: 1, on, order: ["sessions", "reviews", "files"], tab: {} });
  p.key("alt-up"); await Promise.resolve();
  assert.deepEqual(p.keys(), ["sessions", "files", "external:reviews"]);
  p.key("space"); await Promise.resolve();
  assert.deepEqual(host.shared["kanade.mods"].on, { sessions: false });
});

test("a search change cancels a preview and clearing restores the unfiltered order and grip", async () => {
  const p = await popup(), start = p.keys();
  p.press("files"); p.over("sessions", true); await Promise.resolve();
  assert.notDeepEqual(p.keys(), start);
  p.type("files"); assert.deepEqual(p.keys(), ["files"]);
  assert.equal(p.menu.list.hand, null);
  p.key("escape"); assert.deepEqual(p.keys(), start);
  assert.ok(p.menu.list.items[0].grip);
  assert.equal(host.writes, 0);
});

test("Mods drops a stale preview when discovery changes during a drag", async () => {
  host.shared["kanade.found"] = found("reviews");
  const p = await popup();
  p.press("sessions"); p.over("external:reviews", true); await Promise.resolve();
  assert.deepEqual(p.keys(), ["files", "external:reviews", "sessions"]);
  host.shared["kanade.found"] = found("other");
  p.release(); await Promise.resolve();
  assert.deepEqual(p.keys(), ["files", "sessions", "external:other"]);
  assert.equal(host.writes, 0);
});

test("Mods moves enabled pages past disabled ones, keeping expansion and the implicit first page", async () => {
  host.shared["kanade.found"] = found("reviews");
  host.shared["kanade.mods"] = { v: 1, on: { notes: false, reviews: true }, order: ["files", "reviews", "notes", "sessions"] };
  const p = await popup();
  p.key("tab"); p.key("down"); p.key("right"); await Promise.resolve();
  assert.ok(texts(p.draw()).includes("mods/reviews"));
  p.press("external:reviews"); p.over("files"); await Promise.resolve();
  p.release(); await Promise.resolve();
  assert.deepEqual(host.shared["kanade.right"].page, { a: "files", b: "files" });
  assert.deepEqual(p.keys(), ["external:reviews", "files", "sessions"]);
  assert.ok(texts(p.draw()).includes("mods/reviews"));
  p.key("alt-down"); await Promise.resolve(); p.key("alt-down"); await Promise.resolve();
  assert.deepEqual(p.keys(), ["files", "sessions", "external:reviews"]);
  assert.deepEqual(host.shared["kanade.mods"].on, { notes: false, reviews: true });
});

test("Mods opens the selector when a discovered overlay shares the Sessions id", async () => {
  const { default: RightColumn } = await at("main"), cx = makeCx(), column = cx.new(RightColumn);
  host.shared["kanade.found"] = { v: 1, mods: [{ id: "sessions", overlay: true }, { id: "reviews", name: "Reviews" }] };
  byId(column.render(cx), "all").on.on_click({}, cx);
  assert.ok([...tree(column.render(cx))].some(el => el.tag === "popup"));
  const menu = column.view.floats.current.view;
  byId(menu.render(cx), "born").on.on_size_change({}, cx);
  const panel = menu.render(cx), labels = texts(panel);
  assert.equal(panel.set.accessibility_label, "Mods");
  assert.equal(panel.set.opacity, 1);
  assert.equal(labels.filter(label => label === "Sessions").length, 1);
  assert.ok(labels.includes("From others  Off") && labels.includes("Reviews"));
  assert.deepEqual(host.runs, []);
});
test("hiding: the neighbour is shown, and undo brings both back", async () => {
  const { hide, unhide } = await at("menus");
  hide("files"); assert.equal(host.shared["kanade.mods"].on.files, false); assert.equal(host.shared["kanade.undo"].by, "kanade-strip"); assert.equal(host.shared["kanade.undo"].page, "sessions"); assert.equal(host.shared["kanade.undo"].note, "n", "its notification, to take away once undone");
  unhide(); assert.deepEqual(host.shared["kanade.mods"].on, {}); assert.equal((await at("right")).pageNow("a"), "files");
  unhide(); assert.deepEqual(host.shared["kanade.mods"].on, {});
});
test("every mod in the Mods menu carries the drag grip, on or off, its own or another's; nothing under it does", async () => {
  host.shared["kanade.mods"] = { v: 1, on: { files: false }, order: [] };
  host.shared["kanade.found"] = found("music");
  host.shared["kanade.found"].mods[0].overlay = true;
  const rows = modsMenu().rows(m).filter(Boolean), choices = rows.filter(row => row.check !== undefined);
  assert.equal(choices.length, 3, "two of kanade's, one from others");
  assert.ok(choices.every(row => row.grip === true && row.drag && row.drop), "each draggable mod, enabled or disabled");
  assert.equal(rows.at(-1).grip, undefined, "not All settings…");
  const open = modsMenu().rows({ ...m, opened: { files: true, "external:music": true } }).filter(Boolean);
  assert.ok(open.filter(row => row.check !== undefined && !row.lv).every(row => row.grip === true));
  assert.ok(open.filter(row => row.check === undefined).every(row => row.grip === undefined), "nothing under a mod carries it");
  const p = await popup();
  const grips = [...tree(p.draw())].filter(e => e.tag === "svg" && typeof e.path === "string" && e.path.includes("grip-vertical"));
  assert.equal(grips.length, p.keys().length, "one drawn grip per mod row, and no other");
});
// Last on purpose: rendering a page makes welcome.js remember it as seen, which earlier tests count exactly.
test("only the empty column's icon and title are muted", async () => {
  const { default: RightColumn } = await at("main"), cx = makeCx();
  host.theme = { foreground: "#eeeeee", muted: "#777777", chrome: "#111111", blocked: "#ff0000" };
  const colours = root => id => { const [iconBox, words] = byId(root, `name/${id}`).kids;
    return { ink: iconBox.kids[0].set.text_color, colour: words.set.text_color, text: words.kids[0] }; };
  try {
    const shown = colours(cx.new(RightColumn).render(cx));
    assert.deepEqual(shown("files"), { ink: "#eeeeee", colour: "#eeeeee", text: "Files" }, "a page keeps the foreground");
    host.shared["kanade.mods"] = { v: 1, on: { files: false, notes: false, sessions: false }, order: [] };
    const empty = colours(cx.new(RightColumn).render(cx));
    assert.deepEqual(empty(""), { ink: "#777777", colour: "#777777", text: "Nothing in this column" }, "the empty state alone is muted");
  } finally { host.theme = null; }
});
