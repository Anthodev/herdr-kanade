// The sections and their rows, drawn from the table of lib/options.js: an option added there shows here by itself.
import { LATE, THEMES, changed, choices, choose, isOption, modIn, setTheme, themeNow, toDefault } from "./choices.js";
import { fontRows } from "./font-section.js";
import { MODS, isOn } from "./mods.js";
import { modRow, modRows } from "./mods-section.js";
import { OPTIONS, SECTIONS, idle, said } from "./options.js";
import { detectedQuotas, hiddenIds, hiddenWindowIds, quotaWindowId, toggleQuota, toggleQuotaWindow } from "./quota-hidden.js";
import { updateRows } from "./update-section.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("./list.js").Item} Item @typedef {import("./row.js").RowSpec} RowSpec @typedef {import("./choices.js").Key} Key @typedef {import("./options.js").OptionKey} OptionKey */
/** What the rows need of the window. `open`: what is unfolded; `finding`: the field that is written in; `find`: what each looks for; `all`: the long list whole; `held`: the order of the mods while one is in the hand. @typedef {{ open: Record<string, boolean>, finding: string, find: Record<string, string>, all: Record<string, boolean>, held: string[] | null, inside: boolean, kept: string[], flip(key: string, cx: Context): void, pick(f: () => void, cx: Context, row?: string): void }} Win */

/** Those there are now. @returns {{ id: string, name: string }[]} */
export const sectionsNow = () => [...Object.entries(SECTIONS).map(([id, { name }]) => ({ id, name })), { id: "updates", name: "Updates" }];

/** Room above every row of a page, and more where a group of indented rows ends. An explicit `gap` on a row wins by being larger. */
export const ROW_GAP = 6, GROUP_GAP = 12;
/** @param {Item[]} rows @returns {Item[]} */
export function spaced(rows) {
  return rows.map((row, i) => {
    let gap = Math.max(row.gap ?? 0, ROW_GAP);
    if (i > 0 && (row.lv ?? 0) === 0 && ((rows[i - 1].lv ?? 0) > 0)) gap = Math.max(gap, GROUP_GAP);
    return gap === (row.gap ?? 0) ? row : { ...row, gap };
  });
}

/** The way back of a row, beside its value: under the pointer, by Delete, in its menu. @param {Key} key @param {RowSpec} row @param {Win} w @returns {RowSpec} */
export function withBack(key, row, w) {
  if (!changed(key)) return row;
  const back = (/** @type {Context} */ cx) => w.pick(() => { toDefault([key]); }, cx);
  return { ...row, aside: true, acts: [{ id: "back", icon: "rotate-ccw", name: "Back to default", act: back }], keys: { ...row.keys, delete: back, backspace: back },
    menu: { label: row.name, rows: m => [{ key: "back", icon: "rotate-ccw", name: "Back to default", detail: "Del", act: m.go(back) }] } };
}

/** @param {OptionKey} key @param {Win} w @param {0 | 1} lv @returns {Item[]} */
function optionRows(key, w, lv) {
  const o = /** @type {import("./options.js").Switch | import("./options.js").Choice} */ (OPTIONS[key]), value = choices.of(key), id = `o-${key}`, why = idle(key, { machine: isOn("machine"), quick: isOn("quick") });
  const set = (/** @type {any} */ next, /** @type {Context} */ cx) => w.pick(() => choose(key, next), cx, id);
  /** @type {RowSpec} */ const base = { key: id, lv, icon: o.icon, name: o.label, desc: why || o.description, ...(why && { ink: "low" }) };
  const row = (/** @type {Partial<RowSpec>} */ more) => why ? { ...base, ...more, act: undefined } : withBack(key, { ...base, ...more }, w);
  if (o.kind === "switch") return [row({ detail: value ? "On" : "Off", check: Boolean(value), act: cx => set(!value, cx) })];
  const all = o.choices;
  if (all.length < 5) {
    const next = all[(all.findIndex(choice => choice.value === value) + 1) % all.length].value;
    return [row({ act: cx => set(next, cx), seg: { value: String(value), choices: all.map(({ value, label }) => [value, label]), off: Boolean(why), set } })];
  }
  const flip = (/** @type {Context} */ cx) => w.flip(id, cx), open = Boolean(w.open[id]);
  return [{ ...row({ detail: said(key, value) }), act: flip, unfold: flip, open },
    ...open ? all.map(choice => /** @type {Item} */ ({ key: `${id}=${choice.value}`, lv: lv + 1, icon: choice.value === "off" ? "x" : o.icon, name: choice.label, state: choice.value === value ? "chosen" : null, act: cx => set(choice.value, cx) })) : []];
}

