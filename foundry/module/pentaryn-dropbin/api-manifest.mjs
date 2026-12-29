/**
 * Pentaryn Drop Bin — the API manifest. PURE DATA: node imports it without a Foundry stub,
 * describe() reports it, and buildApi() refuses to load when it and api.mjs drift apart.
 *
 * Every row published before the migration keeps its signature (`legacy: true`): `restore`
 * returns the Notification its refusal toasted or the created Item; `export`/`clear` return
 * false for a player. Every document param is `resolve: false` except noLoot's `ref`, which the kit resolves
 * as an Item (NOT_FOUND and AMBIGUOUS come back as fail()); `inspect(ref)` resolves its own ref (a Token or
 * an Actor, by document, UUID, id or exact name; several tokens of one name throw AMBIGUOUS — the bridge
 * relies on that code).
 */

import { CONTRACT, MODULE, NS, VERSION } from "./dropbin-core.mjs";

const TOKEN_DOC = { name: "tokenDoc", type: "TokenDocument", resolve: false };
const ACTOR = { name: "actor", type: "Actor", resolve: false };
const APP = { name: "app", type: "ItemPileInventoryApp", resolve: false, doc: "an open Item Piles loot window" };
const N = { name: "n", type: "number|string", doc: "the ledger number" };
const FORCE = { name: "opts", type: "{ force? }", optional: true, doc: "force: true creates it even when the thing is still, or again, somewhere" };

// What a corpse conversion writes (dropbin-EXT-2): sync runs either one, revive runs sync.
const CORPSE_FLAGS = ["flags.pentaryn-dropbin.corpse", "flags.pentaryn-dropbin.sight", "flags.pentaryn-dropbin.ownership", "flags.pentaryn-dropbin.dead"];
const TO_CORPSE_WRITES = ["Item Piles pile flags", "flags.item-piles.data.overrideItemFilters", ...CORPSE_FLAGS, "delta.ownership", "actor ownership (linked)", "sight.enabled", "ActiveEffect (Dead)", "flags.dnd5e.autoDowned", "flags.core.overlay"];
const FROM_CORPSE_WRITES = ["Item Piles pile flags", ...CORPSE_FLAGS, "delta.ownership", "actor ownership (linked)", "sight.enabled", "ActiveEffect (Lootable, removed)"];
const SYNC_WRITES = [...new Set([...TO_CORPSE_WRITES, ...FROM_CORPSE_WRITES])];

const legacyRow = (path, params, returns, doc, extra = {}) => ({ path, params, returns, gm: false, writes: false, legacy: true, doc, ...extra });

