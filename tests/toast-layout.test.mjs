// kanade-toast: the drawn notification — agent and terminal sources in three lines, others as they were.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { byId, host, texts, tree } from "./lib-stubs.mjs";

const HERDR = `export * from "herdr-stub";
export const props = () => globalThis.kanadeHost.note, terminals = () => globalThis.kanadeHost.terminals ?? [], panes = () => globalThis.kanadeHost.panes ?? [], machines = () => [], closeOverlay = id => { (globalThis.kanadeHost.closed ??= []).push(id); };`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });

const { default: Toast } = await import("../mods/kanade-toast/main.js");
const { project } = await import("../mods/kanade-toast/names.js");

const PI = { key: "pi", name: "Pi", icon: "icons/pi.svg", tint: true, agent: true };
const MAKE = { key: "make", name: "Make", icon: "icons/make.svg", tint: true, agent: false, shell: false };
const SHELL = { key: "shell", name: "zsh", icon: "icons/zsh.svg", tint: true, agent: false, shell: true };
const MYSTERY = { key: "mystery", name: "Mystery", agent: true };
const RUNNER = { key: "runnerx", name: "RunnerX", agent: false, shell: false };
const seen = texts => texts.join(" ");
const elWith = (el, text) => [...tree(el)].find(e => e.kids.includes(text));
function pathTo(el, text, trail = []) {
  if (el.kids?.includes(text)) return [...trail, el];
  for (const kid of el.kids ?? []) if (kid?.kids) { const found = pathTo(kid, text, [...trail, el]); if (found) return found; }
  return null;
}
function setup(note, { hide = false, spaces, panes, terminals } = {}) {
  host.theme = JSON.parse(readFileSync(new URL("../themes/kanade-dark.json", import.meta.url))).colors;
  host.note = note; host.closed = []; host.runs = []; host.options = hide ? { hide_names: true } : {};
  host.spaces = spaces ?? [{ name: "secret-api", machine: null, branch: "fix/login-bug", tabs: [{ id: "a1", name: "Deploy it" }] }];
  host.panes = panes ?? [{ pane: "p1", terminal: "t1", tab: "a1", name: "billing", branch: null, program: PI }, { pane: "p2", terminal: "t4", tab: "a1", name: "build", branch: null, program: MAKE }, { pane: "p3", terminal: "t5", tab: "a1", name: "prompt", branch: null, program: SHELL }];
  host.terminals = terminals ?? [{ address: "t1", state: "live", program: PI }, { address: "t4", state: "live", program: MAKE, name: "build" }, { address: "t5", state: "live", program: SHELL, name: "prompt" }];
}
const agentNote = (terminal, title = "Pi needs you", overlay = "o1") => ({ title, body: "secret-api / Deploy it", level: "warning", action: { name: "agent.focus", args: { terminal } }, overlay });
const click = el => byId(el, "toast").on.on_click({}, { write_to_clipboard() {} });

test("the tool's name is not repeated when it is also the title", () => {
  setup({ title: "Make", body: "Build completed", action: { name: "terminal.peek", args: { terminal: "t4" } } });
  const el = new Toast().render(), attrs = byId(el, "toast").set;
  assert.ok(texts(el).includes("Build completed"));
  assert.doesNotMatch(seen(texts(el)), /Make/);
  assert.equal(attrs.tooltip, "Make\nBuild completed\nsecret-api");
  assert.equal(attrs.accessibility_label, "Make, Build completed, secret-api, Show");
});

test("Hide names protects normalized workspace and tab names on every surface", () => {
  const spaces = [{ name: "Private  Project", tabs: [{ id: "a1", name: "Deploy  it" }] }];
  setup({ title: "Private  Project saved", body: "Private  Project / Deploy  it", action: { name: "terminal.peek", args: { terminal: "t4" } } }, { hide: true, spaces });
  const el = new Toast().render(), attrs = byId(el, "toast").set;
  for (const text of [seen(texts(el)), attrs.tooltip, attrs.accessibility_label]) assert.doesNotMatch(text, /Private|Deploy| \/ /);
});

