// Every choice of the window by one name: whether it is at its default, taking it there, taking that back.
// An option shows its new value before settings.json has it: the file, then the layout, come a moment later.
import { focused, fonts, openOverlay, setShared, settings, shared, spaces, updates } from "herdr";
import { Signal } from "./bus.js";
import { columnChanged, columnReset, modsBack, ownMod, reordered, rightBack, sameFrom, turned } from "./column.js";
import { FONTS, OWN, readFonts, setFont } from "./fonts.js";
import { FOUND, KEY as MODS_KEY, isOn, readMods, setMods } from "./mods.js";
import { OPTIONS, SECTIONS, option, setOptions, themeVariant } from "./options.js";
import { detectedQuotas, hiddenIds, hiddenWindowIds, quotaWindowId, setHiddenQuotaWindows, setHiddenQuotas } from "./quota-hidden.js";
import { lowNow, pageNow, rightNow, setRight, withHeld, withoutMod } from "./right.js";
import { offerUndo } from "./undo.js";

/** @typedef {import("./options.js").OptionKey} OptionKey @typedef {import("./fonts.js").Which} Which */
/** A setting of lib/options.js, the mods of the right column together, the updates, one detected quota provider (`quota:<id>`, hidden in the foot) or one of its windows (`quota-window:<provider>\0<window>`, hidden on its own). @typedef {import("./options.js").SettingKey | "column" | "updates" | `quota:${string}` | `quota-window:${string}`} Key */

export const THEME = "kanade.theme", MODE = "kanade.updates";
/** The first one is the default. @type {[name: string, label: string][]} */
export const THEMES = [["kanade-mocha", "Mocha"], ["kanade-dark", "Dark"]];
export const MODES = /** @type {const} */ ({ notify: "Notify", auto: "Automatic", off: "Off" });
/** ms after which what Herdr says is right, whatever was chosen. */
export const LATE = 3000;

/** @param {string} key @returns {key is OptionKey} */
export const isOption = key => Object.hasOwn(OPTIONS, key);
/** @param {string} key */
export const modIn = key => key.startsWith("mod:") ? key.slice(4) : "";
/** @param {string} key @returns {string} the provider id of a `quota:<id>` key, or "" */
const quotaIn = key => key.startsWith("quota:") ? key.slice(6) : "";
/** @param {string} key @returns {string} the stored pair of a `quota-window:<provider>\0<window>` key, or "" */
const quotaWindowIn = key => key.startsWith("quota-window:") ? key.slice(13) : "";
const words = (/** @type {unknown} */ e) => e instanceof Error ? e.message : String(e);

/* ---------- the options ---------- */

class Choices {
  constructor() {
    /** Chosen, not in the layout yet. @type {Map<string, any>} */ this.pending = new Map();
    this.left = 0; this.asked = 0; /** @type {Promise<void>} */ this.queue = Promise.resolve();
    /** Why the last choice wasn't written, or "". */ this.trouble = "";
    /** Something was written, or couldn't be. @type {Signal<null>} */ this.said = new Signal();
  }
  /** @template {OptionKey} K @param {K} key @returns {(typeof OPTIONS)[K]["default"]} */
  of(key) {
    const now = option(key);
    if (!this.pending.has(key)) return now;
    if (!this.left && this.pending.get(key) === now) this.pending.delete(key);
    return this.pending.get(key) ?? now;
  }
  /** One write after the other: the last one wins. @param {Partial<Record<OptionKey, any>>} values */
  set(values) {
    // Core switches the theme file after the option takes effect. Don't flag that delay as a theme override.
    if (values.glass !== undefined) themed = Date.now();
    for (const [key, value] of Object.entries(values)) this.pending.set(key, value);
    // A copy that went in the middle of a write takes its answer with it: the next choice doesn't wait for that one.
    if (this.left && Date.now() - this.asked > LATE) { this.left = 0; this.queue = Promise.resolve(); }
    this.left++; this.asked = Date.now();
    this.queue = this.queue.then(() => setOptions(values)).then(() => { this.trouble = ""; }, e => {
      this.trouble = words(e);
      for (const [key, value] of Object.entries(values)) if (this.pending.get(key) === value) this.pending.delete(key);
    }).then(() => { this.left = Math.max(0, this.left - 1); this.said.send(null); });
  }
  /** Long after: Herdr has the last word. */
  settle() { if (!this.left) this.pending.clear(); }
}
/** One for all the copies: a write goes on while the window closes. */
export const choices = new Choices();

