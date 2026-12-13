/**
 * The fade under the living (0.4.0, plan dead-creatures-2026-12 §3.3.6, D5)
 * =========================================================================
 *
 * A body's Dead overlay and its loot eye live in the body's own Token placeable (its `effects`
 * container and the eye sprite corpses.mjs adds), and every Token placeable paints above every
 * token mesh. So a living creature standing on a body had the skull and the eye drawn over its art,
 * whatever the mesh order. While the drawn centre of a visible, living token on the same level is
 * inside a body's footprint, the body's `effects` container and its eye drop to FADE_ALPHA (20 %);
 * when it steps off they come back to full. Client-only: nothing is written, every client judges
 * what it sees (a player's hidden GM token never fades anything).
 *
 * "Dead" is `isDeadActor` (dropbin-core.mjs): the Dead status, or an unimportant NPC at 0 HP. That is
 * every body, ours or not (a noLoot NPC dnd5e marked Dead fades too). "Living" is any other token with
 * an actor that is not an Item Piles pile (a chest or a dropped pile is not a creature) and not a drag
 * preview.
 *
 * Perf (blueprint §5.5): refreshToken fires every frame a token animates. The hot handler walks only
 * `state.bodies`, the viewed scene's dead placeables with their footprints, rebuilt off the hot path
 * (debounced) when a token is drawn, created, updated or deleted, an actor's hp / Important changes,
 * or an ActiveEffect comes or goes. Per frame it compares each body's set of standers with the moving
 * token's position and repaints only a body the token entered or left: no Item Piles query, no world
 * iteration, no allocation unless membership changes.
 */

import { MODULE, EYE_KEY, isDeadActor, isPileFlagged, footprintHolds, fadeAlpha } from "./dropbin-core.mjs";

const REBUILD_MS = 50;

/** `bodies`: the viewed scene's dead Token placeables, each with `_pdRect` (its footprint) and `_pdOn` (living tokens on it). */
const state = { bodies: [], timer: null };

const defeatedId = () => globalThis.CONFIG?.specialStatusEffects?.DEFEATED ?? "dead";

/** A dead token on the canvas (not a drag preview). */
const isBody = token => !!token?.document && !token.destroyed && !token.isPreview && isDeadActor(token.document.actor, defeatedId());

/** A token that fades a body it stands on: visible to this client, with an actor, not a pile, not dead. */
function stands(token) {
  const doc = token?.document;
  if (!doc || token.destroyed || token.isPreview || !token.visible) return false;
  const actor = doc.actor;
  if (!actor || isPileFlagged(doc) || isPileFlagged(actor)) return false;
  return !isDeadActor(actor, defeatedId());
}

/** The token's drawn centre: its mesh sits there (core `_refreshPosition`), else the document's. */
const centreOf = token => token.mesh?.position ?? token.center ?? null;

/** A body's footprint from its document (top-left and pixel size), written into `rect` when given. */
function footprint(body, rect = {}) {
  const doc = body.document;
  const { width, height } = doc.getSize();
  rect.x = doc.x; rect.y = doc.y; rect.w = width; rect.h = height;
  return rect;
}

/** Whether `token` stands on `body`: same level, its drawn centre inside the body's footprint. */
function standsOn(token, body) {
  if (token.document.level !== body.document.level) return false;
  const c = centreOf(token);
  return !!c && footprintHolds(body._pdRect, c.x, c.y);
}

/** Paint a body's overlay and eye at its fade (every call: a redrawn eye or effects container is caught up). */
function apply(body) {
  if (body.destroyed) return;
  const faded = (body._pdOn?.size ?? 0) > 0;
  body._pdFaded = faded;
  const a = fadeAlpha(faded);
  if (body.effects) body.effects.alpha = a;
  const eye = body[EYE_KEY];
  if (eye && !eye.destroyed) eye.alpha = a;
}

/** A token that stopped being a body (revived, gone off the list): full alpha again, no state left. */
function release(body) {
  body._pdOn = null;
  body._pdRect = null;
  body._pdBody = false;
  apply(body);
}

