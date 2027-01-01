// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// What the person can choose. The window of settings is drawn from this table and the layout declares the same one
// (layoutOptionsOf()), so they can't disagree. The theme, the fonts and the mods are chosen there too, but live
// elsewhere: `app.theme`, `kanade.fonts`, `kanade.mods`.
import { layoutOptions, shared } from "herdr";
import { editSettings } from "./settings.js";
import { sizesOf } from "./sizes.js";

/** @typedef {{ kind: "switch", label: string, icon: string, default: boolean, description?: string, set?: Record<string, any> }} Switch */
/** @typedef {{ kind: "choice", label: string, icon: string, default: string, choices: { value: string, label: string }[], description?: string, set?: Record<string, any> }} Choice */

/** @param {string} label @param {string} icon @param {[string, string][]} choices @param {string} def @param {{ description?: string, set?: Record<string, any> }} [more] @returns {Choice} */
const one = (label, icon, choices, def, more) => ({ kind: "choice", label, icon, default: def, choices: choices.map(([value, label]) => ({ value, label })), ...more });
/** @param {string} label @param {string} icon @param {boolean} def @param {{ description?: string }} [more] @returns {Switch} */
const yes = (label, icon, def, more) => ({ kind: "switch", label, icon, default: def, ...more });

const pane = (/** @type {any} */ look) => ({ main: { content: { pane: look } } });
const C = sizesOf("compact"), N = sizesOf("normal");
const px = (/** @type {number} */ n) => ({ size: { px: n } });

/** @satisfies {Record<string, Switch | Choice>} */
export const OPTIONS = {
  glass: yes("Glass", "layers", false, { description: "Translucent panels and terminals. Blur depends on your system." }),
  density: one("Density", "rows-4", [["normal", "Normal"], ["compact", "Compact"]], "normal", {
    description: "Compact fits about one row more in every seven.",
    set: { compact: { ...pane({ header: { height: C.head } }), "right-head": px(11 + C.row + 6 + C.row), "low-head": px(C.row + 6), "right-foot": px(C.row + 16) } } }),
  // At 0 the panes would run into each other: a line stands between them.
  pane_gaps: one("Gaps between panes", "columns-3", [["0", "None"], ["4", "4"], ["8", "8"], ["12", "12"]], "8", {
    set: { 0: pane({ gap: 0, corners: null, border: { width: 1, color: "border" } }), 4: pane({ gap: 4 }), 12: pane({ gap: 12 }) } }),
  motion: yes("Motion", "wind", true),
  hide_names: yes("Hide names", "eye-off", false, { description: "Other words in place of yours, to share the screen." }),
  tabs: one("Tabs", "list-tree", [["every", "Every space"], ["current", "Current space"]], "current", { description: "Other spaces show activity. Click the count to see idle agents." }),
  helpers: one("Sub-agents", "network", [["everywhere", "Everywhere"], ["current", "Current space"], ["folded", "Folded"]], "everywhere", { description: "Folded, their tab says how many there are and what they need." }),
  branch: one("Branch", "git-branch", [["hidden", "Hidden"], ["beside", "Beside the name"]], "hidden"),
  fold_to: one("Folded column", "panel-left", [["icons", "Icons"], ["nothing", "Nothing"]], "icons", { description: "What is left of the left column when it is folded." }),
  measures: one("Machine row", "gauge", [["tightest", "Tightest"], ["all", "All"]], "tightest", { description: "The measure with the least room left, or one gauge for each." }),
  strip: one("Icon strip", "panel-top", [["top", "Top"], ["bottom", "Bottom"]], "top", {
    set: { bottom: { "right-head": px(11 + N.row), "right-foot": { hidden: false } } } }),
  follow: one("Shown mod", "pin", [["space", "Per space"], ["same", "Same everywhere"]], "space"),
  quick_size: one("Quick terminal size", "maximize-2", [["60", "60%"], ["70", "70%"], ["75", "75%"]], "70"),
};

/** @typedef {keyof typeof OPTIONS} OptionKey */
/** `theme`, `font:ui`, `font:mono` and `mod:<id>` are chosen elsewhere than in the options. @typedef {OptionKey | "theme" | "font:ui" | "font:mono" | "mod:quota" | "mod:machine" | "mod:quick"} SettingKey */

