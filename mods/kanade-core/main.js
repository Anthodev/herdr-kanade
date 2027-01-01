// kanade-core: no interface. What the whole layout stands on.
//
// Block     `core`, 0 px, in `work`: always there, so it always runs and always hears its commands.
// Commands  fold, right, reset-split, hide-names, go, settings, settings-<section> (look, spaces, right, mods), undo, repair.
//           Everyone goes through them: run("kanade-core.settings") from a menu, keys.json from the keyboard.
// Writes    kanade.found (found.js), kanade.stateHistory (history.js), kanade.side { v, folded, width },
//           kanade.right when a column is closed another way, kanade.mods when Herdr docks a new mod, kanade.settings.section
// Reads     kanade.mods, kanade.fonts, kanade.right, kanade.kids, layoutOptions()
//           kanade.theme { v: 1, name, at }: the theme chosen in the settings; `at`: when, so the same one can be asked again
//           kanade.undo { v: 1, by, name, at, note?, page?, tab? } (undo.js): the last thing that can be undone. `by`: the mod whose command "undo"
//           does it; `page`: its page in the right column; `tab`: its own tab when the column mod is off
// Files     base.js (the layout as it ships), compose.js, install.js (themes and layout files), found.js, follow.js
import { readdir } from "fs/promises";
import { View, div } from "gpui-kit";
import { agents, appHome, checking, closeOverlay, focused, fonts, layout, notify, panes, readTextFile, run, setShared, settings, shared, terminals, themes, watchFolder, window, writeTextFile } from "herdr";
import { COLUMNS, LAYOUT, baseLayout, find } from "./base.js";
import { commands } from "./bus.js";
import { compose, themeOf } from "./compose.js";
import { findMods } from "./found.js";
import { Follow, SIDE, activeOf, lowerOf, readSide } from "./follow.js";
import { FONTS, fontFields } from "./fonts.js";
import { HISTORY_KEY, LOOK_EVERY, StateRecorder, helpedAgents } from "./history.js";
import { settleLayout, settleThemes } from "./install.js";
import { kidSnapshot } from "./kids.js";
import { FOUND, KEY as MODS_KEY, MODS, isOn, modsOn, setMods, withMod } from "./mods.js";
import { option, setOption, themeVariant } from "./options.js";
import { lowNow, pageNow, rightNow, setRight, withLow, withPage } from "./right.js";
import { windowSize } from "./sizes.js";
import { UNDO } from "./undo.js";

export const THEME = "kanade.theme", SECTION = "kanade.settings.section";
const TOLD = "kanade.core.told", UNDO_MS = 600_000;
/** ms: the window's size, and what a watch may have missed; a theme just written, before Herdr lists it. */
const TICK = 1000, POLL = 30_000, SOON = 400;

/** @typedef {import("gpui-kit").AsyncContext} AsyncContext */
/** @type {import("./install.js").IO} */
const io = { read: path => readTextFile(path), write: writeTextFile, list: readdir };
const themeName = () => { const name = /** @type {any} */ (shared(THEME))?.name; return typeof name === "string" && name ? name : "kanade-mocha"; };
const spaceNow = () => focused()?.space ?? "";
const hash = (/** @type {string} */ text) => { let n = 0; for (let i = 0; i < text.length; i++) n = (n * 31 + text.charCodeAt(i)) | 0; return n; };

/** Only a composed Glass layout needs to follow the active tab. @param {unknown} tree */
function glassSplit(tree) {
  if (find(tree, "kanade-glass-panes")?.type !== "column") return null;
  const tab = focused()?.tab;
  if (!tab) return false;
  const members = panes().filter(p => p.tab === tab);
  return members.length > 1 && !members.some(p => p.zoomed);
}

