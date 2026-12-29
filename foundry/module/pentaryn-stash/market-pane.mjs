/**
 * Pentaryn Stash — the To sell and Market tabs: a Market (core/market-types.mjs) as what their templates draw. It
 * reads no document. window.mjs hands it to the window. (Party market, slice E; until then only the words are here.)
 */

/** Every fixed word of the two tabs. Sentences with something in them are functions. */
export const marketLabels = () => ({
  toSell: _loc("PENTARYN_STASH.Window.ToSell"), market: _loc("PENTARYN_STASH.Window.Market"),
  power: _loc("PENTARYN_STASH.Market.Power"), thisBuy: _loc("PENTARYN_STASH.Market.ThisBuy"), left: _loc("PENTARYN_STASH.Market.Left"), short: _loc("PENTARYN_STASH.Market.Short"),
  gp: gold => _loc("PENTARYN_STASH.Market.Gp", { gold }),
  sum: (gold, sell, cut) => (cut ? _loc("PENTARYN_STASH.Market.SumCut", { gold, sell, cut }) : _loc("PENTARYN_STASH.Market.Sum", { gold, sell })),
  own: gold => _loc("PENTARYN_STASH.Market.Own", { gold }), putIn: _loc("PENTARYN_STASH.Market.PutIn"),
  gear: _loc("PENTARYN_STASH.Market.Gear"), next: _loc("PENTARYN_STASH.Market.Next"),
  share: pct => _loc("PENTARYN_STASH.Market.Share", { pct }), afterNext: name => _loc("PENTARYN_STASH.Market.AfterNext", { name }),
  wishes: _loc("PENTARYN_STASH.Market.Wishes"), wishGold: _loc("PENTARYN_STASH.Market.WishGold"), line: _loc("PENTARYN_STASH.Market.Line"),
  gold: gold => _loc("PENTARYN_STASH.Market.Gold", { gold }), quantity: quantity => _loc("PENTARYN_STASH.Market.Quantity", { quantity }),
  add: _loc("PENTARYN_STASH.Market.Add"), takeOff: _loc("PENTARYN_STASH.Market.TakeOff"), remove: _loc("PENTARYN_STASH.Market.Remove"),
  more: _loc("PENTARYN_STASH.Market.More"), less: _loc("PENTARYN_STASH.Market.Less"), takeOffForNow: _loc("PENTARYN_STASH.Market.TakeOffForNow"),
  buy: _loc("PENTARYN_STASH.Market.Buy"), undo: _loc("PENTARYN_STASH.Market.Undo"), last: (text, when) => _loc("PENTARYN_STASH.Market.Last", { text, when }),
  emptyBuy: _loc("PENTARYN_STASH.Market.EmptyBuy"), emptyWishes: _loc("PENTARYN_STASH.Market.EmptyWishes"), emptySell: _loc("PENTARYN_STASH.Market.EmptySell"),
  sellOrder: _loc("PENTARYN_STASH.Market.SellOrder"), sell: _loc("PENTARYN_STASH.Market.Sell"), keep: _loc("PENTARYN_STASH.Market.Keep"), gm: _loc("PENTARYN_STASH.Market.GM"),
});

const ACTS = Object.freeze({
  wished: "PENTARYN_STASH.Market.Acts.wished", added: "PENTARYN_STASH.Market.Acts.added", off: "PENTARYN_STASH.Market.Acts.off",
  sorted: "PENTARYN_STASH.Market.Acts.sorted", amount: "PENTARYN_STASH.Market.Acts.amount",
});

/** "Talo added it, yesterday": who moved a wish last. @param {string} what  one of WISH_ACTS */
export const actText = (what, by, when) => (ACTS[what] ? _loc(ACTS[what], { by, when }) : "");

/** What the Market tab draws. @param {import("./core/market-types.mjs").Market} _market  as `api.market()` answers it */
export function marketPane(_market) {
  throw new Error("UNSUPPORTED: marketPane is not built yet");
}

/** What the To sell tab draws. @param {import("./core/market-types.mjs").Market} _market */
export function sellPane(_market) {
  throw new Error("UNSUPPORTED: sellPane is not built yet");
}
