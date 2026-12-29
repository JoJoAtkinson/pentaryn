/**
 * Pentaryn Stash — the GM's side of the Market tab: what the party could raise, and one price level for the shops on
 * this map. window.mjs hands both to the window.
 */

import { gpText } from "./stash-core.mjs";
import { ask, esc } from "./dialog-adapter.mjs";
import { viewedScene } from "./party-adapter.mjs";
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
 * @returns {Promise<string|null>}  what to say when it is done; null: dismissed, or nothing was ticked
 */
export async function askPrices({ onOpen } = {}) {
  const shops = shopsHere(viewedScene()), words = priceLabels();
  if (!shops.length) return words.none;
  const now = shops.every(s => s.pct === shops[0].pct) ? shops[0].pct : 100;
  const out = await ask({
    title: words.title, onOpen,
    content: `<p>${esc(words.how)}</p><div class="pst-shops">${shops.map(s =>
      `<label><input type="checkbox" value="${esc(s.uuid)}" checked><span>${esc(words.row(s.name, s.pct))}</span></label>`).join("")}</div>
      <label class="pst-field"><span>${esc(words.percent)}</span><input type="number" name="pct" min="1" max="1000" step="1" value="${now}" required autofocus></label>`,
    value: form => ({ pct: Number(form.querySelector('[name="pct"]').value), uuids: [...form.querySelectorAll('[type="checkbox"]')].filter(box => box.checked).map(box => box.value) }),
  });
  return out?.uuids.length ? words.done(await setShopPrices(out.uuids, out.pct)) : null;
}