// Capture what this paint actually saw. A sub-agent can start and stop
// without changing agents(), even before the first timer callback runs.
function activity() {
  const { terminals: all, kids, blocked } = kidSnapshot(terminals() ?? []);
  const list = agents().map(({ address, status, since }) => {
    const at = blocked.get(address);
    return at !== undefined && status !== "blocked" ? { address, status: "blocked", since: at } : { address, status, since };
  });
  const helpers = kids.map(kid => ({ address: kid.id, parent: kid.parent, state: "live", status: kid.status }));
  return { list, at: Date.now(), helped: helpedAgents(list, [...all, ...helpers], panes()) };
}

class Keeper {
  /** @param {AsyncContext} cx */
  constructor(cx) {
    this.follow = new Follow(); this.recorder = new StateRecorder();
    /** @type {string[]} */ this.there = [];
    /** Whether the window had room for two halves. */ this.roomy = true;
    this.busy = false; this.dirty = true; this.repairing = false; this.moving = false; this.edited = false; this.soon = false;
    this.asked = /** @type {any} */ (shared(THEME))?.at; this.chosen = ""; this.seen = ""; this.shape = ""; this.tried = ""; this.polled = 0; this.error = "";
    if (checking()) return;
    commands(cx, {
      fold: cx => { const side = readSide(shared(SIDE)); setShared(SIDE, { ...side, folded: !side.folded }); this.look(cx); },
      right: cx => { const { right } = rightNow(); setRight({ ...right, open: !right.open }); this.look(cx); },
      "reset-split": () => { for (const id of ["right-upper", "right-lower"]) run("layout.resize", { id, weight: find(baseLayout(), id).size.weight }); },
      "hide-names": () => { setOption("hide_names", !option("hide_names")).catch(e => this.sorry("The names couldn't be hidden", e)); },
      go: () => { run("mod.open", { name: "kanade-go" }); },
      settings: () => this.settings(""), undo: cx => this.undo(cx),
      repair: cx => { this.repairing = true; this.settle(cx); },
      "*": (_cx, command) => { if (command.startsWith("settings-")) this.settings(command.slice(9)); },
    });
    cx.timer.every(LOOK_EVERY, () => this.record());
    cx.timer.every(TICK, cx => this.tick(cx));
    for (const folder of ["mods", "layouts", "themes"]) this.watch(cx, `${appHome()}/${folder}`);
    cx.spawn(async cx => { this.look(cx); this.settle(cx); });
  }

  /** Drawn again when anything it reads changes; what follows is done after the paint. @param {import("gpui-kit").Context} cx */
  render(cx) {
    if (!checking()) {
      const tree = layout();
      const seen = JSON.stringify([tree, spaceNow(), glassSplit(tree), rightNow(), shared(SIDE), option("fold_to")]), chosen = this.choices();
      const snapshot = activity(), shape = JSON.stringify(snapshot.list.map(a => [a.address, a.status, a.since, snapshot.helped.has(a.address)]));
      const looks = seen !== this.seen, settles = chosen !== this.chosen, records = shape !== this.shape;
      this.seen = seen; this.chosen = chosen; this.shape = shape;
      // A task begun here would still run inside the drawing.
      if (looks || settles || records) cx.timer.after(0, cx => { if (looks) this.look(cx); if (settles) this.settle(cx); if (records) this.record(snapshot); });
    }
    return div().id("core").size_full();
  }

  /** What the layout's file depends on. */
  choices() { return JSON.stringify([shared(MODS_KEY), shared(THEME), option("glass"), shared(FONTS), fonts().length]); }

  /* ---------- the window ---------- */

