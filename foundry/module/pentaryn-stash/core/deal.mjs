/**
 * pentaryn-stash core — a party buy and its Undo as one Deal, so that nothing is lost or doubled. PURE: plan-deal.mjs
 * sends it.
 *
 * Every number is worked out here, from one look at the world, and written as it stands. So whatever two rows share is
 * summed up first: two wishes for the same goods are one shop row, two wishes for gold one hero's coins.
 *
 * A Deal can be finished from its receipt, whatever became of the page that wrote it (`leftOf`): every new row has a tag
 * of its own (its id, also in `flag.tag`), every changed stack and purse gets the receipt's id as its stamp in the same
 * update as its new number, and beside each number stands by how much it changes (`take`, `add`).
 */

import { hashId } from "./ids.mjs";
import { byId, coinCount, contentsOf, itemOf, rawFlag, stashFlag } from "./item.mjs";
import { withKnowers } from "./known.mjs";
import { flagFor, markRows } from "./move.mjs";
import { listOf, party, pursesOf } from "./party.mjs";
import { cpOf, mint, planPay } from "./pay.mjs";
import { wishFor, wishParts } from "./market-types.mjs";
import { no } from "./refusals.mjs";
import { priceFor } from "./worth.mjs";

const memberOf = (cut, id) => cut.members.find(m => m.id === id);

/** `n` of `have` taken away. Below 0 the plan is wrong, and nothing may be written. */
function less(have, n, what) {
  if (!(n <= have)) throw new RangeError(`deal: ${what} gives ${n} of ${have}`);
  return have - n;
}

/** `[key, sum]` of the rows, one for each key. */
function totals(rows, key, amount) {
  const out = new Map();
  for (const r of rows) out.set(key(r), (out.get(key(r)) ?? 0) + amount(r));
  return [...out];
}

/** The price to write on a piece that cost less than it is listed at, or nobody buys low and sells at list; null: as it is. */
function paidPrice({ cp, lot, pieceCp }, raw) {
  return cp / lot < pieceCp ? priceFor(itemOf(raw), Math.floor(cp / lot)) : null;
}

/** The purse with the most in it. */
const fullest = purses => purses.reduce((a, b) => (cpOf(b.coins) > cpOf(a.coins) ? b : a));

/** A new Party Purse on `member`, known to the whole party. */
function newPurse(member, cp, id, ids, now) {
  return { to: member.uuid, id: hashId("purse", id, member.uuid), coins: mint(cp),
    flag: { ...flagFor("shared", { now, knownBy: withKnowers(ids, [member.id]) }), purse: true, tag: hashId("purse", id, member.uuid) } };
}

/**
 * What cannot be had now stays in This buy: it costs nothing, and its wish waits.
 * @param {object} p
 * @param {import("./market-types.mjs").Market} p.market   `pay.ok`, or there is nothing to plan
 * @param {Record<string, import("./market-types.mjs").Lot>} p.lots  by WishRow id, the ones `market` was made of
 * @param {import("./claim.mjs").PartyCut} p.cut
 * @param {(uuid: string) => object} p.rawOf   item.toObject(), for the receipt and for what is bought
 * @param {string} p.requestId  @param {string|null} p.by  root actor id; null: a GM  @param {number} p.now
 * @returns {import("./market-types.mjs").Deal}
 */
