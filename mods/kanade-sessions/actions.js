// What a session's row does outside of this page: taking it up again, showing the tab it runs in, copying.
import { agents, exec, notify, run, spaces } from "herdr";
import { commandOf } from "./sessions.js";

/** @typedef {import("./sessions.js").Session} Session */
/** Characters of a tab's name. */
const NAME = 32;

/** @param {string} title @param {string} [body] */
export const sorry = (title, body) => { notify({ title, body, level: "warning" }); };

/** The command as a shell takes it. @param {string[]} argv */
export const quoted = argv => argv.map(word => /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replace(/'/g, `'\\''`)}'`).join(" ");
/** @param {Session} session @param {boolean} [fork] */
export function tabName({ title }, fork = false) {
  const name = title.length > NAME ? `${title.slice(0, NAME - 1).trimEnd()}…` : title;
  return fork ? `fork: ${name}` : name;
}

/** Whether the space shown can open a terminal where the session was. @param {Session} session */
const here = ({ on }) => (spaces().find(s => s.active)?.machine ?? null) === on;

/** In a new tab of the space shown, or beside the pane in front. @param {Session} session @param {{ beside?: boolean, fork?: boolean }} [o] */
export async function resume(session, { beside = false, fork = false } = {}) {
  const { cwd: folder, on } = session, argv = commandOf(session, fork);
  // An agent only finds its session from its folder, and worktrees come and go.
  const there = await exec("test", ["-d", folder], { on }).catch(/** @returns {null} */ () => null);
  if (there?.code !== 0) { sorry(there ? "The folder of this session is gone" : "This machine didn’t answer", there ? "Make it again, then resume." : undefined); return; }
  if (!here(session)) return;
  if (beside) run("terminal.open", { argv, folder, place: "right" });
  else run("tab.new", { name: tabName(session, fork), space: spaces().find(s => s.active)?.id, folder, argv });
}
/** @param {string} terminal */
export function show(terminal) { if (agents().some(a => a.address === terminal)) run("agent.focus", { terminal }); }

/** @param {{ write_to_clipboard(text: string): void }} cx @param {string} text @param {string} what "Command" */
export function copy(cx, text, what) {
  cx.write_to_clipboard(text);
  notify({ title: `${what} copied`, level: "success", timeout: 2500 });
}
