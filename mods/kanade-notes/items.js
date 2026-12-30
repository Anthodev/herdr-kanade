// The notes: what one is, in which group it stands, their order, and what each action does to them. Pure: data goes in
// and new data comes out, nothing is changed in place (store.js compares what is on screen with what is in the file).
// Adapted from the author's own kumi-notes (MIT): a note stands in one group only, and its steps are a list.
import { dayOf, isDue } from "./due.js";

/** The due its reminders were given for, and which ones (remind.js). @typedef {{ due: string, at?: boolean, before?: number | null }} Told */
/** @typedef {{ id: string, text: string, done: boolean }} Step */
/** `space`: null, shown in every space. `done`: when it was ticked, in ms. @typedef {{ id: string, space: string | null, text: string, note: string, steps: Step[], due: string | null, done: number | null, told: Told | null }} Note */
/** What is remembered of a space, for when it is closed. @typedef {{ name: string, machine: string | null }} Place */
/** `order`: the ids of each group, by space or ALL. @typedef {{ v: 1, items: Note[], order: Record<string, string[]>, spaces: Record<string, Place> }} Data */

export const VERSION = 1;
/** The group shown everywhere, in `order`. */
export const ALL = "*";
export const TITLE_MAX = 200;
const CUT = 80, DAY = 86_400_000;

/** @returns {Data} */
export const empty = () => ({ v: VERSION, items: [], order: {}, spaces: {} });
export const newId = () => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const isMap = (/** @type {any} */ x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isText = (/** @type {any} */ x) => typeof x === "string";
const asText = (/** @type {any} */ x) => typeof x === "object" ? JSON.stringify(x) : String(x);
/** It goes in the name of a command (a click on a reminder): nothing but this. */
const isId = (/** @type {any} */ x) => isText(x) && /^[\w-]{1,64}$/.test(x);

/* ---------- from and to the file ---------- */

/** What a field may hold, what it holds when it is absent, and what a wrong value may still say. @type {Record<string, { fits: (x: any) => boolean, or: any, mend?: (x: any) => any }>} */
const FIELDS = {
  space: { fits: x => isText(x) && x !== "" && x !== ALL, or: null },
  text: { fits: isText, or: "", mend: asText },
  note: { fits: isText, or: "", mend: asText },
  due: { fits: isDue, or: null, mend: x => String(x).trim().replace(/\s+/, "T") },
  // `true`, by hand: done, at a moment nobody knows. expire() counts from the day it reads it.
  done: { fits: x => Number.isFinite(x) && x > 0, or: null, mend: x => x === true ? 1 : Date.parse(x) },
  told: { fits: x => isMap(x) && isText(x.due), or: null },
};

/** @param {string} name @param {any} value */
function readField(name, value) {
  const { fits, or, mend } = FIELDS[name];
  if (value === undefined || value === null || value === false) return or;
  if (fits(value)) return value;
  const mended = mend?.(value);
  return fits(mended) ? mended : or;
}

const isStep = (/** @type {any} */ x) => isMap(x) && isId(x.id) && isText(x.text) && typeof x.done === "boolean";

/** The steps, their ids all different; `[text, done]` or a text alone are read too. @param {any} raw @returns {Step[]} */
function readSteps(raw) {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).filter(x => x !== null).map((x, i) => {
    const from = Array.isArray(x) ? { text: x[0], done: x[1] } : isMap(x) ? x : { text: x };
    let id = isId(from.id) ? from.id : `s${i + 1}`;
    while (seen.has(id)) id = `${id.slice(0, 60)}-2`;
    seen.add(id);
    return { ...from, id, text: asText(from.text ?? ""), done: Boolean(from.done) };
  });
}

/** A note as read: a field that can't be is mended or left out, never the note. @param {any} raw a text alone is a title @param {number} at its place, for one without an id @returns {Note} */
function readNote(raw, at) {
  const from = isMap(raw) ? raw : { text: raw }, item = { ...from, id: isId(from.id) ? from.id : `note-${at + 1}`, steps: readSteps(from.steps) };
  for (const name of Object.keys(FIELDS)) item[name] = readField(name, from[name]);
  return item;
}

