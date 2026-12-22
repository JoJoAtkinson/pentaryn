/**
 * pentaryn-stash core — an Item Piles pile as plain data (plan 5, "own pile transfer"). PURE.
 *
 * Item Piles 3.3.4 keeps who took how much in `flags.item-piles.sharing`, for its Split button. We do
 * the transfer ourselves, so we keep that list right ourselves too, in its own shape.
 */

import { coinCount, coinsOf, isStashable } from "./item.mjs";

/**
 * Squares between two tokens, touching or overlapping ones counting 1 (Item Piles'
 * `grids_between_tokens`): what a pile's `distance` is measured in.
 * @param {{x, y, w, h}} a  @param {{x, y, w, h}} b  pixels
 */
export function squaresApart(a, b, size = 100) {
  const dx = Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w));
  const dy = Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h));
  return Math.floor(Math.hypot(dx, dy) / size) + 1;
}

/** Is any of `tokens` on the pile's scene and level, and within its range? `distance` 0 or none: no limit. */
export function isNear(pile, tokens, { distance = null, size = 100 } = {}) {
  const max = Number(distance) > 0 ? Number(distance) : Infinity;
  return tokens.some(t => t.sceneId === pile.sceneId && (t.level ?? null) === (pile.level ?? null) && squaresApart(t, pile, size) <= max);
}

/** Nothing left that anybody could take (an empty stack or a natural weapon does not count). */
export const isEmptied = pile => !pile.items.some(i => isStashable(i) && i.quantity > 0) && coinCount(coinsOf(pile.coins)) === 0;

/** Item Piles' `deleteWhenEmpty` ("default", true or false, as a boolean or a word) against the world's default. */
export function goesWhenEmpty(flag, worldDefault) {
  if (flag === true || flag === "true") return true;
  if (flag === false || flag === "false") return false;
  return worldDefault === true;
}

const at = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
const put = (obj, path, value) => {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((o, k) => (o[k] ??= {}), obj)[last] = value;
  return obj;
};

function addShare(list, find, make, who, quantity) {
  let row = list.find(find);
  if (!row) list.push(row = make());
  row.actors ??= [];
  const actor = row.actors.find(a => a.uuid === who);
  if (actor) actor.quantity += quantity;
  else row.actors.push({ uuid: who, quantity });
}

/**
 * The pile's share records after `taken` left it.
 * @param {object|null} sharing  flags.item-piles.sharing now
 * @param {{ who: string, items: { raw: object, quantity: number }[], coins: Record<string, number> }[]} taken  who: actor uuid
 * @param {{ items: boolean, coins: boolean, similar: string[] }} how
 *   items, coins: which the pile shares; similar: the paths that make two items the same to Item Piles
 * @returns {object|null}  null: nothing to record
 */
export function sharesAfter(sharing, taken, { items = false, coins = false, similar = ["name", "type"] } = {}) {
  const out = structuredClone(sharing ?? {});
  let changed = false;
  for (const t of taken) {
    for (const { raw, quantity } of items ? t.items : []) {
      if (!(quantity > 0)) continue;
      const same = row => row._id === raw._id || similar.every(p => (at(row, p) ?? null) === (at(raw, p) ?? null));
      addShare(out.items ??= [], same, () => similar.reduce((o, p) => put(o, p, at(raw, p) ?? null), { _id: raw._id }), t.who, quantity);
      changed = true;
    }
    for (const [denom, n] of coins ? Object.entries(coinsOf(t.coins)) : []) {
      const path = `system.currency.${denom}`;
      addShare(out.attributes ??= [], row => row.path === path, () => ({ path }), t.who, n);
      changed = true;
    }
  }
  return changed ? out : null;
}
