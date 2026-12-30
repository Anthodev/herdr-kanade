import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import {
  INSTALL, MANIFEST, blobId, ignoreRules, installProblems, isIgnored, main, manifestText, modFiles, parseManifest,
} from "../scripts/sync-install.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "kanade sync-install "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ["mods/kanade-update"]) mkdirSync(join(root, dir), { recursive: true });
  const write = (path, text) => writeFileSync(join(root, path), text);
  write("VERSION", "9.9.9\n");
  write("keys.json", '{ "layout:herdr-kanade": { "alt-shift-k": "kanade-update.check" } }\n');
  const lines = [];
  const out = { log: line => lines.push(line), error: line => lines.push(line) };
  return {
    root,
    install: join(root, INSTALL),
    lines,
    write(path, text) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      write(path, text);
    },
    run(...argv) {
      lines.length = 0;
      return main(argv, root, out);
    },
  };
}

const files = dir => readdirSync(dir, { recursive: true }).filter(path => !lstatSync(join(dir, path)).isDirectory()).sort();

test("--check names each missing, stale and unknown file, and a sync leaves exactly the generated ones", t => {
  const f = fixture(t);
  assert.equal(f.run("--check"), 1);
  assert.deepEqual(f.lines, [
    ...["VERSION", "keys.json", "manifest.txt"].map(path => `missing: ${INSTALL}/${path}`),
    `${INSTALL} is stale: run node scripts/sync-install.mjs`,
  ]);

  assert.equal(f.run(), 0);
  assert.deepEqual(files(f.install), ["VERSION", "keys.json", "manifest.txt"]);
  assert.equal(f.lines.at(-1), `wrote ${MANIFEST}`, "the manifest is written last");
  for (const path of ["VERSION", "keys.json"]) {
    assert.deepEqual(readFileSync(join(f.install, path)), readFileSync(join(f.root, path)), path);
  }
  assert.equal(f.run("--check"), 0);
  assert.deepEqual(f.lines, [`${INSTALL}: up to date`]);
  assert.equal(f.run(), 0);
  assert.deepEqual(f.lines, [`${INSTALL}: up to date`]);

  f.write(`${INSTALL}/keys.json`, "edited");
  f.write("VERSION", "10.0.0\n");
  f.write(`${INSTALL}/themes/old.json`, "{}");
  mkdirSync(join(f.install, "extra", "deep"), { recursive: true });
  f.write(`${INSTALL}/extra/deep/notes.txt`, "x");
  assert.deepEqual(installProblems(f.root), [
    `stale: ${INSTALL}/VERSION`,
    `stale: ${INSTALL}/keys.json`,
    `stale: ${MANIFEST}`,
    `stale: ${INSTALL}/extra/deep/notes.txt (not generated)`,
    `stale: ${INSTALL}/themes/old.json (not generated)`,
  ]);
  assert.equal(f.run("--check"), 1);
  assert.equal(f.lines.at(-1), `${INSTALL} is stale: run node scripts/sync-install.mjs`);

  // A link where a file belongs: a copy may not keep it, and a sync must not write through it.
  rmSync(join(f.install, "keys.json"));
  symlinkSync(join(f.root, "keys.json"), join(f.install, "keys.json"));
  const keys = readFileSync(join(f.root, "keys.json"), "utf8");
  assert.equal(f.run(), 0);
  assert.equal(readFileSync(join(f.root, "keys.json"), "utf8"), keys);
  assert.ok(lstatSync(join(f.install, "keys.json")).isFile());
  assert.equal(existsSync(join(f.install, "extra")), false);
  assert.deepEqual(files(f.install), ["VERSION", "keys.json", "manifest.txt"]);
  assert.equal(f.run("--check"), 0);
});

const ID = /^[0-9a-f]{64}$/;

