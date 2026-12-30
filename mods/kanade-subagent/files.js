// The sub-agents that run inside Claude Code (its Agent tool) and OMP (its tasks): each writes its conversation beside its parent's. Pure.
//
//   Claude Code  <session>/subagents/agent-<id>.jsonl, and agent-<id>.meta.json, which says "finished": true once it handed back
//   OMP          <session>/<Name>.jsonl, and <Name>.md, its last answer: at rest once written, at work again when the first is newer
// One that said nothing for 20 min was cut short, or forgotten.
//
// Modified copy of `lib/session-kids.js` from kumi 3.5.3 (MIT, see licenses/kumi-LICENSE). Changed: read from one answer of the machine,
// by its own clock; types.
import { unquote } from "./sessions.js";
import { oneLine, pathOf } from "./words.js";

/** @typedef {import("./merge.js").Found} Found */
/** ms of silence; ms after its answer that still belong to it. */
const STALE = 20 * 60_000, AFTER = 2000;
const rest = (/** @type {string} */ line) => line.slice(line.indexOf(" ", 2) + 1);

/** The lines A, C, O, S, M and X of LOOK. @param {string[]} lines @param {(pid: number) => { address: string, program: string } | undefined} agentOf @returns {Found[]} */
export function fileKids(lines, agentOf) {
  /** @type {Found[]} */ const found = [];
  /** @type {Map<string, number>} */ let at = new Map();
  /** @type {Map<string, { name?: string, role?: string }>} */ let about = new Map();
  /** @type {Set<string>} */ let ended = new Set();
  /** @type {{ tool: string, dir: string, agent: { address: string, program: string } | undefined } | null} */ let open = null;
  let now = 0;
  const shut = () => {
    if (!open?.agent) return;
    const { tool, dir, agent } = open, { address, program } = agent, base = { root: address, parent: address, program };
    if (tool === "C") for (const [path, { name, role }] of about) {
      const file = path.replace(/\.meta\.json$/, ".jsonl"), born = at.get(path) ?? null, said = at.get(file) ?? born;
      if (said !== null && now - said < STALE) found.push({ ...base, id: `claude:${address}:${path.slice(dir.length + 7, -10)}`, name: name || role || null, role: role || null, status: "working", since: born, file: pathOf(file) });
    } else for (const [path, said] of at) {
      const name = path.slice(dir.length + 1).replace(/\.jsonl$/, ""), answer = at.get(`${dir}/${name}.md`);
      if (path.endsWith(".jsonl") && name !== "changes" && !ended.has(path) && now - said < STALE) found.push({ ...base, id: `omp:${address}:${name}`, name: oneLine(name) || null, role: null, status: answer === undefined || said - answer > AFTER ? "working" : "idle", since: null, file: pathOf(path) });
    }
  };
  for (const line of lines) {
    const letter = line.slice(0, 2);
    if (letter === "A ") now = Number(line.slice(2)) * 1000;
    else if (letter === "C " || letter === "O ") {
      shut();
      at = new Map(); about = new Map(); ended = new Set();
      open = { tool: line[0], dir: rest(line), agent: agentOf(Number(line.slice(2, line.indexOf(" ", 2)))) };
    } else if (letter === "S ") at.set(rest(line), Number(line.slice(2, line.indexOf(" ", 2))) * 1000);
    else if (letter === "X ") ended.add(line.slice(2));
    else if (letter === "M ") {
      const m = /^M (.+?\.meta\.json):"(description|agentType)" *: *"(.*)"$/.exec(line);
      if (m && open && m[1].startsWith(`${open.dir}/agent-`)) about.set(m[1], { ...about.get(m[1]), [m[2] === "agentType" ? "role" : "name"]: oneLine(unquote(m[3])) });
    }
  }
  shut();
  return found;
}