export function planBuy({ market, lots, cut, rawOf, requestId, by, now }) {
  const { pay } = market;
  if (!pay.ok) throw new RangeError("deal: This buy is not covered");
  const ids = market.party.map(m => m.id);
  const rows = market.buy.filter(r => r.state === "ok");
  const things = rows.filter(r => r.kind === "item");
  // one new row for what was wished for; a container is always one piece, so one row for each
  const got = things.flatMap(r => Array.from({ length: r.type === "container" ? r.pieces : 1 },
    (_, n) => ({ r, id: hashId("bought", requestId, r.id, n), quantity: r.type === "container" ? 1 : r.pieces })));
  const items = got.map(({ r, id, quantity }) => {
    const from = rawOf(lots[r.id].item);
    return { to: memberOf(cut, r.wisher).uuid, id, from, quantity, cp: paidPrice(lots[r.id], from), flag: { tag: id } };
  });
  const gold = totals(rows.filter(r => r.kind === "gold"), r => r.wisher, r => r.quantity);
  const have = new Map(things.map(r => [lots[r.id].item, lots[r.id].have]));
  const stock = totals(things, r => lots[r.id].item, r => r.pieces).filter(([uuid]) => have.get(uuid) !== null);
  const wishes = rows.map(r => {
    const { wisher, id } = wishParts(r.id), { uuid, wishes: own } = memberOf(cut, wisher);
    return { uuid, id, wish: own[id] };
  });

  const sold = [], marks = { mark: [], flags: [] };
  for (const [carrier, parts] of Map.groupBy(pay.sold, s => s.carrier)) {
    const from = memberOf(cut, carrier), map = byId(from.items);
    const taken = new Map(parts.map(s => [s.uuid.split(".").at(-1), s.take]));
    for (const s of parts) sold.push({ uuid: s.uuid, quantity: less(map.get(s.uuid.split(".").at(-1)).quantity, s.take, s.uuid), take: s.take });
    if (from.ddb) markRows(marks, from, map, taken, now);
  }

  const fund = pay.purses.reduce((n, p) => n + cpOf(p.set) - cpOf(p.was), pay.newPurse?.cp ?? 0);
  return {
    kind: "buy",
    receipt: { id: hashId("buy", requestId), flag: {
      v: 1, by, at: now, party: ids, list: market.list, names: Object.fromEntries(market.party.map(m => [m.id, m.name])),
      items: got.map(({ r, id, quantity }) => ({ to: r.wisher, uuid: `${memberOf(cut, r.wisher).uuid}.Item.${id}`, name: r.name, img: r.img, quantity, cp: r.cp * quantity / r.pieces })),
      gold: gold.map(([to, gp]) => ({ to, gp })), fund,
      sold: pay.sold.map(({ carrier, uuid, name, take }) => ({ carrier, uuid, name, take, data: rawOf(uuid) })),
      stock: stock.map(([uuid, take]) => ({ uuid, take })), wishes,
    } },
    wishes: wishes.map(w => ({ ...w, wish: null })),
    stock: stock.map(([uuid, n]) => ({ uuid, quantity: less(have.get(uuid), n, uuid), take: n })),
    sold, mark: marks.mark, freeze: marks.flags,
    coins: [
      ...pay.purses.map(({ uuid, was, set }) => ({ uuid, set, add: cpOf(set) - cpOf(was) })),
      ...gold.map(([id, gp]) => ({ uuid: memberOf(cut, id).uuid, set: { gp: (memberOf(cut, id).coins.gp ?? 0) + gp }, add: gp * 100 })),
    ],
    newPurse: pay.newPurse && newPurse(memberOf(cut, pay.newPurse.carrier), pay.newPurse.cp, requestId, ids, now),
    back: [], items,
  };
}

/**
 * All of it or nothing. Of the party gold only the sum counts, whichever purses there are now; a shop row that is gone
 * was restocked and gets nothing back; D&D Beyond markers stay (core/markers.mjs planMarkers clears them).
 * @param {object} p
 * @param {{ id: string, flag: import("./market-types.mjs").Receipt }} p.receipt
 * @param {import("./claim.mjs").PartyCut} p.cut   as it is now: "I'll carry it" may have given things new ids since
 * @param {Record<string, number>} p.shops   by uuid: pieces now in the shop rows of `receipt.flag.stock` that are still there
 * @param {string|null} p.by  @param {number} p.now
 * @returns {import("./market-types.mjs").Deal|{ ok: false, code: "CANNOT_UNDO"|"EMPTY_IT", data: { item?: string, name?: string, fund?: true, away?: string } }}
 *   data (text-adapter.mjs refusalText): item: that bought thing is not all there; name: that hero has not got the gold; fund:
 *   the party gold has not; away: that hero is not ticked now; none: who carried a sold thing has left. EMPTY_IT: the bought bag `item` has things or coins in it
 */
