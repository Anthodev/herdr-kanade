// lib/repo.js: where a folder is and how much changed there, with the real git and jj; the totals are those of kanade-files.
import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { host } from "./lib-stubs.mjs";

const TMP = realpathSync(mkdtempSync(join(tmpdir(), "kanade-repo-")));
after(() => rmSync(TMP, { recursive: true, force: true }));
// No configuration of the person running this, and no repository above.
const env = { ...process.env, HOME: TMP, XDG_CONFIG_HOME: join(TMP, "config"), GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CEILING_DIRECTORIES: TMP, JJ_USER: "B", JJ_EMAIL: "b@example.invalid",
  GIT_AUTHOR_NAME: "B", GIT_AUTHOR_EMAIL: "b@example.invalid", GIT_COMMITTER_NAME: "B", GIT_COMMITTER_EMAIL: "b@example.invalid" };
for (const key of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|COMMON_DIR|NAMESPACE)$/.test(key)) delete env[key];

/** What was started, [program, arguments]; those that aren't installed; what stands in for them. */
let calls = [], missing = new Set(), fake = null;
beforeEach(() => { calls = []; missing = new Set(); fake = null; host.platform = "linux"; });
host.exec = (cmd, args = [], { cwd } = {}) => new Promise((ok, no) => {
  calls.push([cmd, args]);
  if (missing.has(cmd)) return no(new Error(`${cmd}: not found`));
  const said = fake?.(cmd, args); if (said) return ok(said);
  execFile(cmd, args, { cwd, env, maxBuffer: 8 << 20 }, (e, stdout, stderr) => e && typeof e.code !== "number" ? no(e) : ok({ code: e?.code ?? 0, stdout, stderr }));
});
const HERDR = `const h = globalThis.kanadeHost;
export const exec = (...a) => h.exec(...a), home = () => "/home/me", appHome = () => "/app", settings = () => ({}), window = () => ({ platform: h.platform, active: true }), readTextFile = async () => null;`;
const url = `data:text/javascript,${encodeURIComponent(HERDR)}`;
registerHooks({ resolve: (name, context, next) => name === "herdr" && /\/(lib\/repo\.js|kanade-files\/)/.test(context.parentURL ?? "") ? { url, shortCircuit: true } : next(name, context) });
const R = await import("../lib/repo.js"), F = await import("../mods/kanade-files/git.js"), P = await import("../mods/kanade-files/parse.js");

const noJj = spawnSync("jj", ["--version"]).error && "no jj";
const sh = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] }).toString();
const git = (cwd, ...args) => sh(cwd, "git", ...args), jj = (cwd, ...args) => sh(cwd, "jj", "--no-pager", "--color=never", ...args);
const put = (dir, files) => { for (const [rel, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); } };
let count = 0;
const folder = name => { const dir = join(TMP, name ?? `r${count++}`); mkdirSync(dir, { recursive: true }); return dir; };
const repo = (...how) => { const dir = folder(); git(dir, "init", "-q", "-b", "main", ...how); return dir; };
const commit = (dir, files) => { put(dir, files); git(dir, "add", "-A"); git(dir, "commit", "-qm", "c"); };
const jjRepo = (...how) => { const dir = folder(); jj(dir, "git", "init", ...how); return dir; };
const where = (vcs, word, text, tree = null) => ({ vcs, word, text, tree });
const changeOf = dir => `@ ${jj(dir, "--ignore-working-copy", "log", "--no-graph", "-r", "@", "-T", "change_id.shortest(8)")}`;
/** The same total as Files, in the same words. */
const same = async (dir, said) => {
  const files = P.totalText(await F.readState(dir, null, null, async () => {})), mine = R.changesText(await R.readChanges(dir));
  assert.equal(mine, files, "as Files"); if (said !== undefined) assert.equal(mine, said);
};

