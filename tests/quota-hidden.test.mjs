// The settings and the foot's own menu choose which quota rows show; the foot only draws the shown ones. Only Herdr's shared state is common to both.
import { host as h } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const HERDR = `export * from "herdr-stub";
export const agents = () => [], machines = () => [], terminals = () => [], setAgentOrder = () => {}, knownAgents = async () => [], exec = async () => {};`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });

const HIDDEN = "kanade.side.hiddenQuotas", HWINDOWS = "kanade.side.hiddenQuotaWindows";
const NOW = 1.8e12, S = NOW / 1000, HOUR = 3600; Date.now = () => NOW;
const { footRows } = await import("../mods/kanade-side/foot.js");
const { detectedQuotas, hiddenIds, hiddenWindowIds, isQuotaShown, quotaWindowId, setHiddenQuotaWindows, setHiddenQuotas, toggleQuota, toggleQuotaWindow } = await import("../lib/quota-hidden.js");
const { Column } = await import("../mods/kanade-side/column.js");

const provider = (id, name, left = 62) => ({ id, name, plan: null, windows: [{ id: "w", name: "5 hours", left, resets: S + 2 * HOUR }], failed: null });
const claude = () => provider("claude", "Claude Code");
const codex = () => provider("codex", "Codex", 40);
const reset = providers => {
  h.shared = { "kanade.quota": { v: 1, providers } };
  h.options = {}; h.spaces = [{ id: "s", active: true, machine: null }]; h.runs = []; h.writes = 0;
};
const view = (open = {}, more = {}) => ({ floats: {}, nav: { inside: false }, open, rail: false, ...more });
const keysOf = rs => rs.map(r => r.key);

test("detected providers are kanade.quota's, in its order — a future one included, names as data", () => {
  reset([provider("future-one", "Future <One> & Co"), claude(), codex()]);
  assert.deepEqual(detectedQuotas(), [{ id: "future-one", name: "Future <One> & Co", windows: [{ id: "w", name: "5 hours" }] }, { id: "claude", name: "Claude Code", windows: [{ id: "w", name: "5 hours" }] }, { id: "codex", name: "Codex", windows: [{ id: "w", name: "5 hours" }] }]);
  const [first] = detectedQuotas();
  assert.notEqual(first, h.shared["kanade.quota"].providers[0], "copies, not the shared entries themselves");
  toggleQuota("future-one");
  assert.deepEqual(detectedQuotas().map(p => p.id), ["future-one", "claude", "codex"], "hidden is still detected: the filter is the foot's, not the summary's");
});

test("no provider reported, none detected — whatever shape the summary is in", () => {
  for (const odd of [null, 3, "x", {}, { v: 2, providers: [claude()] }, { v: 1 }, { v: 1, providers: {} }, { v: 1, providers: [] }]) {
    h.shared = { "kanade.quota": odd };
    assert.deepEqual(detectedQuotas(), [], JSON.stringify(odd));
  }
  h.shared = {};
  assert.deepEqual(detectedQuotas(), []);
});

test("malformed and duplicate providers are dropped, the first of an id stands", () => {
  h.shared = { "kanade.quota": { v: 1, providers: [null, 3, "x", {}, { id: 3, name: "No" }, { id: "", name: "Empty" }, { id: "noname" }, { id: "badname", name: 3 }, { id: "emptyname", name: "" }, claude(), { id: "claude", name: "Again" }, codex()] } };
  assert.deepEqual(detectedQuotas(), [{ id: "claude", name: "Claude Code", windows: [{ id: "w", name: "5 hours" }] }, { id: "codex", name: "Codex", windows: [{ id: "w", name: "5 hours" }] }]);
});

test("detected windows: valid ones in order, malformed and duplicate dropped, a new one listed by itself", () => {
  const odd = { id: "codex", name: "Codex", windows: [null, 3, {}, { id: "", name: "Empty" }, { id: "primary" }, { id: "bad", name: 3 }, { id: "primary", name: "5 hours" }, { id: "primary", name: "Again" }, { id: "secondary", name: "Week" }] };
  h.shared = { "kanade.quota": { v: 1, providers: [odd, { id: "bare", name: "Bare" }, { id: "odd", name: "Odd", windows: {} }] } };
  assert.deepEqual(detectedQuotas(), [
    { id: "codex", name: "Codex", windows: [{ id: "primary", name: "5 hours" }, { id: "secondary", name: "Week" }] },
    { id: "bare", name: "Bare", windows: [] },
    { id: "odd", name: "Odd", windows: [] },
  ]);
});

