/**
 * A corpse's actor (ADAPTER: imports the core only)
 * =================================================
 *
 * The Foundry side of the actor behind a corpse: its tokens, whether it is dead, who may observe it while
 * it lies there, and the veto on its sheet. corpses.mjs (the feature) registers the hooks and converts.
 *
 *   - A linked token ignores its delta's ownership, so a linked NPC's corpse grants OBSERVER on the
 *     base actor itself, its map saved on the actor and put back on revival (dropbin-EC-3), or when
 *     its last corpse token (or that token's scene) is deleted: see releaseBases.
 *   - No player opens a corpse's actor sheet, by any route (Joe: "Just loot, they can't open the
 *     char sheet"): see sheetGuard. The loot window is only Item Piles' own, distance-checked.
 */

import { MODULE, isActiveGMSelf, isOurCorpse as ourCorpse, isPileFlagged, isDeadActor } from "./dropbin-core.mjs";

export const OBSERVER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER;

export const isGMRunner = () => isActiveGMSelf(game.users);

/** Core's defeated status id. */
export const defeatedId = () => globalThis.CONFIG?.specialStatusEffects?.DEFEATED ?? "dead";

/**
 * The actor's token documents on every scene (dropbin-EC-5): getActiveTokens saw only the GM's viewed
 * scene, so a linked NPC killed while the GM looked elsewhere never became a corpse there.
 * `concreteOnly`: only tokens their scene really holds, as getActiveTokens and dnd5e. Without it an
 * unpersisted clone (a Token Config preview) is a dependent too, and Item Piles throws on its uuid,
 * failing the whole batch with it.
 */
export function tokensOf(actor) {
  if (actor.isToken) return [actor.token].filter(Boolean);
  return actor.getDependentTokens({ concreteOnly: true });
}

/**
 * Dead by the shared rule (0.4.0, plan dead-creatures-2026-12 §3.1; `isDeadActor` in dropbin-core.mjs):
 * the Dead status, or an NPC not ticked Important at 0 HP (max > 0). An Important NPC at 0 HP is dying
 * (dnd5e's Unconscious and death saves), not a loot pile. Always a boolean (dropbin-M5).
 */
export function isDead(actor) {
  return isDeadActor(actor, defeatedId());
}

/**
 * dropbin-EC-3: a linked corpse's players observe its base actor (Item Piles needs OBSERVER to render
 * the loot window). The base actor's map is saved in its own `corpse`/`ownership` flags at the first
 * death only: a second token of the same actor, or a re-pile, finds it already ours and keeps it.
 * `dead` (wave 3, item 2): true when no Dead was on the actor at that moment, so the one that comes with
 * the corpse goes when the actor's last corpse token goes (releaseBases); false when some Dead was already
 * there, the GM's or dnd5e's, and it stays.
 */
export async function observeBase(actor) {
  if (!actor || ourCorpse(actor)) return;
  await actor.update({ [`flags.${MODULE}.corpse`]: true, [`flags.${MODULE}.dead`]: !actor.statuses?.has("dead"),
    [`flags.${MODULE}.ownership`]: foundry.utils.deepClone(actor.ownership ?? null), "ownership.default": OBSERVER });
}

/**
 * Revival: the base actor's saved map written back whole (missing: players back to NONE), our flags gone.
 * `released` (wave 3, item 2: its last corpse token was deleted, not revived): also what dropbin set on
 * the base actor through Item Piles — the pile flag goes off (`enabled: false`, as Item Piles' own revert
 * writes; Item Piles writes it on a linked token's actor) — and the Dead dropbin added. Otherwise the
 * actor's next token is born a dead pile that dropbin does not manage.
 */
export async function unobserveBase(actor, { released = false } = {}) {
  if (!actor || !ourCorpse(actor)) return;
  const del = () => new foundry.data.operators.ForcedDeletion();
  const saved = revivedOwnership(actor.flags[MODULE].ownership) ?? { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE };
  // Dead first: while the corpse flag is still on, a failed removal is retried by the next ready sweep.
  if (released && actor.flags[MODULE].dead === true && actor.statuses?.has("dead")) await actor.toggleStatusEffect("dead", { active: false });
  await actor.update({ [`flags.${MODULE}.corpse`]: del(), [`flags.${MODULE}.ownership`]: del(), [`flags.${MODULE}.dead`]: del(),
    ownership: saved, ...(released && isPileFlagged(actor) ? { "flags.item-piles.data.enabled": false } : {}) });
}

