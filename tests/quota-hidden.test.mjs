// The settings and the foot's own menu choose which quota rows show; the foot only draws the shown ones. Only Herdr's shared state is common to both.
import { host as h } from "./lib-stubs.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const HERDR = `export * from "herdr-stub";
export const agents = () => [], machines = () => [], terminals = () => [], setAgentOrder = () => {}, knownAgents = async () => [], exec = async () => {};`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });

const HIDDEN = "kanade.side.hiddenQuotas";
const NOW = 1.8e12, S = NOW / 1000, HOUR = 3600; Date.now = () => NOW;
const { footRows } = await import("../mods/kanade-side/foot.js");
const { detectedQuotas, hiddenIds, setHiddenQuotas, toggleQuota } = await import("../lib/quota-hidden.js");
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
  assert.deepEqual(detectedQuotas(), [{ id: "future-one", name: "Future <One> & Co" }, { id: "claude", name: "Claude Code" }, { id: "codex", name: "Codex" }]);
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
  assert.deepEqual(detectedQuotas(), [{ id: "claude", name: "Claude Code" }, { id: "codex", name: "Codex" }]);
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

test("the column uses one snapshot of hidden ids for both pointer holds", () => {
  reset([claude(), codex()]);
  let reads = 0;
  Object.defineProperty(h.shared, HIDDEN, { get() { reads++; return ["codex"]; } });
  const c = { nav: { inside: true }, rail: false, open: {}, low: [], lowSign: "" };
  assert.deepEqual(keysOf(Column.prototype.footItems.call(c)), ["q-claude", "machine"]);
  assert.equal(reads, 1);
});
