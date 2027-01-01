// lib/sessions.js: what each agent writes, read back with the real sh, find, grep, git and jj. Nothing of the person running this.
import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { host } from "./lib-stubs.mjs";

const TMP = realpathSync(mkdtempSync(join(tmpdir(), "kanade-sessions-"))), HOME = join(TMP, "home"), CODE = join(HOME, "code");
after(() => rmSync(TMP, { recursive: true, force: true }));
const env = { PATH: process.env.PATH, HOME, LANG: "C.UTF-8", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CEILING_DIRECTORIES: TMP, JJ_USER: "B", JJ_EMAIL: "b@example.invalid" };
let calls = [], away = false;
beforeEach(() => { calls = []; away = false; host.platform = "linux"; host.agents = []; host.terminals = []; });
host.exec = (cmd, args = [], { cwd, on } = {}) => new Promise((ok, no) => {
  calls.push([cmd, args, on ?? null]);
  if (away) return no(new Error("unreachable"));
  execFile(cmd, args, { cwd, env, maxBuffer: 8 << 20 }, (e, stdout, stderr) => e && typeof e.code !== "number" ? no(e) : ok({ code: e?.code ?? 0, stdout, stderr }));
});
const HERDR = `const h = globalThis.kanadeHost;
export const exec = (...a) => h.exec(...a), home = () => "/home/me", appHome = () => "/app", settings = () => ({}), window = () => ({ platform: h.platform }), readTextFile = async p => h.files[p] ?? null;
export const agents = () => h.agents, terminals = () => h.terminals, hc = async () => ({ stdout: "" }), setShared = (k, v) => { h.shared[k] = v; };`;
const url = `data:text/javascript,${encodeURIComponent(HERDR)}`;
registerHooks({ resolve: (name, context, next) => name === "herdr" && /\/lib\/(repo|sessions)\.js/.test(context.parentURL ?? "") ? { url, shortCircuit: true } : next(name, context) });
const S = await import("../lib/sessions.js");

/* ---------- what the agents write ---------- */

const id = n => `12345678-1234-4234-8234-${String(n).padStart(12, "0")}`, slug = cwd => cwd.replace(/[^\w]/g, "-");
const text = (type, words) => [{ type, text: words }];
function write(path, records, ago, end = "") {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, records.map(r => `${JSON.stringify(r)}\n`).join("") + end);
  const at = Math.floor(Date.now() / 1000) - ago; utimesSync(path, at, at);
  return path;
}
function claude(n, cwd, ago, turns, { title, entry = "cli", more = [], end } = {}) {
  const all = { cwd, sessionId: id(n), gitBranch: "main", entrypoint: entry };
  return write(join(HOME, ".claude/projects", slug(cwd), `${id(n)}.jsonl`), [{ type: "file-history-snapshot" }, ...turns.flatMap(([asked, said]) => [
    { type: "user", message: { role: "user", content: asked }, ...all }, { type: "user", message: { role: "user", content: [{ type: "tool_result", content: text("text", "of a tool") }] }, ...all },
    { type: "assistant", message: { role: "assistant", content: text("text", "I look.") }, ...all }, { type: "assistant", message: { role: "assistant", content: text("text", said) }, ...all }]),
  ...(title ? [{ type: "ai-title", aiTitle: "An older one" }, { type: "ai-title", aiTitle: title }] : []), ...more], ago, end);
}
function pi(tool, n, cwd, ago, turns, end = []) {
  return write(join(HOME, `.${tool}/agent/sessions`, slug(cwd), `2026_${id(n)}.jsonl`), [{ type: "session", version: 3, id: id(n), cwd }, ...turns.flatMap(([asked, said]) => [
    { type: "message", message: { role: "user", content: text("text", asked) } }, { type: "message", message: { role: "assistant", content: [{ type: "thinking", thinking: "hm" }, ...text("text", said)] } }]), ...end], ago);
}
function codex(n, cwd, ago, turns, source = "user") {
  return write(join(HOME, ".codex/sessions/2026/12/30", `rollout-2026-${id(n)}.jsonl`), [{ type: "session_meta", payload: { id: id(n), cwd, thread_source: source, git: { commit_hash: "a", branch: "fix/x" } } },
    { type: "response_item", payload: { type: "message", role: "user", content: text("input_text", "<environment_context>x</environment_context>") } },
    ...turns.flatMap(([asked, said]) => [{ type: "response_item", payload: { type: "message", role: "user", content: text("input_text", asked) } }, { type: "response_item", payload: { type: "message", role: "assistant", content: text("output_text", said) } }])], ago);
}
const A = join(CODE, "atlas"), list = async (folders, o = {}) => (await S.listSessions({ folders, ...o })).sessions, titles = all => all.map(s => s.title);

