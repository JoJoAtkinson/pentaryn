/**
 * Pentaryn Drop Bin — the party stash, as the loot window needs it (0.5.0). ADAPTER: the only file that
 * asks pentaryn-stash, and only through its published API (its api-manifest.mjs is the contract).
 *
 * The stash decides who may take what and does the whole move on the active GM; nothing here checks or
 * writes. Without the module, or before it is published, stashApi() is null and Loot all stands.
 */

import { MODULE, LOOT_MODES } from "./loot-core.mjs";
import { apiOf } from "./lib/publish.mjs";

/** pentaryn-stash's API, or null. */
export function stashApi() {
  const api = apiOf("pentaryn-stash");
  return typeof api?.canLoot === "function" && typeof api.loot === "function" ? api : null;
}

/** The same API when it has the party market (0.4.0), as shop.mjs needs it; else null, and shops sell as ever. */
export function shopApi() {
  const api = apiOf("pentaryn-stash");
  return typeof api?.canWish === "function" && typeof api.market === "function" ? api : null;
}

/** The pile as the stash takes it: its token when it has one of its own, else the actor. */
const pileRef = actor => actor.token ?? actor;

/** The stash's `items`: one item, or null for everything. */
const only = item => (item ? [item.id] : null);

let warned = false;

/**
 * Why each button is grey for this character, for the whole pile or for one item: `{ share, carry, keep }`,
 * "" for one that may be pressed. Null, with one console warning, when the stash cannot say.
 */
export function lootReasons(pile, actor, item = null) {
  try {
    const may = stashApi().canLoot({ pile: pileRef(pile), actor, items: only(item) });
    return Object.fromEntries(LOOT_MODES.map(mode => [mode, may[mode].ok ? "" : may[mode].reason || may[mode].code]));
  } catch (err) {
    if (!warned) console.warn(`${MODULE} | the party stash could not be asked; Item Piles' own buttons stay`, err);
    warned = true;
    return null;
  }
}

/** Press a button: everything (`item` null, coins too) or one item. Resolves the stash's own answer. */
export const lootThrough = (pile, actor, mode, item = null) =>
  stashApi().loot({ pile: pileRef(pile), mode, actor, items: only(item) });
