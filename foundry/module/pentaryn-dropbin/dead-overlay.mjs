/**
 * A corpse's Dead overlay (UI role: imports core, adapters and settings, never a feature)
 * =======================================================================================
 *
 * The one writer of dropbin's Dead (`addDead`, for the corpse sync and deadmark.mjs). Dead as core's
 * full-body overlay on a corpse's actor: waiting for dnd5e's or deadmark's own Dead instead of racing
 * it, adding or promoting ours; and the clean-up of old corpses, which carry a "Lootable" effect and
 * Dead as a corner icon. The drawn eye is corpse-eye-overlay.mjs.
 */

import { MODULE, isOurCorpse as ourCorpse, DEADMARK_MS, needsDeadMark, inAnyCombat, deadJitter } from "./dropbin-core.mjs";
import { autoApplyDowned } from "./settings.mjs";
import { isGMRunner, isDead, defeatedId } from "./corpse-actor-adapter.mjs";

/**
 * deadmark's rule on this actor as it stands: Auto-Apply Downed on, an unimportant 0-HP NPC without
 * Dead, a combatant of some combat. Exactly then dnd5e itself (on the client that changed the hp, when
 * it views the combat) or deadmark (DEADMARK_MS after the change, on this tab) is about to write Dead,
 * so the corpse sync waits; off that rule (not fighting, "none") it adds its own at once.
 */
export const needsMarkNow = actor => needsDeadMark(actor, {
  defeated: defeatedId(), autoApply: autoApplyDowned(), inCombat: inAnyCombat(actor, game.combats),
});

/** How long the corpse sync waits for that Dead (deadmark's own delay twice over), and how often it looks. */
const DEAD_WAIT_MS = 2 * DEADMARK_MS;
const DEAD_POLL_MS = 100;
const deadOn = actor => Array.from(actor.effects ?? []).filter(e => e.statuses?.has("dead"));
const hasDead = actor => !!actor.statuses?.has("dead") || deadOn(actor).length > 0;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Wait until the actor carries a Dead effect, or `ms` of wall clock passed. A deadline, not a count of polls (0.4.4): a background tab's throttled timers stretch every
 * 100 ms poll to a second or more.
 */
async function deadLanded(actor, ms) {
  const deadline = Date.now() + ms;
  while (!deadOn(actor).length && Date.now() < deadline) await sleep(DEAD_POLL_MS);
}

/**
 * Add Dead exactly as dnd5e's Auto-Apply Downed builds it (its static id, `flags.dnd5e.autoDowned`,
 * `flags.core.overlay`), so dnd5e takes it off itself on a heal, also when no GM page is listening.
 * Every tab of the active GM account runs the corpse sync and deadmark, and a refused create of the
 * static id is not silent: core's SocketInterface shows a red error toast and a console.error on this
 * client before the promise rejects. So each tab waits its own random 0–600 ms (`deadJitter`), then
 * re-reads the actor (0.4.4): nothing is written when it is gone, carries Dead by now, or `still(actor)`
 * no longer holds (healed meanwhile, 0.4.5). A refusal that still happens is one debug line.
 */
export async function addDead(actor, still) {
  const ms = deadJitter();
  if (ms > 0) await sleep(ms);
  const now = fromUuidSync(actor.uuid);
  if (!now || hasDead(now) || !still(now)) return;
  const effect = await ActiveEffect.implementation.fromStatusEffect("dead");
  if (hasDead(now)) return;
  effect.updateSource({ flags: { dnd5e: { autoDowned: true }, core: { overlay: true } } });
  try { await ActiveEffect.implementation.create(effect, { parent: now, keepId: true }); } catch (err) {
    if (!/already exists|does not exist/i.test(String(err?.message ?? err))) throw err;
    console.debug(`${MODULE} | deadmark: ${now.name} raced another writer (${err?.message ?? err}); nothing to do`);
  }
}

/**
 * Make sure the actor carries Dead as the big overlay (adding it, or promoting a corner icon). When
 * dnd5e or deadmark is about to write it (`needsMarkNow`), the sync waits for theirs (up to
 * DEAD_WAIT_MS; it already carries the overlay) and adds its own only if none came (0.4.3, PR 9
 * review). Another writer's Dead is promoted, never raced or failed on (0.4.1). Healed or revived
 * during the wait: no Dead; the hp change queued a sync, which runs after this conversion and reverts
 * the corpse (0.4.5).
 */
export async function deadAsOverlay(actor) {
  if (!actor) return;
  if (!deadOn(actor).length && needsMarkNow(actor)) await deadLanded(actor, DEAD_WAIT_MS);
  if (!deadOn(actor).length) await addDead(actor, isDead);
  const flat = deadOn(actor).filter(e => !e.flags?.core?.overlay).map(e => ({ _id: e.id, "flags.core.overlay": true }));
  if (flat.length) await actor.updateEmbeddedDocuments("ActiveEffect", flat);
}

/** A pre-overlay "Lootable" ActiveEffect (the old eye; migrateLegacyEyes deletes them). */
export const isLegacyEye = e => !!e?.flags?.[MODULE]?.lootable;

/** Pre-overlay corpses carry a "Lootable" ActiveEffect (the old eye) and Dead as a corner icon. */
export async function removeLegacyEye(actor) {
  const eyes = actor?.effects.filter(isLegacyEye).map(e => e.id) ?? [];
  if (eyes.length) await actor.deleteEmbeddedDocuments("ActiveEffect", eyes);
  return eyes.length;
}

/**
 * Migration, active GM, once per load: corpses made before the eye was drawn carry a "Lootable"
 * ActiveEffect and Dead as a corner icon. Remove the effect and promote Dead to the overlay.
 * Walks every scene's tokens (unlinked corpses) and every world actor (linked ones).
 */
export async function migrateLegacyEyes() {
  if (!isGMRunner()) return;
  let eyes = 0, deads = 0;
  const fix = async (actor, corpse) => {
    try {
      eyes += await removeLegacyEye(actor);
      if (corpse) {
        const flat = actor.effects.filter(e => e.statuses?.has("dead") && !e.flags?.core?.overlay).length;
        if (flat) { await deadAsOverlay(actor); deads += flat; }
      }
    } catch (err) {
      console.warn(`${MODULE} | eye migration failed for ${actor?.name}`, err);
    }
  };
  for (const scene of game.scenes) {
    for (const t of scene.tokens) {
      if (!t.actor) continue;
      if (ourCorpse(t) || t.actor.effects.some(isLegacyEye)) await fix(t.actor, ourCorpse(t));
    }
  }
  for (const actor of game.actors) {
    if (actor.effects.some(isLegacyEye)) await fix(actor, false);
  }
  if (eyes || deads) console.log(`${MODULE} | corpses: removed ${eyes} old Lootable effect(s), Dead made the overlay on ${deads}`);
}
