// kanade-update: kanade brings itself up to date. No interface: the settings, the menu of the left column and a
// notification speak for it; a window shows the details of an update when there is something to read. Lot 14.
//
// Block     `update`, 0 px, always there: the updater runs from it, and hears its commands
// Overlay   the details, opened by `notes`: a dialog, props { details: true, overlay }
// Commands  check, apply, undo, notes, replace-edits, ask-agent
// Writes    kanade.update (its state: update-state.js says what each field is, `text` is the line to show);
//           appHome()/kanade/update/ and kanade/backups/; the mods, when it applies one, itself last
// Reads     kanade.updates: the mode, "notify", "auto" or "off" ({ mode } does too), written by kanade-settings; without it,
//           "notify", or "off" when Herdr's own updates are
// Files     main.js, details.js; update/ (project.js: the names; updater.js; host.js: Herdr's side; apply.sh: the
//           swap); install/, written by scripts/sync-install.mjs; scripts/{sync-install,release*,check-release-ci}.mjs,
//           .github/workflows/, tests/{update,release,sync-install}*
// Not here  layouts/herdr-kanade.json and themes/ once installed: kanade-core writes them, from its own base.js and themes/.
//           New mods in place are enough: it makes the layout again by itself, and leaves an edited one
import { View, div } from "gpui-kit";
import { checking, props } from "herdr";
import { commands } from "./bus.js";
import { Details } from "./details.js";
import { startUpdater, updateCommand } from "./update/host.js";

export default class Update extends View {
  /** @param {any} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    /** @type {Details | null} */ this.view = props()?.details ? new Details(cx) : null;
    /** @type {(() => Promise<void>) | null} */ this.stop = null;
    if (this.view || checking()) return;
    this.stop = startUpdater(cx);
    commands(cx, { "*": (cx, command) => updateCommand(cx, command) });
  }
  /** Herdr's, when the copy goes, on quit too: the lock is freed with the last one. */
  async close() { await this.stop?.(); }
  /** @param {import("gpui-kit").Context} cx */
  render(cx) { return this.view?.render(cx) ?? div(); }
}
