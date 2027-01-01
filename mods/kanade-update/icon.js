// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Icons: what a thing is, never its state. One ink, the row's, in a box of 16 px.
import { div, svg } from "gpui-kit";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").NativeElement} El @typedef {import("./color.js").Color} Color */
/** A Lucide name (scripts/icons.txt), a path in the home folder that ends in .svg, or a program of Herdr's. @typedef {string | import("herdr").Program} Glyph */

const FOLDER = "mods/kanade-core/icons/lucide";
/** Logos that Herdr has in colour alone, over a ground: ours in one ink. @type {Record<string, string>} */
const PLAIN = { codex: "mods/kanade-core/icons/logos/codex.svg" };
/** Herdr's logos, brought to one optical weight. Pi's drawing has wide margins. @type {Record<string, number>} */
const LOGO = { claude: 16, opencode: 16, codex: 15, psql: 14.5, nvim: 14, vitest: 14, git: 14, pi: 20, pnpm: 12.5 };
/** Drawn in our own hand rather than with Herdr's logo. @type {Record<string, string>} */
const OURS = { shell: "terminal", program: "square-terminal", agent: "sparkles" };
/** Colour logos whose silhouettes also work as masks, without a backplate. */
const MASKS = new Set(["claude", "amp", "antigravity", "kimi", "crush"]);

/** @param {Glyph} glyph @returns {{ path: string, size: number, ink: boolean }} */
export function drawing(glyph) {
  if (typeof glyph === "string") return { path: glyph.endsWith(".svg") ? glyph : `${FOLDER}/${glyph}.svg`, size: 16, ink: true };
  const { key, icon: path, tint, agent, shell } = glyph ?? {};
  if (Object.hasOwn(PLAIN, key)) return { path: PLAIN[key], size: LOGO[key], ink: true };
  if (Object.hasOwn(OURS, key)) return drawing(OURS[key]);
  if (!path?.endsWith(".svg") || !(tint || MASKS.has(key))) return drawing(agent ? OURS.agent : shell ? OURS.shell : OURS.program);
  return { path, size: LOGO[key] ?? 14, ink: true };
}

/**
 * An icon in its box of 16 px. Its ink can't follow a `.hover()` of its parent: for that, two layers.
 * @param {Glyph} glyph @param {{ size?: number, ink?: Color }} [o] `size`: another optical size, inside the box
 * @returns {El}
 */
export function icon(glyph, { size, ink = palette().muted } = {}) {
  const d = drawing(glyph), s = size ? d.size * size / 16 : d.size;
  const picture = svg(d.path).size(s).flex_none().text_color(ink);
  if (s === 16) return picture;
  // A little more than the box: absolute, so that a larger logo stays centred.
  return div().relative().size(16).flex_none().child(picture.absolute().left((16 - s) / 2).top((16 - s) / 2));
}

/** @type {Record<string, string>} */
const TYPES = {
  tsx: "atom", jsx: "atom", vue: "atom", svelte: "atom", ts: "braces", mts: "braces", cts: "braces", js: "braces", mjs: "braces", cjs: "braces",
  json: "package", jsonc: "package", lock: "lock", toml: "settings-2", yaml: "settings-2", yml: "settings-2", ini: "settings-2", conf: "settings-2", env: "key-round",
  sql: "database", db: "database", sqlite: "database", css: "swatch-book", scss: "swatch-book", less: "swatch-book",
  md: "book-open", mdx: "book-open", rst: "book-open", txt: "file-text", log: "scroll-text", pdf: "book", csv: "table",
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", svg: "image", ico: "image", avif: "image",
  mp3: "file-audio", wav: "file-audio", flac: "file-audio", mp4: "file-video", mov: "file-video", webm: "file-video", mkv: "file-video",
  ttf: "file-type", otf: "file-type", woff: "file-type", woff2: "file-type", zip: "file-archive", gz: "file-archive", tar: "file-archive", tgz: "file-archive", xz: "file-archive",
  sh: "file-terminal", bash: "file-terminal", zsh: "file-terminal", fish: "file-terminal", ps1: "file-terminal",
  py: "file-code", rb: "file-code", rs: "file-code", go: "file-code", c: "file-code", h: "file-code", cpp: "file-code", hpp: "file-code", java: "file-code", kt: "file-code",
  swift: "file-code", php: "file-code", lua: "file-code", zig: "file-code", ex: "file-code", exs: "file-code", cs: "file-code", html: "file-code", xml: "file-code",
};

