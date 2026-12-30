// What a file's row does outside of this page: opening it, saying its name to the agent, copying.
//
// The paste of mention() is from kumi-files, whose actions.js is Herdr Roundup's (Apache-2.0), adapted from
// cybertron288/herdr-mods `filetree` (MIT, (c) 2026 cybertron288). Changed: no agent that waits for an
// answer. See licenses/.
import { agents, focused, notify, panes, run, spaces } from "herdr";
import { relTo } from "./paths.js";

/** @param {string} title @param {unknown} [e] */
export const sorry = (title, e) => { notify({ title, body: e ? String(/** @type {any} */ (e)?.message ?? e).slice(0, 400) : undefined, level: "warning" }); };

/* ---------- opening ---------- */

/** Whether the space shown can open a tab where the file is. @param {string | null} on */
export const canOpen = on => (spaces().find(s => s.active)?.machine ?? null) === on;

/* ---------- the agent ---------- */

/** The agent of the tab shown, the focused one first; null when it waits for an answer (the path would be one), or is elsewhere. @param {string | null} on */
export function agentHere(on) {
  const f = focused(), here = agents().filter(a => a.tab === f?.tab), agent = here.find(a => a.pane === f?.pane) ?? here[0];
  if (!agent || agent.status === "blocked") return null;
  return (agent.address.includes("/") ? agent.address.slice(0, agent.address.lastIndexOf("/")) : null) === on ? agent.address : null;
}

/** "@path " as the agent reads it, from its own folder when the file is in it; null when a name can't be typed on a line. @param {string} path @param {string | null | undefined} cwd */
export function mentionOf(path, cwd) {
  const said = relTo(cwd, path) || path;
  if (/[\x00-\x1f\x7f]/.test(said)) return null;
  return `@${/\s/.test(said) ? `"${said}"` : said} `;
}

/**
 * Types it where the agent is written to, and doesn't send it. Herdr types into a terminal only by pasting: the clipboard is
 * put back a moment later, unless something else was copied meanwhile. A picture in it can't be.
 * @param {import("gpui-kit").Context} cx @param {string} address @param {string} path
 */
export function mention(cx, address, path) {
  const text = mentionOf(path, panes().find(p => p.terminal === address)?.cwd);
  if (!text) { sorry("Its name can’t be typed", "It holds a line break."); return; }
  const before = cx.read_from_clipboard();
  cx.write_to_clipboard(text);
  run("pane.focus", { terminal: address });
  run("terminal.paste");
  cx.timer.after(600, cx => { if (cx.read_from_clipboard() === text) cx.write_to_clipboard(before ?? ""); });
}

/** @param {import("gpui-kit").Context} cx @param {string} text @param {string} what "Path" */
export function copy(cx, text, what) {
  cx.write_to_clipboard(text);
  notify({ title: `${what} copied`, level: "success", timeout: 2500 });
}
