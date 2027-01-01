// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Which quota rows the foot draws. Chosen in Layout settings → Spaces → Quotas; the foot and the
// settings window have different props, so they don't share localStorage. Herdr persists this
// preference and redraws both views when it changes. Hiding is display only: the provider is
// still collected and published in kanade.quota, its row just isn't drawn. The settings list the
// providers kanade-quota currently publishes there — detected on this machine, whatever the
// hidden filter says — so a provider it learns tomorrow shows up by itself. A window can be
// hidden on its own the same way, under its provider; a window discovered later shows by itself.
import { shared, setShared } from "herdr";

const KEY = "kanade.side.hiddenQuotas", WKEY = "kanade.side.hiddenQuotaWindows", QUOTA = "kanade.quota";

/** A provider's windows as published (v1): valid ones, in their order — a missing or empty id or name, or an id already seen, drops the entry; the first of an id stands. The names are data, taken as they are. @param {any} windows @returns {{ id: string, name: string }[]} */
const windowsOf = windows => {
  /** @type {{ id: string, name: string }[]} */ const found = [];
  for (const w of Array.isArray(windows) ? windows : []) {
    if (!w || typeof w !== "object" || typeof w.id !== "string" || !w.id || typeof w.name !== "string" || !w.name) continue;
    if (found.some(x => x.id === w.id)) continue;
    found.push({ id: w.id, name: w.name });
  }
  return found;
};

/** The providers published in kanade.quota (v1), in their order — the ones detected here. What isn't of that shape, or of them, isn't one: a missing or empty id or name, or an id already seen, drops the entry; the first of an id stands. The names are data, taken as they are. @returns {{ id: string, name: string, windows: { id: string, name: string }[] }[]} */
export function detectedQuotas() {
  const value = /** @type {any} */ (shared(QUOTA));
  if (!value || typeof value !== "object" || value.v !== 1 || !Array.isArray(value.providers)) return [];
  /** @type {{ id: string, name: string, windows: { id: string, name: string }[] }[]} */ const found = [];
  for (const p of value.providers) {
    if (!p || typeof p !== "object" || typeof p.id !== "string" || !p.id || typeof p.name !== "string" || !p.name) continue;
    if (found.some(x => x.id === p.id)) continue;
    found.push({ id: p.id, name: p.name, windows: windowsOf(p.windows) });
  }
  return found;
}

/** @param {unknown} ids @returns {string[]} */
const idsOf = ids => Array.isArray(ids) ? [...new Set(ids.filter(id => typeof id === "string" && id))] : [];

/** Keep absent providers' ids too, so they stay hidden if they return. @returns {string[]} */
export function hiddenIds() {
  return idsOf(shared(KEY));
}

/** Replace the hidden ids, writing only when they change as a set. @param {string[]} ids */
export function setHiddenQuotas(ids) {
  const next = idsOf(ids), now = hiddenIds();
  if (next.length === now.length && next.every(id => now.includes(id))) return;
  setShared(KEY, next);
}


/** Show a hidden provider, hide a shown one. @param {string} id */
export function toggleQuota(id) {
  if (typeof id !== "string" || !id) return;
  const ids = hiddenIds();
  setHiddenQuotas(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
}

/** One window of one provider, as stored. Window ids already carry `:`, so the pair is joined by NUL, never split on sight. @param {string} provider @param {string} window @returns {string} */
export const quotaWindowId = (provider, window) => `${provider}\0${window}`;

/** Keep absent windows' ids too, so they stay hidden if they return. @returns {string[]} */
export function hiddenWindowIds() {
  return idsOf(shared(WKEY));
}

/** Replace the hidden window ids, writing only when they change as a set. @param {string[]} ids */
export function setHiddenQuotaWindows(ids) {
  const next = idsOf(ids), now = hiddenWindowIds();
  if (next.length === now.length && next.every(id => now.includes(id))) return;
  setShared(WKEY, next);
}

/** Show a hidden window, hide a shown one; its provider's own choice stands beside it. @param {string} provider @param {string} window */
export function toggleQuotaWindow(provider, window) {
  if (typeof provider !== "string" || !provider || typeof window !== "string" || !window) return;
  const id = quotaWindowId(provider, window), ids = hiddenWindowIds();
  setHiddenQuotaWindows(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
}

/** Whether a provider — and one of its windows, when named — is drawn. A hidden provider hides every window; a window never hidden (even one just discovered) shows. @param {string} provider @param {string} [window] @returns {boolean} */
export function isQuotaShown(provider, window) {
  if (hiddenIds().includes(provider)) return false;
  return window === undefined || !hiddenWindowIds().includes(quotaWindowId(provider, window));
}