export const MANIFEST = Object.freeze({
  module: MODULE,
  namespace: NS,
  version: VERSION,
  contract: CONTRACT,
  flagScope: MODULE,
  rows: [
    legacyRow("corpses.sync", [ACTOR], "Promise<void>",
      "Active GM: turn each eligible token of the actor, on every scene, into a corpse pile (dead) or back (alive). No-op elsewhere; without Item Piles or given a non-Actor, one console warning and nothing done.",
      { gm: true, writes: true, sideEffects: SYNC_WRITES }),
    legacyRow("corpses.toCorpse", [TOKEN_DOC], "Promise<void>",
      "Make this token a lootable corpse pile now (players get OBSERVER on its delta, a linked token's on its base actor; sight off; Dead as the overlay). Already our corpse pile: only a lost OBSERVER map or sight-off is written again. The pile and the corpse flags are one write; a failed one leaves neither and rejects, and a refusal by Item Piles is one console warning; without Item Piles or given a non-TokenDocument, one console warning and nothing done. Does not ask whether it is dead, marked noLoot or a summon, nor keep two calls on one token apart: sync does.",
      { gm: true, writes: true, sideEffects: TO_CORPSE_WRITES }),
    legacyRow("corpses.fromCorpse", [TOKEN_DOC], "Promise<void>",
      "Turn a corpse we made back into a creature: revert the pile, give back its sight and pre-death delta ownership (a linked token: its base actor's). Without Item Piles or given a non-TokenDocument, one console warning and nothing done. Does not ask whether it is still dead, nor keep two calls on one token apart: sync does.",
      { gm: true, writes: true, sideEffects: FROM_CORPSE_WRITES }),
    legacyRow("corpses.isDead", [ACTOR], "boolean",
      "Dead by the shared rule (0.4.0): the Dead status, or an NPC not ticked Important at 0 HP or below with hp.max > 0. An Important NPC at 0 HP is dying, not dead; a PC is dead only with the status."),
    legacyRow("corpses.revive", [TOKEN_DOC], "Promise<void>",
      "The HUD's Revive: clear Dead, raise hp to 1, then sync (the pile reverts). Does not check its argument; without Item Piles it still clears Dead and raises hp.",
      { gm: true, writes: true, sideEffects: ["ActiveEffect (Dead)", "system.attributes.hp.value", ...FROM_CORPSE_WRITES] }),
    legacyRow("corpses.paintEye", [{ name: "token", type: "Token", resolve: false, doc: "the canvas placeable" }], "void",
      "Draw or hide the lootable eye on one token (this client only; no document)."),
    legacyRow("corpses.paintAllEyes", [], "void", "paintEye on every token of the viewed scene."),
    legacyRow("corpses.migrateLegacyEyes", [], "Promise<void>",
      "Active GM: remove the pre-overlay 'Lootable' effects and make Dead the overlay. Runs by itself at every ready.",
      { gm: true, writes: true, sideEffects: ["ActiveEffect (Lootable, removed)", "flags.core.overlay"] }),
    legacyRow("loot.install", [APP], "boolean", "Add (or repaint) the Loot all button in one open loot window, or with pentaryn-stash active its three buttons; false when it cannot."),
    legacyRow("loot.refreshAll", [], "void", "Repaint every tracked Loot all button, or the party stash's."),
    legacyRow("loot.recipientFor", [APP], "Actor | null",
      "Who Loot all, and the party stash's buttons, loot into: the window's recipient, else the user's character, else their first owned character (players)."),
    {
      path: "all", params: [], returns: "Entry[]", gm: false, writes: false, legacy: true,
      doc: "The whole ledger, oldest first. Each entry carries the item's complete source (large).",
    },
    {
      path: "list",
      params: [{ name: "n", type: "number", optional: true, doc: "default 20" },
        { name: "opts", type: "{ brief? }", optional: true, doc: "brief: true → {n, iso, reason, itemName, itemType, quantity, fromActorName, sceneName, pileUuid}, no item source" }],
      returns: "Entry[] | Brief[]", gm: false, writes: false, legacy: true,
      doc: "The last n entries, newest first. Pass {brief: true} for a compact listing (full entries carry the item source).",
    },
    {
      path: "get", params: [N], returns: "Entry | null", gm: false, writes: false, legacy: true,
      nullWhen: "no entry has that number",
      doc: "One entry by its ledger number.",
    },
    {
      path: "search", params: [{ name: "text", type: "string" }], returns: "Entry[]", gm: false, writes: false, legacy: true,
      doc: "Entries whose item name contains text, case-insensitive (oldest first).",
    },
    {
      path: "restore",
      params: [N, { name: "target", type: "Actor|TokenDocument|uuid|id|exact name", optional: true, resolve: false, doc: "default: the actor it left; a target that does not resolve is no-actor" }, FORCE],
      returns: "Promise<Item | Notification>", gm: true, writes: true, legacy: true,
      sideEffects: ["Item (created on the target actor)", "flags.pentaryn-dropbin.restored (Item)"],
      doc: "GM: recreate entry #n on the actor it left (or target) and toast; refused when it is still in its pile, on a character or restored before. A refusal returns the warn/error Notification it showed.",
    },
    {
      path: "export", params: [], returns: "Promise<boolean>", gm: true, writes: true, legacy: true,
      sideEffects: ["assets/drop-bin/drop-log.json"],
      doc: "GM: write the JSON mirror now and toast; false for a player or on failure.",
    },
    {
      path: "clear", params: [], returns: "Promise<boolean>", gm: true, writes: true, legacy: true,
      sideEffects: ["setting pentaryn-dropbin.log", "assets/drop-bin/drop-log.json"],
      doc: "GM: after a confirm dialog, empty the ledger and the mirror. The counter is kept: numbers are never reused.",
    },
    {
      path: "restoreResult",
      params: [N, { name: "target", type: "Actor|TokenDocument|uuid|id|exact name", optional: true, resolve: false, doc: "default: the actor it left; a target that does not resolve is no-actor" }, FORCE],
      returns: '{ ok: true, item, actor } | { ok: false, reason: "not-gm" | "no-entry" | "no-actor" | "not-created" } | { ok: false, reason: "already-there", where: { actor, item } }',
      gm: true, writes: true, since: "0.2.2",
      sideEffects: ["Item (created on the target actor)", "flags.pentaryn-dropbin.restored (Item)"],
      doc: "restore() without toasts: the created Item, or why not. Use this from scripts and the bridge.",
    },
    {
      path: "inspect",
      params: [{ name: "ref", kind: "token", type: "Token|TokenDocument|Actor|uuid|id|exact name", resolve: false,
        doc: "a token (by uuid, id or exact name; never a substring), or an Actor (its tokens on every scene, or opts.sceneId). By name, a token wins; several tokens of that name throw AMBIGUOUS, pass the token uuid/id or the actor" },
        { name: "opts", type: "{ sceneId? }", optional: true, doc: "sceneId: the one scene to look in (\"current\" = this client's canvas); default every scene" }],
      returns: "{ token, actor, dead, summoned, corpse, noLoot, pile, saved } | { actor, dead, summoned, noLoot, pile, corpses: [...] }",
      gm: false, writes: false, since: "0.2.2",
      throws: ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      doc: "Read-only, plain JSON: whether this token (or this actor's tokens) is a corpse we made, its saved sight and pre-death ownership, noLoot, whether dnd5e summoned it (never a corpse), and Item Piles' flag data.",
    },
    {
      path: "noLoot",
      params: [{ name: "ref", kind: "item", type: "Item|uuid|id|exact name",
        doc: "the Item: a document, its uuid (an actor's item: Actor.<id>.Item.<id>), or a world item's id or exact name" },
        { name: "opts", type: "{ on? }", optional: true, doc: "on: true marks, false unmarks; omitted flips" }],
      returns: '{ ok: true, uuid, noLoot, filterWritten } | { ok: false, code: "NOT_GM" | "BAD_ARGS" | "NOT_FOUND" | "AMBIGUOUS", reason }',
      gm: true, writes: true, since: "0.3.0",
      sideEffects: ["flags.pentaryn-dropbin.noLoot (Item)", "flags.item-piles.data.overrideItemFilters (a pile without that filter row: a chest, a corpse made before 0.3.0; also written by the active GM when a marked item arrives in one)"],
      doc: "GM: 'Never loot this' on an item — it stays on the actor but never shows in a pile (the pile menu and the item sheet header call this).",
    },
    {
      path: "selftest", params: [], returns: "{ ok, checks: [{ label, ok, detail }] }", gm: false, writes: false, since: "0.2.2",
      doc: "Live smoke checks after a sync.",
    },
  ],
  flags: {
    writes: ["flags.pentaryn-dropbin.corpse", "flags.pentaryn-dropbin.sight", "flags.pentaryn-dropbin.ownership",
      "flags.pentaryn-dropbin.dead", "flags.pentaryn-dropbin.noLoot", "flags.pentaryn-dropbin.restored (Item)", "flags.item-piles.data.lockedSound", "flags.item-piles.data.enabled",
      "flags.item-piles.data.overrideItemFilters", "flags.dnd5e.autoDowned (ActiveEffect)", "flags.core.overlay (ActiveEffect)"],
    reads: ["flags.pentaryn-dropbin.noLedger (Actor)", "flags.item-piles.data", "flags.dnd5e.summon", "flags.dnd5e.autoDowned (ActiveEffect)", "api:pentaryn-stash.canLoot", "api:pentaryn-stash.loot",
      ...["market", "canWish", "wish.add", "wish.set", "sell.set", "item", "open"].map(path => `api:pentaryn-stash.${path}`)],
  },
});
