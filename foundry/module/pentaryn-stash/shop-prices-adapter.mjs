/**
 * Pentaryn Stash — the price level of the shops on the map a GM looks at, by Item Piles' own `buyPriceModifier`.
 * ADAPTER. (Party market, slice F; until then there are none.)
 */

/** The shops on the viewed scene, by name. @returns {{ uuid: string, name: string, img: string, pct: number }[]}  pct: 100 is the listed price */
export function shopsHere() {
  return [];
}

/** Set one price level for these shops (`API.updateItemPile`). @param {string[]} _uuids @param {number} _pct */
export async function setShopPrices(_uuids, _pct) {
  throw new Error("UNSUPPORTED: setShopPrices is not built yet");
}
