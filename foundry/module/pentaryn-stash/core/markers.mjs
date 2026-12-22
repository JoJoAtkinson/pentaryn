/**
 * pentaryn-stash core — D&D Beyond markers (plan 4). PURE.
 *
 * When a D&D Beyond item leaves its character whole, a marker stays on that character:
 *
 *   actor.flags["pentaryn-stash"].markers = {
 *     "<ddb id>": { id: "<ddb id>", definitionId: "<id>"|null, name: "Rope", type: "consumable", item: "<old item id>", at: 1790000000000 }
 *   }
 *
 * The key and `id` are ddb-importer's `flags.ddbimporter.id` (the character's inventory row), as a
 * string. After a sync has put a fresh copy back, the importer's correction pass deletes the copies
 * `planMarkers` names. A marker is dropped only when the sync's own D&D Beyond inventory no longer
 * lists the id, or when the item comes back to the character.
 */

import { isStashable } from "./item.mjs";

/** The marker an item leaves behind, or null when D&D Beyond does not list it (or it is an action). */
export function markerFor(item, now) {
  if (!item.ddb || item.ddb.action) return null;
  return { id: item.ddb.id, definitionId: item.ddb.definitionId, name: item.name, type: item.type, item: item.id, at: now };
}

/** The markers flag as a clean list; anything malformed is skipped. */
export function markerList(flag) {
  return Object.entries(flag ?? {})
    .filter(([key, m]) => m && typeof m === "object" && String(m.id) === key)
    .map(([key, m]) => ({ id: key, definitionId: m.definitionId == null ? null : String(m.definitionId), name: String(m.name ?? ""), type: String(m.type ?? ""), item: m.item ?? null, at: m.at ?? null }));
}

/** Is `item` the copy a sync put back for `marker`? Never a frozen item, an action, or another definition. */
export function matchesMarker(item, marker) {
  if (!item.ddb || item.frozen || item.ddb.action || !isStashable(item)) return false;
  if (item.ddb.id !== marker.id) return false;
  return !item.ddb.definitionId || !marker.definitionId || item.ddb.definitionId === marker.definitionId;
}

/**
 * Every id D&D Beyond lists for a character, from the `ddbCharacter` a finished sync hands over
 * (ddb-importer 7.5.9: `source.ddb.character.inventory[].id` and `customItems[].id`).
 * @returns {string[]|null}  null when the inventory is not there: then nothing may be cleared
 */
export function inventoryIds(ddbCharacter) {
  const character = ddbCharacter?.source?.ddb?.character;
  if (!Array.isArray(character?.inventory)) return null;
  return [...character.inventory, ...(Array.isArray(character.customItems) ? character.customItems : [])]
    .filter(i => i?.id !== undefined && i?.id !== null).map(i => String(i.id));
}

/**
 * What a correction run does with the markers.
 * @param {object} flag  actor.flags["pentaryn-stash"].markers
 * @param {import("./item.mjs").ItemCut[]} items  the character's items now
 * @param {string[]|null} [inventory]  inventoryIds(ddbCharacter), in the sync's own hook only; any
 *   other run (GM login, a new importer version, by hand) passes null and clears nothing
 * @returns {{ remove: { item: string, marker: string, name: string }[], clear: { marker: string, why: "gone"|"back" }[] }}
 *   remove: item ids to delete; clear: marker keys to delete. "back": a frozen item with that id is
 *   on the character again, so it was given back.
 */
export function planMarkers(flag, items, inventory = null) {
  const remove = [], clear = [];
  for (const marker of markerList(flag)) {
    const back = items.some(i => i.frozen && i.ddb?.id === marker.id && !i.ddb.action);
    if (back) {
      clear.push({ marker: marker.id, why: "back" });
      continue;
    }
    for (const i of items) if (matchesMarker(i, marker)) remove.push({ item: i.id, marker: marker.id, name: i.name });
    if (inventory && !inventory.includes(marker.id)) clear.push({ marker: marker.id, why: "gone" });
  }
  return { remove, clear };
}
