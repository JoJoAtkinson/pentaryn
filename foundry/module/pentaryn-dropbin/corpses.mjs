/**
 * Lootable corpses
 * ================
 *
 * When an NPC dies, its token becomes an Item Piles pile the players can loot, with the same
 * double-click as the eye hotspots. Joe's rule: **only the dead can be looted.** A living (or
 * merely unconscious-and-saved) NPC is never a pile, and healing one back above 0 turns it back
 * into a creature.
 *
 * Dead means either (0.4.0: the shared rule, `isDeadActor` in dropbin-core.mjs):
 *   - an NPC not ticked Important at 0 HP or below, hp.max > 0 (monsters die at 0 in 5e unless the
 *     GM says otherwise); an Important NPC at 0 HP is dying (Unconscious, death saves), not dead, or
 *   - the `dead` status on the token (the GM's override, e.g. a coup de grâce on a sleeper, or dnd5e's
 *     Auto-Apply Downed after three failed death saves).
 * To keep a 0-HP NPC alive and unlootable (knocked out for questioning), set
 * `flags.pentaryn-dropbin.noLoot = true` on its token or actor; it is then never converted.
 * A dnd5e summon (`flags.dnd5e.summon` on the actor: spirits, familiars, anything the summon activity
 * placed) is never a corpse either (E3): the 2024 rules make it disappear at 0 HP and pentaryn-riders
 * removes the token; dropbin leaves it alone.
 * An ITEM marked `flags.pentaryn-dropbin.noLoot = true` (the GM's "Never loot this", A2) stays on the
 * actor but never shows in the pile: each corpse pile carries the world's item filters plus that row
 * as its `overrideItemFilters` (noloot.mjs owns the toggle).
 *
 * Only the active GM user converts (activeGM.isSelf: every tab of that account, W2-D1), so other
 * players' and GMs' clients never race it.
 *
 * Pile settings:
 *   - `type: "pile"`, keeping the creature's own token art, so the body stays a body on the map.
 *   - `distance: 1`: the looter has to stand next to the body.
 *   - `deleteWhenEmpty: false`: a stripped corpse stays where it fell.
 *   - Natural weapons, feats and spells never show (the world's `item-piles.itemFilters`, copied into
 *     the pile's `overrideItemFilters` with the noLoot row; A1: the GM's ready line warns when that
 *     world setting still names dnd5e 2.x's `system.weaponType`, nothing is written).
 *   - Token sight is switched off while it is a corpse (and restored on revival): players observe
 *     it, and an observed token with sight would let them see what the body "sees".
 *   - Players get OBSERVER on the token's own actor delta (an unlinked token), so no other token of
 *     the base actor is exposed. Item Piles cannot render a pile for a user without it. The delta's
 *     own map is remembered and put back on revival (null: the base actor's again).
 *   - A linked token ignores its delta's ownership, so a linked NPC's corpse grants OBSERVER on the
 *     base actor itself, its map saved on the actor and put back on revival (dropbin-EC-3), or when
 *     its last corpse token (or that token's scene) is deleted: see releaseBases.
 *   - No player opens a corpse's actor sheet, by any route (Joe: "Just loot, they can't open the
 *     char sheet"): see sheetGuard. The loot window is only Item Piles' own, distance-checked.
 */

import {
  MODULE, showEye, eyePlacement, needsRedraw, isActiveGMSelf, isOurCorpse as ourCorpse, hasNoLoot as noLoot, isPileFlagged,
  isSummoned, corpseItemFilters, naturalFilterCheck, isDeadActor, EYE_KEY, fadeAlpha, DEADMARK_MS, needsDeadMark, inAnyCombat,
  deadJitter,
} from "./dropbin-core.mjs";
import { autoApplyDowned } from "./settings.mjs";
import { api as itemPilesApi, isValidItemPile, isItemPileEmpty, turnTokensIntoItemPiles, revertTokensFromItemPiles, itemFilters } from "./piles.mjs";

const OBSERVER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER;
const EYE = "modules/pentaryn-dropbin/assets/icon-eye.webp";     // the module's own asset, never one world's (dropbin-EXT-8)

const isGMRunner = () => isActiveGMSelf(game.users);