test("an agent with its logo: no redundant name on screen, the event semibold, the workspace and a muted Show at bottom, the name whole in the tooltip and read aloud", () => {
  setup(agentNote("t1"));
  const el = new Toast().render(), shown = texts(el);
  for (const text of ["Input required", "secret-api", "Show"]) assert.ok(shown.includes(text), text);
  for (const text of ["Pi", "Pi needs you", "Deploy it", "secret-api / Deploy it", "login-bug"]) assert.ok(!shown.includes(text), text);
  assert.equal(seen(shown).includes("Pi"), false, "the logo already says who it is: the name is not redundant on screen");
  const event = elWith(el, "Input required");
  assert.deepEqual([event.set.font_weight, event.set.text_color, event.set.text_size], [550, host.theme.foreground, 13], "the event alone is semibold");
  assert.equal(byId(el, "toast").set.tooltip, "Pi\nInput required\nsecret-api", "the full identity is in the tooltip even though nothing was cut");
  assert.ok(byId(el, "toast").set.accessibility_label.includes("Pi"), "and in the accessible name");
  const place = elWith(el, "secret-api");
  assert.deepEqual([place.set.text_color, place.set.text_size], [host.theme.muted, 12]);
  const show = elWith(el, "Show"), path = pathTo(el, "Show");
  assert.deepEqual([show.set.text_color, show.set.text_size], [host.theme.muted, 12], "Show is muted and small");
  assert.equal(path.at(-2).set.justify_end, true, "Show is aligned to the bottom right, clear of the workspace");
  const picture = [...tree(el)].find(e => typeof e.path === "string");
  assert.match(picture.path, /icons\/pi\.svg$/);
  assert.ok(picture.set.size > 16, `the program logo is drawn larger than the ordinary 16px box (${picture.set.size})`);
  assert.ok(byId(el, "state"), "the semantic state bar is still there");
  click(el);
  assert.deepEqual(host.runs, [["agent.focus", { terminal: "t1" }]], "the whole toast still answers");
  assert.deepEqual(host.closed, ["o1"]);
  setup(null);
});

test("a finished agent: Task completed, and no Show where it cannot be answered", () => {
  setup(agentNote("t9", "Pi finished"));
  const el = new Toast().render(), shown = texts(el);
  assert.ok(shown.includes("Pi") && shown.includes("Task completed") && shown.includes("secret-api"));
  assert.ok(!shown.includes("Show"));
  click(el);
  assert.deepEqual(host.runs, [], "no action is invented");
  assert.deepEqual(host.closed, ["o1"]);
  setup(null);
});

test("long names are cut with an ellipsis and given whole in the tooltip", () => {
  const longAgent = "Averyverylongagentnameinthiswindow", longSpace = "a-very-long-workspace-name-for-a-space";
  setup({ title: `${longAgent} needs you`, body: `${longSpace} / Deploy it`, level: "warning", action: { name: "agent.focus", args: { terminal: "t1" } }, overlay: "o-long" },
    { spaces: [{ name: longSpace, machine: null, branch: null, tabs: [{ id: "a1", name: "Deploy it" }] }] });
  const el = new Toast().render(), shown = seen(texts(el)), tip = byId(el, "toast").set.tooltip ?? "";
  assert.ok(!shown.includes(longAgent) && shown.includes("…"), "the agent name is not on screen at all — its logo is — and the workspace is ellipsised, not spilled");
  assert.ok(!shown.includes(longSpace), "the workspace leaves room for Show and is ellipsised");
  assert.deepEqual(tip.split("\n"), [longAgent, "Input required", longSpace]);
  setup(null);
});

