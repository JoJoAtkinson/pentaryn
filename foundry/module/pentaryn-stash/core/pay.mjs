/**
 * pentaryn-stash core — paying out of the party gold and To sell. PURE. (Party market, slice A; until then
 * every call throws.)
 */

/** Copper in a set of coins: `{ gp: 3, sp: 5 }` → 350. @param {Record<string, number>} coins */
export function cpOf(coins) {
  throw new Error("UNSUPPORTED: cpOf is not built yet");
}

/**
 * Copper as coins, few of them: tens of gold as pp, then gp, sp, cp. Every denomination is named (`ep: 0`), so
 * writing it leaves nothing of what was there.
 * @param {number} cp
 * @returns {{ pp: number, gp: number, ep: 0, sp: number, cp: number }}
 */
export function mint(cp) {
  throw new Error("UNSUPPORTED: mint is not built yet");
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
  throw new Error("UNSUPPORTED: planPay is not built yet");
}
