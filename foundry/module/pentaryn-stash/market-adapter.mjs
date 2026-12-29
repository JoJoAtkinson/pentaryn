/**
 * Pentaryn Stash — what the party market keeps in documents: receipts read, wishes and marks written. ADAPTER.
 */

import { MODULE, MOVE_OPTION } from "./stash-core.mjs";
import { flagPath, readFlag } from "./lib/flags.mjs";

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

/** One key of our flags, whole; `value` null removes it. No sheet is drawn again for it. */
async function writeKey(uuid, key, value, requestId) {
  const { documentName, id, parent } = fromUuidSync(uuid);
  await foundry.documents.modifyBatch([{ action: "update", documentName, parent: parent ?? null, render: false, [MOVE_OPTION]: requestId,
    updates: [{ _id: id, [flagPath(MODULE, key)]: value === null ? _del : _replace(value) }] }]);
}

/** Write one wish, or remove it (`wish` null). */
export const writeWish = (actorUuid, id, wish, requestId) => writeKey(actorUuid, `wishes.${id}`, wish, requestId);

/** Mark an item for To sell, or take the mark off (`sell` null). */
export const writeSell = (itemUuid, sell, requestId) => writeKey(itemUuid, "sell", sell, requestId);
