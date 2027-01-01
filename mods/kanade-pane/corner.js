// Which pane stands in a corner of the window, and what it holds there while the column beside it is away: the window's
// buttons and the one of the right column at the top right, the one of the left column at the top left.
//
// panes() gives the panes of a tab in reading order: the first is always at the top left. The top right one is only in
// the machine's core document (pane-map.js), read when the panes change, once for all the heads, and never while the
// right column is open. Until the answer comes, the last tree is used without the panes that went. Without any tree
// (Windows has no sh, a machine is away), the first pane holds the buttons: always one place, and only one.
import { div } from "gpui-kit";
import { exec, layout, run, window } from "herdr";
import { Signal, listen } from "./bus.js";
import { tool } from "./float.js";
import { shortcut } from "./keys.js";
import { option } from "./options.js";
import { docValue, localId, paneMap, tabRoot, topPane } from "./pane-map.js";
import { sizes } from "./sizes.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("herdr").PaneInfo} Pane @typedef {import("./pane-map.js").PaneNode} PaneNode */
/** ms after a change: the document follows at once, but not a border being dragged. Then only while it isn't the right one. */
const READS = [60, 500], AGAIN = [1500, 5000];
/** Between two buttons; and the empty box that sets the column's apart. */
const GAP = 2, APART = 2;

/** @param {any} node @param {string} id @returns {any} */
function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) { const found = find(child, id); if (found) return found; }
  return null;
}
/** Whether a column of the layout is away: what the window shows, not what was asked for. @param {"sidebar" | "right"} id @param {any} [tree] */
export const away = (id, tree = layout()) => Boolean(find(tree, id)?.hidden);

/** The ids of a map, in reading order. @param {PaneNode | null} node @returns {string[]} */
const idsOf = node => node?.children ? node.children.flatMap(idsOf) : node?.pane ? [node.pane] : [];
/** A map without the panes that went. @param {PaneNode} node @param {Set<string>} there @returns {PaneNode | null} */
function prune(node, there) {
  if (!node.children) return node.pane && there.has(node.pane) ? node : null;
  const children = node.children.flatMap(child => prune(child, there) ?? /** @type {PaneNode[]} */ ([]));
  return children.length ? { ...node, children } : null;
}

/**
 * The pane at the top right of a tab. Pure.
 * @param {Pane[]} members its panes, in order @param {any} value the machine's document @param {string | null} machine
 * @returns {{ pane: string | null, sure: boolean }} `sure`: the document shows these very panes
 */
export function topRight(members, value, machine) {
  const whole = members.find(p => p.zoomed) ?? (members.length === 1 ? members[0] : null);
  if (whole || !members.length) return { pane: whole?.pane ?? null, sure: true };
  const ids = members.map(p => localId(p.pane, machine) ?? p.pane), map = paneMap(tabRoot(value, members[0].tab, machine));
  const top = map && topPane(prune(map, new Set(ids))), at = top ? ids.indexOf(top) : -1;
  return { pane: members[Math.max(0, at)].pane, sure: Boolean(map) && idsOf(map).join() === ids.join() };
}

// herdr-core is on the PATH that Herdr gives, not always under its short name.
const ASK = 'for core in hc herdr-core; do command -v "$core" >/dev/null 2>&1 && { printf "%s\\n" "$1" | "$core" connect; exit $?; }; done; exit 1';
/** The document where a machine keeps its tabs' splits. @param {string | null} machine @returns {Promise<any>} null: no answer */
export async function readDocument(machine) {
  if (window()?.platform === "windows") return null;
  try {
    const r = await exec("sh", ["-c", ASK, "kanade-pane", JSON.stringify({ jsonrpc: "2.0", id: 1, method: "doc.get", params: { name: "herdr-app", on: machine } })], { timeout: 3000 });
    return r.code === 0 ? docValue(r.stdout)?.value ?? null : null;
  } catch { return null; }
}

