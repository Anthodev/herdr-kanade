// An editable snapshot always describes a whole, existing file. Only the native
// control sees LF without a BOM; disk comparisons always use the original string.

/** @typedef {{ file: string, folder: string, on: string | null, line?: number | null }} Target */
/** Don't turn a missing or malformed machine into a local write. @param {any} p @returns {Target | null} */
export function target(p) {
  if (typeof p?.file !== "string" || !/^(?:\/|[a-z]:[\\/]|\\\\[^\\]+\\)/i.test(p.file) ||
      /[\0-\x1f\x7f]/.test(p.file) || typeof p.folder !== "string" || !p.folder ||
      !(p.on === null || (typeof p.on === "string" && p.on.trim() && !/[\0-\x1f\x7f]/.test(p.on)))) return null;
  return { file: p.file, folder: p.folder, on: p.on, line: p.line };
}

// Below Herdr's 1 MiB read cap: keep native highlighting and a possible
// recovery copy bounded too. Don't silently cut a file short to fit.
export const LIMIT = 512 * 1024;
export class FileIssue extends Error {}
/** @param {string} raw */
function validate(raw) {
  const sizeError = "Editor limit: 512 KiB.";
  if (raw.length > LIMIT) throw new FileIssue(sizeError);
  if (/[\0-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd\ud800-\udfff]/u.test(raw)) throw new FileIssue("Not plain UTF-8 text.");
  if (raw.length * 3 > LIMIT) {
    let bytes = 0;
    for (let i = 0; i < raw.length; i++) {
      const n = raw.charCodeAt(i);
      if (n >= 0xd800 && n <= 0xdbff) { i++; bytes += 4; }
      else bytes += n < 128 ? 1 : n < 2048 ? 2 : 3;
      if (bytes > LIMIT) throw new FileIssue(sizeError);
    }
  }
}

/** @param {string} raw */
export function snapshot(raw) {
  validate(raw);
  const bom = raw.startsWith("\ufeff") ? "\ufeff" : "";
  const eol = raw.match(/\r\n?|\n/)?.[0] ?? "\n";
  const text = raw.slice(bom.length).replace(/\r\n?/g, "\n");
  const mixed = bom + text.replace(/\n/g, eol) !== raw;
  return { raw, bom, eol, mixed, text };
}

/** @param {ReturnType<typeof snapshot>} base @param {string} text */
export function compose(base, text) {
  if (base.mixed) throw new FileIssue("Mixed line endings are read-only.");
  if (text.length > LIMIT) throw new FileIssue("Editor limit: 512 KiB.");
  const raw = base.bom + text.replace(/\r\n?|\n/g, base.eol);
  validate(raw);
  return raw;
}

/** One-based source line to a UTF-16 caret, clamped to the last line. @param {string} text @param {number | null} [line] */
export function lineStart(text, line) {
  let at = 0;
  if (line && Number.isSafeInteger(line)) for (let i = 1; i < line; i++) {
    const end = text.indexOf("\n", at);
    if (end < 0) break;
    at = end + 1;
  }
  return at;
}

/** Literal, case-sensitive, wrapping once. @param {string} text @param {string} query @param {{start:number, end:number}} range */
export function find(text, query, { start, end }, backwards = false) {
  if (!query) return null;
  let at = backwards ? start >= query.length ? text.lastIndexOf(query, start - query.length) : -1 : text.indexOf(query, end);
  if (at < 0) at = backwards ? text.lastIndexOf(query) : text.indexOf(query);
  return at < 0 ? null : { start: at, end: at + query.length };
}

/** @param {string} path */
export function language(path) {
  const ext = path.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() ?? "";
  /** @type {Record<string, string>} */
  const aliases = { js: "javascript", mjs: "javascript", cjs: "javascript", ts: "typescript", mts: "typescript", cts: "typescript",
    md: "markdown", mdx: "markdown", mdown: "markdown", py: "python", sh: "bash", rs: "rust", rb: "ruby", yml: "yaml", h: "c" };
  return Object.hasOwn(aliases, ext) ? aliases[ext] : ext;
}