/** @param {any} raw */
const isWrong = raw => !isId(raw?.id) || Object.entries(FIELDS).some(([name, { fits }]) => raw[name] !== undefined && raw[name] !== null && raw[name] !== false && !fits(raw[name]))
  || (raw.steps !== undefined && !(Array.isArray(raw.steps) && raw.steps.every(isStep) && new Set(raw.steps.map((/** @type {Step} */ s) => s.id)).size === raw.steps.length));

/** The entries of a map that hold what they should. @param {any} raw @param {(x: any) => boolean} fits @returns {[string, any][]} */
const entriesOf = (raw, fits) => isMap(raw) ? Object.entries(raw).filter(([, value]) => fits(value)) : [];

/**
 * The file's text as data; `mended`: something in it had to be; `newer`: written by a later version; `wrong`: why it is
 * no list of notes at all.
 * @param {string} text @returns {{ data: Data, mended: boolean } | { newer: true } | { wrong: string }}
 */
export function parse(text) {
  let raw;
  try { raw = JSON.parse(text.replace(/^\ufeff/, "")); } catch { return { wrong: "it isn't JSON" }; }
  if (!isMap(raw)) return { wrong: "it isn't a list of notes" };
  if (Number(raw.v) > VERSION) return { newer: true };
  if (!Array.isArray(raw.items)) return { wrong: "it isn't a list of notes" };
  const said = raw.items.filter((/** @type {any} */ x) => x !== null), items = /** @type {Note[]} */ (said.map(readNote)), ids = new Set();
  let mended = raw.v !== VERSION || said.length < raw.items.length || said.some(isWrong);
  for (const item of items) {
    while (ids.has(item.id)) { item.id = `${item.id.slice(0, 60)}-2`; mended = true; }
    ids.add(item.id);
  }
  const order = entriesOf(raw.order, x => Array.isArray(x) && x.every(isText)), spaces = entriesOf(raw.spaces, isMap);
  mended ||= order.length < Object.keys(raw.order ?? {}).length || spaces.length < Object.keys(raw.spaces ?? {}).length;
  return { mended, data: complete({ ...raw, v: VERSION, items, order: Object.fromEntries(order), spaces: Object.fromEntries(spaces.map(([id, s]) => [id, { ...s, name: asText(s.name ?? ""), machine: isText(s.machine) ? s.machine : null }])) }) };
}

const listOf = (/** @type {Note} */ item) => item.space ?? ALL;
/** Every note in the order of its group: what is taken away can then be put back in its place. @param {Data} data @returns {Data} */
const complete = data => ({ ...data, order: { ...data.order, ...Object.fromEntries([...new Set(data.items.map(i => i.space))].map(space => [space ?? ALL, ordered(data, space).map(i => i.id)])) } });

/** What belongs in the file: no id that isn't in its group, no space without a note. @param {Data} data @returns {Data} */
export function tidy(data) {
  const list = new Map(data.items.map(i => [i.id, listOf(i)])), homes = new Set(list.values());
  const order = Object.entries(data.order).map(([name, ids]) => /** @type {const} */ ([name, [...new Set(ids)].filter(id => list.get(id) === name)]));
  return { ...data, order: Object.fromEntries(order.filter(([, ids]) => ids.length)), spaces: Object.fromEntries(Object.entries(data.spaces).filter(([id]) => homes.has(id))) };
}
/** @param {Data} data */
export const serialize = data => `${JSON.stringify(tidy(data), null, 2)}\n`;

/* ---------- groups ---------- */

/** @param {Data} data @param {string | null} id */
export const noteOf = (data, id) => data.items.find(i => i.id === id);
/** Ticked before today: it stands in Done. Until then it stays where it was. @param {Note} item @param {Date} now */
export const past = (item, now) => item.done !== null && dayOf(new Date(item.done)) < dayOf(now);

