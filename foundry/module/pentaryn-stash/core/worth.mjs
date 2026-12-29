/**
 * pentaryn-stash core — what a thing is worth. PURE.
 */

const GP = 100;

/** Pieces in the bundle whose price ddb-importer (and dnd5e's own arrows) writes on every single piece; 1: the price is its own. */
function bundleOf({ subtype, name, weight }) {
  if (subtype === "ammo") return 20;
  if (weight > 0.1) return 1;                                         // a whole bag of them
  return /caltrop/i.test(name) ? 20 : /ball bearing/i.test(name) ? 1000 : 1;
}

/**
 * What ONE piece is worth as money, in copper: the only reader of a price. 0 while it is not identified.
 * ddb-importer gives each piece of a bundle the price of the whole one: divided here.
 * @param {import("./item.mjs").ItemCut} item
 * @returns {number}
 */
export function pieceCp(item) {
  return item.price >= GP ? Math.floor(item.price / bundleOf(item)) : item.price;
}

/** The price to write on an item so that `pieceCp` reads `cp`: its inverse. */
export const priceFor = (item, cp) => (cp < GP ? cp : cp * bundleOf(item));

/** DMG 2024, "Magic Item Rarities and Values", in gold. An artifact is priceless there: here it counts as the most there is. */
const BY_RARITY = Object.freeze({ common: 100, uncommon: 400, rare: 4000, veryRare: 40000, legendary: 200000, artifact: 200000 });

/**
 * What ONE piece counts for in the Gear value picture: `pieceCp`, or for magic without a price the usual one of its rarity.
 * As the DMG has it: a consumable counts half, a scroll whole, and ten pieces of ammunition as one potion.
 * @param {import("./item.mjs").ItemCut} item
 * @returns {number}
 */
export function gearCp(item) {
  const worth = pieceCp(item);
  if (worth > 0 || !item.magic) return worth;
  const usual = (BY_RARITY[item.rarity] ?? 0) * GP;
  if (item.type !== "consumable" || item.subtype === "scroll") return usual;
  return item.subtype === "ammo" ? usual / 20 : usual / 2;
}
