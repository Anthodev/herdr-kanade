// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The vertical mark: the state of a row, by its length and width first, by its colour next.
import { div } from "gpui-kit";
import { breathe, moving, shift } from "./motion.js";
import { sizes } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").NativeElement} El @typedef {import("./theme.js").Palette} Palette @typedef {import("./sizes.js").Sizes} Sizes */
/** @typedef {"working" | "blocked" | "done" | "late" | "today" | "added" | "modified" | "ticked" | "chosen"} State */
/** @typedef {"working" | "blocked" | "done" | "accent"} Layer */

/** Each state in words, for what is read aloud and for tooltips. @type {Record<State, string>} */
export const SAY = { working: "working", blocked: "needs you", done: "done", late: "late", today: "due today", added: "added", modified: "modified", ticked: "done", chosen: "current choice" };

/** @type {Record<State, [length: "short" | "full" | "wide", colour: Layer]>} */
const SHAPE = {
  working: ["short", "working"], today: ["short", "working"], modified: ["short", "working"],
  done: ["full", "done"], added: ["full", "done"], ticked: ["full", "done"],
  late: ["full", "blocked"], chosen: ["full", "accent"], blocked: ["wide", "blocked"],
};
const LAYERS = /** @type {const} */ (["working", "blocked", "done", "accent"]);

/** The most urgent of the agents' states a row hides: blocked, then done, then working. Anything else counts for nothing. @param {Iterable<string | null | undefined>} states @returns {"blocked" | "done" | "working" | null} */
export function worst(states) {
  const all = new Set(states);
  return /** @type {const} */ (["blocked", "done", "working"]).find(state => all.has(state)) ?? null;
}

/** An agent's status as a state of its row: at rest, none. @param {string | null | undefined} status @returns {"working" | "blocked" | "done" | null} */
export const stateOf = status => worst([status]);

/** What a state looks like. Pure. @param {State} state @param {Sizes} s @returns {{ width: number, height: number, layer: Layer }} */
export function shapeOf(state, s) {
  const [length, layer] = SHAPE[state];
  return { width: state === "blocked" ? s.bar.wBlocked : s.bar.w, height: s.bar[length], layer };
}

/** The last state of each mark: one that goes keeps its shape while it fades. @type {Map<string, State>} */
const was = new Map();
/** Whether a mark has had a state since the mod started. @param {string} id */
export const hadState = id => was.has(id);

/**
 * The mark, placed in the gutter of a row `h` px high.
 * @param {State | null | undefined} state null: none, but it fades
 * @param {{ id: string, h: number, left?: number, still?: boolean, far?: boolean, paint?: Palette, s?: Sizes }} o `left`: from the edge of the row (4); `still`: doesn't breathe; `far`: out of sight, it doesn't move either
 * @returns {El}
 */
export function bar(state, { id, h, left, still = false, far = false, paint = palette(), s = sizes() }) {
  if (state) { if (was.size > 2000) was.clear(); was.set(id, state); }
  const shape = shapeOf(state ?? was.get(id) ?? "working", s);
  if (far) return state ? div().absolute().left(left ?? s.x.bar).top((h - shape.height) / 2).w(shape.width).h(shape.height).rounded(s.radius.bar).bg(paint[shape.layer]) : div();
  const box = shift(div().id(id).absolute().left(left ?? s.x.bar).top((h - shape.height) / 2).w(shape.width).h(shape.height), "top", "height", "width");
  // Every colour is always there and one is seen, so that a change is a cross-fade.
  const layers = LAYERS.map(layer => shift(div().id(`${id}/${layer}`).absolute().inset_0().rounded(s.radius.bar).bg(paint[layer]).opacity(state && shape.layer === layer ? 1 : 0), "opacity"));
  const inner = div().id(`${id}/breath`).relative().size_full().children(layers);
  return box.child(state === "working" && !still && moving() ? breathe(inner) : inner);
}
