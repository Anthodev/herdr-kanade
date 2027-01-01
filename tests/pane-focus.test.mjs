// The head of the focused pane among splits: tinted, ruled at the top, its title in foreground over a dim path,
// and nothing else moved.
import { host, makeCx, tree, byId } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";

const THEME = JSON.parse(readFileSync(new URL("../themes/kanade-mocha.json", import.meta.url))).colors;
Object.assign(host, {
  theme: THEME, panes: [], terminals: [], spaces: [], props: null,
  window: { platform: "linux", buttons: true, visible: true },
});
// What this mod asks of Herdr besides the common stub.
const HERDR = `export * from "herdr-stub"; const h = globalThis.kanadeHost;
export const panes = () => h.panes, terminals = () => h.terminals ?? [], spaces = () => h.spaces, props = () => h.props, window = () => h.window, closeOverlay = () => {};
export const exec = async () => ({ code: 1, stdout: "", stderr: "" }), hc = exec;
export const terminalRows = () => ({ total: 0, rows: [] });`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });

const { default: PaneMod } = await import("../mods/kanade-pane/main.js");
const { roomFor } = await import("../mods/kanade-pane/corner.js");
const { sizes } = await import("../mods/kanade-pane/sizes.js");

const pane = (id, over = {}) => ({
  pane: id, tab: "tab", terminal: `t-${id}`, focused: false, zoomed: false, status: null,
  cwd: "/home/me/code", branch: null, title: "", program: { key: "shell", name: "fish", shell: true }, ...over,
});
const AWAY = { id: "root", children: [{ id: "sidebar", hidden: true }, { id: "work" }, { id: "right", hidden: true }] };

/** One head, drawn as Herdr draws it: a fresh view for the pane `shown` among `members`. */
function head(members, shown, { away = false, compact = false, share = null } = {}) {
  host.panes = members; host.props = { pane: shown }; host.layout = away ? AWAY : null; host.options = compact ? { density: "compact" } : {};
  host.spaces = [{ id: "s", name: "code", machine: null, tabs: [{ id: "tab" }, { id: "other" }] }];
  const mod = new PaneMod(), cx = makeCx();
  mod.init({}, cx);
  // A first drawing lets the reader see the pane (and forget any share); the share is what a later look found.
  if (share !== null) { mod.render(cx); mod.view.context.share = share; }
  return mod.render(cx);
}
const markerOf = el => byId(el, "pane-front");
const groundOf = el => el.set.bg;
const hitOf = el => [...tree(el)].find(e => e.set.id?.endsWith("/pane/hit"));

test("the head announces folded Pi attention until the native terminal changes process", t => {
  const members = [pane("p1", { status: "working" })];
  const worker = { address: "t2", parent: "t-p1", state: "live", status: "working", foreground: { pid: 43 } };
  host.terminals = [{ address: "t-p1", state: "live" }, worker];
  host.shared["kanade.kids"] = { v: 1, kids: [], blocked: [{ address: "t2", root: "t-p1", pid: 43, since: 500 }] };
  t.after(() => { host.terminals = []; delete host.shared["kanade.kids"]; });
  const label = () => hitOf(head(members, "p1")).set.accessibility_label;
  assert.match(label(), /needs you/);
  worker.foreground.pid = 44;
  assert.match(label(), /working/);
});

test("among splits, only the focused head is tinted and ruled", () => {
  const members = [pane("p1", { focused: true }), pane("p2"), pane("p3")];
  const front = head(members, "p1"), rest = head(members, "p2");
  assert.equal(groundOf(front), THEME.selected, "the focused head stands on the current-row ground");
  assert.equal(groundOf(rest), THEME.background, "the others keep the terminal ground");
  const rule = markerOf(front);
  assert.ok(rule, "the accent rule is drawn");
  assert.deepEqual([rule.set.top, rule.set.h, rule.set.bg], [0, 3, THEME.accent]);
  assert.equal(markerOf(rest), undefined, "no rule on a pane in the back");
});

test("alone or zoomed, the focused head stays plain", () => {
  const only = head([pane("p1", { focused: true })], "p1");
  assert.equal(groundOf(only), THEME.background); assert.equal(markerOf(only), undefined, "one pane in the tab: nothing to tell apart");
  const zoomed = head([pane("p1", { focused: true, zoomed: true }), pane("p2")], "p1");
  assert.equal(groundOf(zoomed), THEME.background); assert.equal(markerOf(zoomed), undefined, "zoomed fills the space: as alone");
  const elsewhere = head([pane("p1", { focused: true }), pane("p2", { tab: "other" })], "p1");
  assert.equal(groundOf(elsewhere), THEME.background); assert.equal(markerOf(elsewhere), undefined, "splits of another tab are not beside it");
});

