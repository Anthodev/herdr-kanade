// What the foot and the card say of the figures kanade-quota and kanade-machine publish: words, icons, limits. Their formats
// are at the top of those mods. A figure that isn't there isn't said, and one that can't be true any more neither.
import { shared, spaces } from "herdr";
import { hidden, names } from "./names.js";
import { ago } from "./time.js";

/** @typedef {import("./gauge.js").Gauge} Gauge */
/** `why`: a few words. `age`, `when`: how old the last figures are. `gone`: too old to be shown. @typedef {{ why: string, age: string, when: string, gone: boolean }} Ill */
/** One measure, ready to be written. `left`: null when it has no limit. `long`: with the whole it is a part of. @typedef {{ id: string, icon: string, name: string, left: number | null, limit: number, detail: string, long: string }} Line */

/** What must stay free, or left, in %. */
export const FREE = 15, FREE_DISK = 10, LEFT = 10;
/** Once a reading fails, how long its last figures are shown. */
const GONE = 180_000;

/** @param {any} failed @returns {Ill | null} */
export function illOf(failed) {
  if (!failed) return null;
  const { why, since, at } = failed, now = Date.now(), old = now - at, age = old < 60_000 ? "just now" : `${ago(old)} ago`;
  return { why: String(why), age, when: at ? `last read ${age}` : "never read", gone: !at || now - since > GONE };
}

/** @param {number | null} left @param {number} limit @returns {Gauge | null} */
export const gaugeOf = (left, limit) => left === null ? null : { value: left, limit, past: left <= limit };

/** @param {number} gb */
export const size = gb => gb >= 1024 ? `${(gb / 1024).toFixed(1)} TB` : `${gb >= 10 ? Math.round(gb) : gb.toFixed(1)} GB`;

/** @type {Record<string, [icon: string, name: string]>} */
const FACES = { cpu: ["cpu", "Processor"], gpu: ["layers", "Graphics"], vram: ["layers", "Graphics memory"], mem: ["memory-stick", "Memory"], swap: ["memory-stick", "Swap"], disk: ["hard-drive", "Disk"], temp: ["thermometer", "Temperature"], watts: ["zap", "Power"] };
/** Whose temperature or power it is, when it isn't the whole machine's. @type {Record<string, string>} */
const OF = { GPU: "Graphics", CPU: "Processor", chip: "Chip" };

/** @param {any[]} measures of kanade.machine @returns {Line[]} */
export function linesOf(measures) {
  const disks = measures.filter(m => m.id.startsWith("disk:"));
  return measures.flatMap(m => {
    const disk = disks.indexOf(m), [icon, plain] = FACES[disk < 0 ? m.id : "disk"] ?? [];
    if (!icon || !plain) return [];
    if (m.left === undefined) {
      const whose = m.id === "temp" && m.of === "CPU" ? "" : OF[m.of] ?? "";
      return [{ id: m.id, icon, name: whose ? `${whose} ${plain.toLowerCase()}` : plain, left: null, limit: 0, detail: `${m.value} ${m.id === "temp" ? "°C" : "W"}`, long: "" }];
    }
    // Where a disk is mounted can hold a name: a number says it as well.
    const name = disks.length > 1 && disk >= 0 ? `Disk ${hidden() ? disk + 1 : m.name}` : plain, detail = m.free === undefined ? `${m.left}% free` : `${size(m.free)} free`;
    return [{ id: m.id, icon, name, left: m.left, limit: disk < 0 ? FREE : FREE_DISK, detail, long: m.all === undefined ? detail : `${detail} of ${size(m.all)}` }];
  });
}

/** The machine of the current space, whether its figures have come or not. @returns {{ name: string, icon: string, reading: any, ill: Ill | null }} */
export function machineNow() {
  const on = spaces().find(space => space.active)?.machine ?? "", value = /** @type {any} */ (shared("kanade.machine")), own = value?.v === 1 && value.on === on ? value : null, ill = illOf(own?.failed);
  return { name: on ? names("machine", on) : "This computer", icon: on ? "server" : "monitor", reading: ill?.gone ? null : own?.reading ?? null, ill };
}
