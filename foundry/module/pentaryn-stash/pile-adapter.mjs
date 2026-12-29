/**
 * Pentaryn Stash — Item Piles 3.3.4. ADAPTER: the only file that touches a pile's side of `game.itempiles`
 * and its flags (shops: shop-adapter.mjs, shop-prices-adapter.mjs).
 *
 * Item Piles' reads take a document and work without a canvas; they are used as they are, with its
 * filters and dropbin's "Never loot this". Its transfers are not used, nor its "delete when empty",
 * which wants a drawn token and so never happens on the headless GM: moves.mjs does both.
 */

import { isStashable, itemOf, sharesAfter } from "./stash-core.mjs";
import { readFlag } from "./lib/flags.mjs";

const LOOTABLE = ["pile", "container"];
/** The GM's "Never loot this" (pentaryn-dropbin). Its corpses hide such a thing by a filter; a chest it was put into has none. */
const neverLoot = item => readFlag(item, "pentaryn-dropbin", "noLoot") === true;
/**
 * Item Piles asks an unlinked chest's token, but writes a lock there only where the scene is drawn; the token's
 * own actor always gets it. TWIN: lockedContainerData in pentaryn-dropbin/itempiles.mjs, which refuses to open it.
 */
const lockedOnActor = actor => {
  const data = readFlag(actor, "item-piles", "data");
  return !!data?.enabled && data.type === "container" && !!data.locked;
};
const COIN_PATH = /^system\.currency\.(\w+)$/;

const api = () => globalThis.game?.itempiles?.API ?? null;

/** Can piles be read at all? */
export const pilesReady = () => typeof api()?.getActorItems === "function";

/**
 * What Item Piles says of an actor (a token's own one, or a world actor); null without Item Piles.
 * @returns {{ isPile, locked, distance, deletes, items: Item[], held: string[], keeps, coins }|null}
 *   isPile: an enabled pile or container (a merchant or vault is not); items: what may be taken; held: ids of all it
 *   holds; keeps: there is a thing among them that may not be taken ("Never loot this", an Item Piles filter)
 */
export function readPile(actor) {
  const ip = api();
  if (!actor || !ip?.isValidItemPile?.(actor)) return null;
  const data = ip.getActorFlagData(actor) ?? {};
  const coins = {};
  for (const c of ip.getActorCurrencies(actor)) {
    const denom = COIN_PATH.exec(c.data?.path ?? c.path ?? "")?.[1];
    if (denom) coins[denom] = c.quantity;
  }
  const items = [...ip.getActorItems(actor)].filter(i => !neverLoot(i)), offered = new Set(items.map(i => i.id));
  const keeps = [...actor.items].filter(i => !offered.has(i.id)).map(i => itemOf(i)).some(i => isStashable(i) && i.quantity > 0);
  return { isPile: LOOTABLE.includes(data.type), locked: !!ip.isItemPileLocked(actor) || lockedOnActor(actor),
    distance: data.distance, deletes: data.deleteWhenEmpty, items, held: [...actor.items].map(i => i.id), keeps, coins };
}

/** The update of a pile's own share records after `taken` (core/pile.mjs sharesAfter); {} when it keeps none. */
export function shareUpdate(actor, taken, { emptied = false } = {}) {
  const ip = api();
  const path = "flags.item-piles.sharing";
  const now = readFlag(actor, "item-piles", "sharing") ?? null;
  if (emptied || !ip) return now ? { [path]: null } : {};
  const { shareItemsEnabled, shareCurrenciesEnabled } = ip.getActorFlagData(actor) ?? {};
  const next = sharesAfter(now, taken, { items: !!shareItemsEnabled, coins: !!shareCurrenciesEnabled, similar: ip.ITEM_SIMILARITIES });
  return next ? { [path]: next } : {};
}
