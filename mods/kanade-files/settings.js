// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// settings.json, read again if someone else wrote it meanwhile. After the author's own kumi (MIT).
import { appHome, readTextFile, writeTextFile } from "herdr";

/** A JSON object; null when it isn't one (a hand edit gone wrong). @param {string} text @returns {Record<string, any> | null} */
export function parseObject(text) {
  try {
    const data = JSON.parse(text);
    return data && typeof data === "object" && !Array.isArray(data) ? data : null;
  } catch { return null; }
}

/** Changes settings.json through `mutate`; false leaves it as it is. A file that can't be read is left alone, and this rejects. @param {(data: Record<string, any>) => unknown} mutate */
export async function editSettings(mutate) {
  const path = `${appHome()}/settings.json`;
  let last = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const text = await readTextFile(path), data = text?.trim() ? parseObject(text) : {};
    if (!data) throw new Error("settings.json isn't valid JSON: nothing was changed");
    if (mutate(data) === false) return;
    try { await writeTextFile(path, `${JSON.stringify(data, null, 2)}\n`, text); return; } catch (e) { last = e; }
  }
  throw last;
}
