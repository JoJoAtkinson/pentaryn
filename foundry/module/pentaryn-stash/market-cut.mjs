/**
 * Pentaryn Stash — the party market now: the party's cut, what the shops have, the two settings and the last buy,
 * put into core/market.mjs. The API's `market` and the plans on the GM read it here, so both see the same. Reads only.
 */

import { buildMarket, wishRef } from "./stash-core.mjs";
import { marketSettings } from "./settings.mjs";
import { lastReceipt } from "./market-adapter.mjs";
import { lotOf } from "./shop-adapter.mjs";
import { boughtText } from "./text-adapter.mjs";

/** What the shops have of every item wished for, by WishRow id. */
const lotsFor = cut => Object.fromEntries(cut.members.flatMap(m => Object.entries(m.wishes).filter(([, w]) => w.kind === "item")
  .map(([id, w]) => [wishRef(m.id, id), lotOf(w.shop, w.name, w.type)])));

/**
 * @param {import("./core/claim.mjs").PartyCut} cut
 * @param {string|null} viewer  root actor id; null: a GM without a character
 * @param {{ gm?: boolean }} [opts]  tell what the whole party could raise
 * @returns {{ market: import("./core/market-types.mjs").Market, lots: Record<string, import("./core/market-types.mjs").Lot> }}
 */
export function marketNow(cut, viewer, { gm = false } = {}) {
  const lots = lotsFor(cut);
  const market = buildMarket({ cut, viewer, lots, ...marketSettings(), gm });
  const last = lastReceipt(market.party.map(m => m.id));
  return { lots, market: { ...market, last: last && { id: last.id, by: last.flag.by, at: last.flag.at, text: boughtText(last.flag) } } };
}
