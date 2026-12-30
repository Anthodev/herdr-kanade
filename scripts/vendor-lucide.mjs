#!/usr/bin/env node
// Copies the Lucide icons named in scripts/icons.txt into mods/kanade-core/icons/lucide/, on one
// line each, with kanade's own stroke (1.75), and their LICENSE beside them.
//
//   node scripts/vendor-lucide.mjs              downloads the pinned release and checks its hash
//   node scripts/vendor-lucide.mjs --from DIR   reads DIR/<name>.svg and DIR/LICENSE instead: an
//                                               earlier copy of the same release
//   node scripts/vendor-lucide.mjs --check      compares what is there with icons.txt, offline
//
// Nothing of the package runs, and a drawing with anything but shapes in it stops the copy.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "1.94.0";
const TARBALL = `https://registry.npmjs.org/lucide-static/-/lucide-static-${VERSION}.tgz`;
const INTEGRITY = "sha512-g/BZwgqPboPZwtf7CUJgHCK//zBBzVB4xbFRSBEgY6vad5fFY+YkgIWvRtsxQHnW8QM1WlAkrL/wD48xk8QmuQ==";
const STROKE = "1.75";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = "mods/kanade-core/icons/lucide";
const outDir = join(root, OUT);
const LICENSES = [`${OUT}/LICENSE`, "licenses/lucide-LICENSE"];
const NAME = /^[a-z0-9-]+$/;
const SHAPES = new Set(["svg", "g", "path", "circle", "ellipse", "line", "polygon", "polyline", "rect"]);
const ATTRIBUTES = new Set(["xmlns", "width", "height", "viewBox", "fill", "stroke", "stroke-width", "stroke-linecap",
  "stroke-linejoin", "d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "points"]);

/** Kanade's names, each with Lucide's. */
function wanted() {
  const names = new Map();
  for (const line of readFileSync(join(root, "scripts/icons.txt"), "utf8").split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [name, source = name] = line.split("=").map(part => part.trim());
    if (!NAME.test(name) || !NAME.test(source)) throw new Error(`icons.txt: "${line}" is no icon name`);
    if (names.has(name)) throw new Error(`icons.txt: ${name} is there twice`);
    names.set(name, source);
  }
  return names;
}

function drawn(text) {
  const flat = text.replace(/<!--[\s\S]*?-->/g, "").replace(/\sclass="[^"]*"/g, "").replace(/\s+/g, " ").replace(/\s*(\/?>)\s*/g, "$1").trim();
  return `${flat.replace(/ stroke-width="[^"]*"/, ` stroke-width="${STROKE}"`)}\n`;
}

/** Why a drawing is refused, or null. */
function problem(svg) {
  if (!/^<svg [^>]*>.*<\/svg>\n$/.test(svg)) return "not one <svg> on one line";
  if (/<[!?]|&/.test(svg)) return "a comment, a declaration or an entity";
  if (!svg.includes(` stroke-width="${STROKE}"`) || !svg.includes(' stroke="currentColor"')) return "not kanade's stroke";
  for (const [, tag, attributes] of svg.matchAll(/<([a-z]+)([^>]*)>/gi)) {
    if (!SHAPES.has(tag)) return `<${tag}>`;
    let rest = attributes;
    for (const [whole, name] of attributes.matchAll(/\s([\w:-]+)="[^"<>]*"/g)) {
      if (!ATTRIBUTES.has(name)) return `${name} on <${tag}>`;
      rest = rest.replace(whole, "");
    }
    if (!/^\/?$/.test(rest.trim())) return `text in <${tag}>`;
  }
  return null;
}

async function download(into) {
  const response = await fetch(TARBALL);
  if (!response.ok) throw new Error(`${TARBALL}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (`sha512-${createHash("sha512").update(bytes).digest("base64")}` !== INTEGRITY) throw new Error("the download isn't the pinned release");
  writeFileSync(join(into, "lucide.tgz"), bytes);
  execFileSync("tar", ["-xzf", join(into, "lucide.tgz"), "-C", into, "package/LICENSE", "package/icons"]);
  return { icons: join(into, "package/icons"), license: join(into, "package/LICENSE") };
}

function copy({ icons, license }) {
  const text = readFileSync(license, "utf8");
  if (!text.startsWith("ISC License")) throw new Error(`${license} isn't Lucide's`);
  const files = new Map();
  for (const [name, source] of wanted()) {
    const path = join(icons, `${source}.svg`);
    if (!existsSync(path)) throw new Error(`Lucide ${VERSION} has no ${source}`);
    const svg = drawn(readFileSync(path, "utf8")), why = problem(svg);
    if (why) throw new Error(`${source}.svg: ${why}`);
    files.set(`${name}.svg`, svg);
  }
  mkdirSync(outDir, { recursive: true });
  mkdirSync(join(root, "licenses"), { recursive: true });
  for (const file of readdirSync(outDir)) if (!files.has(file)) rmSync(join(outDir, file));
  for (const [file, svg] of files) writeFileSync(join(outDir, file), svg);
  for (const file of LICENSES) writeFileSync(join(root, file), text);
  console.log(`Lucide ${VERSION}: ${files.size} icons in ${OUT}`);
}

function check() {
  const names = wanted(), wrong = [], there = existsSync(outDir) ? readdirSync(outDir) : [];
  for (const name of names.keys()) {
    if (!there.includes(`${name}.svg`)) wrong.push(`${name}.svg is missing`);
    else { const why = problem(readFileSync(join(outDir, `${name}.svg`), "utf8")); if (why) wrong.push(`${name}.svg: ${why}`); }
  }
  for (const file of there) if (file !== "LICENSE" && !names.has(file.replace(/\.svg$/, ""))) wrong.push(`${file} isn't in icons.txt`);
  const texts = LICENSES.map(file => existsSync(join(root, file)) ? readFileSync(join(root, file), "utf8") : "");
  if (!texts[0].startsWith("ISC License") || texts[0] !== texts[1]) wrong.push(`${LICENSES.join(" and ")}: missing, or not the same`);
  for (const line of wrong) console.error(line);
  if (!wrong.length) console.log(`${OUT}: ${names.size} icons, as in icons.txt`);
  return !wrong.length;
}

const args = process.argv.slice(2), from = args.indexOf("--from");
try {
  if (args.includes("--check")) process.exitCode = check() ? 0 : 1;
  else if (from >= 0) copy({ icons: args[from + 1], license: join(args[from + 1], "LICENSE") });
  else {
    const tmp = mkdtempSync(join(tmpdir(), "kanade-lucide-"));
    try { copy(await download(tmp)); } finally { rmSync(tmp, { recursive: true, force: true }); }
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