test("git: a branch, below its top too, detached, before the first commit, a linked worktree, no repository", async () => {
  const dir = repo(); assert.deepEqual(await R.readWhere(dir), where("git", "branch", "main"));
  commit(dir, { "src/a": "1\n" }); git(dir, "switch", "-qc", "feat/x"); assert.deepEqual(await R.readWhere(join(dir, "src")), where("git", "branch", "feat/x"));
  const tree = join(TMP, "a tree"); git(dir, "worktree", "add", "-q", tree, "-b", "side"); assert.deepEqual(await R.readWhere(join(tree, "src")), where("git", "branch", "side", "a tree"));
  git(dir, "switch", "-q", "--detach"); const at = await R.readWhere(dir); assert.deepEqual(at, where("git", "detached at", git(dir, "rev-parse", "HEAD").slice(0, 8)));
  assert.equal(R.sayWhere(at), `detached at ${at.text}`); assert.equal(R.sayWhere(await R.readWhere(tree), name => name.toUpperCase()), "branch SIDE, worktree A TREE");
  const wide = repo("--object-format=sha256"); commit(wide, { a: "1\n" }); git(wide, "switch", "-q", "--detach"); assert.equal((await R.readWhere(wide)).text, git(wide, "rev-parse", "HEAD").slice(0, 8));
  assert.equal(await R.readWhere(folder()), null); assert.equal(await R.readChanges(folder()), null);
});

for (const how of ["--colocate", "--no-colocate"]) test(`jj ${how}: the bookmark on @, on an ancestor, two at most, none, a named workspace`, { skip: noJj }, async () => {
  const dir = jjRepo(how); put(dir, { "src/a": "1\n" });
  assert.deepEqual(await R.readWhere(dir), where("jj", "change", changeOf(dir))); assert.match(R.sayWhere(await R.readWhere(dir)), /^change [k-z]{8}$/);
  jj(dir, "bookmark", "create", "main", "-r", "@"); assert.deepEqual(await R.readWhere(join(dir, "src")), where("jj", "bookmark", "main"));
  jj(dir, "new"); jj(dir, "new"); assert.deepEqual(await R.readWhere(dir), where("jj", "bookmark", "main"));
  jj(dir, "bookmark", "create", "b", "c", "-r", "main"); assert.match((await R.readWhere(dir)).text, /^\w+, \w+, …$/); jj(dir, "bookmark", "delete", "c"); assert.match((await R.readWhere(dir)).text, /^\w+, \w+$/);
  const other = join(TMP, `fix${how}`); jj(dir, "workspace", "add", "--name", "fix", other); jj(other, "bookmark", "create", "fix-1", "-r", "@");
  assert.deepEqual(await R.readWhere(other), where("jj", "bookmark", "fix-1", "fix")); assert.equal((await R.readWhere(dir)).tree, null); assert.equal(R.sayWhere(await R.readWhere(other)), "bookmark fix-1, workspace fix");
  // Both on one commit: jj is asked which this is.
  jj(other, "edit", "--ignore-immutable", jj(dir, "log", "--no-graph", "-r", "@", "-T", "change_id")); assert.equal((await R.readWhere(other)).tree, "fix"); assert.equal((await R.readWhere(dir)).tree, null);
});

test("a look in the background writes nothing: no operation, no snapshot, not even to merge two of them", { skip: noJj }, async () => {
  for (const how of ["--colocate", "--no-colocate"]) {
    const dir = jjRepo(how); put(dir, { a: "1\n" }); jj(dir, "commit", "-m", "one"); put(dir, { a: "2\n", b: "1\n" });
    const ops = () => jj(dir, "--ignore-working-copy", "op", "log", "--no-graph", "-T", 'id ++ "\n"'), kept = () => sh(dir, "sh", "-c", "find .jj .git -type f 2>/dev/null | sort | xargs ls -l --time-style=full-iso"), before = ops(), files = kept();
    for (let i = 0; i < 3; i++) await R.readWhere(dir);
    // As of jj's last command: the two files written since aren't seen.
    assert.equal(R.changesText(await R.readChanges(dir, null, { quiet: true })), "no changes"); assert.equal(kept(), files); assert.equal(ops(), before);
    assert.equal(R.changesText(await R.readChanges(dir)), "2 files +2 −1"); assert.notEqual(ops(), before);
    // Two operations at once: jj would merge them, which is one more. What was known holds.
    jj(dir, "--at-op=@-", "describe", "-m", "elsewhere"); const heads = () => sh(dir, "ls", ".jj/repo/op_heads/heads"), two = heads(); assert.equal(two.trim().split("\n").length, 2);
    assert.equal(await R.readWhere(dir), undefined); assert.equal(heads(), two);
  }
});

