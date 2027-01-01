// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// A pane (or a quick terminal) owns a branch. Finished terminals are links only:
// route through them to the closest live parent without giving them a row.
/** @param {Record<string, any>[]} terminals @param {Iterable<string>} roots */
export function kinOf(terminals, roots) {
  /** @type {Map<string, Record<string, any>>} */ const live = new Map();
  /** @type {Map<string, string>} */ const links = new Map(), owner = new Map(), parent = new Map();
  for (const root of roots) owner.set(root, root);
  for (const t of terminals) {
    const up = t.parent;
    if (up) links.set(t.address, up);
    if (t.state === "live") live.set(t.address, t);
  }
  // Walk each link once, even with children first. A path that doesn't
  // reach a root (cycle or missing terminal) has no owner in this snapshot.
  const visited = new Set();
  for (const id of live.keys()) {
    const path = [];
    let at = id;
    while (!owner.has(at) && !visited.has(at) && links.has(at)) {
      visited.add(at);
      path.push(at);
      at = /** @type {string} */ (links.get(at));
    }
    const root = owner.get(at);
    if (!root) continue;
    let above = live.has(at) || at === root ? at : parent.get(at);
    for (let i = path.length - 1; i >= 0; i--) {
      const next = path[i];
      owner.set(next, root);
      if (above) parent.set(next, above);
      if (live.has(next)) above = next;
    }
  }
  return { live, owner, parent };
}

/** @param {string | null | undefined} status */
export const agentStatus = status => status === "error" || status === "needs_attention" ? "blocked" : status ?? null;
