// kanade-machine: processor, memory, disks and the rest, of the machine the current space is on. No interface. Lot 9.
//
// Block     `machine`, 0 px, always there; taken out of the layout when the mod is off, so it stops
// Commands  none
// Writes    kanade.machine, only when a figure shown changes: a shared value draws every mod again
//             { v: 1, on, reading, failed }
//             on       "" for this computer, else the machine's name: figures of another one than the current space's aren't shown
//             reading  null before the first one, or { os: "Fedora Linux 43" | null, up: hours | null, cores: [each one's load in %, by 10] | null, measures }
//               measures, in order, only those the machine has:
//                 { id: "cpu", left } { id: "gpu", left, name? }        left: what is free, in %
//                 { id: "vram" | "mem" | "swap", left, free, all }      free, all: in GB, rounded as they are drawn; "mem" may have `left` alone
//                 { id: "disk:<mount>", left, free, all, name: mount }  the system's first
//                 { id: "temp", value: °C, of: "CPU" | "GPU" }  { id: "watts", value, of: "system" | "chip" | "CPU" | "GPU" | "CPU+GPU" }
//             failed   null, or { why, since, at }: why, a few words that name nobody; since when it fails and when `reading` was
//                      read (null: never), in ms since the epoch. The figures aren't to be shown past 3 min of it (kanade-side/foot.js)
// Reads     spaces(), machines(); /proc, df and the like, there: exec with `on`. Nothing is sent, nothing is written there
// Files     main.js: when. collect.js: how a machine is asked. parse.js, sh.js: Power Tools', with licenses/. shown.js: what is published
//
// Every 10 s while Herdr is in front, every minute while it is only seen, nothing while it can't be. One that fails is asked less
// and less often, up to 5 min. A slow machine holds nothing back: each has its own turn, and only the current one is asked.
import { View, div } from "gpui-kit";
import { checking, machines, setShared, shared, spaces, window } from "herdr";
import { EXTRA_RETRY, Unreadable, detect, extras, read } from "./collect.js";
import { shownOf } from "./shown.js";

/** @typedef {import("gpui-kit").AsyncContext} AsyncContext */
/** `at`: when it was last asked; `good`: when it last answered. @typedef {{ info: import("./collect.js").Info | null, busy: boolean, at: number, fails: number, good: number | null, reading: import("./shown.js").Reading | null, failed: { why: string, since: number } | null, extra: number }} Machine */

const KEY = "kanade.machine";
const OFTEN = 10_000, CALM = 60_000, SELDOM = 300_000;
/** Older than that, a reading isn't one any more. */
const OLD = 180_000;

/** The current space's machine, "" for this computer. */
const machineNow = () => spaces().find(space => space.active)?.machine ?? "";
const layoutOf = (/** @type {string} */ name) => name ? machines().find(m => m.name === name)?.layout ?? "ready" : "ready";
const seen = () => window()?.visible !== false;

export default class MachineStats extends View {
  /** By name. Those of the spaces left behind keep their last figures a moment. @type {Map<string, Machine>} */ known = new Map();
  /** @type {import("gpui-kit").Task | null} */ timer = null;
  /** The space's machine and the window, as last drawn. */ sign = "";

  /** @param {string} name @returns {Machine} */
  of(name) {
    let m = this.known.get(name);
    if (!m) this.known.set(name, m = { info: null, busy: false, at: 0, fails: 0, good: null, reading: null, failed: null, extra: 0 });
    return m;
  }

  /** Says what is known, asks what is due, and comes back when the next one is. @param {AsyncContext} cx */
  turn(cx) {
    this.timer?.cancel(); this.timer = null;
    // render() starts again.
    if (!seen()) return;
    const name = machineNow(), m = this.of(name), layout = layoutOf(name), now = Date.now();
    if (layout === "unavailable") { m.failed = { why: "Offline", since: m.failed?.since ?? now }; m.fails = 0; m.at = 0; }
    this.publish(name);
    if (layout !== "ready") return;
    const due = m.at + (m.fails ? Math.min(SELDOM, OFTEN * 2 ** m.fails) : window()?.active ? OFTEN : CALM);
    if (!m.busy && now >= due) { this.ask(name, m, cx); return; }
    // Busy, its end comes back here.
    if (!m.busy) this.timer = cx.timer.after(Math.max(100, due - now), cx => this.turn(cx));
  }

  /** @param {string} name @param {Machine} m @param {AsyncContext} cx */
  ask(name, m, cx) {
    const on = name || null, wanted = () => seen() && machineNow() === name;
    m.busy = true;
    cx.spawn(async cx => {
      try {
        m.info ??= await detect(on, wanted);
        if (m.info && wanted()) {
          m.reading = shownOf(await read(on, m.info));
          m.good = Date.now(); m.failed = null; m.fails = 0;
        }
      } catch (e) {
        // What the error says may name the machine: it isn't repeated.
        m.failed = { why: e instanceof Unreadable || !on ? "Its figures can’t be read" : "No answer", since: m.failed?.since ?? Date.now() };
        m.fails++;
      }
      m.busy = false; m.at = Date.now();
      if (m.info?.once && !m.info.extra && !m.failed && m.at >= m.extra) { m.extra = m.at + EXTRA_RETRY; const { info } = m; cx.spawn(() => extras(on, info)); }
      this.turn(cx);
    });
  }

  /** @param {string} name */
  publish(name) {
    const { reading, failed, good } = this.of(name), now = Date.now(), until = failed?.since ?? now, old = until - (good ?? 0) > OLD || now - until > OLD;
    const next = { v: 1, on: name, reading: old ? null : reading, failed: failed && { ...failed, at: good } };
    if (JSON.stringify(next) !== JSON.stringify(shared(KEY))) setShared(KEY, next);
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    // Drawn again when the space, a machine or the window changes: what is due may be due now.
    const name = machineNow(), sign = checking() ? "" : `${name} ${layoutOf(name)} ${seen()} ${window()?.active}`;
    if (sign !== this.sign) { this.sign = sign; cx.timer.after(0, cx => this.turn(cx)); }
    return div();
  }
}
