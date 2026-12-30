// kanade-quota: what each provider answers, and how it is asked: the real helpers, with made-up programs, keys and servers.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { PROVIDERS, antigravity, claude, codex, opencodeGo } from "../mods/kanade-quota/providers.js";
import { WHY, lengthOf } from "../mods/kanade-quota/report.js";

const at = fileURLToPath(new URL("../mods/kanade-quota/helpers/", import.meta.url)), KEY = "sk-made-up-0123456789", OFFICIAL = "https://opencode.ai/inference/go/v1/usage";
const dir = mkdtempSync(join(tmpdir(), "kanade-quota-")), bin = join(dir, "bin"), home = join(dir, "home"), tmp = join(dir, "tmp");
for (const d of [bin, tmp, join(home, ".local/share/opencode")]) mkdirSync(d, { recursive: true });
after(() => rmSync(dir, { recursive: true, force: true }));
const program = (name, text) => { writeFileSync(join(bin, name), `#!/bin/sh\n${text}\n`); chmodSync(join(bin, name), 0o755); };
/** Runs a helper with nothing of this machine's: neither its home nor its programs, but the system's own. */
const helper = (file, env = {}) => new Promise(done => {
  const child = spawn("sh", [file], { env: { HOME: home, PATH: `${bin}:/usr/bin:/bin`, TMPDIR: tmp, ...env } }); let stdout = "", stderr = "";
  child.stdout.on("data", d => { stdout += d; }); child.stderr.on("data", d => { stderr += d; }); child.on("close", code => done({ code, stdout, stderr }));
});
const lefts = report => report.windows.map(w => [w.name, w.left]);

const limits = { rate_limits: { limits: [{ kind: "session", percent: 38, resets_at: "2026-12-31T12:00:00Z" }, { kind: "weekly_all", percent: 69.4, resets_at: 1798900000 }, { kind: "weekly_scoped", percent: 100, scope: { model: { display_name: "Opus" } } }, { kind: "odd" }] }, subscription_type: "max" };
const reply = response => `Welcome\n${JSON.stringify({ type: "control_response", response })}\n`;

