// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Made-up names, while the "Hide names" option is on: always the same one for the same name, kept nowhere.
// Only what is drawn goes through names(): ids, order, commands, copies and shared state keep the real one.
//
// Modified copy of `alias.js` from Herdr Power Tools (packages/hide-names, https://github.com/stefanoginella/herdr-powertools
// at 4201bca, Copyright 2026 Stefano Ginella, Apache-2.0), by way of kumi-hide-names. Changed: one entry point names(),
// the option read from the layout, types. See licenses/herdr-powertools-LICENSE and -NOTICE.
import { home } from "herdr";
import { option } from "./options.js";

const PROJECTS = [
  "acorn", "alder", "amber", "anchor", "arbor", "aspen", "atlas", "aurora", "badger", "basalt",
  "beacon", "birch", "bramble", "breeze", "brook", "canyon", "cascade", "cedar", "citadel", "clover",
  "cobalt", "comet", "condor", "coral", "cosmos", "crest", "cypress", "delta", "drift", "dune",
  "echo", "ember", "falcon", "fern", "fjord", "flint", "forge", "fox", "gale", "garnet",
  "glacier", "granite", "grove", "gull", "harbor", "hazel", "helix", "heron", "horizon", "indigo",
  "iris", "ivory", "jade", "jasper", "juniper", "kelp", "kestrel", "lagoon", "lantern", "larch",
  "lark", "lotus", "lumen", "lynx", "magnet", "maple", "marble", "marlin", "meadow", "mercury",
  "mesa", "mist", "moss", "nectar", "nimbus", "nova", "oak", "oasis", "onyx", "opal",
  "orbit", "orchid", "osprey", "otter", "papyrus", "pebble", "pelican", "pepper", "pilot", "pine",
  "pixel", "plume", "polar", "prairie", "prism", "puffin", "pulsar", "quartz", "quasar", "quill",
  "raven", "reef", "ridge", "river", "rook", "rowan", "ruby", "sable", "saffron", "sage",
  "salmon", "sequoia", "shale", "sierra", "signal", "slate", "solstice", "sonar", "spark", "sparrow",
  "spruce", "stellar", "summit", "tango", "thistle", "tide", "timber", "topaz", "trail", "tundra",
  "vapor", "vector", "velvet", "vertex", "walnut", "willow", "wren", "yarrow", "zenith", "zephyr",
  "bluebell", "copper", "dahlia", "ferret", "hollow", "ibis", "kite", "linden", "monsoon", "nutmeg",
];
const SUFFIXES = ["-api", "-web", "-app", "-cli", "-site", "-docs"];

const VERBS = [
  "Fix", "Refactor", "Add", "Update", "Review", "Clean up", "Speed up", "Document", "Test", "Migrate",
  "Rework", "Polish", "Debug", "Simplify", "Split", "Rename", "Remove", "Profile", "Port", "Draft",
  "Tidy", "Harden", "Extend", "Wire up",
];
const OBJECTS = [
  "login redirect", "search index", "cache layer", "billing page", "CSV export", "settings screen", "image upload", "error toasts",
  "dark mode", "signup flow", "rate limiter", "sync worker", "API client", "dashboard charts", "release notes", "onboarding tour",
  "password reset", "date picker", "webhook handler", "CI pipeline", "build script", "feature flags", "audit log", "invoice PDF",
  "retry logic", "query planner", "sidebar layout", "keyboard shortcuts", "theme tokens", "test fixtures", "mobile menu", "profile page",
  "upload progress", "email templates", "cron jobs", "session timeout", "pagination", "search filters", "map view", "chart tooltips",
  "file watcher", "config loader", "permission checks", "color picker", "metrics endpoint", "health check", "logging setup", "lint rules",
  "docker image", "migration script", "translations", "form validation", "cart totals", "notification center", "comment thread", "tag editor",
  "import wizard", "backup job", "status page", "schema types", "cookie banner", "footer links", "avatar crop", "timezone handling",
  "offline mode",
];

const HOSTS = [
  "studio", "devbox", "buildhost", "nas", "homelab", "cloudvm", "edge", "runner", "sandbox", "worker",
  "lab", "mini", "tower", "relay", "bastion", "forge-vm", "arm-box", "gpu-node", "office", "garage",
  "backup", "staging-vm", "media", "pi",
];

const KEEP_BRANCHES = new Set(["main", "master", "develop", "dev", "staging", "production", "trunk", "head", "detached", "(detached)"]);
const PREFIX = /^(feat|feature|fix|bugfix|chore|docs|refactor|hotfix|release|test|perf|ci|build|style|wip)\//i;
const BRANCH_PREFIXES = ["feat/", "fix/", "chore/", "refactor/"];
const HERE = new Set(["this computer", "this mac"]);
// Labels that are no one's name: a program, a shell, a tab's number.
const PLAIN = new Set(["terminal", "shell", "zsh", "bash", "fish", "sh", "nu", "pwsh", "program"]);

