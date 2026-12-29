/**
 * Shops: the party buys together
 * ==============================
 *
 * With pentaryn-stash active, a player sees an Item Piles merchant's goods and prices without Buy and Sell, and a
 * **Wish** button on every row: pressed, the thing is on the party's list (Alt+S, tab Market), where all of it is bought
 * at once. Joe's own window is unchanged; that is how he does a private deal.
 *
 * How: the window is built without a buyer, and Item Piles then draws no Buy and no Sell (tried on 3.3.4:
 * context/plans/party-market-2026-12/trial.md). A hero dropped on the window would become the buyer after all and bring
 * both back, so that drop is stopped. Nothing here asks how far away anybody is; the stash says what can be wished for.
 *
 * And a gift ("Give to character") takes the thing out of To sell first: it is handed over from a copy made before the
 * receiver says yes, so sold in between it would be there twice.
 */

import { isMerchant, itemOfRow, itemOfUuid, missingHooks, stampRow } from "./piles.mjs";
import { shopApi } from "./stash-adapter.mjs";

const BAR = "pd-shop-bar", POWER = "pd-shop-power", WISH = "pd-shop-wish", WISHED = "pd-shop-wished", ASK = "pd-shop-ask";
/** Item Piles' own places: the shop's name on top, the end of a row, where Buy would be, and the tabs. */
const TOP = ".merchant-top-bar", ROW_END = ".sidebar-buttons", TABS = ".item[data-tab]";
/** What a `pentaryn-stash.changed` has to be about; somebody walking changes nothing in a shop. */
const KINDS = new Set(["items", "load", "party", "market"]);

/** Item Piles 3.3.4's hooks this file stands on; `selftest()` names a missing one. */
export const SHOP_HOOKS = Object.freeze({
  /** `(app, merchant, recipient, options, dialogData)`, before the window is built; for chests and vaults too. */
  open: "item-piles-openInterface",
  /** `(row, item)`: about three times a row on opening and again on every change. */
  row: "item-piles-renderMerchantItem",
  /** `(app, html, data)`: `app.elementTarget` is the window. */
  drawn: "renderMerchantApp",
  /** `(sourceActor, targetActor, itemData, userId)`: a gift takes the item out of To sell. */
  gift: "item-piles-preGiveItem",
});

/** Every word this file puts in a shop window. */
export const shopLabels = () => ({
  wish: _loc("PENTARYN_DROPBIN.shop.wish"), wishTip: _loc("PENTARYN_DROPBIN.shop.wishTip"),
  wished: _loc("PENTARYN_DROPBIN.shop.wished"), wishedTip: _loc("PENTARYN_DROPBIN.shop.wishedTip"),
  power: gold => _loc("PENTARYN_DROPBIN.shop.power", { gold }), openList: _loc("PENTARYN_DROPBIN.shop.openList"),
  goods: _loc("PENTARYN_DROPBIN.shop.goods"), services: _loc("PENTARYN_DROPBIN.shop.services"),
  pressWish: _loc("PENTARYN_DROPBIN.shop.pressWish"), failed: _loc("PENTARYN_DROPBIN.shop.failed"),
});

/** The windows of shops open now. */
const open = new Set();
/** Buttons with a request on its way: one press, one wish. */
const busy = new WeakSet();
let queued = 0;

const GOLD = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

/** Is this a shop the party buys from together, on this client? */
const shared = shop => !game.user.isGM && !!shopApi() && isMerchant(shop);

/** item-piles-openInterface, before the window is built. */
function noBuyer(app, shop) {
  if (shared(shop)) app.recipient = app.options.svelte.props.recipient = false;
}

/** A drop on the window, before Item Piles has it; only a hero's own is stopped. */
function stopHero(event) {
  if (!/"type"\s*:\s*"Actor"/.test(event.dataTransfer.getData("text/plain"))) return;
  event.preventDefault();
  event.stopPropagation();
}

function button(className, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = className;
  btn.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); void onClick(btn); });
  return btn;
}

/** Item Piles' own words on the tabs, "Buy Items" and "Buy Services": there is no Buy here. The text alone is changed, its node stays Item Piles'. */
function nameTabs(root, { goods, services }) {
  const names = { [_loc("ITEM-PILES.Merchant.BuyItems")]: goods, [_loc("ITEM-PILES.Merchant.BuyServices")]: services };
  for (const tab of root.querySelectorAll(TABS)) for (const node of tab.childNodes) if (node.nodeType === 3 && names[node.data.trim()]) node.data = names[node.data.trim()];
}

