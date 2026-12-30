import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import {
  InvalidChecksums, InvalidManifest, LISTING_LIMITS, MANIFEST_PATH, UnsafeArchive, blobHeader, comparePaths, isBlobId,
  isModPath, parseManifest, parseSha256sum, parseTarListing, serializeManifest, validateTarListing,
} from "../mods/kanade-update/update/blob.js";

const ID_A = "a".repeat(64);
const ID_B = "b".repeat(64);
const HASH = "e".repeat(64);
const blobId = content => createHash("sha256").update(blobHeader(Buffer.byteLength(content))).update(content).digest("hex");

test("the blob header makes git's SHA-256 blob ids", () => {
  assert.equal(blobHeader(0), "blob 0\0");
  assert.equal(blobHeader(12), "blob 12\0");
  // `git hash-object` in a SHA-256 repository.
  assert.equal(blobId(""), "473a0f4c3be8a93681a267e3b1e9a7dcda1185436fe141f7749120a303721813");
  assert.equal(blobId("a"), "eb337bcee2061c5313c9a1392116b6c76039e9e30d71467ae359b36277e17dc7");
  for (const size of [-1, 1.5, Number.NaN, "12", null, 2 ** 53]) assert.throws(() => blobHeader(size), RangeError, String(size));
});

test("blob ids are 64 lower-case hex characters", () => {
  assert.ok(isBlobId(ID_A));
  for (const id of ["a".repeat(40), "a".repeat(63), "a".repeat(65), "A".repeat(64), "g".repeat(64), null, 1]) {
    assert.equal(isBlobId(id), false, String(id));
  }
});

test("mod paths stay under mods/kanade-*/ without traversal", () => {
  for (const path of ["mods/kanade-update/main.js", "mods/kanade-files/fonts/Geist-Italic.ttf", "mods/kanade-x/a b.js", "mods/kanade-x/é.js"]) {
    assert.ok(isModPath(path), path);
  }
  const refused = [
    "README.md", "mods/kanade-update", "mods/other/main.js", "mods/kanade-/main.js", "/mods/kanade-update/main.js",
    "mods/kanade-update/../../.bashrc", "mods/kanade-update/./main.js", "mods/kanade-update//main.js", "mods/kanade-update/main.js/",
    "mods/kanade-update/a\\b.js", "mods/kanade-update/a\nb.js", "mods/kanade-update/a\tb.js", "mods/kanade-update/a\u0085b.js", "", null,
  ];
  for (const path of refused) assert.equal(isModPath(path), false, JSON.stringify(path));
});

test("paths sort in code point order, as git sorts its bytes", () => {
  const sorted = ["mods/kanade-a/b", "mods/kanade-a.js/c", "mods/kanade-a/b.js", "mods/kanade-a/b/c", "mods/kanade-a/￿", "mods/kanade-a/😀"]
    .sort(comparePaths);
  assert.deepEqual(sorted, ["mods/kanade-a.js/c", "mods/kanade-a/b", "mods/kanade-a/b.js", "mods/kanade-a/b/c", "mods/kanade-a/￿", "mods/kanade-a/😀"]);
  assert.equal(comparePaths("x", "x"), 0);
});

test("a manifest parses to path → mode and id, and serializes back sorted", () => {
  const text = [
    `100644 ${ID_A} mods/kanade-update/main.js`,
    `100755 ${ID_B} mods/kanade-pane/integrations/agent-integrations.sh`,
    `100644 ${ID_B} mods/kanade-x/with space.js`,
  ].join("\n");
  const entries = parseManifest(`${text}\n`);
  assert.deepEqual([...entries], [
    ["mods/kanade-update/main.js", { mode: "100644", id: ID_A }],
    ["mods/kanade-pane/integrations/agent-integrations.sh", { mode: "100755", id: ID_B }],
    ["mods/kanade-x/with space.js", { mode: "100644", id: ID_B }],
  ]);
  assert.deepEqual(parseManifest(text), entries);
  const serialized = serializeManifest(entries);
  assert.equal(serialized, [
    `100755 ${ID_B} mods/kanade-pane/integrations/agent-integrations.sh\n`,
    `100644 ${ID_A} mods/kanade-update/main.js\n`,
    `100644 ${ID_B} mods/kanade-x/with space.js\n`,
  ].join(""));
  assert.deepEqual(parseManifest(serialized), entries);
});

