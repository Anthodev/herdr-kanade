// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// Opening a file as the person would: in their editor, in a tab of the space shown, else in the application the system has for it.
//
// From kumi-files, whose actions.js is Herdr Roundup's (Apache-2.0), adapted from cybertron288/herdr-mods `filetree` (MIT,
// (c) 2026 cybertron288). Changed: a tab for the editor, a line to go to. See licenses/.
import { exec, run, settings, spaces, window } from "herdr";
import { onWindows } from "./repo.js";

/** Whether $VISUAL or $EDITOR is set on this computer. @type {boolean | null} */ let editor = null;
/** Asks for it, once. */
export async function askEditor() {
  if (editor !== null || onWindows(null)) return;
  const r = await exec("sh", ["-c", `printf %s "\${VISUAL:-$EDITOR}"`]).catch(() => null);
  if (r) editor = Boolean(r.stdout.trim());
}
/** Another machine has no application of ours: there it is always an editor. @param {string | null} on */
export const hasEditor = on => Boolean(on) || editor === true;

// $EDITOR may hold arguments ("code --wait"): it is a line for the shell, as git takes it. $2: a line, which each one asks for in its way.
const EDIT = `e=\${VISUAL:-\${EDITOR:-vi}}; p=$1; n=$2; name=\${e%% *}
if [ -n "$n" ]; then case \${name##*/} in
  vi|vim|nvim|view|nano|emacs|emacsclient|micro|kak|joe|jed|mg|ne|less) eval "exec $e +$n \\"\\$p\\"" ;;
  code|code-insiders|codium|cursor|windsurf) eval "exec $e --goto \\"\\$p:$n\\"" ;;
  hx|helix|zed|subl) eval "exec $e \\"\\$p:$n\\"" ;;
esac; fi
eval "exec $e \\"\\$p\\""`;
const WSL = `[ -e "$1" ] && w=$(wslpath -w "$1") || exit 1; explorer.exe "$w"; exit 0`;

/** @param {string} path @returns {[string, string[]]} */
function opener(path) {
  const platform = window()?.platform;
  if (platform === "windows") return settings()?.wsl ? ["sh", ["-c", WSL, "open", path]] : ["powershell", ["-NoProfile", "-Command", `Invoke-Item -LiteralPath '${path.replace(/['‘’‚‛]/g, "$&$&")}'`]];
  return platform === "macos" ? ["open", ["--", path]] : ["xdg-open", [path]];
}

/** Rejects with the reason. @param {string} path absolute @param {{ folder: string, on?: string | null, line?: number | null }} o `folder`: where the editor starts */
export async function openFile(path, { folder, on = null, line = null }) {
  if (hasEditor(on)) {
    const name = path.slice(Math.max(path.lastIndexOf("/"), /^[a-z]:|^\\\\/i.test(path) ? path.lastIndexOf("\\") : -1) + 1).replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "\ufffd");
    run("tab.new", { name, space: spaces().find(s => s.active)?.id, folder, argv: ["sh", "-c", EDIT, "edit", path, line ? String(line) : ""] });
    return;
  }
  const [program, args] = opener(path), r = await exec(program, args);
  if (r.code !== 0) throw new Error(r.stderr.trim() || "No application opens it.");
}
