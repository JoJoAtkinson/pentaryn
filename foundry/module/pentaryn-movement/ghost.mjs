/**
 * Pentaryn Movement — the feature: owned-on-top and player ghost movement.
 *
 * GLUE, one feature. `install(reg, ctx)` registers every hook through the registry, in the order
 * the module has always registered them, and is called synchronously from the entry body (the
 * patches still apply at `setup`). `uninstall()` undoes the patches and clears session state;
 * the entry's `reg.offAll()` removes the hooks.
 *
 *  - Owned on top: a player's own tokens are lifted on that player's screen only, in the mesh sort
 *    (what is drawn on top) and the token layer's child order (what takes the click). The dead lie under everybody.
 *  - The dead are in nobody's way: they neither block nor slow (dnd5e's own creature rules).
 *  - Ghost: a player's own token goes through walls and creatures while it is in effect (ghost-effect.mjs).
 *
 * This file installs and answers changes, those of the GM's movement help switch (`assist`) too. Its parts: ghost-effect.mjs, ghost-rank.mjs, ghost-tools.mjs.
 */

import * as core from "./movement-core.mjs";
import { MODULE, NOTIFY_CLEARED } from "./movement-core.mjs";
import { combatSummaries } from "./combat-adapter.mjs";
import { combatActive, feature, ghostFor, invalidate, log, patchAll, status, unpatch, use } from "./ghost-effect.mjs";
import { dropLayerSort, installLayerSort, isDeadToken, onRefreshToken, reRank, refreshTokens, relift } from "./ghost-rank.mjs";
import { addTools, forgetControls, liveState, markBlocked, onPlayerToggle, rerenderControls } from "./ghost-tools.mjs";

/* -------------------------------------------- */
/*  Reacting to change                          */
/* -------------------------------------------- */

/**
 * Policy, combat, wish or scene changed: clear a stale wish, then redraw the button and the tokens
 * if what the button shows has changed.
 */
let clearedBy = null; // why this client last switched the player's ghost off ("combat" | "off")
let clearedScene = null; // the viewed scene a "combat" clear happened on (movement-edge-1)
async function refresh() {
  try {
    // One live read serves every rule below: nothing awaits between them (finding -19).
    const now = liveState();
    const reason = game.user.isGM ? null : core.wishToClear(now);
    if (reason) {
      ui.notifications.info(NOTIFY_CLEARED[reason], { localize: true });
      clearedBy = reason;
      clearedScene = reason === "combat" ? canvas?.scene?.id ?? null : null;
      await game.settings.set(MODULE, "ghost", false); // its onChange calls refresh again
      return;
    }
    if (now.wish) clearedBy = clearedScene = null;
    else if (!game.user.isGM) {
      // A fight clear asks about the scene it happened on, not the one now viewed (movement-edge-1).
      const combatActive = clearedBy === "combat" ? core.combatOnScene(combatSummaries(), clearedScene) : now.combatActive;
      const key = core.ghostBackKey({ cleared: clearedBy, ...now, combatActive });
      if (key) {
        ui.notifications.info(key, { localize: true });
        clearedBy = clearedScene = null;
      }
    }
    // Combat updates fire every turn; only a real change of state redraws anything.
    if (!rerenderControls(false, now)) return;
    canvas?.tokens?.recalculatePlannedMovementPaths?.();
    refreshTokens();
  } catch (err) {
    log.warn("refresh failed", err);
  }
}
const queueRefresh = foundry.utils.debounce(() => refresh(), 50);

/** The settings this feature reacts to, in registration order. */
const ON_SETTING = Object.freeze({
  ghostPolicy: () => { invalidate(); queueRefresh(); },
  ghost: () => { invalidate(); queueRefresh(); },
  ownedOnTop: () => { invalidate(); refreshTokens(); },
  // The drag help switch: the GM's button redraws, any drag in progress is planned again.
  assist: () => { rerenderControls(true); canvas?.tokens?.recalculatePlannedMovementPaths?.(); },
});

/**
 * A client setting written in another tab of this browser reaches this one only as a window
 * "storage" event (Foundry keeps client settings in localStorage; this tab's onChange never runs).
 * Run that key's handler here too, so the cached ghost context is not stale (movement-edge-3).
 * Nothing is written: the handler re-reads what localStorage already holds.
 */
const STORAGE_KEYS = new Map(["ghost", "ownedOnTop"].map(key => [`${MODULE}.${key}`, key]));
function onStorage(event) {
  const key = STORAGE_KEYS.get(event?.key);
  if (key) ON_SETTING[key]();
}

/* -------------------------------------------- */
/*  Install / uninstall                         */
/* -------------------------------------------- */

/** Every combat hook: updateCombatant too, since revealing a hidden combatant can start "combat on this scene". */
const COMBAT_HOOKS = ["createCombat", "updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant"];

/**
 * Register the hooks in the module's historic order. Handlers that had no try/catch of their own
 * stay unguarded (`guard: false`), so a throw still reaches Foundry's hook error handling as before.
 * `ctx.late` (a hot re-import after `ready`): `setup` has already fired, so patch now.
 */
