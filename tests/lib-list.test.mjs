import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, beforeEach } from "node:test";
import { byId, host, makeCx, texts, tick, tree } from "./lib-stubs.mjs";
const { CAP, List, MARGIN, near, overWhich, place, stops } = await import("../lib/list.js");
const { Nav } = await import("../lib/nav.js");
const { Fields, wrapped } = await import("../lib/fields.js");
const { Floats } = await import("../lib/float.js");
const { contrast } = await import("../lib/color.js");
const { detailWords, row } = await import("../lib/row.js");
const paintOf = theme => JSON.parse(readFileSync(new URL(`../themes/kanade-${theme}.json`, import.meta.url))).colors;
const COUNTS = [{ text: "3 files" }, { text: " " }, { text: "+104", tone: "added" }, { text: " " }, { text: "−14", tone: "removed" }];

const items = (...keys) => keys.map(key => ({ key, name: key, act() {} }));
const height = () => 30;
const at = (slots, key) => { const { y, h, on, foot, until } = slots.get(key); return { y, h, on, foot, until }; };
beforeEach(() => { host.options = {}; host.timers = []; });

test("rows stand one under the other, with their gaps", () => {
  const { slots, height: h } = place(new Map(), [{ key: "a", name: "" }, { key: "b", name: "", gap: 8 }], height, { now: 0, still: true });
  assert.equal(slots.get("b").y, 38); assert.equal(h, 68);
});

test("new rows open from the foot of the row above, all from the same line", () => {
  const { slots } = place(new Map(), items("a", "z"), height, { now: 0, still: true });
  const next = place(slots, items("a", "b", "c", "z"), height, { now: 0, still: false });
  assert.equal(next.born, true);
  assert.deepEqual(at(next.slots, "b"), { y: 30, h: 30, on: false, foot: 30, until: undefined });
  assert.deepEqual(at(next.slots, "c"), { y: 60, h: 30, on: false, foot: 30, until: undefined });
  assert.equal(next.slots.get("z").y, 90);
});

test("a row that goes is drawn 260 ms, at the foot of what stays above it", () => {
  const { slots } = place(new Map(), items("a", "b", "c", "d"), height, { now: 0, still: true });
  const one = place(slots, items("a", "d"), height, { now: 1000, still: false });
  assert.deepEqual([one.slots.get("b").y, one.slots.get("c").y, one.slots.get("b").until, one.height], [30, 30, 1260, 60]);
  assert.ok(place(one.slots, items("a", "d"), height, { now: 1200, still: false }).slots.has("b"), "still leaving");
  assert.equal(place(one.slots, items("a", "d"), height, { now: 1261, still: false }).slots.has("b"), false);
});

test("a row asked for again while it leaves comes back", () => {
  const { slots } = place(new Map(), items("a", "b"), height, { now: 0, still: true });
  const gone = place(slots, items("a"), height, { now: 0, still: false }), back = place(gone.slots, items("a", "b"), height, { now: 50, still: false });
  // Already drawn: it slides open from where it is, without a wait.
  assert.equal(back.slots.get("b").until, undefined); assert.equal(back.slots.get("b").on, true); assert.equal(back.born, false);
});

test("two rows can't have the same key", () => assert.throws(() => place(new Map(), items("a", "a"), height, { now: 0, still: true }), /"a"/));

test("past the cap, only rows near the view are drawn, and the one in the hand", () => {
  const many = Array.from({ length: 200 }, (_, i) => ({ key: `k${i}`, name: "" })), { slots } = place(new Map(), many, height, { now: 0, still: true });
  const keys = near(slots, { top: 3000, height: 600 }, "k0");
  assert.equal(keys[0], "k0"); assert.equal(keys.at(-1), `k${(3600 + MARGIN) / 30 - 1}`);
  assert.ok(keys.length < 70); assert.equal(near(slots, null).length, 200);
  assert.equal(near(new Map([...slots].slice(0, CAP)), { top: 0, height: 10 }).length, CAP);
});

