// Exercise the Space menu through its real panel, with only the native host stubbed out.
import { byId, host, makeCx, texts } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const HERDR = `export * from "herdr-stub";
export const agents = () => [], machines = () => [], terminals = () => [], setAgentOrder = () => {}, knownAgents = async () => [], exec = async () => {};`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });
const { Column } = await import("../mods/kanade-side/column.js");
const { spaceMenu } = await import("../mods/kanade-side/menus.js");
const { SPACE_ICONS } = await import("../lib/icon.js");
const { IconPicker } = await import("../lib/icon-picker.js");

const KEY = "kanade.spaceIcons";
function setup() {
  const cx = makeCx(), view = new Column(cx), { floats, icons: { input, grid } } = view;
  // The host stub's handles are independent. In the panel only one owns the keyboard.
  input.focus = () => { input.focused = true; grid.on = false; };
  grid.focus = () => { input.focused = false; grid.on = true; };
  view.world.spaces = ["a", "b"].map(id => ({ id, name: id, tabs: [] }));
  host.shared[KEY] = { a: "house", b: "lamp" }; host.writes = 0;
  const draw = () => floats.current.view.render(cx);
  const names = () => byId(draw(), "icon-grid").kids.filter(k => k.set).map(k => k.set.accessibility_label);
  const key = keystroke => draw().on.on_key_down({ keystroke }, cx);
  const click = id => byId(draw(), id).on.on_click({}, cx);
  const type = value => { input.set_value(value); input.heard.change({}, cx); };
  async function open(id = "a", keyboard = false) {
    const menu = spaceMenu(view, id), at = { x: 10, y: 30 };
    if (keyboard) view.nav.handle.focus();
    floats.open(cx, id, menu, at, keyboard);
    const row = menu.rows({ go: f => f }).find(r => r.key === "icon");
    (keyboard ? row.keys.right : row.act)(cx);
    assert.equal(floats.current.at, at); assert.equal(floats.current.byKeys, keyboard);
    byId(draw(), "born").on.on_size_change({}, cx);
    await Promise.resolve();
    assert.equal(input.focused, true);
  }
  return { view, cx, floats, input, open, draw, names, key, click, type };
}

test("all icons are reachable by mouse, 24 at a time, even in the rail", async () => {
  const { view, open, names, click, draw, floats } = setup();
  view.rail = true;
  await open();
  const first = names(), height = byId(draw(), "icon-grid").set.h;
  assert.deepEqual(first, SPACE_ICONS.slice(0, 24));
  assert.equal(byId(draw(), "icon house").set.aria_selected, true);
  const seen = [...first];
  for (let i = 24; i < SPACE_ICONS.length; i += 24) {
    click("page 1");
    assert.equal(byId(draw(), "icon-grid").set.h, height);
    seen.push(...names());
  }
  assert.deepEqual(seen, SPACE_ICONS);
  click("page 1"); assert.deepEqual(names(), first);
  click("page -1");
  assert.equal(host.writes, 0);
  const last = SPACE_ICONS.at(-1);
  click(`icon ${last}`);
  await Promise.resolve();
  assert.equal(floats.isOpen(), false);
  assert.deepEqual(host.shared[KEY], { a: last, b: "lamp" });
  await open();
  assert.equal(byId(draw(), `icon ${last}`).set.aria_selected, true);
  click(`icon ${last}`);
  await Promise.resolve();
  assert.equal(host.writes, 1, "keeping the same icon does not republish");
});

test("search resets the page, survives redraws, and submits only a match", async () => {
  const { cx, open, names, click, draw, type, input, floats } = setup();
  await open();
  click("page 1");
  type("  FiLE  ");
  assert.deepEqual(names(), SPACE_ICONS.filter(name => name.includes("file")).slice(0, 24));
  type("not an icon");
  assert.deepEqual(names(), []);
  assert.ok(texts(draw()).includes("No matching icons"));
  input.heard.submit({}, cx);
  await Promise.resolve();
  assert.ok(floats.isOpen()); assert.equal(host.writes, 0);
  type("Circle Alert");
  assert.deepEqual(names(), ["circle-alert"]);
  assert.equal(input.value(), "Circle Alert");
  input.heard.submit({}, cx);
  await Promise.resolve();
  assert.deepEqual(host.shared[KEY], { a: "circle-alert", b: "lamp" });
  await open("b");
  assert.equal(input.value(), "");
  assert.deepEqual(names(), SPACE_ICONS.slice(0, 24));
});