/** The icon of a file, by its name; of a folder, with `dir`. @param {string} path @param {boolean} [dir] @param {boolean} [open] the folder is unfolded */
export function fileIcon(path, dir = false, open = false) {
  if (dir) return open ? "folder-open" : "folder";
  const name = String(path).split(/[\\/]/).pop() ?? "";
  if (/[._-](test|spec)\.\w+$|^test_\w+\.py$|_test\.\w+$/i.test(name)) return "flask-conical";
  if (/^\.env/.test(name)) return "key-round";
  return TYPES[(name.split(".").pop() ?? "").toLowerCase()] ?? "file-text";
}

/** The drawings a space can have. */
export const SPACE_ICONS = /** @type {const} */ (["house", "lamp", "map", "flame", "pickaxe", "bird", "route", "vault", "feather", "mountain", "leaf", "telescope",
  "coffee", "headphones", "camera", "rocket", "compass", "tent", "fish", "cat", "package", "ship", "puzzle", "sprout",
  "activity", "anchor", "arrow-down", "arrow-left", "arrow-left-right", "arrow-right", "arrow-right-left", "arrow-up", "arrow-up-down", "arrow-up-right", "at-sign", "atom",
  "bell", "bell-off", "bell-ring", "blocks", "book", "book-open", "book-text", "bookmark", "bot", "box", "braces", "brush",
  "bug", "calendar", "calendar-check", "calendar-clock", "calendar-days", "calendar-plus", "calendar-x", "case-sensitive", "check", "chevron-down", "chevron-left", "chevron-right",
  "chevron-up", "chevrons-down-up", "chevrons-up-down", "circle", "circle-check", "circle-dot", "circle-play", "circle-plus", "circle-stop", "circle-x", "clipboard", "clipboard-check",
  "clipboard-list", "clock", "cloud", "cloud-lightning", "cloud-off", "code", "columns-2", "columns-3", "columns-3-cog", "command", "container", "copy",
  "corner-down-left", "cpu", "credit-card", "database", "database-backup", "delete", "download", "ellipsis", "ellipsis-vertical", "equal", "equal-not", "external-link",
  "eye", "eye-off", "file", "file-archive", "file-braces", "file-check", "file-code", "file-diff", "file-minus", "file-pen", "file-plus", "file-question-mark",
  "file-terminal", "file-text", "file-type", "file-x", "files", "flask-conical", "focus", "folder", "folder-git-2", "folder-open", "folder-plus", "folder-search",
  "folder-tree", "funnel", "gauge", "git-branch", "git-commit-horizontal", "git-compare", "git-fork", "git-merge", "git-pull-request", "globe", "grip-horizontal", "grip-vertical",
  "hard-drive", "hash", "heart", "hourglass", "image", "info", "key", "key-round", "keyboard", "languages", "laptop", "layers",
  "layout-grid", "layout-list", "layout-panel-left", "lightbulb", "link", "list", "list-checks", "list-end", "list-filter", "list-plus", "list-start", "list-todo",
  "list-tree", "list-x", "loader", "loader-circle", "locate-fixed", "lock", "lock-open", "log-in", "log-out", "mail", "mail-open", "map-pin",
  "maximize", "maximize-2", "memory-stick", "menu", "merge", "message-circle", "message-square", "message-square-text", "messages-circle", "messages-square", "minimize", "minimize-2",
  "minus", "monitor", "monitor-off", "moon", "mouse-pointer-2", "mouse-pointer-click", "move", "move-vertical", "network", "notebook-pen", "package-open", "palette",
  "panel-bottom", "panel-bottom-close", "panel-bottom-open", "panel-left", "panel-left-close", "panel-left-open", "panel-right", "panel-right-close", "panel-right-open", "panel-top", "paperclip", "pause",
  "pen-line", "pencil", "percent", "pin", "pin-off", "play", "plug", "plug-zap", "plus", "power", "quote", "redo-2",
  "refresh-cw", "repeat", "replace", "reply", "rotate-ccw", "rotate-cw", "rows-2", "rows-3", "rows-4", "save", "scan-search", "scissors",
  "scroll-text", "search", "search-code", "send", "server", "settings", "settings-2", "shapes", "share-2", "shell", "shield", "shield-check",
  "skip-forward", "sliders-horizontal", "sparkles", "square", "square-check", "square-pen", "square-terminal", "star", "step-forward", "sticky-note", "sun", "swatch-book",
  "table", "tag", "tags", "terminal", "text-cursor-input", "text-search", "thermometer", "ticket", "timer", "toggle-left", "toggle-right", "train-front",
  "trending-up", "type", "undo-2", "unplug", "upload", "user", "user-check", "users", "variable", "video", "volume-2", "volume-x",
  "webhook", "wifi-off", "wind", "workflow", "wrench", "x", "zap", "circle-alert", "file-audio", "file-video", "filter-x", "fold-vertical",
  "unfold-vertical", "history", "music", "octagon-alert", "shield-alert", "trash-2", "triangle-alert"]);