export function planUndo({ receipt, cut, shops, by, now }) {
  const { flag } = receipt, id = hashId("undo", receipt.id);
  const at = uuid => {
    const [, actor, , item] = uuid.split("."), items = memberOf(cut, actor)?.items ?? [];
    return { items, item: items.find(i => i.id === item) };
  };

  const part = [...flag.items, ...flag.gold].map(r => r.to).concat(flag.sold.map(s => s.carrier));
  const away = part.find(who => memberOf(cut, who) && listOf(cut, who) !== flag.list);
  if (away) return no("CANNOT_UNDO", { away: memberOf(cut, away).name });

  const sold = [];
  for (const { uuid, name, quantity } of flag.items) {
    const { item, items } = at(uuid);
    if (!item || item.quantity < quantity) return no("CANNOT_UNDO", { item: name });
    if (contentsOf(item, items).length || coinCount(item.coins)) return no("EMPTY_IT", { item: name });
    sold.push({ uuid, quantity: item.quantity - quantity, take: quantity });
  }

  const own = [];
  for (const { to, gp } of flag.gold) {
    const hero = memberOf(cut, to), has = cpOf(hero?.coins ?? {});
    if (!hero || has < gp * 100) return no("CANNOT_UNDO", { name: flag.names[to] });
    own.push({ uuid: hero.uuid, set: hero.coins.gp >= gp ? { gp: hero.coins.gp - gp } : mint(has - gp * 100), add: -gp * 100 });
  }

  const back = [], items = [];
  for (const { carrier, uuid, take, data } of flag.sold) {
    const hero = memberOf(cut, carrier), stack = at(uuid).item;
    if (!hero) return no("CANNOT_UNDO");
    if (stack) back.push({ uuid, quantity: stack.quantity + take, take: -take });
    else {
      const old = stashFlag(data), copy = hashId("back", receipt.id, uuid);
      items.push({ to: hero.uuid, id: copy, from: data, quantity: take, cp: null, flag: { ...rawFlag(old), tag: copy, sell: { ...old.sell, of: `${hero.uuid}.Item.${copy}` } } });
    }
  }

  const heroes = party(cut, flag.list), purses = pursesOf(heroes);
  let fund = [], purse = null;
  if (flag.fund > 0) {
    const pay = planPay({ purses, sell: [], tradeInCut: 0, cost: flag.fund });
    if (!pay.ok) return no("CANNOT_UNDO", { fund: true });
    fund = pay.purses.map(({ uuid, was, set }) => ({ uuid, set, add: cpOf(set) - cpOf(was) }));
  } else if (flag.fund < 0 && purses.length) {
    const full = fullest(purses);
    fund = [{ uuid: full.uuid, set: mint(cpOf(full.coins) - flag.fund), add: -flag.fund }];
  } else if (flag.fund < 0) {
    purse = newPurse(heroes.find(m => m.id === by) ?? heroes[0], -flag.fund, id, flag.party, now);
  }

  return {
    kind: "undo",
    receipt: { id, flag: { v: 1, of: receipt.id, by, at: now, party: flag.party, names: { ...flag.names, ...Object.fromEntries(heroes.map(m => [m.id, m.name])) } } },
    wishes: flag.wishes.filter(({ uuid, wish }) => wish.kind === "gold" || !wishFor(cut.members.find(m => m.uuid === uuid)?.wishes, wish)),     // wished for again meanwhile: once is enough
    stock: flag.stock.filter(s => s.uuid in shops).map(({ uuid, take }) => ({ uuid, quantity: shops[uuid] + take, take: -take })),
    sold, mark: [], freeze: [],
    coins: [...fund, ...own],
    newPurse: purse, back, items,
  };
}

