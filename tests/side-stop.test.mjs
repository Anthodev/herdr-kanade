// Stop confirmations in the real sidebar List, with no running terminal.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { byId, host, makeCx } from "./lib-stubs.mjs";

const HERDR = `export * from "herdr-stub";
export const exec = async () => ({}), hc = exec, agents = () => [], machines = () => [], terminals = () => [], setAgentOrder = () => {}, knownAgents = async () => [];`;
registerHooks({ resolve: (name, context, next) => name === "herdr-stub" ? next("herdr", context) : name === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(name, context) });
const { Column } = await import("../mods/kanade-side/column.js");
const { itemOf } = await import("../mods/kanade-side/rows.js");

for (const via of ["delete", "click", "menu"]) test("a sidebar Stop via " + via + " cannot follow a reused id", () => {
  const cx = makeCx(), view = new Column(cx), id = "pi:t1:x", key = "h-" + id;
  const tab = { id: "tab", helpers: [] }, space = { name: "work", tabs: [tab] };
  view.world = { spaces: [space], machines: [] };
  const publish = (channel, startedAt) => {
    const kid = { id, root: "t1", parent: "t1", name: "test", status: "working", can: ["stop"], source: { channel: channel.repeat(32), startedAt, session: "s1" } };
    host.shared = { "kanade.kids": { v: 1, kids: [kid] } };
    tab.helpers = [{ id, kid, address: null, name: kid.name, status: kid.status }];
  };
  const draw = () => view.list.set([itemOf({ kind: "helper", key, space, tab, helper: tab.helpers[0], lv: 1 }, view)]);
  publish("a", 100); draw();
  const item = () => view.list.item(key), menu = item().menu(), stale = item().acts[0];
  const press = () => {
    if (via === "delete") return item().keys.delete(cx);
    if (via === "menu") return menu.rows({ go: f => f }).find(r => r.key === "stop").act(cx);
    byId(view.list.draw(cx, { width: 280 }), "spaces/" + key + "/act/stop").on.on_click({}, cx);
  };
  press();
  assert.equal(host.shared["kanade.kids.ask"], undefined);
  publish("b", 200); draw();
  press();
  assert.equal(host.shared["kanade.kids.ask"], undefined);
  stale.act(cx);
  assert.equal(host.shared["kanade.kids.ask"], undefined);
  draw(); press();
  assert.equal(host.shared["kanade.kids.ask"].id, id);
});
