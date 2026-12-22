/**
 * Loot all
 * ========
 *
 * Item Piles 3.3.4 has a native **Take All Items** button, but it only shows when item AND
 * currency sharing are both off on the pile. Ours have sharing on (so the Split buttons work),
 * which hid Take All everywhere. This adds a **Loot all** button to the loot window's footer, next
 * to the Split buttons, on every pile and container: corpses, eye hotspots and gear piles alike.
 *
 * Clicking it calls `game.itempiles.API.transferEverything(pile, character)`. Item Piles does the
 * rest on the GM's client (its item filters, the chat card, delete-when-empty), exactly as its own
 * Take All would. Item Piles has already checked range, lock and visibility before the window
 * opened; the button is also hidden on locked or closed containers and on merchants/vaults (those
 * use other windows and never get it).
 *
 * The character it loots into is, in order: the actor the window says "you're inspecting as"
 * (Item Piles' recipient, which follows its Change button), else the user's assigned character,
 * else the first character they own (an actor of Item Piles' character type, its ACTOR_CLASS_TYPE;
 * `character` without Item Piles). A player with none sees the button greyed out with
 * the reason in its tooltip. A GM with none does not see it.
 *
 * A row dragged from a pile onto a character sheet (0.5.0) is refused with a word on how to take it: Item
 * Piles puts the item's uuid on the drag and leaves the drop to the sheet, and dnd5e only copies what comes
 * from another actor. The player had the thing and the pile still did.
 *
 * With pentaryn-stash active (0.5.0) this button is never made: the same hooks put the stash's three
 * buttons there instead (stash-ui.mjs), for the same character.
 */

import { MODULE, lootAllState } from "./loot-core.mjs";
import { api as itemPilesApi, actorClassType, footerOf, isValidItemPile, itemOfUuid, isItemPileEmpty, getActorFlagData, transferEverything, storeOf, SELECTORS } from "./piles.mjs";
import { stashApi } from "./stash-adapter.mjs";
import { addStashButtons, forgetStashButtons, hasStashButtons, refreshStashButtons } from "./stash-ui.mjs";

const BTN = "pd-loot-all";
/** lootAllState's reasons → their full lang keys (literal, so the i18n gate proves each). */
const REASON_KEYS = Object.freeze({
  noCharacter: "PENTARYN_DROPBIN.lootAll.noCharacter",
  empty: "PENTARYN_DROPBIN.lootAll.empty",
});
/** Item Piles types that have the loot window; the others (merchant, vault) have their own. */
const LOOTED = ["pile", "container"];
const reasonText = reason => _loc(REASON_KEYS[reason]);
const warn = (label, err) => console.warn(`${MODULE} | loot all ${label}`, err);

function usable(actor) {
  return !!(actor && actor.isOwner && !isValidItemPile(actor));
}

function recipientFor(app) {
  const store = storeOf(app);
  for (const a of [store?.recipient, app?.recipient]) if (usable(a)) return a;
  const own = game.user.character;
  if (usable(own)) return own;
  if (game.user.isGM) return null;
  // Item Piles' character type (as the ledger's delete capture); "character" only without Item Piles.
  const type = actorClassType() ?? "character";
  return game.actors.find(a => a.type === type && usable(a)) ?? null;
}

function stateFor(app, footer) {
  const pile = app.actor;
  if (!pile || !itemPilesApi()) return { show: false };
  const pileData = getActorFlagData(pile) ?? {};
  const recipient = recipientFor(app);
  const nativeTakeAll = !!footer?.querySelector(`button:not(.${BTN}) ${SELECTORS.nativeTakeAllIcon}`);
  const state = lootAllState({ pileData, empty: isItemPileEmpty(pile), hasRecipient: !!recipient,
    isGM: game.user.isGM, nativeTakeAll });
  return { ...state, recipient };
}

/** Tracked buttons, so pile changes can grey or un-grey them while the window stays open. */
const live = new Set();

function paint(app, btn, footer) {
  const s = stateFor(app, footer);
  btn.hidden = !s.show;
  btn.disabled = !!s.disabled || btn.dataset.busy === "1";
  btn.dataset.tooltip = s.reason ? reasonText(s.reason) : _loc("PENTARYN_DROPBIN.lootAll.tip", { name: s.recipient?.name ?? "" });
}

