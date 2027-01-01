import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const helper = fileURLToPath(new URL("../mods/kanade-editor/html-preview.py", import.meta.url));
const python = execFileSync("python3", ["-I", "-c", "import sys; print(sys.executable)"], { encoding: "utf8" }).trim();
const name = "page é #$?.HtM";
const machine = "fixture; false";

// The only commands in PATH are python3 and this fake hc. Map a remote-only
// path into the fixture; execute the actual reader, with its original argv.
const hc = `#!/usr/bin/env python3
import os, sys
assert sys.argv[1:10] == ["exec", "--on", "fixture; false", "--timeout", "6", "--", "python3", "-I", "-c"]
assert sys.argv[11].startswith("/.worktrees/site/")
sys.argv[11] = os.environ["HOME"] + sys.argv[11]
os.execv(sys.executable, sys.argv[7:])
`;

function fixture(t) {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), "kanade-browser-")));
  // Hidden ancestors of the project are not part of the browser route.
  const root = join(temp, ".worktrees", "site"), docs = join(root, "docs"), page = join(docs, name);
  const options = { cwd: temp, env: { HOME: temp, PATH: temp, LANG: "C.UTF-8" } };
  const servers = [];
  t.after(async () => {
    for (const child of servers) {
      if (child.exitCode === null && !child.signalCode) {
        const closed = once(child, "exit");
        child.kill();
        await closed;
      }
    }
    rmSync(temp, { recursive: true, force: true });
  });
  symlinkSync(python, join(temp, "python3"));
  writeFileSync(join(temp, "hc"), hc, { mode: 0o700 });
  mkdirSync(docs, { recursive: true });
  writeFileSync(page, "<script src='../app.js'></script>");
  writeFileSync(join(root, "app.js"), "alert(1)");
  writeFileSync(join(docs, "a.css"), "body{}");

  async function serve(...args) {
    const child = spawn(python, [helper, "serve", ...args], options);
    servers.push(child);
    let output = "";
    for await (const chunk of child.stdout) {
      output += chunk;
      if (output.includes("\n")) break;
    }
    assert.match(output, /^http:\/\/127\.0\.0\.1:\d+\/[^\s?]+\?__herdr_preview=[A-Za-z0-9_-]{32}\n$/);
    return new URL(output);
  }
  return { temp, root, docs, page, options, serve };
}

function get(url, path = url.pathname + url.search, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: url.hostname, port: url.port, path, headers, agent: false }, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.setTimeout(3000, () => req.destroy(new Error("Preview timed out")));
    req.end();
  });
}