  /** @param {AsyncContext} cx */
  look(cx) {
    const tree = layout();
    if (!tree) return;
    this.roomy = rightNow().roomy !== false;
    const out = this.follow.look({ layout: tree, space: spaceNow(), glassSplit: glassSplit(tree), right: rightNow(), side: readSide(shared(SIDE)), foldTo: option("fold_to"), wide: this.isWide(), mac: window()?.platform === "macos", at: Date.now() });
    if (out.right) setRight(out.right);
    if (out.side) setShared(SIDE, out.side);
    for (const [name, args] of out.runs) run(name, args);
    if (out.wait) cx.timer.after(out.wait + 20, cx => this.look(cx));
    // Once for each thing asked: when it can't be done, the window stays as it is until the next poll.
    const asked = out.move ? JSON.stringify([spaceNow(), rightNow()]) : "";
    if (!asked || asked === this.tried) { this.tried = asked; return; }
    this.tried = asked;
    // Nobody can move a mod in a layout that isn't ours to write: the lower half stays closed.
    if (this.edited && lowNow(spaceNow())) setRight(withLow(spaceNow(), null));
    this.moving = true;
    this.settle(cx);
  }

  isWide() { return (windowSize()?.width ?? 0) >= COLUMNS.wideFrom; }

  /** @param {AsyncContext} cx */
  tick(cx) {
    if (this.isWide() !== this.follow.wide || (rightNow().roomy !== false) !== this.roomy) this.look(cx);
    if (Date.now() - this.polled > POLL) { this.dirty = true; this.tried = ""; }
    if (this.dirty) this.settle(cx);
  }

  /** @param {AsyncContext} cx @param {string} folder */
  watch(cx, folder) {
    cx.spawn(async cx => {
      try { for (;;) { const paths = await watchFolder(folder); if (!paths.length) return; this.dirty = true; cx.timer.after(150, cx => { if (this.dirty) this.settle(cx); }); } } catch { /* The poll sees to it. */ }
    });
  }

  /* ---------- the files ---------- */

