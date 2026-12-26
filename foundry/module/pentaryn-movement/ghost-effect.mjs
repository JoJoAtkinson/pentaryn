/**
 * Pentaryn Movement — ghost in effect on this page: for which token, why or why not, and what it does to a drag and to the arrow keys.
 *
 * GLUE for ghost.mjs, which installs it.
 *
 *  - Ghost: Token#_getDragConstrainOptions and TokenLayer#_prepareKeyboardMovementUpdates are wrapped
 *    so a player's own token gets core's unconstrained-movement constrain options (ignoreWalls,
 *    ignoreCost; dnd5e's ignoreTokens) while ghost is in effect. The rules are in movement-core.
 *    An incorporeal token (a feat, or the GM's ghostInCombat flag) keeps ghosting through a fight
 *    (I1); the GM's side of that flag — the Token HUD toggle, the write, inspect — is ghost-combat.mjs.
 *  - The same drag wrap gives a helped drag outside a fight `ignoreTokens` (way/drag.mjs goesRound); ghost wins over it.
 */

import * as core from "./movement-core.mjs";
import { MODULE, VERSION } from "./movement-core.mjs";
import { SETTINGS, setting } from "./settings.mjs";
import { combatSummaries, exemptActor, exemptTokenIds, sceneIdOf, sceneOf } from "./combat-adapter.mjs";
import { wrapMethod } from "./lib/patch.mjs";

/** The ctx this feature was installed with (null when uninstalled). */
export let feature = null;
/** The module's kit logger (ctx.log); every line keeps the `pentaryn-movement | ` prefix. */
export let log = null;
/** ghost.mjs installs (ctx) or uninstalls (null); the log stays. */
export function use(ctx) {
  feature = ctx;
  if (ctx) log = ctx.log;
}

/* -------------------------------------------- */
/*  Reads                                       */
/* -------------------------------------------- */

export const policy = () => core.normalizePolicy(setting("ghostPolicy"));
export const wish = () => !!setting("ghost");

/**
 * Takes a scene id or a Scene document (rob-3); default: the viewed scene. null also means the
 * viewed scene, as it does for status({ sceneId: null }) (movement-edge-4).
 */
export function combatActive(scene) {
  return core.combatOnScene(combatSummaries(), sceneIdOf(scene ?? canvas?.scene?.id));
}

/**
 * The per-token hot paths (the drag and keyboard wraps, refreshToken, the layer sort) read the
 * settings and the combats through this cache instead of once per token (finding -19). It is
 * dropped BEFORE the refresh is queued by everything that can change it: the three settings'
 * onChange, the six combat hooks and canvasReady. isGM and ownership are read live per call.
 * The once-per-refresh paths (status, the toolbar, refresh itself) keep reading live; refresh
 * reads once and shares it across its rules.
 */
let ghostContext = null;
export function context() {
  return (ghostContext ??= core.buildGhostContext({
    policy: setting("ghostPolicy"), wish: setting("ghost"), ownedOnTop: setting("ownedOnTop"),
    combats: combatSummaries()
  }));
}
export function invalidate() {
  ghostContext = null;
}

/**
 * Ghost in effect for this token on this client? Takes a Token placeable (the drag and keyboard
 * wraps) or a TokenDocument (rob-2); anything else is false.
 */
export function ghostFor(token) {
  const doc = token?.document ?? (token?.documentName === "Token" ? token : null);
  if (!doc) return false;
  const ctx = context();
  const sceneId = doc.parent?.id;
  const isGM = game.user.isGM;
  const isOwner = !!doc.isOwner;
  // The incorporeal exception (I1) is read from the actor only when a fight here would otherwise
  // block ghost: a few item names and one flag, on the token's own actor — never a world scan.
  const blocked = core.fightBlocks(ctx.policy, !!sceneId && ctx.combatScenes.has(sceneId));
  const exempt = blocked && ctx.wish && isOwner && !isGM && exemptActor(doc.actor);
  return core.ghostForCtx(ctx, { isGM, isOwner, sceneId, exempt });
}

/** The Scene for a scene id: the viewed one when it matches, else the world's (null if unknown). */
function sceneFor(sceneId) {
  if (!sceneId) return null;
  return canvas?.scene?.id === sceneId ? canvas.scene : sceneOf(sceneId);
}