/** @param {OptionKey} key @param {any} value */
export function choose(key, value) {
  // Before the option: kanade-core looks at both.
  if (key === "follow" && value === "same") { const now = rightNow(), space = focused()?.space ?? ""; setRight(sameFrom(now, pageNow(space, now), lowNow(space, now))); }
  choices.set({ [key]: value });
}

/* ---------- the theme, the updates ---------- */

let themed = 0;
/** @returns {{ name: string, over: string }} `over`: the theme that Herdr's own picker put above ours */
export function themeNow() {
  const raw = /** @type {any} */ (shared(THEME))?.name, name = typeof raw === "string" && raw ? raw : THEMES[0][0], real = settings()?.theme;
  return { name, over: typeof real === "string" && real !== themeVariant(name, option("glass")) && Date.now() - themed > LATE ? real : "" };
}
/** @param {string} name */
export function setTheme(name) {
  // Covered, the default must be asked again: `at` says so.
  const plain = name === THEMES[0][0] && !themeNow().over;
  themed = Date.now();
  setShared(THEME, plain ? null : { v: 1, name, at: Date.now() });
}

/** What kanade-update does when nothing was chosen (defaultMode() of its release.js). @returns {keyof typeof MODES} */
export function modeAlone() { const herdr = updates(); return herdr?.mode === "off" || herdr?.off_because ? "off" : "notify"; }
/** @returns {keyof typeof MODES} */
export function modeNow() { const raw = /** @type {any} */ (shared(MODE)), mode = typeof raw === "string" ? raw : raw?.mode; return Object.hasOwn(MODES, mode) ? mode : modeAlone(); }
/** @param {string} mode */
export function setMode(mode) { setShared(MODE, mode === modeAlone() ? null : { v: 1, mode }); }

/* ---------- the mods ---------- */

const mods = () => shared(MODS_KEY), found = () => shared(FOUND), hold = () => withHeld(spaces().map(space => space.id));
/** @param {string} id @param {boolean} on */
export function turn(id, on) {
  if (!on) setRight(withoutMod(id));
  setMods(turned(mods(), found(), id, on));
}
/** Another order changes nothing of what is shown. @param {string[]} shown */
export function reorder(shown) { setRight(hold()); setMods(reordered(mods(), found(), shown)); }

/* ---------- any of them ---------- */

/** What a section holds, in its order. @param {string} section @returns {Key[]} */
export function keysOf(section) {
  if (section === "updates") return ["updates"];
  const keys = SECTIONS[section]?.keys ?? [];
  // The detected providers stand under Quotas, theirs to show or hide, each then its windows; none detected, none listed.
  if (section === "spaces") {
    const quotas = /** @type {Key[]} */ (detectedQuotas().flatMap(({ id, windows }) => [`quota:${id}`, ...windows.map(w => `quota-window:${quotaWindowId(id, w.id)}`)])), at = keys.indexOf("mod:quota");
    return at < 0 ? [...keys, ...quotas] : [...keys.slice(0, at + 1), ...quotas, ...keys.slice(at + 1)];
  }
  // It lists every mod, those of the left column too.
  return section === "mods" ? ["column", .../** @type {Key[]} */ (["mod:quota", "mod:machine"].filter(key => !keys.includes(/** @type {any} */ (key)))), ...keys] : keys;
}

