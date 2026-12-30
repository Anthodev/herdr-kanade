// The mods someone else made that can stand in the right column, from their mod.json alone: their code isn't run.
// Published as shared `kanade.found` = { v: 1, mods: [{ id, name, overlay, author? }] }, for the strip and the settings to offer.

/** Herdr's own (0.1.21), should installed.json not say. */
const SHIPPED = ["agents", "changes", "confirm", "files", "help", "machine-add", "menu", "new-menu", "pane", "peek", "picker", "prompt", "sheet-pane", "sheet-side", "sheet-tabs", "spaces", "tabs", "terminals-bar", "terminals-pane", "toast", "win98", "workspace-chrome", "workspace-status", "worktree"];
const NAME = /^[A-Za-z0-9][\w.-]*$/;
/** Another layout's mods only work inside of it. */
const LAYOUTS = /^(?:kanade|kumi)-/;

/** `overlay`: made to open above everything, not in a column. `author`: when it says who made it. @typedef {{ id: string, name: string, overlay: boolean, author?: string }} Found */

/** @param {string | null} text @returns {Record<string, any> | null} */
function object(text) {
  try { const data = JSON.parse(text ?? ""); return data && typeof data === "object" && !Array.isArray(data) ? data : null; } catch { return null; }
}

const words = (/** @type {unknown} */ value) => typeof value === "string" ? value.trim().slice(0, 40) : "";

/**
 * @param {{ list(path: string): Promise<string[]>, read(path: string): Promise<string | null> }} io @param {string} home
 * @returns {Promise<{ there: string[], found: Found[] }>} `there`: every folder of mods/
 */
export async function findMods(io, home) {
  const there = (await io.list(`${home}/mods`)).filter(name => NAME.test(name)).sort();
  const shipped = new Set([...SHIPPED, ...Object.keys(object(await io.read(`${home}/installed.json`).catch(/** @returns {null} */ () => null)) ?? {})]);
  const found = await Promise.all(there.filter(id => !LAYOUTS.test(id) && !shipped.has(id)).map(async id => {
    const [text, files] = await Promise.all([io.read(`${home}/mods/${id}/mod.json`).catch(/** @returns {null} */ () => null), io.list(`${home}/mods/${id}`).catch(() => /** @type {string[]} */ ([]))]);
    const about = object(text);
    if (!about || !files.includes("main.js")) return null;
    // A name, or npm's { name }.
    const author = words(about.author?.name ?? about.author);
    return { id, name: words(about.title), overlay: about.place === "none" && Boolean(about.overlay), ...(author && { author }) };
  }));
  return { there, found: found.filter(mod => mod !== null) };
}