test("a drag is over the row under the pointer that makes room", () => {
  const { slots } = place(new Map(), [{ key: "a", name: "", drop: true }, { key: "b", name: "" }, { key: "c", name: "", drop: true }], height, { now: 0, still: true });
  assert.deepEqual(overWhich(slots, "a", 64), { key: "c", below: false }); assert.deepEqual(overWhich(slots, "a", 80), { key: "c", below: true });
  assert.equal(overWhich(slots, "a", 40), null); assert.equal(overWhich(slots, "a", 10), null);
});

const setup = (rows, o = {}) => {
  const cx = makeCx(), floats = new Floats(cx), fields = new Fields(), list = new List({ id: "l", floats, fields, ...o }), nav = new Nav(cx, () => [list], { floats, fields });
  const draw = () => { list.set(typeof rows === "function" ? rows() : rows); return nav.attach(list.scroll(cx, { width: 272, height: 600 })); };
  return { cx, floats, fields, list, nav, draw };
};
const press = (nav, cx, ...keys) => { for (const keystroke of keys) nav.key({ keystroke, key: keystroke, modifiers: {} }, cx); };

test("the keyboard goes from row to row, skips what does nothing, and stops at the ends", () => {
  const did = [], act = key => ({ key, name: key, act: () => did.push(key) });
  const { nav, cx, draw } = setup([act("a"), { key: "text", name: "text" }, act("b"), act("c")]);
  draw(); nav.focus();
  press(nav, cx, "down", "enter", "down", "down", "enter", "home", "enter", "end", "up", "enter");
  assert.deepEqual(did, ["b", "c", "a", "b"]);
});

test("right unfolds, left folds, space ticks, other keys are the row's own", () => {
  const did = [], row = { key: "a", name: "a", open: false, unfold() { row.open = !row.open; did.push(row.open); }, check: false, act: () => did.push("tick"), keys: { delete: () => did.push("del"), n: () => did.push("n") } };
  const { nav, cx, draw } = setup(() => [row]);
  draw(); nav.focus(); press(nav, cx, "left", "right", "right", "left", "space", "delete", "n");
  assert.deepEqual(did, [true, false, "tick", "del", "n"]);
  assert.equal(nav.key({ keystroke: "q", key: "q", modifiers: {} }, cx), false, "a key nobody uses goes on");
});

test("when the row of the cursor goes, the one in its place has it", () => {
  let rows = items("a", "b", "c");
  const { nav, cx, draw } = setup(() => rows);
  draw(); nav.focus("b"); draw(); rows = items("a", "c"); draw();
  assert.equal(nav.now().item.key, "c"); rows = items("a"); draw(); assert.equal(nav.now().item.key, "a"); void cx;
});

test("the ring shows with the keyboard only, and never with a menu open", () => {
  const { nav, cx, draw, list } = setup([{ key: "a", name: "a", act() {}, menu: { label: "m", rows: () => [] } }]);
  const ring = root => [...tree(root)].some(e => e.set.border === 2);
  assert.equal(ring(draw()), false); nav.focus(); assert.equal(ring(draw()), true);
  press(nav, cx, "menu"); assert.equal(ring(draw()), false); nav.floats.close(cx); assert.equal(ring(draw()), true);
  nav.point(list, "a", cx); assert.equal(ring(draw()), false);
});

test("the press that closed a menu doesn't open it again; one a moment later does", t => {
  t.mock.timers.enable({ apis: ["Date"], now: 10_000 });
  const cx = makeCx(), floats = new Floats(cx), spec = { label: "m", rows: () => [] };
  floats.open(cx, "b", spec); assert.ok(floats.isOpen("b"));
  floats.close(cx, true); floats.open(cx, "b", spec); assert.equal(floats.isOpen(), false);
  t.mock.timers.tick(400); floats.open(cx, "b", spec); assert.ok(floats.isOpen("b"));
});