/** @param {Key} key */
export function changed(key) {
  const mod = modIn(key);
  if (isOption(key)) return choices.of(key) !== OPTIONS[key].default;
  if (mod) return isOn(mod) !== ownMod(mod);
  if (quotaWindowIn(key)) return hiddenWindowIds().includes(quotaWindowIn(key));
  if (quotaIn(key)) return hiddenIds().includes(quotaIn(key));
  if (key === "theme") { const { name, over } = themeNow(); return name !== THEMES[0][0] || over !== ""; }
  if (key === "updates") return modeNow() !== modeAlone();
  return key === "column" ? columnChanged(mods()) : readFonts(shared(FONTS))[/** @type {Which} */ (key.slice(5))] !== undefined;
}

/** To the defaults, all at once. @param {Key[]} keys @returns {() => void} takes it back, but for what was chosen since */
export function toDefault(keys) {
  const list = keys.filter(changed), options = list.filter(isOption), was = new Map(options.map(key => [key, choices.of(key)]));
  const theme = themeNow(), raws = { fonts: readFonts(shared(FONTS)), mods: readMods(), right: rightNow().right, mode: modeNow() }, hiddenWas = hiddenIds(), quotas = list.map(quotaIn).filter(Boolean), windowsWas = hiddenWindowIds(), windows = list.map(quotaWindowIn).filter(Boolean);
  if (options.length) choices.set(Object.fromEntries(options.map(key => [key, OPTIONS[key].default])));
  if (quotas.length) setHiddenQuotas(hiddenWas.filter(id => !quotas.includes(id)));
  if (windows.length) setHiddenQuotaWindows(windowsWas.filter(id => !windows.includes(id)));
  for (const key of list) {
    if (key === "theme") setTheme(THEMES[0][0]);
    else if (key === "updates") setMode(modeAlone());
    else if (key === "column") { const next = columnReset(mods(), rightNow(), spaces().map(space => space.id)); setRight(next.right); setMods(next.mods); }
    else if (modIn(key)) turn(modIn(key), true);
    else if (key.startsWith("font:")) setFont(/** @type {Which} */ (key.slice(5)), OWN);
  }
  const left = { mods: readMods(), ...rightNow() };
  return () => {
    const still = list.filter(key => !changed(key)), back = still.filter(isOption), backQuotas = still.map(quotaIn).filter(Boolean), backWindows = still.map(quotaWindowIn).filter(Boolean);
    if (back.length) choices.set(Object.fromEntries(back.map(key => [key, was.get(key)])));
    // Re-hide only those still shown, beside whatever was hidden since.
    if (backQuotas.length) { const now = hiddenIds(); setHiddenQuotas([...now, ...backQuotas.filter(id => !now.includes(id))]); }
    if (backWindows.length) { const now = hiddenWindowIds(); setHiddenQuotaWindows([...now, ...backWindows.filter(id => !now.includes(id))]); }
    for (const key of still) {
      if (key === "theme") setTheme(theme.name);
      else if (key === "updates") setMode(raws.mode);
      else if (key.startsWith("font:")) { const which = /** @type {Which} */ (key.slice(5)); setFont(which, raws.fonts[which] ?? OWN); }
    }
    if (list.some(key => key === "column" || modIn(key))) {
      setMods(modsBack(mods(), raws.mods, left.mods));
      setRight(rightBack(rightNow().right, raws.right, left.right, left.on));
    }
  };
}

/** @type {(() => void) | null} */ let last = null;
/** A whole section, with an undo that outlives the window. @param {string} section @param {string} name */
export function reset(section, name) {
  const keys = keysOf(section);
  if (!keys.some(changed)) return;
  last = toDefault(keys);
  openOverlay({ mod: "kanade-settings", kind: "window", key: "kanade-settings-undo", frame: "none", at: { x: 0, y: 0 }, props: { undo: true } });
  offerUndo("kanade-settings", `${name}: back to the defaults`);
}
/** @returns {Promise<void>} once it is written */
export function takeBack() { const back = last; last = null; back?.(); return choices.queue; }

/** The families here, asked for once in a while: the list is long. @type {{ at: number, names: string[] }} */
let families = { at: 0, names: [] };
export function installed() {
  if (Date.now() - families.at > LATE) families = { at: Date.now(), names: fonts() };
  return families.names;
}