test("hidden windows: only changes write, colon ids stay whole, stale kept, a new window shown by default", () => {
  reset([claude(), codex()]);
  assert.deepEqual(hiddenWindowIds(), []);
  setHiddenQuotaWindows([]); toggleQuotaWindow("", "x"); toggleQuotaWindow("codex", "");
  assert.equal(h.writes, 0);
  toggleQuotaWindow("codex", "codex:primary");
  assert.deepEqual([h.shared[HWINDOWS], h.writes], [[quotaWindowId("codex", "codex:primary")], 1]);
  assert.ok(quotaWindowId("codex", "codex:primary") !== quotaWindowId("codex:primary", "x") && quotaWindowId("a:b", "c") !== quotaWindowId("a", "b:c"), "the pair, not a colon join");
  setHiddenQuotaWindows([quotaWindowId("codex", "codex:primary"), quotaWindowId("codex", "codex:primary"), ""]);
  assert.equal(h.writes, 1, "the same set writes nothing");
  assert.equal(isQuotaShown("codex", "codex:primary"), false);
  assert.equal(isQuotaShown("codex", "brand-new"), true, "a window discovered later is shown until hidden");
  assert.equal(isQuotaShown("claude", "codex:primary"), true, "another provider's window is untouched");
  toggleQuota("codex");
  assert.equal(isQuotaShown("codex", "brand-new"), false, "a hidden provider hides every window");
  assert.equal(isQuotaShown("codex"), false);
  toggleQuota("codex");
  toggleQuotaWindow("codex", "codex:primary");
  assert.deepEqual([h.shared[HWINDOWS], isQuotaShown("codex", "codex:primary")], [[], true]);
  // Malformed stored prefs read as none, without rewriting; a stale pair is kept.
  h.shared[HWINDOWS] = "codex";
  assert.deepEqual(hiddenWindowIds(), []);
  h.shared[HWINDOWS] = [quotaWindowId("ghost", "w"), 3, ""];
  assert.deepEqual(hiddenWindowIds(), [quotaWindowId("ghost", "w")]);
  const writes = h.writes;
  setHiddenQuotaWindows([quotaWindowId("ghost", "w")]);
  assert.equal(h.writes, writes, "reading and re-setting the kept stale pair write nothing");
  toggleQuotaWindow("claude", "w");
  assert.deepEqual(h.shared[HWINDOWS], [quotaWindowId("ghost", "w"), quotaWindowId("claude", "w")], "toggling another keeps the stale pair");
});

test("only changes write the shared preference; toggles use the latest ids", () => {
  reset([claude(), codex()]);
  assert.deepEqual(hiddenIds(), []);
  setHiddenQuotas([]);
  toggleQuota("");
  assert.equal(h.writes, 0);
  toggleQuota("claude");
  setHiddenQuotas(["claude", "claude", ""]);
  assert.deepEqual([h.shared[HIDDEN], h.writes], [["claude"], 1]);
  toggleQuota("codex");
  setHiddenQuotas(["codex", "claude"]);
  assert.deepEqual([h.shared[HIDDEN], h.writes], [["claude", "codex"], 2], "the same ids in another order write nothing");
  toggleQuota("claude");
  toggleQuota("codex");
  toggleQuota("codex");
  assert.deepEqual([h.shared[HIDDEN], h.writes], [["codex"], 5]);
  toggleQuota("codex");
  assert.deepEqual([h.shared[HIDDEN], h.writes], [[], 6]);
});

