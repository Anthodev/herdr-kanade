// Herdr's side of the updater: what updater.js is given, its start, and the commands main.js hears. Never while
// `herdr-app check` loads the mod: checking() runs init() for real.
import { mkdir, readdir, unlink, writeFile } from "fs/promises";
import { appHome, closeOverlay, exec, knownAgents, notify, openOverlay, readTextFile, run, setShared, shared, updates, writeTextFile } from "herdr";
import { PROJECT } from "./project.js";
import { isUpdateCommand, sharedUpdater } from "./updater.js";

/** Every shown copy ticks; the shared updater runs one look at a time. */
const TICK_MS = 2000;

let details = "";
/** Opens the details; asked again, in place of those already there. */
function openDetails() {
  if (details) try { closeOverlay(details); } catch { /* Closed since. */ }
  // As large as the window: it places its own plate, and a press beside it closes it.
  details = openOverlay({ mod: PROJECT.host, kind: "dialog", frame: "none", width: 1, height: 1, props: { details: true } });
}

/** @returns {import("./updater.js").UpdaterIO} */
function herdrIo() {
  return {
    appHome,
    exec,
    async fetchText(url) {
      const response = await fetch(url);
      return { status: response.status, ok: response.ok, text: await response.text() };
    },
    readText: path => readTextFile(path),
    writeText: (path, text, expected) => writeTextFile(path, text, expected),
    writeFile: (path, data) => writeFile(path, data),
    mkdir: path => mkdir(path, { recursive: true }),
    list: path => readdir(path),
    remove: path => unlink(path),
    shared,
    setShared,
    notify,
    run,
    updates() {
      try {
        return updates();
      } catch {
        return null;
      }
    },
    knownAgents: () => knownAgents(),
    openDialog: openDetails,
    async env(name) {
      const result = await exec("printenv", [name], { timeout: 5000 });
      return result.code === 0 ? result.stdout.trim() : null;
    },
    now: () => Date.now(),
    log: (text, level = "error") => { if (level === "info") console.log(text); else console.error(text); },
  };
}

/**
 * Starts the updater's looks from this copy of the mod; returns its stop.
 * @param {import("gpui-kit").AsyncContext} cx
 */
export function startUpdater(cx) {
  const updater = sharedUpdater(herdrIo);
  const detach = updater.attach();
  const timer = cx.timer.every(TICK_MS, task => {
    task.spawn(() => updater.tick());
  });
  cx.spawn(() => updater.tick());
  return async () => {
    timer.cancel();
    await detach();
  };
}

/** Runs one of the updater's commands; false for another. @param {import("gpui-kit").AsyncContext} cx @param {string} command */
export function updateCommand(cx, command) {
  if (!isUpdateCommand(command)) return false;
  cx.spawn(() => sharedUpdater(herdrIo).command(command));
  return true;
}
