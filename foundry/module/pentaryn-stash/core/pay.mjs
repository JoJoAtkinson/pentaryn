/**
 * pentaryn-stash core — paying out of the party gold and To sell. PURE.
 */

import { COIN_CP } from "./market-types.mjs";

/** Copper in a set of coins: `{ gp: 3, sp: 5 }` → 350. @param {Record<string, number>} coins */
export const cpOf = coins => Object.entries(coins ?? {}).reduce((sum, [coin, n]) => sum + n * (COIN_CP[coin] ?? 0), 0);

/**
 * Copper as coins, few of them: tens of gold as pp, then gp, sp, cp. Every denomination is named (`ep: 0`), so
 * writing it leaves nothing of what was there.
 * @param {number} cp
 * @returns {{ pp: number, gp: number, ep: 0, sp: number, cp: number }}
 */
export const mint = cp => ({ pp: Math.floor(cp / 1000), gp: Math.floor(cp / 100) % 10, ep: 0, sp: Math.floor(cp / 10) % 10, cp: cp % 10 });

/** What things of this worth bring, after the trade-in cut. Rounded once, on the sum. */
export const afterCut = (worth, tradeInCut) => Math.floor(worth * (100 - tradeInCut) / 100);

/** What To sell is worth now, before the cut. @param {import("./market-types.mjs").SellRow[]} sell */
export const worthOf = sell => sell.reduce((sum, row) => sum + (row.counts ? row.cp * row.quantity : 0), 0);

/** From the top, whole pieces, until they bring `due`. */
function sellFor(sell, due, tradeInCut) {
  const need = Math.ceil(due * 100 / (100 - tradeInCut)), sold = [];
  let worth = 0;
  for (const { uuid, carrier, name, quantity, cp, counts } of sell) {
    if (worth >= need) break;
    const take = counts && cp > 0 ? Math.min(quantity, Math.ceil((need - worth) / cp)) : 0;
    if (take <= 0) continue;
    sold.push({ uuid, carrier, name, take, cp: take * cp });
    worth += take * cp;
  }
  return { sold, change: afterCut(worth, tradeInCut) - due };
}

/**
 * How a cost is paid: the fullest purse first, then To sell from the top, whole pieces, only as many as needed;
 * what is left over goes into the purse that was the fullest, or a new one on the last carrier.
 * @param {object} p
 * @param {{ uuid: string, coins: Record<string, number> }[]} p.purses  every Party Purse of the party
 * @param {import("./market-types.mjs").SellRow[]} p.sell   To sell in its order; rows that do not count are skipped
 * @param {number} p.tradeInCut  @param {number} p.cost
 * @returns {import("./market-types.mjs").Pay}
 */
export function planPay({ purses, sell, tradeInCut, cost }) {
  const full = purses.map(({ uuid, coins }) => ({ uuid, was: coins, had: cpOf(coins) })).sort((a, b) => b.had - a.had || (a.uuid < b.uuid ? -1 : 1));
  const gold = full.reduce((sum, p) => sum + p.had, 0);
  const short = Math.max(0, cost - gold - afterCut(worthOf(sell), tradeInCut));
  if (cost <= 0 || short > 0) return { ok: false, cost, short, purses: [], newPurse: null, sold: [], goldAfter: gold };
  let due = cost;
  for (const p of full) {
    const paid = Math.min(p.had, due);
    p.left = p.had - paid;
    due -= paid;
  }
  const { sold, change } = sellFor(sell, due, tradeInCut);
  if (full.length) full[0].left += change;
  return {
    ok: true, cost, short: 0,
    purses: full.filter(p => p.left !== p.had).map(({ uuid, was, left }) => ({ uuid, was, set: mint(left) })),
    newPurse: change > 0 && !full.length ? { carrier: sold.at(-1).carrier, cp: change } : null,
    sold, goldAfter: gold + afterCut(sold.reduce((sum, s) => sum + s.cp, 0), tradeInCut) - cost,
  };
}
