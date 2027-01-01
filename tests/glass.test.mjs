// From the Look switch to the managed layout, including Herdr's own theme picker.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { host, makeCx, tick } from "./lib-stubs.mjs";

registerHooks({ resolve(name, context, next) {
  if (name !== "herdr" && name !== "fs/promises") return next(name, context);
  const source = name === "fs/promises" ? 'export const readdir = async () => ["kanade-core"];' :
    `export * from ${JSON.stringify(next(name, context).url)};
     export const agents = () => [], terminals = () => [], updates = () => null, closeOverlay = () => {}, watchFolder = async () => [],
       panes = () => globalThis.kanadeHost.panes ?? [], themes = () => globalThis.kanadeHost.themes.map(name => ({ name }));`;
  return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
} });
const { default: Core } = await import("../mods/kanade-core/main.js");
const { THEMES } = await import("../mods/kanade-core/install.js");
const { baseLayout, find } = await import("../mods/kanade-core/base.js");
const { compose } = await import("../mods/kanade-core/compose.js");
const { choices, reset, takeBack, themeNow } = await import("../mods/kanade-settings/choices.js");
const { rowsIn } = await import("../mods/kanade-settings/sections.js");

test("Glass alone invalidates core; base selection, reselect, reset and undo stay independent", async t => {
  const cx = makeCx(), core = new Core(), jobs = [], win = { open: {}, find: {}, all: {}, pick(f) { f(); } };
  host.themes = THEMES;
  host.checking = true; core.init(null, cx); host.checking = false;
  cx.spawn = f => { jobs.push(f(cx)); };
  const now = Date.now;
  let clock = now();
  t.mock.method(Date, "now", () => clock);
  const row = key => rowsIn("look", win).find(r => r.key === "o-" + key);
  const apply = async () => {
    await choices.queue;
    host.options = JSON.parse(host.files["/app/settings.json"] ?? "{}").layouts?.["herdr-kanade"] ?? {};
    core.render(cx); tick(cx); await Promise.all(jobs.splice(0));
    const tree = JSON.parse(host.files["/app/layouts/herdr-kanade.json"]);
    host.settings.theme = tree.theme.dark ?? tree.theme;
    clock += 5000; // Past the grace period while the layout catches up.
    return tree;
  };
  assert.equal((await apply()).theme, "kanade-mocha");
  assert.equal(row("glass").check, false);
  row("glass").act(cx);
  assert.equal((await apply()).theme, "kanade-mocha-glass");
  assert.deepEqual(themeNow(), { name: "kanade-mocha", over: "" });
  assert.equal(row("glass").check, true);
  row("theme").act(cx);
  assert.equal((await apply()).theme, "kanade-dark-glass");
  assert.equal(host.shared["kanade.theme"].name, "kanade-dark");
  host.settings.theme = "nord";
  assert.equal(themeNow().over, "nord");
  row("theme").act(cx);
  assert.deepEqual((await apply()).theme, { light: "kanade-dark-glass", dark: "kanade-dark-glass" });
  reset("look", "Look");
  assert.equal((await apply()).theme, "kanade-mocha");
  assert.deepEqual(host.options, {});
  await takeBack();
  assert.equal((await apply()).theme, "kanade-dark-glass");
  row("glass").keys.delete(cx);
  assert.equal((await apply()).theme, "kanade-dark");
  assert.deepEqual(themeNow(), { name: "kanade-dark", over: "" });
});

test("only visible splits in the active tab change Glass margins, without file work", t => {
  const cx = makeCx(), core = new Core();
  const layout = compose(baseLayout(), { theme: "kanade-mocha", glass: true, themes: THEMES, fonts: {}, off: [],
    right: ["files", "sessions"], there: ["kanade-files", "kanade-sessions"], lower: [], active: {} });
  Object.assign(host, { layout, options: { glass: true }, focused: { space: "s", tab: "a" }, runs: [], timers: [],
    panes: [{ tab: "a" }, { tab: "b" }, { tab: "b", mod: "editor" }], shared: {}, checking: true });
  core.init(null, cx); host.checking = false;
  const settle = t.mock.method(core.view, "settle", () => {});
  const paint = command => {
    core.render(cx); tick(cx);
    const runs = host.runs.splice(0);
    assert.deepEqual(runs, command ? ["work-left", "work-right", "kanade-work-top", "kanade-work-bottom"].map(id => [command, { id }]) : []);
    for (const [name, { id }] of runs) { find(host.layout, id).hidden = name === "layout.hide"; }
  };
  paint();
  host.focused.tab = "b"; paint("layout.show"); paint();
  host.panes[2].zoomed = true; paint("layout.hide");
  host.panes[2].zoomed = false; paint("layout.show");
  host.focused.tab = "a"; paint("layout.hide");
  host.panes.push({ tab: "a" }); paint("layout.show"); paint();
  host.options.pane_gaps = "4"; paint();
  host.panes.pop(); paint("layout.hide"); paint();
  host.layout = baseLayout(); // Glass requested but its theme isn't available yet.
  host.focused.tab = "b"; paint();
  assert.equal(settle.mock.callCount(), 1, "only the initial render settles files");
});
