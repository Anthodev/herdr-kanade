// Which rows the column shows, and why. Pure. A row says what it is about; rows.js draws it.
//
// While the pointer is in the column nothing comes or goes: the rows are those that were there (`held`), each with its
// latest news, and what changes elsewhere shows on the row above it. Only what the person asks for there (`free`,
// `dropped`) is done at once.
import { worst } from "./bar.js";

/** Sub-agents shown before “2 more”. */
export const MOST = 3;
/** Let the spaces in that weren't there: one was asked for. */
export const ANY = "spaces";

/** Idle panes and the distinct tabs to visit in order. @typedef {{ count: number, keys: string[], action: "show" | "hide" | "find" }} Idle */
/**
 * `scope`: the rows it stands under. `hidden`: sub-agents its mark speaks for. `rest`: how many “more”. `gone`: what it was about
 * isn't there any more, and only its place is kept. `guides`: the tree lines of `guided`, by level.
 * @typedef {{ key: string, kind: "space" | "tab" | "hour" | "helper" | "more" | "shell" | "machine", lv: 0 | 1 | 2 | 3, scope: string[], state: import("./bar.js").State | null, gap?: number, front?: boolean, open?: boolean, folds?: boolean, gone?: boolean, guides?: { elbow?: { at: number, last: boolean }, through?: number[] },
 *   space?: import("./model.js").Space, tab?: import("./model.js").Tab, helper?: import("./model.js").Helper, machine?: string, layout?: string, hidden?: number, datedBy?: import("./model.js").Helper, activity?: import("./model.js").Member | null, rest?: number, idle?: Idle }} Row
 */
/**
 * @typedef {{ rail: boolean, tabs: string, helpers: string, open: Record<string, boolean>, showIdle?: ReadonlySet<string>, held?: ReadonlyMap<string, Row> | null, free?: ReadonlySet<string> }} Look
 * `open`: what was unfolded or folded by hand, by row; `tabs`, `helpers`: the options
 */

/** Those shown by themselves: the ones that wait for the person first, then as they come. In their own order. @param {import("./model.js").Helper[]} live */
const few = live => { const kept = new Set([...new Set([...live.filter(h => h.status === "blocked"), ...live])].slice(0, MOST)); return live.filter(h => kept.has(h)); };
/** How far in each stands: one step under the nearest that is shown of those it comes from, three at most. @param {ReadonlySet<import("./model.js").Helper>} seen @param {import("./model.js").Helper[]} all @param {number} lv @returns {Map<string, Row["lv"]>} */
function levels(seen, all, lv) {
  // Parents precede children. Carry the next visible level through
  // hidden intermediates rather than walking every path back up.
  /** @type {Map<string, Row["lv"]>} */ const at = new Map(), next = new Map();
  for (const h of all) {
    const level = h.parent ? next.get(h.parent) ?? lv : lv;
    at.set(h.id, /** @type {Row["lv"]} */ (level));
    next.set(h.id, /** @type {Row["lv"]} */ (Math.min(3, level + Number(seen.has(h)))));
  }
  return at;
}
const busy = (/** @type {import("./model.js").Helper[]} */ list) => list.filter(h => worst([h.status]));

