// kanade-machine: what each system answers, as measures. The script for sh is really run, on this machine, when it is a Linux.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { NVIDIA_ARGS, SH, WIN_COUNTERS, WIN_EXTRA, WIN_ONCE, osFromUname, parseNvidia, parseSh, parseTypeperf, parseWinOnce, winCounters, windowsStats } from "../mods/kanade-machine/parse.js";
import { coarse, shownOf } from "../mods/kanade-machine/shown.js";

const linux = ["os=linux", "cpu=22.4", "cores=9,31,6,14", "uptime=263000", "os_name=Debian GNU/Linux 13", "ram=38.1", "ram_used_kb=12792627", "ram_total_kb=33554432", "swap_used_kb=419430", "swap_total_kb=8388608", "cpu_temp=54.0", "zone_temp=20.0", "disk=71", "disk_total_kb=977272832", "disk_free_kb=284164096", "vol=977272832|284164096|/", "vol=67108864|5033164|/srv/a|b", ""].join("\n");
const ids = reading => reading.measures.map(m => m.id);

test("a Linux: each measure once, rounded as it is written, the system's disk first", () => {
  const reading = shownOf(parseSh(linux));
  assert.deepEqual(reading, { os: "Debian GNU/Linux 13", up: 72, cores: [10, 30, 10, 10], measures: [{ id: "cpu", left: 78 }, { id: "mem", left: 62, free: 20, all: 32 }, { id: "swap", left: 95, free: 7.6, all: 8 },
    { id: "disk:/", left: 29, free: 271, all: 932, name: "/" }, { id: "disk:/srv/a|b", left: 7, free: 4.8, all: 64, name: "/srv/a|b" }, { id: "temp", value: 54, of: "CPU" }] });
  // A little more of everything looks the same: the same words, so nothing is written.
  assert.deepEqual(shownOf(parseSh(linux.replace("cpu=22.4", "cpu=21.9").replace("12792627", "12800000").replace("284164096|/\n", "284264096|/\n").replace("uptime=263000", "uptime=266000"))), reading);
});
test("what a machine can't tell isn't there", () => {
  assert.deepEqual(shownOf(parseSh("os=linux\ncpu=\nram=\ncores=\n")), { os: "Linux", up: null, cores: null, measures: [] });
  assert.deepEqual(ids(shownOf(parseSh("os=mac\nram=61\n"))), ["mem"]);
  assert.equal(shownOf(parseSh("os=linux\nuptime=100000\n")).up, 27);
});
test("a Mac with macmon: its clusters one after the other, its power", () => {
  const macmon = { cpu_usage_pct: 0.3, gpu_usage: [500, 0.12], ecpu_cores: [{ active_ratio: 0.5 }], pcpu_cores: [{ active_ratio: 0.1 }, { active_ratio: 0.2 }], memory: { ram_total: 17179869184, ram_usage: 12884901888, swap_total: 0 }, temp: { cpu_temp_avg: 48.4 }, sys_power: 11.6 };
  const reading = shownOf(parseSh(`os=mac\nos_name=macOS 15.1\ndisk=40\nvol=488281250|97656250|/\nmacmon=${JSON.stringify(macmon)}\n`));
  assert.deepEqual(reading.cores, [10, 20, 50]); assert.equal(reading.os, "macOS 15.1"); assert.deepEqual(ids(reading), ["cpu", "gpu", "mem", "disk:/", "temp", "watts"]);
  assert.deepEqual(reading.measures.at(-1), { id: "watts", value: 12, of: "system" });
  assert.deepEqual(ids(shownOf(parseSh(`os=mac\ncpu=12\nmacmon={"cpu_us\n`))), ["cpu"], "a cut answer keeps the rest");
});
test("a Windows in another language, from typeperf, PowerShell and nvidia-smi", () => {
  const local = WIN_COUNTERS.map((_, i) => ["\\Prozessorinformationen(*)\\Prozessorauslastung (%)", "\\Arbeitsspeicher\\Verfügbare Bytes", "\\Logischer Datenträger(*)\\Freier Speicherplatz (%)", "\\Logischer Datenträger(*)\\Freie Megabytes", "\\Auslagerungsdatei(_Total)\\Belegung (%)", "\\System\\Systembetriebszeit", ""][i]);
  const once = parseWinOnce(["drive=c:", "ram_total=17179869184", ...local.map((name, i) => `counter_${i}=${name}`), "size_D=107374182400", "swap_total_mb=2048", "got_volumes=1", "got_swap=1"].join("\r\n"));
  assert.deepEqual(once.got, ["volumes", "swap"]); assert.equal(winCounters(once).length, WIN_COUNTERS.length - 1);
  const column = name => `"\\\\PC\\${name}"`, head = ['"(PDH-CSV 4.0)"', column("Prozessorinformationen(0,0)\\Prozessorauslastung (%)"), column("Prozessorinformationen(_Total)\\Prozessorauslastung (%)"), column("Arbeitsspeicher\\Verfügbare Bytes"), column("Logischer Datenträger(C:)\\Freier Speicherplatz (%)"), column("Logischer Datenträger(D:)\\Freier Speicherplatz (%)"), column("Logischer Datenträger(C:)\\Freie Megabytes"), column("Logischer Datenträger(D:)\\Freie Megabytes"), column("Auslagerungsdatei(_Total)\\Belegung (%)"), column("System\\Systembetriebszeit")];
  const text = `\r\n${head.join(",")}\r\n${["12/31/2026", "110", "12,5", "4294967296", "50", "0", "102400", "0", "25", "-1"].map(v => `"${v}"`).join(",")}\r\n`;
  const reading = shownOf(windowsStats(parseTypeperf(text, once.drive, once.counters, once.seen), parseNvidia("9, 42, 26.89, NVIDIA GeForce RTX 3090, 1140, 24576\n"), once));
  assert.deepEqual(reading, { os: "Windows", up: null, cores: [100], measures: [{ id: "cpu", left: 88 }, { id: "gpu", left: 91, name: "NVIDIA GeForce RTX 3090" }, { id: "vram", left: 95, free: 23, all: 24 }, { id: "mem", left: 25, free: 4, all: 16 }, { id: "swap", left: 75, free: 1.5, all: 2 },
    { id: "disk:C:", left: 50, free: 100, all: 200, name: "C:" }, { id: "disk:D:", left: 0, free: 0, all: 100, name: "D:" }, { id: "temp", value: 42, of: "GPU" }, { id: "watts", value: 27, of: "GPU" }] });
  assert.equal(osFromUname("MINGW64_NT-10.0"), "windows"); assert.equal(NVIDIA_ARGS[0].split(",").length, 6);
  for (const script of [WIN_ONCE, WIN_EXTRA]) { assert.equal(script.split("{").length, script.split("}").length); assert.doesNotMatch(script, /undefined|\n/); }
});
test("sizes in the steps they are written in", () => assert.deepEqual([9.94, 9.96, 10.4, 931.6, 1863, 0].map(gb => coarse(gb * 1024 ** 3)), [9.9, 10, 10, 932, 1843.2, 0]));

