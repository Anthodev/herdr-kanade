// What is known of each provider, when it is asked again, and what is published of it. Pure.
import { WHY } from "./report.js";

/** @typedef {import("./report.js").Window} Window @typedef {import("./report.js").Report} Report */
/** Times in ms since the epoch. `good`: when `windows` was read. @typedef {{ asked: number, next: number, fails: number, good: number | null, windows: Window[] | null, plan: string | null, failed: { why: string, since: number } | null }} State */
/** @typedef {{ id: string, name: string, plan: string | null, windows: Window[], failed: { why: string, since: number, at: number | null } | null }} Shown */

const MINUTE = 60_000, HOUR = 60 * MINUTE;
/** Between two readings; when it isn't installed, or has no limits; at least, once it said it was asked too often; at least, when someone asks. */
export const EVERY = 5 * MINUTE, SELDOM = HOUR, HELD = 15 * MINUTE, COOL = MINUTE / 2;
/** How long figures stay once their provider fails; when nobody could read, asleep or hidden; when they were ever worth a row. */
const FAILING = 3 * MINUTE, OLD = 15 * MINUTE, FORGOTTEN = 24 * HOUR;

/** @returns {State} */
export const blank = () => ({ asked: 0, next: 0, fails: 0, good: null, windows: null, plan: null, failed: null });

/** The same moment told twice differs by a second or two: it isn't a change. @param {Window[]} windows @param {Window[] | null} was */
const steady = (windows, was) => windows.map(w => {
  const before = was?.find(x => x.id === w.id)?.resets;
  return before && w.resets && Math.abs(before - w.resets) < 60 ? { ...w, resets: before } : w;
});

/** After an answer; `null`: not installed. Each failure waits longer than the one before, up to an hour. @param {State} was @param {Report | null} report @param {number} now @returns {State} */
export function settled(was, report, now) {
  if (!report || report.none) return { ...blank(), asked: now, next: now + SELDOM };
  if (report.windows) return { asked: now, next: now + EVERY, fails: 0, good: now, windows: steady(report.windows, was.windows), plan: report.plan ?? null, failed: null };
  const why = report.why ?? WHY.garbled, wait = Math.min(SELDOM, EVERY * 2 ** was.fails);
  return { ...was, asked: now, next: now + (why === WHY.busy ? Math.max(HELD, wait) : wait), fails: was.fails + 1, failed: { why, since: was.failed?.since ?? now } };
}

/** Whether it may be asked now; `wanted`: someone asks. @param {State} s @param {number} now @param {boolean} [wanted] */
export function due(s, now, wanted = false) {
  // A clock put back.
  if (s.asked > now) return true;
  return now >= s.next || (wanted && s.failed?.why !== WHY.busy && now - s.asked >= COOL);
}

/** What is shown: nothing for a provider that isn't there, has no limits, or was never signed in. @param {{ id: string, name: string }[]} providers @param {(id: string) => State | undefined} stateOf @param {number} now @returns {{ v: 1, providers: Shown[] }} */
export function published(providers, stateOf, now) {
  return { v: 1, providers: providers.flatMap(({ id, name }) => {
    const s = stateOf(id);
    if (!s) return [];
    const { failed } = s, good = s.good !== null && now - s.good < FORGOTTEN ? s.good : null, until = failed?.since ?? now;
    const windows = good !== null && until - good <= OLD && now - until <= FAILING ? s.windows ?? [] : [];
    if (failed ? good === null && failed.why === WHY.out : !windows.length) return [];
    return [{ id, name, plan: s.plan, windows, failed: failed && { ...failed, at: good } }];
  }) };
}

/** What outlives a restart, so that starting again isn't asking again. The figures are in what was published. @param {Record<string, State>} states */
export const kept = states => Object.fromEntries(Object.entries(states).map(([id, { asked, next, fails, good }]) => [id, { asked, next, fails, good }]));
/** @param {any} raw what kept() gave @param {any} value what was published @returns {Record<string, State>} */
export function restored(raw, value) {
  const number = (/** @type {unknown} */ n) => typeof n === "number" && Number.isFinite(n) ? n : 0;
  return Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {}).map(([id, k]) => {
    const shown = value?.v === 1 && Array.isArray(value.providers) ? value.providers.find((/** @type {any} */ p) => p?.id === id) : null, windows = shown?.windows?.length ? shown.windows : null;
    /** @type {State} */ const s = { asked: number(k?.asked), next: number(k?.next), fails: number(k?.fails), good: number(k?.good) || null, windows, plan: shown?.plan ?? null, failed: shown?.failed ? { why: String(shown.failed.why), since: number(shown.failed.since) } : null };
    // Its figures went: only a new answer brings them back.
    return [id, s.good && !windows && !s.failed ? { ...s, next: 0 } : s];
  }));
}
