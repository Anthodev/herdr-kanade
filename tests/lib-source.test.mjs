// What must stay true of lib/ as files: the copies, the keys, the colours, the icons.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { importsOf, syncMod, typeImportsOf } from "../scripts/sync-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url)), lib = join(root, "lib"), files = readdirSync(lib).filter(f => f.endsWith(".js"));
const code = file => readFileSync(join(lib, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;])\/\/.*$/gm, "$1");

test("no colour of its own, and nothing of kumi but where it comes from", () => {
  for (const file of files) { assert.doesNotMatch(code(file).replace('"#00000000"', ""), /["'`]#[0-9a-f]{3,8}["'`]/i, file); assert.doesNotMatch(code(file), /kumi/i, file); }
});
test("every shared key written is kanade's", () => {
  for (const file of files) for (const [, key] of code(file).matchAll(/setShared\(\s*(["'`][^"'`]*["'`]|\w+)/g)) assert.ok(/^["'`]kanade\.|^(KEY|WKEY|ASK|SHOW|FONTS|MOD_ICONS|newsKey)$/.test(key), `${file}: ${key}`);
  assert.match(code("quota-hidden.js"), /\bWKEY = "kanade\.side\.hiddenQuotaWindows"/);
  for (const file of files) for (const [, value] of code(file).matchAll(/export const (?:KEY|SHOW|FONTS|HISTORY_KEY|KEY = "[^"]*", ASK) = "([^"]*)"/g)) assert.match(value, /^kanade\./, file);
});
test("lib/ imports only itself and Herdr", () => { for (const file of files) { for (const other of importsOf(readFileSync(join(lib, file), "utf8"))) assert.ok(files.includes(other), `${file} → ${other}`); for (const [, name] of code(file).matchAll(/from "([^."][^"]*)"/g)) assert.ok(["herdr", "gpui-kit", "gpui-base"].includes(name), `${file} → ${name}`); } });
test("both themes give every role, and the text can be read", async () => {
  const { contrast } = await import("../lib/color.js");
  for (const name of ["mocha", "dark"]) {
    const { ansi, colors: c } = JSON.parse(readFileSync(join(root, `themes/kanade-${name}.json`), "utf8"));
    assert.equal(ansi.length, 16); for (const role of ["tint", "popover_hover", "working", "accent"]) assert.match(c[role], /^#[0-9a-f]{6}$/);
    for (const [ink, ground] of [["muted", "chrome"], ["dim", "chrome"], ["dim", "selected"], ["dim", "hover"], ["dim", "popover"], ["muted", "raised"], ["muted", "popover_hover"], ["foreground", "tint"], ["dim", "tint"], ["dim", "background"]]) assert.ok(contrast(c[ink], c[ground]) >= 4.5, `${name}: ${ink} on ${ground} ${contrast(c[ink], c[ground]).toFixed(2)}`);
  }
});
test("every icon named in lib/ is shipped", () => {
  const icons = new Set(readdirSync(join(root, "mods/kanade-core/icons/lucide")).map(f => f.replace(/\.svg$/, "")));
  const named = [...code("icon.js").matchAll(/: "([a-z0-9-]+)"/g), ...code("mods.js").matchAll(/icon: "([a-z0-9-]+)"/g), ...code("options.js").matchAll(/(?:one|yes)\("[^"]*", "([a-z0-9-]+)"/g)].map(m => m[1]);
  assert.ok(named.length > 80); for (const name of named) assert.ok(icons.has(name), name);
  execFileSync(process.execPath, [join(root, "scripts/vendor-lucide.mjs"), "--check"], { stdio: "pipe" });
});
test("sync-lib copies what is imported and what that imports, says what is stale, takes away what isn't needed", () => {
  const dir = mkdtempSync(join(tmpdir(), "kanade-sync-")), mod = join(dir, "kanade-x"), o = { lib, licenses: join(root, "licenses") };
  try {
    mkdirSync(mod); writeFileSync(join(mod, "main.js"), 'import { bar } from "./bar.js";\nimport { MOD } from "./self.js";\nimport { names } from "./names.js";\n// import "./kids.js"\n');
    assert.ok(syncMod(mod, { ...o, check: true }).includes("missing bar.js")); assert.equal(existsSync(join(mod, "bar.js")), false, "--check writes nothing");
    syncMod(mod, o); for (const file of ["bar.js", "motion.js", "sizes.js", "licenses/herdr-powertools-NOTICE"]) assert.ok(existsSync(join(mod, file)), file); assert.equal(existsSync(join(mod, "kids.js")), false);
    assert.match(readFileSync(join(mod, "self.js"), "utf8"), /MOD = "kanade-x"/); assert.deepEqual(syncMod(mod, { ...o, check: true }), []);
    writeFileSync(join(mod, "bar.js"), "edited"); assert.deepEqual(syncMod(mod, { ...o, check: true }), ["stale bar.js"]);
    writeFileSync(join(mod, "main.js"), "export default 1;\n"); syncMod(mod, o); assert.deepEqual(readdirSync(mod).filter(f => f.endsWith(".js")), ["main.js"]);
    writeFileSync(join(mod, "main.js"), 'import "./nowhere.js";\n'); assert.throws(() => syncMod(mod, o), /nowhere/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("typeImportsOf sees braced JSDoc types only: no prose, examples, string types, or commented-out JSDoc; importsOf stays runtime-only", () => {
  const src = [
    'import "./runtime.js";',
    '/** @type {import("./fields.js").Fields} */ export const a = null;',
    '/** @param {{ nav: import("./nav.js").Nav }} o */ export function b(o) {}',
    '/**\n * @returns {import("./float.js").Floats}\n */ export function c() {}',
    '/** @typedef {object} T @property {import("./row.js").RowSpec} r */',
    '/** @satisfies {import("./theme.js").Palette} */ export const d = null;',
    '// /** @type {import("./kids.js").Kid} */ export const e = null;',
    '/* @type {import("./kids.js").Kid} */ export const f = null;',
    '/* import("./kids.js") */',
    '/** see import("./kids.js") for an example */ export const g = 1;',
    '/** @example import("./kids.js") */ export const h = 1;',
    '/** @param {string} s, as in import("./kids.js") */ export function i(s) {}',
    '/** @type {"import(\'./kids.js\')"} */ export const j = "";',
  ].join("\n");
  assert.deepEqual(importsOf(src), ["runtime.js"]);
  assert.deepEqual(typeImportsOf(src), ["fields.js", "nav.js", "float.js", "row.js", "theme.js"]);
});
test("sync-lib copies what a type names, and what that names by type (nav.js -> fields.js), and takes away a copy only an inactive comment named", () => {
  const dir = mkdtempSync(join(tmpdir(), "kanade-sync-")), mod = join(dir, "kanade-x"), o = { lib, licenses: join(root, "licenses") };
  try {
    mkdirSync(mod);
    writeFileSync(join(mod, "main.js"), '/** @type {import("./nav.js").Nav} */ export const n = null;\n// import "./kids.js"\n/** @example import("./kids.js") */\n/* @type {import("./kids.js").Kid} */\n');
    writeFileSync(join(mod, "kids.js"), "export const k = 1;\n");
    syncMod(mod, o);
    for (const file of ["nav.js", "fields.js", "float.js", "color.js", "keys.js", "theme.js"]) assert.ok(existsSync(join(mod, file)), file);
    assert.equal(existsSync(join(mod, "kids.js")), false, "kids.js: only inactive comments named it");
    assert.deepEqual(syncMod(mod, { ...o, check: true }), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("sync-lib brings the licences of what it copies, and never takes one away", () => {
  const dir = mkdtempSync(join(tmpdir(), "kanade-sync-")), mod = join(dir, "kanade-x"), o = { lib, licenses: join(root, "licenses") }, ROUNDUP = ["herdr-roundup-LICENSE", "herdr-roundup-THIRD_PARTY_NOTICES.md"], there = () => readdirSync(join(mod, "licenses")).sort();
  try {
    // For its own code, as kanade-files: no repo.js.
    mkdirSync(join(mod, "licenses"), { recursive: true }); writeFileSync(join(mod, "main.js"), "export default 1;\n"); for (const file of ROUNDUP) writeFileSync(join(mod, "licenses", file), "mine");
    assert.deepEqual(syncMod(mod, { ...o, check: true }), []); syncMod(mod, o); assert.deepEqual(there(), ROUNDUP); assert.equal(readFileSync(join(mod, "licenses", ROUNDUP[0]), "utf8"), "mine");
    rmSync(join(mod, "licenses"), { recursive: true }); writeFileSync(join(mod, "main.js"), 'import "./repo.js";\nimport "./names.js";\n'); syncMod(mod, o); assert.equal(there().length, 4); for (const file of ROUNDUP) assert.equal(readFileSync(join(mod, "licenses", file), "utf8"), readFileSync(join(root, "licenses", file), "utf8"));
    writeFileSync(join(mod, "main.js"), "export default 1;\n"); syncMod(mod, o); assert.equal(existsSync(join(mod, "repo.js")), false); assert.equal(there().length, 4); assert.deepEqual(syncMod(mod, { ...o, check: true }), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("the mods of mods/ have the copies of lib/ they need", () => { execFileSync(process.execPath, [join(root, "scripts/sync-lib.mjs"), "--check"], { stdio: "pipe" }); });
