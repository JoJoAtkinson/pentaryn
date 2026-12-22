/**
 * Pentaryn Stash — Foundry documents → the plain data core/ works on. ADAPTER.
 *
 * The only file that reads dnd5e's transform flags and ddb-importer's flags. `partyCut()` (every
 * pinned character with its tokens, items, load and combat state) joins this file with slice S2.
 */

import { PHYSICAL, itemOf } from "./stash-core.mjs";
import { readFlag } from "./lib/flags.mjs";
import { rootActorId } from "./lib/root-actor.mjs";

/** An actor's root id: a wild-shaped or polymorphed form answers with the real character's. */
export function rootIdOf(actor) {
  if (!actor) return null;
  return rootActorId({ actorId: actor.id, actorOriginal: readFlag(actor, "dnd5e", "originalActor"),
    previousIds: readFlag(actor, "dnd5e", "previousActorIds") });
}

/** One Item as an ItemCut. `sig` (needed only to plan a move) reads the item's source data. */
export function cutOf(item, { sig = false } = {}) {
  return itemOf(sig ? item.toObject() : item, { sig, unnamed: _loc("PENTARYN_STASH.Unnamed") });
}

/** Everything an actor carries that could be handed over, bag contents included. */
export function itemCuts(actor, opts) {
  return [...(actor?.items ?? [])].filter(i => PHYSICAL.includes(i.type)).map(i => cutOf(i, opts));
}

/** Names of D&D Beyond characters whose live sync is on: the freeze does not stop it pushing (plan 4). */
export function dynamicSyncOn() {
  return [...(game.actors ?? [])].filter(a => readFlag(a, "ddbimporter", "activeUpdate") === true).map(a => a.name);
}
