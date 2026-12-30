// The past sessions of the agents in the folder shown. Going to one unfolds it in the page Sessions, where it is taken up again.
import { focused, spaces } from "herdr";
import { isOn } from "./mods.js";
import { setRight, withPage } from "./right.js";
import { listSessions, showSession } from "./sessions.js";

/** @typedef {import("./sessions.js").Session} Session */
const MOST = 200;

/** `list`: once each time "Go to" opens, never in a render; the newest first. `open`: after "Go to" closed. */
export const SESSIONS = {
  /** @param {{ root: string, on: string | null }} place @returns {Promise<Session[]>} */
  list: async ({ root, on }) => isOn("sessions") ? (await listSessions({ on, folders: [root], most: MOST })).sessions : [],
  /** @param {Session} session */
  open(session) {
    const space = focused()?.space ?? spaces().find(s => s.active)?.id;
    if (space) { showSession(session); setRight(withPage(space, "sessions")); }
  },
};