test("malformed preferences are ignored and duplicates dropped without rewriting on read", () => {
  reset([claude(), codex()]);
  for (const odd of [null, 3, "claude", {}]) {
    h.shared[HIDDEN] = odd;
    assert.deepEqual(hiddenIds(), []);
  }
  h.shared[HIDDEN] = ["claude", "claude", 3, "", "codex"];
  assert.deepEqual(hiddenIds(), ["claude", "codex"]);
  setHiddenQuotas(["claude", "codex"]);
  assert.equal(h.writes, 0);
});

test("the foot: a hidden provider's row is not drawn — folded, unfolded, in the rail — and nothing is asked of it", () => {
  reset([claude(), codex()]);
  const [first] = footRows(view());
  assert.deepEqual(keysOf(footRows(view())), ["q-claude", "q-codex", "machine"]);
  const menu = first.menu().rows({ go: f => f });
  assert.deepEqual(menu.map(r => r.key), ["fold", "read", "hide"], "the row's menu keeps the details and Read again, then Hide");
  assert.equal(first.keys, undefined, "no key hides it either — the existing menu (Shift+F10) does; no new shortcut");
  toggleQuota("claude");
  assert.deepEqual([h.shared[HIDDEN], h.runs], [["claude"], []], "hiding asks nothing: no refresh, no collection change");
  assert.deepEqual(h.shared["kanade.quota"].providers.map(p => p.id), ["claude", "codex"], "still collected and published, only not drawn");
  assert.deepEqual(keysOf(footRows(view())), ["q-codex", "machine"]);
  assert.deepEqual(keysOf(footRows(view({ "q-claude": true }))), ["q-codex", "machine"], "unfolded, its windows are not drawn either");
  assert.deepEqual(keysOf(footRows(view({}, { rail: true }))), ["q-codex", "machine"], "the rail doesn't draw it");
  toggleQuota("codex");
  assert.deepEqual([h.shared[HIDDEN], keysOf(footRows(view()))], [["claude", "codex"], ["machine"]], "every quota hidden: the machine row stands alone, no foot row added");
});

test("the foot's Hide: hides at action time, idempotently, preserving the ids already there", () => {
  reset([claude(), codex()]);
  const v = view({ "q-claude": true });
  const [first] = footRows(v);
  // Left click still flips the details; the menu does the hiding.
  first.act({ notify() {} });
  assert.equal(v.open["q-claude"], false);
  first.act({ notify() {} });
  assert.equal(v.open["q-claude"], true);
  const menu = first.menu().rows({ go: f => f });
  assert.deepEqual(menu.map(r => [r.key, r.name, r.icon]), [["fold", "Hide the details", "fold-vertical"], ["read", "Read again", "refresh-cw"], ["hide", "Hide", "eye-off"]]);
  // The menu was built while nothing was hidden; meanwhile the settings hid Codex, and a gone provider's id stands.
  h.shared[HIDDEN] = ["ghost", "codex"];
  const hide = menu[2].act;
  hide();
  assert.deepEqual([h.shared[HIDDEN], h.writes, h.runs], [["ghost", "codex", "claude"], 1, []], "reads the latest ids at action time, preserving the others including a stale one; asks no refresh");
  assert.deepEqual(h.shared["kanade.quota"].providers.map(p => p.id), ["claude", "codex"], "collection and summary unchanged");
  assert.deepEqual(keysOf(footRows(v)), ["machine"], "its row and windows are gone at once");
  hide();
  assert.deepEqual([h.shared[HIDDEN], h.writes], [["ghost", "codex", "claude"], 1], "a second press is idempotent: no duplicate, no write");
  // In the rail there is no details entry, and Hide still stands after Read again.
  h.shared[HIDDEN] = [];
  const [railFirst] = footRows(view({}, { rail: true }));
  assert.deepEqual(railFirst.menu().rows({ go: f => f }).filter(Boolean).map(r => r.key), ["read", "hide"]);
});