/** Every setting key with its scope, so a console reader never has to guess one (finding -23). */
const SETTING_SCOPES = Object.freeze(Object.fromEntries(SETTINGS.map(r => [r.key, r.scope])));

/**
 * Everything a console reader needs to see why ghost is or isn't on, for `opts.sceneId` (default:
 * the scene this client views). The first eight keys are the historic ones; sceneId, version and
 * the settings key map are appended after them. `opts` may also be a bare scene id or a Scene, and
 * `opts.sceneId` a Scene; the returned sceneId is always the id string (rob-3).
 */
export function status(opts = {}) {
  const scene = typeof opts === "string" || opts?.documentName === "Scene" ? opts : opts?.sceneId;
  const sceneId = scene == null ? (canvas?.scene?.id ?? null) : sceneIdOf(scene);
  // Not combatActive(sceneId): there null means the viewed scene, and a junk argument that
  // resolved to null here must answer no combat, not the viewed scene's (movement-edge-4).
  const combat = core.combatOnScene(combatSummaries(), sceneId);
  const p = policy();
  const combatExempt = core.fightBlocks(p, combat) && !game.user.isGM ? exemptTokenIds(sceneFor(sceneId)) : [];
  return {
    ...core.statusFrom({
      policy: p, combat, wish: wish(), isGM: game.user.isGM, exempt: combatExempt.length > 0,
      ownedOnTop: setting("ownedOnTop"), patched: { drag: dragPatched, keyboard: keyboardPatched }
    }),
    sceneId,
    version: VERSION,
    settings: SETTING_SCOPES,
    combatExempt,
  };
}

/* -------------------------------------------- */
/*  The movement hooks into core                */
/* -------------------------------------------- */

let dragPatched = false;
let keyboardPatched = false;
let dragHandle = null;
let keyboardHandle = null;

/** Wrap Token#_getDragConstrainOptions on the configured token class (dnd5e's Token5e). */
function patchDrag() {
  const proto = CONFIG.Token?.objectClass?.prototype;
  if (typeof proto?._getDragConstrainOptions !== "function") {
    log.warn("no Token#_getDragConstrainOptions; ghost drag disabled");
    return false;
  }
  dragHandle = wrapMethod(MODULE, {
    target: proto, name: "_getDragConstrainOptions", label: "Token#_getDragConstrainOptions",
    marker: "__pentarynMovement", adjustments: "movement-drag-constrain-ghost",
  }, function (wrapped, ...args) {
    const base = wrapped(...args);
    try { return ghostFor(this) ? core.constrainFor(base, true) : feature?.exposed?.goesRound?.(this) ? { ...base, ignoreTokens: true } : base; }
    catch (err) { log.warn("drag constrain skipped", err); return base; }
  });
  return true;
}

/** Wrap TokenLayer#_prepareKeyboardMovementUpdates: arrow keys ghost too. */
function patchKeyboard() {
  const proto = CONFIG.Canvas?.layers?.tokens?.layerClass?.prototype;
  if (typeof proto?._prepareKeyboardMovementUpdates !== "function") {
    log.warn("no TokenLayer#_prepareKeyboardMovementUpdates; ghost arrow keys disabled");
    return false;
  }
  keyboardHandle = wrapMethod(MODULE, {
    target: proto, name: "_prepareKeyboardMovementUpdates", label: "TokenLayer#_prepareKeyboardMovementUpdates",
    marker: "__pentarynMovement", adjustments: "movement-keyboard-constrain-ghost",
  }, function (wrapped, objects, ...rest) {
    const result = wrapped(objects, ...rest);
    try { core.ghostKeyboardMovement(result, objects, ghostFor); }
    catch (err) { log.warn("keyboard constrain skipped", err); }
    return result;
  });
  return true;
}

/** Token5e and TokenLayer5e are in CONFIG by `setup` (the system's init ran first). */
export function patchAll() {
  dragPatched = patchDrag();
  keyboardPatched = patchKeyboard();
}

/** Undo the two wraps. */
export function unpatch() {
  for (const h of [dragHandle, keyboardHandle]) h?.unwrap();
  dragHandle = keyboardHandle = null;
  dragPatched = keyboardPatched = false;
}
