/**
 * Pentaryn Drop Bin — the Item Piles adapter. The only file that touches `game.itempiles`.
 *
 * Item Piles is not a hard dependency (module.json requires socketlib only), so every read here is
 * optional: with Item Piles inactive the checks answer "not a pile" and the hooks are never named.
 * The writes (`turnTokensIntoItemPiles`, `revertTokensFromItemPiles`, `transferEverything`) are
 * only reached behind an `api()` check.
 *
 * `SELECTORS` names the loot window's DOM that Loot all reads.
 *
 * `storeOf(app)` reads Item Piles' private Svelte state (`app.svelte.appShell.$$.ctx`) to follow the
 * loot window's Change-recipient button; it fails soft (null) when that shape changes.
 */

import { htmlRoot } from "./lib/api.mjs";

const itempiles = () => globalThis.game?.itempiles;

/**
 * Item Piles' loot window (ItemPileInventoryApp) DOM, as Loot all finds it: the footer, its direct
 * buttons, the Close Lid (containers) / Leave icons Loot all sits before, and the native Take All
 * icon; and an item row (ListEntry.svelte), where the GM's "Never loot this" menu opens. Re-check
 * these against the window after an Item Piles update.
 */
export const SELECTORS = Object.freeze({
  footer: "footer.sheet-footer",
  footerButton: ":scope > button",
  exitIcon: "i.fa-box, i.fa-sign-out-alt",
  nativeTakeAllIcon: "i.fa-fist-raised",
  itemRow: ".item-piles-item-row",
});

/** The loot window's footer, or null while Svelte has not mounted it. */
export function footerOf(app) {
  const all = htmlRoot(app?.element)?.querySelectorAll(SELECTORS.footer) ?? [];
  return all[all.length - 1] ?? null;
}

/** A stamped item row: the selector its menu opens on (noloot.mjs). */
export const STAMPED_ROW = `${SELECTORS.itemRow}[data-pd-item-uuid]`;

/** Stamp an inventory row with the uuid of the item it shows. */
export function stampRow(element, item) {
  element.dataset.pdItemUuid = item.uuid;
}

/** The Item behind a stamped row, or behind something inside one; null when it is gone. */
export function itemOfRow(target) {
  return itemOfUuid((target?.closest?.(STAMPED_ROW) ?? target)?.dataset?.pdItemUuid);
}

/** The Item of a uuid, or null: not one, gone, or in a compendium. */
export function itemOfUuid(uuid) {
  if (!uuid || typeof uuid !== "string") return null;
  try {
    const doc = fromUuidSync(uuid);
    return doc?.documentName === "Item" ? doc : null;
  } catch {
    return null;
  }
}

/** `game.itempiles.API`, or undefined when Item Piles is not active. */
export const api = () => itempiles()?.API;

/** The hook Item Piles fires when an item is dropped onto the canvas as a pile, or undefined. */
export const dropHook = () => itempiles()?.hooks?.ITEM?.DROP;

/**
 * The hook Item Piles calls (on the client running the transfer) before `_transferItems` commits —
 * a drop onto an existing pile is one — or undefined.
 */
export const preTransferHook = () => itempiles()?.hooks?.ITEM?.PRE_TRANSFER;

/** The hook Item Piles calls on the giver's client when a gift ("Give to character") goes over, or undefined. */
export const giveHook = () => itempiles()?.hooks?.ITEM?.GIVE;

/** The world's `item-piles.itemFilters` rows as Item Piles reads them (its ITEM_FILTERS), or undefined. */
export const itemFilters = () => api()?.ITEM_FILTERS;

/** Is this actor (or token) a shop? false without Item Piles. */
export const isMerchant = doc => !!doc && api()?.isItemPileMerchant?.(doc) === true;

/** Those of these hook names the Item Piles that runs does not know; all of them without it. */
export function missingHooks(names) {
  const all = Object.values(itempiles()?.hooks ?? {}).flatMap(h => (typeof h === "string" ? [h] : Object.values(h)));
  return names.filter(name => !all.includes(name));
}

/** The actor type Item Piles treats as a character (its ACTOR_CLASS_TYPE), or undefined. */
export const actorClassType = () => api()?.ACTOR_CLASS_TYPE;

/** Item Piles' own pile test (its defaults applied); false without Item Piles. */
export const isValidItemPile = doc => !!api()?.isValidItemPile?.(doc);

/**
 * Whether a pile (the caller has asked that) has nothing left anybody could take; false without Item Piles.
 * Not Item Piles' own test, to which a stack of 0 is a thing. TWIN: isEmptied in pentaryn-stash/core/pile.mjs.
 */
export function isItemPileEmpty(doc) {
  const ip = api(), actor = doc.actor ?? doc;
  return !!ip && !ip.getActorItems(actor).some(i => (i.system?.quantity ?? 1) > 0) && !ip.getActorCurrencies(actor).length;
}

/** Item Piles' flag data for an actor with its defaults merged, or undefined. */
export const getActorFlagData = actor => api()?.getActorFlagData?.(actor);

/** Item Piles' Take All, run on the GM's client by Item Piles. */
export const transferEverything = (source, target, opts) => api().transferEverything(source, target, opts);

/** Turn token documents into piles. */
export const turnTokensIntoItemPiles = (docs, opts) => api().turnTokensIntoItemPiles(docs, opts);

/** Turn piles back into plain tokens. */
export const revertTokensFromItemPiles = docs => api().revertTokensFromItemPiles(docs);

/**
 * No recipient: Item Piles shows its editing window (quantities, Remove, Update) instead of Take. The
 * store knows best, it follows the Change button.
 */
export const isEditingWindow = app => !(storeOf(app) ?? app)?.recipient;

/** Item Piles' Svelte store for this loot window, if we can reach it: it tracks the Change button. */
export function storeOf(app) {
  try {
    const ctx = app?.svelte?.appShell?.$$?.ctx;
    if (!Array.isArray(ctx)) return null;
    return ctx.find(c => c && typeof c === "object" && typeof c.takeAll === "function" && "recipient" in c) ?? null;
  } catch {
    return null;
  }
}