test("a bad manifest is refused", () => {
  const line = (mode, id, path) => `${mode} ${id} ${path}\n`;
  const cases = [
    ["empty", ""], ["blank line", `${line("100644", ID_A, "mods/kanade-x/a")}\n`], ["not text", null],
    ["symlink", line("120000", ID_A, "mods/kanade-x/a")], ["submodule", line("160000", ID_A, "mods/kanade-x/a")],
    ["group-writable mode", line("100664", ID_A, "mods/kanade-x/a")], ["sha1 id", line("100644", "a".repeat(40), "mods/kanade-x/a")],
    ["upper-case id", line("100644", "A".repeat(64), "mods/kanade-x/a")], ["stage column", `100644 ${ID_A} 0\tmods/kanade-x/a\n`],
    ["tab separated", `100644\t${ID_A}\tmods/kanade-x/a\n`], ["CRLF", `100644 ${ID_A} mods/kanade-x/a\r\n`],
    ["outside mods", line("100644", ID_A, "README.md")], ["other mod prefix", line("100644", ID_A, "mods/herdr-x/a")],
    ["traversal", line("100644", ID_A, "mods/kanade-x/../../a")], ["absolute", line("100644", ID_A, "/mods/kanade-x/a")],
    ["the manifest itself", line("100644", ID_A, MANIFEST_PATH)],
    ["duplicate", line("100644", ID_A, "mods/kanade-x/a") + line("100644", ID_B, "mods/kanade-x/a")],
  ];
  for (const [label, text] of cases) assert.throws(() => parseManifest(text), InvalidManifest, label);
  assert.throws(() => serializeManifest(new Map([["README.md", { mode: "100644", id: ID_A }]])), InvalidManifest);
  assert.throws(() => serializeManifest(new Map()), InvalidManifest);
});

test("sha256sum output parses in order, escaped names included", () => {
  const text = [
    `${HASH}  mods/kanade-x/a.js`,
    `${HASH} *mods/kanade-x/binary.ttf`,
    `${HASH}  -`,
    `${HASH}  mods/kanade-x/sp ace.js`,
    `\\${HASH}  mods/kanade-x/back\\\\slash`,
    `\\${HASH}  mods/kanade-x/new\\nline`,
    `\\${HASH}  mods/kanade-x/car\\rret`,
  ].join("\n");
  assert.deepEqual(parseSha256sum(`${text}\n`).map(entry => entry.path), [
    "mods/kanade-x/a.js", "mods/kanade-x/binary.ttf", "-", "mods/kanade-x/sp ace.js", "mods/kanade-x/back\\slash",
    "mods/kanade-x/new\nline", "mods/kanade-x/car\rret",
  ]);
  assert.ok(parseSha256sum(text).every(entry => entry.hash === HASH));
  assert.deepEqual(parseSha256sum(""), []);
});

test("unreadable sha256sum output is refused", () => {
  const cases = [
    `${"e".repeat(63)}  a`, `${"E".repeat(64)}  a`, `${HASH} a`, `${HASH}  `, `${HASH}\ta`, `\\${HASH}  a\\tb`,
    `\\${HASH}  a\\`, "sha256sum: a: No such file or directory", `SHA256 (a) = ${HASH}`, null,
  ];
  for (const text of cases) assert.throws(() => parseSha256sum(text), InvalidChecksums, JSON.stringify(text));
});