test("without jj: git alone, and jj isn't looked for each time; without git, nothing", { skip: noJj }, async () => {
  const dir = repo(); commit(dir, { a: "1\n" }); const both = jjRepo("--colocate"); put(both, { a: "1\n" }); jj(both, "commit", "-m", "one"); const tried = () => calls.filter(([cmd]) => cmd === "jj").length;
  missing.add("jj");
  // A folder that is gone, or a machine that is away, proves nothing of jj.
  missing.add("git"); assert.equal(await R.readWhere(dir, "m1"), undefined); assert.equal(await R.readChanges(dir, "m1"), null); assert.equal(tried(), 2); missing.delete("git");
  assert.deepEqual(await R.readWhere(dir, "m1"), where("git", "branch", "main")); assert.equal(tried(), 3);
  for (let i = 0; i < 5; i++) await R.readWhere(dir, "m1"); assert.equal(R.changesText(await R.readChanges(dir, "m1")), "no changes"); assert.equal(tried(), 3, "not asked again");
  assert.equal((await R.readWhere(both, "m1")).word, "detached at");
  // Another machine has its own; so has one that answers 127, as a shell does.
  missing.clear(); assert.equal((await R.readWhere(both, "m2")).word, "change"); fake = cmd => cmd === "jj" && { code: 127, stdout: "", stderr: "sh: jj: not found" };
  calls = []; assert.equal((await R.readWhere(dir, "m3")).text, "main"); await R.readWhere(dir, "m3"); assert.equal(tried(), 1);
});
test("jj that can't answer: a git branch still says where, a detached commit doesn't", async () => {
  const dir = repo(); commit(dir, { a: "1\n" }); fake = cmd => cmd === "jj" && { code: 1, stdout: "", stderr: "Config error: x" };
  assert.equal((await R.readWhere(dir, "jj-broken")).text, "main"); assert.equal(await R.readChanges(dir, "jj-broken"), null); git(dir, "switch", "-q", "--detach"); assert.equal(await R.readWhere(dir, "jj-broken"), undefined);
});
test("the memory: shared, one read at a time on a machine, and only what is due", async () => {
  let now = 0, busy = 0, most = 0, reads = [], say = dir => where("git", "branch", dir);
  const places = new R.Places({ keep: 100, now: () => now, read: async (dir, on) => { reads.push(`${on ?? ""}:${dir}`); if (!on) most = Math.max(most, ++busy); await new Promise(ok => setImmediate(ok)); if (!on) busy--; const said = say(dir); if (said instanceof Error) throw said; return said; } });
  const all = Array.from({ length: 30 }, (_, i) => ({ dir: `/w/${i % 25}`, on: null }));
  assert.equal(places.get("/w/1"), undefined); const [a, b] = await Promise.all([places.refresh(all), places.refresh([{ dir: "/w/1" }, { dir: "/w/1", on: "vps" }, { dir: null }, { dir: "" }])]);
  assert.ok(a && b); assert.equal(reads.length, 26); assert.equal(most, 1); assert.equal(places.get("/w/1").text, "/w/1"); assert.equal(places.get("/w/1", "far"), undefined); assert.equal(places.get(null), null);
  now = 99; assert.equal(await places.refresh(all), false); assert.equal(reads.length, 26); now = 200; assert.equal(await places.refresh(all), false); assert.equal(reads.length, 51);
  // What can't be said now leaves what was known; no repository any more doesn't.
  say = () => undefined; now = 400; assert.equal(await places.refresh([{ dir: "/w/1" }]), false); assert.equal(places.get("/w/1").text, "/w/1"); say = () => new Error("away"); now = 600; assert.equal(await places.refresh([{ dir: "/w/1" }]), false); assert.equal(places.get("/w/1").text, "/w/1");
  say = () => null; now = 800; assert.equal(await places.refresh([{ dir: "/w/1" }]), true); assert.equal(places.get("/w/1"), null);
  now = 1e6; await places.refresh([{ dir: "/w/2" }]); assert.equal(places.seen.size, 1);
});
test("what is shown: Herdr's branch at once, jj's bookmark over it, and no name when they are hidden", async () => {
  const read = async (dir, where) => { fake = cmd => cmd === "jj" && (where ? { code: 0, stdout: `${JSON.stringify(where)}\n`, stderr: "" } : { code: 1, stdout: "", stderr: 'Error: There is no jj repo in "."' }); await R.places.refresh([{ dir, on: "shown" }]); };
  const a = folder("shown-a"), b = folder("shown-b"), c = folder("shown-c"), hide = () => "x";
  assert.equal(R.whereNow(a, "shown", null), undefined); assert.deepEqual(R.whereNow(a, "shown", "main"), where("git", "branch", "main")); assert.equal(R.whereNow(null, "shown", null), null);
  await read(a, { wc: true, id: "kkmpptxz", at: "fix@", marks: ["one", "two", "three"] }); await read(b, null); await read(c, { wc: true, id: "kkmpptxz", at: "", marks: [] });
  const jj = R.whereNow(a, "shown", "main"); assert.equal(R.textOf(jj), "one, two, …"); assert.equal(R.textOf(jj, hide), "x, x, …"); assert.equal(R.sayWhere(jj), "bookmark one, two, …, workspace fix"); assert.equal(R.sayWhere(jj, hide), "bookmark x, x, …, workspace x");
  assert.equal(R.whereNow(b, "shown", null), null); assert.equal(R.textOf(R.whereNow(c, "shown", null), hide), "@ kkmpptxz"); assert.equal(R.sayWhere(R.whereNow(c, "shown", null), hide), "change kkmpptxz"); assert.equal(R.sayWhere(where("git", "detached at", "01234567"), hide), "detached at 01234567");
});
test("thirty folders cost little", { skip: noJj }, async t => {
  const dirs = []; for (let i = 0; i < 10; i++) { const a = repo(); commit(a, { a: "1\n" }); dirs.push(a, jjRepo(i % 2 ? "--colocate" : "--no-colocate"), folder()); }
  const places = new R.Places(), began = performance.now(); assert.ok(await places.refresh(dirs.map(dir => ({ dir })))); const took = performance.now() - began;
  t.diagnostic(`30 folders: ${Math.round(took)} ms, ${calls.length} programs`); assert.equal(dirs.filter(dir => places.get(dir)).length, 20); assert.ok(calls.length <= 70);
});

