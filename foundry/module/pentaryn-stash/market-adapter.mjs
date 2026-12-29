/**
 * Pentaryn Stash — what the party market keeps in documents: receipts read, wishes and marks written. ADAPTER.
 */

import { MODULE } from "./stash-core.mjs";
import { readFlag } from "./lib/flags.mjs";

/** A receipt of a party buy by its message id: `{ id, flag }` (core/market-types.mjs Receipt), or null. */
export function receiptAt(id) {
  const flag = readFlag(game.messages.get(id), MODULE, "buy");
  return flag?.v === 1 ? { id, flag } : null;
}

/**
 * The newest buy of these characters while it can still be taken back: null when there was none, or when it has been
 * undone (the one before it stays bought).
 * @param {string[]} ids  the party's root actor ids
 */
export function lastReceipt(ids) {
  let last = null;
  const undone = new Set();
  for (const message of game.messages) {
    const note = readFlag(message, MODULE, "undo");
    if (note) undone.add(note.of);
    const receipt = receiptAt(message.id);
    if (receipt?.flag.party.some(id => ids.includes(id)) && !(last?.flag.at > receipt.flag.at)) last = receipt;
  }
  return last && !undone.has(last.id) ? last : null;
}

/** Write one wish whole, or remove it (`wish` null). One key, no sheet is drawn again. (Party market, slice B.) */
export async function writeWish(_actorUuid, _id, _wish, _requestId) {
  throw new Error("UNSUPPORTED: writeWish is not built yet");
}

/** Mark an item for To sell, or take the mark off (`sell` null). (Party market, slice B.) */
export async function writeSell(_itemUuid, _sell, _requestId) {
  throw new Error("UNSUPPORTED: writeSell is not built yet");
}
