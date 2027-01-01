// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Open the saved HTML file in the user's browser: a local helper starts a
// temporary loopback server (project assets included, remote files read on
// their own machine) and prints its token URL on stdout. Only that URL is
// handed to the host; the editor's text is never sent or saved from here.
import { appHome, exec, notify, window } from "herdr";
import { hidden } from "./names.js";
import { topOf } from "./repo.js";

/** @param {string} path */
export const isHtml = path => /\.html?$/i.test(path);

const TIMEOUT = 12000;

const PREVIEW_URL = /^http:\/\/127\.0\.0\.1:(\d{1,5})\/[^\s?#]+\?__herdr_preview=[A-Za-z0-9_-]+$/;

/** The helper's one answer shape, or null: never open anything else.
 * @param {string} text @returns {string | null} */
export function previewUrl(text) {
  const url = String(text ?? "").trim(), port = Number(PREVIEW_URL.exec(url)?.[1]);
  return port >= 1 && port <= 65535 ? url : null;
}

/** @param {string} file */
const parentOf = file => {
  const at = Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\"));
  return at > 0 ? file.slice(0, at) : at === 0 ? file.slice(0, 1) : file;
};

/** Starts the helper for the saved file and resolves to its loopback URL.
 * The fourth argument is the project root ("" outside a repository), so the
 * server can serve the file's project assets. Stop before starting a server
 * if the request became stale during repository discovery.
 * @param {string} file @param {string | null} on @param {() => boolean} [current] */
export async function openBrowser(file, on, current = () => true) {
  const root = await topOf(parentOf(file), on) || "";
  if (!current()) return null;
  const result = await exec("python3", [`${appHome()}/mods/kanade-editor/html-preview.py`, "browser", file, on ?? "", root], { timeout: TIMEOUT });
  const url = result?.code === 0 ? previewUrl(result.stdout ?? "") : null;
  if (!url) throw new Error("Couldn't start the HTML preview.");
  return url;
}

/** One launch at a time per view. Browser errors never replace a file or draft warning. */
export class Browser {
  opening = false;

  /** @param {import("gpui-kit").Context} cx @param {{ file: string, on: string | null }} target
   * @param {() => boolean} current Whether the view still shows this file. */
  open(cx, { file, on }, current) {
    const allowed = () => !hidden() && window()?.visible !== false && current();
    if (this.opening || !isHtml(file) || !allowed()) return;
    this.opening = true;
    cx.spawn(async cx => {
      try {
        const url = await openBrowser(file, on, allowed);
        if (url && allowed()) cx.open_url(url);
      } catch {
        if (allowed()) notify({ title: "Couldn't open in browser", body: "Check that python3 is installed, then try again.", level: "warning" });
      } finally {
        this.opening = false;
      }
    });
  }
}
