/**
 * Pentaryn AoE — the API manifest. PURE DATA: node imports it without a Foundry stub, describe()
 * reports it, and buildApi() refuses to load when it and the implementations drift apart.
 *
 * Every method published before the migration keeps its signature and return shape (`legacy:
 * true`, today's parameter names, every param `resolve: false`), so buildApi never resolves or
 * rewrites an argument. The new reads (finding -10) are plain JSON and never write.
 *
 * Who implements what: MANIFEST.rows in api.mjs; the FEATURE_ROWS tables are contributed by the
 * feature that owns the code (`install()` returns `{ rows, impl }`), so api.mjs never imports a
 * feature.
 */

import { CONTRACT, MODULE, NS, VERSION } from "./core.mjs";

const p = (name, type, extra = {}) => ({ name, type, resolve: false, ...extra });
const MESSAGE = p("messageOrId", "ChatMessage|id");
const MESSAGE_ID = p("messageId", "string", { doc: "the damage message's id" });
const SCENE = p("scene", "Scene", { optional: true });
const REGION = p("region", "RegionDocument|Region|id|uuid", { doc: "a wall spell's template region; an id is looked up on the viewed scene, then every scene" });
const legacy = (path, params, returns, doc, extra = {}) => ({ path, params, returns, gm: false, writes: false, legacy: true, doc, ...extra });

const WRITES_RESOLUTION = ["flags.pentaryn-aoe.resolution"];