test("the manifest lists every mod file but itself, the ignored ones and other mods, and goes stale with them", t => {
  const f = fixture(t);
  f.write(".gitignore", "gpui-kit.d.ts\n");
  f.write("mods/kanade-update/main.js", "export default 1;\n");
  f.write("mods/kanade-update/gpui-kit.d.ts", "// Herdr's\n");
  f.write("mods/kanade-pane/integrations/hook.sh", "#!/bin/sh\n");
  chmodSync(join(f.root, "mods/kanade-pane/integrations/hook.sh"), 0o755);
  f.write("mods/other/main.js", "not Kanade's\n");
  assert.equal(f.run(), 0);
  const manifest = readFileSync(join(f.root, MANIFEST), "utf8");
  const listed = parseManifest(manifest);
  assert.deepEqual([...listed.keys()], [
    "mods/kanade-pane/integrations/hook.sh",
    ...["VERSION", "keys.json"].map(path => `${INSTALL}/${path}`),
    "mods/kanade-update/main.js",
  ]);
  assert.deepEqual(listed.get("mods/kanade-pane/integrations/hook.sh"), { mode: "100755", id: blobId(Buffer.from("#!/bin/sh\n")) });
  assert.deepEqual(listed.get(`${INSTALL}/keys.json`), { mode: "100644", id: blobId(readFileSync(join(f.root, "keys.json"))) });
  assert.equal(manifestText(listed), manifest);

  f.write("mods/kanade-update/main.js", "export default 2;\n");
  assert.equal(f.run("--check"), 1);
  assert.deepEqual(f.lines, [`stale: ${MANIFEST}`, `${INSTALL} is stale: run node scripts/sync-install.mjs`]);
  f.write("keys.json", "{}\n");
  assert.equal(f.run("--check"), 1);
  assert.deepEqual(f.lines.slice(0, 2), [`stale: ${INSTALL}/keys.json`, `stale: ${MANIFEST}`]);
  assert.equal(f.run(), 0);
  assert.deepEqual(f.lines, [`wrote ${INSTALL}/keys.json`, `wrote ${MANIFEST}`]);
  assert.equal(f.run("--check"), 0);

  // install/ holds data: an executable there is rewritten as a plain file, as the manifest records it.
  chmodSync(join(f.install, "VERSION"), 0o755);
  assert.equal(f.run("--check"), 1);
  assert.equal(f.lines[0], `stale: ${INSTALL}/VERSION`);
  assert.equal(f.run(), 0);
  assert.equal(lstatSync(join(f.install, "VERSION")).mode & 0o111, 0);
  assert.equal(f.run("--check"), 0);
});

test("a link or a nested .gitignore under a mod stops the sync and the check", t => {
  const f = fixture(t);
  f.write("mods/kanade-update/main.js", "export default 1;\n");
  symlinkSync("main.js", join(f.root, "mods/kanade-update/alias.js"));
  assert.equal(f.run(), 1);
  assert.deepEqual(f.lines, ["mods/kanade-update/alias.js: a symbolic link; the manifest records regular files only"]);
  assert.equal(existsSync(f.install), false);
  assert.equal(f.run("--check"), 1);
  assert.match(f.lines.join("\n"), /alias\.js: a symbolic link/);
  rmSync(join(f.root, "mods/kanade-update/alias.js"));
  f.write("mods/kanade-update/.gitignore", "*.log\n");
  assert.equal(f.run(), 1);
  assert.match(f.lines.join("\n"), /^mods\/kanade-update\/\.gitignore: only the root \.gitignore is read/);
});

test(".gitignore patterns follow git's rules", () => {
  const ignored = (text, path, isDir = false) => isIgnored(ignoreRules(text), path, isDir);
  assert.equal(ignored("gpui-kit.d.ts\n", "mods/kanade-update/gpui-kit.d.ts"), true, "a name matches at any depth");
  assert.equal(ignored("gpui-kit.d.ts\n", "mods/kanade-update/gpui-kit.d.tsx"), false);
  assert.equal(ignored("docs/prototypes\n", "mods/docs/prototypes", true), false, "a slash ties a pattern to the root");
  assert.equal(ignored("/mods/kanade-x\n", "mods/kanade-x", true), true);
  assert.equal(ignored("*.js\n", "mods/kanade-x/main.js"), true);
  assert.equal(ignored("mods/*.js\n", "mods/kanade-x/main.js"), false, "`*` stays in one folder");
  assert.equal(ignored("mods/**/main.js\n", "mods/main.js"), true);
  assert.equal(ignored("mods/**/main.js\n", "mods/kanade-x/a/main.js"), true);
  assert.equal(ignored("**/cache\n", "mods/kanade-x/cache", true), true);
  assert.equal(ignored("mods/**\n", "mods/kanade-x", true), true);
  assert.equal(ignored("cache/\n", "mods/kanade-x/cache", false), false, "a trailing slash matches folders only");
  assert.equal(ignored("cache/\n", "mods/kanade-x/cache", true), true);
  assert.equal(ignored("*.sw[op]\n", "mods/kanade-x/.main.js.swp"), true);
  assert.equal(ignored("*.sw[!op]\n", "mods/kanade-x/.main.js.swp"), false);
  assert.equal(ignored("?.js\n", "mods/kanade-x/a.js"), true);
  assert.equal(ignored("*.d.ts\n!keep.d.ts\n", "mods/kanade-x/keep.d.ts"), false, "the last match wins");
  assert.equal(ignored("# a comment\n\\#x\n", "mods/#x"), true);
  assert.equal(ignored("a.js  \n", "mods/a.js"), true, "trailing spaces are cut");
  assert.equal(ignored("a.js\\ \n", "mods/a.js "), true, "unless escaped");
  assert.equal(ignored("a.js\r\n", "mods/a.js"), true);
  assert.throws(() => ignoreRules("[[:alpha:]].js\n"), /not supported/);
  assert.throws(() => ignoreRules("[ab.js\n"), /never closed/);

  const f = mkdtempSync(join(tmpdir(), "kanade ignore "));
  try {
    for (const path of ["mods/kanade-x/keep.js", "mods/kanade-x/cache/a.js", "mods/kanade-x/b.log"]) {
      mkdirSync(dirname(join(f, path)), { recursive: true });
      writeFileSync(join(f, path), path);
    }
    writeFileSync(join(f, ".gitignore"), "cache/\n*.log\n!cache/a.js\n");
    assert.deepEqual([...modFiles(f).keys()], ["mods/kanade-x/keep.js"], "an ignored folder's files stay out");
  } finally {
    rmSync(f, { recursive: true, force: true });
  }
});

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