/** A corpse's actor: a linked corpse's base actor, or an unlinked corpse's synthetic actor. */
const isCorpseActor = actor => !!actor && (ourCorpse(actor) || (!!actor.isToken && !!actor.token && ourCorpse(actor.token)));

/**
 * dropbin-EC-3 (Joe, 2026-10-12: "Just loot, they can't open the char sheet. They're dead, so they
 * can't see their stats or bio"). Item Piles fires `item-piles-preRenderActorSheet` from every actor
 * sheet's render: the canvas double-click, its Ctrl "open the sheet" bypass, the Actors sidebar, a
 * link, the combat tracker, any `bypassItemPiles` render. A player's render of a corpse's sheet is
 * vetoed there, always, and nothing else is done: opening the loot window from here skipped Item
 * Piles' `distance: 1` check (a Ctrl-double-click across the map looted the body), and its API throws
 * synchronously on a corpse whose pile is off (Item Piles reverted it), which lost the veto. A plain
 * double-click on a corpse pile never renders a sheet: Item Piles opens its own loot window, with the
 * distance check. The GM is exempt (HUD: Open sheet).
 */
export function sheetGuard(actor) {
  if (game.user.isGM || !isCorpseActor(actor)) return;
  return false;
}

/** A token still on a scene of the world: neither it nor its scene was deleted. */
const onLiveScene = t => !!t?.parent && !!game.scenes?.has(t.parent.id) && !!t.parent.tokens?.has(t.id);

/**
 * dropbin-EC-3: a linked corpse's base actor stays observed while any token of it is still our corpse.
 * Deleting that token (or its scene) is not a revival, so nothing put the saved map back: players kept
 * OBSERVER, and the sheet veto, on an NPC whose next token is a living creature. The active GM writes
 * the map back once no corpse token of the actor is left (deleteToken, deleteScene, a refused pile, and every ready),
 * and turns off the pile and the Dead dropbin set on the actor (wave 3, item 2; see unobserveBase).
 */
export async function releaseBases(actors) {
  for (const actor of actors) {
    try {
      if (!ourCorpse(actor)) continue;
      if ((actor.getDependentTokens?.({ concreteOnly: true }) ?? []).some(t => ourCorpse(t) && onLiveScene(t))) continue;
      await unobserveBase(actor, { released: true });
    } catch (err) {
      console.warn(`${MODULE} | corpse: could not give back ${actor?.name}'s ownership`, err);
    }
  }
}

/** The world actors behind these deleted tokens that were linked corpses of ours. */
const corpseBasesOf = tokenDocs => [...new Set(tokenDocs.filter(t => t?.actorLink && ourCorpse(t)).map(t => t.actorId))]
  .map(id => game.actors?.get(id)).filter(Boolean);

export function onTokenDeleted(tokenDoc) {
  if (!isGMRunner()) return;
  const actors = corpseBasesOf([tokenDoc]);
  if (actors.length) releaseBases(actors);   // not awaited (the hook stays synchronous); failures warn
}

export function onSceneDeleted(scene) {
  if (!isGMRunner()) return;
  const actors = corpseBasesOf(Array.from(scene?.tokens ?? []));
  if (actors.length) releaseBases(actors);
}

/** ready: a linked corpse's actor whose corpse tokens all went while no GM hook saw it. */
export async function releaseOrphanBases() {
  if (!isGMRunner()) return;
  await releaseBases(Array.from(game.actors ?? []).filter(a => ourCorpse(a)));
}

/**
 * The delta ownership a revived body gets back (PT3-1): null (inherit the base actor again; also a
 * corpse made before the map was saved) or the saved map written whole with its `default`. The
 * update is recursive, so a `{}` merged into the corpse's `{default: OBSERVER}` changed nothing.
 * No `{recursive: false}`: on a token update that would replace all of `delta` and `flags`.
 */
export function revivedOwnership(saved) {
  if (!saved || typeof saved !== "object") return null;
  return { ...saved, default: saved.default ?? CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE };
}
