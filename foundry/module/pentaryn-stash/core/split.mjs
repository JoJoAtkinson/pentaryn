/**
 * pentaryn-stash core — "Share the load" (plan 2.3). PURE; the random source is injected.
 *
 *  - Coins first, evenly; the odd ones go to the looter.
 *  - Heavy (over `lightWeight` pounds): heaviest first, each to whoever has the most pounds free.
 *    A stack that fits nobody whole is divided.
 *  - Light: drawn at random, a player's chance being 1 + min(5, pieces of that kind they already
 *    carry). The counts are taken once, before anything moves. Potions and scrolls are drawn one at
 *    a time; any other stack stays together and is light or heavy by its total weight. So does a stack of
 *    unidentified ones: dealt out singly, it would give away what they are.
 *  - Nobody is put over their limit by an item. What fits nobody stays, and is named.
 */

import { COINS_PER_LB, coinCount, pounds } from "./item.mjs";

export const LIGHT_WEIGHT = 2;
export const KIND_CAP = 5;

/** Kinds as kindOf (core/groups.mjs) names them: rename one there and it has to change here. */
const SINGLY = ["potion", "scroll"];
const EPS = 1e-6;

/** `n` coins of each denomination over `ids`: even shares, the odd coins to `looter`. */
export function shareCoins(coins, ids, looter) {
  const out = Object.fromEntries(ids.map(id => [id, {}]));
  for (const [denom, n] of Object.entries(coins ?? {})) {
    const each = Math.floor(n / ids.length);
    for (const id of ids) {
      const got = each + (id === looter ? n - each * ids.length : 0);
      if (got > 0) out[id][denom] = got;
    }
  }
  return out;
}

/** A member's odds for one kind. */
export const drawWeight = carried => 1 + Math.min(KIND_CAP, Math.max(0, carried ?? 0));

/** One draw: an entry of `weights` (`[[id, w], …]`), by weight. */
export function draw(weights, random) {
  const total = weights.reduce((n, [, w]) => n + w, 0);
  let at = random() * total;
  for (const [id, w] of weights) {
    at -= w;
    if (at < 0) return id;
  }
  return weights.at(-1)[0];
}

/**
 * @param {object} input
 * @param {{ id: string, name: string, quantity: number, weight: number, kind: string, whole?: boolean }[]} input.items
 *   weight: pounds for one, a container with its contents; whole: never divide it (a container)
 * @param {Record<string, number>} [input.coins]
 * @param {{ id: string, carried: number, limit: number|null, counts?: Record<string, number> }[]} input.members
 *   the looter and everyone connected to them, in party order; counts: kindCounts of what each carries;
 *   limit null: no limit
 * @param {string} input.looter  one of the members
 * @param {() => number} input.random
 * @param {number} [input.lightWeight]
 * @param {number} [input.coinsPerLb]  0: coins weigh nothing
 * @returns {{ coins: Record<string, Record<string, number>>,
 *   gives: { id: string, to: string, quantity: number }[],
 *   left: { id: string, name: string, quantity: number }[],
 *   carried: Record<string, number> }}
 *   gives: at most one row per item and member; carried: pounds afterwards
 */
export function shareTheLoad({ items, coins = {}, members, looter, random, lightWeight = LIGHT_WEIGHT, coinsPerLb = COINS_PER_LB }) {
  const purse = shareCoins(coins, members.map(m => m.id), looter);
  const carried = Object.fromEntries(members.map(m => [m.id, m.carried + (coinsPerLb ? coinCount(purse[m.id]) / coinsPerLb : 0)]));
  const room = m => (m.limit === null || m.limit === undefined ? Infinity : m.limit - carried[m.id]);
  const fits = (m, weight) => weight <= 0 || weight <= room(m) + EPS;

  const given = new Map();                       // `${item}|${member}` → pieces
  const give = (item, m, quantity) => {
    carried[m.id] += item.weight * quantity;
    const key = `${item.id}|${m.id}`;
    given.set(key, (given.get(key) ?? 0) + quantity);
  };
  const left = [];
  const leave = (item, quantity) => {
    const row = left.find(r => r.id === item.id);
    if (row) row.quantity += quantity;
    else left.push({ id: item.id, name: item.name, quantity });
  };

  const singly = i => SINGLY.includes(i.kind) && !i.whole && i.weight <= lightWeight + EPS;
  const lot = i => (singly(i) ? i.weight : i.weight * i.quantity);
  const stacks = items.filter(i => i.quantity > 0);
  const heavy = stacks.filter(i => lot(i) > lightWeight + EPS)
    .sort((a, b) => lot(b) - lot(a) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const light = stacks.filter(i => lot(i) <= lightWeight + EPS);

  for (const item of heavy) {
    let rest = item.quantity;
    while (rest > 0) {
      const m = members.reduce((best, x) => (room(x) > room(best) + EPS ? x : best));
      let n = fits(m, item.weight * rest) ? rest : item.whole ? 0 : Math.floor((room(m) + EPS) / item.weight);
      n = Math.min(Math.max(0, n), rest);
      if (!n) break;                             // the roomiest cannot take one more: nobody can
      give(item, m, n);
      rest -= n;
    }
    if (rest) leave(item, rest);
  }

  for (const item of light) {
    const lots = singly(item) ? Array(item.quantity).fill(1) : [item.quantity];
    for (const n of lots) {
      const able = members.filter(m => fits(m, item.weight * n));
      if (!able.length) leave(item, n);
      else {
        const id = draw(able.map(m => [m.id, drawWeight(m.counts?.[item.kind])]), random);
        give(item, members.find(m => m.id === id), n);
      }
    }
  }

  return {
    coins: Object.fromEntries(Object.entries(purse).filter(([, c]) => coinCount(c) > 0)),
    gives: [...given].map(([key, quantity]) => {
      const [id, to] = key.split("|");
      return { id, to, quantity };
    }),
    left,
    carried: Object.fromEntries(Object.entries(carried).map(([id, n]) => [id, pounds(n)])),
  };
}