/**
 * The actor's token documents on every scene (dropbin-EC-5): getActiveTokens saw only the GM's viewed
 * scene, so a linked NPC killed while the GM looked elsewhere never became a corpse there.
 * `concreteOnly`: only tokens their scene really holds, as getActiveTokens and dnd5e. Without it an
 * unpersisted clone (a Token Config preview) is a dependent too, and Item Piles throws on its uuid,
 * failing the whole batch with it.
 */
function tokensOf(actor) {
  if (actor.isToken) return [actor.token].filter(Boolean);
  return actor.getDependentTokens({ concreteOnly: true });
}

/**
 * Dead by the shared rule (0.4.0, plan dead-creatures-2026-12 §3.1; `isDeadActor` in dropbin-core.mjs):
 * the Dead status, or an NPC not ticked Important at 0 HP (max > 0). An Important NPC at 0 HP is dying
 * (dnd5e's Unconscious and death saves), not a loot pile. Always a boolean (dropbin-M5).
 */
function isDead(actor) {
  return isDeadActor(actor, CONFIG.specialStatusEffects?.DEFEATED ?? "dead");
}

function eligible(tokenDoc) {
  const actor = tokenDoc?.actor;
  if (!actor || actor.type !== "npc") return false;      // PCs and pile containers are never corpses
  if (noLoot(tokenDoc)) return false;
  if (isSummoned(actor)) return false;                   // E3: a summon disappears at 0 HP (riders removes it)
  return true;
}

const isPile = isValidItemPile;

/**
 * The public writers' guard (dropbin-R6): Item Piles active and the right document (`Token` or
 * `Actor`), else one prefixed console warning and the caller returns. They threw raw TypeErrors.
 */
function refused(fn, doc, want) {
  const label = want === "Token" ? "a TokenDocument" : "an Actor";
  const why = !itemPilesApi() ? "Item Piles is not active"
    : doc?.documentName !== want ? `expected ${label}, got ${doc?.documentName ?? (doc === null ? "null" : typeof doc)}` : null;
  if (why) console.warn(`${MODULE} | corpses.${fn}: ${why}; nothing done`);
  return !!why;
}

const PILE_SETTINGS = { type: "pile", distance: 1, deleteWhenEmpty: false, closed: false, locked: false,
  displayOne: false, showItemName: false, overrideSingleItemScale: false };
/** A corpse's pile settings: the fixed ones plus the item filters (the world's rows and the noLoot row, A2). */
const pileSettings = () => ({ ...PILE_SETTINGS, overrideItemFilters: corpseItemFilters(itemFilters()) });

/** Each distinct actor of `docs` once (a linked NPC's tokens share one), by uuid. */
const actorsOf = docs => [...new Map(docs.map(t => t.actor).filter(Boolean).map(a => [a.uuid ?? a.id, a])).values()];

/** The current document for a token after an Item Piles write replaced it. */
const freshOf = tokenDoc => tokenDoc.parent?.tokens.get(tokenDoc.id) ?? tokenDoc;

async function toCorpse(tokenDoc) {
  if (refused("toCorpse", tokenDoc, "Token")) return;
  const [failure] = await toCorpses([tokenDoc]);
  if (failure) throw failure.err;
}

/**
 * Turn tokens into corpses (DB-AC-4): one Item Piles call for all of them, then each token's flags,
 * then Dead as the overlay once per distinct actor. Returns the `{ name, err }` of each part that
 * failed; a failed flag write reverts that token's new pile (dropbin-R6) and the rest go on.
 */