export const MANIFEST = Object.freeze({
  module: MODULE,
  namespace: NS,
  version: VERSION,
  contract: CONTRACT,
  flagScope: MODULE,
  rows: [
    legacy("areasFor", [p("activityUuid", "string"), { ...SCENE, doc: "default: every scene" }], "RegionDocument[]",
      "Template regions created by one activity, on one scene or every scene; [] without an activity uuid."),
    legacy("spellAreas", [p("spell", "{ itemUuid?, activityUuid? }"), { ...SCENE, doc: "default: every scene" }], "RegionDocument[]",
      "Template regions placed by a spell (every activity of the item; the activity uuid is the fallback); [] with neither uuid."),
    legacy("handleFor", [p("region", "RegionDocument")], "TokenDocument|null",
      "A template region's handle token: the attached handle, else a token flagged with the region.", { nullWhen: "no handle, or the region has no scene" }),
    legacy("removeArea", [p("regions", "RegionDocument|id|Array"), { ...SCENE, doc: "default: canvas.scene (the viewing client's scene), for ids" }], "Promise<number>",
      "Delete template regions (their handles go by cascade). Skips non-templates, ones this user may not delete and ones already gone; returns how many went.",
      { writes: true, sideEffects: ["Region (deleted)", "Token (handle, deleted by cascade)"] }),
    legacy("cardEffects", [MESSAGE], "Promise<ActiveEffect[]>",
      "A usage card's applicable effects (enchantments dropped); [] for anything else."),
    legacy("setting", [p("key", "string")], "*",
      "A pentaryn-aoe setting's live value; the default when unregistered; undefined for an unknown key."),
    legacy("hookIds", [], "{ name, id }[]",
      "The hooks this module registered, in registration order."),
    {
      path: "resolution", params: [MESSAGE], returns: "object|null", gm: false, writes: false, since: "0.4.0",
      nullWhen: "no such message, or it has no resolution",
      doc: "A copy of a damage message's tray state (flags.pentaryn-aoe.resolution): rows, saves, multipliers, what was applied. GM data.",
    },
    {
      path: "latestResolution", params: [p("opts", "{ sceneId? }", { optional: true, doc: "sceneId: a scene id, or \"current\" for the viewing client's scene" })],
      returns: "{ messageId, resolution }|null", gm: false, writes: false, since: "0.4.0",
      nullWhen: "none of the last 60 messages carries a live (not superseded) resolution on that scene, or sceneId is \"current\" and this client views no scene (pass no sceneId for any scene)",
      doc: "The newest live tray among the last 60 chat messages, optionally on one scene.",
    },
    {
      path: "summary", params: [MESSAGE], returns: "{ item, ability, dc, onSave, region, superseded, applicable, rows[], careful, playerStatus }|null",
      gm: false, writes: false, since: "0.4.0", nullWhen: "no such message, or it has no resolution",
      doc: "A damage message's tray as plain data (core.summariseResolution): who is in the area, each save and multiplier, how many rows Apply would act on.",
    },
    {
      path: "isHandle", params: [p("tokenOrDoc", "Token|TokenDocument|Actor")], returns: "boolean", gm: false, writes: false, since: "0.4.0",
      doc: "Is this an area handle (a handle token or placeable, the handle actor, or a synthetic actor of a handle)? core.isHandleTarget.",
    },
    {
      path: "inspect", params: [{ name: "ref", kind: "any", type: "Token|TokenDocument|Actor|ChatMessage|uuid|id|exact actor name", resolve: false, doc: "never a substring" },
        p("opts", "{ sceneId?, as? }", { optional: true })],
      returns: "{ token?, actor?, isHandle, region, handleActor, careful } | { message, resolution, npcSave, effectsApplied }",
      gm: false, writes: false, since: "0.4.0", throws: ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      doc: "Read-only aoe state for a token, an actor or a chat message, plain JSON, depth ≤ 4. opts.as = a user ref answers with that user's view (the tray summary and Careful Spell are GM or owner only).",
    },
  ],
  flags: {
    writes: [
      "flags.pentaryn-aoe.handle", "flags.pentaryn-aoe.handleActor", "flags.pentaryn-aoe.region",
      "flags.pentaryn-aoe.resolution", "flags.pentaryn-aoe.claims", "flags.pentaryn-aoe.effectsApplied",
      "flags.pentaryn-aoe.damageMessage", "flags.pentaryn-aoe.careful", "flags.pentaryn-aoe.npcSave",
      "flags.pentaryn-aoe.lateTargets", "flags.pentaryn-aoe.areaTargets", "flags.pentaryn-aoe.recordedTargets",
      "flags.pentaryn-aoe.applied", "flags.pentaryn-aoe.appliedLog", "flags.pentaryn-aoe.picked",
      // B2: on the Wall documents a wall spell raises, and on its region once a section is broken
      "flags.pentaryn-aoe.regionId", "flags.pentaryn-aoe.panel", "flags.pentaryn-aoe.section",
      "flags.pentaryn-aoe.spell", "flags.pentaryn-aoe.clipsAreas",
      "flags.pentaryn-aoe.wallOriginal", "flags.pentaryn-aoe.wallBroken",
      "flags.dnd5e.lockSize", "flags.dnd5e.requestResult",
    ],
    // F0: an Empowered Spell card names the card it replaces (`from`); aoe reads nothing else of it.
    reads: ["flags.dnd5e.*", "flags.core.MeasuredTemplate", "flags.item-piles.data.enabled", "flags.pentaryn-riders.empowered"],
  },
  unlisted: [],
});