/** All of a group, in its order; what the order doesn't know goes last. @param {Data} data @param {string | null} space @returns {Note[]} */
function ordered(data, space) {
  const at = new Map((data.order[space ?? ALL] ?? []).map((id, i) => [id, i]));
  return data.items.filter(i => i.space === space).map((item, i) => ({ item, at: at.get(item.id) ?? at.size + i })).sort((a, b) => a.at - b.at).map(x => x.item);
}
/** What a group shows. @param {Data} data @param {string | null} space @param {Date} now */
export const group = (data, space, now) => ordered(data, space).filter(i => !past(i, now));
/** Done before today, here or everywhere, the last one first. @param {Data} data @param {string} space @param {Date} now */
export const olds = (data, space, now) => data.items.filter(i => (i.space === null || i.space === space) && past(i, now)).sort((a, b) => Number(b.done) - Number(a.done));

/**
 * A space is closed when it is absent though its machine has said which spaces it has. A machine that is loading or
 * offline proves nothing; one that was removed from Herdr will never answer.
 * @param {Data} data @param {{ id: string }[]} spaces @param {{ name: string | null, layout: string }[]} machines @returns {(id: string) => boolean}
 */
export function closedOf(data, spaces, machines) {
  const here = new Set(spaces.map(s => s.id)), stateOf = new Map(machines.map(m => [m.name, m.layout]));
  return id => {
    if (here.has(id)) return false;
    const slash = id.indexOf("/"), machine = data.spaces[id]?.machine ?? (slash > 0 ? id.slice(0, slash) : null);
    return (stateOf.get(machine) ?? stateOf.get(null)) === "ready";
  };
}
/** The closed spaces that still hold something to show, with it. @param {Data} data @param {(id: string) => boolean} isClosed @param {Date} now @returns {{ id: string, notes: Note[] }[]} */
export function closedGroups(data, isClosed, now) {
  const ids = [...new Set(data.items.map(i => i.space))].filter(id => id !== null && isClosed(id));
  return ids.map(id => ({ id: /** @type {string} */ (id), notes: group(data, id, now) })).filter(g => g.notes.length);
}
/** Names of the spaces that hold notes, as they are now; the same data when nothing changed. @param {Data} data @param {{ id: string, name: string, machine: string | null }[]} spaces */
export function remember(data, spaces) {
  const homes = new Set(data.items.map(i => i.space)), news = /** @type {Record<string, Place>} */ ({});
  for (const { id, name, machine } of spaces) {
    const was = data.spaces[id];
    if (homes.has(id) && (was?.name !== name || was.machine !== (machine ?? null))) news[id] = { ...was, name, machine: machine ?? null };
  }
  return Object.keys(news).length ? { ...data, spaces: { ...data.spaces, ...news } } : data;
}

/* ---------- what the actions do ---------- */

/** @param {Data} data @param {string} id @param {Partial<Note>} changes @returns {Data} */
export const patch = (data, id, changes) => ({ ...data, items: data.items.map(i => i.id === id ? { ...i, ...changes } : i) });

/** A text too long for a title: its start is the title, all of it goes on top of the note. @param {string} text @param {string} [note] */
export function fitTitle(text, note = "") {
  const title = text.replace(/\s+/g, " ").trim();
  if (title.length <= TITLE_MAX) return { text: title, note };
  // Neither half of a word, nor half of a character in two.
  const cut = title.slice(0, CUT), whole = cut.replace(/\s+\S*$/, "") || cut;
  return { text: `${whole.replace(/[\ud800-\udbff]$/, "").trimEnd()}…`, note: [text.trim(), note].filter(Boolean).join("\n\n") };
}