test("a menu gives the keyboard back to the list or to the terminal, but not after a press elsewhere", () => {
  const { cx, floats, nav } = setup([]), spec = { label: "m", rows: () => [] }, pane = () => host.runs.filter(([name]) => name === "pane.focus").length;
  host.runs = []; floats.open(cx, "x", spec); floats.close(cx); assert.equal(pane(), 1);
  floats.open(cx, "y", spec); floats.close(cx, true); assert.equal(pane(), 1);
  nav.handle.focus(); floats.open(cx, "z", spec); nav.handle.on = false; floats.close(cx); assert.equal(nav.handle.on, true); assert.equal(pane(), 1);
});

test("an action that destroys asks twice, for its own row", () => {
  const did = [], acts = [{ id: "x", icon: "x", name: "Close", sure: "Press again", act: () => did.push("x") }], { cx, draw } = setup([{ key: "a", name: "a", acts }, { key: "b", name: "b", acts }]);
  const click = key => byId(draw(), `l/${key}/act/x`).on.on_click({}, cx);
  click("a"); assert.deepEqual(did, []); click("b"); assert.deepEqual(did, []); click("b"); assert.deepEqual(did, ["x"]);
});

test("writing: Enter saves and stays, Escape gives up, any number of drawings change nothing", () => {
  const saved = [], state = { on: true }, { cx, fields, draw } = setup(() => [{ key: "a", name: "old", edit: state.on ? { value: "old", label: "Name", save: (text, stay) => saved.push([text, stay]) } : null }]);
  const born = root => { for (const e of tree(root)) if (/^l\/a\/(begin|next|end)/.test(e.set.id ?? "")) e.on.on_size_change({ width: 0, height: 0 }, cx); };
  born(draw()); assert.equal(fields.active(), "l/a");
  const field = fields.field.state; field.text = "new";
  for (let i = 0; i < 20; i++) born(draw());
  assert.equal(fields.field.state, field); assert.equal(fields.value("l/a"), "new");
  field.heard.submit({}, cx); assert.deepEqual(saved, [["new", true]]);
  born(draw()); assert.equal(fields.value("l/a"), "old", "still wanted: its next value");
  byId(draw(), "l/a/field").on.on_key_down({ key: "escape" }, cx); assert.deepEqual(saved.at(-1), [null, false]);
  born(draw()); state.on = false; born(draw()); assert.equal(fields.active(), null);
});

test("a field left by a press is saved after it, not at once", () => {
  const saved = [], cx = makeCx(), fields = new Fields();
  fields.begin(cx, "f", { value: "a" }, { save: text => saved.push(text) }); fields.field.state.heard.blur({}, cx);
  assert.deepEqual(saved, []); tick(cx); assert.deepEqual(saved, ["a"]);
});

test("bold and code go on and off", () => {
  assert.deepEqual(wrapped("say hi", 4, 6, "**"), { from: 4, to: 6, text: "**hi**", start: 6, end: 8 });
  assert.deepEqual(wrapped("say **hi**", 6, 8, "**"), { from: 4, to: 10, text: "hi", start: 4, end: 6 });
});

test("a full row: every target is 24 px or more, in both densities, and hovering moves nothing", () => {
  for (const density of ["normal", "compact"]) {
    host.options = { density };
    const act = id => ({ id, icon: "x", name: id, act() {} });
    const { draw } = setup([{ key: "a", name: "A name", detail: "12 min", icon: "bot", state: "blocked", act() {}, unfold() {}, menu: { label: "", rows: () => [] }, acts: [act("1"), act("2"), act("3")], gauge: { value: 50, limit: 80 } },
      { key: "b", name: "B", act() {}, seg: { value: "1", choices: [["1", "4"], ["2", "8"]], set() {} } }]);
    for (const e of tree(draw())) {
      const h = density === "compact" ? 26 : 30;
      if (e.on.on_click) assert.ok((e.set.size ?? e.set.h ?? (e.set.bottom === 0 ? 24 : h - 2)) >= 24, `${e.set.id} in ${density}`);
      if (e.hovered) for (const name of Object.keys(e.hovered.set)) assert.ok(["bg", "opacity", "text_color"].includes(name), `${e.set.id} changes ${name} on hover`);
    }
  }
});

