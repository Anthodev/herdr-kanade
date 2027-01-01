// kanade and kumi live side by side in one Herdr: neither a name, a key nor a folder in common.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const files = ["mods", "layouts", "themes", "lib"].flatMap(dir => readdirSync(join(root, dir), { recursive: true }).map(file => `${dir}/${file}`)).concat("keys.json", "link.sh").filter(file => /\.(js|mjs|json|sh)$/.test(file));
/** Without its comments: where a piece of code comes from is said there. */
const code = file => { const text = readFileSync(join(root, file), "utf8"); return file.endsWith(".sh") ? text.replace(/^\s*#.*$/gm, "") : file.endsWith(".json") ? text : text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;{}),])\/\/.*$/gm, "$1"); };

test("the word is nowhere in what runs, but where other people's mods are told apart", () => {
  assert.ok(files.length > 100);
  for (const file of files) {
    const text = code(file).replace(/"cloned_from"\s*:\s*(?:\{[^}]*\}|"[^"]*")/g, "");
    // Its mods only work in its layout: they aren't offered in the right column.
    if (basename(file) === "found.js") { assert.equal(text.match(/kumi/gi)?.length, 1); assert.ok(text.includes("/^(?:kanade|kumi)-/")); } else assert.doesNotMatch(text, /kumi/i, file);
  }
});
test("nothing on disk but in kanade/, layouts/herdr-kanade.json and themes/kanade-*", () => {
  const text = code("mods/kanade-core/install.js"); for (const [, path] of text.matchAll(/`\$\{home\}\/([^`]*)`/g)) assert.match(path, /^(?:kanade\/|layouts\/\$\{LAYOUT\}|themes\/\$\{name\}|mods\/kanade-core\/)/, path);
  assert.match(text, /THEMES = \["kanade-mocha", "kanade-dark", "kanade-mocha-glass", "kanade-dark-glass"\]/);
});
