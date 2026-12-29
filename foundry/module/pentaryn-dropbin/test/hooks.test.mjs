// The hook manifest (guide step 1.6): the load-time registrations, in today's order, pinned in
// golden/hooks.json (the post-ready sequence is pinned in glue.test as golden/hooks-after-ready.json).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pinJSON } from "./kit/harness.mjs";
import { dropbinWorld } from "./fixtures/world.mjs";

const F = await dropbinWorld();
await import("../dropbin.mjs");

test("load-time registrations equal golden/hooks.json", () => {
  pinJSON("hooks", F.hooks, import.meta.url);
  assert.deepEqual(F.hooks.map(h => `${h.kind}:${h.name}`), [
    // corpses
    "on:updateActor", "on:createActiveEffect", "on:deleteActiveEffect", "on:updateActiveEffect", "on:drawToken", "on:refreshToken",
    "on:canvasReady", "on:updateToken", "on:updateActor", "on:createItem", "on:updateItem", "on:deleteItem", "once:ready", "on:renderTokenHUD",
    "on:item-piles-preRenderActorSheet", "on:deleteToken", "on:deleteScene", "once:ready", "once:item-piles-ready", "once:ready",
    // deadmark (0.4.1): hp / Important, a new combatant, the ready sweep
    "on:updateActor", "on:createCombatant", "once:ready",
    // fade (0.4.0): the hot refresh, destroy, the rebuild triggers, the canvas's life
    "on:refreshToken", "on:destroyToken", "on:drawToken", "on:createToken", "on:updateToken", "on:deleteToken", "on:updateActor",
    "on:createActiveEffect", "on:deleteActiveEffect", "on:updateActiveEffect", "on:canvasReady", "on:canvasTearDown",
    // loot
    "on:renderItemPileInventoryApp", "on:item-piles-openInterface", "on:updateActor", "on:createItem", "on:updateItem", "on:deleteItem", "on:updateToken", "on:pentaryn-stash.changed",
    "on:dropActorSheetData", "on:dnd5e.dropItemSheetData", "on:item-piles-renderPileItem", "on:renderItemPileInventoryApp",
    // noloot (0.3.0): the item sheet control, a marked item arriving, the emptied pile kept
    "on:getHeaderControlsItemSheet5e", "on:createItem", "on:item-piles-preDeleteItemPile",
    // shop (0.7.0): the party market in a shop's window, a gift out of To sell
    "on:item-piles-openInterface", "on:item-piles-renderMerchantItem", "on:renderMerchantApp", "on:item-piles-preGiveItem", "on:pentaryn-stash.changed",
    // shim, entry, ledger, item piles
    "once:i18nInit", "once:init", "once:socketlib.ready", "once:ready", "once:ready", "on:renderActorDirectory", "on:renderJournalDirectory", "once:ready",
  ]);
});
