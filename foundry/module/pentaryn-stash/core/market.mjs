/**
 * pentaryn-stash core — the party market as the window shows it: who is in it, the lists, the money line, Share and
 * the Gear value bars. PURE. Nothing here asks where anybody is, whom they have met or who is online.
 */

import { hashId } from "./ids.mjs";
import { byId, coinCount, contentsOf, inUse, isPurse, isShared, isStashable, sellOf } from "./item.mjs";
import { wishRef } from "./market-types.mjs";
import { afterCut, cpOf, planPay, worthOf } from "./pay.mjs";
import { party, pursesOf } from "./party.mjs";
import { gearCp, pieceCp } from "./worth.mjs";

/** @typedef {import("./claim.mjs").MemberCut} MemberCut  @typedef {import("./market-types.mjs").WishRow} WishRow */

const total = (rows, of) => rows.reduce((sum, row) => sum + of(row), 0);

/** By rank; two of the same rank stand the same way round on every client. */
const inOrder = (rows, key) => rows.sort((a, b) => a.rank - b.rank || (a[key] < b[key] ? -1 : 1));

/* ── To sell, and what everybody carries ───────────────────────────────── */

/**
 * Everything the party carries, with what the lists and bars ask of it. A Party Purse is money, never a thing.
 * @param {MemberCut[]} members
 */
function thingsOf(members) {
  return members.flatMap(m => {
    const map = byId(m.items);
    return m.items.filter(i => isStashable(i) && !isPurse(i)).map(item => {
      const uuid = `${m.uuid}.Item.${item.id}`;
      return { m, item, uuid, mark: sellOf(item, uuid), shared: isShared(item, map) };
    });
  });
}

/** Why a marked thing is no money now, or null. */
function whyNot(item, items) {
  if (inUse(item)) return "IN_USE";
  if (coinCount(item.coins) > 0 || contentsOf(item, items).length > 0) return "EMPTY_IT";
  return pieceCp(item) > 0 ? null : "NO_PRICE";
}

/** @returns {import("./market-types.mjs").SellRow} */
function sellRow({ m, item, uuid, mark }) {
  const why = whyNot(item, m.items);
  return { uuid, id: item.id, carrier: m.id, name: item.name, img: item.img, quantity: item.quantity, cp: pieceCp(item), counts: why === null, why, data: { name: m.name }, rank: mark.rank };
}

/* ── the wishes ────────────────────────────────────────────────────────── */

/** @returns {WishRow} a wish for gold: whole gp, always to be had. */
const goldRow = (row, { gp }) => ({ ...row, shop: null, type: null, name: "", img: "", quantity: gp, pieces: gp, cp: gp * 100, state: "ok", why: null, data: {} });

/**
 * @param {object} row  what both kinds have
 * @param {import("./market-types.mjs").Wish} wish
 * @param {import("./market-types.mjs").Lot} lot
 * @param {number} taken  lots of these goods in the rows above it in This buy
 * @returns {WishRow}
 */
function itemRow(row, { shop, name, type, img, quantity }, lot, taken) {
  const left = lot.state === "ok" && lot.stock !== null ? lot.stock - taken : Infinity, few = quantity > left;
  const state = few ? "out" : lot.state;
  return { ...row, shop, name, type, img: lot.img || img, quantity, pieces: quantity * lot.lot, cp: state === "ok" ? lot.cp * quantity : 0,
    state, why: { ok: null, out: "NOT_IN_SHOP", ask: "ASK_GM" }[state], data: few ? { left: left * lot.lot } : {} };
}

/** Every wish as it is stored, both lists together, by rank. */
const storedWishes = members => inOrder(members.flatMap(m => Object.entries(m.wishes ?? {}).map(([id, wish]) => ({ id: wishRef(m.id, id), wisher: m.id, rank: wish.rank, wish }))), "id");

/** One list in its order, no more than rankFor needs. @param {MemberCut[]} members @param {"buy"|"wish"|"sell"} list @returns {{ id: string, rank: number }[]} */
export const ranksIn = (members, list) => (list === "sell" ? inOrder(thingsOf(members).filter(t => t.mark).map(t => ({ id: t.uuid, rank: t.mark.rank })), "id")
  : storedWishes(members).filter(s => s.wish.list === list));

/** Both lists in their order, each row with what it costs and whether the money reaches it. */
function wishRows(members, lots, power) {
  const stored = storedWishes(members);
  const taken = new Map();
  let sum = 0;
  const rowsIn = list => stored.filter(s => s.wish.list === list).map(({ id, wisher, rank, wish }) => {
    const base = { id, wisher, kind: wish.kind, list, rank, last: wish.last }, lot = lots[id];
    const above = list === "buy" && lot ? taken.get(lot.item) ?? 0 : 0;
    const row = wish.kind === "gold" ? goldRow(base, wish) : itemRow(base, wish, lot, above);
    if (row.kind === "item" && row.state === "ok") taken.set(lot.item, above + row.quantity);
    sum += row.cp;
    return { ...row, fits: sum <= power };
  });
  return { buy: rowsIn("buy"), wishes: rowsIn("wish") };
}

