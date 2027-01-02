// kanade-settings: the window of settings. Every choice applies at once, to the layout behind it. Lot 12.
//
// Overlay   opened by kanade-core.settings alone, as mod.json says: an unseen launcher. `mod.open` closes what is open, and
//           the section asked for would be lost: so the launcher opens the window itself, or tells the one already there.
//           The window: not modal, 20 px of room around its plate for the shadow, props { window: true, top }. Herdr keeps
//           where it was dropped, under its key, in windows.json: too low to be used there, launch() writes a higher place. A last one, unseen, waits for "undo": props { undo: true }
// Commands  undo: a section goes back to what it was before its reset
// Writes    settings.json (setOptions()); kanade.mods (setMods()), kanade.right with it (withoutMod(), withHeld());
//           kanade.fonts (setFont()); kanade.theme { v: 1, name, at: Date.now() }, never the theme itself;
//           kanade.updates { v: 1, mode }; kanade.side.hiddenQuotas (quota-hidden.js): providers hidden from the foot;
//           kanade.settings.last, the section it was left on; kanade.undo.
//           A choice back to its default is taken out, or null
// Reads     kanade.settings.section: the section to open, or null for the last one; look, spaces, right, mods, and
//           updates, which is ours; themes(), fonts(), kanade.found, kanade.update, kanade.quota (the providers
//           detected here, listed under Quotas)
// Files     window.js: the plate, its tabs, its foot. choices.js: every choice, its default, writing it, taking it back.
//           sections.js: the rows of the options. mods-section.js, font-section.js, update-section.js: the other rows.
//           column.js: the order of the mods.
// Not here  applying any of it: kanade-core writes the layout again
import { View, div } from "gpui-kit";
import { appHome, checking, closeOverlay, openOverlay, props, readTextFile, shared, writeTextFile } from "herdr";
import { commands } from "./bus.js";
import { choices, takeBack } from "./choices.js";
import { windowSize, zoom } from "./sizes.js";
import { MARGIN, Window, asked, lowest, settingsWidth } from "./window.js";

const NAME = "kanade-settings", UNDO_MS = 600_000;

/** Where the plate goes: where the window was dropped, else as in the drawings. In px at zoom 1. */
async function spot() {
  const size = windowSize(), z = zoom(), path = `${appHome()}/windows.json`, width = size?.width ?? 1200;
  try {
    const text = await readTextFile(path), all = JSON.parse(text ?? "{}"), kept = all.places?.[NAME];
    if (Array.isArray(kept) && kept.every(Number.isFinite)) {
      const y = Math.min(kept[1] / z, lowest(size?.height ?? 800));
      const x = Math.min(kept[0] / z, Math.max(0, width - settingsWidth(width) - 2 * MARGIN));
      // Dropped too low (or too far right) to be used there. Herdr opens it where this file says, whatever is asked.
      if (y < kept[1] / z || x < kept[0] / z) { kept[0] = Math.round(x * z); kept[1] = Math.round(y * z); await writeTextFile(path, `${JSON.stringify(all, null, 2)}\n`, text); }
      return { x, y };
    }
  } catch { /* It opens where it does the first time. */ }
  return { x: Math.max(0, Math.round((width - settingsWidth(width)) / 2) - MARGIN), y: Math.round((size?.height ?? 800) * 0.14) - MARGIN };
}

/** @param {string} self the launcher's own overlay */
async function launch(self) {
  const section = shared("kanade.settings.section"), to = typeof section === "string" ? section : "";
  if (!asked(to)) {
    const { x, y } = await spot(), z = zoom();
    openOverlay({ mod: NAME, kind: "window", key: NAME, frame: "none", at: { x: x * z, y: y * z }, props: { window: true, section: to, top: y } });
  }
  closeOverlay(self);
}

/** Waits for "undo", even once the window is closed: only what is on screen hears a command. */
class Waiting {
  /** @param {import("gpui-kit").AsyncContext} cx */
  constructor(cx) {
    const { overlay } = props();
    // Closed before it is written, the file would never have it.
    commands(cx, { undo: () => { takeBack().then(() => closeOverlay(overlay)); } });
    cx.timer.after(UNDO_MS, () => closeOverlay(overlay));
  }
  render() { return div(); }
}

export default class Settings extends View {
  /** @param {any} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    const mine = props();
    /** @type {Window | Waiting | null} */ this.view = mine?.window || checking() ? new Window(cx, mine ?? {}) : mine?.undo ? new Waiting(cx) : null;
    if (!this.view) cx.spawn(async cx => { await cx.sleep(0); await launch(mine?.overlay); });
  }
  /** Herdr's, when the copy goes: what was chosen last is written first. */
  async close() { if (this.view instanceof Window) this.view.gone(); await choices.queue; }
  /** @param {import("gpui-kit").Context} cx */
  render(cx) { return this.view?.render(cx) ?? div(); }
}