/** Puts a note in a group (a space, or null for everywhere), before another one, or at the end. @param {Data} data @param {string} id @param {string | null} space @param {string | null} [before] @returns {Data} */
export function place(data, id, space, before = null) {
  const list = space ?? ALL, moved = patch(data, id, { space }), was = ordered(moved, space).map(i => i.id);
  if (before === id) return moved;
  const order = was.filter(x => x !== id), at = before === null ? -1 : order.indexOf(before);
  order.splice(at < 0 ? order.length : at, 0, id);
  return { ...moved, order: { ...moved.order, [list]: order } };
}
/** On top of a group. @param {Data} data @param {string} id @param {string | null} space @param {Date} now */
export const placeFirst = (data, id, space, now) => place(data, id, space, group(data, space, now).find(i => i.id !== id)?.id ?? null);

/** A new note, on top of its group. @param {Data} data @param {string | null} space @param {string} text @param {string} id @param {Date} now @returns {Data} */
export const add = (data, space, text, id, now) =>
  placeFirst({ ...data, items: [...data.items, { id, space, ...fitTitle(text), steps: [], due: null, done: null, told: null }] }, id, space, now);

/** Alt and an arrow: one step, and across the line between the notes of `here` and those of everywhere. The same data when there is nowhere to go. @param {Data} data @param {string} id @param {-1 | 1} by @param {string} here @param {Date} now @returns {Data} */
export function step(data, id, by, here, now) {
  const item = noteOf(data, id);
  if (!item) return data;
  const list = group(data, item.space, now), i = list.indexOf(item), next = list[i + by];
  if (next) return place(data, id, item.space, by < 0 ? next.id : list[i + 2]?.id ?? null);
  if (item.space === null ? by > 0 : by < 0) return data;
  return item.space === null ? place(data, id, here) : placeFirst(data, id, null, now);
}

/** @param {Data} data @param {string[]} ids @returns {Data} */
export const remove = (data, ids) => tidy({ ...data, items: data.items.filter(i => !ids.includes(i.id)) });

/** @param {Data} data @param {string} id @param {(steps: Step[]) => Step[]} change @returns {Data} */
export const changeSteps = (data, id, change) => ({ ...data, items: data.items.map(i => i.id === id ? { ...i, steps: change(i.steps) } : i) });
/** Writes a step, or makes it, after another one or at the end. @param {Data} data @param {string} id @param {string} stepId @param {string} text @param {string | null} [after] @returns {Data} */
export const writeStep = (data, id, stepId, text, after = null) => changeSteps(data, id, steps => {
  const line = text.replace(/\s+/g, " ").trim();
  if (steps.some(s => s.id === stepId)) return steps.map(s => s.id === stepId ? { ...s, text: line } : s);
  const at = after === null ? -1 : steps.findIndex(s => s.id === after);
  return at < 0 ? [...steps, { id: stepId, text: line, done: false }] : [...steps.slice(0, at + 1), { id: stepId, text: line, done: false }, ...steps.slice(at + 1)];
});

/** What an agent is given: the title, the note and what is left to do, on one line and without a control character. @param {Note} item */
export const wordsOf = item => [item.text, item.note, ...item.steps.filter(s => !s.done).map(s => s.text)].filter(s => s.trim()).join(". ")
  .replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/([.!?…:;])\. /g, "$1 ").trim();

/** Milliseconds since 1970; anything smaller than 2001 was never one. @param {number | null} at */
const isMoment = at => Number.isFinite(at) && Number(at) >= 1e12;
/**
 * The data without the notes done more than `days` ago. A note left to do never goes, nor those of `busy`, being written;
 * one done at no usable moment starts counting now. The same data when nothing changes.
 * @param {Data} data @param {Date} date @param {number} days @param {string[]} [busy] @returns {Data}
 */
export function expire(data, date, days, busy = []) {
  const now = date.getTime(), limit = now - days * DAY;
  if (!data.items.some(i => i.done !== null && (!isMoment(i.done) || i.done < limit))) return data;
  const items = data.items.map(i => i.done !== null && !isMoment(i.done) ? { ...i, done: now } : i).filter(i => i.done === null || i.done >= limit || busy.includes(i.id));
  return items.length === data.items.length && items.every((item, i) => item === data.items[i]) ? data : tidy({ ...data, items });
}