/** Rows a feature contributes with its implementations (install() returns { rows, impl }). */
export const FEATURE_ROWS = Object.freeze({
  areas: [
    legacy("sweep", [{ ...SCENE, doc: "default: canvas.scene" }], "Promise<{ orphansDeleted, ownershipFixed, handlesCreated, sizeLocked }>",
      "GM: repair one scene — delete orphan handles, size-lock old ones, give template regions shared ownership and a handle. All zeros for a player or no scene.",
      { gm: true, writes: true, sideEffects: ["Token (handle, created/deleted/updated)", "Region (ownership, attachment)"] }),
    legacy("ensureHandleActor", [], "Promise<Actor|null>",
      "The one shared 'Area handle' actor: found by flag (and repaired by a GM), else created by a GM; null for a player when there is none.",
      { writes: true, sideEffects: ["Actor (Area handle, created/updated)", "flags.pentaryn-aoe.handleActor"] }),
    legacy("createHandle", [p("region", "RegionDocument")], "Promise<TokenDocument|null>",
      "Create a template region's handle token and attach the region to it; null when it is not a template, already has a handle, is attached elsewhere, or another client won.",
      { writes: true, sideEffects: ["Token (handle)", "flags.pentaryn-aoe.handle", "flags.pentaryn-aoe.region", "Region attachment"] }),
  ],
  resolve: [
    legacy("resolve", [MESSAGE, p("opts", "{ regionId? }", { optional: true, doc: "regionId: another candidate area; null = the roller's targets (flags.pentaryn-aoe.recordedTargets once an area has been stamped over system.targets, else the card's)" })], "Promise<object|null>",
      "Active GM: build (or rebuild) the tray on a damage message from a save activity, roll the NPC saves and post the players' request card. Returns the resolution.",
      { gm: true, writes: true, nullWhen: "not the active GM, not a damage message, its activity has no save, or its tray is superseded or has an applied row (warning toast)", sideEffects: [...WRITES_RESOLUTION, "ChatMessage (NPC saves, request card)"] }),
    legacy("applyRows", [MESSAGE_ID, p("rowIds", "string[]|null", { optional: true, doc: "default: every applicable row" })], "Promise<object|null>",
      "GM: apply damage to the ticked, resolved, unapplied rows (safe to repeat). Returns the updated resolution.",
      { gm: true, writes: true, nullWhen: "not a GM, no resolution, or superseded (a warning toast)", sideEffects: [...WRITES_RESOLUTION, "Actor hp (applyDamage)", "Region (instantaneous area, deleted)"] }),
    legacy("rollNpcSaves", [MESSAGE_ID, p("opts", "{ rowIds?, force? }", { optional: true })], "Promise<object|null>",
      "Roll (or with force re-roll) the monsters' saves for a tray. Returns the updated resolution.",
      { gm: true, writes: true, nullWhen: "no resolution", sideEffects: [...WRITES_RESOLUTION, "ChatMessage (save rolls)"] }),
    legacy("rollForPlayer", [MESSAGE_ID, p("rowId", "string"), p("opts", "{ event? }", { optional: true })], "Promise<Roll[]|null>",
      "Roll a waiting player's save for them (the normal dialog), threaded under the usage card.",
      { gm: true, writes: true, nullWhen: "no such row or actor", sideEffects: ["ChatMessage (save roll)"] }),
    legacy("pingPlayers", [MESSAGE_ID], "Promise<ChatMessage|Notification|null>",
      "Whisper the owners of rows still waiting for a save; an info toast (returned) when nobody is.",
      { gm: true, writes: true, nullWhen: "no resolution", sideEffects: ["ChatMessage (whisper)"] }),
    legacy("setRow", [MESSAGE_ID, p("rowId", "string"), p("changes", "{ apply?, multiplier?, protected?, amount? }")], "Promise<object|null>",
      "GM edit of one unapplied row (tick, multiplier, Careful Spell protection, a typed total that replaces the rolled one for that row — null or the rolled total clears it; unprotected, a row gets back its own save, a monster row with none is rolled). Returns the updated resolution.",
      { gm: true, writes: true, nullWhen: "no resolution, a multiplier not in 0/0.25/0.5/1/2, or an amount that is not a number ≥ 0 (row unchanged, logged)", sideEffects: [...WRITES_RESOLUTION, "ChatMessage (save roll, unprotected monster row)"] }),
  ],
  apply: [
    {
      path: "applyRelay", params: [p("data", "{ messageId, requestId, rows: { uuid, multiplier, amount?, options? }[], landed?: { token, delta }[] }", { doc: "messageId: the damage or healing card; requestId: one id per Apply press, required (two GM tabs land it once; BAD_ARGS without one); rows: the target token uuids the sender does not own, each with the tray's multiplier, when typed the total to use instead of the rolled one, and the pill menu's ignore / downgrade choices as plain data; landed: the rows the sender's own client already applied, when the sender may not write the card (not its author): the GM writes them into the card's Applied-by entry, only for tokens the sender owns (rows may then be empty)" })],
      returns: "{ ok: true, applied: string[], claimed?: false } | { ok: false, code, reason }",
      gm: true, writes: true, query: true, relay: true, since: "0.6.0",
      sideEffects: ["Actor hp (applyDamage, on the active GM's client)", "flags.pentaryn-aoe.claims", "flags.pentaryn-aoe.appliedLog"],
      doc: "Part I relay: the active GM applies a damage or healing card's rows to tokens the sender does not own, with the sender's multiplier, typed total and ignore / downgrade choices. The sender must be the card's author or own its actor (REFUSED otherwise; the sender checks the same rule first and skips such rows silently); the damage is read from the card, never from the request. G2: also writes the press's `appliedLog` entry, named for the sender, with the rows it landed plus `landed` (a log-only request, rows empty, needs no author check: it applies nothing).",
    },
  ],
  effects: [
    legacy("selfApply", [MESSAGE, p("opts", "{ force? }", { optional: true, doc: "force: ignore the autoApplySelf / autoApplyTargets settings and the claim" })], "Promise<{ reason, actor, actors?, effects }|null>",
      "Put a usage card's one effect on the caster or (0.9.0, reason targeted) on the creatures it targeted when the card is meant for them; null when it is not, or it was already applied.",
      { writes: true, sideEffects: ["ActiveEffect (on the caster or the targeted actors)", "flags.pentaryn-aoe.effectsApplied", "flags.pentaryn-aoe.claims"] }),
    legacy("pendingFor", [MESSAGE, p("opts", "{ effects? }", { optional: true, doc: "effects: the card's effects, when the caller already fetched them (-14)" })], "Promise<string[]>",
      "Effect ids on a usage card nobody has applied yet ([] once one is applied, or for a card over an hour old)."),
  ],
  spellWalls: [
    {
      path: "wallsFor", params: [REGION], returns: "{ regionId, spell, blocks: { move, sight, areas }, walls: { id, panel, section, shape, c }[], broken: string[], repairable }|null",
      gm: false, writes: false, since: "0.8.0", nullWhen: "no such region, or it is not a wall spell that raises walls (Blade Barrier, Wind Wall, any other area)",
      doc: "B2: a wall spell's region — which spell, what its walls block, its Wall documents by panel and 10-ft section numbered as cast (as `broken` is; `shape`: the region's shape index now, what breakWallSection takes), the round-wall sections knocked out, and whether repairWall has anything to put back.",
    },
    {
      path: "breakWallSection", params: [REGION, p("panel", "number", { doc: "the region's shape index (a placed panel)" }), p("section", "number", { doc: "the 10-ft section along that panel (a round wall: the chord), from 0" })],
      returns: "Promise<{ regionId, broken, panels, destroyed }|null>", gm: true, writes: true, since: "0.8.0",
      nullWhen: "not a GM, not a wall spell, or no such panel or section",
      sideEffects: ["Region shapes (the panel cut) or flags.pentaryn-aoe.wallBroken", "flags.pentaryn-aoe.wallOriginal", "Wall (deleted by the sync)", "Region (deleted with its last section)"],
      doc: "B2: knock one section out of a wall, as the map's break control does: a line panel's shape is cut so the area shows the gap, a round wall's section is listed as broken; the active GM's sync then removes its Wall document. An info toast names the spell.",
    },
    {
      path: "repairWall", params: [REGION], returns: "Promise<{ regionId, panels }|null>", gm: true, writes: true, since: "0.8.0",
      nullWhen: "not a GM, not a wall spell, or nothing is broken (an info toast)",
      sideEffects: ["Region shapes", "flags.pentaryn-aoe.wallOriginal", "flags.pentaryn-aoe.wallBroken", "Wall (re-created by the sync)"],
      doc: "B2: put a broken wall back as it was before its first break, moved with its handle since (right-click a break control does the same).",
    },
    {
      path: "syncWalls", params: [{ ...SCENE, doc: "default: canvas.scene" }], returns: "Promise<{ regions, created, updated, deleted, orphans }>",
      gm: true, writes: true, since: "0.8.0",
      sideEffects: ["Wall (created/updated/deleted, flags.pentaryn-aoe.regionId)"],
      doc: "B2, active GM: repair one scene's spell walls — every wall spell's region gets the walls its panels call for (none with spellWalls off), walls whose region is gone are deleted. All zeros on any other client. Runs on canvasReady.",
    },
  ],
  escape: [
    legacy("activePlacement", [], "object|null",
      "The region placement following the mouse right now (core's placement context), or null."),
  ],
});
