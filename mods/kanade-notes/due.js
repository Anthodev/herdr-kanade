// When a note is due: "2026-12-25" (that day) or "2026-12-25T09:00", in local time. Pure: the present always comes as
// a Date. The arithmetic comes from the author's own kumi-notes (MIT); the words are those of kanade's prototype.

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MIN = 60_000, DAY = 86_400_000;
/** Past this many days, a label shows the month and the year. */
const FAR = 300;

const two = (/** @type {number} */ n) => String(n).padStart(2, "0");

/** @param {Date} date */
export const dayOf = date => `${String(date.getFullYear()).padStart(4, "0")}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
/** @param {string} due */
const parts = due => due.slice(0, 10).split("-").map(Number);
/** The start of a due's day. @param {string} due */
export function dateOf(due) { const [y, m, d] = parts(due); return new Date(y, m - 1, d); }
/** Its time, "" when it has none. @param {string | null | undefined} due */
export const timeOf = due => due?.slice(11) ?? "";
/** @param {string} day @param {string} time */
export const withTime = (day, time) => time ? `${day.slice(0, 10)}T${time}` : day.slice(0, 10);

/** "14", "930", "1430", "14:30", "14h30" as "14:30"; "" for nothing, null for no time at all. @param {string} text @returns {string | null} */
export function parseTime(text) {
  const typed = text.trim();
  if (!typed) return "";
  const m = /^(\d{1,2})(?:[:h.]?(\d{2}))?h?$/i.exec(typed);
  if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return null;
  return `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
}

/** @param {unknown} due @returns {due is string} */
export const isDue = due => typeof due === "string" && /^\d{4}-\d\d-\d\d(T([01]\d|2[0-3]):[0-5]\d)?$/.test(due) && dayOf(dateOf(due)) === due.slice(0, 10);

/** The moment a due with a time is reached; one that a clock change skips comes with the hour that replaces it. @param {string} due */
export function momentOf(due) {
  const [y, m, d] = parts(due), [h, min] = timeOf(due).split(":").map(Number);
  return new Date(y, m - 1, d, h || 0, min || 0).getTime();
}

/** @param {string} day @param {number} by */
export function addDays(day, by) { const [y, m, d] = parts(day); return dayOf(new Date(y, m - 1, d + by)); }
/** The same day of another month, or that month's last. @param {string} day @param {number} by */
export function addMonths(day, by) {
  const [y, m, d] = parts(day), last = new Date(y, m + by, 0).getDate();
  return dayOf(new Date(y, m - 1 + by, Math.min(d, last)));
}
/** Always one to come, never today. @param {Date} now */
export const nextMonday = now => addDays(dayOf(now), 7 - (now.getDay() + 6) % 7);
/** How many days from today to a due's day. @param {string} due @param {Date} now */
export function daysTo(due, now) {
  const [y, m, d] = parts(due);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY);
}

/** Past its hour, or past its day when it has none: late. @param {string | null} due @param {Date} now @returns {"late" | "today" | null} */
export function lateness(due, now) {
  if (!due) return null;
  const days = daysTo(due, now);
  if (days < 0 || (timeOf(due) && momentOf(due) <= now.getTime())) return "late";
  return days === 0 ? "today" : null;
}

/** "9:00". @param {string} due */
export const hourText = due => timeOf(due).replace(/^0/, "");
/** "25 dec", or "dec 2027" when it is far. @param {string} day @param {Date} now */
export function shortDay(day, now) {
  const date = dateOf(day), month = MONTHS[date.getMonth()].slice(0, 3).toLowerCase();
  return Math.abs(daysTo(day, now)) < FAR ? `${date.getDate()} ${month}` : `${month} ${date.getFullYear()}`;
}
/** @param {string} day */
export const weekday = day => WEEK[dateOf(day).getDay()];

/** A due at the end of a row: the hour today, else the day. `hours`: the hour of the other days too. @param {string | null} due @param {Date} now @param {boolean} [hours] */
export function dueText(due, now, hours = false) {
  if (!due) return "";
  const days = daysTo(due, now), hour = hourText(due);
  if (days === 0 && hour) return hour;
  const day = days === -1 ? "yesterday" : days === 0 ? "today" : days === 1 ? "tomorrow" : days > 1 && days < 7 ? weekday(due) : shortDay(due, now);
  return hours && hour ? `${day} ${hour}` : day;
}

/** The six weeks of a month's grid, from a Monday. @param {string} day */
export function monthGrid(day) {
  const first = `${day.slice(0, 8)}01`, start = addDays(first, -((dateOf(first).getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/** A stretch of time in words: "4 min", "2 h", "1 h 20 min", "3 days". @param {number} ms */
export function span(ms) {
  const minutes = Math.max(1, Math.round(ms / MIN));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`;
  const days = Math.round(minutes / 1440);
  return days === 1 ? "1 day" : `${days} days`;
}
