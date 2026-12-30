// The card of the machine, hung over its row in the foot: everything there is to know about it, on the measure that was
// pressed. It follows the figures while it is open. Lot 9's, though the folder is lot 3's.
import { div } from "gpui-kit";
import { List, isBlock } from "./list.js";
import { gaugeOf, linesOf, machineNow } from "./measures.js";
import { slide } from "./motion.js";
import { menuSlot, rowHeight } from "./row.js";
import { sizes, windowSize } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("./list.js").Item} Item @typedef {import("gpui-kit").Context} Context */

/** Its row: the card hangs from it, as its menu does. */
const SLOT = menuSlot("foot/machine");
const HEAD = 40, CORES = { h: 40, top: 6, tall: 28, most: 64 }, PAD = 6, APART = 4, EDGE = 8;

const some = (/** @type {number} */ n, /** @type {string} */ word) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** @param {number} hours */
const since = hours => hours < 1 ? "on for less than an hour" : `on for ${hours < 48 ? some(hours, "hour") : some(Math.floor(hours / 24), "day")}`;

/** A bar for each core, or for a few: the higher, the busier. @param {number[]} loads @returns {Item} */
function coresOf(loads) {
  const by = Math.ceil(loads.length / CORES.most), bars = Array.from({ length: Math.ceil(loads.length / by) }, (_, i) => { const own = loads.slice(i * by, (i + 1) * by); return own.reduce((a, b) => a + b, 0) / own.length; });
  return { key: "cores", h: CORES.h, draw: () => {
    const p = palette(), { x } = sizes();
    return div().relative().w_full().h(CORES.h).child(div().id("cores").absolute().left(x.name).right(x.end).top(CORES.top).h(CORES.tall).flex().items_end().gap(bars.length > 32 ? 1 : 3)
      .role("image").accessibility_label(`Load of each core: ${loads.map(load => `${load}%`).join(", ")}`)
      .children(bars.map((load, i) => slide(div().id(`core${i}`).flex_1().min_w(0).h(Math.max(2, CORES.tall * load / 100)).rounded(1).bg(p.muted), "height"))))
      .child(div().absolute().left(x.name).right(x.end).top(CORES.top + CORES.tall + 1).h(1).bg(p.border));
  } };
}

/** @param {string} on the measure to start on @returns {Item[]} */
function itemsOf(on) {
  const { reading, ill } = machineNow(), lines = linesOf(reading?.measures ?? []), rank = ["cpu", "mem", "swap", "disk", "gpu", "vram", "temp", "watts"], place = (/** @type {{ id: string }} */ x) => rank.indexOf(x.id.split(":")[0] ?? "");
  const card = reading?.measures.find((/** @type {any} */ m) => m.id === "gpu")?.name, front = lines.some(x => x.id === on) ? on : "cpu";
  /** @type {Item[]} */ const items = ill ? [{ key: "ill", icon: "unplug", name: ill.why, detail: ill.gone ? "no reading" : ill.age, keys: {} }] : reading ? [] : [{ key: "wait", icon: "hourglass", name: "Not read yet", ink: "low" }];
  for (const x of lines.sort((a, b) => place(a) - place(b))) {
    const cores = x.id === "cpu" && reading.cores ? `, ${some(reading.cores.length, "core")}` : "";
    // `keys`, though empty: the arrows stop on it, and there is nothing to press.
    items.push({ key: x.id, icon: x.icon, name: x.id === "gpu" && card ? card : x.name, detail: `${x.long || x.detail}${cores}`, ink: ill ? "low" : "rest", gauge: gaugeOf(x.left, x.limit), front: x.id === front, gap: items.length ? 4 : 0, keys: {} });
    if (cores) items.push(coresOf(reading.cores));
  }
  if (reading?.os) items.push({ key: "os", gap: 6, icon: "power", name: reading.os, detail: reading.up === null ? "" : since(reading.up) });
  return items;
}

/** Opens it, on one measure when it is given: an id of kanade.machine. @param {import("./foot.js").SideView} view @param {Context} cx @param {string} [measure] */
export function openCard(view, cx, measure = "cpu") {
  const run = (/** @type {(cx: Context) => void} */ f) => view.floats.call(f), close = (/** @type {Context} */ cx) => view.floats.close(cx);
  const top = new List({ id: "card-top", zone: "float", run }), list = new List({ id: "card", zone: "float", run }), width = sizes().float.card;
  const tall = itemsOf(measure).reduce((sum, item) => sum + (item.gap ?? 0) + (isBlock(item) ? item.h ?? 0 : rowHeight(item, sizes())), HEAD + PAD), most = (windowSize()?.height ?? 900) - 2 * EDGE;
  view.floats.custom(cx, SLOT, { width, label: "Machine", lists: () => [top, list], draw: cx => {
    const { name, icon } = machineNow();
    top.set([{ key: "top", h: HEAD, icon, name, head: true, ink: "front", pin: true, acts: [{ id: "close", icon: "x", name: "Close", act: close }], keys: { enter: close, space: close } }]);
    list.set(itemsOf(measure));
    return div().w(width).pb(PAD).child(top.draw(cx, { width })).child(list.scroll(cx, { width, max: most - HEAD - PAD }));
  } }, { x: 0, y: -Math.min(tall, most) - APART });
}
