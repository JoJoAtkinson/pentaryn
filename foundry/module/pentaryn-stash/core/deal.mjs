/**
 * pentaryn-stash core — a party buy and its Undo as one Deal, so that nothing is lost or doubled. PURE: plan-deal.mjs
 * sends it. (Party market, slice H; until then every call throws.)
 */

/**
 * @param {object} p
 * @param {import("./market-types.mjs").Market} p.market   `pay.ok`, or there is nothing to plan
 * @param {Record<string, import("./market-types.mjs").Lot>} p.lots  by WishRow id, the ones `market` was made of
 * @param {import("./claim.mjs").PartyCut} p.cut
 * @param {(uuid: string) => object} p.rawOf   item.toObject(), for the receipt
 * @param {string} p.requestId  @param {string|null} p.by  root actor id; null: a GM  @param {number} p.now
 * @returns {import("./market-types.mjs").Deal}
 */
export function planBuy({ market, lots, cut, rawOf, requestId, by, now }) {
  throw new Error("UNSUPPORTED: planBuy is not built yet");
}

/**
 * @param {object} p
 * @param {{ id: string, flag: import("./market-types.mjs").Receipt }} p.receipt
 * @param {import("./claim.mjs").PartyCut} p.cut   as it is now: "I'll carry it" may have given things new ids since
 * @param {Record<string, number>} p.shops   by uuid: pieces now in the shop rows of `receipt.flag.stock` that are still there
 * @param {string|null} p.by  @param {number} p.now
 * @returns {import("./market-types.mjs").Deal|{ ok: false, code: "CANNOT_UNDO", data: { item?: string, name?: string, fund?: true } }}
 *   data (text-adapter.mjs refusalText): item: that bought thing is not all there; name: that hero has not got the gold; fund: the party gold has not
 */
export function planUndo({ receipt, cut, shops, by, now }) {
  throw new Error("UNSUPPORTED: planUndo is not built yet");
}
