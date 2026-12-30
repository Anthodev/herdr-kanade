// What every mod of mods/ must be, and what their boundaries are: mods/README.md, held true.
//   KANADE_TYPES=<folder with Herdr's gpui-kit.d.ts> node --test tests/mods.test.mjs   checks the types too
//   A running bench has that file; it is found by itself when KANADE_BENCH names one.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url)), at = join(root, "mods"), read = path => readFileSync(join(root, path), "utf8");
const mods = readdirSync(at).filter(name => existsSync(join(at, name, "main.js"))), json = name => JSON.parse(read(`mods/${name}/mod.json`));
const lib = readdirSync(join(root, "lib")).filter(f => f.endsWith(".js"));
/** A mod's own code: neither the copies of lib/ nor what it says. */
const own = name => readdirSync(join(at, name)).filter(f => f.endsWith(".js") && !lib.includes(f) && f !== "self.js");
const code = path => read(path).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;])\/\/.*$/gm, "$1");

test("the seventeen mods are there, and none docks itself or takes another's links", () => {
  assert.deepEqual([...mods].sort(), ["core", "editor", "files", "go", "machine", "notes", "pane", "preview", "quick", "quota", "sessions", "settings", "side", "strip", "subagent", "toast", "update"].map(id => `kanade-${id}`));
  for (const name of mods) { const about = json(name); assert.equal(about.place, "none", name); assert.ok(about.title, name); assert.equal(about.link_handlers, undefined, name); }
});
test("each main.js opens with its contract", () => {
  for (const name of mods) { const text = read(`mods/${name}/main.js`); assert.ok(text.startsWith(`// ${name}: `), name); for (const word of ["Commands", "Writes", "Reads", "Files"]) assert.match(text.split("\nimport ")[0], new RegExp(`^// ${word}\\b`, "m"), `${name}: ${word}`); }
});
test("a mod imports Herdr, lib/ and itself, and writes no key but kanade's", () => {
  for (const name of mods) for (const file of own(name)) {
    const text = code(`mods/${name}/${file}`).replace('"#00000000"', "");
    for (const [, from] of text.matchAll(/\bfrom\s+["']([^"']+)["']/g)) assert.ok(from.startsWith("./") ? existsSync(join(at, name, from)) : ["herdr", "gpui-kit", "gpui-base", "fs/promises", "buffer"].includes(from), `${name}/${file}: ${from}`);
    for (const [, key] of text.matchAll(/setShared\(\s*["'`]([^"'`]*)/g)) assert.match(key, /^kanade\./, `${name}/${file}`);
    assert.doesNotMatch(text, /["'`]#[0-9a-f]{6}(?:[0-9a-f]{2})?["'`]/i, `${name}/${file}: a colour of its own`);
    // The theme is a field of the layout: this would only cover it.
    assert.doesNotMatch(text, /["'`]app\.theme["'`]/, `${name}/${file}`);
  }
});
test("mods/README.md speaks of every mod", () => { const text = read("mods/README.md"); for (const name of mods) assert.ok(text.includes(`\`${name}\``), name); });
test("the shortcuts are for this layout alone, and call a command that is there", () => {
  const keys = JSON.parse(read("keys.json")); assert.deepEqual(Object.keys(keys), ["layout:herdr-kanade"]);
  for (const action of Object.values(keys["layout:herdr-kanade"])) {
    const [mod, command] = action.split("."); assert.ok(mods.includes(mod), action);
    const text = read(`mods/${mod}/main.js`); assert.ok(text.includes(`"*"`) || new RegExp(`["\\s]${command}["]?:`).test(text), action);
  }
});
test("the two weights of Geist are shipped, with their licence", () => {
  for (const file of ["Geist-Medium.ttf", "Geist-SemiBold.ttf"]) assert.equal(readFileSync(join(at, "kanade-core/fonts", file)).readUInt32BE(0), 0x00010000, file);
  assert.equal(read("mods/kanade-core/fonts/OFL.txt"), read("licenses/geist-OFL.txt")); assert.match(read("licenses/geist-OFL.txt"), /The Geist Project Authors[\s\S]*Version 1\.1/);
});

const types = [process.env.KANADE_TYPES, process.env.KANADE_BENCH && `/var/tmp/kanade-bench.${process.env.KANADE_BENCH}/home/.config/herdr-app/mods/kanade-core`, join(root, "lib")].find(dir => dir && existsSync(join(dir, "gpui-kit.d.ts")));
const tsc = spawnSync("tsc", ["--version"]).status === 0;
test("the types agree", { skip: !types ? "no gpui-kit.d.ts: start a bench with the mods in it" : !tsc && "no tsc" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "kanade-types-"));
  try {
    // Check each mod as shipped. Adding all of lib/ to it would mask missing type imports.
    for (const name of [...mods, "lib"]) {
      const to = join(dir, name); mkdirSync(to);
      cpSync(name === "lib" ? join(root, "lib") : join(at, name), to, { recursive: true, filter: path => statSync(path).isDirectory() || path.endsWith(".js") });
      copyFileSync(join(root, "lib/jsconfig.json"), join(to, "jsconfig.json")); copyFileSync(join(types, "gpui-kit.d.ts"), join(to, "gpui-kit.d.ts"));
      try { execFileSync("tsc", ["-p", join(to, "jsconfig.json")], { encoding: "utf8", stdio: "pipe" }); } catch (e) { assert.fail(`${name}\n${e.stdout}`); }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