/** @param {import("./model.js").Space} space @param {number} lv @param {Look} look @param {Row[]} out */
function tabRows(space, lv, { rail, tabs, helpers, open, showIdle, held = null, free = new Set() }, out) {
  /** @type {Idle} */ const idle = { count: 0, keys: [], action: "find" };
  const reveal = showIdle?.has(space.id);
  const at = `s-${space.id}`, loose = !held || !held.has(at) || free.has(at), all = open[at] ?? (tabs === "every" || space.active);
  const quiet = helpers === "folded" || (helpers === "current" && !space.active);
  for (const tab of space.tabs) {
    const key = `t-${tab.id}`, front = space.active && tab.active, visible = all || tab.all || front || tab.shell;
    // The space badge and the tab indicator share the same activity check.
    const live = busy(tab.helpers);
    // Count panes, but visit each tab only once. The lead is already a member; helpers never are.
    const active = new Set();
    let running;
    for (const h of live) {
      if (h.status === "working" || h.status === "blocked") active.add(h.owner);
      if (h.status === "working" && (!running || (h.since ?? Infinity) < (running.since ?? Infinity))) running = h;
    }
    const count = tab.members.reduce((n, pane) => n + Number(pane.status === "idle" && !active.has(pane.address)), 0);
    const reset = loose || (count && free.has(`idle:${key}`));
    const shown = reset ? visible || (reveal && count) : held.has(key);
    if (count) {
      idle.count += count;
      idle.keys.push(key);
      if (!shown) idle.action = "show";
      else if (!visible && reveal && idle.action !== "show") idle.action = "hide";
    }
    if (rail || !shown) continue;
    // Those with a state show by themselves. Open — by itself or by hand — shows the sub-agents it has seen and, for an agent, one last hour before them; closed, neither.
    const fresh = loose || !held.has(key) || free.has(key), chosen = open[key] ?? (quiet ? false : undefined), agent = Boolean(tab.lead?.status);
    const seen = !fresh ? tab.helpers.filter(h => held.has(`h-${h.id}`)) : chosen === false ? [] : chosen ? tab.helpers : open[`${key}-all`] ? live : few(live);
    const unfolded = (!fresh && agent && held.has(`${key}-h`)) || (chosen ?? seen.length > 0);
    const showing = new Set(seen), hidden = live.filter(h => !showing.has(h)), more = fresh ? chosen !== false && hidden.length > 0 : held.has(`${key}-m`), folded = more ? [] : hidden;
    const scope = [at, key], deep = /** @type {Row["lv"]} */ (lv + 1), folds = tab.helpers.length > 0 || agent;
    // Its main agent works while any sub-agent does, in sight or not; blocked and done still outrank working, and rise only when hidden.
    const state = worst([tab.own, ...folded.map(h => h.status)]) ?? (running ? "working" : null);
    const datedBy = state === "working" ? running : state && state !== tab.own ? folded.find(h => h.status === state) : undefined;
    // The duration and hour belong to the same pane, even when it isn't the lead.
    const activity = state === "working" && datedBy && tab.own !== state ? tab.members.find(m => m.address === datedBy.owner) ?? tab.lead : tab.lead;
    out.push({ key, kind: "tab", lv: /** @type {Row["lv"]} */ (lv), scope: [at], space, tab, front, hidden: folded.length, state, datedBy, activity, folds, open: folds && unfolded });
    if (agent && (fresh ? unfolded : held.has(`${key}-h`))) out.push({ key: `${key}-h`, kind: "hour", lv: /** @type {Row["lv"]} */ (lv), scope, space, tab, activity, state: null });
    const steps = levels(showing, tab.helpers, deep);
    for (const helper of seen) out.push({ key: `h-${helper.id}`, kind: "helper", lv: (fresh ? null : held.get(`h-${helper.id}`)?.lv) ?? steps.get(helper.id) ?? deep, scope, space, tab, helper, state: worst([helper.status]) });
    if (more && hidden.length) out.push({ key: `${key}-m`, kind: "more", lv: deep, scope, space, tab, rest: hidden.length, state: worst(hidden.map(h => h.status)) });
    // A hidden shell where a program runs isn't forgotten; one at rest says nothing.
    if (tab.shell && (fresh || held.has(`k-${tab.id}`))) out.push({ key: `k-${tab.id}`, kind: "shell", lv: deep, scope, space, tab, state: null });
  }
  return idle.count ? idle : undefined;
}

/** @param {import("./model.js").World} world @param {Look} look @returns {Row[]} */
export function treeOf(world, look) {
  /** @type {Row[]} */ const out = [];
  const { rail, open, tabs, held = null, free = new Set() } = look, there = (/** @type {string} */ key, over = "") => !held || held.has(key) || free.has(ANY) || free.has(over);
  const add = (/** @type {import("./model.js").Space} */ space, /** @type {number} */ lv, /** @type {string[]} */ scope) => {
    const key = `s-${space.id}`, from = out.length;
    if (!there(key, scope[0])) return;
    const idle = tabRows(space, lv + 1, look, out);
    const shown = new Set(out.slice(from).filter(row => row.kind === "tab").map(row => row.tab)), hidden = space.tabs.filter(tab => !shown.has(tab));
    // What a space hides outranks it; with nothing hiding, the active space itself stands as the current choice — a quiet accent mark and icon, its tab keeping the plate.
    out.splice(from, 0, { key, kind: "space", lv: /** @type {Row["lv"]} */ (lv), scope, space, idle, state: worst(hidden.map(tab => tab.all)) ?? (space.active ? "chosen" : null), front: space.active && (rail || !out.slice(from).some(row => row.front)), folds: !rail, open: (free.has(key) ? null : held?.get(key)?.open) ?? open[key] ?? (tabs === "every" || space.active) });
    if (scope.length) for (const row of out.slice(from + 1)) row.scope = [...scope, ...row.scope];
  };
  for (const space of world.spaces) if (!space.machine) add(space, 0, []);
  for (const machine of new Set([...world.spaces.flatMap(/** @returns {string | string[]} */ space => space.machine ?? []), ...world.machines.map(m => m.name)])) {
    const key = `m-${machine}`, own = world.spaces.filter(space => space.machine === machine), on = own.length > 0 && (open[key] ?? own.some(space => space.active));
    if (!there(key)) continue;
    const loose = !held || free.has(key) || !held.has(key), shown = loose ? on : own.some(space => held.has(`s-${space.id}`));
    out.push({ key, kind: "machine", lv: 0, scope: [], machine, layout: world.machines.find(m => m.name === machine)?.layout ?? "ready", folds: !rail && own.length > 0, open: shown,
      state: shown ? worst(own.filter(space => !loose && !there(`s-${space.id}`)).flatMap(space => space.tabs.map(tab => tab.all))) : worst(own.flatMap(space => space.tabs.map(tab => tab.all))), front: !shown && own.some(space => space.active) });
    if (shown) for (const space of own) add(space, rail ? 0 : 1, [key]);
  }
  return guided(out);
}