export function install(reg, ctx) {
  use(ctx);
  for (const [key, fn] of Object.entries(ON_SETTING)) ctx.onSettingChange(key, fn);
  globalThis.window?.addEventListener?.("storage", onStorage);

  if (ctx.late) patchAll();
  else reg.once("setup", patchAll, { guard: false, label: "setup: wrap drag and keyboard" });

  reg.on("getSceneControlButtons", controls => {
    try { addTools(controls); } catch (err) { log.warn("toolbar skipped", err); }
  }, { guard: false, label: "getSceneControlButtons: ghost tools" });

  reg.on("renderSceneControls", (_app, element) => {
    try { markBlocked(element); }
    catch (err) { log.warnOnce("renderSceneControls", "renderSceneControls (further errors suppressed)", err); }
  }, { guard: false, label: "renderSceneControls: combat badge" });

  reg.on("drawTokenLayer", layer => installLayerSort(layer), { guard: false, label: "drawTokenLayer: owned-on-top sort" });
  reg.on("canvasReady", () => { invalidate(); installLayerSort(); queueRefresh(); }, { guard: false, label: "canvasReady: sort and refresh" });
  // hot: ghost context (settings and combats read once, see context())
  reg.on("refreshToken", (token, flags) => {
    try { onRefreshToken(token, flags); }
    catch (err) { log.warnOnce("refreshToken", "refreshToken (further errors suppressed)", err); }
  }, { guard: false, label: "refreshToken: lift and fade" });

  // Ownership changes who is lifted; it and our ghostInCombat flag change who fades, and whether a fight blocks the button.
  // A death or a revival (0.11: hit points or Important) re-ranks the actor's tokens on this scene too.
  reg.on("updateActor", (actor, changes) => {
    const flag = changes?.flags?.[MODULE] !== undefined, owner = "ownership" in (changes ?? {});
    if (flag || owner) queueRefresh();
    if (flag || owner || core.deathChange(changes)) reRank(actor);
  }, { guard: false, label: "updateActor: ownership, hit points or Important re-sort (0.11)" });
  reg.on("updateToken", (doc, changes) => {
    // An update of an unlinked token's actor arrives as updateActor; `delta` here is a Token update that carries it itself.
    if (changes?.delta?.flags?.[MODULE] !== undefined || "actorLink" in (changes ?? {}) || "actorId" in (changes ?? {})) queueRefresh();
    // A death or a revival (0.11) in that `delta`: its hit points, or a status effect.
    const delta = changes?.delta;
    if (delta && (core.deathChange(delta) || delta.effects !== undefined)) { relift(doc?.object); return; }
    if (!("sort" in (changes ?? {})) && !("elevation" in (changes ?? {}))) return;
    if (canvas?.tokens?.objects) canvas.tokens.objects.sortDirty = true;
  }, { guard: false, label: "updateToken: sort/elevation re-sort; an unlinked death" });
  // A status effect added or removed (the Dead status, 0.11) re-ranks its actor's tokens on this scene.
  const onEffect = effect => {
    const actor = effect?.parent;
    if (actor?.documentName !== "Actor" || !effect?.statuses?.size) return;
    reRank(actor);
  };
  reg.on("createActiveEffect", onEffect, { guard: false, label: "createActiveEffect: a status re-sorts its actor's tokens (0.11)" });
  reg.on("deleteActiveEffect", onEffect, { guard: false, label: "deleteActiveEffect: a status re-sorts its actor's tokens (0.11)" });

  for (const h of COMBAT_HOOKS) reg.on(h, () => { invalidate(); queueRefresh(); }, { guard: false, label: `${h}: refresh` });

  // An incorporeal token of this user's arriving or leaving the viewed scene mid-fight (dnd5e's
  // summon places a token and adds no combatant itself) changes whether the fight blocks the button.
  const onTokenHere = doc => { if (doc?.parent?.id && doc.parent.id === canvas?.scene?.id) queueRefresh(); };
  reg.on("createToken", onTokenHere, { label: "createToken: refresh (ghost in combat)" });
  reg.on("deleteToken", onTokenHere, { label: "deleteToken: refresh (ghost in combat)" });

  // A body is no creature: dnd5e's rules of whose space one may enter, and at what cost, leave it out.
  const drop = (_space, _token, _options, found) => { for (const t of found ?? []) if (isDeadToken(t)) found.delete(t); };
  reg.on("dnd5e.determineOccupiedGridSpaceBlocking", drop, { label: "dnd5e.determineOccupiedGridSpaceBlocking: the dead never block" });
  reg.on("dnd5e.determineOccupiedGridSpaceDifficult", drop, { label: "dnd5e.determineOccupiedGridSpaceDifficult: a body is no Difficult Terrain" });

  if (ctx.late) {
    installLayerSort();
    queueRefresh();
  }

  ctx.expose({
    status,
    ghostFor,
    combatActive,
    setGhost: on => onPlayerToggle(!!on),
  });
}

/** Undo the three patches and drop session state (hooks are removed by the entry's reg.offAll()). */
export function uninstall() {
  queueRefresh.cancel?.();
  invalidate();
  unpatch();
  dropLayerSort();
  forgetControls();
  clearedBy = clearedScene = null;
  if (feature) for (const key of Object.keys(ON_SETTING)) feature.onSettingChange(key, null);
  globalThis.window?.removeEventListener?.("storage", onStorage);
  use(null);
}
