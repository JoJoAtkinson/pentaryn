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
 * The active GM fills that gap, 400 ms after the change (after dnd5e's own write and the corpse
 * sync's 150 ms), for an NPC that is a combatant in ANY combat: it adds the Dead effect exactly as
 * dnd5e builds it (its static id, `flags.dnd5e.autoDowned`, `flags.core.overlay`), so dnd5e takes it
 * off itself on a heal and dropbin's revive leaves it alone. When the GM switched Auto-Apply Downed to
 * "none" nothing new is marked, and only an autoDowned Dead left on a healed creature is removed (dnd5e
 * no longer does). Documents only: no canvas, no `game.combat`, so the headless GM runs it. Never
 * writes `combatant.defeated` (core's isDefeated reads the status). With no active GM connected the
 * gap stays.
 *
 * The rules are pure in dropbin-core.mjs: `needsDeadMark`, `inAnyCombat`, `needsDeadClear`.
 */

import { MODULE, isActiveGMSelf, needsDeadMark, inAnyCombat, needsDeadClear, autoDownedDeadIds } from "./dropbin-core.mjs";
import { autoApplyDowned } from "./settings.mjs";

/** Longer than dnd5e's own write and the corpse sync's 150 ms debounce: deadmark only fills in. */
export const DEADMARK_MS = 400;

const timers = new Map();
const isGMRunner = () => isActiveGMSelf(game.users);
const defeatedId = () => globalThis.CONFIG?.specialStatusEffects?.DEFEATED ?? "dead";
const raced = err => /already exists|does not exist/i.test(String(err?.message ?? err));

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
    const autoApply = autoApplyDowned();
    if (needsDeadClear(actor, { autoApply })) {
      await actor.deleteEmbeddedDocuments("ActiveEffect", autoDownedDeadIds(actor));
      return;
    }
    if (!needsDeadMark(actor, { defeated: defeatedId(), autoApply, inCombat: inAnyCombat(actor, game.combats) })) return;
    const effect = await ActiveEffect.implementation.fromStatusEffect("dead");
    if (actor.effects?.has?.(effect.id) || actor.statuses?.has?.("dead")) return;   // dnd5e or the corpse sync got there
    effect.updateSource({ flags: { dnd5e: { autoDowned: true }, core: { overlay: true } } });
    await ActiveEffect.implementation.create(effect, { parent: actor, keepId: true });
  } catch (err) {
    if (raced(err)) console.debug(`${MODULE} | deadmark: ${actor.name} raced another writer (${err?.message ?? err}); nothing to do`);
    else console.warn(`${MODULE} | deadmark: could not update Dead on ${actor.name}`, err);
  }
}

function onActor(actor, changes) {
  if (!isGMRunner()) return;
  if (!foundry.utils.hasProperty(changes, "system.attributes.hp")
    && !foundry.utils.hasProperty(changes, "system.traits.important")) return;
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