test("the manifest is what `git ls-files -s` says of a SHA-256 repository, the stage left out", t => {
  const f = fixture(t);
  const git = (...args) => execFileSync("git", args, { cwd: f.root, env: GIT_ENV, encoding: "utf8" });
  try {
    git("init", "-q", "--object-format=sha256");
  } catch (e) {
    t.skip(`no git with SHA-256 repositories: ${e.message}`);
    return;
  }
  f.write(".gitignore", "gpui-kit.d.ts\n");
  // Byte order, as git's index: '-' < '/' < 'A' < 'a'.
  for (const path of ["mods/kanade-a/Z.js", "mods/kanade-a/a.js", "mods/kanade-a-b/x.js", "mods/kanade-a/sub dir/é.txt",
    "mods/kanade-a/gpui-kit.d.ts", "mods/kanade-update/main.js", "mods/other/x.js"]) f.write(path, `${path}\n`);
  writeFileSync(join(f.root, "mods/kanade-a/font.bin"), Buffer.from([0, 1, 2, 255, 0, 10, 13]));
  writeFileSync(join(f.root, "mods/kanade-a/empty"), "");
  f.write("mods/kanade-a/run.sh", "#!/bin/sh\nexit 0\n");
  chmodSync(join(f.root, "mods/kanade-a/run.sh"), 0o744);
  assert.equal(f.run(), 0);
  git("add", "-A");
  const indexed = git("-c", "core.quotePath=false", "ls-files", "-s", "--", "mods/kanade-*", `:!:${MANIFEST}`)
    .replace(/^(\d{6}) ([0-9a-f]+) [0-3]\t/gm, "$1 $2 ");
  assert.equal(readFileSync(join(f.root, MANIFEST), "utf8"), indexed);
  assert.match(indexed, /^100755 [0-9a-f]{64} mods\/kanade-a\/run\.sh$/m);
  for (const line of indexed.trim().split("\n")) assert.match(line.split(" ")[1], ID);
});

test("a malformed manifest is refused", () => {
  const id = "a".repeat(64);
  assert.deepEqual(parseManifest(""), new Map());
  assert.deepEqual([...parseManifest(`100644 ${id} mods/kanade-a/a b.js\n`)], [["mods/kanade-a/a b.js", { mode: "100644", id }]]);
  assert.throws(() => parseManifest(`100644 ${id} a`), /no newline/);
  assert.throws(() => parseManifest(`100664 ${id} a\n`), /:1: not/);
  assert.throws(() => parseManifest(`100644 ${id.slice(1)} a\n`), /:1: not/);
  assert.throws(() => parseManifest(`100644 ${id} a\n100755 ${id} a\n`), /:2: a is listed twice/);
});

test("bad input is refused before anything is written", t => {
  const f = fixture(t);
  assert.equal(f.run("--force"), 2);
  assert.deepEqual(f.lines, ["usage: node scripts/sync-install.mjs [--check]"]);
  rmSync(join(f.root, "VERSION"));
  assert.equal(f.run(), 1);
  assert.match(f.lines.join("\n"), /VERSION/);
  assert.equal(existsSync(f.install), false);

  const g = fixture(t);
  const outside = mkdtempSync(join(tmpdir(), "kanade outside "));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  symlinkSync(outside, g.install);
  assert.equal(g.run("--check"), 1);
  assert.ok(g.lines.includes(`stale: ${INSTALL} (not a directory)`));
  assert.equal(g.run(), 1);
  assert.match(g.lines.join("\n"), /not a directory; remove it, then run again/);
  assert.deepEqual(readdirSync(outside), []);

  const h = fixture(t);
  mkdirSync(h.install);
  mkdirSync(join(h.root, "themes"));
  h.write("themes/kanade-dark.json", "{}\n");
  symlinkSync(join(h.root, "themes"), join(h.install, "themes"));
  assert.ok(installProblems(h.root).includes(`stale: ${INSTALL}/themes (not generated)`));
  assert.equal(h.run(), 0);
  assert.equal(existsSync(join(h.install, "themes")), false);
  assert.deepEqual(readdirSync(join(h.root, "themes")), ["kanade-dark.json"], "what the link led to stays");
  assert.equal(h.run("--check"), 0);
});
