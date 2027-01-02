// How kanade brings itself up to date: when, where it stands, what can be done. kanade-update does it.
import { run, shared } from "herdr";
import { MODES, modeNow, setMode } from "./choices.js";
import { withBack } from "./sections.js";
import { actionsOf, busy, readUpdate } from "./update-state.js";

/** @typedef {import("./list.js").Item} Item @typedef {import("./row.js").RowSpec} RowSpec @typedef {import("./sections.js").Win} Win */

const SAID = { notify: "One notification for each version. Nothing changes until you ask.", auto: "A new version comes by itself, at the next start.", off: "Kanade looks for one only when you ask." };

/** @param {Win} w @returns {Item[]} */
export function updateRows(w) {
  const u = readUpdate(shared("kanade.update")), mode = modeNow(), modes = /** @type {(keyof typeof MODES)[]} */ (Object.keys(MODES)), all = actionsOf(u), at = (/** @type {string} */ id) => all.find(action => action.id === id);
  const more = u.notes.length || u.conflicts.length || u.newKeys.length || u.manual || u.error;
  const can = [at("check"), at("apply"), at("undo"), more ? { id: "notes", name: u.conflicts.length ? "See the conflicts" : "Details", icon: "scroll-text" } : undefined].filter(action => action !== undefined);
  // Under the pointer nothing changes place: an action that is over stays, and does nothing; a new one comes last.
  const ids = can.map(action => action.id);
  w.kept = w.inside ? [...w.kept, ...ids.filter(id => !w.kept.includes(id))] : ids;
  const NAMES = /** @type {Record<string, [string, string]>} */ ({ check: ["Check now", "refresh-cw"], apply: ["Update", "download"], notes: ["Details", "scroll-text"], undo: ["Undo the update", "undo-2"] });
  return [
    withBack("updates", { key: "o-updates", icon: "bell", name: "New versions", desc: SAID[mode], act: cx => w.pick(() => setMode(modes[(modes.indexOf(mode) + 1) % modes.length]), cx),
      seg: { value: mode, choices: modes.map(mode => [mode, MODES[mode]]), set: (next, cx) => w.pick(() => setMode(next), cx) } }, w),
    { key: "u-now", icon: "package", name: u.installed ? `Kanade ${u.installed}` : "Kanade", detail: u.text, state: busy(u) ? "working" : u.state === "conflict" ? "blocked" : u.state === "updated" ? "done" : null, title: u.error ?? undefined },
    ...w.kept.map((id, i) => {
      const action = can.find(action => action.id === id), live = action && !("off" in action && action.off);
      // The actions stand apart from the state line above them.
      return /** @type {Item} */ ({ key: `u-${id}`, ...(i === 0 && { gap: 12 }), icon: action?.icon ?? NAMES[id][1], name: action?.name ?? NAMES[id][0], ...(id === "notes" && u.error && { desc: u.error, title: u.error }), ...(live ? { act: () => { run(`kanade-update.${id}`); } } : { ink: "low", act: () => {} }) });
    }),
  ];
}
