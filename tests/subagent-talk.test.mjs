// The conversation of a sub-agent: each agent's records, and the window that goes on without moving what is read.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { host, makeCx, texts, tree } from "./lib-stubs.mjs";
import { herdr } from "./subagent-herdr.mjs";
herdr();
const { Talk, clip, hintOf, inert, parts, clock } = await import("../mods/kanade-subagent/talk.js");

const jsonl = (...records) => records.map(r => JSON.stringify(r)).join("\n") + "\n", talk = (...records) => { const t = new Talk(); t.add(typeof records[0] === "string" ? records[0] : jsonl(...records)); return t; };
const pi = (role, content, more) => ({ type: "message", timestamp: "2026-04-01T10:00:02Z", message: { role, content, ...more } }), block = text => [{ type: "text", text }];

test("Pi's own records: thinking, a tool and what came back, an error", () => {
  const t = talk({ type: "session", version: 3 }, { type: "model_change", provider: "a", modelId: "sonnet" }, pi("user", block("Check auth")), pi("assistant", [{ type: "thinking", thinking: "Let me look" }, { type: "toolCall", id: "c1", name: "read", arguments: { path: "src/auth.ts" } }]));
  assert.equal(t.model, "sonnet"); const call = t.entries[2]; assert.deepEqual([call.name, call.hint, call.done, call.rev], ["read", "src/auth.ts", false, 0]);
  t.add(jsonl(pi("toolResult", block("export {}"), { toolCallId: "c1", toolName: "read", isError: true }), pi("assistant", block("Fine."), { model: "opus", stopReason: "error", errorMessage: "rate limit" })));
  assert.deepEqual(t.entries.map(e => [e.n, e.kind]), [[0, "user"], [1, "thinking"], [2, "tool"], [3, "assistant"], [4, "error"]]); assert.deepEqual([call.text, call.done, call.failed, call.rev], ["export {}", true, true, 1]); assert.equal(t.model, "opus");
});
test("those of pi-subagents and of Claude Code", () => {
  const out = talk({ type: "user", message: { role: "user", content: "List" } }, { type: "assistant", message: { role: "assistant", content: [{ type: "toolCall", id: "c", name: "bash", arguments: { command: "ls -la" } }] } }, { type: "toolResult", message: { role: "toolResult", toolCallId: "c", content: block("README") } }, { type: "assistant", message: { role: "assistant", content: "Done." } });
  assert.deepEqual(out.entries.map(e => [e.kind, e.text]), [["user", "List"], ["tool", "README"], ["assistant", "Done."]]);
  const claude = talk({ type: "user", message: { role: "user", content: "Find" } }, { type: "assistant", message: { role: "assistant", model: "<synthetic>", content: [{ type: "tool_use", id: "t", name: "Grep", input: { pattern: "router\\." } }] } }, { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: "a.ts:1" }] } });
  assert.deepEqual(claude.entries.map(e => [e.kind, e.hint, e.text]), [["user", "", "Find"], ["tool", "router\\.", "a.ts:1"]]); assert.equal(claude.model, "");
});
test("what isn't a record is passed over; someone's text is only text", () => {
  const t = talk('ype":"cut"}\n{"type":"message","mess\n[1]\n{}\nnull\n' + jsonl(pi("assistant", [null, 4, { type: "text", text: "a\u001b[2Jb\u0007 ‮c ![x](http://e.invalid/p.png)" }]), { type: "message", message: "x" }));
  assert.deepEqual(t.entries.map(e => e.text), ["ab c ![x](http://e.invalid/p.png)"]); assert.doesNotMatch(inert(t.entries[0].text), /!\[/);
  assert.equal(clip("x".repeat(50), 10), `${"x".repeat(10)}\n… (40 more characters)`); assert.equal(hintOf({ z: 1, command: " ls\n -l " }), "ls -l"); assert.equal(hintOf(null), ""); assert.equal(clock(null), ""); assert.equal(clock(new Date(2026, 3, 1, 9, 5).getTime()), "09:05");
});
test("the code in a text stands apart, even when its end is missing", () => {
  assert.deepEqual(parts("a\n```ts\n x\n\n~~~\n```\n\nb `c`\n````\n```\ny"), [{ code: false, text: "a" }, { code: true, text: " x\n\n~~~" }, { code: false, text: "b `c`" }, { code: true, text: "```\ny" }]);
});
test("the oldest go, with their place kept by the others", () => {
  const t = talk(...Array.from({ length: 20 }, (_, i) => pi("assistant", block(`m${i}`)))); t.trim(5);
  assert.deepEqual(t.entries.map(e => e.n), [15, 16, 17, 18, 19]); assert.ok(t.cut);
});

/* ---------- the window ---------- */

const { Conversation } = await import("../mods/kanade-subagent/window.js");
const ROW = { id: "pi:t1:a", root: "t1", parent: "t1", name: "Look at auth", type: "scout", status: "working", since: 1, program: "pi", can: ["read"], source: { file: "/s/a.jsonl" } };
let sent = "", away = false, asked = [];
beforeEach(() => {
  sent = jsonl(...Array.from({ length: 30 }, (_, i) => pi(i % 2 ? "assistant" : "user", block(`message ${i}`)))); away = false; asked = []; host.runs = []; host.options = {}; host.theme = null;
  host.props = { kid: ROW.id, overlay: "o1" }; host.shared = { "kanade.kids": { v: 1, kids: [ROW] } }; host.terminals = [{ address: "t1", state: "live", program: { key: "pi", name: "Pi", icon: "icons/pi.svg" } }];
  host.exec = async (_cmd, args) => { if (away) throw new Error("no"); const from = Number(args[4]); asked.push(from); return { code: 0, stderr: "", stdout: `${sent.length} 7 ${from ? 0 : 1} ${from} 0\n${sent.slice(from)}` }; };
});
const open = async () => { const cx = makeCx(), view = new Conversation(cx); view.nav.width = 600; view.nav.height = 440; await view.look(cx); return { cx, view, draw: () => { const el = view.render(cx), { list } = view; if (list.mark || list.going) { list.scroller.y = list.going?.top ?? list.scroller.y; list.going = null; } return texts(el).join("\n"); } }; };

for (const via of ["delete", "menu"]) test("Stop via " + via + " confirms one launch, not its reusable id", async () => {
  const publish = (channel, startedAt) => {
    host.shared["kanade.kids"].kids = [{ ...ROW, can: ["read", "stop"], source: { ...ROW.source, channel: channel.repeat(32), session: "s1", startedAt } }];
  };
  publish("a", 100);
  const { cx, view, draw } = await open(); draw();
  const stale = view.acts().find(act => act.id === "stop");
  const menu = view.menu(), press = () => via === "delete" ? view.headRow().keys.delete(cx) : menu.rows({ go: f => f }).find(r => r.key === "stop").act(cx);
  press();
  publish("b", 200); draw();
  stale.act(cx);
  assert.equal(host.shared["kanade.kids.ask"], undefined);
  press();
  assert.equal(host.shared["kanade.kids.ask"], undefined);
  draw(); press();
  assert.equal(host.shared["kanade.kids.ask"].id, ROW.id);
});

test("a reused PID cannot feed the previous conversation window after it ends", async () => {
  const name = "/h/.cache/herdr-kanade/context/pi/proc-44.jsonl";
  host.shared["kanade.kids"].kids = [{ ...ROW, source: { file: name, birth: "123" } }];
  const { cx, view, draw } = await open(); draw();
  const before = asked.length;
  host.shared["kanade.kids"].kids = []; draw();
  await view.look(cx);
  assert.equal(asked.length, before); assert.equal(view.talk.entries.length, 30);
});

test("changing a transcript invalidates an in-flight reply before the next poll", async () => {
  const { cx, view, draw } = await open(); draw();
  let resolve;
  host.exec = () => new Promise(ok => { resolve = ok; });
  const pending = view.look(cx);
  host.shared["kanade.kids"].kids = [{ ...ROW, source: { file: "/s/new.jsonl" } }]; draw();
  resolve({ code: 0, stdout: "2 8 1 0 0\n" + jsonl(pi("assistant", block("old answer"))) });
  await pending;
  assert.equal(view.talk.entries.length, 0);
});

test("at the end it stays at the end; elsewhere nothing moves", async () => {
  const { cx, view, draw } = await open(); draw(); draw(); const { list } = view, last = view.end; assert.ok(last > 0); assert.equal(list.offset, last);
  sent += jsonl(pi("assistant", block("one more"))); await view.look(cx); draw(); assert.ok(view.end > last); assert.equal(list.offset, view.end); assert.deepEqual(asked.length, 2);
  // Read further up: what comes doesn't move it, what is measured above it is made up for.
  list.scroller.y = 300; draw(); sent += jsonl(pi("assistant", block("and more"))); await view.look(cx); draw(); assert.equal(list.offset, 300); assert.equal(view.follow, false);
  const eye = [...list.slots.values()].filter(s => s.y + s.h > 300).sort((a, b) => a.y - b.y)[0], y = eye.y; list.measured.set("e0", list.measured.get("e0") + 100); draw(); assert.equal(list.slots.get(eye.item.key).y, y + 100); assert.equal(list.offset, 400);
});
test("says why there is nothing, and what a hidden name hides", async () => {
  const { cx, view, draw } = await open(); assert.match(draw(), /Look at auth/);
  host.options = { hide_names: true }; const text = draw(); assert.match(text, /hidden with the names/); assert.match(text, /30 messages, 0 tool calls/); assert.doesNotMatch(text, /Look at auth|message 3/); host.options = {};
  host.shared["kanade.kids"].kids = [{ ...ROW, can: [], source: {} }]; view.kid = null; assert.match(draw(), /can’t be read[\s\S]*doesn’t say where/);
  host.shared["kanade.kids"].kids = []; view.kid = null; assert.match(draw(), /isn’t there any more/);
  const other = await (async () => { away = true; host.shared["kanade.kids"].kids = [ROW]; return open(); })(); assert.match(other.draw(), /can’t be read/); away = false; await other.view.look(cx); assert.match(other.draw(), /Look at auth/); assert.equal(other.view.talk.entries.length, 30);
});
test("one that ended stays readable, and is asked no more for its file", async () => {
  const { cx, view, draw } = await open(); draw(); host.shared["kanade.kids"].kids = []; for (let i = 0; i < 8; i++) { await view.look(cx); draw(); }
  assert.ok(asked.length < 7); assert.match(draw(), /ended/); assert.equal(view.talk.entries.length, 30); assert.deepEqual(view.acts(), []);
});
test("a tool is a line, with what it did underneath when asked", async () => {
  sent = jsonl(pi("assistant", [{ type: "toolCall", id: "c", name: "bash", arguments: { command: "ls" } }]), pi("toolResult", block("the answer"), { toolCallId: "c" }));
  const { cx, view, draw } = await open(); assert.doesNotMatch(draw(), /the answer/); assert.match(draw(), /bash {2}ls/); view.list.item("e0").act(cx); assert.match(draw(), /the answer/);
});
test("500 messages: only what is near is drawn", async () => {
  sent = jsonl(...Array.from({ length: 700 }, (_, i) => pi("assistant", block(`message ${i} ${"word ".repeat(40)}`)))); const { view, draw } = await open(); draw(); assert.equal(view.talk.entries.length, 500);
  const start = performance.now(), el = view.render(makeCx()); assert.ok(performance.now() - start < 60); assert.ok([...tree(el)].length < 2000);
});