/** Recompute the body list and who stands on each, from the viewed scene's placeables. Not hot. */
function rebuild() {
  clearTimeout(state.timer);
  state.timer = null;
  const placeables = globalThis.canvas?.ready ? (canvas.tokens?.placeables ?? []) : [];
  const bodies = placeables.filter(isBody);
  const isNow = new Set(bodies);
  for (const old of state.bodies) if (!isNow.has(old)) release(old);
  const living = placeables.filter(t => !isNow.has(t) && stands(t));
  for (const body of bodies) {
    body._pdBody = true;
    body._pdRect = footprint(body, body._pdRect ?? {});
    body._pdOn = new Set(living.filter(t => standsOn(t, body)));
    apply(body);
  }
  state.bodies = bodies;
}

/** Rebuild once things settle: several hooks fire for one death or one move. */
function schedule() {
  clearTimeout(state.timer);
  state.timer = setTimeout(rebuild, REBUILD_MS);
}

/**
 * refreshToken, every frame a token animates. A living token that moved, changed size or visibility
 * joins or leaves each body's stander set; only a body whose set changed is repainted. A body's own
 * move or resize reschedules the rebuild (its footprint changed).
 */
function onRefresh(token, flags) {
  // hot: state.bodies (rebuilt off the hot path by schedule/rebuild); no world iteration, no Item Piles query
  const bodies = state.bodies;
  if (!bodies.length || !flags || !(flags.refreshPosition || flags.refreshVisibility || flags.refreshSize)) return;
  if (token?._pdBody) {
    if (flags.refreshPosition || flags.refreshSize) schedule();
    return;
  }
  const on = stands(token);
  for (let i = 0; i < bodies.length; i++) {
    const body = bodies[i];
    const set = body._pdOn;
    if (!set || body.destroyed) continue;
    const inside = on && standsOn(token, body);
    if (inside === set.has(token)) continue;
    if (inside) set.add(token); else set.delete(token);
    apply(body);
  }
}

/** A destroyed token leaves every body it stood on; a destroyed body leaves the list. */
function onDestroy(token) {
  if (!state.bodies.length) return;
  if (token?._pdBody) { state.bodies = state.bodies.filter(b => b !== token); return; }
  for (const body of state.bodies) if (body._pdOn?.delete(token)) apply(body);
}

/** Forget the scene being torn down. */
function onTearDown() {
  clearTimeout(state.timer);
  state.timer = null;
  state.bodies = [];
}

const onScene = doc => !!globalThis.canvas?.ready && doc?.parent === canvas.scene;

/** Whether the actor has a token on the viewed scene (an actor elsewhere cannot change what this canvas draws). */
function here(actor) {
  if (!globalThis.canvas?.ready || !actor) return false;
  if (actor.isToken) return actor.token?.parent === canvas.scene;
  return (actor.getActiveTokens?.(false, true)?.length ?? 0) > 0;
}

/** Hp or Important changed: who is dead may have changed (an unlinked token's also arrives as updateToken). */
function onActor(actor, changes) {
  const has = path => foundry.utils.hasProperty(changes ?? {}, path);
  if ((has("system.attributes.hp") || has("system.traits.important")) && here(actor)) schedule();
}

/** A status came or went (Dead is an ActiveEffect). */
function onEffect(effect) {
  const actor = effect?.parent;
  if (actor instanceof Actor && here(actor)) schedule();
}

/** Registration order (golden/hooks.json): the hot refresh, destroy, the rebuild triggers, the scene's life. */
export function install(reg) {
  const on = (name, fn, label) => reg.on(name, fn, { label });
  on("refreshToken", onRefresh, "fade: refresh");      // hot: walks state.bodies only
  on("destroyToken", onDestroy, "fade: destroy");
  on("drawToken", () => schedule(), "fade: draw");     // hot: a debounced reschedule, nothing else
  for (const h of ["createToken", "updateToken", "deleteToken"]) on(h, doc => { if (onScene(doc)) schedule(); }, `fade: ${h}`);
  on("updateActor", onActor, "fade: actor");
  for (const h of ["createActiveEffect", "deleteActiveEffect", "updateActiveEffect"]) on(h, onEffect, `fade: ${h}`);
  on("canvasReady", rebuild, "fade: canvas");
  on("canvasTearDown", onTearDown, "fade: teardown");
}

/** Cancel the pending rebuild and give every body its full alpha back. */
export function uninstall() {
  clearTimeout(state.timer);
  state.timer = null;
  for (const body of state.bodies) {
    try { release(body); } catch (err) { console.warn(`${MODULE} | fade: could not restore ${body?.name}`, err); }
  }
  state.bodies = [];
}

/** For the tests and the console: the rebuild now, and the bodies this client tracks. */
export const fade = { rebuild, bodies: () => state.bodies.slice() };
