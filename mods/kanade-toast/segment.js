// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// A few short values side by side, and a strip of icons or names: one plate that slides to what is chosen.
import { div } from "gpui-kit";
import { bar } from "./bar.js";
import { icon } from "./icon.js";
import { slide } from "./motion.js";
import { sizes } from "./sizes.js";
import { ruler, textWidth } from "./text.js";
import { palette, skin } from "./theme.js";

/** @typedef {import("gpui-kit").NativeElement} El @typedef {import("gpui-kit").Context} Context @typedef {import("./bar.js").State} State */
/** @typedef {{ value: string, choices: [value: string, label: string][], off?: boolean, set(value: string, cx: Context): void }} Seg */

const LEAST = 28, PAD = 18, TIGHT = 8;

/** The width of each choice: that of its text in the font in use. In less room than that, each gives up the same share of it. Pure. @param {number[]} texts @param {number} [max] */
export function choiceWidths(texts, max = Infinity) {
  const wide = texts.map(w => Math.max(LEAST, Math.ceil(w) + PAD)), sum = wide.reduce((a, b) => a + b, 0);
  if (sum <= max) return wide;
  const tight = texts.map(w => Math.max(LEAST, Math.ceil(w) + TIGHT)), least = tight.reduce((a, b) => a + b, 0);
  return least <= max ? tight : tight.map(w => Math.max(LEAST, Math.floor(w * max / least)));
}

/**
 * @param {Seg} seg @param {{ id: string, label: string, max?: number, on?: "popover" | "chrome", paint?: import("./theme.js").Palette }} o `max`: the room there is
 * @returns {{ el: El, width: number }}
 */
export function segment(seg, { id, label, max, paint: p = palette() }) {
  const s = sizes(), widths = choiceWidths(seg.choices.map(([, name]) => textWidth(name, s.small)), max), width = widths.reduce((a, b) => a + b, 0);
  const lefts = widths.map((_, i) => widths.slice(0, i).reduce((a, b) => a + b, 0)), at = seg.choices.findIndex(([value]) => value === seg.value);
  const el = div().id(id).relative().flex_none().w(width).h(s.seg).rounded(s.radius.row).bg(p.background).role("radio_group").accessibility_label(label);
  if (at >= 0) el.child(slide(div().id(`${id}/plate`).absolute().top(0).bottom(0).left(lefts[at]).w(widths[at]).rounded(s.radius.row).bg(p.raised).border(1).border_color(p.input), "left", "width"));
  el.children(seg.choices.map(([value, name], i) => {
    const on = i === at, ink = on ? p.foreground : p.muted, disabled = on ? p.muted : p.dim;
    const one = div().id(`${id}/${value}`).absolute().top(0).bottom(0).left(lefts[i]).w(widths[i]).px(3).rounded(s.radius.row).flex().items_center().justify_center()
      .role("radio_button").aria_selected(on).accessibility_label(name).text_size(s.small).line_height("20px").text_color(seg.off ? disabled : ink)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); if (!seg.off && !on) seg.set(value, cx); })
      .child(div().min_w(0).truncate().child(name));
    return seg.off ? one : one.hover(h => h.text_color(p.foreground));
  }));
  return { el: el.children(ruler(id)), width };
}

/** The choice beside the current one, for the arrows; null at the end. @param {Seg} seg @param {number} by */
export const beside = (seg, by) => seg.off ? null : seg.choices[seg.choices.findIndex(([value]) => value === seg.value) + by]?.[0] ?? null;

/** `label` alone: a name. `icon`: a square of `slot` px, `label` is its tooltip. `half`: shown in the lower half. @typedef {{ key: string, label?: string, icon?: import("./icon.js").Glyph, state?: State | null, title?: string }} Plate */

/** Where each plate stands. Pure but for the font. @param {Plate[]} items @param {number} slot @returns {{ left: number, width: number }[]} */
export function platePlaces(items, slot) {
  const s = sizes();
  let left = 0;
  return items.map(item => {
    const width = item.icon ? slot : Math.ceil(textWidth(item.label ?? "", s.text)) + 20, at = { left, width };
    left += width;
    return at;
  });
}

/**
 * A strip: the icons of the right column, the sections of the settings.
 * @param {{ id: string, label?: string, items: Plate[], on: string | null, low?: string | null, slot?: number, height?: number, zone?: import("./theme.js").Zone, ring?: string | null,
 *   pick(key: string, e: import("gpui-kit").ClickEvent, cx: Context): void, menu?(key: string): import("./float.js").MenuSpec, floats?: import("./float.js").Floats }} o
 * `on`: under the plate, `low`: under half a plate; `ring`: the one with the keyboard
 * @returns {El}
 */
export function plates({ id, label = "", items, on, low = null, slot = sizes().slot, height = sizes().row, zone = "nav", ring = null, pick, menu, floats }) {
  const s = sizes(), p = palette(), k = skin(zone, p), places = platePlaces(items, slot), at = items.findIndex(item => item.key === on), r = s.radius.row;
  const total = places.length ? places[places.length - 1].left + places[places.length - 1].width : 0;
  const el = div().id(id).relative().flex_none().w(total).h(height).role("tab_list").accessibility_label(label);
  if (at >= 0) el.child(slide(div().id(`${id}/plate`).absolute().top(1).bottom(1).left(places[at].left + 1).w(places[at].width - 2).rounded(r).bg(k.front), "left", "width"));
  return el.children(items.map((item, i) => {
    const here = item.key === on, half = item.key === low, slotId = `${id}/${item.key}`, words = item.title ?? item.label ?? item.key;
    const one = div().id(slotId).absolute().top(0).left(places[i].left).w(places[i].width).h(height).role("tab").aria_selected(here).accessibility_label(words)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((e, cx) => { cx.stop_propagation(); pick(item.key, e, cx); });
    if (menu && floats) one.on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); floats.open(cx, slotId, menu(item.key)); }).child(floats.slot(slotId));
    if (!here) one.child(div().absolute().top(1).bottom(1).left(1).right(1).rounded(r).hover(h => h.bg(k.hover)).id(`${slotId}/hover`));
    // The lower half's: only the foot of a plate.
    if (half) one.child(div().absolute().left(1).right(1).bottom(1).h(11).rounded(r).bg(p.raised));
    if (item.icon) one.tooltip(words).child(div().absolute().left((slot - 16) / 2).top((height - 16) / 2).child(icon(item.icon, { ink: here ? p.accent : half ? p.foreground : p.muted })));
    else one.child(div().absolute().inset_0().flex().items_center().justify_center().text_size(s.text).line_height("20px").text_color(here ? p.foreground : p.muted).child(item.label ?? ""));
    if (item.state !== undefined) one.child(bar(item.state, { id: `${slotId}/bar`, h: height, left: 3, paint: p, s }));
    if (ring === item.key) one.child(div().absolute().top(1).bottom(1).left(1).right(1).rounded(r).border(2).border_color(p.accent));
    return one;
  })).children(ruler(id));
}