test("names hidden: made-up words on screen, in the tooltip and read aloud — no real name anywhere", () => {
  const real = /secret-api|Deploy it|billing|login-bug|\/home\/me/i;
  setup(agentNote("t1"), { hide: true });
  const el = new Toast().render();
  assert.doesNotMatch(seen(texts(el)), real);
  assert.ok(!texts(el).includes("Pi") && texts(el).includes("Input required") && texts(el).includes(project("secret-api")), "the logo names the agent: no name on screen, made-up workspace only");
  assert.equal(byId(el, "toast").set.tooltip, `Pi\nInput required\n${project("secret-api")}`, "the made-up identity is whole in the tooltip, uncut");
  assert.ok(byId(el, "toast").set.accessibility_label.includes("Pi"));
  assert.doesNotMatch(byId(el, "toast").set.accessibility_label, real);
  const loud = { title: `secret-api billing ${"checkpoint ".repeat(24)}`, body: "secret-api / Deploy it", level: "success", action: { name: "terminal.peek", args: { terminal: "t4" } }, overlay: "o-masked" };
  setup(loud, { hide: true });
  const tool = new Toast().render(), tip = byId(tool, "toast").set.tooltip ?? "";
  assert.ok(tip.startsWith("Make\n"), "the cut message is given whole in the tooltip, behind the tool's identity");
  assert.ok(!texts(tool).includes("Make"), "its logo names it: no redundant program name on screen");
  assert.doesNotMatch(`${tip} ${byId(tool, "toast").set.accessibility_label} ${seen(texts(tool))}`, real);
  setup(null);
});

test("a terminal tool with its logo: no redundant program name, the message semibold, the workspace and Show muted at bottom, its identity in the tooltip and read aloud", () => {
  setup({ title: "Build finished", body: "secret-api / Deploy it", level: "success", action: { name: "terminal.peek", args: { terminal: "t4" } }, overlay: "o2" });
  const el = new Toast().render(), shown = texts(el);
  for (const text of ["Build finished", "secret-api", "Show"]) assert.ok(shown.includes(text), text);
  assert.ok(!shown.includes("Make") && !shown.includes("Deploy it"));
  assert.deepEqual([elWith(el, "Build finished").set.font_weight, elWith(el, "Build finished").set.text_color], [550, host.theme.foreground], "the event alone is semibold, in the primary ink");
  assert.deepEqual([elWith(el, "secret-api").set.text_color, elWith(el, "secret-api").set.text_size], [host.theme.muted, 12], "the bottom line is the workspace only, muted");
  assert.equal(pathTo(el, "Show").at(-2).set.justify_end, true, "Show stays small and muted at bottom right");
  assert.equal(byId(el, "toast").set.tooltip, "Make\nBuild finished\nsecret-api", "the full identity is in the tooltip even though nothing was cut");
  assert.ok(byId(el, "toast").set.accessibility_label.includes("Make"), "and in the accessible name");
  assert.deepEqual([elWith(el, "Show").set.text_color, elWith(el, "Show").set.text_size], [host.theme.muted, 12]);
  const picture = [...tree(el)].find(e => typeof e.path === "string");
  assert.match(picture.path, /icons\/make\.svg$/);
  assert.ok(picture.set.size > 16);
  click(el);
  assert.deepEqual(host.runs, [["terminal.peek", { terminal: "t4" }]]);
  setup(null);
});

test("a generic fallback drawing retains the sender: an agent in sparkles, a tool in square-terminal", () => {
  setup({ title: "Mystery needs you", body: "secret-api / Deploy it", level: "warning", action: { name: "agent.focus", args: { terminal: "t10" } }, overlay: "o10" },
    { panes: [{ pane: "p10", terminal: "t10", tab: "a1", name: "mystery", branch: null, program: MYSTERY }], terminals: [{ address: "t10", state: "live", program: MYSTERY }] });
  let el = new Toast().render(), shown = texts(el);
  for (const text of ["Mystery", "Input required", "secret-api", "Show"]) assert.ok(shown.includes(text), text);
  assert.equal(elWith(el, "Mystery").set.font_weight, 550);
  assert.notEqual(elWith(el, "Input required").set.font_weight, 550, "three lines: only the retained sender is semibold");
  assert.equal(pathTo(el, "Show").at(-2).set.justify_end, true, "Show stays at bottom right");
  let picture = [...tree(el)].find(e => typeof e.path === "string");
  assert.match(picture.path, /\/sparkles\.svg$/, "no usable logo: the drawing the fallback resolves to");
  setup({ title: "Widget built", body: "secret-api / Deploy it", level: "success", action: { name: "terminal.peek", args: { terminal: "t11" } }, overlay: "o11" },
    { panes: [{ pane: "p11", terminal: "t11", tab: "a1", name: "widget", branch: null, program: RUNNER }], terminals: [{ address: "t11", state: "live", program: RUNNER }] });
  el = new Toast().render();
  shown = texts(el);
  for (const text of ["RunnerX", "Widget built", "secret-api", "Show"]) assert.ok(shown.includes(text), text);
  assert.equal(elWith(el, "RunnerX").set.font_weight, 550, "a square-terminal names no tool: its name stays");
  picture = [...tree(el)].find(e => typeof e.path === "string");
  assert.match(picture.path, /\/square-terminal\.svg$/, "no usable logo: the drawing the fallback resolves to");
  click(el);
  assert.deepEqual(host.runs, [["terminal.peek", { terminal: "t11" }]]);
  setup(null);
});