test("claude: what is left, never what is used; its errors in our words", () => {
  const report = claude(reply({ subtype: "success", response: limits })); assert.deepEqual(lefts(report), [["5 hours", 62], ["Week", 31], ["Opus, week", 0]]); assert.equal(report.plan, "max"); assert.equal(report.windows[0].resets, Date.UTC(2026, 11, 31, 12) / 1000);
  assert.deepEqual(lefts(claude(reply({ subtype: "success", response: { rate_limits: { five_hour: { utilization: 10 }, seven_day: null } } }))), [["5 hours", 90]]);
  assert.deepEqual(claude(reply({ subtype: "success", response: {} })), { none: true }, "paid by use");
  for (const odd of ["me@example.org", KEY, 3, { a: 1 }]) assert.equal(claude(reply({ subtype: "success", response: { ...limits, subscription_type: odd } })).plan, null, "no plan at all");
  for (const [error, why] of [[`OAuth token ${KEY} has expired for me@example.org`, WHY.out], ["429 rate limited, too many tokens", WHY.busy], ["Too many requests, sign in to raise your limit", WHY.busy], ["Rate limit reached", WHY.busy], ["HTTP 403", WHY.out], ["Boom", WHY.refused]]) assert.deepEqual(claude(reply({ subtype: "error", error })), { why });
  for (const text of ["", "{", "[]", "<html>", reply(null)]) assert.deepEqual(claude(text), { why: WHY.garbled }, text);
});
test("codex: its main limit first, the others by their name", () => {
  const w = (usedPercent, windowDurationMins) => ({ usedPercent, windowDurationMins, resetsAt: 1798900000 }), result = { rateLimitsByLimitId: { mini: { limitName: "Mini", primary: w(5, 300) }, codex: { primary: w(0, 300), secondary: w(66, 10080), planType: "plus" } } };
  assert.deepEqual(lefts(codex(JSON.stringify({ id: 2, result }))), [["5 hours", 100], ["Week", 34], ["Mini, 5 hours", 95]]); assert.equal(codex(JSON.stringify({ id: 2, result })).plan, "plus");
  assert.deepEqual(codex(JSON.stringify({ id: 2, error: { code: -32600, message: "chatgpt authentication required to read rate limits" } })), { why: WHY.out }); assert.deepEqual(codex('{"id":2,"result":{}}'), { why: WHY.garbled });
  assert.deepEqual([300, 10080, 43200, 60, null].map(lengthOf), ["5 hours", "Week", "30 days", "1 hour", "Limit"]);
});
test("antigravity: by family of models", () => {
  const usage = "# Usage\n### Quota Limits\n- **Gemini Models**\n  - **Five Hour Limit Remaining:** 95% remaining (resets Dec 16, 2026, 23:12 UTC)\n- **Claude and GPT models**\n  - **Weekly Limit Remaining:** 7% remaining\n### Other\n- **X**\n  - **Weekly:** 1% remaining\n";
  const report = antigravity(JSON.stringify({ usage })); assert.deepEqual(lefts(report), [["Gemini, 5 hours", 95], ["Claude, week", 7]]); assert.equal(report.windows[0].resets, Date.UTC(2026, 11, 16, 23, 12) / 1000); assert.deepEqual(antigravity("{}"), { why: WHY.garbled });
});
test("the helpers name no host but the official one, and nothing outside can change it", () => {
  for (const file of readdirSync(at)) {
    const code = readFileSync(join(at, file), "utf8").replace(/^\s*(#|\/\/).*$/gm, ""); assert.deepEqual(code.match(/https?:\/\/[^\s'"]+/g) ?? [], file === "opencode-go.sh" ? [OFFICIAL] : [], file);
    assert.doesNotMatch(code, /set -x|\s-L\b|--location|_URL|_HOST|_BIN(?<!AGY_ACP_BIN)/, file);
  }
  assert.deepEqual(PROVIDERS.map(p => p.helper).filter(file => !existsSync(join(at, file))), []);
});
test("claude and codex themselves are asked, and nothing stays behind", async () => {
  program("claude", `printf '%s\\n' "$*" >"${dir}/argv"; read -r line; case $line in *get_usage*) printf '%s\\n' '${reply({ subtype: "success", response: limits }).trim().split("\n").at(-1)}';; esac; sleep 30`);
  program("codex", `read -r a; read -r b; read -r c; case $c in *rateLimits/read*) echo '{"id":1,"result":{}}'; echo '{"id":2,"result":{"rateLimits":{"primary":{"usedPercent":4,"windowDurationMins":300}}}}';; esac; sleep 30`);
  const [a, b] = await Promise.all([helper(join(at, "claude.sh")), helper(join(at, "codex.sh"))]);
  assert.equal(a.code, 0); assert.equal(lefts(claude(a.stdout)).length, 3); assert.match(readFileSync(join(dir, "argv"), "utf8"), /--safe-mode --no-session-persistence/); assert.deepEqual([b.code, lefts(codex(b.stdout))], [0, [["5 hours", 96]]]); assert.deepEqual(readdirSync(tmp), []);
  program("claude", "exit 1"); assert.deepEqual(await helper(join(at, "claude.sh")), { code: 1, stdout: "", stderr: "" }); assert.deepEqual(readdirSync(tmp), []);
  rmSync(join(bin, "claude")); if (!existsSync("/usr/bin/claude")) assert.equal((await helper(join(at, "claude.sh"))).code, 127);
});

/** The helper with the address of a server of this test's: the only way there is, a copy of the file. */
async function go(answer, { env = {}, key = KEY } = {}) {
  const seen = [], server = createServer((req, res) => { seen.push([req.url, req.headers.authorization ?? null, req.headers.host]); answer(req, res); }); await new Promise(done => server.listen(0, "127.0.0.1", done));
  const file = join(dir, "go.sh"), text = readFileSync(join(at, "opencode-go.sh"), "utf8"), url = `http://127.0.0.1:${server.address().port}`; assert.equal(text.split(OFFICIAL).length, 2); writeFileSync(file, text.replace(OFFICIAL, `${url}/usage`));
  writeFileSync(join(home, ".local/share/opencode/auth.json"), JSON.stringify({ "opencode-go": { type: "api", key } }));
  try { return { ...await helper(file, env), seen, url }; } finally { server.closeAllConnections(); server.close(); }
}
const json = (res, code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(typeof body === "string" ? body : JSON.stringify(body)); };
const clean = r => assert.doesNotMatch(r.stdout + r.stderr, new RegExp(`${KEY}|example\\.org`));

test("OpenCode Go: the key goes to its server alone, on curl's input, and never comes out", async () => {
  // A curl that writes down what others could see of it.
  program("curl", `{ printf '%s\\n' "$@"; env; } >"${dir}/curl"; exec /usr/bin/curl "$@"`);
  // Names the script uses, already in the environment: they would carry the key to every program it runs.
  const env = { key: "exported", reply: "exported", f: "exported" };
  const r = await go((_req, res) => json(res, 200, { usage: { rolling: { percent: 12, resetsAt: "2026-12-31T12:00:00Z" }, weekly: { percent: 93 }, monthly: null }, account: "me@example.org" }), { env });
  assert.equal(r.code, 0); assert.deepEqual(r.seen, [["/usage", `Bearer ${KEY}`, r.url.slice(7)]]); assert.deepEqual(lefts(opencodeGo(r.stdout)), [["5 hours", 88], ["Week", 7]]); clean(r); assert.doesNotMatch(readFileSync(join(dir, "curl"), "utf8"), new RegExp(KEY));
});
test("refused, asked too often, down, unreadable, silent: a word, and nothing of the answer", async () => {
  const body = { error: { message: `key ${KEY} of me@example.org` } };
  for (const [code, text, why] of [[401, body, WHY.out], [429, body, WHY.busy], [500, body, WHY.refused], [200, "<html>oops", WHY.garbled], [200, "", WHY.garbled], [200, { usage: { rolling: { percent: "soon" } } }, WHY.garbled]]) {
    const r = await go((_req, res) => json(res, code, text)); assert.equal(r.code, 0); assert.deepEqual(opencodeGo(r.stdout), { why }, String(code)); assert.equal(r.seen.length, 1, "asked once"); clean(r);
  }
  const cut = await go((req, _res) => req.socket.destroy()); assert.equal(cut.code, 1); clean(cut); assert.deepEqual(opencodeGo(""), { why: WHY.silent });
});
test("sent elsewhere, it doesn't go: neither the key nor the request, whatever ~/.curlrc and the environment say", async () => {
  const other = []; const server = createServer((req, res) => { other.push(req.headers.authorization ?? null); res.end("{}"); }); await new Promise(done => server.listen(0, "127.0.0.1", done));
  writeFileSync(join(home, ".curlrc"), "location-trusted\n");
  try {
    const away = `http://127.0.0.1:${server.address().port}/`, r = await go((_req, res) => { res.writeHead(302, { location: away }); res.end(); }, { env: { HERDR_USAGE_OPENCODE_GO_URL: away, KANADE_QUOTA_URL: away } });
    assert.deepEqual(opencodeGo(r.stdout), { why: WHY.refused }); assert.deepEqual(other, []); assert.equal(r.seen.length, 1);
  } finally { rmSync(join(home, ".curlrc")); server.close(); }
});
test("without a key, nobody is asked", async () => { const r = await go(() => {}, { key: "" }); assert.deepEqual([r.code, r.stdout, r.seen], [127, "", []]); });
test("agy's server answers its own command, and its conversation goes", async () => {
  const root = join(home, ".pi/agent/antigravity-acp-provider/gemini/antigravity-acp"), id = "01234567-89ab-cdef-0123-456789abcdef"; assert.equal((await helper(join(at, "antigravity.sh"))).code, 127);
  mkdirSync(join(root, "conversations"), { recursive: true }); writeFileSync(join(root, "acp_token.json"), "{}"); writeFileSync(join(root, `conversations/${id}.db`), ""); cpSync(process.execPath, join(bin, "node"));
  writeFileSync(join(bin, "agy"), `#!${join(bin, "node")}\nrequire("readline").createInterface({ input: process.stdin }).on("line", l => { const { id, method } = JSON.parse(l), say = m => console.log(JSON.stringify(m)); if (method === "session/prompt") say({ method: "session/update", params: { update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "### Quota Limits\\n- **Gemini Models**\\n  - **Weekly Limit:** 40% remaining\\n" } } } }); say({ id, result: method === "session/new" ? { sessionId: "${id}" } : {} }); });`); chmodSync(join(bin, "agy"), 0o755);
  const r = await helper(join(at, "antigravity.sh"), { AGY_ACP_BIN: join(bin, "agy") }); assert.deepEqual([r.code, lefts(antigravity(r.stdout))], [0, [["Gemini, week", 40]]]); assert.deepEqual(readdirSync(join(root, "conversations")), []);
});
