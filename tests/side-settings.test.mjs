// kanade-side: the head's layout settings button, and what the Menu says about settings.
// The button stands immediately left of the Menu, shows itself over the whole head, and
// leaves its place empty otherwise — the Menu must not move under the pointer.
import { byId, host, makeCx, tree } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const HERDR = `export * from "herdr-stub";
export const agents = () => [], machines = () => [], terminals = () => [], setAgentOrder = () => {}, knownAgents = async () => [], exec = async () => {};`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });
const { Top, settingsName } = await import("../mods/kanade-side/top.js");
const { mainMenu } = await import("../mods/kanade-side/menus.js");

/** The person's shortcuts, as keys.json binds them: layout settings, and Herdr's own (Ctrl+,). */
function bindKeys() {
  host.keys = [
    { section: "layout:herdr-kanade", keys: "alt-shift-s", action: "kanade-core.settings" },
    { section: "global", keys: "ctrl-,", action: "app.settings" },
  ];
}
const setup = () => { const cx = makeCx(); return { cx, top: new Top(cx) }; };
/** The box that holds the settings button (or its empty place) and the Menu button. @param {any} root */
const rightBox = root => [...tree(root)].find(el => el.kids.some(kid => kid.set?.id === "menu"));

test("the head, wide: the settings button is hidden without hover or keyboard, and its place — so the Menu stays put", () => {
  bindKeys(); host.runs.length = 0;
  const { cx, top } = setup(), tools = top.tools;
  assert.deepEqual(tools, ["fold", "settings", "menu"]);
  let root = top.render(), box = rightBox(root);
  const hidden = byId(root, "settings");
  assert.equal(hidden.set.opacity, 0); assert.equal(hidden.on.on_click, undefined);
  assert.equal(hidden.set.tooltip, undefined); assert.equal(hidden.set.role, undefined);
  assert.ok(byId(root, "menu"));
  assert.equal(box.kids.length, 2);
  assert.equal(box.kids[0].set.size, 28); // the tool's own size: the place is the button's, empty
  assert.equal(box.kids[1].set.id, "menu");
  // The pointer anywhere in the head shows it, immediately left of the Menu, at the same size.
  top.nav.inside = true;
  root = top.render(), box = rightBox(root);
  const button = byId(root, "settings");
  assert.equal(button.set.opacity, 1);
  assert.deepEqual(button.moves.opacity, { duration: 220, delay: 120, easing: "ease-out" });
  assert.equal(button.set.size, 28);
  assert.equal(button.set.accessibility_label, "Layout settings, Alt Shift S");
  assert.deepEqual(box.kids.map(kid => kid.set.id), ["settings", "menu"]);
  // Pressed, it opens the layout settings.
  button.on.on_click({}, cx);
  assert.deepEqual(host.runs.at(-1), ["kanade-core.settings", undefined]);
  // The pointer leaves: hidden again, the Menu unmoved.
  top.nav.inside = false;
  root = top.render(), box = rightBox(root);
  assert.equal(byId(root, "settings").set.opacity, 0);
  assert.deepEqual(byId(root, "settings").moves.opacity, { duration: 220, delay: 0, easing: "ease-out" });
  assert.deepEqual(box.kids.map(kid => kid.set.id), ["settings", "menu"]);
  assert.equal(box.kids[0].set.size, 28);
});

test("the head, wide: the keyboard shows the button, walks to it, and Enter opens the layout settings", () => {
  bindKeys(); host.runs.length = 0;
  const { cx, top } = setup();
  top.nav.keyboard = true; top.nav.handle.focus();
  assert.equal(byId(top.render(), "settings").set.opacity, 1);
  assert.equal(byId(top.render(), "settings").moves.opacity, undefined);
  top.on = "fold";
  assert.equal(top.key("right", cx), true); assert.equal(top.on, "settings");
  assert.equal(top.key("right", cx), true); assert.equal(top.on, "menu");
  assert.equal(top.key("left", cx), true); assert.equal(top.on, "settings");
  assert.equal(top.key("enter", cx), true);
  assert.deepEqual(host.runs, [["kanade-core.settings", undefined]]);
  // While the menu is open the button stays shown.
  top.nav.keyboard = false; top.nav.inside = false;
  top.floats.current = { slot: "menu", closing: false };
  assert.equal(byId(top.render(), "settings").set.opacity, 1);
});

test("the head, narrow: a rail holds neither the Menu nor the settings button", () => {
  bindKeys();
  const { top } = setup();
  top.nav.width = 80; top.nav.inside = true;
  assert.deepEqual(top.tools, ["fold"]);
  const root = top.render();
  assert.equal(byId(root, "menu"), undefined);
  assert.equal(byId(root, "settings"), undefined);
  assert.ok(byId(root, "fold"));
});

test("the Menu: Layout settings stays, and Herdr settings right below it opens Herdr's own", () => {
  bindKeys(); host.runs.length = 0;
  host.shared["kanade.update"] = null; host.options = {};
  const rows = mainMenu().rows({ opened: {}, go: f => f, flip() {}, close() {} });
  const layout = rows.find(row => row.key === "settings"), herdr = rows.find(row => row.key === "herdr-settings");
  assert.deepEqual([layout.name, layout.detail], ["Layout settings…", "Alt Shift S"]);
  assert.deepEqual([herdr.name, herdr.detail], ["Herdr settings…", "Ctrl ,"]);
  assert.equal(rows.indexOf(herdr), rows.indexOf(layout) + 1);
  layout.act({});
  herdr.act({});
  assert.deepEqual(host.runs, [["kanade-core.settings", undefined], ["app.settings", undefined]]);
  assert.equal(settingsName(), "Layout settings, Alt Shift S");
});
