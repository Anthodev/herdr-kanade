import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const WORKFLOW = fileURLToPath(new URL("../.github/workflows/release.yml", import.meta.url));
const EXTENSION = "integrations/kanade-context.js";
const PACKED = `herdr-kanade/${EXTENSION}`;
const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t",
  GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t",
  GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
};

/**
 * release.yml's packaging step, exercised as written: the `parts` it archives from the candidate commit and the
 * `for required in ...` loop it checks the archive listing against. A stand-in tree holding every path either list
 * names is committed and archived with `git archive` exactly as the workflow packs it (uncompressed here: the
 * listing is the same), so dropping the optional Pi extension from `parts` empties the archive of it, and dropping
 * it from the required list lets an archive without it pass. Shipping the file installs nothing: no installer or
 * updater path is taken, the extension is linked by hand (README.md, "Optional Pi extension").
 */
test("the release archive ships the Pi extension and refuses an archive without it", t => {
  const workflow = readFileSync(WORKFLOW, "utf8");

  const partsAt = workflow.match(/parts=\(([^)]*)\)/);
  assert.ok(partsAt, "release.yml packs an explicit parts list");
  const parts = partsAt[1].split(/\s+/).filter(Boolean);
  assert.ok(parts.includes(EXTENSION), `release.yml must pack ${EXTENSION} (parts: ${parts.join(" ")})`);

  const requiredAt = workflow.match(/for required in ([\s\S]*?); do/);
  assert.ok(requiredAt, "release.yml requires an explicit listing");
  const required = requiredAt[1].split(/\s+/).filter(token => token && token !== "\\");
  assert.ok(required.includes(PACKED), `release.yml must require ${PACKED} in the archive listing`);

  const lines = workflow.split("\n");
  const loopAt = lines.findIndex(line => line.includes("for required in"));
  const loopEnd = lines.findIndex((line, i) => i > loopAt && line.trim() === "done");
  assert.ok(loopAt >= 0 && loopEnd > loopAt, "release.yml guards the listing with a for-required loop");
  const guard = lines.slice(loopAt, loopEnd + 1).join("\n");
  const runGuard = listing => spawnSync("bash", ["-c", `listing="$LISTING"\n${guard}`],
    { encoding: "utf8", env: { ...process.env, LISTING: listing } });

  const work = mkdtempSync(join(tmpdir(), "kanade release-packaging "));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const repo = join(work, "repo");
  mkdirSync(repo, { recursive: true });
  const write = path => {
    const target = join(repo, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, "x\n");
  };
  for (const path of required) {
    assert.ok(path.startsWith("herdr-kanade/"), `required entry ${path} is under the archive top folder`);
    write(path.slice("herdr-kanade/".length));
  }
  for (const part of parts) {
    if (existsSync(join(repo, part))) continue;
    // A part no required entry covers (CHANGELOG.md, the licenses/ folder): a file if it reads as one, else a folder.
    if (part === "LICENSE" || part === "VERSION" || basename(part).includes(".")) write(part);
    else write(join(part, "placeholder.txt"));
  }

  const git = (...args) => execFileSync("git", args, { cwd: repo, env: GIT_ENV, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  git("add", ".");
  git("commit", "-qm", "fixture");

  const archive = join(work, "candidate.tar");
  writeFileSync(archive, execFileSync("git",
    ["archive", "--format=tar", "--prefix=herdr-kanade/", "HEAD", "--", ...parts],
    { cwd: repo, env: GIT_ENV, maxBuffer: 16 * 1024 * 1024 }));
  const listing = execFileSync("tar", ["-tf", archive], { encoding: "utf8" });
  assert.ok(listing.split("\n").includes(PACKED), `the archive packed from parts holds ${PACKED}:\n${listing}`);

  const accepted = runGuard(listing);
  assert.equal(accepted.status, 0, `the guard accepts the packed archive: ${accepted.stderr}${accepted.stdout}`);

  const without = `${listing.split("\n").filter(line => line !== PACKED).join("\n")}\n`;
  const refused = runGuard(without);
  assert.equal(refused.status, 1, "the guard refuses an archive missing the extension");
  assert.match(refused.stderr, new RegExp(`The archive misses ${PACKED.replace(/\//g, "\\/")}\\.`));
});
