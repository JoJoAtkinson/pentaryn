/**
 * Dead for the combatants dnd5e missed (0.4.1, plan dead-creatures-2026-12 §3.1, residual gap)
 * ===========================================================================================
 *
 * With Auto-Apply Downed on, dnd5e gives a 0-HP NPC not ticked Important the Dead status, so core's
 * Skip Defeated passes its turn. But dnd5e writes it only on the client that changed the HP, and only
 * when that client views the combat (`Actor#inCombat` reads `game.combat`). A creature killed from a
 * GM tab on another scene, by the headless GM, or by a player's client not viewing the fight kept its
 * turn, unless dropbin's corpse sync supplied Dead, which it does not for noLoot NPCs, summons, or
 * with Item Piles off.
 *
 * The active GM fills that gap, 1 s after the change (after dnd5e's own write, two round trips from
 * a remote client over the tunnel, and the corpse sync's 150 ms), for an NPC that is a combatant in ANY combat: it adds the Dead effect exactly as
 * dnd5e builds it (its static id, `flags.dnd5e.autoDowned`, `flags.core.overlay`), so dnd5e takes it
 * off itself on a heal and dropbin's revive leaves it alone. When the GM switched Auto-Apply Downed to
 * "none" nothing new is marked, and only an autoDowned Dead left on a healed creature is removed (dnd5e
 * no longer does). Documents only: no canvas, no `game.combat`, so the headless GM runs it. Never
 * writes `combatant.defeated` (core's isDefeated reads the status). With no active GM connected the
 * gap stays.
 *
 * An hp change the GM's own client made while it views that NPC's combat is skipped (with Auto-Apply
 * Downed on): there dnd5e is certain to write Dead (its own predicate, `userId === game.userId &&
 * actor.inCombat`), and a second create with the same static id would be refused. A refused create
 * is NOT quiet: core's SocketInterface shows a red `ui.notifications.error` and a `console.error` on
 * the creating client before the promise rejects, whoever catches it. Under "none" dnd5e's
 * updateDowned returns at once, so that hp change is deadmark's to clear (0.4.3).
 * users.activeGM is the GM with the highest role, so when Joe (Gamemaster) is connected, deadmark
 * runs on his client, not the headless Claude's, in every tab of his account. So before the create
 * each tab waits its own random 0–600 ms (`deadJitter`) and re-reads the actor: the later tab sees the
 * first one's Dead and skips (0.4.4; 0.4.3's Web Locks tab election is gone). The wait and the
 * re-read make a race rare, not impossible: two tabs of the same GM account whose draws land within
 * one round trip of each other still both create, and the loser shows one red toast.
 *
 * The rules are pure in dropbin-core.mjs: `needsDeadMark`, `inAnyCombat`, `needsDeadClear`.
 */

import {
  MODULE, DEADMARK_MS, isActiveGMSelf, needsDeadMark, inAnyCombat, needsDeadClear, autoDownedDeadIds, dnd5eWritesDowned,
  deadJitter,
} from "./dropbin-core.mjs";
import { autoApplyDowned } from "./settings.mjs";

export { DEADMARK_MS };

const timers = new Map();
const isGMRunner = () => isActiveGMSelf(game.users);
const defeatedId = () => globalThis.CONFIG?.specialStatusEffects?.DEFEATED ?? "dead";
const raced = err => /already exists|does not exist/i.test(String(err?.message ?? err));
const hasDead = actor => !!actor?.statuses?.has?.("dead")
  || Array.from(actor?.effects ?? []).some(e => e?.statuses?.has?.("dead"));

/** Debounced per actor uuid; only the active GM's client keeps a timer. */
function schedule(actor) {
  if (!actor?.uuid || !isGMRunner()) return;
  const key = actor.uuid;
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => { timers.delete(key); fire(key); }, DEADMARK_MS));
}

/** Re-resolve the actor (a summon may be gone) and mark or clear it; never throws out of a timer. */
async function fire(uuid) {
  if (!isGMRunner()) return;
  let actor = fromUuidSync(uuid);
  if (!actor) return;
  try {
    const autoApply = autoApplyDowned();
    if (needsDeadClear(actor, { autoApply })) {
      await actor.deleteEmbeddedDocuments("ActiveEffect", autoDownedDeadIds(actor));
      return;
    }
    if (!needsDeadMark(actor, { defeated: defeatedId(), autoApply, inCombat: inAnyCombat(actor, game.combats) })) return;
    // Another tab of this GM account runs this too: wait this tab's own draw, then re-read (0.4.4).
    const ms = deadJitter();
    if (ms > 0) await new Promise(resolve => setTimeout(resolve, ms));
    actor = fromUuidSync(uuid);
    if (!actor || hasDead(actor)) return;           // another tab, dnd5e or the corpse sync got there
    // Healed, ticked Important or out of the fight during the draw (0.4.5, PR 9 review): the rule again.
    if (!needsDeadMark(actor, { defeated: defeatedId(), autoApply: autoApplyDowned(), inCombat: inAnyCombat(actor, game.combats) })) return;
    const effect = await ActiveEffect.implementation.fromStatusEffect("dead");
    if (actor.effects?.has?.(effect.id) || hasDead(actor)) return;
    effect.updateSource({ flags: { dnd5e: { autoDowned: true }, core: { overlay: true } } });
    await ActiveEffect.implementation.create(effect, { parent: actor, keepId: true });
  } catch (err) {
    if (raced(err)) console.debug(`${MODULE} | deadmark: ${actor.name} raced another writer (${err?.message ?? err}); nothing to do`);
    else console.warn(`${MODULE} | deadmark: could not update Dead on ${actor.name}`, err);
  }
}

/**
 * dnd5e's onUpdateHP runs updateDowned on the writing client, and writes Dead there when the actor is
 * in the combat that client views and Auto-Apply Downed is not "none". When that client is this one,
 * dnd5e is certain to write: skip, so two creates of one static id never race (the loser's red error
 * toast shows on this tab). Under "none" dnd5e does nothing, so the change is ours (a leftover clear).
 */
export function dnd5eWritesHere(actor, changes, userId, selfId, autoApply = autoApplyDowned()) {
  return dnd5eWritesDowned(actor, changes, { userId, selfId, autoApply });
}

function onActor(actor, changes, _options, userId) {
  if (!isGMRunner()) return;
  if (!foundry.utils.hasProperty(changes, "system.attributes.hp")
    && !foundry.utils.hasProperty(changes, "system.traits.important")) return;
  if (dnd5eWritesHere(actor, changes, userId, game.user?.id)) return;   // game.userId, as dnd5e reads it
  schedule(actor);
}

/** An NPC killed outside a fight and added to the tracker later, at 0 HP. */
function onCombatant(combatant) {
  if (isGMRunner()) schedule(combatant?.actor);
}

/** ready: every combatant of every combat (one died while no GM was connected). */
function sweep() {
  if (!isGMRunner()) return;
  for (const combat of game.combats?.values?.() ?? []) {
    for (const c of combat.combatants?.values?.() ?? []) schedule(c.actor);
  }
}

export function install(reg, ctx) {
  reg.on("updateActor", onActor, { label: "deadmark: hp" });
  reg.on("createCombatant", onCombatant, { label: "deadmark: combatant" });
  ctx.onReady(sweep, "deadmark: ready sweep");
}

/** Cancel the pending marks. */
export function uninstall() {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
}
