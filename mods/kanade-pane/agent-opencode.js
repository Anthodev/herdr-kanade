// opencode: what Roundup's plugin keeps where the person uses it; without it there is no share. opencode keeps the sessions
// of all its terminals in one database, and nothing there says which is whose.
//
// Modified copy of Herdr Roundup 0.12.0 (roundup-pane, https://github.com/carstenlucke/herdr-roundup, Apache-2.0),
// by way of the author's kumi. Changed: types. See licenses/herdr-roundup-LICENSE.
import { NO_ANSWER, NO_READING, elsewhere, fileReading, foreground, observeTerminalFile, processEnv } from "./locate.js";

/** @type {import("./locate.js").Strategy} */
export default {
  id: "opencode", matches: ["opencode"], keepsNoReading: true,

  async locate(terminal, io, memo) {
    const fg = await foreground(io, terminal);
    if (!fg || fg === NO_ANSWER) return fg;
    if (elsewhere(await processEnv(io, fg.pid, memo), terminal)) return null;
    const { path, stat, file } = await observeTerminalFile(io, "opencode", terminal, fg.pid);
    return file ? { pid: fg.pid, session: file.session ?? null, file, files: [path], observed: { [path]: stat } } : null;
  },

  read: async source => fileReading(source.file) ?? NO_READING,
};
