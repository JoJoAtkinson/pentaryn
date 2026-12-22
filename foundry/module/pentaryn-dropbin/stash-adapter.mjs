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

/** The pile as the stash takes it: its token when it has one of its own, else the actor. */
const pileRef = actor => actor.token ?? actor;

let warned = false;

/**
 * Why each button is grey for this character: `{ share, carry, keep }`, "" for one that may be pressed.
 * Null, with one console warning, when the stash cannot say.
 */
export function lootReasons(pile, actor) {
  try {
    const may = stashApi().canLoot({ pile: pileRef(pile), actor });
    return Object.fromEntries(LOOT_MODES.map(mode => [mode, may[mode].ok ? "" : may[mode].reason || may[mode].code]));
  } catch (err) {
    if (!warned) console.warn(`${MODULE} | the party stash could not be asked; Item Piles' own buttons stay`, err);
    warned = true;
    return null;
  }
}

/** May this item be taken at all? An attack in weapon's clothing may not; the stash refuses it either way. */
export function isStashable(item) {
  try {
    return stashApi().item(item).stashable !== false;
  } catch {
    return true;
  }
}

/** Press a button: everything (`item` null, coins too) or one item. Resolves the stash's own answer. */
export const lootThrough = (pile, actor, mode, item = null) =>
  stashApi().loot({ pile: pileRef(pile), mode, actor, items: item ? [item.id] : null });
