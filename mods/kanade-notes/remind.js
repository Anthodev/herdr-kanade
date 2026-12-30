// Which reminders are due, and what they say. Pure: bell.js asks with the clock and the option `reminder`.
//
// `told` on a note says what was given for its due: `at`, the one on time; `before`, how many minutes ahead the other
// was. It is written before anything is shown, so that two windows, a restart or a sleep never repeat one.
// Adapted from the author's own kumi-notes (MIT): whatever is due at one look makes one notification.
import { dueText, momentOf, shortDay, span, timeOf, weekday } from "./due.js";

/** @typedef {import("./items.js").Data} Data @typedef {import("./items.js").Note} Note @typedef {import("./items.js").Told} Told */
/** `ids`: what a click opens. @typedef {{ title: string, body: string, ids: string[] }} Notice */
/** How names are said now (they can be hidden). @typedef {{ title: (text: string) => string, place: (space: string | null) => string }} Words */

const MIN = 60_000;
/** Past this, a reminder says how late it comes: Herdr was closed, or the computer slept. */
const FRESH = 2 * MIN;
const LISTED = 5;

/** The option's minutes, 0 when it is off. @param {unknown} option */
export function leadOf(option) { const minutes = Number(option); return Number.isInteger(minutes) && minutes > 0 ? minutes : 0; }

/**
 * A due's `told` when it is set, or its note taken up again: what is past already isn't told, nor a reminder it comes too late for.
 * @param {string | null} due @param {number} now @param {number} lead @returns {Told | null}
 */
export function toldFor(due, now, lead) {
  if (due === null || !timeOf(due)) return null;
  const at = momentOf(due);
  if (at <= now) return { due, at: true, before: 0 };
  return lead > 0 && at - lead * MIN <= now ? { due, before: lead } : null;
}

/** @param {Note} item @param {number} now @param {number} lead @returns {"at" | "before" | null} */
function whichOf(item, now, lead) {
  if (item.done !== null || item.due === null || !timeOf(item.due)) return null;
  const at = momentOf(item.due), told = item.told?.due === item.due ? item.told : null;
  if (now >= at) return told?.at ? null : "at";
  // One given less ahead than this lead has said it already.
  const said = typeof told?.before === "number" && told.before <= lead;
  return lead > 0 && now >= at - lead * MIN && !said ? "before" : null;
}

/** What to tell now, and the data that says it was told; null when there is nothing. @param {Data} data @param {Date} date @param {number} lead minutes, 0 for none @param {Words} words @returns {{ data: Data, result: Notice } | null} */
export function check(data, date, lead, words) {
  const now = date.getTime(), kinds = new Map(data.items.map(item => [item.id, whichOf(item, now, lead)]));
  const all = data.items.filter(item => kinds.get(item.id)).sort((a, b) => momentOf(/** @type {string} */ (a.due)) - momentOf(/** @type {string} */ (b.due)));
  if (!all.length) return null;
  const told = (/** @type {Note} */ item) => /** @type {Told} */ (kinds.get(item.id) === "at" ? { due: item.due, at: true, before: 0 } : { due: item.due, before: lead });
  const next = { ...data, items: data.items.map(item => kinds.get(item.id) ? { ...item, told: told(item) } : item) };
  const titles = all.slice(0, LISTED).map(item => words.title(item.text || "Untitled")), more = all.length - titles.length, [first] = all, ids = all.map(item => item.id);
  if (all.length > 1) return { data: next, result: { title: `${all.length} notes are due`, body: [...titles, ...(more ? [`${more} more`] : [])].join(", "), ids } };
  return { data: next, result: { title: `${when(/** @type {string} */ (first.due), date)}: ${titles[0]}`, body: words.place(first.space), ids } };
}

/** @param {string} due @param {Date} date */
function when(due, date) {
  const by = date.getTime() - momentOf(due);
  if (by < 0) return `Due ${dueText(due, date, true)}`;
  if (by < FRESH) return "Due now";
  return by < 1440 * MIN ? `Due ${span(by)} ago` : `Was due ${weekday(due)} ${shortDay(due, date)}`;
}

/** The next moment something is to be told, in ms; Infinity when nothing waits. @param {Data} data @param {Date} date @param {number} lead */
export function nextMoment(data, date, lead) {
  const now = date.getTime();
  return data.items.reduce((/** @type {number} */ soonest, item) => {
    if (item.done !== null || !item.due || !timeOf(item.due)) return soonest;
    const at = momentOf(item.due);
    return Math.min(soonest, ...[at - lead * MIN, at].filter(moment => moment > now));
  }, Infinity);
}
