/**
 * pentaryn-stash core — D&D Beyond markers (plan 4). PURE.
 *
 * When a D&D Beyond item, or part of a stack, leaves its character, a marker stays on that character:
 *
 *   actor.flags["pentaryn-stash"].markers = {
 *     "<ddb id>": { id: "<ddb id>", definitionId: "<id>"|null, name: "Rope", type: "consumable", item: "<item id>", at: 1790000000000,
 *                   away: 3, part: true }
 *   }
 *
 * `away`: how many are with somebody else. `part`: the rest is, or was, still here, frozen. While it is,
 * no sync refills it and the marker waits; once it is used up a sync would bring the whole stack back.
 * `item`: what stayed of the row, else the one that left, or the one its pieces came back as.
 *
 * The key and `id` are ddb-importer's `flags.ddbimporter.id` (the character's inventory row), as a
 * string. After a sync has put a fresh copy back, the importer's correction pass deletes the copies
 * `planMarkers` names. A marker is dropped only when the sync's own D&D Beyond inventory no longer
 * lists the id, or when all of it comes back to the character.
 */

import { isStashable } from "./item.mjs";

/**
 * The marker an item leaves behind, or null when D&D Beyond does not list it (or it is an action).
 * @param {{ gone?: number, part?: boolean, before?: object|null }} [opts]  gone: how many leave now; part:
 *   some stay; before: the marker of this id already there, whose `away` counts on. One that is not
 *   `part` is of a thing that came back by hand: it starts again
 */
export function markerFor(item, now, { gone = item.quantity, part = false, before = null } = {}) {
  if (!item.ddb || item.ddb.action) return null;
  return { id: item.ddb.id, definitionId: item.ddb.definitionId, name: item.name, type: item.type, item: item.id, at: now,
    away: gone + (before?.part ? before.away ?? 0 : 0), ...(part ? { part: true } : {}) };
}

/** The marker after `n` pieces came back as `item`; null when that is all of them. */
export function markerBack(marker, n, item = marker.item) {
  return marker.away > n ? { ...marker, item, away: marker.away - n, part: true } : null;
}

/** The markers flag as a clean list; anything malformed is skipped. */
export function markerList(flag) {
  return Object.entries(flag ?? {})
    .filter(([key, m]) => m && typeof m === "object" && String(m.id) === key)
    .map(([key, m]) => ({ id: key, definitionId: m.definitionId == null ? null : String(m.definitionId), name: String(m.name ?? ""), type: String(m.type ?? ""), item: m.item ?? null, at: m.at ?? null,
      away: Number.isInteger(m.away) && m.away > 0 ? m.away : null, ...(m.part === true ? { part: true } : {}) }));
}

/** Is `item` the copy a sync put back for `marker`? Never a frozen item, an action, or another definition. */
export function matchesMarker(item, marker) {
  if (!item.ddb || item.frozen || item.ddb.action || !isStashable(item)) return false;
  if (item.ddb.id !== marker.id) return false;
  return !item.ddb.definitionId || !marker.definitionId || item.ddb.definitionId === marker.definitionId;
}

/** Is a frozen item of the marker's row here: given back, or the rest of a stack? */
const isBack = (marker, items) => items.some(i => i.frozen && i.ddb?.id === marker.id && !i.ddb.action);

/** The copies a sync put back for one marker; none while what is here may be the character's own. */
function copiesOf(marker, items) {
  if (isBack(marker, items) || (marker.part && items.some(i => i.id === marker.item))) return [];
  return items.filter(i => matchesMarker(i, marker));
}

/** Ids of every copy waiting to be removed. Frozen, it would pass for a thing given back, and stay for good. @param {object[]} markers  markerList's */
export const syncCopies = (markers, items) => new Set(markers.flatMap(m => copiesOf(m, items).map(i => i.id)));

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
 *   on the character again, so it was given back. For a `part` marker it is the rest of the stack (as is
 *   `marker.item` itself, if somebody unfroze it): nothing goes, and the marker stays.
 */
export function planMarkers(flag, items, inventory = null) {
  const remove = [], clear = [];
  for (const marker of markerList(flag)) {
    if (!marker.part && isBack(marker, items)) {
      clear.push({ marker: marker.id, why: "back" });
      continue;
    }
    for (const i of copiesOf(marker, items)) remove.push({ item: i.id, marker: marker.id, name: i.name });
    if (inventory && !inventory.includes(marker.id)) clear.push({ marker: marker.id, why: "gone" });
  }
  return { remove, clear };
}
