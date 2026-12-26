/**
 * Pentaryn Drop Bin — the socketlib adapter. The only file that touches `socketlib`.
 *
 * World settings and file uploads are GM-only, so a player's ledger entry is relayed to a GM:
 * `registerRecord(fn)` runs at `socketlib.ready` and registers the "record" handler;
 * `executeAsGM("record", entry)` sends one; a GM who is not the active one uses `recordOn`, since
 * socketlib runs executeAsGM on the caller's own client when he is a GM. Before `socketlib.ready`
 * (or without socketlib) there is no socket and `hasSocket()` is false.
 */

import { MODULE } from "./dropbin-core.mjs";

let socket = null;

/** Register this module with socketlib and its "record" handler (GM side runs `fn(entry, opts)`). */
export function registerRecord(fn) {
  socket = globalThis.socketlib.registerModule(MODULE);
  socket.register("record", fn);
}

export const hasSocket = () => !!socket;

/** Is socketlib loaded at all (a hot re-import after ready registers at once)? */
export const socketlibPresent = () => !!globalThis.socketlib;

/** Run `name` on a GM's client through socketlib; its promise rejects when no GM is connected. */
export function executeAsGM(name, data) {
  return socket.executeAsGM(name, data);
}

/** Record `entry` on that user's client (`opts`: appendEntry's); rejects when they are not connected, or leave first. */
export function recordOn(userId, entry, opts) {
  return socket.executeAsUser("record", userId, entry, ...(opts ? [opts] : []));
}

/** Forget the socket (uninstall). */
export function resetSocket() {
  socket = null;
}
