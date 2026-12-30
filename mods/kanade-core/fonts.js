// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The two fonts, the interface's and the terminals'. A layout's option can't hold them (six fixed values at most):
// the choice is shared `kanade.fonts`, and kanade-core writes the layout's `ui_font` and `font` from it.
import { fonts, setShared, shared } from "herdr";

export const FONTS = "kanade.fonts";
/** Both come with Herdr. */
export const DEFAULTS = { ui: "Geist", mono: "JetBrains Mono" };
/** "Same as Herdr": the layout says nothing and settings.json decides. No family starts with "@". */
export const SAME = "@herdr";
/** Kanade's own. */
export const OWN = "@kanade";
const BUNDLED = ["Geist", "Geist Mono", "JetBrains Mono"];

/** @typedef {"ui" | "mono"} Which */
/** `ui`, `mono`: SAME, or a family; absent, kanade's own. @typedef {{ v: 1, ui?: string, mono?: string }} FontChoices */

/** @param {unknown} raw @returns {FontChoices} */
export function readFonts(raw) {
  const kept = /** @type {any} */ (raw), text = (/** @type {unknown} */ value) => typeof value === "string" && value.trim() && value !== OWN ? value : undefined;
  if (kept?.v !== 1) return { v: 1 };
  const ui = text(kept.ui), mono = text(kept.mono);
  return { v: 1, ...(ui && { ui }), ...(mono && { mono }) };
}

/**
 * What a choice comes to on this machine. A family that is gone gives the default back, and the choice is kept.
 * @param {Which} which @param {unknown} raw shared(FONTS) @param {string[]} installed fonts()
 * @returns {{ choice: string, family: string | null, missing: boolean }} `choice`: OWN, SAME or a family; `family`: null, Herdr's own setting
 */
export function fontNow(which, raw, installed) {
  const choice = readFonts(raw)[which];
  if (!choice) return { choice: OWN, family: DEFAULTS[which], missing: false };
  if (choice === SAME) return { choice, family: null, missing: false };
  const here = installed.includes(choice) || BUNDLED.includes(choice);
  return { choice, family: here ? choice : DEFAULTS[which], missing: !here };
}

/** The fields of the layout's root; one left out is Herdr's to decide. @param {unknown} raw @param {string[]} installed @returns {{ ui_font?: string, font?: string }} */
export function fontFields(raw, installed) {
  const ui = fontNow("ui", raw, installed).family, mono = fontNow("mono", raw, installed).family;
  return { ...(ui && { ui_font: ui }), ...(mono && { font: mono }) };
}

/** The choices with one changed; OWN takes it out. @param {unknown} raw @param {Which} which @param {string} choice @returns {FontChoices} */
export function withFont(raw, which, choice) {
  const { [which]: _old, ...rest } = readFonts(raw);
  return /** @type {FontChoices} */ ({ ...rest, v: 1, ...(choice !== OWN && choice.trim() && { [which]: choice }) });
}

const FIXED = /mono|code|courier|consol|hack|terminal|typewriter|fixed|iosevka|menlo|term\b/i;

/** What to choose from: kanade's own, Herdr's, then every family, those that look right for a terminal first. @param {Which} which @param {unknown} raw @param {string[]} installed @returns {{ value: string, label: string, detail?: string, missing?: boolean }[]} */
export function fontList(which, raw, installed) {
  const { choice, missing } = fontNow(which, raw, installed), all = [...new Set([...installed, ...BUNDLED])].sort((a, b) => a.localeCompare(b));
  const first = all.filter(name => FIXED.test(name) === (which === "mono")), rest = all.filter(name => !first.includes(name));
  return [
    { value: OWN, label: DEFAULTS[which], detail: "default" }, { value: SAME, label: "Same as Herdr" },
    ...(missing ? [{ value: choice, label: choice, detail: "not installed", missing: true }] : []),
    ...[...first, ...rest].filter(name => name !== DEFAULTS[which]).map(name => ({ value: name, label: name })),
  ];
}

/** A choice in words. @param {Which} which @param {unknown} [raw] @param {string[]} [installed] */
export function fontSaid(which, raw = shared(FONTS), installed = fonts()) {
  const { choice, missing } = fontNow(which, raw, installed);
  if (choice === OWN) return DEFAULTS[which];
  return choice === SAME ? "Same as Herdr" : missing ? `${choice}, not installed` : choice;
}

/** Keeps a choice; kanade-core applies it. @param {Which} which @param {string} choice OWN, SAME or a family */
export function setFont(which, choice) {
  const next = withFont(shared(FONTS), which, choice);
  if (JSON.stringify(next) !== JSON.stringify(readFonts(shared(FONTS)))) setShared(FONTS, next);
}