async function toCorpses(tokenDocs) {
  const failed = await repairCorpses(tokenDocs.filter(t => isPile(t) && ourCorpse(t)));
  const docs = tokenDocs.filter(t => !isPile(t));
  if (!docs.length) return failed;
  // The delta's own ownership before death (usually null: inherit the base actor), for a revival.
  // Already our corpse (Item Piles reverted the pile, the body is still dead): its delta is our
  // OBSERVER map, so keep the map saved at the first death (none saved: a pre-fix corpse, null).
  // A linked token has no delta map of its own: its base actor's is saved instead (observeBase).
  const saved = docs.map(t => t.actorLink ? null : ourCorpse(t) ? (t.flags[MODULE].ownership ?? null)
    : foundry.utils.deepClone(t.delta?.ownership ?? null));
  await turnTokensIntoItemPiles(docs, { pileSettings: pileSettings(), tokenSettings: {} });
  const made = [];
  for (const [i, tokenDoc] of docs.entries()) {
    const linked = !!tokenDoc.actorLink, ownership = saved[i];
    const fresh = freshOf(tokenDoc);
    // Players observe the body, and an observed token with sight is a vision source for a player
    // with nothing selected: a dead drow would keep lighting its room. Remember it for a revival.
    try {
      await fresh.update({ [`flags.${MODULE}.corpse`]: true, [`flags.${MODULE}.sight`]: !!fresh.sight.enabled,
        "sight.enabled": false, ...(linked ? {} : { [`flags.${MODULE}.ownership`]: ownership, "delta.ownership": { default: OBSERVER } }) });
      if (linked) await observeBase(fresh.actor);
      made.push(fresh);
    } catch (err) {
      // dropbin-R6: a pile without our corpse flag is never reverted by a revival; undo it, then report.
      try { await revertTokensFromItemPiles([fresh]); }
      catch (e) { console.warn(`${MODULE} | corpses.toCorpse: could not revert the pile on ${fresh.name}`, e); }
      failed.push({ name: fresh.name, err });
    }
  }
  // Dead as core's full-body overlay. The "lootable" eye is not a document: every client draws
  // it on top of the token (paintEye below) while the body still holds something.
  for (const actor of actorsOf(made)) {
    try { await deadAsOverlay(actor); } catch (err) { failed.push({ name: actor.name, err }); }
  }
  return failed;
}

/**
 * dropbin-EC-6: a pile that is already our corpse but lost its OBSERVER write (an unlinked token's
 * delta default is not OBSERVER) or still has sight gets just those two fields written again; its
 * saved flags and everything else stay as they are. Returns the `{ name, err }` of each failure.
 */
async function repairCorpses(tokenDocs) {
  const failed = [];
  for (const tokenDoc of tokenDocs) {
    const lostObserver = !tokenDoc.actorLink && tokenDoc.delta?.ownership?.default !== OBSERVER;
    if (!lostObserver && !tokenDoc.sight?.enabled) continue;
    try {
      await tokenDoc.update({ "sight.enabled": false, ...(lostObserver ? { "delta.ownership": { default: OBSERVER } } : {}) });
    } catch (err) {
      failed.push({ name: tokenDoc.name, err });
    }
  }
  return failed;
}

/**
 * dropbin-EC-3: a linked corpse's players observe its base actor (Item Piles needs OBSERVER to render
 * the loot window). The base actor's map is saved in its own `corpse`/`ownership` flags at the first
 * death only: a second token of the same actor, or a re-pile, finds it already ours and keeps it.
 * `dead` (wave 3, item 2): true when the actor had no Dead yet, so the Dead toCorpses adds next is
 * ours to take away when the actor's last corpse token goes (releaseBases); a GM's Dead is not.
 */
