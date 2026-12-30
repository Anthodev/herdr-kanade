#!/usr/bin/env node
// Copies lib/ into the mods that import it: Herdr loads a mod from its own folder only. lib/ is the one source,
// a copy is never edited.
//
//   node scripts/sync-lib.mjs                    every mod of mods/ (dev/gallery.sh makes its own copies, in /tmp)
//   node scripts/sync-lib.mjs --mod kanade-side  one, by its name or its folder; can be repeated
//   node scripts/sync-lib.mjs --check            changes nothing; exit 1 when a copy is stale, missing or not needed any more
//
// A mod gets the files it imports as "./name.js", the files its JSDoc types name that way (tsc must find those too),
// and those they import or name, plus self.js, which says its name. A file of the mod with the name of a file of
// lib/ is that copy: choose another name for your own.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HEAD = "// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.\n";
const SELF = "self.js";
/** What must travel with a file that isn't ours. Never taken away: the mod may carry the same for code of its own. */
const LICENSES = { "names.js": ["herdr-powertools-LICENSE", "herdr-powertools-NOTICE"], "open.js": ["herdr-roundup-LICENSE", "herdr-roundup-THIRD_PARTY_NOTICES.md"], "repo.js": ["herdr-roundup-LICENSE", "herdr-roundup-THIRD_PARTY_NOTICES.md"], "sessions.js": ["herdr-LICENSE", "herdr-NOTICE"] };

/** The "./x.js" a source imports, exports from, or loads later. Comments don't count. */
export function importsOf(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  return [...new Set([...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']\.\/([\w.-]+\.js)["']/g)].map(m => m[1]))];
}

/** Tags whose {...} is a type. Only there does import("./x.js") name a module; @example, @see and friends do not. */
const TYPE_TAGS = new Set(["param", "arg", "argument", "type", "typedef", "property", "prop", "returns", "return", "template", "satisfies", "enum"]);

/** The "./x.js" files named only in JSDoc types, inside a type tag's braces. */
export function typeImportsOf(source) {
  const found = new Set(), type = /\bimport\s*\(\s*["']\.\/([\w.-]+\.js)["']\s*\)/y;
  /** Past the {...} at i, adding every import("./x.js") in it; a string inside is text, not a module. */
  const braced = (text, i) => {
    let depth = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '"' || ch === "'" || ch === "`") { i++; while (i < text.length && text[i] !== ch) i += text[i] === "\\" ? 2 : 1; i++; continue; }
      if (ch === "{") depth++;
      else if (ch === "}") { depth--; i++; if (!depth) return i; continue; }
      else if (depth) { type.lastIndex = i; const m = type.exec(text); if (m) { found.add(m[1]); i = type.lastIndex; continue; } }
      i++;
    }
    return i;
  };
  for (const comment of source.matchAll(/\/\*[\s\S]*?\*\//g)) {
    if (!comment[0].startsWith("/**")) continue;
    const before = source.slice(source.lastIndexOf("\n", comment.index) + 1, comment.index).replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, "");
    if (before.includes("//")) continue; // commented out on its line: tsc never sees it
    const text = comment[0];
    let at = text.indexOf("@");
    while (at >= 0) {
      const tag = /^@([A-Za-z]+)/.exec(text.slice(at))?.[1];
      let i = at + 1 + (tag?.length ?? 0);
      if (!tag || !TYPE_TAGS.has(tag)) { at = text.indexOf("@", i); continue; }
      while (i < text.length && /[\s*]/.test(text[i])) i++;
      if (text[i] !== "{") { type.lastIndex = i; const m = type.exec(text); if (m) { found.add(m[1]); i = type.lastIndex; } at = text.indexOf("@", i); continue; }
      at = text.indexOf("@", braced(text, i));
    }
  }
  return [...found];
}

const read = path => existsSync(path) ? readFileSync(path, "utf8") : null;
const scripts = dir => readdirSync(dir).filter(file => file.endsWith(".js"));

/** What a mod's folder must hold from lib/: file → text. */
export function wanted(mod, lib, licenses) {
  const shared = new Set(scripts(lib)), files = new Map(), queue = [];
  const need = (file, from) => {
    if (file === SELF) files.set(file, `${HEAD}export const MOD = "${basename(mod)}";\n`);
    else if (shared.has(file)) { if (!files.has(file)) { files.set(file, HEAD + readFileSync(join(lib, file), "utf8")); queue.push(file); } }
    else if (!existsSync(join(mod, file))) throw new Error(`${join(basename(mod), from)} imports ./${file}, which is neither there nor in lib/`);
  };
  const refsOf = source => [...importsOf(source), ...typeImportsOf(source)];
  for (const file of scripts(mod)) if (!shared.has(file) && file !== SELF) for (const other of refsOf(readFileSync(join(mod, file), "utf8"))) need(other, file);
  while (queue.length) { const file = queue.shift(); for (const other of refsOf(readFileSync(join(lib, file), "utf8"))) need(other, file); }
  for (const [file, texts] of Object.entries(LICENSES)) if (files.has(file)) for (const text of texts) files.set(`licenses/${text}`, readFileSync(join(licenses, text), "utf8"));
  return files;
}

/** Brings one mod up to date, or says what isn't. Returns the changes, "stale x.js" and so on. */
export function syncMod(mod, { lib, licenses, check = false }) {
  const files = wanted(mod, lib, licenses), changes = [];
  for (const [file, text] of files) {
    const now = read(join(mod, file));
    if (now === text) continue;
    changes.push(`${now === null ? "missing" : "stale"} ${file}`);
    if (!check) { mkdirSync(dirname(join(mod, file)), { recursive: true }); writeFileSync(join(mod, file), text); }
  }
  for (const file of [...scripts(lib), SELF]) {
    if (files.has(file) || read(join(mod, file)) === null) continue;
    changes.push(`unused ${file}`);
    if (!check) rmSync(join(mod, file));
  }
  return changes;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const isMod = dir => existsSync(join(dir, "main.js"));

/** The mods that use lib/. */
export function modsIn(base) {
  const dir = join(base, "mods");
  return existsSync(dir) ? readdirSync(dir).map(name => join(dir, name)).filter(isMod) : [];
}

function main(args) {
  const check = args.includes("--check"), named = args.flatMap((arg, i) => arg === "--mod" ? [args[i + 1] ?? ""] : []);
  const all = modsIn(root), mods = named.length ? named.map(name => all.find(dir => basename(dir) === name) ?? resolve(name)) : all;
  let stale = 0, copies = 0;
  for (const mod of mods) {
    if (!isMod(mod)) throw new Error(`${mod} has no main.js`);
    const changes = syncMod(mod, { lib: join(root, "lib"), licenses: join(root, "licenses"), check });
    copies++;
    if (changes.length) { stale++; console.log(`${basename(mod)}: ${changes.join(", ")}`); }
  }
  console.log(check ? stale ? `${stale} of ${copies} mods to sync: node scripts/sync-lib.mjs` : `${copies} mods up to date with lib/` : `${copies} mods, ${stale} changed`);
  return check && stale ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }
}