/** The sections of the settings, in order. "mods" also lists every mod (mods.js). @type {Record<string, { name: string, keys: SettingKey[] }>} */
export const SECTIONS = {
  look: { name: "Look", keys: ["theme", "glass", "font:ui", "font:mono", "density", "pane_gaps", "motion", "hide_names"] },
  spaces: { name: "Spaces", keys: ["tabs", "helpers", "branch", "fold_to", "mod:quota", "mod:machine", "measures"] },
  right: { name: "Right column", keys: ["strip", "follow"] },
  mods: { name: "Mods", keys: ["mod:quick", "quick_size"] },
};

/** The picker keeps the base name; only the layout uses the variant. @param {string} name @param {boolean} glass */
export const themeVariant = (name, glass) => glass && (name === "kanade-mocha" || name === "kanade-dark") ? `${name}-glass` : name;

/** Whether a value is one of an option's. @param {string} key @param {unknown} value */
export function valid(key, value) {
  if (!Object.hasOwn(OPTIONS, key)) return false;
  const o = /** @type {Record<string, Switch | Choice>} */ (OPTIONS)[key];
  return o.kind === "switch" ? typeof value === "boolean" : o.choices.some(choice => choice.value === value);
}

/** The value now, the default when there is none. @template {OptionKey} K @param {K} key @returns {(typeof OPTIONS)[K]["default"]} */
export function option(key) {
  const value = layoutOptions()?.[key];
  return /** @type {any} */ (valid(key, value) ? value : OPTIONS[key].default);
}

/** A value in words. @param {OptionKey} key @param {unknown} [value] */
export function said(key, value = option(key)) {
  const o = /** @type {Switch | Choice} */ (OPTIONS[key]);
  return o.kind === "switch" ? value ? "On" : "Off" : o.choices.find(choice => choice.value === value)?.label ?? "";
}

/** The layout's name in settings.json. */
export const layoutName = () => String(shared("layout") ?? "herdr-kanade");

/** settings.json with these choices; a default is taken out of it. Pure: false when nothing changes. @param {Record<string, any>} data @param {string} layout @param {Partial<Record<OptionKey, any>>} choices */
export function withOptions(data, layout, choices) {
  const own = { ...data.layouts?.[layout] };
  let changed = false;
  for (const [key, value] of Object.entries(choices)) {
    if (!valid(key, value)) throw new Error(`${key} can't be ${JSON.stringify(value)}`);
    if (value === OPTIONS[/** @type {OptionKey} */ (key)].default) { if (key in own) { delete own[key]; changed = true; } } else if (own[key] !== value) { own[key] = value; changed = true; }
  }
  if (!changed) return false;
  data.layouts = { ...data.layouts, [layout]: own };
  if (!Object.keys(own).length) delete data.layouts[layout];
  if (!Object.keys(data.layouts).length) delete data.layouts;
  return true;
}

/** Applies at once, in the layout shown. Rejects when settings.json can't be written. @template {OptionKey} K @param {K} key @param {(typeof OPTIONS)[K]["default"]} value */
export const setOption = (key, value) => setOptions(/** @type {any} */ ({ [key]: value }));
/** Several at once: a reset, an undo. @param {Partial<Record<OptionKey, any>>} choices */
export const setOptions = choices => editSettings(data => withOptions(data, layoutName(), choices));

/** Why an option does nothing now, or "". It keeps its value and says so. @param {OptionKey} key @param {{ machine?: boolean, quick?: boolean }} on which of these mods are on */
export function idle(key, { machine = true, quick = true } = {}) {
  if (key === "measures" && !machine) return "The machine row is off.";
  return key === "quick_size" && !quick ? "The quick terminal is off." : "";
}

/** The `options` of the layout file. @returns {Record<string, any>} */
export function layoutOptionsOf() {
  return Object.fromEntries(Object.entries(/** @type {Record<string, any>} */ (OPTIONS)).map(([key, { icon: _icon, ...rest }]) => [key, rest]));
}
