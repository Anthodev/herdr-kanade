// The types of kanade-update with its folder update/, which tests/mods.test.mjs doesn't copy: strict for what was written here,
// null and untyped parameters let through in the updater, which comes from a mod checked that way.
//   KANADE_TYPES=<folder with Herdr's gpui-kit.d.ts>, or a running bench named by KANADE_BENCH
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const types = [process.env.KANADE_TYPES, process.env.KANADE_BENCH && `/var/tmp/kanade-bench.${process.env.KANADE_BENCH}/home/.config/herdr-app/mods/kanade-core`, join(root, "lib")].find(dir => dir && existsSync(join(dir, "gpui-kit.d.ts")));
const tsc = spawnSync("tsc", ["--version"]).status === 0;

test("the types agree, update/ included", { skip: !types ? "no gpui-kit.d.ts: start a bench with the mods in it" : !tsc && "no tsc" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "kanade-update-types-"));
  try {
    cpSync(join(root, "mods/kanade-update"), dir, { recursive: true });
    cpSync(join(types, "gpui-kit.d.ts"), join(dir, "gpui-kit.d.ts"));
    const config = JSON.parse(readFileSync(join(root, "lib/jsconfig.json"), "utf8"));
    const check = (include, more = {}) => { writeFileSync(join(dir, "jsconfig.json"), JSON.stringify({ compilerOptions: { ...config.compilerOptions, ...more }, include: [...include, "gpui-kit.d.ts"] })); const run = spawnSync("tsc", ["-p", join(dir, "jsconfig.json")], { encoding: "utf8" }); assert.equal(run.status, 0, run.stdout); };
    check(["*.js"]);
    for (const file of readdirSync(join(dir, "update")).filter(f => f.endsWith(".js"))) writeFileSync(join(dir, "update", file), readFileSync(join(dir, "update", file), "utf8").replace(/^\/\/ @ts-nocheck.*\n/, ""));
    check(["*.js", "update/*.js"], { strictNullChecks: false, noImplicitAny: false });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