test("a plain shell terminal: Terminal heading and icon, the event, the workspace, Show at bottom right", () => {
  setup({ title: "Prompt ready", body: "secret-api / Deploy it", level: "info", action: { name: "terminal.peek", args: { terminal: "t5" } }, overlay: "o5" });
  const el = new Toast().render(), shown = texts(el);
  for (const text of ["Terminal", "Prompt ready", "secret-api", "Show"]) assert.ok(shown.includes(text), text);
  assert.ok(!shown.includes("zsh") && !shown.includes("Deploy it"), "no shell name standing in for the terminal, no tab");
  assert.equal(elWith(el, "Terminal").set.font_weight, 550, "a generic icon names nobody: the sender stays, semibold");
  assert.equal(elWith(el, "Prompt ready").set.text_color, host.theme.foreground);
  assert.notEqual(elWith(el, "Prompt ready").set.font_weight, 550, "in three lines only the sender is semibold");
  assert.deepEqual([elWith(el, "Show").set.text_color, elWith(el, "Show").set.text_size], [host.theme.muted, 12]);
  assert.equal(pathTo(el, "Show").at(-2).set.justify_end, true, "Show stays bottom right");
  const picture = [...tree(el)].find(e => typeof e.path === "string");
  assert.match(picture.path, /terminal\.svg$/, "the terminal icon, not the shell's logo");
  assert.ok(picture.set.size > 16);
  click(el);
  assert.deepEqual(host.runs, [["terminal.peek", { terminal: "t5" }]]);
  setup({ title: "Deployment finished", level: "success", action: { name: "terminal.peek", args: { terminal: "t8" } }, overlay: "o6" },
    { panes: [], terminals: [{ address: "t8", state: "live", program: SHELL }] });
  const stray = new Toast().render();
  assert.ok(texts(stray).includes("Terminal") && texts(stray).includes("Deployment finished") && texts(stray).includes("Show"));
  assert.ok(!texts(stray).includes("secret-api"), "no pane and no place in the body: no fabricated workspace");
  assert.equal(pathTo(stray, "Show").at(-2).set.justify_end, true);
  setup(null);
});

test("source unknown: the generic title and body stay whole, Undo stays Undo", () => {
  setup({ title: "Build finished", body: "secret-api / Deploy it", level: "success", action: { name: "terminal.peek", args: { terminal: "t9" } }, overlay: "o3" });
  let el = new Toast().render();
  assert.ok(texts(el).includes("Build finished") && texts(el).includes("secret-api / Deploy it"), "nothing is dropped or invented");
  setup({ title: "Note deleted", body: "Undo", action: { name: "kanade-core.undo" }, overlay: "o4" });
  el = new Toast().render();
  assert.ok(texts(el).includes("Note deleted") && texts(el).includes("Undo"));
  click(el);
  assert.deepEqual(host.runs, [["kanade-core.undo", {}]]);
  setup(null);
});

test("a sub-agent's finish is still closed unseen", () => {
  setup(agentNote("t2", "Pi finished", "o-child"), { terminals: [{ address: "t1", state: "live", program: PI }, { address: "t2", state: "live", parent: "t1", program: PI }] });
  const el = new Toast().render();
  assert.deepEqual(host.closed, ["o-child"]);
  assert.deepEqual(texts(el), []);
  setup(null);
});
