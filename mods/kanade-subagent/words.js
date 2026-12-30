// What someone's files say, made fit to be drawn or used. Pure.
import { tidy } from "./sessions.js";

/** @param {unknown} value */
export const text = value => typeof value === "string" && value.trim() ? value : null;
/** A name on one line, not too long. @param {unknown} value */
export const oneLine = value => { const line = tidy(String(text(value) ?? "").slice(0, 2000).replace(/\s+/g, " ")); return line.length > 160 ? `${line.slice(0, 159)}…` : line; };
/** A conversation's file: whatever else it says, only something like one is read. @param {unknown} value */
export const pathOf = value => typeof value === "string" && value.length <= 4096 && /^\/.*\.(jsonl|output)$/.test(value) && !/[\x00-\x1f\x7f]/.test(value) && !value.split("/").includes("..") ? value : null;
/** A terminal as its own machine names it. @param {string} address */
export const bareOf = address => address.slice(address.lastIndexOf("/") + 1);
/** The machine of a terminal, null for this one. @param {string} address */
export const machineOf = address => address.includes("/") ? address.slice(0, address.lastIndexOf("/")) : null;
