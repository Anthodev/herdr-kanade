// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// How the panes of a tab stand. Herdr gives mods no arrangement; it is only in the machine's core document
// `herdr-app` (`doc.get` over `hc connect`), whose schema calls it opaque JSON. Pure: it checks the form it reads, and
// an unknown one means no map, never half of one and never a throw. From the author's own kumi (MIT).

/** @typedef {{ weight: number, dir?: "row" | "column", children?: PaneNode[], terminal?: string, mod?: true, pane?: string }} PaneNode */

const isObject = (/** @type {any} */ v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** The document from `hc connect`'s answer to request id 1; null for anything else (an error, another id, no value, broken JSON). @param {string | null | undefined} stdout @returns {{ version: any, value: any } | null} */
export function docValue(stdout) {
  /** @type {any[]} */ const answers = [];
  for (const line of String(stdout ?? "").split("\n")) {
    if (!line.trim()) continue;
    try {
      const m = JSON.parse(line);
      if (isObject(m) && m.id === 1) answers.push(m);
    } catch { /* not an answer */ }
  }
  if (answers.length !== 1) return null;
  const [m] = answers;
  if (m.jsonrpc !== "2.0" || m.error !== undefined || !isObject(m.result) || !isObject(m.result.value)) return null;
  return { version: m.result.version ?? null, value: m.result.value };
}

/** An id as the machine's own document has it: the app qualifies another machine's ids (`vps/t7`), the document there doesn't. Null for an id of any other machine. @param {string} id @param {string | null} machine */
export function localId(id, machine) {
  if (typeof id !== "string" || !id) return null;
  if (!machine) return id.includes("/") ? null : id;
  const prefix = `${machine}/`;
  if (!id.startsWith(prefix)) return null;
  const rest = id.slice(prefix.length);
  return rest && !rest.includes("/") ? rest : null;
}

/** The tree of a tab (as the app names it) in that machine's document, or null. @param {any} value @param {string} tabId @param {string | null} machine */
export function tabRoot(value, tabId, machine) {
  const id = localId(tabId, machine);
  if (!id || !isObject(value) || !Array.isArray(value.spaces)) return null;
  for (const s of value.spaces) {
    if (!isObject(s) || !Array.isArray(s.tabs)) continue;
    const t = s.tabs.find((/** @type {any} */ t) => isObject(t) && t.id === id);
    if (t) return t.root ?? null;
  }
  return null;
}

/** A node's share: no size counts as 1; a fixed px size or anything not a positive number is a form the map doesn't know (null). @param {any} size */
function weightOf(size) {
  if (size === undefined || size === null) return 1;
  if (!isObject(size) || size.px !== undefined) return null;
  const w = size.weight;
  return typeof w === "number" && Number.isFinite(w) && w > 0 ? w : null;
}

/** The tree reduced to its panes (`pane`: its id there). Null for the whole tab when any node is of a form it doesn't know. @param {any} root @returns {PaneNode | null} */
export function paneMap(root) {
  /** @param {any} n @returns {PaneNode | null} */
  const node = (n) => {
    if (!isObject(n)) return null;
    const weight = weightOf(n.size);
    if (weight === null) return null;
    if (n.type === "row" || n.type === "column") {
      if (!Array.isArray(n.children) || !n.children.length) return null;
      /** @type {PaneNode[]} */ const children = [];
      for (const c of n.children) {
        const k = node(c);
        if (!k) return null;
        children.push(k);
      }
      return { dir: n.type, weight, children };
    }
    if (n.type === "block" && isObject(n.content)) {
      if (typeof n.content.terminal === "string" && n.content.terminal) return { terminal: n.content.terminal, weight, pane: n.id };
      if (typeof n.content.mod === "string" && n.content.mod) return { mod: true, weight, pane: n.id };
    }
    return null;
  };
  return node(root);
}

/** How many panes a map has. @param {PaneNode} node @returns {number} */
export const leafCount = (node) => (node.children ? node.children.reduce((n, c) => n + leafCount(c), 0) : 1);

/** The map's terminals, in reading order: left to right, top to bottom. @param {PaneNode | null} map @returns {PaneNode[]} */
export function leaves(map) {
  if (!map) return [];
  if (map.children) return map.children.flatMap(leaves);
  return map.terminal ? [map] : [];
}

/**
 * The pane in a corner of the window: the one that makes room for the window's buttons. Null for a map it can't read.
 * @param {PaneNode | null} map @param {"left" | "right"} [side] of the top @returns {string | null}
 */
export function topPane(map, side = "right") {
  let node = map;
  while (node?.children) node = node.dir === "row" && side === "right" ? node.children[node.children.length - 1] : node.children[0];
  return node?.pane ?? null;
}
