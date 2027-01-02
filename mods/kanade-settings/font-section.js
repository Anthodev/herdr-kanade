// The two fonts: a row for each, and under it a field and the families of this machine, each with a few signs of its own.
import { shared } from "herdr";
import { installed } from "./choices.js";
import { DEFAULTS, FONTS, fontList, fontNow, fontSaid, setFont } from "./fonts.js";
import { withBack } from "./sections.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("./list.js").Item} Item @typedef {import("./row.js").RowSpec} RowSpec @typedef {import("./fonts.js").Which} Which @typedef {import("./sections.js").Win} Win */
/** `sample`: a few signs in that family, at the end of the row. @typedef {RowSpec & { sample?: { family: string, text: string } }} FontRow */
/** @typedef {{ value: string, label: string, detail?: string, missing?: boolean }} Family */

/** What is shown before a letter is typed: the section stays short. */
const FEW = 8;
export const SAMPLE = 150;
const TEXT = { ui: "Quick fox 0123", mono: "0O 1lI {} => 42" };

/** The families that answer to what is typed; else the first ones, with the one chosen. Pure. @param {Family[]} list @param {string} find @param {string} choice @param {boolean} all */
export function familiesFor(list, find, choice, all) {
  const terms = find.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length) return list.filter(({ label }) => terms.every(term => label.toLowerCase().includes(term)));
  if (all) return list;
  const head = list.findIndex(({ value, missing }) => !value.startsWith("@") && !missing), few = (head < 0 ? list.length : head) + FEW;
  return list.filter(({ value }, i) => i < few || value === choice);
}

/** @type {Map<string, { from: string[], raw: string, list: Family[] }>} */
const lists = new Map();
/** Sorted once: there can be hundreds. @param {Which} which @returns {Family[]} */
function listFor(which) {
  const from = installed(), raw = JSON.stringify(shared(FONTS) ?? null), kept = lists.get(which);
  if (kept?.from === from && kept.raw === raw) return kept.list;
  const list = fontList(which, shared(FONTS), from);
  lists.set(which, { from, raw, list });
  return list;
}

/** @param {Which} which @param {Win} w @returns {Item[]} */
export function fontRows(which, w) {
  const key = `o-font:${which}`, { choice, missing } = fontNow(which, shared(FONTS), installed()), open = Boolean(w.open[key]), flip = (/** @type {Context} */ cx) => w.flip(key, cx);
  const row = withBack(`font:${which}`, { key, icon: "type", name: which === "ui" ? "Interface font" : "Terminal font", detail: fontSaid(which, shared(FONTS), installed()), act: flip, unfold: flip, open,
    desc: missing ? `${DEFAULTS[which]} stands in for it until it comes back.` : undefined }, w);
  if (!open) return [row];
  const find = w.find[key] ?? "", all = listFor(which), list = familiesFor(all, find, choice, Boolean(w.all[key])), field = `${key}/find`;
  const pick = (/** @type {string} */ value) => (/** @type {Context} */ cx) => w.pick(() => setFont(which, value), cx);
  /** @type {FontRow[]} */ const rows = list.map(({ value, label, detail, missing }) => ({ key: `${key}=${value}`, lv: 1, name: label, detail, state: value === choice ? "chosen" : null, ...(missing && { ink: "low" }), act: pick(value), end: SAMPLE + 12,
    ...(!missing && value !== "@herdr" && { sample: { family: value.startsWith("@") ? DEFAULTS[which] : value, text: TEXT[which] } }) }));
  return [row,
    { key: field, lv: 1, icon: "search", name: find || "Find a font", ink: "low", act: cx => { w.finding = field; cx.notify(); },
      edit: w.finding === field ? { value: find, hint: "Find a font", label: "Find a font",
        typed: (text, cx) => { w.find[key] = text; cx.notify(); },
        // Enter takes the first one; Escape forgets what was typed.
        save: (text, stay, cx) => { w.find[key] = text ?? ""; if (!stay) w.finding = ""; else if (text?.trim() && list.length) pick(list[0].value)(cx); cx.notify(); } } : null },
    ...rows,
    ...(list.length ? [] : [/** @type {Item} */ ({ key: `${key}/none`, lv: 1, name: `No font called “${find.trim()}”`, ink: "low" })]),
    ...(find.trim() || list.length === all.length ? [] : [/** @type {Item} */ ({ key: `${key}/all`, lv: 1, gap: 12, icon: "chevrons-up-down", name: `All ${all.length} fonts`, act: cx => { w.all[key] = true; cx.notify(); } })]),
  ];
}
