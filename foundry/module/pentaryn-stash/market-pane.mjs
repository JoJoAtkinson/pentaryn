/**
 * Pentaryn Stash — the To sell, Market and Party tabs: a Market (core/market-types.mjs) and the people of a view as what
 * their templates draw. It reads no document. window.mjs hands it to the window.
 */

import { gpText } from "./stash-core.mjs";
import { refusalText } from "./text-adapter.mjs";

/** Every fixed word of the two tabs. Sentences with something in them are functions. */
export const marketLabels = () => ({
  toSell: _loc("PENTARYN_STASH.Window.ToSell"),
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
  sellOrder: _loc("PENTARYN_STASH.Market.SellOrder"), keep: _loc("PENTARYN_STASH.Market.Keep"), gm: _loc("PENTARYN_STASH.Market.GM"),
  goldHow: _loc("PENTARYN_STASH.Buy.GoldHow"), someone: _loc("PENTARYN_STASH.History.Someone"),
});

const ACTS = Object.freeze({
  wished: "PENTARYN_STASH.Market.Acts.wished", added: "PENTARYN_STASH.Market.Acts.added", off: "PENTARYN_STASH.Market.Acts.off",
  sorted: "PENTARYN_STASH.Market.Acts.sorted", amount: "PENTARYN_STASH.Market.Acts.amount",
});

/** "Talo added it, yesterday": who moved a wish last. @param {string} what  one of WISH_ACTS */
export const actText = (what, by, when) => (ACTS[what] ? _loc(ACTS[what], { by, when }) : "");

const NEAR_DAYS = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "long" });
const DATE = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

/** "today", "yesterday", "Monday", then "Dec 20". */
export function whenText(at, now) {
  const midnight = ms => new Date(ms).setHours(0, 0, 0, 0);
  const days = Math.max(0, Math.round((midnight(now) - midnight(at)) / 86400000));
  return days < 2 ? NEAR_DAYS.format(-days, "day") : (days < 7 ? WEEKDAY : DATE).format(at);
}

const gold = (l, cp) => l.gp(gpText(cp));

/** The three figures and the two lines under them, on both tabs. */
const money = (m, l) => ({
  figures: [
    { label: l.power, value: gold(l, m.power) },
    { label: l.thisBuy, value: gold(l, m.pay.cost) },
    { label: m.left < 0 ? l.short : l.left, value: gold(l, Math.abs(m.left)), short: m.left < 0 },
  ],
  sum: l.sum(gpText(m.coins), gpText(m.sellSum), m.cut),
  own: m.own === null ? null : l.own(gpText(m.own)),
});

/** The bars, smallest first; who has none (a helper) but something in this buy stands below them. */
function gearRows(m, l) {
  const share = id => (id in m.share ? l.share(m.share[id]) : "");
  return [...m.gear.map(g => ({ ...g, bar: true, share: share(g.id) })),
    ...m.party.filter(p => p.id in m.share && !m.gear.some(g => g.id === p.id)).map(p => ({ ...p, bar: false, share: share(p.id) }))];
}

/**
 * What the Market tab draws.
 * @param {import("./core/market-types.mjs").Market} m  as `api.market()` answers it
 * @param {{ now: number, gm: boolean, noGM: boolean, busy: Set<string> }} ui  gm: may change everybody's wishes; busy: ids on their way, "buy" for a buy or an Undo
 */
export function marketPane(m, { now, gm, noGM, busy }) {
  const l = marketLabels(), people = new Map(m.party.map(p => [p.id, p]));
  const lineAt = [...m.buy, ...m.wishes].find(r => !r.fits)?.id;
  const row = r => {
    const isGold = r.kind === "gold", inBuy = r.list === "buy";
    const by = r.last.by === null ? l.gm : people.get(r.last.by)?.name ?? l.someone;
    return {
      id: r.id, who: people.get(r.wisher), isGold, img: r.img, name: isGold ? l.gold(gpText(r.cp)) : r.name, quantityText: !isGold && r.pieces > 1 ? l.quantity(r.pieces) : "",
      sub: r.reason ? [r.reason, inBuy ? l.takeOffForNow : null].filter(Boolean).join(" ") : actText(r.last.what, by, whenText(r.last.at, now)),
      why: Boolean(r.reason), price: r.cp ? gold(l, r.cp) : "", line: r.id === lineAt, beyond: !r.fits,
      mayChange: gm || r.wisher === m.viewer, atOne: r.quantity <= 1, inBuy, busy: busy.has(r.id),
    };
  };
  return {
    labels: l, money: money(m, l), gear: gearRows(m, l), afterNext: m.afterNext ? l.afterNext(people.get(m.afterNext)?.name ?? "") : "",
    last: m.last && { text: l.last(m.last.text, whenText(m.last.at, now)), busy: busy.has("buy") },
    lists: [
      { id: "buy", title: l.thisBuy, rows: m.buy.map(row), empty: l.emptyBuy,
        buy: m.buy.length > 0 && { off: !m.pay.ok || noGM || busy.has("buy"), hint: noGM ? refusalText("NO_GM") : m.pay.short ? refusalText("SHORT") : m.pay.cost ? "" : refusalText("NOT_IN_SHOP") } },
      { id: "wish", title: l.wishes, rows: m.wishes.map(row), empty: l.emptyWishes, wishGold: m.viewer !== null },
    ],
  };
}

/** What the Party tab draws: a tick for everybody in `view.people`; `ui` as in marketPane. */
export function partyPane(view, { now, noGM, busy }) {
  const last = p => (p.at ? _loc("PENTARYN_STASH.Party.Last", { by: p.by ?? _loc("PENTARYN_STASH.Market.GM"), when: whenText(p.at, now) }) : "");
  return { how: noGM ? refusalText("NO_GM") : _loc("PENTARYN_STASH.Party.How"), rows: view.people.map(p => ({ id: p.id, name: p.name, img: p.img, on: p.on, off: noGM || busy.has(p.id),
    label: _loc("PENTARYN_STASH.Party.Tick", { name: p.name }), sub: [p.other ? _loc("PENTARYN_STASH.Party.Other") : "", last(p)].filter(Boolean).join(" · ") })) };
}

/** What the To sell tab draws; `ui` as in marketPane. */
export function sellPane(m, { busy }) {
  const l = marketLabels(), people = new Map(m.party.map(p => [p.id, p]));
  return {
    labels: l, money: money(m, l),
    selling: { rows: m.sell.map(r => {
      const who = people.get(r.carrier);
      return { uuid: r.uuid, who, img: r.img, name: r.name, quantityText: r.quantity > 1 ? l.quantity(r.quantity) : "", out: !r.counts,
        // a reason that names the carrier says it
        sub: [r.reason?.includes(who?.name) ? null : who?.name, r.reason].filter(Boolean).join(" · "), price: r.cp ? gold(l, r.cp * r.quantity) : "", busy: busy.has(r.uuid) };
    }) },
  };
}
