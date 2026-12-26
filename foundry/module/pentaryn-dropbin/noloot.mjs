/**
 * Never loot this (A2)
 * ====================
 *
 * Some monster "weapons" are attacks in weapon clothing: the Unbound Ancient's Dread Blade is a
 * `weapon / martialM` with weight 0 and price 0 (a Monster Manual copy), so the natural-weapon filter
 * cannot catch it and a dead ancient offered its blade as loot. The GM marks such an item once, and it
 * stays on the actor but never shows in the corpse's loot window:
 *
 *   - **Primary surface: the pile inventory.** On a loot window the GM right-clicks an item row and
 *     picks *Never loot this*. The row vanishes for everyone at once (a class on it, loot.mjs: Item Piles
 *     does not filter an open window again); players never see the menu.
 *   - **The item sheet header.** *Never loot this*, or *Lootable again* on a marked item, in the sheet's
 *     header controls (the ⋯ menu): the way back, since a marked item has no row left to click, and for
 *     marking a creature's gear before it dies, or a world item every copy inherits from.
 *   - **The API:** `game.pentaryn.dropbin.noLoot(item, { on })`.
 *
 * What is written: `flags.pentaryn-dropbin.noLoot = true` on the Item (deleted when unmarked). How it
 * hides: every corpse pile carries the world's item filters plus a row on that flag as its Item Piles
 * `overrideItemFilters` (corpses.mjs), so Item Piles itself filters the item out of the window, out of
 * Loot all and out of "is the pile empty" (the eye). A chest, any other pile that is not a corpse of
 * ours, and a corpse made before 0.3.0 have no such row; it is written on that pile when it is missing
 * (after the pile's own rows, when it has some): when an item there is marked, and by the active GM's
 * client when an item marked before arrives there.
 *
 * A pile that goes when it is empty stays while a marked item lies in it (Item Piles' own deletion only: a
 * GM's Delete key does not ask).
 *
 * Nothing else changes on the player's screen: no prompt, no toast, no mode. The loot window's rows and
 * their menu are loot.mjs's, which puts this file's entry in the GM's.
 */

import { MODULE, LOOTABLE_TYPES, isNoLootItem, pileDocOf, pileFlags, isActiveGMSelf, isPileFlagged, hasNoLootFilter, corpseItemFilters } from "./dropbin-core.mjs";
import { actorClassType, itemFilters, itemOfRow as itemOf } from "./piles.mjs";
import { ok, fail } from "./lib/errors.mjs";

/** The module log; set by install. */
let log = null;

const KEYS = Object.freeze({ never: "PENTARYN_DROPBIN.noLoot.never", again: "PENTARYN_DROPBIN.noLoot.again" });
const ICONS = Object.freeze({ never: "fa-solid fa-ban", again: "fa-solid fa-hand-holding" });
const del = () => new foundry.data.operators.ForcedDeletion();

/**
 * A pile or container lacking the noLoot filter row (a chest, a corpse made before 0.3.0): write its
 * filters now, or the item the GM marked would still be there to take. Returns whether it wrote.
 */
async function ensureNoLootFilter(actor) {
  const doc = pileDocOf(actor);
  if (!doc || !isPileFlagged(doc)) return false;
  const { type = "pile", overrideItemFilters: own } = pileFlags(doc);
  if (!LOOTABLE_TYPES.has(type) || hasNoLootFilter(own)) return false;
  await doc.update({ "flags.item-piles.data.overrideItemFilters": corpseItemFilters(Array.isArray(own) ? own : itemFilters()) });
  return true;
}

/**
 * GM: mark (`on: true`), unmark (`on: false`) or flip (no `on`) an Item. Resolves `ok({ uuid, noLoot,
 * filterWritten })`, or `fail(NOT_GM | BAD_ARGS)`. A no-change call writes nothing.
 */
async function set(item, { on } = {}) {
  if (!game.user.isGM) return fail("NOT_GM", "only the GM marks what is loot");
  if (item?.documentName !== "Item") return fail("BAD_ARGS", `expected an Item, got ${item?.documentName ?? typeof item}`);
  const want = on === undefined ? !isNoLootItem(item) : !!on;
  if (want !== isNoLootItem(item)) await item.update({ [`flags.${MODULE}.noLoot`]: want ? true : del() });
  const filterWritten = want && await ensureNoLootFilter(item.parent?.documentName === "Actor" ? item.parent : null);
  log.info("noLoot", { uuid: item.uuid, noLoot: want, by: game.user.id });
  return ok({ uuid: item.uuid, noLoot: want, filterWritten });
}

/** createItem: an item marked before (a world item, a monster's weapon) put into a pile without the row. */
function onArrival(item) {
  if (!isActiveGMSelf(game.users) || !isNoLootItem(item) || item.parent?.documentName !== "Actor") return;
  ensureNoLootFilter(item.parent).catch(err => log.warn("noLoot filter failed", err));
}

/**
 * item-piles-preDeleteItemPile (the token's placeable): a pile left with only marked items counts as emptied,
 * and Item Piles would delete it with them. False keeps it.
 */
function keepPile(target) {
  if ((target?.document ?? target)?.actor?.items?.some(isNoLootItem)) return false;
}

/** A click handler's flip: the result is logged, never an unhandled rejection. */
function flip(item) {
  Promise.resolve(set(item)).then(
    r => { if (!r.ok) log.warn(`noLoot refused: ${r.code} ${r.reason}`); },
    err => log.warn("noLoot failed", err),
  );
}

/* -------------------------------------------- */
/*  The loot window's row menu                   */
/* -------------------------------------------- */

/** The GM's entry on a row; loot.mjs opens the menu. */
function menuEntries() {
  return [{
    label: _loc(KEYS.never), icon: ICONS.never,
    visible: target => { const item = itemOf(target); return !!item && !isNoLootItem(item); },
    onClick: (_event, target) => { const item = itemOf(target); if (item) flip(item); },
  }];
}

/* -------------------------------------------- */
/*  The item sheet header                        */
/* -------------------------------------------- */

/**
 * getHeaderControlsItemSheet5e (app, controls): the GM's control on every item that could end up on a
 * corpse: an NPC's, or a world item (its copies inherit the flag). A character's gear gets none.
 */
function headerControl(app, controls) {
  const item = app?.document;
  if (!game.user.isGM || item?.documentName !== "Item" || !Array.isArray(controls)) return;
  const parent = item.parent;
  if (parent?.documentName === "Actor" && parent.type === (actorClassType() ?? "character")) return;
  const key = isNoLootItem(item) ? "again" : "never";
  controls.push({ action: "pdNoLoot", icon: ICONS[key], label: KEYS[key], visible: true, onClick: () => flip(item) });
}

/* -------------------------------------------- */
/*  Lifecycle                                   */
/* -------------------------------------------- */

/** Registration order (golden/hooks.json): the item sheet control, the arrival, the veto. */
export function install(reg, ctx) {
  log = ctx.log;
  ctx.expose({ noLoot: { set, menuEntries } });
  reg.on("getHeaderControlsItemSheet5e", headerControl, { label: "noLoot: item sheet" });
  reg.on("createItem", onArrival, { label: "noLoot: arrival" });
  reg.on("item-piles-preDeleteItemPile", keepPile, { label: "noLoot: keep the pile" });
}

/** Nothing kept: the hooks go with the registry. */
export function uninstall() {}
