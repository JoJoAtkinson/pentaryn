/**
 * Pentaryn Stash — an Item Piles merchant's goods, as the party market reads them. ADAPTER. (Party market, slice B;
 * until then it knows no shop.)
 *
 * Read in Item Piles 3.3.4: `API.isItemPileMerchant(actor)`; `API.getPricesForItem(item)` without a buyer answers a list
 * of price groups, `[0]` the coin price while `primary` (`totalCost` in gp, `free: true` for one without a price; a
 * group with a `secondary` price wants something else than coins); pieces in one price at `API.QUANTITY_FOR_PRICE_ATTRIBUTE`
 * (`flags.item-piles.system.quantityForPrice`); `flags.item-piles.item` `isService` and `infiniteQuantity`
 * ("default" asks the shop's own `flags.item-piles.data.infiniteQuantity`).
 */

/** @type {import("./core/market-types.mjs").Lot} */
const NONE = Object.freeze({ state: "out", item: null, img: "", cp: 0, lot: 1, stock: 0, have: 0, pieceCp: 0 });

/** Is this actor a shop? @param {Actor|null} _actor */
export function isMerchant(_actor) {
  return false;
}

/**
 * What a shop has of these goods now, at its live price. A shop or a row that is gone is `out`; a player's client and
 * the GM's give the same.
 * @param {string} _shop  uuid of the shop's actor  @param {string} _name  @param {string} _type
 * @returns {import("./core/market-types.mjs").Lot}
 */
export function lotOf(_shop, _name, _type) {
  return { ...NONE };
}
