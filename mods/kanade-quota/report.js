// What a provider's helper printed, as windows or as a reason. Pure.
//
// Modified copy of parts of lib/report.js of Orca's usage-limits (https://github.com/VladTemp27/herdr-orca, Copyright 2026
// VladTemp27, Apache-2.0). Changed: what is left in place of what is used, and a failure is one of WHY, never the provider's
// own words: they can quote an account or a key.

/** `left`: in %. `resets`: when it is full again, in s since the epoch. @typedef {{ id: string, name: string, left: number, resets: number | null }} Window */
/** `windows`: what is left. `none`: it answers, and has no limits to tell. `why`: it failed. @typedef {{ windows?: Window[], plan?: string | null, none?: boolean, why?: string }} Report */

export const WHY = { out: "Signed out", busy: "Asked too often", silent: "No answer", garbled: "Its answer can’t be read", refused: "It refused" };
export const HOURS_5 = "5 hours", WEEK = "Week";

const DAY = 1440;
/** A window's length in words. @param {number | null} minutes */
export function lengthOf(minutes) {
  if (!minutes) return "Limit";
  if (minutes === 7 * DAY) return WEEK;
  const [n, word] = minutes % DAY === 0 ? [minutes / DAY, "day"] : [Math.round(minutes / 60), "hour"];
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** @param {{ id: string, name: string, used: unknown, resets?: unknown }} w `used`: in %; one that isn't a number is no window @returns {Window[]} */
export function windowOf({ id, name, used, resets }) {
  const n = typeof used === "string" && used.trim() ? Number(used) : used;
  if (typeof n !== "number" || !Number.isFinite(n)) return [];
  return [{ id, name: name.slice(0, 60), left: Math.max(0, Math.min(100, 100 - Math.round(n))), resets: toEpoch(resets) }];
}

/** ISO 8601, or seconds; anything else gives null. @param {unknown} value @returns {number | null} */
export function toEpoch(value) {
  const s = typeof value === "number" ? value : typeof value === "string" ? Date.parse(value) / 1000 : NaN;
  return Number.isFinite(s) ? Math.floor(s) : null;
}

/** Each line that is a JSON object. @param {unknown} text @returns {any[]} */
export function jsonLines(text) {
  return String(text ?? "").split("\n").filter(line => line.trimStart().startsWith("{")).flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } });
}

/** The reason in a provider's error, by its code or its words. @param {unknown} said */
export function whyOf(said) {
  const text = String(said ?? "");
  // The code first: "429, too many tokens" isn't about signing in, nor "authentication required to read rate limits" about asking too often.
  const code = /\b(401|403|429)\b/.exec(text)?.[1];
  if (code) return code === "429" ? WHY.busy : WHY.out;
  if (/too many/i.test(text)) return WHY.busy;
  if (/auth|log(ged)? ?(in|out)|sign(ed)? ?(in|out)|credential|expired|token/i.test(text)) return WHY.out;
  return /rate.?limit/i.test(text) ? WHY.busy : WHY.refused;
}
