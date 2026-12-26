/**
 * Pentaryn Drop Bin — Item Piles' flag data, read and planned over
 * ================================================================
 *
 * Plain reads of a pile's flags, the locked-container rules, and the two ready-time backfill planners
 * (lock sounds, the in-view rule). Pure: no Foundry global. Import it through dropbin-core.mjs.
 */

import { isOurCorpse } from "./corpse-core.mjs";

/** The sound a locked container plays (ships with Foundry core). */
export const LOCK_SOUND = "sounds/lock.wav";

/**
 * Item Piles' flag data on a document, read as plain data. `doc.getFlag("item-piles", "data")`
 * returns the same value but THROWS when Item Piles is not an active package; this never does.
 * The API checks (`isValidItemPile`, `getActorFlagData`) apply Item Piles' own defaults on top and
 * stay where a default matters.
 */
export const pileFlags = doc => doc?.flags?.["item-piles"]?.data ?? null;
export const isPileFlagged = doc => !!pileFlags(doc)?.enabled;

/** The document whose Item Piles flags make this actor a pile: an unlinked token's own token, else the actor. */
export const pileDocOf = actor => (actor?.isToken && actor.token ? actor.token : actor ?? null);

/** A locked container's flag data, or null (piles, open or unlocked containers, non-piles). */
export function lockedContainer(data) {
  return data?.enabled && data.type === "container" && data.locked ? data : null;
}

/**
 * The token a locked container's 'Locked' float goes on (dropbin-R9): the hook's own token when it
 * passed a TokenDocument, else a synthetic actor's own token, else the first placeable holding this
 * very actor object — identity, not id, because every unlinked chest of one base actor shares the
 * id. null means no float (the toast is enough).
 */
export function lockFloatToken(target, actor, placeables) {
  if (target?.documentName === "Token") return target.object ?? null;
  if (actor?.token) return actor.token.object ?? null;
  if (!actor) return null;
  for (const t of placeables ?? []) if (t.actor === actor) return t;
  return null;
}

/**
 * Lock sounds for every container (actors and placed tokens) that has none. The plan:
 * `{ actorUpdates: [{_id, ...changes}], embedded: [{sceneId, type, updates}] }`, in walk order.
 */
export function planLockSounds(actors, scenes, sound = LOCK_SOUND) {
  const needs = data => data?.enabled && data.type === "container" && !data.lockedSound;
  const plan = { actorUpdates: [], embedded: [] };
  for (const actor of actors) {
    if (!needs(pileFlags(actor))) continue;
    plan.actorUpdates.push({ _id: actor.id, "flags.item-piles.data.lockedSound": sound,
      "prototypeToken.flags.item-piles.data.lockedSound": sound });
  }
  for (const scene of scenes) {
    const updates = [];
    for (const tok of scene.tokens) {
      if (needs(pileFlags(tok))) updates.push({ _id: tok.id, "flags.item-piles.data.lockedSound": sound });
    }
    if (updates.length) plan.embedded.push({ sceneId: scene.id, type: "Token", updates });
  }
  return plan;
}

/**
 * The in-view rule: piles never see (prototype and placed tokens), and readable pins are never
 * global. A linked NPC lying dead is a pile for now: its prototype keeps its sight, which revival would
 * not give back. Same plan shape as planLockSounds; per scene the Token updates come before the Note ones.
 */
export function planEyesNeedView(actors, scenes) {
  const plan = { actorUpdates: [], embedded: [] };
  for (const actor of actors) {
    if (isPileFlagged(actor) && !isOurCorpse(actor) && actor.prototypeToken.sight.enabled) {
      plan.actorUpdates.push({ _id: actor.id, "prototypeToken.sight.enabled": false });
    }
  }
  for (const scene of scenes) {
    const tok = [];
    for (const t of scene.tokens) if (isPileFlagged(t) && t.sight.enabled) tok.push({ _id: t.id, "sight.enabled": false });
    if (tok.length) plan.embedded.push({ sceneId: scene.id, type: "Token", updates: tok });
    const pins = [];
    for (const n of scene.notes) if (n.global && n.entry) pins.push({ _id: n.id, global: false });
    if (pins.length) plan.embedded.push({ sceneId: scene.id, type: "Note", updates: pins });
  }
  return plan;
}