/** Percent of This buy by who wished for it. */
function shareOf(buy, cost) {
  const by = {};
  for (const r of buy) if (r.cp > 0) by[r.wisher] = (by[r.wisher] ?? 0) + r.cp;
  return Object.fromEntries(Object.entries(by).map(([id, cp]) => [id, Math.round(cp / cost * 100)]));
}

/* ── the bars ──────────────────────────────────────────────────────────── */

/** Does it count for its carrier? What they use always does; else only what is neither shared nor in To sell. */
const isTheirs = ({ item, mark, shared }) => inUse(item) || !(mark || shared);

/** What a bought row will count for: a copy keeps its listed price, or what was paid when that is less. Gold is no gear. */
const boughtCp = (row, lot) => (row.kind === "item" && row.state === "ok" ? Math.min(lot.pieceCp, Math.floor(lot.cp / lot.lot)) * row.pieces : 0);

/** Smallest first, against the highest; the first is owed the next big item. */
function bars(heroes, worth) {
  const sorted = heroes.toSorted((a, b) => worth[a.id] - worth[b.id]), most = worth[sorted.at(-1)?.id] || 1;
  return sorted.map(({ id, name, img }, n) => ({ id, name, img, pct: Math.round(worth[id] / most * 100), next: n === 0 }));
}

/** The bars now, and who is next once This buy is bought. */
function gearOf(heroes, things, buy, lots) {
  const now = Object.fromEntries(heroes.map(h => [h.id, total(things.filter(t => t.m === h && isTheirs(t)), t => gearCp(t.item) * t.item.quantity)]));
  const then = Object.fromEntries(heroes.map(h => [h.id, now[h.id] + total(buy.filter(r => r.wisher === h.id), r => boughtCp(r, lots[r.id]))]));
  return { gear: bars(heroes, now), afterNext: buy.length ? bars(heroes, then)[0]?.id ?? null : null };
}

/** "Tobbin" in the setting is Tobbin Quick-Step too. */
const isHelper = (name, helpers) => helpers.some(h => `${name.toLowerCase()} `.startsWith(`${h} `));

/* ── all of it ─────────────────────────────────────────────────────────── */

/** The same for everybody who sees the same buy; who looks is not in it. */
const digestOf = (buy, pay) => hashId("market", JSON.stringify([
  buy.map(r => [r.id, r.name, r.pieces, r.cp, r.state]), pay.cost, pay.short, pay.goldAfter,
  pay.purses.map(p => [p.uuid, cpOf(p.set)]), pay.newPurse && [pay.newPurse.carrier, pay.newPurse.cp], pay.sold.map(s => [s.uuid, s.take, s.cp]),
]));

/** What the whole party could bring together: buying power, everybody's own coins, shared things not in To sell. */
function raiseOf(members, things, power) {
  const coins = total(members, m => cpOf(m.coins)), shared = total(things.filter(t => t.shared && !t.mark), t => pieceCp(t.item) * t.item.quantity);
  return { total: power + coins + shared, coins, shared };
}

/**
 * @param {object} p
 * @param {import("./claim.mjs").PartyCut} p.cut
 * @param {string|null} p.viewer
 * @param {string|null} p.list  whose market: the list of the Party tab (core/party.mjs)
 * @param {Record<string, import("./market-types.mjs").Lot>} p.lots  by WishRow id, for every item wish of the cut
 * @param {number} p.tradeInCut   percent
 * @param {string[]} p.helpers    names or first names, in small letters: no bar, never next
 * @param {boolean} p.gm          tell `raise`
 * @returns {import("./market-types.mjs").Market}
 */
export function buildMarket({ cut, viewer, list, lots, tradeInCut, helpers, gm }) {
  const members = party(cut, list), me = members.find(m => m.id === viewer), things = thingsOf(members);
  const purses = pursesOf(members);
  const sell = inOrder(things.filter(t => t.mark).map(sellRow), "uuid");
  const coins = total(purses, p => cpOf(p.coins)), sellSum = worthOf(sell), power = coins + afterCut(sellSum, tradeInCut);
  const { buy, wishes } = wishRows(members, lots, power);
  const pay = planPay({ purses, sell, tradeInCut, cost: total(buy, r => r.cp) });
  return {
    viewer, list, party: members.map(({ id, name, img }) => ({ id, name, img })),
    power, coins, sellSum, cut: tradeInCut, left: power - pay.cost, own: me ? cpOf(me.coins) : null,
    buy, wishes, sell, share: shareOf(buy, pay.cost),
    ...gearOf(members.filter(m => !isHelper(m.name, helpers)), things, buy, lots),
    pay, digest: digestOf(buy, pay), raise: gm ? raiseOf(members, things, power) : null, last: null,
  };
}

/**
 * A rank between two neighbours, so that moving a row writes only that row.
 * @param {{ id: string, rank: number }[]} rows  the list in its order, without the row that moves
 * @param {string|null} before  the id it goes in front of; null, or one that is not there: the end
 * @returns {number}
 */
export function rankFor(rows, before) {
  const at = rows.findIndex(r => r.id === before);
  if (at < 0) return rows.length ? rows.at(-1).rank + 1 : 1;
  return at === 0 ? rows[0].rank - 1 : (rows[at - 1].rank + rows[at].rank) / 2;
}