const GNU = [
  "drwxrwxr-x root/root         0 2026-12-18 08:47 herdr-kanade/",
  "-rw-rw-r-- root/root      1675 2026-12-18 08:47 herdr-kanade/README.md",
  "drwxrwxr-x root/root         0 2026-12-18 08:47 herdr-kanade/mods/",
  "drwxrwxr-x root/root         0 2026-12-18 08:47 herdr-kanade/mods/kanade-update/",
  "-rw-rw-r-- root/root     46559 2026-12-18 08:47 herdr-kanade/mods/kanade-update/main.js",
  "-rwxrwxr-x root/root      4567 2026-12-18 08:47 herdr-kanade/mods/kanade-pane/integrations/claude-statusline.sh",
  "-rw-rw-r-- 0/0              12 2026-12-18 08:47:09 herdr-kanade/mods/kanade-x/sp ace.js",
];
const gnu = (type, name, size = "0") => `${type}rw-r--r-- root/root ${size} 2026-12-18 08:47 ${name}`;

test("a GNU tar listing of the release validates", () => {
  const entries = parseTarListing(`${GNU.join("\n")}\n`);
  assert.deepEqual(entries[1], { type: "-", size: 1675, name: "herdr-kanade/README.md" });
  assert.deepEqual(validateTarListing(entries), {
    files: ["README.md", "mods/kanade-pane/integrations/claude-statusline.sh", "mods/kanade-update/main.js", "mods/kanade-x/sp ace.js"],
    dirs: ["mods", "mods/kanade-update"],
    bytes: 1675 + 46559 + 4567 + 12,
  });
});

test("a bsdtar listing (LC_ALL=C) validates", () => {
  const listing = [
    "drwxrwxr-x  0 root   root        0 Dec 18 08:47 herdr-kanade/",
    "-rw-rw-r--  0 root   root     1675 Dec 18 08:47 herdr-kanade/README.md",
    "-rwxrwxr-x+ 0 runner staff    4567 Dec  8  2025 herdr-kanade/mods/kanade-x/run.sh",
    "-rw-rw-r--  0 0      0          12 18 Dec 08:47 herdr-kanade/mods/kanade-x/day-first.js",
  ].join("\n");
  assert.deepEqual(validateTarListing(parseTarListing(listing)), {
    files: ["README.md", "mods/kanade-x/day-first.js", "mods/kanade-x/run.sh"], dirs: [], bytes: 1675 + 4567 + 12,
  });
});

test("links, devices and other special entries are refused", () => {
  const lines = [
    gnu("l", "herdr-kanade/mods/kanade-x/link.js -> f.js"),
    gnu("l", "herdr-kanade/mods/kanade-x/escape -> /etc/passwd"),
    gnu("h", "herdr-kanade/mods/kanade-x/hard.js link to herdr-kanade/mods/kanade-x/f.js"),
    gnu("p", "herdr-kanade/mods/kanade-x/fifo"),
    gnu("s", "herdr-kanade/mods/kanade-x/socket"),
    "crw-r--r-- root/root       1,3 2026-12-18 08:47 herdr-kanade/mods/kanade-x/null",
    "brw-r--r-- root/root       8,0 2026-12-18 08:47 herdr-kanade/mods/kanade-x/disk",
    gnu("C", "herdr-kanade/mods/kanade-x/contiguous"),
    gnu("S", "herdr-kanade/mods/kanade-x/sparse"),
    gnu("?", "herdr-kanade/mods/kanade-x/unknown"),
    gnu("V", "herdr-kanade/mods/kanade-x/volume"),
    "-rw-r--r--  0 user   group       0 Dec 18 09:26 herdr-kanade/mods/kanade-x/f.js link to herdr-kanade/etc",
    "lrwxrwxrwx  0 user   group       0 Dec 18 09:26 herdr-kanade/mods/kanade-x/l -> ../../..",
    gnu("-", "herdr-kanade/mods/kanade-x/a -> b.js", "1"),
  ];
  for (const line of lines) {
    assert.throws(() => validateTarListing(parseTarListing(`${GNU[0]}\n${line}\n`)), UnsafeArchive, line);
  }
});

