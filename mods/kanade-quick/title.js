// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// What an agent's title tells. Pure.

const text = (/** @type {unknown} */ value) => typeof value === "string" ? value.trim() : "";

/** An agent's title without the glyph that says its state; "" when it says nothing its program doesn't: a path, an address. @param {string | null | undefined} title @param {string | null} address @param {import("herdr").Program | null | undefined} program */
export function telling(title, address, program) {
  const bare = text(title).replace(/^[^\p{L}\p{N}~/]+/u, ""), said = text(title).replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
  return !said || said === address || said === program?.name || said.toLowerCase() === program?.key || /^[~/]|^[A-Za-z]:\\/.test(bare) || said.includes("@") ? "" : said;
}
