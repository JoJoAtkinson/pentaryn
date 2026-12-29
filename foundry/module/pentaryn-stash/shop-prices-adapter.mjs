/**
 * Pentaryn Stash — the price level of the shops on the map a GM looks at, by Item Piles' own `buyPriceModifier`. ADAPTER.
 *
 * Item Piles 3.3.4: 1 is the listed price; a shop's own window multiplies by it. `API.updateItemPile` runs on the GM who
 * calls it, and reaches an unlinked shop's token only where its scene is drawn: so only the viewed one is offered.
 */

const api = () => globalThis.game?.itempiles?.API ?? null;

/**
 * The shops on a scene, by name; one that stands there twice is there once.
 * @param {string|null} scene  its id
 * @returns {{ uuid: string, name: string, pct: number }[]}  pct: 100 is the listed price
 */
export function shopsHere(scene) {
  const ip = api(), shops = new Map();
  for (const { name, actor } of game.scenes.get(scene)?.tokens ?? []) {
    if (!actor || shops.has(actor.uuid) || !ip?.isItemPileMerchant?.(actor)) continue;
    shops.set(actor.uuid, { uuid: actor.uuid, name, pct: Math.round((ip.getActorFlagData(actor).buyPriceModifier ?? 1) * 100) });
  }
  return [...shops.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

/** Set one price level for these shops, one after the other. @param {string[]} uuids @param {number} pct @returns {Promise<number>}  how many took it */
export async function setShopPrices(uuids, pct) {
  let count = 0;
  for (const uuid of uuids) if (await api().updateItemPile(fromUuidSync(uuid), { buyPriceModifier: pct / 100 }) !== false) count++;
  return count;
}