test("paths outside herdr-kanade/ or with traversal are refused", () => {
  const names = [
    "/etc/passwd", "/herdr-kanade/x", "../x", "herdr-kanade/../x", "herdr-kanade/mods/../../x", "herdr-kanade/./x",
    "herdr-kanade//x", "./herdr-kanade/x", "other/x", "herdr-kanade-evil/x", "herdr-kanade", " herdr-kanade/x", "herdr-kanade/x/",
    "herdr-kanade/new\\nline", "herdr-kanade/back\\\\slash", "herdr-kanade/\\303\\251.js", "herdr-kanade/..",
  ];
  for (const name of names) {
    assert.throws(() => validateTarListing(parseTarListing(gnu("-", name, "1"))), UnsafeArchive, JSON.stringify(name));
  }
  for (const name of ["herdr-kanade/../", "/herdr-kanade/", "herdr-kanade/./mods/"]) {
    assert.throws(() => validateTarListing(parseTarListing(gnu("d", name))), UnsafeArchive, JSON.stringify(name));
  }
});

test("duplicates and paths inside a file are refused", () => {
  const cases = [
    ["same file twice", [gnu("-", "herdr-kanade/a", "1"), gnu("-", "herdr-kanade/a", "2")]],
    ["file then folder", [gnu("-", "herdr-kanade/a", "1"), gnu("d", "herdr-kanade/a/")]],
    ["folder then file", [gnu("d", "herdr-kanade/a/"), gnu("-", "herdr-kanade/a", "1")]],
    ["folder with and without slash", [gnu("d", "herdr-kanade/a/"), gnu("d", "herdr-kanade/a")]],
    ["top folder twice", [gnu("d", "herdr-kanade/"), gnu("d", "herdr-kanade")]],
    ["file under a file", [gnu("-", "herdr-kanade/a", "1"), gnu("-", "herdr-kanade/a/b", "1")]],
    ["folder under a file", [gnu("-", "herdr-kanade/mods", "1"), gnu("d", "herdr-kanade/mods/kanade-x/")]],
  ];
  for (const [label, lines] of cases) {
    assert.throws(() => validateTarListing(parseTarListing(lines.join("\n"))), UnsafeArchive, label);
  }
});

test("empty, oversized and unreadable listings are refused", () => {
  assert.throws(() => validateTarListing(parseTarListing("")), UnsafeArchive);
  assert.throws(() => validateTarListing([]), UnsafeArchive);
  const many = Array.from({ length: 4 }, (_, i) => gnu("-", `herdr-kanade/f${i}`, "10"));
  assert.equal(validateTarListing(parseTarListing(many.join("\n")), { entries: 4 }).files.length, 4);
  assert.throws(() => validateTarListing(parseTarListing(many.join("\n")), { entries: 3 }), UnsafeArchive);
  assert.equal(validateTarListing(parseTarListing(many.join("\n")), { bytes: 40 }).bytes, 40);
  assert.throws(() => validateTarListing(parseTarListing(many.join("\n")), { bytes: 39 }), UnsafeArchive);
  assert.throws(() => validateTarListing(parseTarListing(gnu("-", "herdr-kanade/big", "999999999999"))), UnsafeArchive);
  assert.equal(LISTING_LIMITS.entries, 20000);
  const unreadable = [
    "garbage", "-rw-r--r-- my user/group 1 2026-12-18 08:47 herdr-kanade/x", "-rw-r--r-- root/root 1 18/12/2026 08:47 herdr-kanade/x",
    "tar: Removing leading `/' from member names", `${gnu("-", "herdr-kanade/x", "1")}\r`, null,
  ];
  for (const text of unreadable) assert.throws(() => parseTarListing(text), UnsafeArchive, JSON.stringify(text));
});