test("the foot's Hide: the closing menu's slot is forgotten before its anchor row goes", () => {
  // Regression (native): m.go closes the menu, but Floats holds it — closing, view and all — until the fade timer; hiding removes the row anchoring its popup, and the closing draw then notified the dead menu view (`cx.notify(entity) expects a live Entity`, float.js/bus.js). Hide must forget the slot synchronously, after the close and before the write that removes the row.
  reset([claude(), codex()]);
  const bare = { current: null, forget() { throw new Error("forget must not be called with no menu open"); } };
  const [bareFirst] = footRows(view({}, { floats: bare }));
  bareFirst.menu().rows({ go: f => f }).find(r => r.key === "hide").act();
  assert.deepEqual([h.shared[HIDDEN], h.writes], [["claude"], 1], "no open menu: hiding still works, forget is not called empty");
  reset([claude(), codex()]);
  const order = [];
  const floats = { current: { slot: "foot/q-claude/menu" }, forget(slot) { order.push(["forget", slot, h.writes]); if (this.current?.slot === slot) this.current = null; } };
  const [first] = footRows(view({}, { floats }));
  const hide = first.menu().rows({ go: f => cx => { order.push(["close"]); f(cx); } }).find(r => r.key === "hide").act;
  hide({});
  assert.deepEqual(order, [["close"], ["forget", "foot/q-claude/menu", 0]], "after m.go's close, the slot is forgotten before any shared write");
  assert.deepEqual([h.shared[HIDDEN], h.writes, floats.current], [["claude"], 1, null], "row hidden, no menu held any more for a closing draw to notify");
  hide({});
  assert.deepEqual([order.filter(e => e[0] === "forget").length, h.writes], [1, 1], "a second press forgets nothing and writes nothing");
});

test("shown again, a provider hidden while unfolded comes back folded", () => {
  reset([claude(), codex()]);
  const v = view({ "q-claude": true });
  assert.deepEqual(keysOf(footRows(v)), ["q-claude", "q-claude-w", "q-codex", "machine"]);
  toggleQuota("claude");
  assert.deepEqual(keysOf(footRows(v)), ["q-codex", "machine"]);
  toggleQuota("claude");
  assert.deepEqual([v.open, keysOf(footRows(v))], [{}, ["q-claude", "q-codex", "machine"]]);
});

test("stale ids: a provider no longer reported is not drawn, its choice is kept, and toggling another keeps it", () => {
  reset([claude(), codex()]);
  h.shared[HIDDEN] = ["ghost", "claude"];
  assert.deepEqual(keysOf(footRows(view())), ["q-codex", "machine"]);
  assert.deepEqual([hiddenIds(), h.writes], [["ghost", "claude"], 0], "reading keeps the stale choice, as a pin keeps a gone measure");
  toggleQuota("codex");
  assert.deepEqual(h.shared[HIDDEN], ["ghost", "claude", "codex"]);
  // It comes back: hidden again, without being asked.
  h.shared["kanade.quota"].providers.push(provider("ghost", "Ghost", 10));
  assert.deepEqual(keysOf(footRows(view())), ["machine"]);
});

test("through the column: an explicit hide or show isn't held under the pointer — already folded, unfolded, or repeated", () => {
  reset([claude(), codex()]);
  const c = { nav: { inside: true }, rail: false, open: { "q-codex": false }, low: [], lowSign: "" };
  const rows = () => Column.prototype.footItems.call(c);
  assert.deepEqual(keysOf(rows()), ["q-claude", "q-codex", "machine"]);
  toggleQuota("claude");
  assert.deepEqual(keysOf(rows()), ["q-codex", "machine"], "hidden from the settings: gone at once, not held");
  toggleQuota("claude");
  assert.deepEqual(keysOf(rows()), ["q-claude", "q-codex", "machine"], "shown again: back at once, not held");
  toggleQuota("codex");
  assert.deepEqual(keysOf(rows()), ["q-claude", "machine"], "already folded: hiding it still goes at once");
  toggleQuota("codex");
  assert.deepEqual(keysOf(rows()), ["q-claude", "q-codex", "machine"]);
  toggleQuota("claude");
  assert.deepEqual(keysOf(rows()), ["q-codex", "machine"], "repeated: gone at once");
  toggleQuota("claude");
  assert.deepEqual(keysOf(rows()), ["q-claude", "q-codex", "machine"]);
  // Unfolded, hiding takes its windows with it, and showing brings it back folded.
  const open = { nav: { inside: true }, rail: false, open: { "q-claude": true }, low: [], lowSign: "" };
  const openRows = () => Column.prototype.footItems.call(open);
  assert.deepEqual(keysOf(openRows()), ["q-claude", "q-claude-w", "q-codex", "machine"]);
  toggleQuota("claude");
  assert.deepEqual(keysOf(openRows()), ["q-codex", "machine"]);
  toggleQuota("claude");
  const restored = openRows();
  assert.deepEqual(keysOf(restored), ["q-claude", "q-codex", "machine"]);
  restored[0].act({ notify() {} });
  assert.deepEqual(keysOf(openRows()), ["q-claude", "q-claude-w", "q-codex", "machine"], "reopens immediately under the pointer");
  // What merely goes away is still held under the pointer, until it leaves.
  h.shared["kanade.quota"].providers = [codex()];
  assert.deepEqual(rows().map(r => [r.key, r.detail ?? ""]), [["q-claude", "gone"], ["q-codex", "40% left"], ["machine", ""]]);
  c.nav.inside = false;
  assert.deepEqual(keysOf(rows()), ["q-codex", "machine"]);
});

