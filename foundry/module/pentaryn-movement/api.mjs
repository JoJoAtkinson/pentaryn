/**
 * Pentaryn Movement — the API: implementations for the manifest rows, and selftest().
 *
 * GLUE. Imports core, the adapter, settings and lib — never a feature file. What a feature gives
 * reaches this file through `ctx.exposed` (what every feature passed to `ctx.expose()` in install()).
 */

import * as core from "./movement-core.mjs";
import { HOOKS, MODULE, NS } from "./movement-core.mjs";
import { MANIFEST } from "./api-manifest.mjs";
import { SETTINGS, policyWrite, settingsSnapshot, unreadableSettings } from "./settings.mjs";
import { pinInputs, sceneOf } from "./combat-adapter.mjs";
import { buildApi, toPlain } from "./lib/api.mjs";
import { resolveRef } from "./lib/resolve.mjs";
import { patches } from "./lib/patch.mjs";
import { publishedOf } from "./lib/publish.mjs";

/**
 * GM: set the policy directly. A mode other than off is also what the GM button restores. Queued
 * behind any policy write already running on this client (movement-async-1).
 */
async function setPolicy(value) {
  if (!game.user.isGM) throw new Error("GM only");
  const p = core.normalizePolicy(value);
  return policyWrite(async () => {
    if (p !== "off") await game.settings.set(MODULE, "ghostPolicyLast", p);
    return game.settings.set(MODULE, "ghostPolicy", p);
  });
}

/**
 * Pins on a scene whose centre sits under a visible token; player-owned tokens first. Takes a Scene
 * or a scene id; an unknown id answers [] like no scene (rob-1).
 */
function pinsUnderTokens(scene = canvas?.scene) {
  const doc = sceneOf(scene);
  if (!doc) return [];
  const { notes, tokens } = pinInputs(doc);
  return core.pinsUnderTokens(notes, tokens);
}

function selftest(ctx) {
  const unreadable = unreadableSettings();
  const checks = [
    { label: "published as module.api", ok: game.modules.get(MODULE)?.api === ctx.api },
    { label: `game.pentaryn.${NS} is this API`, ok: game.pentaryn?.[NS] === ctx.api },
    { label: "settings readable", ok: unreadable.length === 0, detail: unreadable },
    ...["Token#_getDragConstrainOptions", "TokenLayer#_prepareKeyboardMovementUpdates", "Token#findMovementPath", "Token#_prepareDragLeftDropUpdates", "Token#_canDragLeftStart", "Token#_onUpdate",
      "Token#_updateDragDestination", "Token#_addDragWaypoint", "Token#_getShiftedPosition", "Token#_pasteObject", "Token._getDropActorPosition", "Region#teleportTokens", "Token#_onClickRight"]
      .map(name => ({ label: `${name} wrapped`, ok: patches().some(p => p.moduleId === MODULE && p.label.startsWith(name)) })),
    // Core methods the module leans on without wrapping them.
    ...Object.entries({
      "TokenDocument#_constrainTestPoints": CONFIG.Token.documentClass?.prototype._constrainTestPoints,
      "RegionBehaviorType#_getTerrainEffects": foundry.data?.regionBehaviors?.RegionBehaviorType?.prototype._getTerrainEffects,
      "polygonBackends.move#_testEdgeInclusion": CONFIG.Canvas.polygonBackends?.move?.prototype._testEdgeInclusion,
      "Token#_getVisionBlindedStates": CONFIG.Token.objectClass?.prototype._getVisionBlindedStates,
      "Token#_getVisionSourceData": CONFIG.Token.objectClass?.prototype._getVisionSourceData,
    }).map(([name, fn]) => ({ label: `${name} exists`, ok: typeof fn === "function" })),
    { label: "hooks registered", ok: ctx.reg.ids().length > 0, detail: ctx.reg.ids().length },
  ];
  return { ok: checks.every(c => c.ok), checks: checks.map(c => ({ detail: null, ...c })) };
}

/**
 * setGhost keeps its legacy shape, `setGhost(on: boolean)` (your own button), and since 0.2.0 also
 * takes a creature reference: `setGhost(ref, { combat })` is the GM's ghost-in-combat override for
 * it (I1). A string or an object is a reference; anything else is the boolean form.
 */
const isCreatureRef = on => typeof on === "string" || (on !== null && typeof on === "object");

/**
 * Build the frozen API. Throws (at ready, in node too) when manifest and implementations drift: an
 * accessor is handed on as it is, so one that no feature exposes is a missing implementation.
 */
export function buildApiFor(ctx) {
  const x = ctx.exposed;
  return buildApi(MANIFEST, {
    status: x.status,
    ghostFor: x.ghostFor,
    combatActive: x.combatActive,
    setGhost: (on, opts) => (isCreatureRef(on) ? x.setGhostInCombat(on, opts) : x.setGhost(on)),
    setPolicy,
    pinsUnderTokens,
    // `ref` is resolved by the kit per call (an Actor; a token gives its synthetic actor); reads throw coded.
    inspect: actor => toPlain(x.inspectActor(actor)),
    stop: x.walkStop,
    leaderOf: doc => x.leaderOf(doc)?.id ?? null,
    followersOf: (doc, opts) => x.followersOf(doc, opts).map(d => d.id),
    loose: (scene, tokens = []) => { const s = sceneOf(scene); return !!s && x.loose(s, tokens); },
    follow: async (doc, leader = null) => (await x.follow([doc], leader === null ? null : resolveRef(leader, "token", { sceneId: doc.parent.id }))).length > 0,
    fileWrongMove: x.fileWrongMove,
    // (Only the order itself comes from outside.)
    command: x.command && function command(opts) { return x.command(opts); },
    plan: x.plan,
    moveMenu: x.moveMenu,
    keepsSelection: x.keepsSelection,
    answer: x.answer,
    setMode: x.setMode,
    selftest: () => selftest(ctx),
    core,
  }, {
    members: {
      settings: () => settingsSnapshot(),
      trace: () => ctx.log.traces(),
      uninstall: () => ctx.uninstall(),
    },
    extras: () => ({
      settings: SETTINGS,
      events: HOOKS,
      hooks: ctx.reg.ids(),
      patches: patches().filter(p => p.moduleId === MODULE),
      published: publishedOf(NS),
    }),
  });
}