test("the rule clears the corner buttons and the context gauge, and the gauge's notch follows the tint", () => {
  const members = [pane("p1", { focused: true }), pane("p2")];
  for (const compact of [false, true]) {
    const el = head(members, "p1", { away: true, compact, share: 42 }), s = sizes(), rule = markerOf(el);
    assert.ok(rule && byId(el, "unfold") && byId(el, "column"), "the corner buttons are there too");
    const buttons = [...tree(el)].filter(e => e.kids?.some(k => k?.set?.id === "unfold" || k?.set?.id === "column"));
    assert.ok(buttons.length && buttons.every(e => rule.set.top + rule.set.h <= e.set.top), `rule above every button (compact=${compact})`);
    const room = roomFor({ left: true, right: true }, s);
    const box = [...tree(el)].find(e => e.set.h === s.head && e.set.w > 0 && e.kids?.some(k => k?.set?.id === "pane-front"));
    assert.ok(box, "the head box holding the rule");
    assert.equal(rule.set.w, box.set.w - room.right, "the rule spans the head without the buttons' room");
    assert.equal(rule.set.left, 0, "it starts where the head starts");
    const gaugeBox = byId(el, "context");
    assert.ok(gaugeBox && rule.set.top + rule.set.h < s.head - gaugeBox.set.h, "the rule is far from the gauge at the foot");
    const notch = byId(el, "context/gauge").kids.find(e => e.set.w === 4 && e.set.h === 2);
    assert.equal(notch.set.bg, THEME.selected, "the notch is cut in the tinted ground, not the plain one");
  }
  const plain = head([pane("p1", { focused: true })], "p1", { share: 42 });
  assert.equal(byId(plain, "context/gauge").kids.find(e => e.set.w === 4 && e.set.h === 2).set.bg, THEME.background, "alone, the notch keeps the plain ground");
});

const DARK = JSON.parse(readFileSync(new URL("../themes/kanade-dark.json", import.meta.url))).colors;
/** The ink a text is drawn in: its own, or the one it inherits from the row. */
function inkOf(el, text) {
  const walk = (e, inherited) => {
    const own = e.set.text_color ?? inherited;
    if (e.kids?.includes(text)) return own;
    for (const kid of e.kids ?? []) if (kid && typeof kid === "object" && kid.kids) { const found = walk(kid, own); if (found !== undefined) return found; }
    return undefined;
  };
  return walk(el, undefined);
}
const luminance = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrastOf = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

test("the front head's title is foreground and its path stays in the detail ink, on either ground", () => {
  const members = [pane("p1", { focused: true }), pane("p2")];
  const front = head(members, "p1"), rest = head(members, "p2"), alone = head([pane("p1", { focused: true })], "p1");
  for (const [el, title] of [[front, THEME.foreground], [alone, THEME.foreground], [rest, THEME.muted]]) {
    assert.equal(inkOf(el, "fish"), title, "the title keeps its ink");
    assert.equal(inkOf(el, "~/code"), THEME.dim, "the path is the detail ink, front or rest");
  }
  for (const theme of [THEME, DARK]) for (const ground of [theme.background, theme.selected])
    assert.ok(contrastOf(theme.dim, ground) >= 4.5, `dim on ${ground} keeps 4.5:1`);
  assert.equal(hitOf(front).set.aria_selected, true);
  assert.match(hitOf(front).set.accessibility_label, /current/, "the front head still says it is current");
  assert.doesNotMatch(hitOf(rest).set.accessibility_label, /current/, "a head in the back does not");
});

test("geometry and the row's own press are untouched: the rule stands behind the row and says nothing", () => {
  const members = [pane("p1", { focused: true }), pane("p2")];
  const front = head(members, "p1"), rest = head(members, "p2");
  const placed = el => {
    const hit = hitOf(el), icon = [...tree(el)].find(e => e.set.left === 20 && e.set.top === 10), name = [...tree(el)].find(e => e.kids?.includes("fish"));
    return { hit: [hit.set.left, hit.set.right, hit.set.top, hit.set.bottom], icon: [icon.set.left, icon.set.top], nameLeft: name.set.left,
      click: typeof hit.on.on_click, down: typeof hit.on["on_mouse_down:left"] };
  };
  assert.deepEqual(placed(front), placed(rest), "the same row in the same place, with the same press");
  const all = [...tree(front)], rule = markerOf(front);
  assert.ok(all.indexOf(rule) < all.indexOf(hitOf(front)), "the rule is laid before the row it underlays");
  assert.deepEqual(rule.on, {}, "the rule takes no press");
  assert.equal(rule.set.role, undefined, "nor is it read as a control");
});