const twoWindows = () => ({ id: "claude", name: "Claude Code", plan: "Max", failed: null, windows: [{ id: "primary", name: "5 hours", left: 62, resets: S + 2 * HOUR }, { id: "secondary", name: "Week", left: 80, resets: S + 3 * 24 * HOUR }] });

test("the foot: a hidden window is out of the spoken figure, the title, the waits and the unfolded rows; the others stand", () => {
  reset([twoWindows(), codex()]);
  let rows = footRows(view());
  assert.equal(rows[0].detail, "62% left · 80% wk");
  toggleQuotaWindow("claude", "primary");
  assert.deepEqual([h.shared[HWINDOWS], h.runs], [[quotaWindowId("claude", "primary")], []], "hiding a window asks nothing: collection untouched");
  assert.equal(h.shared["kanade.quota"].providers[0].windows.length, 2, "still collected and published");
  rows = footRows(view());
  assert.deepEqual([rows[0].detail, rows[0].title, rows[0].hoverDetail], ["Week 80% left", "Claude Code (Max), Week 80% left (full in 3 d)", "wk: 3d"]);
  assert.equal(rows[0].say, undefined);
  assert.deepEqual(keysOf(footRows(view({ "q-claude": true }))), ["q-claude", "q-claude-secondary", "q-codex", "machine"], "unfolded: only the shown window stands");
  assert.deepEqual(keysOf(footRows(view({}, { rail: true }))), ["q-claude", "q-codex", "machine"], "the rail speaks for the shown window too");
  toggleQuotaWindow("claude", "primary");
  assert.equal(footRows(view())[0].detail, "62% left · 80% wk", "shown again at once");
});

test("the foot: every window hidden — no row, no orphan gap; a failed provider keeps only its reason", () => {
  reset([twoWindows()]);
  toggleQuotaWindow("claude", "primary"); toggleQuotaWindow("claude", "secondary");
  const rows = footRows(view({ "q-claude": true }));
  assert.deepEqual(keysOf(rows), ["machine"]);
  assert.equal(rows[0].gap, undefined, "no orphan gap left before the machine");
  // In failure with kept figures: the reason stands, no figure of a hidden window leaks.
  const ill = { ...twoWindows(), failed: { why: "No reading", since: NOW - 1000, at: NOW - 1000 } };
  reset([ill, codex()]);
  const kept = footRows(view({ "q-claude": true }));
  assert.deepEqual(keysOf(kept), ["q-claude", "q-claude-ill", "q-claude-primary", "q-claude-secondary", "q-codex", "machine"], "shown first: the kept windows stand under the reason");
  toggleQuotaWindow("claude", "primary"); toggleQuotaWindow("claude", "secondary");
  const gone = footRows(view({ "q-claude": true }));
  assert.deepEqual(keysOf(gone), ["q-claude", "q-claude-ill", "q-codex", "machine"]);
  assert.deepEqual([gone[0].detail, gone[0].gauge, gone[0].title, gone[0].hoverDetail], ["just now", null, "Claude Code (Max), No reading, last read just now", undefined], "reason only: no hidden figure in detail, title or waits");
});