/** renderMerchantApp, also when the window is only brought to the front. */
function dress(app) {
  const root = app.elementTarget;
  if (!root || !shared(app.merchant)) return;
  if (!open.has(root)) root.addEventListener("drop", stopHero, { capture: true });
  open.add(root);
  if (!root.querySelector(`.${BAR}`)) {
    const bar = document.createElement("div"), power = document.createElement("span");
    bar.className = BAR;
    power.className = POWER;
    const list = button("pd-shop-list", () => shopApi()?.open({ tab: "market" }));
    list.textContent = shopLabels().openList;
    bar.append(power, list);
    root.querySelector(TOP)?.after(bar);
  }
  paintSoon();
}

/** item-piles-renderMerchantItem: Wish at the end of the row, unseen until it is painted. */
function addWish(row, item) {
  if (!shared(item?.parent)) return;
  stampRow(row, item);
  if (!row.querySelector(`.${WISH}`)) {
    const btn = button(WISH, press);
    btn.hidden = true;
    row.querySelector(ROW_END)?.append(btn);
  }
  paintSoon();
}

/** Once for a whole window: its rows are drawn one by one, some of them three times. */
function paintSoon() {
  if (!queued) queued = setTimeout(() => { queued = 0; paint(); }, 50);
}

/** "Buying power 2,010 gp"; nothing for somebody who is in no party. */
function powerText(api, text) {
  try {
    return text.power(GOLD.format(api.market().power / 100));
  } catch {
    return "";
  }
}

function paint() {
  const api = shopApi(), text = shopLabels();
  for (const root of open) if (!root.isConnected) open.delete(root);
  if (!api || !open.size) return;
  const power = powerText(api, text);
  for (const root of open) {
    nameTabs(root, text);
    for (const el of root.querySelectorAll(`.${POWER}`)) el.textContent = power;
    for (const btn of root.querySelectorAll(`.${WISH}`)) paintWish(btn, api, text);
  }
}

/** Wish, Wished ✓, or the stash's word on what a shop cannot simply sell. */
function paintWish(btn, api, text) {
  const item = itemOfRow(btn);
  btn.hidden = !item;
  if (!item) return;
  const { ok, code, reason, wish } = api.canWish({ item });
  const ask = !wish && code === "ASK_GM";
  btn.textContent = ask ? reason : wish ? text.wished : text.wish;
  btn.dataset.tooltip = ask ? "" : wish ? text.wishedTip : ok ? text.wishTip : reason;
  btn.disabled = busy.has(btn) || !(ok || wish);
  btn.classList.toggle(WISHED, !!wish);
  btn.classList.toggle(ASK, ask);
}

/** On the list, or off it again. */
async function press(btn) {
  const api = shopApi(), item = itemOfRow(btn);
  if (!api || !item || busy.has(btn)) return;
  busy.add(btn);
  btn.disabled = true;
  try {
    const { wish } = api.canWish({ item });
    const answer = wish ? await api.wish.set({ wish, quantity: 0 }) : await api.wish.add({ item });
    if (!answer.ok) ui.notifications.warn(answer.reason);
  } catch (err) {
    console.warn("pentaryn-dropbin | wish", err);
    ui.notifications.error(shopLabels().failed);
  } finally {
    busy.delete(btn);
    paintSoon();
  }
}

/** item-piles-preGiveItem, on the giver's client. The gift goes on whatever comes of this. */
function keepGift(giver, _receiver, { uuid, item: data } = {}) {
  const api = shopApi(), item = itemOfUuid(uuid) ?? giver?.items?.get(data?._id);
  if (api && item && api.item(item).selling) void api.sell.set({ item, on: false });
}

export function install(reg, ctx) {
  ctx.expose({ shop: { missing: () => missingHooks([SHOP_HOOKS.open, SHOP_HOOKS.row, SHOP_HOOKS.gift]) } });
  reg.on(SHOP_HOOKS.open, noBuyer, { label: "shop: no buyer" });
  reg.on(SHOP_HOOKS.row, addWish, { label: "shop: Wish" });
  reg.on(SHOP_HOOKS.drawn, dress, { label: "shop: window" });
  reg.on(SHOP_HOOKS.gift, keepGift, { label: "shop: a gift is not for sale" });
  reg.on("pentaryn-stash.changed", ({ kinds = [] } = {}) => { if (open.size && kinds.some(k => KINDS.has(k))) paintSoon(); }, { label: "shop: stash changed" });
}

export function uninstall() {
  clearTimeout(queued);
  queued = 0;
  open.clear();
}
