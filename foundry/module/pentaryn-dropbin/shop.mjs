/**
 * Shops: the party buys together
 * ==============================
 *
 * With pentaryn-stash active, a player sees an Item Piles merchant's goods and prices without Buy and Sell, and a
 * **Wish** button on every row: pressed, the thing is on the party's list (Alt+S, tab Market), where all of it is bought
 * at once. Joe's own window is unchanged. (Party market, slice D: until then nothing is registered here.)
 */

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
  pressWish: _loc("PENTARYN_DROPBIN.shop.pressWish"), failed: _loc("PENTARYN_DROPBIN.shop.failed"),
});

export function install(_reg, _ctx) {}

/** Nothing kept: the hooks go with the registry. */
export function uninstall() {}
