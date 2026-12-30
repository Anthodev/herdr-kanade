// link.sh, only ever in a home made for the test.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = realpathSync(fileURLToPath(new URL("..", import.meta.url))), LAYOUT = "layouts/herdr-kanade.json", LAST = "kanade/managed/herdr-kanade.last.json", base = readFileSync(join(root, LAYOUT), "utf8");
const mods = readdirSync(join(root, "mods")).filter(name => name.startsWith("kanade-"));

function home(t, files = {}) {
  const dir = mkdtempSync(join(tmpdir(), "kanade link ")), at = join(dir, "herdr-app"); mkdirSync(at); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const h = {
    at: rel => join(at, rel), put(rel, text) { mkdirSync(dirname(join(at, rel)), { recursive: true }); writeFileSync(join(at, rel), text); }, link(rel, to) { mkdirSync(dirname(join(at, rel)), { recursive: true }); symlinkSync(to, join(at, rel)); },
    read: rel => readFileSync(join(at, rel), "utf8"), has: rel => { try { lstatSync(join(at, rel)); return true; } catch { return false; } },
    // HOME too: a mistake would land in the test's folder.
    run(...args) { const r = spawnSync("sh", [join(root, "link.sh"), ...args], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir, HERDR_APP_HOME: at } }); assert.equal(r.status, 0, r.stderr); return r; },
    runWithPath(path, ...args) { return spawnSync("sh", [join(root, "link.sh"), ...args], { encoding: "utf8", env: { PATH: path, HOME: dir, HERDR_APP_HOME: at } }); },
    all() { const out = {}, walk = rel => { for (const name of readdirSync(join(at, rel))) { const path = rel ? `${rel}/${name}` : name, s = lstatSync(join(at, path)); if (s.isSymbolicLink()) out[path] = `-> ${readlinkSync(join(at, path))}`; else if (s.isDirectory()) walk(path); else out[path] = readFileSync(join(at, path), "utf8"); } }; walk(""); return out; },
  };
  for (const [rel, text] of Object.entries(files)) h.put(rel, text);
  return h;
}
const backups = h => Object.entries(h.all()).filter(([path]) => path.startsWith("kanade/backups/")).map(([, text]) => text);
// A stub command beside the fake Herdr home, first on PATH for one run.
function stub(h, name, body) { const bin = h.at(`../bin-${name}`); mkdirSync(bin, { recursive: true }); const path = join(bin, name); writeFileSync(path, body); chmodSync(path, 0o755); return bin; }
const realBin = name => spawnSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).stdout.trim();

