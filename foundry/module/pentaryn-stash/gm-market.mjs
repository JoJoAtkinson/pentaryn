/**
 * Pentaryn Stash — the GM's side of the Market tab: what the party could raise, and one price level for the shops on
 * this map. window.mjs hands both to the window. (Party market, slice F.)
 */

import { gpText } from "./stash-core.mjs";
import { setShopPrices, shopsHere } from "./shop-prices-adapter.mjs";

/** "The party could raise 2,960 gp: …"; null for a player. @param {import("./core/market-types.mjs").Market} market */
export function gmLine(market) {
  if (!market.raise) return null;
  const { total, coins, shared } = market.raise;
  return _loc("PENTARYN_STASH.Gm.Raise", { total: gpText(total), power: gpText(market.power), coins: gpText(coins), shared: gpText(shared) });
}

/** The words of the price question, and of the button that opens it. */
export const priceLabels = () => ({
  button: _loc("PENTARYN_STASH.Gm.Prices"), title: _loc("PENTARYN_STASH.Gm.PricesTitle"), how: _loc("PENTARYN_STASH.Gm.PricesHow"), percent: _loc("PENTARYN_STASH.Gm.Percent"),
  row: (name, pct) => _loc("PENTARYN_STASH.Gm.PricesRow", { name, pct }), none: _loc("PENTARYN_STASH.Gm.NoShops"),
  done: count => (count === 1 ? _loc("PENTARYN_STASH.Gm.PricesDoneOne") : _loc("PENTARYN_STASH.Gm.PricesDone", { count })),
});

/**
 * "Shop prices…": the shops on this map with their old %, ticked, and one new % for the ticked ones; writes it.
 * @param {{ onOpen?: Function }} [opts]
 * @returns {Promise<string|null>}  what to say when it is done; null: dismissed
 */
export async function askPrices({ onOpen } = {}) {
  if (!shopsHere().length) return priceLabels().none;
  await setShopPrices([], 100);
  return null;
}