test("one real hover change redraws once: details, actions and chevrons fade on the same fixed layers", () => {
  const calls = [], acts = [{ id: "x", name: "Close", icon: "x", act: () => calls.push("x") }];
  const { cx, draw } = setup([{ key: "a", name: "A", icon: "bot", detail: "12 min", acts, unfold() {} },
    { key: "b", name: "B", aside: true, detail: "On", acts }, { key: "pin", name: "Pinned", acts, pin: true }, ...items("plain")]);
  const root = draw(), enter = key => byId(root, `l/${key}/row`).on.on_hover;
  assert.equal(enter("pin"), undefined); assert.equal(enter("plain"), undefined);
  root.on.on_hover(true, cx);
  const was = cx.notified, timers = host.timers.length;
  for (let i = 0; i < 50; i++) enter("a")(true, cx);
  const over = draw();
  byId(over, "l/a/row").on.on_hover(true, cx);
  assert.equal(cx.notified, was + 1, "same target after a redraw");
  assert.equal(byId(over, "l/a/hit").on.on_mouse_move, undefined);
  const check = (el, key, on) => {
    for (const [layer, show] of [["a", !on], ["b", on]]) {
      const node = byId(el, `l/${key}/${layer}`);
      assert.equal(node.hovered, null);
      assert.equal(node.set.opacity, Number(show));
      assert.deepEqual(node.moves.opacity, { duration: 220, delay: show ? 120 : 0, easing: "ease-out" });
    }
  };
  check(root, "a", false); check(over, "a", true);
  assert.deepEqual(byId(root, "l/a/act/x").set, byId(over, "l/a/act/x").set);
  byId(over, "l/a/act/x").on.on_click({}, cx); assert.deepEqual(calls, ["x"]);
  assert.equal(cx.notified, was + 1);
  enter("b")(true, cx); enter("a")(false, cx);
  const next = draw(); check(next, "a", false); check(next, "b", true);
  enter("b")(false, cx); enter("b")(false, cx);
  check(draw(), "b", false);
  assert.equal(cx.notified, was + 3);
  assert.equal(host.timers.length, timers);
  assert.ok([...tree(next)].every(e => !e.moves.loop));
});

test("a press through the sliding badge cannot click an action after its delay, even across draws", t => {
  t.mock.timers.enable({ apis: ["Date"], now: 10_000 });
  const calls = [], acts = ["new", "more"].map(id => ({ id, icon: "plus", name: id, act: () => calls.push(id) }));
  const badge = { icon: "bot", name: "Idle", count: 2, act: assert.fail };
  const space = { key: "s", name: "Space", acts, badge, act: assert.fail };
  const { cx, nav, draw } = setup([space]);
  const hover = inside => byId(draw(), "l/s/row").on.on_hover(inside, cx);
  const button = id => byId(draw(), `l/s/act/${id}`).on;
  const down = id => button(id)["on_mouse_down:left"]({ button: "left" }, cx);
  const click = id => button(id).on_click({}, cx);
  draw().on.on_hover(true, cx);
  const timers = host.timers.length;
  for (const id of ["new", "more"]) {
    hover(true);
    draw();
    t.mock.timers.tick(119);
    hover(true);
    const before = cx.notified;
    down(id);
    t.mock.timers.tick(2); // Already visible at release, without a second 120 ms wait after the duplicate hover.
    click(id);
    assert.deepEqual(calls, []);
    assert.equal(cx.notified, before);
    down(id); click(id);
    assert.deepEqual(calls.splice(0), [id]);
    hover(false);
  }
  down("more"); hover(true); draw(); t.mock.timers.tick(350); click("more");
  assert.deepEqual(calls, [], "a press on the resting badge before the hover redraw");
  assert.equal(host.timers.length, timers);
  hover(false); hover(true);
  nav.focus("s");
  down("new"); click("new");
  nav.keyboard = false; host.options.motion = false;
  hover(false); hover(true);
  down("more"); click("more");
  host.options.motion = true; space.detail = "main";
  hover(false); hover(true);
  down("new"); click("new");
  assert.deepEqual(calls, ["new", "more", "new"], "ring, Motion off and a stationary badge need no wait");
});

