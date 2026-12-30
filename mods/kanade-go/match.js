// What a query finds, and in which order. Pure.
//
// A query is words: something is found when every word matches it, in any order. A word matches best in the name in one piece,
// then beside it in one piece (a file's folders, a tab's space), then as letters in order. One with a "/" is looked for in the
// whole path. ":12" at the end is a line to go to.
//
// Modified copy of `match.js` from Herdr Power Tools (packages/go-to-file, https://github.com/stefanoginella/herdr-powertools
// at 4201bca, Copyright 2026 Stefano Ginella, Apache-2.0), by way of kumi-go-to-file. Changed: the files stay one text, looked
// through a step at a time; letters too far apart are no match; rows of several kinds are put together; types. See licenses/.

/** The most files listed. */
export const MOST = 20_000;
/** What a letter may follow to count as the start of a word. */
const BREAK = "/-_. :(";
/** What a file opened lately is worth: it wins among equals, never over a better match. */
const RECENT = 80;
/** A line that holds the words: after a name that does, before letters apart. */
export const LINE = 500;
const STRONG = 600;

/** @typedef {{ terms: string[], line: number | null }} Query `terms`: in lower case; `line`: from 1 */
/** @param {string} text @returns {Query} */
export function parse(text) {
  const at = /^(.*?):(\d+)(?::\d+)?:?$/.exec(text.trim()), words = at ? at[1] : text.trim().replace(/:+$/, "");
  return { terms: words.toLowerCase().split(/\s+/).map(w => w.replace(/^\.\//, "")).filter(Boolean), line: at ? Number(at[2]) || null : null };
}

/** In lower case, each letter at its place: "İ" would take two. @param {string} text */
export function lowerOf(text) {
  const low = text.toLowerCase();
  return low.length === text.length ? low : text.replace(/[\x00-\x7f]+/g, part => part.toLowerCase());
}

const starts = (/** @type {string} */ s, /** @type {number} */ i, /** @type {number} */ from) => i === from || BREAK.includes(s[i - 1]);

/** The letters of `term` in order in `s`: higher when they are close together and at the starts of words, or -1. @param {string} s @param {number} from @param {string} term @param {number[] | null} out where they are */
function loose(s, from, term, out) {
  let end = from - 1;
  for (let c = 0; c < term.length; c++) { end = s.indexOf(term[c], end + 1); if (end < 0) return -1; }
  // Back from the last one: the same letters, as close to it as they come.
  let at = end, words = starts(s, at, from) ? 1 : 0;
  const found = [at];
  for (let c = term.length - 2; c >= 0; c--) { at = s.lastIndexOf(term[c], at - 1); if (starts(s, at, from)) words++; found.push(at); }
  const apart = end - at + 1 - term.length;
  // "needle" is no match for "planner-export/widget/lexer": the letters are close together, or half of them begin words. Two letters alone must both.
  if (term.length < 3 ? words < term.length : apart > term.length && words * 2 < term.length) return -1;
  out?.push(...found);
  return 40 - Math.min(apart, 40) + Math.min(words, 6) * 10;
}

/** `term` in one piece: where, at the start of a word if it is at one anywhere; -1 nowhere. @param {string} s @param {number} from @param {string} term */
function whole(s, from, term) {
  const first = s.indexOf(term, from);
  for (let k = first; k >= 0; k = s.indexOf(term, k + 1)) if (starts(s, k, from)) return k;
  return first;
}

/** How well `term` matches `s`, whose name begins at `b`; -1: not at all. @param {string} s in lower case @param {number} b @param {string} term @param {number[] | null} [out] where @param {boolean} [across] letters apart may begin before the name */
export function score(s, b, term, out = null, across = true) {
  const deep = term.includes("/"), piece = (/** @type {number} */ k) => { if (out) for (let i = 0; i < term.length; i++) out.push(k + i); };
  if (!deep) {
    const k = whole(s, b, term);
    if (k >= 0) {
      piece(k);
      const end = k + term.length, how = k !== b ? (starts(s, k, b) ? 150 : 0) : end === s.length ? 400 : s[end] === "." ? 350 : 300;
      return 1000 + how - Math.min(s.length - b, 99);
    }
  }
  const k = whole(s, 0, term);
  if (k >= 0) { piece(k); return STRONG + (starts(s, k, 0) ? 100 : 0); }
  const near = deep ? -1 : loose(s, b, term, out);
  if (near >= 0) return 300 + near;
  const far = across ? loose(s, 0, term, out) : -1;
  return far < 0 ? -1 : 100 + far;
}
/** How well all the words match, on the same scale whatever their number; -1 when one doesn't. @param {string} s @param {number} b @param {string[]} terms @param {boolean} [across] */
export function worth(s, b, terms, across = true) {
  let sum = 0;
  for (const term of terms) { const v = score(s, b, term, null, across); if (v < 0) return -1; sum += v; }
  return sum / terms.length;
}
/** Which letters of the name the words found. @param {string} s @param {number} b @param {string[]} terms @returns {number[]} */
export function hitsOf(s, b, terms) {
  /** @type {number[]} */ const at = [];
  for (const term of terms) score(s, b, term, at);
  return [...new Set(at.filter(k => k >= b).map(k => k - b))].sort((a, z) => a - z);
}

/** The files: one text, a path a line, sorted, and the same in lower case. @typedef {{ text: string, low: string }} Index */
/** @param {string} text @returns {Index} */
export const indexOf = text => ({ text, low: lowerOf(text) });
/** @typedef {{ path: string, v: number }} Found */

/**
 * The best `most` files, best first; between two steps (every `STEP` files looked at) it can be left and taken up again.
 *
 * Herdr's script engine is slow: a loop that looks at every path takes tens of milliseconds. Finding a letter in a text is the
 * one fast thing. So the longest word is looked for in the whole text, letter by letter: a line that lacks one of them is never
 * looked at, and only one that has them all in order gets its points.
 * @param {Index} ix @param {string[]} terms @param {number} most @param {ReadonlySet<string>} [recent] @returns {Generator<void, Found[], void>}
 */
export function* rank({ text, low }, terms, most, recent = new Set()) {
  if (!terms.length || !low) return [];
  const word = terms.reduce((a, b) => b.length > a.length ? b : a), n = low.length;
  // Where each letter of the word is next. What is asked goes forward only, so an answer holds until it is passed.
  /** @type {number[]} */ const next = Array(word.length).fill(-1);
  const find = (/** @type {number} */ c, /** @type {number} */ from) => {
    if (next[c] < from) { const at = low.indexOf(word[c], from); next[c] = at < 0 ? Infinity : at; }
    return next[c];
  };
  /** @type {{ at: number, end: number, v: number }[]} */ const top = [];
  const better = (/** @type {{ at: number, v: number }} */ a, /** @type {{ at: number, v: number }} */ b) => b.v - a.v || a.at - b.at;
  let floor = -Infinity, start = 0, looked = 0;
  while (start < n) {
    let at = find(0, start);
    if (at === Infinity) break;
    start = low.lastIndexOf("\n", at) + 1;
    const nl = low.indexOf("\n", at), end = nl < 0 ? n : nl;
    let c = 1;
    while (c < word.length && (at = find(c, at + 1)) < end) c++;
    if (c < word.length) {
      // The letter that was missing isn't in the lines before its next place either.
      if (at === Infinity) break;
      start = low.lastIndexOf("\n", at) + 1;
    } else {
      const s = low.slice(start, end), v = worth(s, s.lastIndexOf("/") + 1, terms);
      // Among equals the shorter path, then the first by name.
      const all = v + (recent.size && recent.has(text.slice(start, end)) ? RECENT : 0) - Math.min(s.length, 999) / 1000;
      if (v >= 0 && all > floor) {
        top.push({ at: start, end, v: all });
        // Kept short as it goes: sorting every match of a short word would take too long.
        if (top.length >= most * 2) { top.sort(better); top.length = most; floor = top[most - 1].v; }
      }
      start = end + 1;
    }
    if (++looked % STEP === 0) yield;
  }
  return top.sort(better).slice(0, most).map(({ at, end, v }) => ({ path: text.slice(at, end), v }));
}
const STEP = 100;

/** The most rows; of files whose name or folders hold the words; of those that only have the letters; of lines. */
export const SHOWN = { all: 40, files: 12, loose: 6, lines: 12 };

/** One list, best first; among equals, in the order they come. @template {{ v: number }} T @param {T[]} own @param {T[]} files @param {T[]} lines @returns {T[]} */
export function blend(own, files, lines) {
  const strong = files.filter(f => f.v >= STRONG).slice(0, SHOWN.files), rest = files.filter(f => f.v < STRONG).slice(0, SHOWN.loose);
  return [...own, ...strong, ...rest, ...lines.slice(0, SHOWN.lines)].sort((a, b) => b.v - a.v).slice(0, SHOWN.all);
}

/**
 * The rows for the same words, newer: everything down to the last of `held` stays where it is, but for what is gone. Without
 * it the row that is chosen, or under the pointer, would change as answers come in.
 * @template {{ key: string }} T @param {string[]} was the keys shown @param {T[]} now @param {(string | null)[]} held @returns {T[]}
 */
export function steady(was, now, held) {
  const last = Math.max(...held.map(key => key === null ? -1 : was.indexOf(key)));
  if (last < 0) return now;
  const by = new Map(now.map(row => [row.key, row])), head = was.slice(0, last + 1).flatMap(key => by.get(key) ?? []), kept = new Set(head.map(row => row.key));
  return [...head, ...now.filter(row => !kept.has(row.key))];
}

/** A word as a pattern of grep: its letters in order. @param {string} term */
export const pattern = term => Array.from(term, c => /[a-z0-9]/i.test(c) || c > "\x7f" ? c : c === "^" || c === "\\" ? `\\${c}` : `[${c}]`).join(".*");