test("Enter without a match stops at the panel and Escape still closes it", async () => {
  const { open, cx, key, type, input, floats } = setup();
  await open();
  type("zzzz");
  // Native single-line submit also bubbles Enter to the space list unless the panel consumes it.
  input.heard.submit({}, cx);
  const stopped = cx.stopped;
  key("enter");
  await Promise.resolve();
  assert.equal(cx.stopped, stopped + 1);
  assert.ok(floats.isOpen());
  assert.equal(input.value(), "zzzz");
  key("escape");
  assert.equal(floats.isOpen(), false);
  assert.equal(host.writes, 0);
});

test("only real pointer movement overrides an exact search or keyboard selection", async () => {
  const { open, cx, draw, key, type } = setup();
  await open();
  const hover = x => byId(draw(), "icon locate-fixed").on.on_mouse_move({ position: { x, y: 80 } }, cx);
  type("cat");
  hover(60); // The first event can be a cell appearing under the pointer.
  assert.ok(texts(draw()).includes("cat"));
  hover(65);
  assert.ok(texts(draw()).includes("locate-fixed"));
  type("ca"); type("cat");
  hover(65);
  assert.ok(texts(draw()).includes("cat"));
  key("tab");
  hover(65.1);
  key("enter");
  await Promise.resolve();
  assert.equal(host.shared[KEY].a, "cat");
});

test("Tab, arrows and paging browse without writing, Escape returns focus, Enter chooses", async () => {
  const { view, open, draw, cx, key, floats, names, type } = setup();
  await open("a", true);
  view.nav.handle.on = false;
  draw().on["action:kanade.next"]({}, cx);
  assert.ok(view.icons.grid.is_focused());
  key("pagedown");
  assert.deepEqual(names(), SPACE_ICONS.slice(24, 48));
  key("end");
  assert.ok(texts(draw()).includes(SPACE_ICONS.at(-1)));
  key("escape");
  assert.equal(host.writes, 0); assert.equal(floats.isOpen(), false);
  assert.ok(view.nav.handle.is_focused()); assert.equal(view.nav.keyboard, true);
  await open("a", true);
  type("arrow");
  draw().on["action:kanade.before"]({}, cx);
  assert.ok(view.icons.grid.is_focused());
  key("right"); key("down"); key("left"); key("enter");
  await Promise.resolve();
  assert.equal(host.shared[KEY].a, SPACE_ICONS.filter(name => name.includes("arrow"))[6]);
  assert.equal(host.writes, 1);
});

test("the same picker for another target: its label, its own read and write, the spaces' icons", async () => {
  const { view, cx, floats, draw, names, click } = setup();
  const writes = [], state = { alive: true, icons: { mod1: "house", mod2: "lamp" } };
  const picker = new IconPicker(cx, view, { label: "Mod icon", valid: id => state.alive && Object.hasOwn(state.icons, id), current: id => state.icons[id], write: (id, name) => { writes.push([id, name]); state.icons[id] = name; } });
  assert.equal(picker.label, "Mod icon");
  const at = { x: 10, y: 30 }, menu = () => spaceMenu(view, "a");
  // A target that is not there opens nothing.
  floats.open(cx, "mod1", menu(), at, false); picker.open(cx, "other");
  assert.equal(floats.current.custom, null);
  picker.open(cx, "mod1");
  assert.equal(floats.current.custom, picker);
  assert.deepEqual(names(), SPACE_ICONS.slice(0, 24));
  assert.equal(byId(draw(), "icon house").set.aria_selected, true);
  click("icon rocket"); await Promise.resolve();
  assert.deepEqual(writes, [["mod1", "rocket"]]); assert.equal(host.writes, 0, "the spaces' icons are untouched");
  // Another target of the same picker: its own icon is the one marked.
  floats.open(cx, "mod2", menu(), at, false); picker.open(cx, "mod2");
  assert.equal(byId(draw(), "icon lamp").set.aria_selected, true);
  click("icon rocket"); await Promise.resolve();
  assert.deepEqual(writes, [["mod1", "rocket"], ["mod2", "rocket"]]);
  // Gone by the second press: nothing is written.
  floats.open(cx, "mod1", menu(), at, false); picker.open(cx, "mod1");
  state.alive = false; click("icon house"); await Promise.resolve();
  assert.deepEqual(writes, [["mod1", "rocket"], ["mod2", "rocket"]]); assert.equal(floats.isOpen(), false);
});

test("a stale click after the space goes away does not write", async () => {
  const { view, open, click } = setup();
  await open();
  view.world.spaces.shift();
  click("icon flame");
  await Promise.resolve();
  assert.equal(host.writes, 0);
});
