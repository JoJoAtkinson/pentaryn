/**
 * A stand-in for pentaryn-stash as this module meets it: the `markers.plan` it asks, and what a move
 * leaves on both characters. A module's own files import nothing from another module (the imports gate),
 * so the contract is pinned from data instead: stash.test.mjs runs `markersPlan` against the stash's own
 * shared rows (pentaryn-stash/test/fixtures/markers.json, which the stash runs its real planner on) and
 * checks the method in the stash's describe golden.
 */

const STASH = "pentaryn-stash";
const NOW = 1_790_000_000_000;
const HANDED = ["weapon", "equipment", "consumable", "tool", "loot", "container"];

/** The D&D Beyond row of a thing that can be handed over, or null (a feature, an action, a found thing). */
function rowOf(item) {
  const ddb = item.flags?.ddbimporter;
  if (ddb?.id === undefined || ddb.action === true || !HANDED.includes(item.type)) return null;
  return { id: String(ddb.id), definitionId: ddb.definitionId === undefined ? null : String(ddb.definitionId), frozen: ddb.ignoreItemImport === true };
}

/** pentaryn-stash `markers.plan`, over the character's marker flag and items (source data). */
export function markersPlan(flag, items, inventory = null) {
  const remove = [], clear = [];
  const rows = items.map(item => ({ item, row: rowOf(item) })).filter(r => r.row);
  for (const marker of Object.values(flag ?? {})) {
    const same = rows.filter(r => r.row.id === marker.id);
    // part of a stack was given: what is still here is the rest of it, and the marker waits
    const rest = marker.part && (same.some(r => r.row.frozen) || items.some(i => i._id === marker.item));
    if (!marker.part && same.some(r => r.row.frozen)) {
      clear.push({ marker: marker.id, why: "back" });
      continue;
    }
    if (!rest) for (const { item, row } of same) {
      if (!row.definitionId || !marker.definitionId || row.definitionId === marker.definitionId) remove.push({ item: item._id, marker: marker.id, name: item.name });
    }
    if (inventory && !inventory.includes(marker.id)) clear.push({ marker: marker.id, why: "gone" });
  }
  return { remove, clear };
}

/** The published API, as far as the importer looks. */
export const stashApi = Object.freeze({
  markers: Object.freeze({
    plan: (actor, { ddbCharacter } = {}) => markersPlan(actor.flags[STASH]?.markers, [...actor.items.values()].map(i => i.toObject()),
      ddbCharacter?.source?.ddb?.character?.inventory?.map(i => String(i.id)) ?? null),
  }),
});

let serial = 0;

/**
 * A move of the party stash, done: `gives` are [name, quantity?] of `from`'s items. The copies on `to`
 * are new items, shared and frozen, a bag with its contents; what D&D Beyond listed leaves a marker on a
 * D&D Beyond giver that counts the pieces `away`, and drops the receiver's; the rest of a divided stack
 * is frozen, and its marker says `part`.
 */
export function give(from, to, gives, { ddb = true, toDdb = true } = {}) {
  const mark = (i, away, part) => {
    const row = rowOf(i.toObject());
    if (!row || !ddb) return;
    const markers = (from.flags[STASH] ??= {}).markers ??= {}, before = markers[row.id];
    markers[row.id] = { id: row.id, definitionId: row.definitionId, name: i.name, type: i.type, item: i.id, at: NOW, away: away + (before?.part ? before.away : 0), ...(part ? { part: true } : {}) };
  };
  for (const [name, quantity] of gives) {
    const items = [...from.items.values()];
    const top = items.find(i => i.name === name);
    const n = quantity ?? top.system.quantity;
    const moved = [top, ...items.filter(i => i.system.container === top.id)];
    const ids = new Map(moved.map(i => [i.id, `gv${String(++serial).padStart(14, "0")}`]));
    to.createEmbeddedDocuments("Item", moved.map(i => {
      const { name: called, type, system, flags } = i.toObject();
      return { _id: ids.get(i.id), name: called, type, system: { ...system, quantity: i === top ? n : system.quantity, container: ids.get(system.container) ?? null },
        flags: { ...flags, ddbimporter: { ...flags.ddbimporter, ignoreItemImport: true }, ...(i === top ? { [STASH]: { shared: true, since: NOW, knownBy: { [from.id]: true, [to.id]: true } } } : {}) } };
    }), {});
    if (n < top.system.quantity) {
      mark(top, n, true);
      top._source.system.quantity -= n;
      top._source.flags.ddbimporter = { ...top._source.flags.ddbimporter, ignoreItemImport: true };
      continue;
    }
    for (const i of moved) {
      const row = rowOf(i.toObject());
      mark(i, i === top ? n : i.system.quantity, false);
      if (row && toDdb) delete to.flags[STASH]?.markers?.[row.id];
      from.items.delete(i.id);
    }
  }
}