/**
 * What a Deal whose receipt is still open has not done yet, by its tags and stamps; null: all of it is there. Numbers are
 * worked out from what is there now, so coins or pieces that came or went meanwhile stay counted.
 * @param {import("./market-types.mjs").Deal} deal
 * @param {object} world  how it is now
 * @param {(uuid: string) => { quantity: number, stamp: string|null }|null} world.item
 * @param {(uuid: string) => { coins: Record<string, number>, stamp: string|null }|null} world.purse   an actor's or a purse's coins
 * @param {(uuid: string, id: string) => boolean} world.wish  is it stored?
 * @param {(tag: string) => { uuid: string, id: string, quantity: number }[]} world.tagged  whoever has it
 * @param {(uuid: string) => boolean} world.actor
 * @returns {import("./market-types.mjs").Deal|null}  `extra`: uuids of copies too many. A bought thing whose hero is gone goes to whoever pressed the button
 */
export function leftOf(deal, world) {
  const { id, flag } = deal.receipt;
  const pieces = rows => rows.flatMap(row => {
    const now = world.item(row.uuid);
    return now && now.stamp !== id ? [{ ...row, quantity: Math.max(0, now.quantity - row.take) }] : [];
  });
  const coins = deal.coins.flatMap(row => {
    const now = world.purse(row.uuid);
    if (!now || now.stamp === id) return [];
    const cp = Math.max(0, cpOf(now.coins) + row.add);
    return [{ ...row, set: cpOf({ ...now.coins, ...row.set }) === cp ? row.set : mint(cp) }];
  });
  const heir = [flag.by, ...flag.party].filter(Boolean).map(who => `Actor.${who}`).find(world.actor);
  const items = [], extra = [];
  for (const row of deal.items) {
    const have = world.tagged(row.id);
    if (!have.length && heir) items.push(world.actor(row.to) ? row : { ...row, to: heir });
    // a stack split in two is no double: only what is more than was bought goes, and never the first copy
    let sum = have.reduce((n, i) => n + i.quantity, 0);
    for (const copy of have.filter(i => i.id !== row.id)) {
      if (sum - copy.quantity < row.quantity) continue;
      extra.push(copy.uuid);
      sum -= copy.quantity;
    }
  }
  const purse = deal.newPurse && heir && !world.tagged(deal.newPurse.id).length ? { ...deal.newPurse, to: world.actor(deal.newPurse.to) ? deal.newPurse.to : heir } : null;
  const left = { ...deal, coins, items, extra, newPurse: purse, wishes: deal.wishes.filter(w => world.actor(w.uuid) && world.wish(w.uuid, w.id) !== Boolean(w.wish)),
    mark: deal.mark.filter(m => world.actor(m.actor)), freeze: deal.freeze.filter(f => world.item(`${f.actor}.Item.${f.id}`)),
    stock: pieces(deal.stock), sold: pieces(deal.sold), back: pieces(deal.back) };
  return purse || [coins, items, extra, left.wishes, left.stock, left.sold, left.back].some(rows => rows.length) ? left : null;
}

/**
 * The party gold somebody holds who is not in the party any more: it is everybody's, and goes to the fullest other purse,
 * or into a new one on the first of them by name. With nobody left it stays.
 * @param {{ cut: import("./claim.mjs").PartyCut, hero: import("./claim.mjs").MemberCut, id: string, now: number }} p  id: the request's
 * @returns {{ coins: { uuid: string, set: Record<string, number>, add: number }[], newPurse: import("./market-types.mjs").Deal["newPurse"] }}
 */
export function passOn({ cut, hero, id, now }) {
  const others = party(cut, hero.list).filter(m => m !== hero), own = pursesOf([hero]).filter(p => cpOf(p.coins) > 0), theirs = pursesOf(others);
  const sum = own.reduce((n, p) => n + cpOf(p.coins), 0);
  if (!sum || !others.length) return { coins: [], newPurse: null };
  const empty = own.map(({ uuid, coins }) => ({ uuid, set: mint(0), add: -cpOf(coins) }));
  if (!theirs.length) return { coins: empty, newPurse: newPurse(others.toSorted((a, b) => (a.name < b.name ? -1 : 1))[0], sum, id, others.map(m => m.id), now) };
  const { uuid, coins } = fullest(theirs);
  return { coins: [...empty, { uuid, set: mint(cpOf(coins) + sum), add: sum }], newPurse: null };
}