/* ---------- pure ---------- */

test("a title is the first sentence, without Markdown; what a tool said in the person's name isn't one", () => {
  assert.equal(S.shortTitle("# Fix\nmore"), "Fix"); assert.equal(S.shortTitle("```\ncode\n```\n- Look at the parser. Then the rest."), "Look at the parser."); assert.equal(S.shortTitle("Hi. Write the notes"), "Hi. Write the notes");
  assert.ok(S.shortTitle("word ".repeat(40)).length <= 81);
  for (const said of ["<system-reminder>x</system-reminder>", "Caveat: y", "[PI-JAR SUBAGENT] z", "", null]) assert.equal(S.typed(said), null);
  assert.deepEqual(S.typed("<command-name>/review</command-name><command-args>42</command-args>"), { text: "/review 42", command: true });
  assert.equal(S.typed("<pasted_content>log</pasted_content> why?").text, "why?");
});
test("someone's text loses its escapes, what turns it around and what can't be seen, not its lines", () => {
  const c = String.fromCharCode, esc = c(27);
  assert.equal(S.tidy(`${esc}[31mred${esc}[0m ${esc}]8;;http://x${c(7)}link ${c(0x202e)}back${c(0x200b)} ${c(0xe0b0)}\r\nnext\t<b>`), "red link back \nnext  <b>");
  assert.equal(S.unquote(String.raw`a\nbé\u00`), "a\nbé"); assert.equal(S.unquote(String.raw`a \"b\" \\`), 'a "b" \\');
});
test("a folder holds what is below it, but the home only itself", () => {
  assert.ok(S.within("/h/a/b", ["/h/a"], "/h")); assert.ok(!S.within("/h/ab", ["/h/a"], "/h")); assert.ok(!S.within("/h/a", ["/h"], "/h")); assert.ok(S.within("/h", ["/h"], "/h")); assert.ok(!S.within("/h", ["/"], "/h"));
});
test("each agent has its own command", () => {
  const of = (agent, fork) => S.commandOf({ agent, id: "ID", path: "/p.jsonl" }, fork).join(" ");
  assert.deepEqual(S.AGENTS.map(a => of(a)), ["claude --resume ID", "codex resume ID", "omo --session /p.jsonl", "omp --resume /p.jsonl", "pi --session /p.jsonl"]);
  assert.deepEqual(S.AGENTS.map(a => of(a, true)), ["claude --resume ID --fork-session", "codex fork ID", "omo --fork /p.jsonl", "omp --fork /p.jsonl", "pi --fork /p.jsonl"]);
  assert.equal(S.resumedId(["claude", "--resume", id(1)]), id(1)); assert.equal(S.resumedId(["pi", `--session=/x/2026_${id(2)}.jsonl`]), id(2)); assert.equal(S.resumedId(["codex", "resume", id(3)]), id(3)); assert.equal(S.resumedId(["claude", "-p", id(1)]), null);
});

/* ---------- on disk ---------- */

