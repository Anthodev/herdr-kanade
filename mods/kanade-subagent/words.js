// What someone's files say, made fit to be drawn or used. Pure.
import { tidy } from "./sessions.js";

/** @param {unknown} value */
export const text = value => typeof value === "string" && value.trim() ? value : null;
/** A name on one line, not too long. @param {unknown} value */
export const oneLine = value => { const line = tidy(String(text(value) ?? "").slice(0, 2000).replace(/\s+/g, " ")); return line.length > 160 ? `${line.slice(0, 159)}…` : line; };
/** A conversation's file: whatever else it says, only something like one is read. @param {unknown} value */
export function pathOf(value, suffix = "") {
  if (typeof value !== "string" || value.length > 4096 || !value.endsWith(suffix) || !/\.(jsonl|output)$/.test(value) || /\p{Cc}/u.test(value)) return null;
  const parts = value.split(/[\\/]/);
  if (parts.includes("..")) return null;
  const network = /^[\\/]{2}/.test(value);
  if (!network && value.startsWith("/")) return value;
  if (network ? parts.length < 5 || /\s/.test(parts[2]) : !/^[a-z]:[\\/]/i.test(value)) return null;
  return parts.slice(network ? 2 : 1).every(part => part && !/[:*?"<>|]|[. ]$/.test(part)) ? value : null;
}

/** PID-backed snapshots have a lifetime shorter than an open conversation. @param {string} path */
export const privateDump = path => /\/\.cache\/herdr-kanade\/context\/pi\/proc-\d+\.jsonl$/.test(path);
/** A terminal as its own machine names it. @param {string} address */
export const bareOf = address => address.slice(address.lastIndexOf("/") + 1);
/** The machine of a terminal, null for this one. @param {string} address */
export const machineOf = address => address.includes("/") ? address.slice(0, address.lastIndexOf("/")) : null;
