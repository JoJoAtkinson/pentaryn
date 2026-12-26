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
 * `flags.pentaryn-dropbin.noLoot = true` on a token or actor means it never becomes a loot pile; it still
 * counts as dead everywhere else (the skull, its turn skipped, walked over). To keep an NPC alive at 0 HP
 * (knocked out for questioning), tick Important before it drops. noLoot set on a body changes nothing until
 * that body is revived.
 * A dnd5e summon (`flags.dnd5e.summon` on the actor: spirits, familiars, anything the summon activity
 * placed) is never a corpse either (E3). pentaryn-riders removes a fallen one only when a concentration
 * holds it, with its setting on; any other stays on the map, not lootable, for the GM to delete.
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
 *
 * Its helpers: corpse-actor-adapter.mjs (the corpse's actor: a linked NPC's ownership, the sheet veto),
 * dead-overlay.mjs (Dead as the overlay, old corpses' clean-up), corpse-eye-overlay.mjs (the drawn eye).
 */

import {
  MODULE, isOurCorpse as ourCorpse, hasNoLoot as noLoot, isSummoned, corpseItemFilters, naturalFilterCheck, autoDownedDeadIds,
} from "./dropbin-core.mjs";
import { autoApplyDowned } from "./settings.mjs";
import { api as itemPilesApi, isValidItemPile, turnTokensIntoItemPiles, revertTokensFromItemPiles, itemFilters } from "./piles.mjs";
import {
  OBSERVER, isGMRunner, tokensOf, isDead, observeBase, unobserveBase, revivedOwnership, sheetGuard, onTokenDeleted, onSceneDeleted,
  releaseBases, releaseOrphanBases,
} from "./corpse-actor-adapter.mjs";
import { deadAsOverlay, isLegacyEye, removeLegacyEye, migrateLegacyEyes } from "./dead-overlay.mjs";
import { onCanvasReady, paintEye, paintAllEyes, paintEyesOf } from "./corpse-eye-overlay.mjs";

function eligible(tokenDoc) {
  const actor = tokenDoc?.actor;
  if (!actor || actor.type !== "npc") return false;      // PCs and pile containers are never corpses
  if (noLoot(tokenDoc)) return false;
  if (isSummoned(actor)) return false;                   // E3: riders removes a concentration's; any other is the GM's to delete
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
 * What makes a token our corpse, in the same token update as its pile (Item Piles merges it in), so that no
 * cut leaves a pile that is not known as ours. Players observe the body, and an observed token with sight is
 * a vision source for a player with nothing selected: a dead drow would keep lighting its room.
 * Already our corpse (Item Piles reverted the pile, the body is still dead): its sight is off and its delta
 * is our OBSERVER map, so what was saved at the first death stays (no map saved: a pre-fix corpse, null).
 */
function corpseMarks(tokenDoc) {
  const ours = ourCorpse(tokenDoc), was = tokenDoc.flags?.[MODULE] ?? {};
  const marks = { corpse: true, sight: !!((ours ? was.sight : null) ?? tokenDoc.sight.enabled) };
  const out = { flags: { [MODULE]: marks }, sight: { enabled: false } };
  // A linked token has no delta map of its own: its base actor's is saved instead (observeBase).
  if (tokenDoc.actorLink) return out;
  marks.ownership = ours ? (was.ownership ?? null) : foundry.utils.deepClone(tokenDoc.delta?.ownership ?? null);
  return { ...out, delta: { ownership: { default: OBSERVER } } };
}

/**
 * Turn tokens into corpses (DB-AC-4): the linked ones' base actors observed, one Item Piles call for all of
 * them, then Dead as the overlay once per distinct actor. A page that goes after observeBase leaves a base
 * without a corpse token, which releaseOrphanBases gives back at ready; a refused pile call gives it back
 * here. Returns the `{ name, err }` of each part that failed.
 */
async function toCorpses(tokenDocs) {
  const failed = await repairCorpses(tokenDocs.filter(t => isPile(t) && ourCorpse(t)));
  const docs = tokenDocs.filter(t => !isPile(t));
  if (!docs.length) return failed;
  const bases = actorsOf(docs.filter(t => t.actorLink));
  try {
    for (const actor of bases) await observeBase(actor);
    if (await turnTokensIntoItemPiles(docs, { pileSettings: pileSettings(), tokenSettings: corpseMarks }) === false) {
      await releaseBases(bases);
      console.warn(`${MODULE} | corpses: Item Piles refused to make a pile of ${docs[0].name}`);
      return failed;
    }
  } catch (err) {
    await releaseBases(bases);
    throw err;
  }
  // Dead as core's full-body overlay. The "lootable" eye is not a document: every client draws
  // it on top of the token (paintEye, corpse-eye-overlay.mjs) while the body still holds something.
  for (const actor of actorsOf(docs.map(freshOf))) {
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
  if (await revertTokensFromItemPiles(docs) === false) { // still piles: the marks stay for the next sync
    console.warn(`${MODULE} | corpses: Item Piles refused to revive ${docs[0].name}`);
    return [];
  }
  const failed = [], cleaned = new Set();
  const del = () => new foundry.data.operators.ForcedDeletion();
  for (const tokenDoc of docs) {
    const fresh = freshOf(tokenDoc);
    try {
      const key = fresh.actor?.uuid ?? fresh.actor?.id;
      if (!cleaned.has(key)) { cleaned.add(key); await removeLegacyEye(fresh.actor); }
      const sight = fresh.flags?.[MODULE]?.sight ?? fresh.sight.enabled;
      // A linked token has no delta: one `delta.` key, and Foundry 14.371 refuses the whole update without a throw.
      const linked = !!fresh.actorLink, saved = linked ? null : revivedOwnership(fresh.flags?.[MODULE]?.ownership);
      // The corpse map always goes by a ForcedDeletion, never a plain null: Foundry 14 can lose a delta
      // write on the server after broadcasting it, so the server may already hold null while every client
      // shows {default: OBSERVER}; a plain null is then no change, nothing goes out, players keep the sheet.
      const unmark = { [`flags.${MODULE}.corpse`]: del(), [`flags.${MODULE}.sight`]: del(), [`flags.${MODULE}.ownership`]: del() };
      const clear = { "sight.enabled": sight, ...(linked ? {} : { "delta.ownership": del() }) };
      // A saved map goes on top of the now-empty one, so it differs from whatever the server held. Our marks
      // go with it, not before: cut in between, the token is still our corpse with its map, and gets it back.
      if (saved) {
        await fresh.update(clear);
        await fresh.update({ ...unmark, "delta.ownership": saved });
      } else await fresh.update({ ...unmark, ...clear });
    } catch (err) {
      failed.push({ name: fresh.name, err });
    }
  }
  return failed;
}

// One conversion per token at a time (dropbin-EC-4): HUD Revive's own sync and the debounced one could
// both see "our corpse" and revert it twice, the second ForcedDeletion erasing the restored map.
// Only sync has this, and only sync asks for dead, noLoot and a summon: toCorpse and fromCorpse called directly do not.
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
 * Convert the actor's tokens in one batch (DB-AC-4): after any conversion of them already in
 * flight, re-checking dead/alive then, the eligible dead become corpses and the living corpses revive.
 */
async function sync(actor) {
  if (!isGMRunner() || refused("sync", actor, "Actor")) return;
  let toks = tokensOf(actor);
  for (let busy; (busy = toks.filter(t => converting.has(keyOf(t)))).length;) {
    await Promise.all(busy.map(t => converting.get(keyOf(t)).catch(() => {})));
    toks = toks.map(freshOf);
  }
  const dead = toks.filter(t => eligible(t) && isDead(t.actor));
  const revived = toks.filter(t => t.actor && ourCorpse(t) && !isDead(t.actor));   // noLoot or not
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

function onActorHp(actor, changes, options) {
  // Unticking Important on a 0-HP NPC makes it dead by the rule with no hp change: sync it now, as
  // fade.mjs does, so the pile and the Dead overlay do not wait for the next hit (review, PR 6).
  if (foundry.utils.hasProperty(changes, "system.traits.important")
    && !foundry.utils.hasProperty(changes, "system.attributes.hp")) { queue(actor); return; }
  if (!foundry.utils.hasProperty(changes, "system.attributes.hp")) return;
  // Healing a corpse is a revival: its Dead must go too, or the "dead status counts as dead" rule keeps
  // it lootable forever (found at the table: 65 HP and still a loot pile). Only a rise above the previous
  // value (dnd5e's copy in the options; none: taken as a heal), and only this very actor's Dead. While
  // Auto-Apply Downed is on, dnd5e removes its own (autoDowned) in the same update; deleting it here too
  // made dnd5e's delete throw "ActiveEffect … does not exist" (GPU test).
  const hp = foundry.utils.getProperty(changes, "system.attributes.hp.value");
  if (isGMRunner() && typeof hp === "number" && hp > 0 && hp > (options?.dnd5e?.hp?.value ?? -Infinity)
    && tokensOf(actor).some(t => t.actor === actor && ourCorpse(t)) && actor.statuses.has("dead")
    && !(autoDownedDeadIds(actor).length && autoApplyDowned() !== "none")) {
    // not awaited (the hook stays synchronous); a failure is one warning, not an unhandled rejection
    Promise.resolve(actor.toggleStatusEffect("dead", { active: false }))
      .catch(err => console.warn(`${MODULE} | revive: could not clear Dead on ${actor.name}`, err));
  }
  queue(actor);
}

function onEffect(effect) {
  // a legacy Lootable effect (pre-overlay corpses; migrateLegacyEyes deletes them) is not a life-or-death change
  if (isLegacyEye(effect)) return;
  if (effect.parent instanceof Actor) queue(effect.parent);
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

// The linked corpses' actors as ready found them, and the release of those without a corpse token.
let bases = [], released = null;
function releaseAtReady() {
  bases = Array.from(game.actors).filter(a => ourCorpse(a));
  return released = releaseOrphanBases();
}

/**
 * item-piles-ready (its writes throw before, 100 ms after ready): settle what a GM page that went away
 * left behind: a body healed meanwhile, a conversion or a revival cut in the middle. Only what carries our
 * mark: an NPC prepared at 0 HP is not made lootable, nor a dead body whose pile the GM switched off.
 */
async function reconcile() {
  if (!isGMRunner()) return;
  await released;
  const tokens = Array.from(game.scenes).flatMap(s => Array.from(s.tokens)).filter(t => ourCorpse(t) && t.actor);
  const off = new Set(actorsOf(tokens.filter(t => isDead(t.actor) && !isPile(t))));
  for (const actor of new Set([...bases, ...actorsOf(tokens)])) if (!off.has(actor)) await sync(actor);
}

/* -------------------------------------------- */
/*  Lifecycle                                   */
/* -------------------------------------------- */

/** Registration order (golden/hooks.json): conversion, eye painting, migration, the GM HUD, the sheet guard, base release, settling at item-piles-ready, the filter check. */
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
  ctx.onReady(releaseAtReady, "corpse base release");
  reg.once("item-piles-ready", reconcile, { label: "corpse: settle at ready" });
  ctx.onReady(warnStaleFilter, "corpse: natural-weapon filter check");
}

/** Cancel the pending debounced syncs. */
export function uninstall() {
  for (const t of pending.values()) clearTimeout(t);
  pending.clear();
}

export const corpses = { sync, toCorpse, fromCorpse, isDead, revive, paintEye, paintAllEyes, migrateLegacyEyes };
