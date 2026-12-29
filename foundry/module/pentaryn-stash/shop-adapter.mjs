/**
 * Pentaryn Stash — an Item Piles merchant's goods, as the party market reads them. ADAPTER.
 * The same goods are found again by name and type: a restock makes new ids.
 *
 * Read in Item Piles 3.3.4: `API.isItemPileMerchant(actor)`; `API.getPricesForItem(item)` without a buyer answers a list
 * of price groups, `[0]` the coin price while `primary` (`totalCost` in gp, `free: true` for one without a price; a
 * group with a `secondary` price wants something else than coins); pieces in one price at `API.QUANTITY_FOR_PRICE_ATTRIBUTE`
 * (`flags.item-piles.system.quantityForPrice`); `flags.item-piles.item` `hidden` (players do not see the row),
 * `notForSale`, `isService` and `infiniteQuantity` ("default" asks the shop's own `flags.item-piles.data.infiniteQuantity`).
 */

import { coinCount, itemOf, pieceCp } from "./stash-core.mjs";
import { readFlag } from "./lib/flags.mjs";

/** @type {import("./core/market-types.mjs").Lot} */
const NONE = Object.freeze({ state: "out", item: null, img: "", cp: 0, lot: 1, stock: 0, have: 0, pieceCp: 0 });

const api = () => globalThis.game?.itempiles?.API ?? null;

/** Is this actor a shop? @param {Actor|null} actor */
export const isMerchant = actor => actor?.documentName === "Actor" && api()?.isItemPileMerchant?.(actor) === true;

/** The price of one lot in copper; 0 when it has none, or wants something else than coins. */
function priceOf(item) {
  const [price] = api().getPricesForItem(item);
  return !price || price.prices.some(p => p.secondary) ? 0 : Math.round(price.totalCost * 100);
}

/** One row of a shop as a Lot. */
function rowLot(shop, item) {
  const sold = readFlag(item, "item-piles", "item") ?? {}, cut = itemOf(item), row = { ...NONE, item: item.uuid, img: item.img };
  const full = coinCount(cut.coins) > 0 || [...shop.items].some(i => i.system.container === item.id);
  const cp = full || sold.isService ? 0 : priceOf(item);
  if (!cp) return { ...row, state: "ask" };
  const endless = { yes: true, no: false }[sold.infiniteQuantity] ?? api().getActorFlagData(shop).infiniteQuantity === true;
  const lot = Math.max(1, Math.floor(Number(foundry.utils.getProperty(item, api().QUANTITY_FOR_PRICE_ATTRIBUTE)) || 1));
  const stock = Math.floor(cut.quantity / lot);
  if (sold.hidden || sold.notForSale || (!endless && stock < 1)) return row;       // not for sale: also how a sold-out bag is marked
  return { state: "ok", item: item.uuid, img: item.img, cp, lot, stock: endless ? null : stock, have: endless ? null : cut.quantity, pieceCp: pieceCp(cut) };
}

/**
 * What a shop has of these goods now, at its live price. A shop or a row that is gone is `out`; a player's client and
 * the GM's give the same.
 * @param {string} shop  uuid of the shop's actor  @param {string} name  @param {string} type
 * @returns {import("./core/market-types.mjs").Lot}
 */
export function lotOf(shop, name, type) {
  const actor = fromUuidSync(shop);
  if (!isMerchant(actor)) return { ...NONE };
  const lots = [...actor.items].filter(i => i.name === name && i.type === type).map(i => rowLot(actor, i));
  return lots.find(l => l.state === "ok") ?? lots[0] ?? { ...NONE };
}