test("the sessions of each agent, the newest first, in their folder and below", async () => {
  claude(1, A, 500, [["Split the store", "Three files now."]], { title: "Split the store module" }); codex(2, A, 400, [["Profile it", "Ids."]]); pi("pi", 3, join(A, "src"), 300, [["Name the screens", "Done."]]);
  pi("omp", 4, A, 200, [["Clean up", "41 removed."]], [{ type: "title_change", title: `${String.fromCharCode(0xf0f0)} Clean the fixtures` }]); pi("omo", 5, A, 100, [["Write the release notes. Then stop.", "Done."]]);
  claude(6, `${A}-other`, 50, [["Not here", "No."]]); mkdirSync(join(A, "src"), { recursive: true });
  const all = await list([A]);
  assert.deepEqual(all.map(s => [s.agent, s.title]), [["omo", "Write the release notes."], ["omp", "Clean the fixtures"], ["pi", "Name the screens"], ["codex", "Profile it"], ["claude", "Split the store module"]]);
  assert.deepEqual(all.map(s => s.id), [5, 4, 3, 2, 1].map(id)); assert.equal(all[3].branch, "fix/x"); assert.equal(all[4].branch, "main"); assert.equal(all[2].cwd, join(A, "src"));
  writeFileSync(join(HOME, ".codex/session_index.jsonl"), `${JSON.stringify({ id: id(2), thread_name: "Profile the planner" })}\nnot json\n`); codex(2, A, 399, [["Profile it", "Ids."]]);
  assert.equal((await list([A]))[3].title, "Profile the planner");
  assert.deepEqual(titles(await list([join(A, "src")])), ["Name the screens"]); assert.deepEqual(await list([join(CODE, "none")]), []);
});
test("only what changed is read again", async () => {
  await list([A]); calls = [];
  await list([A]); assert.equal(calls.filter(([, args]) => args.includes("grep") || args.some(a => a.includes("awk"))).length, 0);
  claude(1, A, 10, [["Split the store", "Four files now."]], { title: "Split it again" }); calls = [];
  assert.equal((await list([A]))[0].title, "Split it again"); assert.ok(calls.filter(([, args]) => args.includes("grep")).every(([, args]) => args.at(-1).includes(id(1)) && args.at(-2) === "--"));
});
test("mirrors, sub-agents, empty, broken and unreadable files stay out, without an error; one cut in the middle is there", async () => {
  const B = join(CODE, "broken");
  claude(20, B, 9, [["mirror", "x"]], { entry: "sdk-ts" }); claude(21, B, 8, [["mirror too", "x"]], { more: [{ type: "assistant", entrypoint: "sdk-ts" }] }); codex(22, B, 7, [["guardian", "x"]], "subagent"); claude(23, B, 6, []); claude(24, B, 5, [["<hook>x</hook>", "x"]]);
  chmodSync(claude(25, B, 4, [["secret", "x"]]), 0); write(join(HOME, ".claude/projects/x", `${id(26)}.jsonl`), [], 3, "\0\x01\xff".repeat(3000)); write(join(HOME, ".pi/agent/sessions/x", `2026_${id(27)}.jsonl`), [], 2);
  claude(28, B, 1, [["Cut short", "Before the cut."]], { end: '{"type":"assistant","message":{"role":"assistant","content":[{"type":"te' });
  const all = await list([B]);
  assert.deepEqual(titles(all), process.getuid?.() === 0 ? ["Cut short", "secret"] : ["Cut short"]); assert.deepEqual(await S.readExtract(all[0]), { asked: "Cut short", said: "Before the cut." });
  await assert.rejects(S.readExtract({ ...all[0], path: join(B, "gone.jsonl") }));
});
test("the extract is the last exchange: no tool, no injected message, never more than it may hold", async () => {
  const path = claude(30, join(CODE, "talk"), 5, [["First", "One."], ["Second", "Two."], ["<hook>x</hook>", "To the hook."]]), s = { agent: "claude", path, on: null, size: 1, prompt: "First" };
  assert.deepEqual(await S.readExtract(s), { asked: "Second", said: "Two." });
  claude(30, join(CODE, "talk"), 5, [["Second", "y".repeat(9000)]]); assert.equal((await S.readExtract(s)).said.length, 4000);
  // Megabytes of output of a tool since: a second, longer look.
  appendFileSync(claude(30, join(CODE, "talk"), 5, [["Second", "Two."]]), `${JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "tool_result", content: "z".repeat(600_000) }] } })}\n`);
  assert.deepEqual(await S.readExtract({ ...s, size: 700_000 }), { asked: "Second", said: "Two." });
});
test("a prompt cut in the middle of a letter, a title chosen by the person, one that only says the folder", async () => {
  const T = join(CODE, "titles"); claude(40, T, 3, [["é".repeat(500), "x"]]); claude(41, T, 2, [["Begin", "x"]], { title: "Of the tool", more: [{ type: "custom-title", customTitle: "Of the person" }] }); claude(42, T, 1, [["Begin here", "x"]], { more: [{ type: "custom-title", customTitle: "titles (main)" }] });
  const all = await list([T]); assert.deepEqual(titles(all).slice(0, 2), ["Begin here", "Of the person"]); assert.match(all[2].prompt, /^é+$/);
});
test("two hundred, then the older ones; empty ones don't count", async () => {
  const M = join(CODE, "many"); for (let i = 0; i < 230; i++) claude(1000 + i, M, i + 1, i % 10 ? [[`Question ${i}`, "x"]] : []);
  const some = await S.listSessions({ folders: [M], most: 100 }); assert.equal(some.sessions.length, 100); assert.equal(some.more, true); assert.equal(some.sessions[0].title, "Question 1");
  const all = await S.listSessions({ folders: [M] }); assert.equal(all.sessions.length, 200); assert.equal(all.more, true); const rest = await S.listSessions({ folders: [M], most: 400 }); assert.equal(rest.sessions.length, 207); assert.equal(rest.more, false);
});
test("folders null lists every folder's sessions; empty folders list none", async () => {
  const E = join(CODE, "everywhere");
  claude(500, join(E, "one"), 30, [["In one", "x"]]); claude(501, join(E, "two", "deep"), 20, [["In two", "x"]]);
  assert.deepEqual(titles(await S.listSessions({ folders: null }).then(r => r.sessions)).filter(t => t.startsWith("In ")), ["In two", "In one"]);
  assert.deepEqual(await list([]), []);
  assert.deepEqual(titles(await list([join(E, "one")])), ["In one"]);
});
test("a machine that is away rejects, Windows too, another machine is asked there", async () => {
  await assert.rejects(S.listSessions({ folders: [A], on: "nowhere/x" }).then(() => { away = true; return S.listSessions({ folders: [A], on: "vps" }); }), /unreachable/);
  away = false; calls = []; assert.equal((await list([A], { on: "vps" })).length, 5); assert.ok(calls.every(([, , on]) => on === "vps"));
  host.platform = "windows"; await assert.rejects(S.listSessions({ folders: [A] }), /Windows/); assert.equal((await S.liveSessions()).size, 0);
});
const jj = spawnSync("jj", ["--version"]).status === 0;
test("only the folders asked for and below them: not the repository above, git, jj with git, jj alone; its other worktrees not", { skip: !jj && "no jj" }, async () => {
  const run = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, env, stdio: "pipe" }), W = join(CODE, "repos"); let n = 60;
  for (const [name, make] of [["git", d => run(d, "git", "init", "-q")], ["both", d => run(d, "jj", "git", "init", "--colocate")], ["alone", d => run(d, "jj", "git", "init", "--no-colocate")]]) {
    const top = join(W, name); mkdirSync(join(top, "deep"), { recursive: true }); make(top);
    claude(n++, top, 5, [[`At the top of ${name}`, "x"]]); claude(n++, join(top, "deep"), 4, [[`Deep in ${name}`, "x"]]);
    assert.deepEqual(titles(await list([join(top, "deep")])), [`Deep in ${name}`], name);
    assert.deepEqual(titles(await list([top])), [`Deep in ${name}`, `At the top of ${name}`], name);
  }
  run(join(W, "alone"), "jj", "workspace", "add", "../second"); claude(n++, join(W, "second"), 1, [["In the second", "x"]]);
  assert.deepEqual(titles(await list([join(W, "alone")])), ["Deep in alone", "At the top of alone"]); assert.deepEqual(titles(await list([join(W, "second")])), ["In the second"]);
});

