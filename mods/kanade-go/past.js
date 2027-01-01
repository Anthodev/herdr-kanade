// The past sessions of the agents in the folders of the space that is open — the same ones the page Sessions
// shows, not the folder Files shows, which a terminal may have left. Going to one unfolds it in that page,
// where it is taken up again.
import { focused, spaces } from "herdr";
import { isOn } from "./mods.js";
import { setRight, withPage } from "./right.js";
import { foldersOf, listSessions, showSession } from "./sessions.js";

/** @typedef {import("./sessions.js").Session} Session */
const MOST = 200;

/** `list`: once each time "Go to" opens, never in a render; the newest first. `open`: after "Go to" closed. */
export const SESSIONS = {
  /** The sessions of the folders of this space, on its machine. @param {{ space: import("herdr").SpaceInfo | null, panes: import("herdr").PaneInfo[], home: string }} now @returns {Promise<Session[]>} */
  list: async ({ space, panes, home }) => space && isOn("sessions") ? (await listSessions({ on: space.machine, folders: foldersOf(space, panes, home), most: MOST })).sessions : [],
  /** @param {Session} session */
  open(session) {
    const space = focused()?.space ?? spaces().find(s => s.active)?.id;
    if (space) { showSession(session); setRight(withPage(space, "sessions")); }
  },
};
