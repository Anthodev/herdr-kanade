// kanade-quota: what is left of each provider's plan. No interface: kanade-side/foot.js draws it. Lot 9.
//
// Block     `quota`, 0 px, always there; taken out of the layout when the mod is off, so it stops
// Commands  refresh: asks them all again, unless it was less than 30 s ago or one said it was asked too often
// Writes    kanade.quota, only when what is shown changes: a shared value draws every mod again
//             { v: 1, providers: [{ id, name, plan, windows, failed }] }, in the order of the rows; one that isn't installed, isn't
//             signed in or has no limits isn't there
//             id       "claude", "codex", "opencode-go", "antigravity"      plan  as the provider says it ("max"), or null
//             windows  [{ id, name: "5 hours" | "Week" | "Opus, week"…, left: %, resets: s since the epoch | null }], the provider's
//                      main one first; empty once they are too old. Past `resets`, a figure is that of the window before: not to be shown
//             failed   null, or { why, since, at }: why, one of report.js's WHY, never the provider's own words; since when it
//                      fails and when `windows` was read (null: never), in ms since the epoch. Not to be shown past 3 min of it
//           Never a token, an account nor an address
// Reads     on this computer, whatever the space's machine: the plan is the person's. It runs helpers/<provider>.sh, which run
//           `claude`, `codex app-server` and agy, each signing in by itself, or ask https://opencode.ai with the Go key
// Files     main.js: when. collect.js: what is known, and what is published. providers.js, report.js: what the answers mean.
//           helpers/: how they are asked. From Orca's usage-limits: licenses/ here
//
// Every 5 min, an hour for one that isn't installed; a failure waits longer each time, up to an hour. Nothing while the window
// can't be seen. When each was asked outlives a restart (localStorage).
import { View, div } from "gpui-kit";
import { appHome, checking, exec, setShared, settings, shared, window } from "herdr";
import { commands } from "./bus.js";
import { blank, due, kept, published, restored, settled } from "./collect.js";
import { PROVIDERS } from "./providers.js";
import { WHY } from "./report.js";
import { MOD } from "./self.js";

/** @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("./collect.js").State} State */

const KEY = "kanade.quota", ASKED = "asked";
/** More than the longest of the helpers waits. */
const TIMEOUT = 45_000;
const seen = () => window()?.visible !== false;
/** Its helpers are for sh. */
const able = () => window()?.platform !== "windows" || Boolean(settings()?.wsl);

export default class Quota extends View {
  /** @type {Record<string, State>} */ states = {};
  /** @type {Set<string>} */ busy = new Set();
  /** @type {import("gpui-kit").Task | null} */ timer = null;
  /** The window, as last drawn. */ sign = "";

  /** @param {any} _props @param {AsyncContext} cx */
  init(_props, cx) {
    if (checking()) return;
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(ASKED) ?? "null"); } catch { /* As if it were the first time. */ }
    this.states = restored(raw, shared(KEY));
    commands(cx, { refresh: cx => this.turn(cx, true) });
  }

  /** Says what is known, asks those that are due, and comes back for the next one. @param {AsyncContext} cx @param {boolean} [wanted] */
  turn(cx, wanted = false) {
    this.timer?.cancel(); this.timer = null;
    // render() starts again.
    if (!seen() || !able()) return;
    this.publish();
    const now = Date.now();
    for (const p of PROVIDERS) if (!this.busy.has(p.id) && due(this.states[p.id] ?? blank(), now, wanted)) this.ask(p, cx);
    const next = Math.min(...PROVIDERS.filter(p => !this.busy.has(p.id)).map(p => this.states[p.id]?.next ?? now));
    if (next < Infinity) this.timer = cx.timer.after(Math.max(1000, next - now), cx => this.turn(cx));
  }

  /** @param {import("./providers.js").Provider} p @param {AsyncContext} cx */
  ask(p, cx) {
    this.busy.add(p.id);
    cx.spawn(async cx => {
      /** @type {import("./report.js").Report | null} */ let report = { why: WHY.silent };
      try {
        const r = await exec("sh", [`${appHome()}/mods/${MOD}/helpers/${p.helper}`], { timeout: TIMEOUT });
        if (r.code === 127) report = null;
        else if (r.code === 0) { report = { why: WHY.garbled }; report = p.parse(r.stdout); }
      } catch { /* Too long, no sh, or an answer of another shape: said by `report`. */ }
      this.busy.delete(p.id);
      this.states[p.id] = settled(this.states[p.id] ?? blank(), report, Date.now());
      try { localStorage.setItem(ASKED, JSON.stringify(kept(this.states))); } catch { /* Only until the next start. */ }
      this.turn(cx);
    });
  }

  publish() {
    const next = published(PROVIDERS, id => this.states[id], Date.now());
    if (JSON.stringify(next) !== JSON.stringify(shared(KEY))) setShared(KEY, next);
  }

  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    // Drawn again when the window is shown or hidden.
    const sign = checking() ? "" : String(seen());
    if (sign !== this.sign) { this.sign = sign; cx.timer.after(0, cx => this.turn(cx)); }
    return div();
  }
}