for (const remote of [false, true]) {
  test(`HTML browser: only the chosen page may cross a hidden directory (${remote ? "fake remote" : "local"})`, async t => {
    const { root, docs, serve } = fixture(t);
    const dir = join(docs, ".reports", "latest"), page = join(dir, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(page, "selected");
    writeFileSync(join(dir, "other.html"), "private");
    writeFileSync(join(dir, "data.js"), "private");
    const url = remote ? await serve("/.worktrees/site/docs/.reports/latest/" + name, machine, "/.worktrees/site")
      : await serve(page, "", root);
    assert.equal(url.pathname, "/docs/.reports/latest/" + encodeURIComponent(name));
    assert.equal((await get(url)).body, "selected");
    assert.equal((await get(url, url.pathname)).status, 404);
    assert.equal((await get(url, "/app.js" + url.search)).body, "alert(1)");
    for (const path of ["other.html", "data.js", "%64ata.js", "%2e%2e/latest/data.js"]) {
      assert.equal((await get(url, "/docs/.reports/latest/" + path + url.search)).status, 404, path);
    }
    rmSync(page);
    symlinkSync("other.html", page);
    assert.equal((await get(url)).status, 404);
  });

  test(`HTML browser: saved page, project assets and boundaries (${remote ? "fake remote" : "local"})`, async t => {
    const { root, page, serve } = fixture(t);
    const url = remote ? await serve("/.worktrees/site/docs/" + name, machine, "/.worktrees/site") : await serve(page, "", root);
    assert.equal(url.pathname, "/docs/" + encodeURIComponent(name));
    const { status, headers, body } = await get(url);
    assert.equal(status, 200);
    assert.equal(headers["content-type"], "text/html");
    assert.equal(headers["cache-control"], "no-store");
    assert.equal(headers["referrer-policy"], "no-referrer");
    assert.equal(body, "<script src='../app.js'></script>");
    const [cookie] = headers["set-cookie"];
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    const auth = { Cookie: cookie.split(";")[0] };
    assert.equal((await get(url, "/app.js?version=1", auth)).body, "alert(1)");
    assert.equal((await get(url, "/docs/a.css", auth)).headers["content-type"], "text/css");
    mkdirSync(join(root, "config"));
    mkdirSync(join(root, "assets"));
    for (const path of ["tokens.css", "config/style.css", "assets/content.json"]) {
      const content = path.endsWith(".json") ? '{"title":"hello"}' : ":root{--accent:red}";
      writeFileSync(join(root, path), content);
      const asset = await get(url, "/" + path, auth);
      assert.equal(asset.status, 200, path);
      assert.equal(asset.headers["content-type"], path.endsWith(".json") ? "application/json" : "text/css");
      assert.equal(asset.body, content);
    }
    writeFileSync(page, "after save");
    assert.equal((await get(url, url.pathname, auth)).body, "after save");

    assert.equal((await get(url, url.pathname)).status, 404);
    assert.equal((await get(url, url.pathname + "?__herdr_preview=wrong")).status, 404);
    for (const bad of [{ Host: "other.example" }, { Origin: "https://other.example" }, { "Sec-Fetch-Site": "same-site" }]) {
      assert.equal((await get(url, undefined, bad)).status, 404);
    }
    for (const path of [".env", ".hidden.js", "secrets.js", "apiKey.js", "credentials.json", "other.html", "id_rsa", "notes.txt",
      "config.js", "tokens.js", "config/secrets.css", "content.json", "assets/.hidden.json", "assets/credentials.json",
      "assets/config.json", "assets/access-token.json", "assets/service-account.json", "assets/clientSecret.json"]) {
      writeFileSync(join(root, path), "private");
      assert.equal((await get(url, "/" + path, auth)).status, 404, path);
    }
    writeFileSync(join(root, "data:text,style.js"), "script");
    assert.match((await get(url, "/data:text,style.js", auth)).headers["content-type"], /javascript/);
    mkdirSync(join(root, ".git"));
    writeFileSync(join(root, ".git", "file.js"), "private");
    const outside = join(root, "..", "outside.js");
    writeFileSync(outside, "outside");
    symlinkSync("..", join(root, "link"));
    symlinkSync(".hidden.js", join(root, "alias.js"));
    linkSync(outside, join(root, "hard.js"));
    writeFileSync(join(root, "big.js"), "");
    truncateSync(join(root, "big.js"), 8 * 1024 * 1024);
    for (const path of ["/", "/%2Egit/file.js", "/%2e%2e/outside.js", "/docs/%2Fapp.js", "/docs%5Capp.js",
      "/link/outside.js", "/alias.js", "/hard.js", "/big.js", "/%00.js", "/%FF.js"]) {
      assert.equal((await get(url, path, auth)).status, 404, path);
    }
  });
}

test("HTML browser: reject bad input or inaccessible files before returning a URL", t => {
  const { root, docs, page, options } = fixture(t);
  const hidden = join(docs, ".hidden.html"), alias = root + "-alias";
  writeFileSync(hidden, "private");
  symlinkSync(root, alias);
  const traversal = root + "/docs/..";
  for (const args of [["relative.html", ""], [join(docs, "a.css"), ""], [page, "", "/"], [page, "", docs + "-other"],
    [hidden, "", root], [join(alias, "docs", name), "", alias], [traversal + "/docs/" + name, "", traversal],
    [join(docs, "absent.html"), ""], [page, machine, root], [page, "--on"]]) {
    const result = spawnSync(python, [helper, "serve", ...args], { ...options, timeout: 5000 });
    assert.equal(result.status, 1, String(result.stderr));
    assert.equal(String(result.stdout), "");
  }
});

test("HTML browser: launcher returns before the server, no repo uses the parent, idle server exits", async t => {
  const { temp, docs, options } = fixture(t);
  const copy = join(temp, "launcher.py"), page = join(docs, "index.HTML");
  writeFileSync(page, "plain");
  // Exercise the real detached launch with a short lifetime, not a production test hook.
  const source = readFileSync(helper, "utf8");
  assert.match(source, /IDLE = 15 \* 60/);
  writeFileSync(copy, source.replace("IDLE = 15 * 60", "IDLE = 1") + "\nopen('stopped', 'x').close()\n");
  const url = new URL(execFileSync(python, [copy, "browser", page, ""], { ...options, timeout: 5000, encoding: "utf8" }).trim());
  assert.equal(url.pathname, "/index.HTML");
  assert.equal((await get(url)).body, "plain");
  assert.equal((await get(url, "/a.css" + url.search)).body, "body{}");
  assert.equal((await get(url, "/app.js" + url.search)).status, 404);
  const done = () => existsSync(join(temp, "stopped"));
  for (let i = 0; i < 80 && !done(); i++) await wait(50);
  assert.ok(done(), "idle server did not exit");
});