/** @type {Set<string>} */
const KNOWN_ICONS = new Set(SPACE_ICONS);

/**
 * Assigns the icons of the order at once: the one kept for each, else the first that none before it has.
 * A kept name stays, duplicates included; past the end of the drawings, the place in the order decides
 * again. A repeated id keeps the icon of its first place.
 * @param {Record<string, string> | null | undefined} kept by space id @param {string[]} order every space id, in order
 * @returns {Record<string, string>}
 */
export function spaceIcons(kept, order) {
  /** @type {Map<string, string>} */ const assigned = new Map(), used = new Set();
  for (const id of order) { const name = kept?.[id]; if (name !== undefined && KNOWN_ICONS.has(name)) used.add(name); }
  let free = 0;
  for (let at = 0; at < order.length; at++) {
    const id = order[at];
    if (assigned.has(id)) continue;
    const name = kept?.[id];
    if (name !== undefined && KNOWN_ICONS.has(name)) { assigned.set(id, name); continue; }
    while (free < SPACE_ICONS.length && used.has(SPACE_ICONS[free])) free++;
    if (free < SPACE_ICONS.length) { const pick = SPACE_ICONS[free]; assigned.set(id, pick); used.add(pick); free++; }
    else assigned.set(id, SPACE_ICONS[at % SPACE_ICONS.length]);
  }
  return Object.fromEntries(assigned);
}

/**
 * The icon of a space: the one kept for it, else the first that none of the spaces before it has.
 * @param {string} id @param {Record<string, string> | null | undefined} kept by space id @param {string[]} order every space id, in order
 * @returns {string}
 */
export function spaceIcon(id, kept, order) {
  const own = kept?.[id];
  if (own !== undefined && KNOWN_ICONS.has(own)) return own;
  /** @type {Set<string>} */ const used = new Set();
  for (const space of order) { const name = kept?.[space]; if (name !== undefined && KNOWN_ICONS.has(name)) used.add(name); }
  let free = 0;
  /** @type {string} */ let next = SPACE_ICONS[0];
  for (const space of order.includes(id) ? order : [...order, id]) {
    const name = kept?.[space];
    if (name !== undefined && KNOWN_ICONS.has(name)) continue;
    while (free < SPACE_ICONS.length && used.has(SPACE_ICONS[free])) free++;
    if (free < SPACE_ICONS.length) { next = SPACE_ICONS[free]; used.add(next); free++; }
    else next = SPACE_ICONS[order.indexOf(space) % SPACE_ICONS.length] ?? SPACE_ICONS[0];
    if (space === id) break;
  }
  return next;
}