test("no stale reveal after a rail, drag, far slot, removal, or missed leave; keyboard and Motion off are immediate", () => {
  const rows = items("a", "b").map(item => ({ ...item, unfold() {}, detail: "left", hoverDetail: "reset" }));
  const { cx, nav, list, draw } = setup(() => rows);
  draw().on.on_hover(true, cx);
  const at = root => byId(root, "l/a/row"), detail = root => byId(root, "l/a/hover-detail");
  for (const opts of [{ rail: true }, { view: { top: 500, height: 100 } }, { drag: true }]) {
    const hover = at(draw()).on.on_hover;
    hover(true, cx); assert.equal(detail(draw()).set.opacity, 1);
    if (opts.drag) list.hand = { key: "b", on: true, y: 30 };
    const muted = list.draw(cx, { width: 272, ...opts });
    assert.equal(at(muted).on.on_hover, undefined);
    const n = cx.notified;
    hover(true, cx); assert.equal(cx.notified, n);
    list.hand = null;
    assert.equal(detail(draw()).set.opacity, 0);
  }
  at(draw()).on.on_hover(true, cx);
  const a = rows.shift();
  assert.equal(at(draw()).on.on_hover, undefined);
  rows.unshift(a); assert.equal(detail(draw()).set.opacity, 0);
  at(draw()).on.on_hover(true, cx);
  draw().on.on_hover(false, cx); assert.equal(detail(draw()).set.opacity, 0);
  nav.focus("a");
  const ring = draw();
  assert.equal(detail(ring).set.opacity, 1); assert.equal(detail(ring).moves.opacity, undefined);
  assert.equal(byId(ring, "l/a/b").moves.opacity, undefined);
  host.options.motion = false;
  nav.keyboard = false; ring.on.on_hover(true, cx); at(draw()).on.on_hover(true, cx);
  const still = draw();
  assert.equal(detail(still).set.opacity, 1);
  assert.ok([...tree(still)].every(e => !Object.keys(e.moves).length));
});

test("only what works and is in sight breathes, and nothing does without motion", () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({ key: `k${i}`, name: "x", state: "working" })), { draw } = setup(rows), loops = root => [...tree(root)].filter(e => e.moves.loop).length;
  assert.equal(loops(draw()), 21); host.options = { motion: false };
  const root = draw(); assert.equal(loops(root), 0); assert.ok([...tree(root)].every(e => !Object.keys(e.moves).length));
});

test("the rows touch: no press falls between two of them", () => {
  const root = setup(items("a", "b")).draw(); for (const key of ["a", "b"]) { const { top, bottom } = byId(root, `l/${key}/hit`).set; assert.deepEqual([top, bottom], [0, 0]); assert.deepEqual([byId(root, `l/${key}/ground`).set.top, byId(root, `l/${key}/ground`).set.bottom], [1, 1]); }
});
test("the plate stays over the ground of a blocked row", () => {
  const { draw } = setup([{ key: "a", name: "a", state: "blocked", front: true }, { key: "b", name: "b", state: "blocked" }]), root = draw();
  assert.equal(byId(root, "l/a/tint").set.opacity, 0); assert.equal(byId(root, "l/b/tint").set.opacity, 1);
});

