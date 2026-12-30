// Slots survive close without a final callback. Claim the same slot on
// restore; another tab must never consume the edits of a still-open tab.
import { spaces } from "herdr";
import { LIMIT, snapshot } from "./document.js";

/** @typedef {{key: string, value: string}} Slot */
/** Compare the whole claim before updating or removing it: a save callback
 * can outlive its tab and another tab may already own the slot.
 * @param {Slot} slot */
export function current(slot) {
  return localStorage.getItem(slot.key) === slot.value;
}

/** @param {Slot | null} slot @param {string} owner @param {string} file
 * @param {string} raw @param {string} text @param {string | null} pending */
export function keep(slot, owner, file, raw, text, pending) {
  const key = slot?.key ?? "closed/" + owner;
  // Missing keys may read as undefined, not null, on QuickJS.
  if (!slot && localStorage.getItem(key) != null) throw new Error("Occupied draft slot");
  const value = JSON.stringify({ owner, file, raw, text, pending });
  localStorage.setItem(key, value);
  return { key, value };
}

/** A write in flight at close can leave either snapshot on disk, never adopt a third.
 * @param {string} raw @param {string | null} pending @param {string | null} disk */
export function verifiedBase(raw, pending, disk) {
  return disk !== null && (disk === raw || disk === pending) ? snapshot(disk) : null;
}

/** @param {string} owner @param {string} file @param {string | null} disk */
export function recovery(owner, file, disk) {
  const live = new Set(spaces().flatMap(s => s.tabs.map(t => t.id)));
  let orphan = null;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith("closed/")) continue;
    try {
      const value = localStorage.getItem(key) ?? "";
      const draft = JSON.parse(value);
      if (draft.file !== file || typeof draft.raw !== "string" || typeof draft.text !== "string" || draft.text.length > LIMIT) continue;
      if (draft.owner !== owner && live.has(draft.owner)) continue;
      const pending = typeof draft.pending === "string" ? draft.pending : null;
      const verified = verifiedBase(draft.raw, pending, disk);
      const base = verified ?? snapshot(draft.raw);
      if (base.mixed) continue;
      // Seeing the original does not rule out a write that is still in flight.
      const candidate = { slot: { key, value }, base, text: /** @type {string} */ (draft.text), unverified: disk === pending ? null : pending };
      if (draft.owner === owner) return candidate;
      orphan ??= candidate;
    } catch { /* Leave an unreadable draft alone. */ }
  }
  return orphan;
}
