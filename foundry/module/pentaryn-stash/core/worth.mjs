/**
 * pentaryn-stash core — what a thing is worth. PURE. (Party market, slice A; until then every call throws.)
 */

/**
 * What ONE piece is worth as money, in copper: the only reader of a price. 0 while it is not identified.
 * ddb-importer gives each piece of a bundle the price of the whole one: divided here.
 * @param {import("./item.mjs").ItemCut} item
 * @returns {number}
 */
export function pieceCp(item) {
  throw new Error("UNSUPPORTED: pieceCp is not built yet");
}

/**
 * What ONE piece counts for in the Gear value picture: `pieceCp`, or for magic without a price the usual one of its rarity.
 * @param {import("./item.mjs").ItemCut} item
 * @returns {number}
 */
export function gearCp(item) {
  throw new Error("UNSUPPORTED: gearCp is not built yet");
}