/* ---------- running ---------- */

test("which terminal a session runs in: by what each tool writes, behind a shell too, else by its command line", () => {
  const { procs, ids } = S.parseLive(["  10  1 pts/1 fish", "  11 10 pts/1 claude", "  20  1 pts/2 /usr/bin/omp", "  30  1 ?  codex", "--claude--", `/h/.claude/sessions/11.json:"sessionId":"${id(1)}"`, "--omo--", `/h/s/x/session-holders/${id(2)}/12.json`, "--omp--", `/h/terminal-sessions/pts-2:/h/x/2026_${id(3)}.jsonl`,
    "--pi--", `/h/.cache/herdr-kanade/context/pi/t7.json:"session":"${id(4)}"`, "--codex--", `30 rollout-2026-${id(5)}.jsonl`, ""].join("\n"));
  assert.deepEqual([...ids], [["claude 11", id(1)], ["omo 12", id(2)], ["omp pts-2", id(3)], ["pi t7", id(4)], ["codex 30", id(5)]]);
  assert.equal(S.agentPid(10, ["claude"], procs), 11); assert.equal(S.agentPid(20, ["omp"], procs), 20); assert.equal(procs.get(20).tty, "pts-2"); assert.equal(S.agentPid(99, ["pi"], procs), 99);
});
test("those of this machine alone, and none when nothing tells", async () => {
  const agent = (address, app) => ({ address, app, program: { key: app } });
  host.agents = [agent("t1", "claude-code"), agent("t2", "pi"), agent("vps/t3", "codex"), agent("t4", "amp")];
  host.terminals = [{ address: "t1", foreground: { pid: 0, argv: ["claude", "--resume", id(1)] } }, { address: "t2", foreground: { pid: 0, argv: ["pi"] } }, { address: "vps/t3", foreground: { pid: 0, argv: ["codex", "resume", id(2)] } }];
  assert.deepEqual([...await S.liveSessions()], [[id(1), "t1"]]); assert.deepEqual([...await S.liveSessions("vps")], [[id(2), "vps/t3"]]);
});
test("asking the page for one", () => { S.showSession({ path: "/a" }); assert.equal(S.sessionAsked(host.shared[S.SHOW]), "/a"); assert.equal(S.sessionAsked({ path: "/a", at: Date.now() - 20_000 }), null); assert.equal(S.sessionAsked(null), null); });
