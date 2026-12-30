// Pi: what Roundup's extension keeps where the person uses it; without it there is no share. Pi's own sessions aren't
// used: nothing ties one to its terminal.
//
// Modified copy of Herdr Roundup 0.12.0 (roundup-pane, https://github.com/carstenlucke/herdr-roundup, Apache-2.0),
// by way of the author's kumi. Changed: Pi's footer is no longer read from the
// screen (only files are), types. See licenses/herdr-roundup-LICENSE.
import { NO_ANSWER, NO_READING, elsewhere, fileReading, foreground, observeTerminalFile } from "./locate.js";

/** @typedef {import("./locate.js").IO} IO */
/** @typedef {{ pid: number, comm: string, state: string, parent: number, group: number, session: number, foreground: number, start: string }} Process */
/** A shell can have many children, and this look keeps another pane waiting. */
const READS = 16;

/** From /proc: null on a Mac. @param {IO} io @param {number} pid @returns {Promise<Process | null>} */
async function processOf(io, pid) {
  const text = await io.readText(`/proc/${pid}/stat`), end = text?.lastIndexOf(")") ?? -1;
  if (!text?.startsWith(`${pid} (`) || end < 0) return null;
  // Its name may hold spaces and parentheses. After it: fields 3 to 22.
  const fields = text.slice(end + 2).trim().split(/\s+/), [state, parent, group, session, , front] = fields, start = fields[19];
  return /^\d+$/.test(start ?? "") ? { pid, comm: text.slice(String(pid).length + 2, end), state, parent: +parent, group: +group, session: +session, foreground: +front, start } : null;
}
/** @param {Process} p */
const inFront = p => !["Z", "X", "x"].includes(p.state) && (p.foreground <= 0 || p.foreground === p.group);

/**
 * From the terminal's process down to Pi: fish stays above it (`fish -ic 'command pi; exec fish -i'`), at most with a
 * wrapper between them. Empty where there is no /proc: the terminal's process is Pi.
 * @param {IO} io @param {number} pid @param {string} terminal @returns {Promise<Process[] | null>}
 */
async function chainOf(io, pid, terminal) {
  const root = await processOf(io, pid);
  if ((root && !inFront(root)) || elsewhere(await io.env(pid), terminal)) return null;
  if (!root) return [];
  if (root.comm !== "fish") return [root];
  let left = READS, level = [[root]];
  for (let depth = 0; depth < 2; depth++) {
    const next = [];
    for (const chain of level) {
      const above = chain[chain.length - 1];
      if (--left < 0) return null;
      const children = await io.readText(`/proc/${above.pid}/task/${above.pid}/children`);
      for (const [id] of (children ?? "").matchAll(/\b[1-9]\d*\b/g)) {
        if (--left < 0) return null;
        const child = await processOf(io, +id);
        if (!child || child.parent !== above.pid || child.group !== root.group || child.session !== root.session || !inFront(child)) continue;
        if (child.comm !== "pi") next.push([...chain, child]);
        else if (!elsewhere(await io.env(child.pid), terminal)) return [...chain, child];
      }
    }
    level = next;
  }
  return null;
}

/** @type {import("./locate.js").Strategy} */
export default {
  id: "pi", matches: ["pi"], keepsNoReading: true,

  async locate(terminal, io, memo) {
    const fg = await foreground(io, terminal);
    if (!fg || fg === NO_ANSWER) return fg;
    // The way down is long: walked again only when one of its processes changed.
    const kept = memo.chain?.root === fg.pid && await alive(memo.chain.list, io) ? memo.chain.list : null, chain = kept ?? await chainOf(io, fg.pid, terminal);
    memo.chain = chain?.length ? { root: fg.pid, list: chain } : null;
    if (!chain) return null;
    const pid = chain[chain.length - 1]?.pid ?? fg.pid, { path, stat, file } = await observeTerminalFile(io, "pi", terminal, pid);
    return file ? { pid, foregroundPid: fg.pid, chain, processKey: chain.map((/** @type {Process} */ p) => `${p.pid}:${p.start}`).join("/"), session: file.session ?? null, file, files: [path], observed: { [path]: stat } } : null;
  },

  // Fish stays when Pi goes, or when another one takes its place.
  stillSame: (source, _now, io) => alive(source.chain, io),

  // Before its first answer Pi counts 0, without what it starts with: no number yet.
  async read(source) { const r = fileReading(source.file); return r && (r.used ?? r.percent ?? 0) > 0 ? r : NO_READING; },
};

/** @param {Process[]} chain @param {IO} io */
async function alive(chain, io) {
  const now = await Promise.all(chain.map(p => processOf(io, p.pid)));
  return chain.every((p, i) => { const q = now[i]; return Boolean(q && inFront(q) && q.start === p.start && q.comm === p.comm && q.parent === p.parent); });
}