async function observeBase(actor) {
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
async function unobserveBase(actor, { released = false } = {}) {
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
function sheetGuard(actor) {
  if (game.user.isGM || !isCorpseActor(actor)) return;
  return false;
}

/** A token still on a scene of the world: neither it nor its scene was deleted. */
const onLiveScene = t => !!t?.parent && !!game.scenes?.has(t.parent.id) && !!t.parent.tokens?.has(t.id);

/**
 * dropbin-EC-3: a linked corpse's base actor stays observed while any token of it is still our corpse.
 * Deleting that token (or its scene) is not a revival, so nothing put the saved map back: players kept
 * OBSERVER, and the sheet veto, on an NPC whose next token is a living creature. The active GM writes
 * the map back once no corpse token of the actor is left (deleteToken, deleteScene, and every ready),
 * and turns off the pile and the Dead dropbin set on the actor (wave 3, item 2; see unobserveBase).
 */
async function releaseBases(actors) {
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

function onTokenDeleted(tokenDoc) {
  if (!isGMRunner()) return;
  const actors = corpseBasesOf([tokenDoc]);
  if (actors.length) releaseBases(actors);   // not awaited (the hook stays synchronous); failures warn
}

function onSceneDeleted(scene) {
  if (!isGMRunner()) return;
  const actors = corpseBasesOf(Array.from(scene?.tokens ?? []));
  if (actors.length) releaseBases(actors);
}

/** ready: a linked corpse's actor whose corpse tokens all went while no GM hook saw it. */
async function releaseOrphanBases() {
  if (!isGMRunner()) return;
  await releaseBases(Array.from(game.actors ?? []).filter(a => ourCorpse(a)));
}

/**
 * Whether someone else is about to write dnd5e's Dead on this actor: dnd5e itself (on the client that
 * changed the hp, when it views the combat) or deadmark (DEADMARK_MS after the change, on this tab).
 * Both write it exactly when deadmark's rule holds: Auto-Apply Downed on, an unimportant 0-HP NPC, a
 * combatant of some combat. Off that rule (not fighting, "none", a GM-placed Dead) nobody else adds
 * it and the corpse sync adds its own at once.
 */
const othersMarkDead = actor => needsDeadMark(actor, {
  defeated: CONFIG.specialStatusEffects?.DEFEATED ?? "dead", autoApply: autoApplyDowned(), inCombat: inAnyCombat(actor, game.combats),
});

/** How long the corpse sync waits for that Dead (deadmark's own delay twice over), and how often it looks. */
const DEAD_WAIT_MS = 2 * DEADMARK_MS;
const DEAD_POLL_MS = 100;
const deadOn = actor => actor.effects.filter(e => e.statuses?.has("dead"));

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The actor as it stands now (a world actor, or a token's synthetic one), else the one held. */
const currentOf = actor => (actor?.uuid && globalThis.fromUuidSync?.(actor.uuid)) || actor;

/**
 * Wait until the actor carries a Dead effect, or `ms` of wall clock passed; its Dead effects either
 * way. A deadline, not a count of polls (0.4.4): a background tab's throttled timers stretch every
 * 100 ms poll to a second or more.
 */
async function deadLanded(actor, ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const dead = deadOn(actor);
    if (dead.length) return dead;
    await sleep(DEAD_POLL_MS);
  }
  return deadOn(actor);
}

/**
 * Make sure the actor carries Dead as the big overlay (adding it, or promoting a corner icon). Our add
 * and dnd5e's (or deadmark's) share one static id, and a refused create is not silent: core's
 * SocketInterface shows a red error toast and a console.error on this client before the promise
 * rejects. So when dnd5e or deadmark is about to write it (`othersMarkDead`), the sync waits for
 * theirs (up to DEAD_WAIT_MS; it already carries the overlay) instead of racing it, and adds its own
 * only if none came (0.4.3, PR 9 review). Every tab of the active GM account runs the sync, so before
 * its own create each tab waits its own random 0–600 ms (`deadJitter`) and re-reads: another tab's
 * Dead is promoted, not raced (0.4.4). A refusal that still happens is promoted instead of failing
 * the corpse (0.4.1).
 */
async function deadAsOverlay(actor) {
  if (!actor) return;
  let dead = deadOn(actor);
  if (!dead.length && othersMarkDead(actor)) dead = await deadLanded(actor, DEAD_WAIT_MS);
  if (!dead.length) {
    const ms = deadJitter();
    if (ms > 0) await sleep(ms);
    dead = deadOn(actor);
  }
  if (!dead.length) {
    // Healed or revived during the wait (0.4.5, PR 9 review): no Dead. The hp change queued a sync,
    // which runs after this conversion and reverts the corpse; a Dead here would keep it a pile.
    const now = currentOf(actor);
    if (!isDead(now)) return;
    try { await actor.toggleStatusEffect("dead", { active: true, overlay: true }); return; } catch (err) {
      if (!/already exists/i.test(String(err?.message ?? err))) throw err;
      console.debug(`${MODULE} | corpse: Dead on ${actor.name} was added by another writer first`);
      dead = deadOn(actor);
    }
  }
  const flat = dead.filter(e => !e.flags?.core?.overlay).map(e => ({ _id: e.id, "flags.core.overlay": true }));
  if (flat.length) await actor.updateEmbeddedDocuments("ActiveEffect", flat);
}

/** A pre-overlay "Lootable" ActiveEffect (the old eye; migrateLegacyEyes deletes them). */
const isLegacyEye = e => !!e?.flags?.[MODULE]?.lootable;

/** Pre-overlay corpses carry a "Lootable" ActiveEffect (the old eye) and Dead as a corner icon. */
async function removeLegacyEye(actor) {
  const eyes = actor?.effects.filter(isLegacyEye).map(e => e.id) ?? [];
  if (eyes.length) await actor.deleteEmbeddedDocuments("ActiveEffect", eyes);
  return eyes.length;
}

async function fromCorpse(tokenDoc) {
  if (refused("fromCorpse", tokenDoc, "Token")) return;
  const [failure] = await fromCorpses([tokenDoc]);
  if (failure) throw failure.err;
}

/**
 * Revive corpses (DB-AC-4): each linked base actor's map back once, one Item Piles revert for all
 * the tokens, then each token's flags. Returns the `{ name, err }` of each token that failed.
 */
async function fromCorpses(tokenDocs) {
  const docs = tokenDocs.filter(t => ourCorpse(t)); // never revert a pile we didn't make
  if (!docs.length) return [];
  // first, so a failure below leaves a corpse the next sync reverts again, never an observed creature
  for (const actor of actorsOf(docs.filter(t => t.actorLink))) await unobserveBase(actor);
  await revertTokensFromItemPiles(docs);
  const failed = [], cleaned = new Set();
  const del = () => new foundry.data.operators.ForcedDeletion();
  for (const tokenDoc of docs) {
    const fresh = freshOf(tokenDoc);
    try {
      const key = fresh.actor?.uuid ?? fresh.actor?.id;
      if (!cleaned.has(key)) { cleaned.add(key); await removeLegacyEye(fresh.actor); }
      const sight = fresh.flags?.[MODULE]?.sight ?? fresh.sight.enabled;
      const saved = revivedOwnership(fresh.flags?.[MODULE]?.ownership);
      // The corpse map always goes by a ForcedDeletion, never a plain null: Foundry 14 can lose a delta
      // write on the server after broadcasting it, so the server may already hold null while every client
      // shows {default: OBSERVER}; a plain null is then no change, nothing goes out, players keep the sheet.
      await fresh.update({ [`flags.${MODULE}.corpse`]: del(), [`flags.${MODULE}.sight`]: del(),
        [`flags.${MODULE}.ownership`]: del(), "sight.enabled": sight, "delta.ownership": del() });
      // A saved map goes on top of the now-empty one, so it differs from whatever the server held.
      if (saved) await fresh.update({ "delta.ownership": saved });
    } catch (err) {
      failed.push({ name: fresh.name, err });
    }
  }
  return failed;
}

/**
 * The delta ownership a revived body gets back (PT3-1): null (inherit the base actor again; also a
 * corpse made before the map was saved) or the saved map written whole with its `default`. The
 * update is recursive, so a `{}` merged into the corpse's `{default: OBSERVER}` changed nothing.
 * No `{recursive: false}`: on a token update that would replace all of `delta` and `flags`.
 */
function revivedOwnership(saved) {
  if (!saved || typeof saved !== "object") return null;
  return { ...saved, default: saved.default ?? CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE };
}

// One conversion per token at a time (dropbin-EC-4): HUD Revive's own sync and the debounced one could
// both see "our corpse" and revert it twice, the second ForcedDeletion erasing the restored map.
const converting = new Map();
const keyOf = t => t.uuid ?? t.id;

/** One batch's conversions (DB-AC-4); each failure is one warning naming the token (or actor). */
async function convertAll(dead, revived) {
  for (const [docs, run] of [[dead, toCorpses], [revived, fromCorpses]]) {
    if (!docs.length) continue;
    let failed;
    try { failed = await run(docs); } catch (err) { failed = docs.map(t => ({ name: t.name, err })); }
    for (const { name, err } of failed) console.warn(`${MODULE} | corpse sync failed for ${name}`, err);
  }
}

/**
 * Convert the actor's eligible tokens in one batch (DB-AC-4): after any conversion of them already in
 * flight, re-checking dead/alive then, the dead ones become corpses and the living corpses revive.
 */
async function sync(actor) {
  if (!isGMRunner() || refused("sync", actor, "Actor")) return;
  let toks = tokensOf(actor).filter(eligible);
  for (let busy; (busy = toks.filter(t => converting.has(keyOf(t)))).length;) {
    await Promise.all(busy.map(t => converting.get(keyOf(t)).catch(() => {})));
    toks = toks.map(freshOf);
  }
  toks = toks.filter(eligible);
  const dead = toks.filter(t => isDead(t.actor));
  const revived = toks.filter(t => !isDead(t.actor) && ourCorpse(t));
  const keys = [...dead, ...revived].map(keyOf);
  if (!keys.length) return;
  const run = convertAll(dead, revived);
  for (const k of keys) converting.set(k, run);
  try { await run; } finally { for (const k of keys) if (converting.get(k) === run) converting.delete(k); }
}

// Debounce per actor: a damage roll can fire several updates in a row.
const pending = new Map();
function queue(actor) {
  // sync() runs on the active GM only; no other client needs the timer (items-journal-30). Without
  // Item Piles there is nothing to convert, and sync would warn on every hp change (dropbin-R6).
  if (!actor || !isGMRunner() || !itemPilesApi()) return;
  const key = actor.uuid;
  clearTimeout(pending.get(key));
  pending.set(key, setTimeout(() => { pending.delete(key); sync(actor); }, 150));
}

/** Drop the actor's queued sync: the caller is about to sync it itself. */
function unqueue(actor) {
  const key = actor?.uuid;
  clearTimeout(pending.get(key));
  pending.delete(key);
}

function onActorHp(actor, changes) {
  // Unticking Important on a 0-HP NPC makes it dead by the rule with no hp change: sync it now, as
  // fade.mjs does, so the pile and the Dead overlay do not wait for the next hit (review, PR 6).
  if (foundry.utils.hasProperty(changes, "system.traits.important")
    && !foundry.utils.hasProperty(changes, "system.attributes.hp")) { queue(actor); return; }
  if (!foundry.utils.hasProperty(changes, "system.attributes.hp")) return;
  // Healing a corpse above 0 HP is a revival: the Dead mark we put on it must go too, or the
  // "dead status counts as dead" rule keeps it lootable forever (found at the table: 65 HP and
  // still a loot pile).
  const hp = foundry.utils.getProperty(changes, "system.attributes.hp.value");
  if (isGMRunner() && typeof hp === "number" && hp > 0) {
    for (const t of tokensOf(actor)) {
      // dnd5e's Auto-Apply Downed removes its own Dead (flagged autoDowned) in the same update;
      // deleting it here too made dnd5e's delete throw "ActiveEffect … does not exist" (GPU test).
      const autoDowned = t.actor?.effects?.some(e => e.statuses?.has("dead") && e.getFlag?.("dnd5e", "autoDowned"));
      if (ourCorpse(t) && t.actor?.statuses?.has("dead") && !autoDowned) {
        // not awaited (the hook stays synchronous); a failure is one warning, not an unhandled rejection
        Promise.resolve(t.actor.toggleStatusEffect("dead", { active: false }))
          .catch(err => console.warn(`${MODULE} | revive: could not clear Dead on ${t.name}`, err));
      }
    }
  }
  queue(actor);
}

function onEffect(effect) {
  // a legacy Lootable effect (pre-overlay corpses; migrateLegacyEyes deletes them) is not a life-or-death change
  if (isLegacyEye(effect)) return;
  if (effect.parent instanceof Actor) queue(effect.parent);
}

/* -------------------------------------------- */
/*  The lootable eye: drawn, not a document      */
/* -------------------------------------------- */

/**
 * Foundry draws only one overlay per token (Token#_drawEffects keeps the last), so Dead and the
 * eye could not both be full size as effects. Dead keeps the overlay; the eye is a sprite each
 * client adds to the corpse's Token object (above its effect icons), shown while the body is
 * still a pile we made and still holds something. Emptied or revived, it hides on every client
 * by itself: there is no document to clean up. It lives on the Token, so it hides with the token
 * (vision, fog, GM-hidden) and goes away when the token is destroyed.
 */
// `failed` remembers a load that came back empty or rejected: no reload (and no warning) per paint
// until canvasReady clears it (dropbin-R8).
const eyeState = { tex: null, loading: null, failed: false };

function eyeTexture() {
  const tx = eyeState.tex;
  if (tx && !tx.destroyed && tx.baseTexture && !tx.baseTexture.destroyed) return tx;
  eyeState.tex = null;
  if (!eyeState.loading && !eyeState.failed) {
    const load = foundry.canvas?.loadTexture ?? globalThis.loadTexture;
    eyeState.loading = Promise.resolve(load?.(EYE))
      .then(tex => { eyeState.tex = tex ?? null; if (!tex) console.warn(`${MODULE} | eye texture missing: ${EYE}`); })
      .catch(err => console.warn(`${MODULE} | eye texture`, err))
      .finally(() => { eyeState.loading = null; eyeState.failed = !eyeState.tex; if (eyeState.tex) paintAllEyes(); });
  }
  return null;
}

/** canvasReady: forget a failed eye-texture load, then repaint (which tries the load once more). */
function onCanvasReady() {
  eyeState.failed = false;
  paintAllEyes();
}

function wantsEye(doc) {
  try {
    if (!ourCorpse(doc) || doc.isSecret) return false;
    if (!itemPilesApi()) return false;
    const pile = isValidItemPile(doc);
    return showEye({ corpse: true, pile, empty: pile ? isItemPileEmpty(doc) : true });
  } catch (err) {
    console.warn(`${MODULE} | eye check failed for ${doc?.name}`, err);
    return false;
  }
}

/**
 * Paint (or hide) the eye. The document-change paths (drawToken, updateToken, the actor/item hooks,
 * canvasReady, the public API) re-ask wantsEye and cache the answer on the Token as `_pdWantsEye`;
 * refreshToken passes `cached` and reuses it, so a frame of animation makes no Item Piles query
 * (dropbin-perf-1). A token refreshed before any recompute asks once.
 */
function paintEye(token, { cached = false } = {}) {
  try {
    const doc = token?.document;
    if (!doc || token.destroyed) return;
    let eye = token[EYE_KEY];
    if (eye && (eye.destroyed || eye.parent !== token)) eye = token[EYE_KEY] = null;
    if (!cached || typeof token._pdWantsEye !== "boolean") token._pdWantsEye = wantsEye(doc);
    if (!token._pdWantsEye) { if (eye) eye.visible = false; return; }
    const tex = eyeTexture();
    if (!tex) return; // paints when it loads
    if (!eye) {
      eye = new PIXI.Container();
      eye.eventMode = "none";
      eye.addChild(new PIXI.Graphics(), new PIXI.Sprite(tex));
      eye.children[1].anchor.set(0.5, 0.5);
      token[EYE_KEY] = token.addChild(eye);
    }
    const { width, height } = doc.getSize();
    const p = eyePlacement(width, height);
    const [disc, sprite] = eye.children;
    // hot: refreshToken repaints every frame a token animates; the disc is redrawn only when its size
    // changed (items-journal-30). Position, sprite size, zIndex and visibility are set every time.
    if (needsRedraw(eye._pdSize, p.size)) {
      disc.clear().beginFill(0x000000, 0.55).drawCircle(0, 0, p.size * 0.55).endFill();
      eye._pdSize = p.size;
    }
    sprite.width = sprite.height = p.size;
    eye.position.set(p.x, p.y);
    eye.zIndex = (token.effects?.zIndex ?? 0) + 1;
    eye.alpha = fadeAlpha(token._pdFaded === true);   // fade.mjs: a living token stands on the body
    eye.visible = true;
  } catch (err) {
    console.warn(`${MODULE} | eye paint failed`, err);
  }
}

function paintAllEyes() {
  for (const token of canvas?.tokens?.placeables ?? []) paintEye(token);
}

function paintEyesOf(actor) {
  if (!actor || !canvas?.ready) return;
  for (const doc of tokensOf(actor)) if (doc.parent === canvas.scene) paintEye(doc.object);
}


/**
 * Migration, active GM, once per load: corpses made before the eye was drawn carry a "Lootable"
 * ActiveEffect and Dead as a corner icon. Remove the effect and promote Dead to the overlay.
 * Walks every scene's tokens (unlinked corpses) and every world actor (linked ones).
 */
async function migrateLegacyEyes() {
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


/**
 * GM escape hatches on a corpse's token HUD. Once a token is a pile, Item Piles takes over the
 * double-click and opens the loot window, even for the GM, so the sheet (and healing) looked
 * unreachable. Item Piles honours `bypassItemPiles` on a sheet render, which is what these use.
 */
async function revive(tokenDoc) {
  const a = tokenDoc.actor;
  if (!a) return;
  if (a.statuses.has("dead")) await a.toggleStatusEffect("dead", { active: false });
  if ((a.system.attributes.hp.value ?? 0) <= 0) await a.update({ "system.attributes.hp.value": 1 });
  // the hp/effect hooks queued a sync; run it now instead, so the HUD closes on a creature
  unqueue(a);
  await sync(a);
}

function addHudButtons(app, element) {
  if (!game.user.isGM) return;
  const tokenDoc = app.object?.document;
  if (!tokenDoc || !ourCorpse(tokenDoc)) return;
  const root = element instanceof HTMLElement ? element : element?.[0];
  const col = root?.querySelector(".col.right") ?? root?.querySelector(".right");
  if (!col || col.querySelector(".pd-corpse-sheet")) return;
  const mk = (cls, icon, tip, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `control-icon ${cls}`;
    b.dataset.tooltip = tip;
    b.innerHTML = `<i class="fa-solid ${icon}"></i>`;
    b.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); fn(); });
    col.prepend(b);
  };
  // dropbin-R7: a failed Revive warns (prefixed) and toasts once; the HUD stays open
  mk("pd-corpse-revive", "fa-heart-pulse", _loc("PENTARYN_DROPBIN.corpse.revive"), () => revive(tokenDoc).then(() => app.close(), err => {
    console.warn(`${MODULE} | revive failed for ${tokenDoc.name}`, err);
    ui.notifications.warn(_loc("PENTARYN_DROPBIN.corpse.reviveFailed", { name: tokenDoc.name }));
  }));
  mk("pd-corpse-sheet", "fa-user", _loc("PENTARYN_DROPBIN.corpse.sheet"), () => tokenDoc.actor?.sheet.render(true, { focus: true, bypassItemPiles: true }));
}

/**
 * A1: nothing migrates the world's `item-piles.itemFilters`, and a world made on dnd5e 2.x still hid
 * natural weapons by `system.weaponType`, a path dnd5e 6 does not have, so every Rend and Bite showed
 * as loot. The GM's client says so once at ready, with the one line that fixes it; the setting is
 * never written from here (selftest reports the same check).
 */
function warnStaleFilter() {
  if (!game.user.isGM) return;
  const check = naturalFilterCheck(itemFilters());
  if (check.ok !== false) return;
  console.warn(`${MODULE} | item-piles.itemFilters hides natural weapons by ${check.path ? `"${check.path}"` : "no row"}, not "system.type.value" (dnd5e 6): monster attacks show as loot. Fix (GM console): ${check.fix}`);
}

/* -------------------------------------------- */
/*  Lifecycle                                   */
/* -------------------------------------------- */

/** Registration order (golden/hooks.json): conversion, eye painting, migration, the GM HUD, the sheet guard, base release, the filter check. */
export function install(reg, ctx) {
  ctx.expose({ corpses });
  const on = (name, fn, label) => reg.on(name, fn, { label });
  on("updateActor", onActorHp, "corpse: hp");
  for (const h of ["createActiveEffect", "deleteActiveEffect", "updateActiveEffect"]) on(h, onEffect, `corpse: ${h}`);
  on("drawToken", token => paintEye(token), "eye: draw");
  on("refreshToken", token => paintEye(token, { cached: true }), "eye: refresh"); // hot: reuses the cached answer, no Item Piles query
  on("canvasReady", onCanvasReady, "eye: canvas");
  on("updateToken", doc => { if (doc.parent === canvas?.scene) paintEye(doc.object); }, "eye: token");
  // Taking items out of a corpse changes its synthetic actor's items/currency, not the token.
  on("updateActor", paintEyesOf, "eye: actor");
  for (const h of ["createItem", "updateItem", "deleteItem"]) {
    on(h, item => { if (item.parent instanceof Actor) paintEyesOf(item.parent); }, `eye: ${h}`);
  }
  ctx.onReady(() => migrateLegacyEyes(), "corpse eye migration");
  on("renderTokenHUD", addHudButtons, "corpse HUD");
  on("item-piles-preRenderActorSheet", sheetGuard, "corpse: no sheet");
  on("deleteToken", onTokenDeleted, "corpse: token deleted");
  on("deleteScene", onSceneDeleted, "corpse: scene deleted");
  ctx.onReady(() => releaseOrphanBases(), "corpse base release");
  ctx.onReady(warnStaleFilter, "corpse: natural-weapon filter check");
}

/** Cancel the pending debounced syncs. */
export function uninstall() {
  for (const t of pending.values()) clearTimeout(t);
  pending.clear();
}

export const corpses = { sync, toCorpse, fromCorpse, isDead, revive, paintEye, paintAllEyes, migrateLegacyEyes };