/** What the heads share: each sees the change, and the last one to speak reads for all. */
class Places {
  constructor() {
    /** @type {Map<string, any>} */ this.docs = new Map();
    /** The place changed. */ this.moved = new Signal();
    this.turn = 0;
  }
  /** @param {Pane[]} members @param {string | null} machine */
  top(members, machine) { return topRight(members, this.docs.get(machine ?? ""), machine); }

  /** Draws a head again whenever the place changes. In init(). @param {import("gpui-kit").AsyncContext} cx @returns {() => void} to call when it closes */
  follow(cx) { return listen(cx, this.moved, (_nothing, cx) => cx.notify()); }

  /** The panes changed. @param {Context} cx @param {() => Pane[]} members as they are when the answer comes @param {string | null} machine */
  stir(cx, members, machine) {
    if (window()?.platform === "windows") return;
    const turn = ++this.turn;
    [...READS, ...AGAIN].forEach((ms, n) => {
      cx.timer.after(ms, cx => {
        if (turn !== this.turn || (n >= READS.length && this.top(members(), machine).sure)) return;
        cx.spawn(async () => {
          const value = await readDocument(machine), was = this.top(members(), machine).pane;
          if (value) this.docs.set(machine ?? "", value);
          if (this.top(members(), machine).pane !== was) this.moved.send(null);
        });
      });
    });
  }
}
export const places = new Places();

/* ---------- what stands there ---------- */

/** On a Mac the system's own buttons stand over the layout: px from the pane's edge to what is beside them. */
const LIGHTS = 72, LEFT = 6;
/** From the pane's edge. The strip's buttons are at 10 and 14 px from the window's, 8 px further. */
const edge = (/** @type {boolean} */ own) => own ? 2 : 6;

/** Without a gap, each pane has a border of 1 px: its head begins inside. */
const line = () => option("pane_gaps") === "0" ? 1 : 0;

/** px that the head leaves to them on each side. @param {{ left: boolean, right: boolean }} at */
export function roomFor({ left, right }, s = sizes(), w = window()) {
  const own = Boolean(w?.buttons), group = s.act + (own ? 3 * (s.act + GAP) + APART + GAP : 0);
  return { left: left ? (w?.platform === "macos" ? LIGHTS : LEFT) + s.act : 0, right: right ? edge(own) + group : 0 };
}

/** @param {string} name @param {string} action */
const withKeys = (name, action) => { const keys = shortcut(action); return keys ? `${name} (${keys})` : name; };

/**
 * The buttons, over the head. They stand where those of the strip do: closing the column moves nothing under the pointer.
 * @param {{ left: boolean, right: boolean }} at @returns {import("gpui-kit").NativeElement[]}
 */
export function cornerButtons({ left, right }) {
  const s = sizes(), w = window(), own = Boolean(w?.buttons), inner = line(), top = (s.head - s.act) / 2 - inner, out = [];
  const one = (/** @type {string} */ id, /** @type {string} */ icon, /** @type {string} */ name, /** @type {string} */ command) => tool({ id, icon, name, size: s.act, zone: "sheet", act: () => { run(command); } });
  if (left) out.push(div().absolute().left((w?.platform === "macos" ? LIGHTS : LEFT) - inner).top(top).child(one("unfold", "panel-left", withKeys("Unfold the column", "kanade-core.fold"), "kanade-core.fold")));
  if (right) {
    const box = div().absolute().right(edge(own) - inner).top(top).flex().gap(GAP).child(one("column", "panel-right", withKeys("Show the right column", "kanade-core.right"), "kanade-core.right"));
    if (own) box.child(div().w(APART)).child(one("min", "minus", "Minimize", "window.minimize")).child(one("max", "square", w?.maximized ? "Restore" : "Maximize", "window.maximize")).child(one("shut", "x", "Close the window", "window.close"));
    out.push(box);
  }
  return out;
}
