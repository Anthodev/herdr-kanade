// Text stays in the view. Herdr reads at most 1 MiB; limit what can reach the renderer too.
const SOURCE = 256 * 1024, RICH = 64 * 1024;

/** @param {string} file */
export const extension = file => /\.([a-z0-9]+)$/i.exec(file)?.[1].toLowerCase() ?? "";

/** @type {Record<string, string>} */
const LANG = {
  js: "javascript", mjs: "javascript", cjs: "javascript", ts: "typescript", mts: "typescript", cts: "typescript",
  py: "python", sh: "bash", rs: "rust", rb: "ruby", yml: "yaml", md: "markdown", mdx: "markdown", mdown: "markdown",
};

/** Give a compact object some air without rewriting numbers, escape sequences, duplicate keys or key order.
 * @param {string} text */
function formatted(text) {
  if (!/^\s*[[{]/.test(text)) return "";
  try { JSON.parse(text); } catch { return ""; }
  let out = "", indent = "", last = "";
  for (const [token] of text.matchAll(/"(?:\\.|[^"\\])*"|[^\s,:[\]{}]+|[^\s]/g)) {
    const end = token === "]" || token === "}";
    if (end) indent = indent.slice(2);
    if ((last === "[" || last === "{" ? !end : last === "," || end)) out += "\n" + indent;
    out += token === ":" ? ": " : token;
    if (token === "[" || token === "{") indent += "  ";
    if (indent.length > 64 || out.length > SOURCE) return "";
    last = token;
  }
  return out === text.trim() ? "" : out;
}

/** UTF-16 offsets, as EditorState accepts them. @param {string} text @param {number | null | undefined} line */
export function atLine(text, line) {
  if (!line || !Number.isSafeInteger(line) || line < 1) return null;
  let start = 0;
  for (let n = 1; n < line; n++) {
    start = text.indexOf("\n", start) + 1;
    if (!start) return null;
  }
  const end = text.indexOf("\n", start);
  return { start, end: end < 0 ? text.length : end };
}

/** @param {string} file @param {string} text @param {number | null | undefined} line */
export function documentOf(file, text, line) {
  const ext = extension(file), language = Object.hasOwn(LANG, ext) ? LANG[ext] : ext;
  if (/[\x00-\x08\x0e-\x1f]/.test(text)) return null;
  const cut = text.length > SOURCE;
  const source = text.slice(0, SOURCE).replace(/[\ud800-\udbff]$/, "").replace(/\r\n?/g, "\n");
  const range = atLine(source, line);
  const rich = source.length <= RICH;
  // Never load an embedded image. The view also disables HTML and overrides opening links.
  const markdown = rich && language === "markdown" ? source.replace(/!\[/g, "!\u200b[") : "";
  const json = rich && language === "json" ? formatted(source) : "";
  const note = cut ? "Only the start of this file is shown" : line && !range ? "Line not found" :
    !rich && language === "markdown" ? "Large Markdown file · Source only" : "";
  return { source, range, language, markdown, json, note };
}