  /** Brings the themes and the layout to what is chosen; asked meanwhile, it does it once more. @param {AsyncContext} cx */
  settle(cx) {
    this.dirty = true;
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async cx => {
      try {
        while (this.dirty) { this.dirty = false; this.polled = Date.now(); await this.write(); }
        this.error = "";
      } catch (e) {
        // Said once; the poll tries again.
        if (String(e) !== this.error) {
          this.error = String(e);
          console.error(`kanade: ${this.error}`);
        }
        if (this.repairing) { this.repairing = false; this.sorry("The layout wasn't repaired", e); }
      } finally { this.busy = false; }
      if (this.soon) cx.timer.after(SOON, cx => this.settle(cx));
      // Without a theme or a mod that just came, the window didn't change by itself.
      this.look(cx);
    });
  }

  async write() {
    const home = appHome(), repair = this.repairing, moving = this.moving;
    const installed = await settleThemes(io, home);
    const { there, found } = await findMods(io, home), published = { v: 1, mods: found };
    this.there = there;
    if (JSON.stringify(published) !== JSON.stringify(shared(FOUND))) setShared(FOUND, published);
    const known = themes().map(theme => theme.name), name = themeName(), at = /** @type {any} */ (shared(THEME))?.at;
    const glass = option("glass"), requested = themeVariant(name, glass);
    this.soon = (there.includes("kanade-core") && !known.includes("kanade-mocha")) || (installed.includes(requested) && !known.includes(requested));

    const done = await settleLayout(io, home, (now, docked) => {
      const raw = docked.filter(id => found.some(mod => mod.id === id)).reduce((raw, id) => withMod(raw, id, true), shared(MODS_KEY));
      if (raw !== shared(MODS_KEY)) setMods(/** @type {any} */ (raw));
      const right = { ...rightNow(), on: modsOn(raw) }, space = spaceNow(), page = pageNow(space, right), low = lowNow(space, right);
      return compose(baseLayout(), {
        theme: name, glass, themes: known, again: at !== this.asked && themeOf(now?.theme) === requested && settings()?.theme !== requested, fonts: fontFields(shared(FONTS), fonts()),
        off: Object.keys(MODS).filter(id => !isOn(id, raw)), right: right.on, there, lower: lowerOf(layout(), right.on, page, low), active: moving ? { upper: page, lower: low } : {}, now,
      });
    }, { repair });
    this.asked = at; this.moving = false; this.repairing = false; this.edited = done.status === "edited";
    if (repair) this.repaired(done);
    else if (this.edited) this.tell(done.text ?? "");
  }

  /** @param {import("./install.js").Settled} done */
  repaired({ status, backup }) {
    notify({ title: status === "written" ? "Kanade's layout is repaired" : "Kanade's layout was already right", body: backup ? `Your file is in ${backup.slice(appHome().length + 1)}` : undefined, level: status === "written" ? "success" : "info" });
  }

  /** The person changed the layout's file: said once for each change that can't reach it. @param {string} text */
  tell(text) {
    if (shared("layout") !== LAYOUT) return;
    const told = hash(text + this.choices());
    if (shared(TOLD) === told) return;
    setShared(TOLD, told);
    notify({ title: "You changed Kanade's layout file", body: "The settings can’t reach it. Click to write it again.", level: "warning", timeout: 12_000, action: { name: "kanade-core.repair" } });
  }

  /** @param {string} title @param {unknown} e */
  sorry(title, e) { notify({ title, body: e instanceof Error ? e.message : String(e), level: "error" }); }

  /* ---------- the rest ---------- */

  /** @param {string} section "" for the one it was left on */
  settings(section) { setShared(SECTION, section || null); run("mod.open", { name: "kanade-settings" }); }

  /** @param {AsyncContext} cx */
  undo(cx) {
    const last = /** @type {import("./undo.js").Undo | null} */ (shared(UNDO));
    if (last?.v !== 1 || typeof last.by !== "string" || !(Date.now() - last.at < UNDO_MS)) { notify({ title: "Nothing to undo" }); return; }
    // A newer offer can arrive while a pane or a page comes on screen.
    const send = () => {
      const now = /** @type {import("./undo.js").Undo | null} */ (shared(UNDO));
      if (!now || now.note !== last.note || now.at !== last.at || now.by !== last.by) return;
      setShared(UNDO, null);
      if (typeof last.note === "string") closeOverlay(last.note);
      run(`${last.by}.undo`);
    };
    const id = last.by === "kanade-files" ? "files" : last.by === "kanade-notes" ? "notes" : null;
    if (id && !isOn(id)) { this.undoInTab(cx, id, last.tab ?? focused()?.tab, send); return; }
    if (!last.page || (rightNow().right.open && [activeOf(layout(), "right-stack"), lowNow(spaceNow())].includes(last.page))) { send(); return; }
    setRight(withPage(spaceNow(), last.page));
    cx.timer.after(SOON, send);
  }

  /** No page or bell hears it. Keep the offer if the tab is gone or focus doesn't land.
   * @param {AsyncContext} cx @param {string} id @param {string | undefined} tab @param {() => void} send */
  undoInTab(cx, id, tab, send) {
    const pane = panes().find(p => p.tab === tab && p.mod === `kanade-${id}`);
    if (!pane) return;
    const visible = () => focused()?.tab === tab && !panes().some(p => p.tab === tab && p.zoomed && p.pane !== pane.pane);
    if (visible()) { send(); return; }
    run("pane.focus", { pane: pane.pane });
    cx.timer.after(SOON, () => {
      if (!isOn(id) && visible() && panes().some(p => p.pane === pane.pane && p.tab === tab && p.mod === pane.mod)) send();
    });
  }

  /** The states of the agents, for the strip of the last hour. */
  record({ list, helped, at } = activity()) {
    const next = this.recorder.observe(shared(HISTORY_KEY), list, at, helped);
    if (next) setShared(HISTORY_KEY, next);
  }
}

export default class Core extends View {
  /** @param {any} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) { this.view = new Keeper(cx); }
  /** @param {import("gpui-kit").Context} cx */
  render(cx) { return this.view?.render(cx) ?? div(); }
}