test("the changes, as Files counts them: new files with their lines, renames, conflicts, what is staged, odd names, a folder alone", async () => {
  const dir = repo(); put(dir, { "src/main.js": Array.from({ length: 12 }, (_, i) => `n${i}\n`).join("") }); commit(dir, { gone: "1\n2\n", old: "a\nb\nc\nd\n", kept: "k\n", bin: Buffer.from([1, 0, 2]), "both ways": "1\n", ".gitignore": "out\n" });
  await same(dir, "no changes");
  // What the menu of a pane said "+1 −2" of.
  writeFileSync(join(dir, "src/main.js"), readFileSync(join(dir, "src/main.js"), "utf8").replace("n3\n", "n33\n").replace("n7\n", "")); put(dir, { "src/added.js": "one\n" }); await same(dir, "2 files +2 −2");
  rmSync(join(dir, "gone")); git(dir, "mv", "old", "new name"); put(dir, { "new name": "a\nb\nc\nd\ne\n", bin: Buffer.from([1, 0, 3]), "x\ny": "1\n2", "-rf": "1\n", ":(top)z": "1\n", "out/o": "1\n", empty: "" }); git(dir, "rm", "-q", "--cached", "kept"); put(dir, { "both ways": "2\n" }); git(dir, "add", "both ways"); put(dir, { "both ways": "1\n" });
  const inner = join(dir, "inner"); mkdirSync(inner); git(inner, "init", "-q"); put(inner, { deep: "1\n" });
  await same(dir); await same(join(dir, "src"), "2 files +2 −2"); await same(join(dir, "out")); assert.equal((await R.readChanges(dir)).files, 12);
  symlinkSync(join(dir, "src"), join(TMP, "way")); await same(join(TMP, "way"), "2 files +2 −2");
  for (const how of [[], ["--object-format=sha256"]]) { const young = repo(...how); await same(young, "no changes"); put(young, { a: "1\n2\n", "d/b": "1\n" }); git(young, "add", "a"); await same(young, "2 files +3"); await same(join(young, "d"), "1 file +1"); }
  const fight = repo(); commit(fight, { f: "1\n" }); git(fight, "switch", "-qc", "x"); commit(fight, { f: "2\n" }); git(fight, "switch", "-q", "main"); commit(fight, { f: "3\n" }); assert.throws(() => git(fight, "merge", "x")); await same(fight);
  const many = repo(); put(many, Object.fromEntries(Array.from({ length: 450 }, (_, i) => [`f${i}`, "1\n"]))); await same(many, "450 files +400");
});
test("the changes with jj, as Files counts them", { skip: noJj }, async () => {
  for (const how of ["--colocate", "--no-colocate"]) {
    const dir = jjRepo(how); await same(dir, "no changes"); put(dir, { a: "1\n2\n", "lib/b": "x\ny\nz\n", gone: "1\n", ".gitignore": "out\n" }); await same(dir, "4 files +7"); jj(dir, "commit", "-m", "one");
    put(dir, { a: "1\n3\n4\n", "lib/-new\n\"x\"": "n\n", "out/o": "1\n" }); rmSync(join(dir, "gone")); renameSync(join(dir, "lib/b"), join(dir, "lib/é")); await same(dir, "4 files +3 −2"); await same(join(dir, "lib"), "2 files +1");
    const other = join(TMP, `count${how}`); jj(dir, "workspace", "add", "--name", "count", other); put(other, { c: "1\n" }); await same(other);
    jj(dir, "new", "root()", "-m", "l"); put(dir, { f: "1\n" }); jj(dir, "bookmark", "create", "l"); jj(dir, "new", "root()", "-m", "r"); put(dir, { f: "2\n" }); jj(dir, "bookmark", "create", "r"); jj(dir, "new", "l", "r"); await same(dir); assert.equal((await R.readChanges(dir)).files, 1); jj(dir, "new"); await same(dir); assert.equal((await R.readChanges(dir)).files, 1);
  }
});
test("twenty thousand files: the limit of Files, in its words", () => {
  const long = Array.from({ length: 20_050 }, (_, i) => `? d${i % 300}/f${i}\0`).join(""), began = performance.now(), { files, cut } = R.parseEntries(long); assert.ok(cut); assert.ok(performance.now() - began < 500);
  assert.equal(R.changesText({ files: files.size, plus: 0, minus: 0, cut }), "20000+ files"); assert.equal(R.changesText(null), ""); assert.equal(R.changesText({ files: 1, plus: 0, minus: 3, cut: false }), "1 file −3");
});
test("a git repository in a jj workspace is read as itself, by the menu and by Files, and jj isn't told", { skip: noJj }, async () => {
  for (const how of ["--colocate", "--no-colocate"]) {
    const dir = jjRepo(how), clone = join(dir, "vendor/lib"), source = repo(); put(dir, { a: "1\n" }); jj(dir, "commit", "-m", "one"); commit(source, { x: "1\n", "src/y": "1\n" });
    git(dir, "clone", "-q", source, clone); git(clone, "switch", "-qc", "mine"); git(clone, "worktree", "add", "-q", join(dir, "trees/side"), "-b", "side"); git(clone, "-c", "protocol.file.allow=always", "submodule", "add", "-q", source, "sub");
    const ops = () => jj(dir, "--ignore-working-copy", "op", "log", "--no-graph", "-T", 'id ++ "\n"'), before = ops();
    put(clone, { x: "2\n", "src/new": "1\n" }); put(join(dir, "trees/side"), { z: "1\n" });
    assert.deepEqual(await Promise.all([dir, join(dir, "vendor"), clone, join(clone, "src"), join(clone, "sub"), join(dir, "trees/side")].map(d => R.topOf(d, null))), [dir, dir, clone, clone, join(clone, "sub"), join(dir, "trees/side")]);
    assert.deepEqual(await R.readWhere(join(clone, "src")), where("git", "branch", "mine")); assert.deepEqual(await R.readWhere(join(dir, "trees/side")), where("git", "branch", "side", "side")); assert.equal((await R.readWhere(join(dir, "vendor"))).vcs, "jj");
    await same(clone, "4 files +6 −1"); await same(join(clone, "src"), "1 file +1"); await same(join(dir, "trees/side"), "1 file +1"); await same(join(clone, "sub"), "no changes"); assert.equal(ops(), before);
  }
  // The other way: a jj workspace in someone's git repository.
  const outer = repo(); commit(outer, { a: "1\n" }); const inner = join(outer, "in"); mkdirSync(inner); jj(inner, "git", "init", "--no-colocate"); assert.equal(await R.topOf(inner, null), inner); assert.equal((await R.readWhere(inner)).vcs, "jj");
});
// The last: jj is then missing on this computer, for ten minutes.
test("Windows: no sh, git where it puts itself, and no error", async () => {
  const dir = repo(); commit(dir, { a: "1\n" }); put(dir, { a: "2\n", b: "1\n" }); host.platform = "windows"; missing = new Set(["jj", "sh"]);
  assert.deepEqual(await R.readWhere(dir, null), where("git", "branch", "main")); await same(dir, "2 files +1 −1"); assert.ok(!calls.some(([cmd]) => cmd === "sh"));
  assert.equal(R.parseRevs("C:/w/fix\r\nC:/w/app/.git/worktrees/fix\r\n" + "a".repeat(40) + "\r\nrefs/heads/x\r\n").tree, "fix");
});
