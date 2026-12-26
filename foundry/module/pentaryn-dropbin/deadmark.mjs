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
 * a remote client over the tunnel, and the corpse sync's 150 ms), for an NPC that is a combatant in ANY
 * combat: it adds dnd5e's own Dead (`addDead` in dead-overlay.mjs, shared with the corpse sync). When
 * the GM switched Auto-Apply Downed to "none" nothing new is marked, and only an autoDowned Dead left on
 * a healed creature is removed (dnd5e no longer does). Documents only: no canvas, no `game.combat`, so the headless GM runs it. Never
 * writes `combatant.defeated` (core's isDefeated reads the status). With no active GM connected the
 * gap stays.
 *
 * An hp change the GM's own client made while it views that NPC's combat is skipped (with Auto-Apply
 * Downed on): there dnd5e is certain to write Dead (its own predicate, `userId === game.userId &&
 * actor.inCombat`), and a second create with the same static id would be refused with a red toast.
 * Under "none" dnd5e's updateDowned returns at once, so that hp change is deadmark's to clear (0.4.3).
 * users.activeGM is the GM with the highest role, so when Joe (Gamemaster) is connected, deadmark
 * runs on his client, not the headless Claude's, in every tab of his account; `addDead`'s random wait
 * keeps those tabs apart (0.4.4).
 *
 * The rules are pure in dead-core.mjs: `needsDeadMark`, `inAnyCombat`, `needsDeadClear`.
 */

import { MODULE, DEADMARK_MS, needsDeadClear, autoDownedDeadIds, dnd5eWritesDowned } from "./dropbin-core.mjs";
import { autoApplyDowned } from "./settings.mjs";
import { isGMRunner } from "./corpse-actor-adapter.mjs";
import { needsMarkNow, addDead } from "./dead-overlay.mjs";

const timers = new Map();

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
  const actor = fromUuidSync(uuid);
  if (!actor) return;
  try {
    if (needsDeadClear(actor, { autoApply: autoApplyDowned() })) await actor.deleteEmbeddedDocuments("ActiveEffect", autoDownedDeadIds(actor));
    else if (needsMarkNow(actor)) await addDead(actor, needsMarkNow);
  } catch (err) {
    console.warn(`${MODULE} | deadmark: could not update Dead on ${actor.name}`, err);
  }
}

function onActor(actor, changes, _options, userId) {
  if (!isGMRunner()) return;
  if (!foundry.utils.hasProperty(changes, "system.attributes.hp")
    && !foundry.utils.hasProperty(changes, "system.traits.important")) return;
  // dnd5e's updateDowned runs on the writing client. When that is this one, it is certain to write Dead:
  // skip, so two creates of one static id never race. Under "none" it does nothing: a leftover clear is ours.
  if (dnd5eWritesDowned(actor, changes, { userId, selfId: game.user?.id, autoApply: autoApplyDowned() })) return;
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