const norm = (/** @type {unknown} */ s) => String(s ?? "").trim().toLowerCase();

/** FNV-1a, 32 bits; `seed` makes a second, independent hash of the same text. @param {string} s */
function hash(s, seed = 0) {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
const pick = (/** @type {string[]} */ list, /** @type {string} */ s, /** @type {number} */ seed) => list[hash(s, seed) % list.length];
const slug = (/** @type {string} */ s) => s.toLowerCase().replace(/ /g, "-");

/** A space, a repository. @param {string | null | undefined} name */
export function project(name) {
  const s = norm(name);
  if (s === "" || s === "~") return String(name ?? "").trim();
  const h = hash(s, 0x5a17);
  const word = PROJECTS[h % PROJECTS.length];
  const n = hash(s, 0x2b3c) % 16;
  return word + (n < SUFFIXES.length ? SUFFIXES[n] : "");
}

/** @param {string | null | undefined} text */
export function title(text) {
  const s = norm(text);
  if (s === "") return "";
  return `${pick(VERBS, s, 0x1d)} ${pick(OBJECTS, s, 0x3e)}`;
}

/**
 * A label that may be a name or may be plain: a tab's number, a program's name (`plain`, e.g. the pane's program),
 * a shell; those stay, anything else is a title().
 * @param {string | null | undefined} text @param {...(string | null | undefined)} plain
 */
export function label(text, ...plain) {
  const s = norm(text);
  if (s === "" || /^\d+$/.test(s) || PLAIN.has(s) || plain.some((p) => p && norm(p) === s)) return text ?? "";
  return title(text);
}

/** The usual long-lived branches stay; a conventional prefix stays, and the rest is made up. @param {string | null | undefined} name */
export function branch(name) {
  const raw = String(name ?? "").trim();
  const s = raw.toLowerCase();
  if (s === "" || KEEP_BRANCHES.has(s)) return raw;
  const m = PREFIX.exec(raw);
  const rest = slug(pick(OBJECTS, s, 0x4c));
  return (m ? m[0].toLowerCase() : pick(BRANCH_PREFIXES, s, 0x55)) + rest;
}

/** @param {string | null | undefined} name */
export function machine(name) {
  const s = norm(name);
  if (s === "" || HERE.has(s)) return String(name ?? "");
  return pick(HOSTS, s, 0x6d);
}

/**
 * A folder's path: home is `~`; else `~/<made-up project>`, named after the segment that is the space's real name when
 * there is one (then `/…` when the folder is deeper), else after the last segment. No real segment is ever shown.
 * @param {string | null | undefined} cwd @param {string} home @param {string} [spaceName]
 */
export function path(cwd, home, spaceName) {
  if (!cwd) return "";
  const trim = (/** @type {unknown} */ p) => String(p ?? "").replace(/\/+$/, "");
  const c = trim(cwd), h = trim(home);
  if (c === "" || c === h || c === "~") return "~";
  const segs = c.split("/").filter(Boolean);
  if (!segs.length) return "~";
  const want = norm(spaceName);
  let at = -1;
  if (want && want !== "~") for (let i = segs.length - 1; i >= 0; i--) if (norm(segs[i]) === want) { at = i; break; }
  if (at >= 0) return `~/${project(segs[at])}${at < segs.length - 1 ? "/…" : ""}`;
  return `~/${project(segs.at(-1))}`;
}

/** @typedef {"space" | "project" | "branch" | "machine" | "title" | "label" | "path"} NameKind */

/** Whether names are hidden now. */
export const hidden = () => option("hide_names") === true;

/**
 * A name as it may be shown now: the real one, or a made-up one while names are hidden.
 * `label`: a tab's or a pane's; `plain` stays as it is (its program's name). `path`: `plain[0]` is the space's name.
 * What quotes names in a sentence (an error, a command, a transcript) can't go through here: say something else instead.
 * @param {NameKind} kind @param {string | null | undefined} text @param {...(string | null | undefined)} plain @returns {string}
 */
export function names(kind, text, ...plain) {
  const real = text ?? "";
  if (!real || !hidden()) return real;
  if (kind === "space" || kind === "project") return project(real);
  if (kind === "branch") return branch(real);
  if (kind === "machine") return machine(real);
  if (kind === "title") return title(real);
  return kind === "path" ? path(real, home(), plain[0] ?? "") : label(real, ...plain);
}
