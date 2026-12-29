/**
 * Pentaryn Stash — the lists of the party market, on the active GM: a wish made, moved, changed or dropped, a thing put
 * in To sell or kept.
 *
 * moves.mjs calls each alone on the desk. One edit writes one key with an absolute value; `request.dryRun`: the same
 * answer and nothing written. A request may come twice (two tabs of the GM): a wish whose id is there already is not
 * made again. No reach, sight, met or online condition, and none on who asks.
 *
 * @typedef {{ sender: { id: string, name: string, isGM: boolean }, now: number, asked: number }} By
 */

import { LISTS, hashId, isStashable, no, party, rankFor, ranksIn, sellOf, syncCopies, wishFor, wishParts, wishRef, yes } from "./stash-core.mjs";
import { itemAt, partyCut } from "./party-adapter.mjs";
import { writeSell, writeWish } from "./market-adapter.mjs";
import { isMerchant, lotOf } from "./shop-adapter.mjs";
import { docAt } from "./write-adapter.mjs";
import { acting, memberOf } from "./plan-parts.mjs";

const isAmount = n => Number.isInteger(n) && n > 0;

/** Who the row says did it: the asker's own hero; null for a GM without one. */
const moverOf = (cut, sender) => cut.members.find(m => m.users.includes(sender.id))?.id ?? null;

/** Where a row goes in one of the lists of this member's party; `id`: the row itself, `before`: the one it goes in front of. */
const placeIn = (cut, member, list, id, before) => rankFor(ranksIn(party(cut, member.list), list).filter(r => r.id !== id), before ?? null);

/** A list is not as the asker saw it. Nothing was being bought. */
const changed = () => no("LIST_CHANGED", { list: true });

/** What the wish is for, as it is stored, or a refusal. `had`: the id of the hero's wish for the same goods. */
function wishedFor({ item, gold, quantity = 1 }, hero) {
  if (gold !== undefined) return isAmount(gold) ? { goods: { kind: "gold", gp: gold } } : { bad: no("BAD_ARGS", { what: "gold" }) };
  if (typeof item !== "string" || !isAmount(quantity)) return { bad: no("BAD_ARGS", { what: item ? "quantity" : "item" }) };
  const doc = docAt(item), shop = doc?.parent;
  if (!isMerchant(shop)) return { bad: no("NOT_IN_SHOP") };
  const goods = { shop: shop.uuid, name: doc.name, type: doc.type };
  if (lotOf(goods.shop, goods.name, goods.type).state === "ask") return { bad: no("ASK_GM") };
  return { had: wishFor(hero.wishes, goods), goods: { kind: "item", ...goods, img: doc.img, quantity } };
}

/** `{ requestId, item | gold, quantity?, actor? }` → `{ ok, wish: WishRow id }`. @param {object} request @param {By} by */
export async function wishAdd(request, { sender, now }) {
  const cut = partyCut(), who = acting(cut, request.actor, sender), hero = memberOf(cut, who);
  if (who === undefined) return no("BAD_ARGS", { what: "actor" });
  if (!hero) return no("NOT_PINNED");
  if (hero.list === null) return no("NOT_TICKED");
  const id = hashId("wish", request.requestId);
  if (hero.wishes[id]) return yes({ wish: wishRef(hero.id, id) });
  const { bad, had, goods } = wishedFor(request, hero);
  if (bad) return bad;
  if (had) return yes({ wish: wishRef(hero.id, had) });
  const wish = { ...goods, list: "wish", rank: placeIn(cut, hero, "wish", null), last: { by: moverOf(cut, sender), what: "wished", at: now } };
  if (!request.dryRun) await writeWish(hero.uuid, id, wish, request.requestId);
  return yes({ wish: wishRef(hero.id, id) });
}

/** `{ requestId, wish, quantity?, gold?, list?, before? }` → `{ ok, wish }`; quantity or gold 0 removes it. @param {object} request @param {By} by */
export async function wishSet({ requestId, wish: ref, quantity, gold, list, before, dryRun }, { sender, now }) {
  const at = wishParts(ref);
  if (!at) return no("BAD_ARGS", { what: "wish" });
  const cut = partyCut(), hero = memberOf(cut, at.wisher), stored = hero?.wishes[at.id];
  const write = async wish => {
    if (!dryRun) await writeWish(hero.uuid, at.id, wish, requestId);
    return yes({ wish: ref });
  };
  const drop = quantity === 0 || gold === 0;
  if (!stored) return drop ? yes({ wish: ref }) : changed();
  if (drop) return write(null);
  if (hero.list === null) return changed();
  const [amount, key] = stored.kind === "gold" ? [gold, "gp"] : [quantity, "quantity"];
  if (amount !== undefined && !isAmount(amount)) return no("BAD_ARGS", { what: key });
  if (list !== undefined && !LISTS.includes(list)) return no("BAD_ARGS", { what: "list" });
  const to = list ?? stored.list, moves = before !== ref && (list !== undefined || before !== undefined);
  if (!moves && amount === undefined) return yes({ wish: ref });
  const what = to !== stored.list ? { buy: "added", wish: "off" }[to] : moves ? "sorted" : "amount";
  return write({ ...stored, [key]: amount ?? stored[key], list: to, rank: moves ? placeIn(cut, hero, to, ref, before) : stored.rank,
    last: { by: moverOf(cut, sender), what, at: now } });
}

/** `{ requestId, item, on?, before? }` → `{ ok, item, on }`. @param {object} request @param {By} by */
export async function sellSet({ requestId, item: ref, on = true, before, dryRun }, { sender, now }) {
  const at = itemAt(ref);
  if (!at) return no("NOT_STASHABLE", { sell: true });
  const cut = partyCut(), carrier = memberOf(cut, at.actor), item = carrier?.items.find(i => i.id === at.id);
  if (!carrier) return no("NOT_STASHABLE", { sell: true });
  if (carrier.list === null) return no("NOT_TICKED");
  const uuid = `${carrier.uuid}.Item.${at.id}`, answer = yes({ item: uuid, on });
  if (!item) return docAt(uuid) ? no("NOT_STASHABLE", { sell: true }) : changed();     // a spell or a class feature is no thing to carry
  if (on && syncCopies(carrier.markers, carrier.items).has(item.id)) return no("SYNC_COPY");
  if (on && (!isStashable(item) || item.flag.purse)) return no("NOT_STASHABLE", item.flag.purse ? { purse: true } : { sell: true });
  const stays = on ? sellOf(item, uuid) && (before === undefined || before === uuid) : !item.flag.sell;
  if (stays || dryRun) return answer;
  await writeSell(uuid, on ? { rank: placeIn(cut, carrier, "sell", uuid, before), by: moverOf(cut, sender), at: now, of: uuid } : null, requestId);
  return answer;
}