/** @param {Win} w @returns {Item} */
function themeRow(w) {
  const { name, over } = themeNow(), at = THEMES.findIndex(([theme]) => theme === name), set = (/** @type {string} */ next, /** @type {Context} */ cx) => { w.pick(() => setTheme(next), cx); cx.timer.after(LATE + 50, cx => cx.notify()); };
  return withBack("theme", { key: "o-theme", icon: "palette", name: "Theme", desc: over ? `Herdr shows “${over}” now. Choose one to come back to it.` : undefined,
    act: cx => set(THEMES[over ? Math.max(0, at) : (at + 1) % THEMES.length][0], cx), seg: { value: over ? "" : name, choices: THEMES, set } }, w);
}

/** @param {Win} w @returns {Item[]} */
function quotaRows(w) {
  const ids = hiddenIds(), wins = hiddenWindowIds();
  return detectedQuotas().flatMap(({ id, name, windows }, first) => {
    const hidden = ids.includes(id), rowId = `o-quota:${id}`;
    // A window is hidden on its own, under its provider. Under a hidden provider its row reads "With provider" and cannot be toggled: the provider comes first, and the window's own choice — kept as it stands — applies when it returns.
    const windowRow = (/** @type {{ id: string, name: string }} */ win) => {
      const pair = quotaWindowId(id, win.id), hiddenWin = wins.includes(pair), rowKey = `o-quota-window:${pair}`;
      return withBack(`quota-window:${pair}`, { key: rowKey, lv: 2, icon: hidden || hiddenWin ? "eye-off" : "eye", name: win.name, detail: hidden ? "With provider" : hiddenWin ? "Hidden" : "Visible", check: !hidden && !hiddenWin, ...(hidden && { desc: "The provider is hidden; this window's own choice stands.", ink: "low" }), act: hidden ? undefined : cx => w.pick(() => toggleQuotaWindow(id, win.id), cx, rowKey) }, w);
    };
    // Folded by default: windows show only while the provider is unfolded (its chevron, or Right). The row's own press — and Enter and Space — still only shows or hides the provider; unfolding never reads as a visibility choice. A provider with no window has nothing to unfold, so it carries no chevron at all.
    const has = windows.length > 0, open = has && Boolean(w.open[rowId]), unfold = (/** @type {Context} */ cx) => w.flip(rowId, cx);
    return [withBack(`quota:${id}`, { key: rowId, lv: 1, icon: hidden ? "eye-off" : "eye", name, detail: hidden ? "Hidden" : "Visible", check: !hidden, act: cx => w.pick(() => toggleQuota(id), cx, rowId), ...(first === 0 && { gap: 10 }), ...(has && { unfold, open, title: `${name}: unfold to choose its windows` }) }, w), ...(has && open ? windows.map(windowRow) : [])];
  });
}

/** @param {Key} key @param {Win} w @param {string} section @returns {Item[]} */
function rowsOf(key, w, section) {
  const mod = modIn(key);
  if (isOption(key)) return optionRows(key, w, section === "mods" ? 1 : 0);
  if (mod) return Object.hasOwn(MODS, mod) ? [{ ...modRow({ id: mod, own: true, on: isOn(mod), gone: false, author: "Kanade" }, w), ...(section === "spaces" && { gap: GROUP_GAP }) }] : [];
  return key === "theme" ? [themeRow(w)] : fontRows(/** @type {any} */ (key.slice(5)), w);
}

/** @param {string} section @param {Win} w @returns {Item[]} */
export function rowsIn(section, w) {
  if (section === "updates") return spaced(updateRows(w));
  const keys = SECTIONS[section]?.keys ?? [], rows = keys.flatMap(key => {
    const rows = rowsOf(key, w, section);
    return key === "mod:quota" ? [...rows, ...quotaRows(w)] : rows;
  });
  return spaced(section === "mods" ? modRows(rows, w) : rows);
}
