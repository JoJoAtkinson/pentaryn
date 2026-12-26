/**
 * Pentaryn Drop Bin — who is dead, and who writes the Dead mark
 * =============================================================
 *
 * The shared definition of dead (twinned with pentaryn-movement), and when dropbin adds or clears the
 * Dead effect dnd5e did not. Pure: no Foundry global. Import it through dropbin-core.mjs.
 */

/* ------------------------------------------------ who is dead (0.4.0, plan dead-creatures-2026-12 §3.1) */

/** An NPC not ticked Important at 0 HP with `hp.max > 0`: dead by the rule, before anything is written. */
const downedDead = actor => {
  if (actor.type !== "npc" || actor.system?.traits?.important) return false;
  const hp = actor.system?.attributes?.hp;
  return !!hp && Number.isFinite(hp.value) && hp.max > 0 && hp.value <= 0;
};

/**
 * The shared definition of dead: the Dead status (core's `CONFIG.specialStatusEffects.DEFEATED`, passed in
 * as `defeated` so this file touches no Foundry global), or an NPC NOT ticked Important at 0 HP with
 * `hp.max > 0`. An Important NPC at 0 HP is dying, not dead: dnd5e's Auto-Apply Downed (`npcs`) makes it
 * Unconscious and rolls death saves, and it is Dead only once it carries the status. A PC is dead only
 * with the status. Always a boolean (dropbin-M5).
 *
 * TWIN: pentaryn-movement/movement-core.mjs `isDeadActor`, the same rule; test/corpses.test.mjs compares
 * the two. No module reads the other's code or flags (plan §3.4); change both together.
 */
export function isDeadActor(actor, defeated = "dead") {
  if (!actor) return false;
  return !!actor.statuses?.has?.(defeated ?? "dead") || downedDead(actor);
}

/* ------------------------------------------------ Dead for the combatants dnd5e missed (0.4.1) */

/**
 * Whether the active GM should add dnd5e's own Dead (deadmark.mjs): the hp half of `isDeadActor`
 * (an NPC not ticked Important, hp.max > 0, hp ≤ 0), not yet carrying the defeated status, while it
 * is a combatant in ANY combat and dnd5e's Auto-Apply Downed is on. dnd5e writes it only on the
 * hp-changing client and only when that client views the combat (`Actor#inCombat` reads
 * `game.combat`), so a combatant killed from elsewhere kept its turn (plan dead-creatures-2026-12 §3.1).
 * `autoApply` is dnd5e's setting ("none" | "npcs" | "deadOnly" | "all"); "none" is the GM's off switch.
 */
export function needsDeadMark(actor, { defeated = "dead", autoApply, inCombat } = {}) {
  if (!actor || autoApply === "none" || !inCombat) return false;
  if (actor.statuses?.has?.(defeated ?? "dead")) return false;
  return downedDead(actor);
}

/**
 * A combatant in any of `combats` (a Collection, Map or array of Combats), not only the viewed one.
 * `Combat#getCombatantsByActor` matches an unlinked token's synthetic actor through its token. For a
 * world actor it matches every combatant with that `actorId`, also the ones whose token is UNLINKED
 * (a goblin's base actor when only goblin tokens fight): those are not this actor, and a Dead put on
 * it would ride into every later token (0.4.3). A world actor counts only through a combatant whose
 * token is linked, or that has no `tokenId` at all (core's `Combatant#actor` is then the world actor).
 * A combatant with a `tokenId` whose token cannot be found (deleted, its scene gone) does not count
 * (0.4.4): nothing says it is this actor rather than one of its unlinked copies.
 */
export function inAnyCombat(actor, combats) {
  if (!actor || typeof combats?.values !== "function") return false;
  const ours = actor.isToken ? () => true : c => c?.token?.actorLink === true || !c?.tokenId;
  for (const c of combats.values()) if (c?.getCombatantsByActor?.(actor)?.some?.(ours)) return true;
  return false;
}

/**
 * How long after an hp change deadmark adds Dead (and the corpse sync stops waiting for someone
 * else's, ×2): longer than dnd5e's own write from a remote client (updateBloodied, then the Dead
 * create: two round trips over the tunnel) and the corpse sync's 150 ms debounce.
 */
export const DEADMARK_MS = 1000;

/**
 * The most a tab waits, at random, before it creates Dead itself (deadmark, the corpse sync), and then
 * re-reads the actor (0.4.4). Every open tab of the active GM account runs both, so two tabs would
 * both create the one static id and core toasts the refused one red; with each tab drawing its own
 * 0–600 ms, the later one sees the first one's Dead and skips. Two draws within one round trip of each
 * other can still both create: rare, one red toast.
 */
export const DEAD_JITTER_MS = 600;
export const deadJitter = (random = Math.random) => Math.floor(random() * DEAD_JITTER_MS);

/**
 * Whether dnd5e's updateDowned is certain to write the downed status on THIS client for this change:
 * the change carries hp, it was this user's (`userId === game.userId`, dnd5e's own test), the actor is
 * in the combat this client views (`actor.inCombat`), and Auto-Apply Downed is not "none" (there
 * updateDowned returns at once and writes nothing, not even the clear on a heal).
 */
export function dnd5eWritesDowned(actor, changes, { userId, selfId, autoApply } = {}) {
  return autoApply !== "none" && userId === selfId && !!actor?.inCombat && !!changes?.system?.attributes?.hp;
}

/** The ids of the actor's Dead effects that dnd5e's Auto-Apply Downed wrote (`flags.dnd5e.autoDowned`). */
export const autoDownedDeadIds = actor => (Array.from(actor?.effects ?? []))
  .filter(e => e?.statuses?.has?.("dead") && e.getFlag?.("dnd5e", "autoDowned")).map(e => e.id);

/**
 * Whether a healed actor still carries an auto-applied Dead that nobody will take away: dnd5e removes
 * its autoDowned effects on any heal, except when Auto-Apply Downed is "none" (switched off after the
 * mark went on). Only then does deadmark.mjs delete it.
 */
export function needsDeadClear(actor, { autoApply } = {}) {
  if (!actor || autoApply !== "none") return false;
  if (!((actor.system?.attributes?.hp?.value ?? 0) > 0)) return false;
  return autoDownedDeadIds(actor).length > 0;
}