test("the script itself, here", { skip: process.platform !== "linux" }, () => {
  const { stdout, status } = spawnSync("sh", ["-c", SH], { encoding: "utf8" }), reading = shownOf(parseSh(stdout));
  assert.equal(status, 0); assert.ok(reading.os && reading.up !== null && reading.cores.length > 0); assert.ok(["cpu", "mem"].every(id => ids(reading).includes(id)), stdout); assert.equal(new Set(ids(reading)).size, reading.measures.length);
});
test("a disc in the drive, a snap and a share aren't disks that fill up", { skip: process.platform !== "linux" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "kanade-mounts-"));
  try {
    writeFileSync(join(dir, "mounts"), ["/dev/sda1 / ext4 rw 0 0", `/dev/sr0 ${dir} iso9660 ro 0 0`, "/dev/loop1 /snap squashfs ro 0 0", "nas:/x /mnt nfs rw 0 0", "/dev/sda2 /tmp ext4 rw 0 0"].join("\n"));
    const df = `df() { case "$2" in /) echo "h\n/dev/sda1 100 50 50 50% /";; /tmp) echo "h\n/dev/sda2 200 50 150 25% /tmp";; *) echo "h\n/dev/$2 9 9 0 100% $2";; esac; }\n`;
    const { stdout } = spawnSync("sh", ["-c", df + SH.replaceAll("/proc/mounts", join(dir, "mounts")).replace("sleep 1", ":")], { encoding: "utf8" });
    assert.deepEqual(stdout.match(/^vol=.*/gm), ["vol=100|50|/", "vol=200|150|/tmp"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
