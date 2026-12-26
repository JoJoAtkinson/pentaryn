/**
 * pentaryn-stash core — the document data a move writes, one function per kind of Intent row
 * (core/move.mjs). PURE: write-adapter.mjs sends it.
 */

/** The operation option on every stash write; dropbin's ledger skips a delete that carries it. */
export const MOVE_OPTION = "pentarynStash";

/** ddb-importer leaves an item with this alone. */
export const FREEZE = "flags.ddbimporter.ignoreItemImport";
const FROZEN = Object.freeze({ ignoreItemImport: true });

/**
 * The update of a stack that was added to or taken from, for one `raise` row or one `reduce` row
 * with something left: the new number, its stamp, and the freeze (plan 4: a stack that got looted
 * pieces, and the part of a stack left behind, are both safe from a D&D Beyond sync).
 */
export function stackData(row, requestId) {
  return { _id: row.id, "system.quantity": row.quantity, "flags.pentaryn-stash.stamp": requestId, [FREEZE]: true,
    ...(row.since ? { "flags.pentaryn-stash.since": row.since } : {}) };
}

/** The update of an actor's or a container's coins, for one `coins` row. */
export function coinData(row, requestId) {
  return { "flags.pentaryn-stash.stamp": requestId, ...Object.fromEntries(Object.entries(row.set).map(([d, n]) => [`system.currency.${d}`, n])) };
}

/**
 * The source data of a moved copy (plan 5, "on every create"): not equipped, attuned or prepared,
 * the container link remapped, our flag written whole, frozen against a D&D Beyond sync.
 * @param {object} raw  item.toObject() of the source
 * @param {{ id: string, parent: string|null, quantity: number, flag: object }} row  an Intent `create` row
 */
export function copyData(raw, row) {
  const data = structuredClone(raw);
  for (const key of ["ownership", "folder", "sort"]) delete data[key];
  data._id = row.id;
  data.system = { ...data.system, quantity: row.quantity, container: row.parent };
  for (const key of ["equipped", "attuned"]) if (key in data.system) data.system[key] = false;
  if ("prepared" in data.system) data.system.prepared = typeof data.system.prepared === "number" ? 0 : false;
  data.flags = { ...data.flags, "pentaryn-stash": structuredClone(row.flag),
    ddbimporter: { ...data.flags?.ddbimporter, ...FROZEN } };
  return data;
}

/**
 * A new Party Purse (plan 2.6): an ordinary container, weightless itself, its coins counting.
 * @param {{ id: string, flag: object, coins: Record<string, number> }} row  a `source: null` create row
 * @param {{ name: string, img: string }} look
 */
export function purseData(row, { name, img }) {
  return { _id: row.id, name, img, type: "container",
    system: { quantity: 1, weight: { value: 0, units: "lb" }, currency: { ...row.coins }, container: null },
    flags: { "pentaryn-stash": structuredClone(row.flag), ddbimporter: { ...FROZEN } } };
}