test("links the mods and the themes, copies the layout; again, nothing changes", t => {
  const h = home(t, { "keys.json": "{}", "shared.json": "{}" }), { stderr } = h.run(); assert.equal(stderr, "");
  for (const name of mods) assert.equal(readlinkSync(h.at(`mods/${name}`)), join(root, "mods", name));
  assert.equal(readlinkSync(h.at("themes/kanade-dark.json")), join(root, "themes/kanade-dark.json")); assert.ok(lstatSync(h.at(LAYOUT)).isFile()); assert.equal(h.read(LAYOUT), base);
  assert.equal(h.has("mods/README.md"), false);
  const before = h.all(); assert.doesNotMatch(h.run().stdout, /linked|copied/); assert.deepEqual(h.all(), before);
});
test("leaves alone what isn't kanade's, and says so", t => {
  const h = home(t, { "themes/kanade-dark.json": "mine", [LAYOUT]: "mine", "mods/kanade-side/main.js": "mine" }); h.link("mods/kanade-go", "/elsewhere/kanade-go");
  const { stderr } = h.run(); for (const name of ["themes/kanade-dark.json", LAYOUT, "mods/kanade-side", "mods/kanade-go"]) assert.ok(stderr.includes(`left alone: ${name}`), name);
  assert.equal(h.read("themes/kanade-dark.json"), "mine"); assert.equal(h.read("mods/kanade-side/main.js"), "mine"); assert.equal(h.read(LAYOUT), "mine"); assert.equal(readlinkSync(h.at("mods/kanade-go")), "/elsewhere/kanade-go");
});
test("no layout without its mods", t => { const h = home(t); h.link("mods/kanade-go", "/elsewhere/kanade-go"); assert.match(h.run().stderr, /a mod is missing/); assert.equal(h.has(LAYOUT), false); });
test("a layout kanade-core keeps is left to it; an old link gives way to a file", t => {
  const kept = home(t, { [LAYOUT]: "as chosen", [LAST]: "as chosen" }); assert.equal(kept.run().stderr, ""); assert.equal(kept.read(LAYOUT), "as chosen");
  const old = home(t); old.link(LAYOUT, join(root, LAYOUT)); old.run(); assert.ok(lstatSync(old.at(LAYOUT)).isFile()); assert.equal(old.read(LAYOUT), base); assert.equal(backups(old).length, 1);
});
test("a folder of Herdr's that is a link isn't followed", t => { const h = home(t), out = h.at("../out"); mkdirSync(out); h.link("mods", out); assert.match(h.run().stderr, /mods\/ \(/); assert.deepEqual(readdirSync(out), []); h.run("--uninstall"); });
test("--uninstall skips a linked layouts folder even when the layout matches", t => {
  const h = home(t, { "../out/herdr-kanade.json": base, "../out/.state/herdr-kanade.json": "outside" });
  h.link("layouts", "../out"); h.link("mods/kanade-core", join(root, "mods/kanade-core"));
  const { stderr } = h.run("--uninstall");
  assert.equal(h.read("../out/herdr-kanade.json"), base); assert.equal(h.read("../out/.state/herdr-kanade.json"), "outside");
  assert.deepEqual(h.all(), { layouts: "-> ../out" }); assert.match(stderr, /left alone: layouts\//);
});
test("--uninstall removes the local layout but skips a linked state folder", t => {
  const h = home(t, { [LAYOUT]: base, "../out/herdr-kanade.json": "outside" });
  h.link("layouts/.state", "../../out");
  const { stderr } = h.run("--uninstall");
  assert.equal(h.read("../out/herdr-kanade.json"), "outside");
  assert.deepEqual(h.all(), { "layouts/.state": "-> ../../out" }); assert.match(stderr, /left alone: layouts\/\.state\//);
});
test("--uninstall takes away what is kanade's, and that alone", t => {
  const other = { "keys.json": "{}", "shared.json": "{}", "layouts/mine.json": "{}", "themes/mine.json": "{}", "mods/mine/main.js": "x", "kanade/notes/notes.json": "[]", "layouts/.state/mine.json": "{}" };
  const h = home(t, other); h.run(); h.put(LAYOUT, "as chosen"); h.put(LAST, "as chosen"); h.put("kanade/managed/themes.json", "{}"); h.put("layouts/.state/herdr-kanade.json", "{}");
  assert.equal(h.run("--uninstall").stderr, ""); assert.deepEqual(h.all(), other); assert.deepEqual(h.run("--uninstall").stderr, "");
});
test("--uninstall keeps an edited layout in backups/, and what it can't tell is its own", t => {
  const h = home(t); h.run(); h.put(LAST, "as chosen"); h.put(LAYOUT, "edited"); h.run("--uninstall"); assert.equal(h.has(LAYOUT), false); assert.deepEqual(backups(h), ["edited"]);
  const foreign = home(t, { [LAYOUT]: "mine", "layouts/.state/herdr-kanade.json": "mine", "themes/kanade-dark.json": "mine", "mods/kanade-side/main.js": "mine" }), before = foreign.all(); assert.match(foreign.run("--uninstall").stderr, /left alone/); assert.deepEqual(foreign.all(), before);
  const copy = home(t, { [LAYOUT]: base, "themes/kanade-dark.json": readFileSync(join(root, "themes/kanade-dark.json"), "utf8") }); copy.run("--uninstall"); assert.deepEqual(copy.all(), {});
});
test("a failed copy on --uninstall keeps the edited layout and reports failure", t => {
  const h = home(t); h.run(); h.put(LAST, "as chosen"); h.put(LAYOUT, "edited"); h.put("layouts/.state/herdr-kanade.json", "{}");
  const bin = stub(h, "cp", "#!/bin/sh\n: > \"$2\"\nexit 1\n");
  const r = h.runWithPath(`${bin}:${process.env.PATH}`, "--uninstall");
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`); assert.equal(h.read(LAYOUT), "edited"); assert.equal(h.read("layouts/.state/herdr-kanade.json"), "{}");
  assert.deepEqual(backups(h), []); assert.doesNotMatch(`${r.stdout}\n${r.stderr}`, /kept a copy|removed layouts\/herdr-kanade\.json/);
});
test("a failed copy on install keeps the old layout link and reports failure", t => {
  const h = home(t); h.link(LAYOUT, join(root, LAYOUT)); const real = realBin("cp"); assert.match(real, /^\/[A-Za-z0-9\/_.-]+$/);
  const bin = stub(h, "cp", `#!/bin/sh\ncase $2 in */kanade/backups/*) : > "$2"; exit 1;; esac\nexec ${real} "$@"\n`);
  const r = h.runWithPath(`${bin}:${process.env.PATH}`);
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`); assert.equal(readlinkSync(h.at(LAYOUT)), join(root, LAYOUT));
  assert.deepEqual(backups(h), []); assert.doesNotMatch(`${r.stdout}\n${r.stderr}`, /kept a copy|copied layouts\/herdr-kanade\.json/);
});
test("a failed readlink on install keeps the old layout link and reports failure", t => {
  const h = home(t); h.link(LAYOUT, join(root, "mods")); const real = realBin("readlink"); assert.match(real, /^\/[A-Za-z0-9\/_.-]+$/);
  const count = h.at("../bin-readlink/count");
  const bin = stub(h, "readlink", `#!/bin/sh\nn=0; [ -f "${count}" ] && n=$(cat "${count}"); n=$((n + 1)); printf %s "$n" > "${count}"\n[ "$n" = 1 ] || exit 1\nexec ${real} "$@"\n`);
  const r = h.runWithPath(`${bin}:${process.env.PATH}`);
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`); assert.equal(readlinkSync(h.at(LAYOUT)), join(root, "mods"));
  assert.deepEqual(backups(h), []); assert.doesNotMatch(`${r.stdout}\n${r.stderr}`, /kept a copy|copied layouts\/herdr-kanade\.json/);
});
test("no Herdr, or a word it doesn't know: nothing is done", t => {
  const h = home(t); for (const [args, to] of [[["--wrong"], h.at(".")], [[], h.at("nowhere")]]) assert.notEqual(spawnSync("sh", [join(root, "link.sh"), ...args], { env: { PATH: process.env.PATH, HOME: h.at("."), HERDR_APP_HOME: to } }).status, 0);
  assert.deepEqual(h.all(), {}); assert.ok(!existsSync(h.at("nowhere")));
});