test("a rail keeps the icon and the mark, and gives the name as a tooltip", () => {
  const cx = makeCx(), list = new List({ id: "r" });
  list.set([{ key: "a", name: "A space", detail: "+2", icon: "house", state: "done", act() {} }]);
  const root = list.draw(cx, { width: 56, rail: true });
  assert.ok(!texts(root).includes("A space")); assert.equal(byId(root, "r/a/hit").set.tooltip, "A space, +2"); assert.ok(byId(root, "r/a/bar"));
});

test("a detail in runs: added in done, removed in blocked, the rest in the detail's ink", () => {
  for (const theme of ["mocha", "dark"]) {
    const p = paintOf(theme), el = row({ key: "b", name: "main", detail: COUNTS, act() {} }, { id: "b", width: 320, paint: p });
    const piece = t => [...tree(el)].find(e => e.kids.includes(t));
    assert.equal(piece("+104").set.text_color, p.done, theme);
    assert.equal(piece("−14").set.text_color, p.blocked, theme);
    assert.equal(piece("3\u00a0files").set.text_color, undefined, theme);
    assert.equal(piece("\u00a0").set.text_color, undefined, theme);
    assert.equal(detailWords(COUNTS), "3 files +104 −14");
    assert.equal(byId(el, "b/hit").set.accessibility_label, "main, 3 files +104 −14");
    assert.equal(byId(el, "b/hit").set.tooltip, undefined, "nothing is cut at this width");
    // Truncation: the last run shrinks with an ellipsis, the earlier ones hold their width.
    assert.deepEqual([piece("−14").set.min_w, piece("−14").set.truncate], [0, true]);
    assert.equal(piece("+104").set.flex_none, true); assert.equal(piece("3\u00a0files").set.flex_none, true);
    for (const bg of ["chrome", "hover", "selected"]) {
      assert.ok(contrast(p.done, p[bg]) >= 4.5, `${theme}: done on ${bg}`);
      assert.ok(contrast(p.blocked, p[bg]) >= 4.5, `${theme}: blocked on ${bg}`);
    }
  }
});

test("a cut coloured detail is given whole and plain in the tooltip; `say` still wins aloud", () => {
  const p = paintOf("dark");
  const el = row({ key: "b", name: "a-branch-with-a-very-long-name", detail: COUNTS, act() {} }, { id: "b", width: 170, paint: p });
  assert.equal(byId(el, "b/hit").set.tooltip, "a-branch-with-a-very-long-name, 3 files +104 −14");
  const said = row({ key: "s", name: "a.js", detail: [{ text: "+2", tone: "added" }], say: "a.js, modified, +2 added", act() {} }, { id: "s", width: 320, paint: p });
  assert.equal(byId(said, "s/hit").set.accessibility_label, "a.js, modified, +2 added");
});

test("both places of the detail are coloured under the actions; a plain detail is drawn as before", () => {
  const p = paintOf("dark");
  const el = row({ key: "b", name: "main", detail: [{ text: "+104", tone: "added" }, { text: " " }, { text: "−14", tone: "removed" }], acts: [{ id: "x", icon: "x", name: "X", act() {} }], act() {} }, { id: "b", width: 320, paint: p });
  const added = [...tree(el)].filter(e => e.kids.includes("+104"));
  assert.equal(added.length, 2, "at rest, and under the actions");
  for (const e of added) assert.equal(e.set.text_color, p.done);
  const plain = row({ key: "p", name: "p", detail: "12 min", act() {} }, { id: "p", width: 320, paint: p });
  const piece = [...tree(plain)].find(e => e.kids.includes("12 min"));
  assert.equal(piece.set.truncate, true); assert.equal(piece.set.text_color, undefined); assert.equal(piece.set.flex, undefined);
  assert.equal(detailWords("12 min"), "12 min"); assert.equal(detailWords(undefined), "");
});