test("the foot: expired hidden windows do not bring back their provider or its gap", () => {
  const p = twoWindows();
  reset([p]);
  toggleQuotaWindow("claude", "primary"); toggleQuotaWindow("claude", "secondary");
  for (const w of p.windows) w.resets = S;
  const rows = footRows(view({ "q-claude": true }));
  assert.deepEqual(keysOf(rows), ["machine"]);
  assert.equal(rows[0].gap, undefined);
});

test("the foot: an expired visible window keeps its details even when a hidden one is live", () => {
  const p = twoWindows();
  p.windows[0].resets = S - 1;
  reset([p]);
  toggleQuotaWindow("claude", "secondary");
  const rows = footRows(view({ "q-claude": true }));
  assert.deepEqual(keysOf(rows), ["q-claude", "q-claude-primary", "machine"]);
  assert.deepEqual([rows[0].detail, rows[0].title, rows[0].gauge, rows[0].hoverDetail], ["just reset", "Claude Code (Max), just reset", null, undefined]);
  assert.equal(rows[1].detail, "just reset");
});

test("the foot's window Hide: hides at action time, idempotently; showing again folds nothing else away", () => {
  reset([twoWindows(), codex()]);
  const v = view({ "q-claude": true });
  const win = () => footRows(v).find(r => r.key === "q-claude-primary");
  const entry = win().menu().rows({ go: f => f }).find(r => r.key === "hide-window");
  assert.deepEqual([entry.name, entry.icon], ["Hide window", "eye-off"]);
  h.shared[HWINDOWS] = [quotaWindowId("ghost", "w")];
  entry.act();
  assert.deepEqual([h.shared[HWINDOWS], h.writes, h.runs], [[quotaWindowId("ghost", "w"), quotaWindowId("claude", "primary")], 1, []], "latest ids kept, stale pair preserved, no refresh");
  assert.deepEqual(keysOf(footRows(v)), ["q-claude", "q-claude-secondary", "q-codex", "machine"]);
  entry.act();
  assert.deepEqual([h.shared[HWINDOWS], h.writes], [[quotaWindowId("ghost", "w"), quotaWindowId("claude", "primary")], 1], "a second press writes nothing");
  toggleQuotaWindow("claude", "primary");
  assert.deepEqual(keysOf(footRows(v)), ["q-claude", "q-claude-primary", "q-claude-secondary", "q-codex", "machine"], "the details stay unfolded");
});

test("through the column: hiding a window under the pointer goes at once, not held as gone", () => {
  reset([twoWindows(), codex()]);
  const c = { nav: { inside: true }, rail: false, open: { "q-claude": true }, low: [], lowSign: "" };
  const rows = () => Column.prototype.footItems.call(c);
  assert.deepEqual(keysOf(rows()), ["q-claude", "q-claude-primary", "q-claude-secondary", "q-codex", "machine"]);
  toggleQuotaWindow("claude", "primary");
  assert.deepEqual(keysOf(rows()), ["q-claude", "q-claude-secondary", "q-codex", "machine"], "the hidden window is not held under the pointer");
  toggleQuotaWindow("claude", "secondary");
  assert.deepEqual(keysOf(rows()), ["q-codex", "machine"], "all hidden: the provider goes at once too");
  toggleQuotaWindow("claude", "secondary"); toggleQuotaWindow("claude", "primary");
  assert.deepEqual(keysOf(rows()), ["q-claude", "q-claude-primary", "q-claude-secondary", "q-codex", "machine"], "and comes back unfolded, at once");
});

test("the column uses one snapshot of hidden ids for both pointer holds", () => {
  reset([claude(), codex()]);
  let reads = 0;
  Object.defineProperty(h.shared, HIDDEN, { get() { reads++; return ["codex"]; } });
  const c = { nav: { inside: true }, rail: false, open: {}, low: [], lowSign: "" };
  assert.deepEqual(keysOf(Column.prototype.footItems.call(c)), ["q-claude", "machine"]);
  assert.equal(reads, 1);
});
