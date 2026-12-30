// What is published of a read: the figures as they are drawn and nothing finer, so that two reads that look the same are the
// same, and nothing is written for the second. The format is at the top of main.js. Pure.

/** `left`: in %. `free`, `all`: in GB. `of`: what a temperature or a power is that of. @typedef {{ id: string, left?: number, free?: number, all?: number, name?: string, value?: number, of?: string }} Measure */
/** @typedef {{ os: string | null, up: number | null, cores: number[] | null, measures: Measure[] }} Reading */

const GB = 1024 ** 3, HOUR = 3600;
const known = (/** @type {unknown} */ n) => typeof n === "number" && Number.isFinite(n);
const percent = (/** @type {number} */ n) => Math.max(0, Math.min(100, Math.round(n)));

/** Bytes as they are written: "9.4 GB", "31 GB", "1.8 TB". @param {number} bytes */
export function coarse(bytes) {
  const gb = Math.max(0, bytes) / GB, step = gb >= 1024 ? 102.4 : gb >= 10 ? 1 : 0.1;
  return Number((Math.round(gb / step) * step).toFixed(1));
}
/** @param {string} id @param {number | null} free @param {number | null} all in bytes @param {string} [name] @returns {Measure[]} */
const room = (id, free, all, name) => free !== null && all !== null && known(free) && known(all) && all > 0 ? [{ id, left: percent(100 * free / all), free: coarse(free), all: coarse(all), ...(name && { name }) }] : [];
/** @param {number | null} used @param {number | null} all */
const rest = (used, all) => used === null || all === null ? null : all - used;

/** @param {any} s what a machine answered (parse.js) @returns {Reading} */
export function shownOf(s) {
  const { more: m } = s, disks = m.disks?.length ? m.disks : [{ mount: s.os === "windows" ? "C:" : "/", total: m.diskTotal, free: m.diskFree }];
  /** @type {Measure[]} */ const measures = [];
  if (known(s.cpu)) measures.push({ id: "cpu", left: percent(100 - s.cpu) });
  if (known(s.gpu)) measures.push({ id: "gpu", left: percent(100 - s.gpu), ...(m.gpuName && { name: m.gpuName }) });
  measures.push(...room("vram", rest(m.vramUsed, m.vramTotal), m.vramTotal), ...room("mem", rest(m.ramUsed, m.ramTotal), m.ramTotal), ...room("swap", rest(m.swapUsed, m.swapTotal), m.swapTotal));
  // Without its sizes, memory is still a measure.
  if (!measures.some(x => x.id === "mem") && known(s.ram)) measures.push({ id: "mem", left: percent(100 - s.ram) });
  for (const d of disks) measures.push(...room(`disk:${d.mount}`, d.free, d.total, d.mount));
  if (known(s.temp)) measures.push({ id: "temp", value: Math.round(s.temp), of: s.tempFrom });
  if (known(s.watts)) measures.push({ id: "watts", value: Math.round(s.watts), of: s.wattsFrom });
  const hours = known(m.uptime) ? Math.floor(m.uptime / HOUR) : null;
  return { os: m.osName || { mac: "macOS", linux: "Linux", windows: "Windows" }[/** @type {"mac"} */ (s.os)] || null, up: hours === null || hours < 48 ? hours : Math.floor(hours / 24) * 24, cores: m.cores?.length ? m.cores.map((/** @type {number} */ load) => Math.round(load / 10) * 10) : null, measures };
}
