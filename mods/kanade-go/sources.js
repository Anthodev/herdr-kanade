// What can be gone to besides files: tabs, sub-agents, spaces, commands, settings, the mods of the right column, past sessions.
// Pure: main.js gives it the world (lib/world.js) and what to do. A name comes out as it may be shown, and only that is searched: typing the
// real name of something hidden finds nothing.
import { worst } from "./bar.js";
import { hitsOf, lowerOf, worth } from "./match.js";
import { names } from "./names.js";

/**
 * `icon`, `name`, `detail`, `state`: its row. `kind`: what it is, for the first list. `peek`: what unfolds under it. `v`: how well it matches, `hits`: which letters of its name.
 * `rel` and `inspect`: a file's path from the root it was found in, and what looking at it or editing it takes.
 * @typedef {{ key: string, kind: string, icon: import("./icon.js").Glyph, name: string, detail: string, state?: import("./bar.js").State | null, act(): void, peek?: (() => Promise<string[]>) | null, v: number, hits: number[], rel?: string, inspect?: import("./inspect.js").InspectProps }} Entry
 */
/** @typedef {import("./world.js").Helper} Helper */

const RANK = ["blocked", "done", "working"];

/** @param {Partial<Entry> & Pick<Entry, "key" | "kind" | "icon" | "name" | "act">} o @returns {Entry} */
export const entry = o => ({ detail: "", v: 0, hits: [], ...o });

/**
 * @param {import("./world.js").Space[]} world @param {{ iconOf(id: string): string, tab(id: string): void, space(id: string): void, helper(helper: Helper): void, peek: ((address: string) => Promise<string[]>) | null }} o @returns {Entry[]}
 */
export function places(world, { iconOf, tab: go, space: show, helper: look, peek }) {
  /** @type {Entry[]} */ const tabs = [], helpers = [];
  for (const space of world) for (const tab of space.tabs) {
    const { id, lead } = tab, address = lead?.address, label = names("label", tab.label, lead?.program?.name), plain = !tab.named && lead?.program?.shell;
    // Mirror an unfolded tab: work rises but a request for input is answered on the helper itself.
    let state = tab.own;
    for (const helper of tab.helpers) {
      const { address } = helper;
      if (!state && helper.status === "working") state = "working";
      helpers.push(entry({ key: `h-${helper.id}`, kind: "helper", icon: helper.program ?? "bot", name: names("label", helper.name, helper.program?.name), detail: `in ${label}`, state: worst([helper.status]), act: () => address || helper.kid?.can.includes("read") ? look(helper) : go(id), peek: address && peek ? () => peek(address) : null }));
    }
    // Where one is already isn't somewhere to go.
    if (!(space.active && tab.active)) tabs.push(entry({ key: `t-${id}`, kind: space.active ? "own" : plain ? "shell" : "tab", icon: lead?.program ?? "puzzle", name: label, detail: names("space", space.name), state, act: () => go(id), peek: address && peek ? () => peek(address) : null }));
  }
  return [...tabs, ...helpers, ...world.map(space => entry({ key: `s-${space.id}`, kind: "space", icon: iconOf(space.id), name: names("space", space.name), detail: space.machine ? `space, ${names("machine", space.machine)}` : "space", act: () => show(space.id) }))];
}

/** @param {Entry[]} all */
const urgent = all => all.filter(e => e.state).sort((a, b) => RANK.indexOf(String(a.state)) - RANK.indexOf(String(b.state)));
/** With nothing typed: who needs the person, what works, the tabs of this space, three that say something elsewhere, a few commands. @param {Entry[]} all @returns {Entry[]} */
export function first(all) {
  const tabs = all.filter(e => ["own", "tab", "shell"].includes(e.kind)), quiet = tabs.filter(e => !e.state);
  // A sub-agent that waits is answered in its own terminal, not in its tab.
  return [...urgent([...tabs, ...all.filter(e => e.kind === "helper" && e.state === "blocked")]), ...quiet.filter(e => e.kind === "own"), ...quiet.filter(e => e.kind === "tab").slice(0, 3), ...all.filter(e => e.kind === "command").slice(0, 5)];
}

/** Among equals, before a file, even one opened lately: its tab is already there. */
const OWN = 100;
/** Those that match, with how well and where. @param {Entry[]} all @param {string[]} terms @returns {Entry[]} */
export function search(all, terms) {
  const out = [];
  for (const e of all) {
    const s = lowerOf(`${e.detail} ${e.name}`), b = e.detail.length + 1, v = worth(s, b, terms, false);
    if (v >= 0) out.push({ ...e, v: v + OWN, hits: hitsOf(s, b, terms) });
  }
  return out;
}