test("in a rail a coloured detail isn't drawn, and its tooltip is plain", () => {
  const el = row({ key: "r", name: "main", detail: COUNTS, icon: "house", act() {} }, { id: "r", width: 56, paint: paintOf("dark"), rail: true });
  assert.ok(!texts(el).includes("+104"));
  assert.equal(byId(el, "r/hit").set.tooltip, "main, 3 files +104 −14");
});

test("what the keyboard stops on", () => { assert.equal(stops({ key: "a", name: "" }), false); assert.equal(stops({ key: "a", name: "", menu: {} }), true); assert.equal(stops({ key: "a", draw() {} }), false); });

/* ---------- the keyboard and the pointer, as Herdr tells them ---------- */

const born = (root, cx, like) => { for (const e of [...tree(root)]) if (like.test(e.set.id ?? "")) e.on.on_size_change({ width: 0, height: 0 }, cx); };
const windowIs = (o, f) => { const was = globalThis.window; globalThis.window = o; try { return f(); } finally { globalThis.window = was; } };

test("the pointer that leaves right after a key is seen by its moves; nothing is watched while it is away", () => {
  const { cx, nav, draw } = setup(items("a")), at = (x, y) => ({ position: { x: 100 + x, y: 50 + y }, local_position: { x, y }, bounds: { width: 272, height: 600 } });
  assert.equal(draw().on.on_window_mouse_move, undefined);
  draw().on.on_hover(true, cx); assert.equal(nav.inside, true); assert.equal(cx.notified, 1, "drawn again, to watch");
  const { on_window_mouse_move: move } = draw().on; move(at(10, 10), cx); assert.equal(nav.inside, true); assert.equal(cx.notified, 1, "a move inside draws nothing");
  move(at(-1, 10), cx); assert.equal(nav.inside, false); assert.equal(cx.notified, 2);
});
test("shown again, a view knows whether a still pointer is over it; of another size, it doesn't suppose", () => {
  const { cx, nav, draw } = setup(items("a"));
  Object.assign(nav, { width: 272, height: 600, box: { x: 100, y: 50, width: 272, height: 600 } });
  const shown = (x, y) => windowIs({ mouse_position: () => ({ x, y }) }, () => { born(draw(), cx, /^kanade-shown$/); tick(cx); return nav.inside; });
  assert.equal(shown(150, 100), true); assert.equal(shown(50, 100), false, "gone while the view was hidden");
  nav.height = 300; assert.equal(shown(150, 100), false); nav.box = null; assert.equal(shown(150, 100), false);
  draw().on.on_mouse_down_out({ position: { x: 10, y: 10 }, local_position: { x: -90, y: -40 }, bounds: { width: 272, height: 300 } }, cx); assert.deepEqual(nav.box, { x: 100, y: 50, width: 272, height: 300 }, "any press says where it is");
});
test("a field that loses the keyboard to something else leaves it there", () => {
  const { cx, fields, nav, draw } = setup(() => [{ key: "a", name: "a", edit: { value: "", label: "n", save() {} } }]);
  nav.left = true; born(draw(), cx, /begin/); assert.equal(nav.left, false, "opened, it has it");
  fields.field.state.heard.blur({}, cx); assert.equal(nav.left, true); nav.handle.on = false; tick(cx); assert.equal(fields.active(), null); assert.equal(nav.handle.on, false);
});
test("the view goes to the other half: the field goes on, told before or after; later, it is a leave", t => {
  t.mock.timers.enable({ apis: ["Date"], now: 10_000 });
  const { cx, fields, nav, draw } = setup(() => [{ key: "a", name: "a", edit: { value: "", label: "n", save() {} } }]), move = () => born(draw(), cx, /^kanade-shown$/);
  born(draw(), cx, /begin/); const { state } = fields.field, back = () => { const was = state.focused; state.focused = false; if (was) state.heard.focus({}, cx); return was; };
  back(); t.mock.timers.tick(1000);
  state.heard.blur({}, cx); move(); assert.equal(back(), true, "lost, then drawn"); assert.equal(nav.left, false); tick(cx); assert.equal(fields.active(), "l/a");
  back(); t.mock.timers.tick(1000);
  move(); state.heard.blur({}, cx); assert.equal(back(), false); host.timers = host.timers.filter(({ ms }) => ms < 400); tick(cx); assert.equal(back(), true, "drawn, then lost");
  t.mock.timers.tick(1000); state.heard.blur({}, cx); t.mock.timers.tick(300); move(); assert.equal(back(), false); assert.equal(nav.left, true);
});
test("a field that closes doesn't take the keyboard from the one that opens above it", () => {
  let on = "b"; const { cx, fields, nav, draw } = setup(() => ["a", "b"].map(key => ({ key, name: key, edit: on === key ? { value: key, label: "n", save() {} } : null })));
  born(draw(), cx, /begin/); assert.equal(fields.active(), "l/b"); on = "a";
  nav.handle.focus = () => { nav.handle.on = true; if (fields.field) fields.field.state.focused = false; };
  born(draw(), cx, /begin|end/); assert.equal(fields.active(), "l/a"); assert.equal(fields.field.state.focused, true); nav.handle.on = false;
  on = ""; born(draw(), cx, /end/); assert.equal(fields.active(), null); assert.equal(nav.handle.on, true, "the last one gives it back to the list");
});
test("a scroll is asked for until a layout has done it, unseen until then, and twice at most after that", () => {
  const { cx, list, draw } = setup(Array.from({ length: 100 }, (_, i) => ({ key: `k${i}`, name: "x" }))), area = root => byId(root, "l/scroll"), there = root => { born(root, cx, /there/); };
  draw(); list.still(); list.scrollTo(900); assert.equal(area(draw()).set.opacity, 0);
  assert.equal(area(draw()).set.opacity, 0, "drawn while hidden: nothing was laid out, it isn't lost");
  list.scroller.y = 900; there(draw()); const at = area(draw()); assert.equal(at.set.opacity, undefined); assert.ok(![...tree(at)].some(e => /there/.test(e.set.id ?? "")));
  list.scrollTo(1500); assert.equal(area(draw()).set.opacity, undefined, "the same rows: seen all along");
  there(draw()); assert.notEqual(list.going, null, "it stayed where it was: once more"); there(draw()); assert.equal(list.going, null, "and then no more");
});
test("a panel of a mod hears Tab and Shift Tab", () => {
  const cx = makeCx(), floats = new Floats(cx), heard = []; floats.custom(cx, "p", { width: 200, label: "p", draw: () => null, key: e => { heard.push(e.keystroke); return true; } });
  const root = floats.current.view.render(cx), was = cx.notified; assert.match(root.set.key_context, /KanadeList KanadePanel/);
  root.on["action:kanade.next"]({}, cx); root.on["action:kanade.before"]({}, cx); assert.deepEqual(heard, ["tab", "shift-tab"]); assert.equal(cx.notified, was + 2);
  floats.open(cx, "m", { label: "m", rows: () => [] }); assert.equal(floats.current.view.render(cx).on["action:kanade.next"], undefined);
});
test("a row keeps its id from one drawing to the next, with Motion or without: a press and its release find the same one", () => {
  for (const motion of [true, false]) {
    host.options = { motion }; let detail = "a"; const { list, draw } = setup(() => [{ key: "a", name: "A", detail, act() {} }]), ids = () => [...tree(draw())].map(e => e.set.id).filter(id => /^l@/.test(id ?? "")).join(), was = ids();
    detail = "b"; assert.equal(ids(), was); assert.equal(ids(), was);
    list.still(); const other = ids(); assert.notEqual(other, was, "other rows: nothing slides"); assert.equal(ids(), other); host.options = { motion, density: "compact" }; assert.notEqual(ids(), other);
  }
});