function addButton(app) {
  try {
    if (!app?.actor || !itemPilesApi()) return false;
    const footer = footerOf(app);
    if (!footer) return false;
    if (stashApi()) return addStashButtons(app, () => recipientFor(app));
    let btn = footer.querySelector(`.${BTN}`);
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = BTN;
      btn.innerHTML = `<i class="fas fa-hand-holding"></i> ${_loc("PENTARYN_DROPBIN.lootAll.label")}`;
      btn.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); lootAll(app, btn); });
      // Next to the Split buttons: before Close Lid (containers) or Leave, whichever comes first.
      const anchor = [...footer.querySelectorAll(SELECTORS.footerButton)]
        .find(b => b.querySelector(SELECTORS.exitIcon));
      footer.insertBefore(btn, anchor ?? null);
      live.add({ app, btn });
    }
    paint(app, btn, footer);
    return true;
  } catch (err) {
    warn("install", err);
    return false;
  }
}

async function lootAll(app, btn) {
  const { show, disabled, reason, recipient } = stateFor(app, footerOf(app));
  if (!show) return;
  if (disabled || !recipient) {
    if (reason) ui.notifications.warn(reasonText(reason));
    return;
  }
  btn.dataset.busy = "1";
  btn.disabled = true;
  try {
    const store = storeOf(app);
    const opts = typeof store?.interactionId === "string" ? { interactionId: store.interactionId } : {};
    await transferEverything(app.actor, recipient, opts);
  } catch (err) {
    warn("transfer", err);
    ui.notifications.error(_loc("PENTARYN_DROPBIN.lootAll.failed"));
  } finally {
    delete btn.dataset.busy;
    if (btn.isConnected) paint(app, btn, footerOf(app));
  }
}

function refreshAll() {
  refreshStashButtons();
  for (const entry of live) {
    if (!entry.btn.isConnected) { live.delete(entry); continue; }
    try { paint(entry.app, entry.btn, footerOf(entry.app)); } catch (err) { warn("refresh", err); }
  }
}

let queued = 0;
function scheduleRefresh() {
  if ((!live.size && !hasStashButtons()) || queued) return;
  queued = setTimeout(() => { queued = 0; refreshAll(); }, 50);
}

/**
 * A player's drop on an actor's or a bag's sheet: false (nothing happens) for a thing out of a pile, a chest or a
 * shop, which would be doubled. The GM may copy; a drop onto the pile's own sheet is no taking.
 */
function refuseDrag(data, onto) {
  if (game.user.isGM || data?.type !== "Item") return;
  const pile = itemOfUuid(data.uuid)?.parent;
  if (pile?.documentName !== "Actor" || pile === onto || !isValidItemPile(pile)) return;
  const loot = LOOTED.includes(getActorFlagData(pile)?.type ?? "pile");
  ui.notifications.warn(loot && stashApi() ? _loc("PENTARYN_DROPBIN.drag.stash") : _loc("PENTARYN_DROPBIN.drag.window"));
  return false;
}

/** The Svelte footer may mount a frame after the render hook; retry briefly. */
function installSoon(app, tries = 20) {
  if (addButton(app) || tries <= 0) return;
  setTimeout(() => installSoon(app, tries - 1), 100);
}

const isInventoryApp = app => app?.constructor?.name === "ItemPileInventoryApp"
  || app?.options?.classes?.includes?.("item-pile-inventory");

/** The legacy API object; `loot.install(app)` adds the button to one open window. */
export const loot = { install: addButton, refreshAll, recipientFor };

/** Registration order (golden/hooks.json): the two window hooks, then the refresh triggers (the stash's last), then the two vetoes. */
export function install(reg, ctx) {
  ctx.expose({ loot });
  reg.on("renderItemPileInventoryApp", app => installSoon(app), { label: "loot: render" });
  // Belt and braces: Item Piles' own hook fires as the window is built, before it is in the DOM.
  reg.on("item-piles-openInterface", app => { if (isInventoryApp(app)) setTimeout(() => installSoon(app), 0); },
    { label: "loot: open" });
  for (const h of ["updateActor", "createItem", "updateItem", "deleteItem", "updateToken"]) {
    reg.on(h, scheduleRefresh, { label: `loot: ${h}` });
  }
  // walls, doors, fights, logins, pinning: whatever else can grey the party stash's buttons
  reg.on("pentaryn-stash.changed", scheduleRefresh, { label: "loot: stash changed" });
  reg.on("dropActorSheetData", (actor, _sheet, data) => refuseDrag(data, actor), { label: "loot: drag onto a sheet" });
  reg.on("dnd5e.dropItemSheetData", (item, _sheet, data) => refuseDrag(data, item?.parent), { label: "loot: drag into a bag" });
}

/** Forget tracked buttons and a queued refresh. */
export function uninstall() {
  live.clear();
  forgetStashButtons();
  clearTimeout(queued);
  queued = 0;
}