/** The kinds that hang from a tab or a helper: their rows take a tree guide. */
const LINED = new Set(["helper", "more", "shell"]);

/**
 * The tree guides of the rows as shown, from their levels alone: a row's parent is the nearest shown row a step out,
 * so a grandchild past the third step stands in its parent's group, at its gutter. `elbow.at` is the parent's level —
 * the corner stands on the parent's bar gutter, and `last` ends the line there (└) rather than through (├);
 * `through` lists the levels above the parent whose line goes straight through this row, because the child on the
 * way down has a brother below. The last hour (`hour`, between a tab and its helpers) carries its tab's line through,
 * only when helpers follow it. Pure.
 * @param {Row[]} rows @returns {Row[]}
 */
export function guided(rows) {
  /** @type {number[]} */ const under = new Array(rows.length).fill(-1), stack = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.kind === "hour") { for (let j = i - 1; j >= 0; j--) if (rows[j].kind !== "hour" && rows[j].lv === row.lv) { under[i] = j; break; } continue; }
    while (stack.length && rows[stack[stack.length - 1]].lv >= row.lv) stack.pop();
    under[i] = stack.at(-1) ?? -1; stack.push(i);
  }
  /** @type {Map<number, number[]>} */ const children = new Map();
  rows.forEach((row, i) => {
    if (!LINED.has(row.kind) || under[i] < 0) return;
    const siblings = children.get(under[i]) ?? [];
    siblings.push(i);
    children.set(under[i], siblings);
  });
  const lastOf = (/** @type {number} */ i) => children.get(under[i])?.at(-1) === i;
  return rows.map((row, i) => {
    if (row.kind === "hour") return under[i] >= 0 && children.get(under[i])?.length ? { ...row, guides: { through: [rows[under[i]].lv] } } : row.guides ? { ...row, guides: undefined } : row;
    if (!LINED.has(row.kind) || under[i] < 0) return row;
    /** @type {number[]} */ const through = [];
    let node = under[i], anc = under[node];
    while (anc >= 0 && LINED.has(rows[node].kind)) { if (!lastOf(node)) through.push(rows[anc].lv); node = anc; anc = under[node]; }
    return { ...row, guides: { elbow: { at: rows[under[i]].lv, last: lastOf(i) }, through } };
  });
}

/**
 * The rows that were there, in their order, as they are now: one whose subject is gone keeps its place, empty. Then those
 * that were asked for, each after the row it follows.
 * @param {Row[]} held @param {Row[]} built with the same keys in `look.held` @param {{ free: ReadonlySet<string>, dropped: ReadonlySet<string> }} o @returns {Row[]}
 */
export function steady(held, built, { free, dropped }) {
  const now = new Map(built.map(row => [row.key, row]));
  const removed = (/** @type {string} */ key) => dropped.has(key) || (free.has(`idle:${key}`) && !now.has(key));
  const left = (/** @type {string} */ key) => free.has(key) || removed(key);
  const out = held.flatMap(was => {
    const row = now.get(was.key);
    if (row) return [row];
    return removed(was.key) || was.scope.some(left) ? [] : [{ ...was, state: null, front: false, folds: false, hidden: 0, gone: true }];
  });
  const have = new Set(out.map(row => row.key));
  built.forEach((row, i) => {
    if (have.has(row.key)) return;
    have.add(row.key);
    out.splice(i ? out.findIndex(x => x.key === built[i - 1].key) + 1 : 0, 0, row);
  });
  return guided(out);
}

/** The room above each row: a space that shows its tabs, or stands unfolded with nothing under it, stands apart from the next. @param {Row[]} rows @param {boolean} rail @returns {Row[]} */
export function spaced(rows, rail) {
  return rows.map((row, i) => {
    const above = rows[i - 1], below = rows[i + 1];
    if (!above) return { ...row, gap: 0 };
    if (row.kind === "machine") return { ...row, gap: rail ? 16 : 6 };
    if (row.kind !== "space" || rail || above.kind === "machine") return { ...row, gap: 0 };
    return { ...row, gap: above.kind !== "space" || above.open || (below && below.lv > row.lv) ? 12 : 0 };
  });
}

/** The agents from top to bottom, for “next agent”: those of folded spaces too. @param {import("./model.js").World} world @param {Iterable<string>} addresses */
export function agentOrder({ spaces }, addresses) {
  const there = new Set(addresses), all = [...spaces.filter(space => !space.machine), ...[...new Set(spaces.map(space => space.machine))].flatMap(machine => machine ? spaces.filter(space => space.machine === machine) : [])];
  return all.flatMap(space => space.tabs.flatMap(tab => tab.members.flatMap(m => m.address && there.has(m.address) ? [m.address] : [])));
}
