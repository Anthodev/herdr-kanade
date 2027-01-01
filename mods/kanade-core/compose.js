// The installed layout, made from the base: the theme, the fonts, the mods that are on, the half each stands in.
// Pure: install.js reads and writes, main.js knows what the person chose.
import { GLASS_MARGINS, STACKS, find, margin, nodes } from "./base.js";
import { MODS } from "./mods.js";
import { themeVariant } from "./options.js";

/** Blocks a mod can be taken from without breaking the rest, by the folder of their mod: the others hold the window. */
const LOOSE = new Set(["files", "sessions", "quota", "machine", "quick", "subagent", "update"]);
/** Herdr's own theme, for as long as ours isn't there. */
const FALLBACK = "graphite";

/**
 * @typedef {object} Choices
 * @property {string} theme its name @property {boolean} [again] the person chose it although the file says so already: Herdr's own picker had covered it
 * @property {boolean} [glass] request translucent surfaces for the chosen theme
 * @property {string[]} themes those Herdr knows @property {{ ui_font?: string, font?: string }} fonts
 * @property {string[]} off kanade's mods that are off (mods.js) @property {string[]} right the mods of the right column that are on, in order
 * @property {string[]} there the folders of mods/ @property {string[]} lower the mods that stand in the lower half
 * @property {{ upper?: string | null, lower?: string | null }} active the page of each half @property {any} [now] the installed layout
 */

/** @param {any} theme a layout's `theme` @returns {string | null} its name, when it is the same light and dark */
export const themeOf = theme => typeof theme === "string" ? theme : theme && theme.light === theme.dark ? theme.light : null;

/** @param {Choices} c @param {string} requested */
function themeFor({ theme, themes, again, now }, requested) {
  const name = [requested, theme, "kanade-mocha"].find(name => themes.includes(name)) ?? FALLBACK, was = now?.theme;
  if (themeOf(was) !== name) return name;
  // Herdr forgets a click on the theme when the file changes that field: the same name, written the other way.
  return again ? typeof was === "string" ? { light: name, dark: name } : name : was;
}

/** @param {Record<string, any>} base @param {Choices} c @returns {Record<string, any>} */
export function compose(base, c) {
  const requested = themeVariant(c.theme, Boolean(c.glass));
  const { ui_font: _ui, font: _font, ...rest } = structured(base), /** @type {Record<string, any>} */ tree = { ...rest, theme: themeFor(c, requested), ...c.fonts };
  // Herdr paints the theme background under every block. Glass keeps that and the canvas
  // clear: only the pane paints the terminal surface, never the main block beneath it.
  if (requested !== c.theme && themeOf(tree.theme) === requested) {
    tree.window_blur = true;
    tree.terminal_opacity = 0;
    tree.background = "canvas";
    const main = find(tree, "main");
    main.background = "canvas";
    main.content.pane.background = "surface";
    delete main.content.pane.corners; // Herdr's corner cuts require an opaque backdrop.
    // Follow shows all four margins only for a split. The option controls their size,
    // never their visibility: Herdr would then refuse layout.show and layout.hide.
    const work = find(tree, "work");
    work.padding[0] = 0;
    work.children[work.children.indexOf(main)] = {
      id: "kanade-glass-panes", type: "column", resizable: false, children: [margin("kanade-work-top"), main, margin("kanade-work-bottom")],
    };
    for (const patch of Object.values(tree.options.pane_gaps.set)) {
      for (const id of GLASS_MARGINS) { patch[id] = { size: { px: patch.main.content.pane.gap } }; }
    }
  }
  const there = new Set(c.there), gone = new Set(c.off.flatMap(id => MODS[id]?.blocks ?? []));
  for (const node of nodes(tree)) {
    if (node.children) node.children = node.children.filter((/** @type {any} */ child) => !gone.has(child.id) && (!LOOSE.has(child.id) || there.has(child.content?.mod)));
  }
  const upper = find(tree, STACKS.upper), lower = find(tree, STACKS.lower), own = new Map(upper.children.map((/** @type {any} */ child) => [child.id, child]));
  // Hidden, someone else's mod that is gone doesn't keep the layout from starting. follow.js shows it.
  const pages = c.right.flatMap(id => own.get(id) ?? (Object.hasOwn(MODS, id) || !there.has(id) ? [] : [{ id, type: "block", hidden: true, content: { mod: id } }]));
  for (const [stack, half] of /** @type {const} */ ([[upper, "upper"], [lower, "lower"]])) {
    stack.children = pages.filter(page => c.lower.includes(page.id) === (half === "lower"));
    const has = (/** @type {unknown} */ id) => stack.children.some((/** @type {any} */ child) => child.id === id);
    const active = [c.active[half], find(c.now, stack.id)?.active, stack.children[0]?.id].find(has);
    if (active) stack.active = active; else delete stack.active;
  }
  if (Array.isArray(c.now?.link_handlers)) tree.link_handlers = c.now.link_handlers;
  return tree;
}

/** @template T @param {T} value @returns {T} */
const structured = value => JSON.parse(JSON.stringify(value));

/** The same content, whatever the order of the keys. Herdr keeps numbers in 32 bits: 0.12 comes back as 0.11999999731779099. @param {any} a @param {any} b @returns {boolean} */
export function same(a, b) {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") return Math.fround(a) === Math.fround(b);
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && same(a[key], b[key]));
}

/** Which mods open links is Herdr's to write, and the person's: never an edit. @param {any} a @param {any} b */
export const sameLayout = (a, b) => { const { link_handlers: _a, ...x } = a ?? {}, { link_handlers: _b, ...y } = b ?? {}; return Boolean(a && b) && same(x, y); };

/**
 * The layout without the mods Herdr docked by itself: it puts one with a "place" beside everything the first time it
 * sees its folder. They belong in the right column.
 * @param {any} tree @returns {{ tree: any, docked: string[] }}
 */
export function undock(tree) {
  /** @type {string[]} */ const docked = [];
  let at = tree;
  for (;;) {
    const kids = (at?.children ?? []).filter((/** @type {any} */ child) => {
      const mod = child?.type === "block" ? child.content?.mod : null, out = typeof mod === "string" && !mod.startsWith("kanade-");
      if (out) docked.push(mod);
      return !out;
    });
    if (!docked.length) return { tree, docked };
    if (at.id !== "root" && kids.length === 1) {
      // On top or below, it stands with our root in a new one, which took these with it.
      const root = { ...kids[0] };
      for (const key of ["options", "toast", "terminal_menu", "link_handlers"]) if (at[key] !== undefined) root[key] = at[key];
      if (root.id === "root") { at = root; continue; }
    }
    return { tree: { ...at, children: kids }, docked };
  }
}
