// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// What Windows does its own way when processes are read: PowerShell, command lines. From the author's own kumi (MIT).

// Herdr's Windows exec runs inside Linux when a WSL distribution is selected.
/** @param {string | undefined} platform @param {string | null | undefined} wsl `settings().wsl` */
export const nativeWindows = (platform, wsl) => platform === "windows" && !wsl;

/** `ps -o etime=` (`[[dd-]hh:]mm:ss`, GNU and BSD alike; `etimes` is GNU's only) in seconds. @param {string | null | undefined} text */
export function etimeSeconds(text) {
  const m = String(text ?? "").trim().match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/);
  if (!m) return null;
  return ((Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0)) * 60 + Number(m[3])) * 60 + Number(m[4]);
}
// Windows PowerShell 5.1 takes -EncodedCommand in UTF-16LE. The mod runtime has
// neither Buffer nor browser APIs. Encode paths separately: they're data, never code.
/** @param {string} text */
function encoded(text) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let bits = 0, count = 0, out = "";
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    bits = (bits << 16) | ((unit & 255) << 8) | (unit >> 8);
    count += 16;
    while (count >= 6) {
      count -= 6;
      out += alphabet[(bits >>> count) & 63];
    }
  }
  if (count) out += alphabet[(bits << (6 - count)) & 63];
  return out.padEnd(Math.ceil(out.length / 4) * 4, "=");
}

/** Runs a script in Windows PowerShell; its output, or null. `path` reaches it as `$path`. @param {typeof import("herdr").exec} exec @param {string} script @param {string} [path] */
export async function powershell(exec, script, path = "") {
  const command = [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)",
    `$path = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${encoded(path)}'))`,
    script,
  ].join("\n");
  const args = ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded(command)];
  const r = await exec("powershell.exe", args, { timeout: 4500 }).catch(() => null);
  return r?.code === 0 ? r.stdout : null;
}

// Win32 argv: backslashes are literal except before a quote. An odd last
// backslash escapes the quote, each preceding pair contributes one backslash.
/** @param {string} line */
function windowsArgs(line) {
  /** @type {string[]} */ const args = [];
  let i = 0;
  while (i < line.length) {
    if (/[ \t]/.test(line[i])) { i++; continue; }
    let quoted = false, arg = "";
    while (i < line.length && (quoted || !/[ \t]/.test(line[i]))) {
      const start = i;
      while (line[i] === "\\") i++;
      const n = i - start;
      if (line[i] !== '"') {
        arg += line.slice(start, i);
        if (i < line.length && (quoted || !/[ \t]/.test(line[i]))) arg += line[i++];
        continue;
      }
      arg += "\\".repeat(n >> 1);
      i++;
      if (n % 2) arg += '"';
      else if (quoted && line[i] === '"') { arg += '"'; i++; }
      else quoted = !quoted;
    }
    if (quoted) return [];
    args.push(arg);
  }
  return args;
}

/** A folder where pi-jar keeps the session of a sub-agent. @param {unknown} dir */
export function isJarDir(dir) {
  return typeof dir === "string" && /^[a-z]:[\\/]/i.test(dir)
    && /[\\/]pi-jar-(scout|fork)-[\w-]+[\\/]?$/i.test(dir)
    && !/[\x00-\x1f"*?<>|]/.test(dir);
}

/** The one named by a pi-jar worker's command line, or null. @param {unknown} line */
export function piSessionDir(line) {
  if (typeof line !== "string") return null;
  const args = windowsArgs(line);
  const flag = args.indexOf("--session-dir");
  if (flag < 1 || flag !== args.lastIndexOf("--session-dir") || args.slice(0, flag).includes("--")) return null;
  const dir = args[flag + 1];
  return isJarDir(dir) ? dir : null;
}
