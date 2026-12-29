/**
 * pentaryn-stash core — may this request go ahead? PURE validators, one per write.
 *
 * The GM's client runs them on every request, and the window runs the same ones to grey a button, so
 * what is grey and what is refused always agree. Each takes the party as plain data (a `PartyCut`)
 * and the request, and returns `yes({...})` or `no(CODE, data)` (core/refusals.mjs).
 *
 * @typedef {object} MemberCut  one pinned character
 * @property {string} id        root actor id (a wild-shaped druid is their real character)
 * @property {string} uuid      the root actor's uuid
 * @property {string} name
 * @property {string} img
 * @property {string[]} users   ids of the users it is pinned to
 * @property {string[]} owners  user ids with OWNER on the actor
 * @property {boolean} online   a player pinned to it is logged in
 * @property {boolean} inCombat a combatant in a started combat
 * @property {boolean} ddb      a D&D Beyond character
 * @property {object[]} tokens  every token on every scene (core/reach.mjs)
 * @property {{ carried: number, limit: number|null }} load  pounds
 * @property {Record<string, number>} coins  the character's own purse
 * @property {import("./item.mjs").ItemCut[]} items  every physical item, bag contents included
 * @property {string[]} [met]   root actor ids they have met (core/met.mjs)
 * @property {string|null} list  whose party they are in (core/party.mjs); null: not ticked
 * @property {{ by: string|null, at: number|null, was: string|null }|null} tick  who changed that last; null: nobody ever has.
 *   was: the list they were on when they were unticked
 * @property {Record<string, import("./market-types.mjs").Wish>} wishes  by wish id
 * @property {object[]} markers  what of D&D Beyond's is with somebody else (core/markers.mjs markerList)
 *
 * @typedef {object} PartyCut
 * @property {boolean} enabled  pinning is on
 * @property {MemberCut[]} members
 * @property {Record<string, object>} scenes  by id: SceneDocument or its plain data (core/sight.mjs)
 *
 * @typedef {{ id: string, isGM: boolean }} Sender
 */

import { byId, chainOf, coinsOf, contentsOf, inUse, isPurse, isShared, isStashable, knownTo, sharedBagOf, totalWeight } from "./item.mjs";
import { MOVE_GROUPS } from "./groups.mjs";
import { loadOf, rowsFor, tellBar } from "./known.mjs";
import { syncCopies } from "./markers.mjs";
import { partyOf } from "./party.mjs";
import { reachOf } from "./reach.mjs";
import { no, yes } from "./refusals.mjs";

const memberOf = (cut, id) => cut.members.find(m => m.id === id);
const nameOf = (cut, id) => memberOf(cut, id)?.name ?? "";
const isCount = n => Number.isInteger(n) && n > 0;

/** The acting character: pinned, and the sender's own (a GM acts for anyone). */
function actingFor(cut, actorId, sender) {
  if (!cut.enabled) return no("PINNING_OFF");
  const actor = memberOf(cut, actorId);
  if (!actor) return no("NOT_PINNED");
  if (!sender.isGM && !actor.owners.includes(sender.id)) return no("NOT_OWNER", { name: actor.name });
  return yes({ actor });
}

/** The reason names whoever it is about: the claimant when it is their own token that is missing. */
const outOfReach = (cut, reach, id) => no("OUT_OF_REACH", { name: nameOf(cut, reach.code ? reach.from : id), reach: reach.code ?? reach.out[id] ?? null });

/**
 * "I'll carry it": move a shared item from its carrier to `request.actor`.
 * A GM skips ownership, reach, combat and in-use (they may drag any row onto any carrier).
 * @param {PartyCut} cut
 * @param {{ actor: string, carrier: string, item: string, quantity?: number|null }} request
 *   root actor ids and the item id; quantity null: the whole stack
 * @param {{ sender: Sender, reach?: object, taken?: { by: string, knownBy: string[] }|null, coinsPerLb?: number }} ctx
 *   reach: reachOf(request.actor, cut) when the caller has it; taken: who got this item last, for "already took it";
 *   coinsPerLb: 0 while coins weigh nothing (totalWeight's default without it)
 * @returns yes({ item, contents: string[], quantity, whole, weight, over }) — over: pounds past the
 *   receiver's limit afterwards (allowed, with a warning)
 */
export function checkClaim(cut, request, { sender, reach = null, taken = null, coinsPerLb }) {
  const { actor: actorId, quantity = null } = request;
  const acting = actingFor(cut, actorId, sender);
  if (!acting.ok) return acting;
  if (quantity !== null && !isCount(quantity)) return no("BAD_ARGS", { what: "quantity" });

  const carrier = memberOf(cut, request.carrier);
  const map = byId(carrier?.items ?? []);
  const item = map.get(request.item);
  if (!item) {
    const mayKnow = sender.isGM || taken?.knownBy.includes(actorId);
    return taken && mayKnow ? no("ALREADY_TAKEN", { name: taken.by }) : no("NOT_SHARED");
  }
  // a private item and one this character was never told about read the same: nothing hints at it
  if (!isShared(item, map)) return no("NOT_SHARED");
  if (!sender.isGM && !knownTo(item, map, carrier.id).includes(actorId)) return no("NOT_SHARED");
  if (carrier.id === actorId) return no("ALREADY_YOURS", { name: carrier.name });
  if (!isStashable(item)) return no("NOT_STASHABLE");

  const contents = contentsOf(item, carrier.items);
  const moving = [item, ...contents];
  if (anyCopy(moving, carrier.items, carrier.markers) || meetsCopy(moving, acting.actor)) return no("SYNC_COPY");
  if (!sender.isGM) {
    if (inUse(item) || contents.some(inUse)) return no("IN_USE", { name: carrier.name });
    if (acting.actor.inCombat || carrier.inCombat) return no("IN_COMBAT");
    const near = reach ?? reachOf(actorId, cut);
    if (!near.inReach.includes(carrier.id)) return outOfReach(cut, near, carrier.id);
  }
  const n = quantity ?? item.quantity;
  if (n > item.quantity || item.quantity < 1) return no("NOT_ENOUGH", { left: item.quantity });
  if (contents.length && n !== item.quantity) return no("WHOLE_BAG");

  const weight = item.type === "container" ? totalWeight(item, carrier.items, { coinsPerLb }) : item.weight * n;
  const { carried, limit } = acting.actor.load;
  return yes({ item: item.id, contents: contents.map(i => i.id), quantity: n, whole: n === item.quantity, weight,
    over: loadOf(carried + weight, limit).over });
}

/** Is one of these a copy a D&D Beyond sync put back, waiting to be removed? */
function anyCopy(these, items, markers = []) {
  const copies = syncCopies(markers, items);
  return these.some(i => copies.has(i.id));
}

/** Does a sync's copy of one of these lie on the character who gets them? The marker would go, and she would keep both. */
const meetsCopy = (these, { items, markers = [] }) => markers.some(m => these.some(i => i.ddb?.id === m.id) && syncCopies([m], items).size > 0);

/** Why an item that is not shared yet cannot be; null: it can. The sheet offers Share by it too. `markers`: the carrier's. */
export function shareRefusal(item, items, markers) {
  if (!isStashable(item)) return no("NOT_STASHABLE");
  const all = [item, ...contentsOf(item, items)];
  if (anyCopy(all, items, markers)) return no("SYNC_COPY");
  return all.some(inUse) ? no("TAKE_IT_OFF") : null;
}

/**
 * "Share with party" on one item. Everyone in reach of the carrier learns of it.
 * @param {{ actor: string, item: string }} request  the carrier and their item
 * @returns yes({ item, freeze: string[], unchanged: boolean }) — freeze: this item and a bag's
 *   contents (D&D Beyond); unchanged: it was shared already, nothing to write
 */
export function checkShare(cut, request, { sender }) {
  const acting = actingFor(cut, request.actor, sender);
  if (!acting.ok) return acting;
  const map = byId(acting.actor.items);
  const item = map.get(request.item);
  if (!item) return no("NOT_CARRIER", { name: acting.actor.name });
  if (isStashable(item) && isShared(item, map)) return yes({ item: item.id, freeze: [], unchanged: true });
  const refused = shareRefusal(item, acting.actor.items, acting.actor.markers);
  if (refused) return refused;
  return yes({ item: item.id, freeze: [item, ...contentsOf(item, acting.actor.items)].map(i => i.id), unchanged: false });
}

/**
 * "Make private": only the carrier (or a GM). Clears the list, on a bag's contents too; the date stays.
 * @returns yes({ clear: string[], unchanged })
 */
export function checkUnshare(cut, request, { sender }) {
  const acting = actingFor(cut, request.actor, sender);
  if (!acting.ok) return acting;
  const map = byId(acting.actor.items);
  const item = map.get(request.item);
  if (!item) return no("NOT_CARRIER", { name: acting.actor.name });
  const bag = sharedBagOf(item, map);
  if (bag) return no("IN_SHARED_BAG", { name: bag.name });
  const clear = [item, ...contentsOf(item, acting.actor.items)].filter(i => i.flag.shared).map(i => i.id);
  return yes({ clear, unchanged: clear.length === 0 });
}

/**
 * "Tell them": everyone in reach learns of every item the presser knows: the rows their bar counts (core/known.mjs
 * tellBar), so a shared bag's list counts for what is in it. Never anyone out of reach.
 * @param {{ actor: string }} request
 * @returns yes({ tell: { carrier, item, add: string[] }[], who: string[], count }) — one entry per
 *   row to write; who: the ids that learn something; count 0: they knew already
 */
export function checkTell(cut, request, { sender, reach = null }) {
  const acting = actingFor(cut, request.actor, sender);
  if (!acting.ok) return acting;
  const near = reach ?? reachOf(request.actor, cut);
  const rows = rowsFor(partyOf(cut.members, acting.actor), request.actor);
  const { unknownTo, who, count } = tellBar(rows, near.inReach);
  const tell = rows.map(r => ({ carrier: r.carrier, item: r.item.id, add: unknownTo[`${r.carrier}.${r.item.id}`] })).filter(t => t.add);
  return yes({ tell, who, count });
}

/**
 * "Move to…": which group an item shows in, for everyone. Anyone who knows the item may.
 * @param {{ actor: string, carrier: string, item: string, group: string|null }} request  group null: back to the guess
 */
export function checkGroup(cut, request, { sender }) {
  const acting = actingFor(cut, request.actor, sender);
  if (!acting.ok) return acting;
  if (request.group !== null && !MOVE_GROUPS.includes(request.group)) return no("BAD_GROUP", { group: String(request.group) });
  const carrier = memberOf(cut, request.carrier);
  const map = byId(carrier?.items ?? []);
  const item = map.get(request.item);
  if (!item || !isShared(item, map)) return no("NOT_SHARED");
  if (!sender.isGM && !knownTo(item, map, carrier.id).includes(request.actor)) return no("NOT_SHARED");
  return yes({ item: item.id, group: request.group });
}

/** Loot modes: Share the load · I'll carry it · Keep it. */
export const LOOT_MODES = Object.freeze(["share", "carry", "keep"]);

/**
 * A loot button on a pile (plan 2.3).
 *
 * @typedef {object} PileCut
 * @property {string} uuid     the pile's token or actor uuid
 * @property {string} name
 * @property {boolean} isPile  a valid, enabled Item Piles pile or container (not a merchant or vault)
 * @property {boolean} locked  (a lid that is only closed stops nobody)
 * @property {boolean} [hidden]  its token is hidden: for a player there is no pile
 * @property {boolean} near    same scene as the looter's token and within the pile's own range
 * @property {import("./item.mjs").ItemCut[]} items  what Item Piles would let them take
 *   (getActorItems: its filters and "Never loot this" already applied), bag contents included
 * @property {string[]} [held]  ids of everything it holds, filtered or not: what is not here somebody took
 * @property {Record<string, number>} coins
 *
 * @param {PartyCut} cut
 * @param {{ actor: string, mode: string, items?: string[]|null }} request
 *   items: ids of single items (then no coins); null: everything, coins too
 * @param {{ sender: Sender, pile: PileCut|null, looter?: { id, name, owners, items, markers }|null }} ctx
 *   looter: the acting character when it is not pinned (*Keep it* works for any character of the sender's)
 * @returns yes({ items: string[], coins, inReach: string[] }) — items: top-level pile items (a bag
 *   brings its contents); inReach: who gets a share, or learns of what is carried
 */
export function checkLoot(cut, request, { sender, pile, looter = null, reach = null }) {
  const { actor: actorId, mode, items = null } = request;
  if (!LOOT_MODES.includes(mode)) return no("BAD_ARGS", { what: "mode" });
  if (items !== null && (!Array.isArray(items) || !items.length)) return no("BAD_ARGS", { what: "items" });
  if (mode !== "keep") {
    const acting = actingFor(cut, actorId, sender);
    if (!acting.ok) return acting;
  } else {
    const who = memberOf(cut, actorId) ?? (looter?.id === actorId ? looter : null);
    if (!who) return no("NOT_PINNED");
    if (!sender.isGM && !who.owners.includes(sender.id)) return no("NOT_OWNER", { name: who.name });
  }
  const near = mode === "keep" ? [actorId] : (reach ?? reachOf(actorId, cut)).inReach;
  if (!pile?.isPile || (pile.hidden && !sender.isGM)) return no("NOT_A_PILE");      // what the GM hides gives nothing away
  if (!sender.isGM) {
    if (pile.locked) return no("PILE_LOCKED", { name: pile.name });
    if (!pile.near) return no("PILE_FAR", { name: pile.name });
    // nobody is handed things in a fight, as with a claim: not the looter, not anyone they would share with
    if (mode === "share" && near.some(id => memberOf(cut, id).inCombat)) return no("IN_COMBAT");
  }

  const map = byId(pile.items);
  const lootable = i => isStashable(i) && i.quantity > 0;
  const wanted = items === null ? pile.items.filter(lootable).map(i => i.id) : [...new Set(items)];
  if (pile.held && wanted.some(id => !pile.held.includes(id))) return no("ALREADY_LOOTED");
  if (wanted.some(id => !map.has(id) || !lootable(map.get(id)))) return no("NOT_LOOTABLE");
  // a bag brings its contents: an item whose bag is taken too is not a row of its own
  const top = wanted.filter(id => !chainOf(map.get(id), map).slice(1).some(bag => wanted.includes(bag.id)));
  const coins = items === null ? coinsOf(pile.coins) : {};
  if (!top.length && !Object.keys(coins).length) return no("EMPTY", { name: pile.name });
  const moving = top.flatMap(id => [map.get(id), ...contentsOf(map.get(id), pile.items)]);
  if ((mode === "share" ? near : [actorId]).some(id => meetsCopy(moving, memberOf(cut, id) ?? looter))) return no("SYNC_COPY");
  return yes({ items: top, coins, inReach: near });
}

/**
 * May this character use this Party Purse at all? Your own always; somebody else's when you know of it (or of
 * the shared bag it is in), with them in reach and neither of you in a fight. A GM is held by none of that.
 * @param {{ actor: string, carrier: string, item: string }} request  root actor ids and the purse's item id
 * @param {{ sender: Sender, reach?: object }} ctx
 * @returns yes() or why not
 */
export function mayUsePurse(cut, { actor, carrier: carrierId, item }, { sender, reach = null }) {
  const acting = actingFor(cut, actor, sender);
  if (!acting.ok) return acting;
  const carrier = memberOf(cut, carrierId);
  const map = byId(carrier?.items ?? []);
  const purse = map.get(item);
  if (!purse || !isPurse(purse)) return no("NO_PURSE");
  if (sender.isGM || carrierId === actor) return yes();
  if (!knownTo(purse, map, carrierId).includes(actor)) return no("NO_PURSE");
  if (acting.actor.inCombat || carrier.inCombat) return no("IN_COMBAT");
  const near = reach ?? reachOf(actor, cut);
  return near.inReach.includes(carrierId) ? yes() : outOfReach(cut, near, carrierId);
}

/**
 * Put coins in the party fund, or take them out (plan 2.6).
 * @param {{ actor: string, carrier?: string|null, purse?: string|null, coins: Record<string, number> }} request
 *   carrier + purse: the Party Purse's carrier and item id; none, for "put": the actor's own (made when missing)
 * @param {"put"|"take"} way
 * @returns yes({ carrier, purse: string|null, coins }) — purse null: create one on the actor
 */
export function checkPurse(cut, request, way, { sender, reach = null }) {
  const acting = actingFor(cut, request.actor, sender);
  if (!acting.ok) return acting;
  const amounts = Object.entries(request.coins ?? {});
  if (!amounts.length || amounts.some(([, n]) => !isCount(n))) return no("BAD_ARGS", { what: "coins" });
  const enough = have => amounts.every(([denom, n]) => (have?.[denom] ?? 0) >= n);
  const coins = Object.fromEntries(amounts);

  const carrierId = request.carrier ?? request.actor;
  const carrier = memberOf(cut, carrierId);
  const purse = carrier?.items.find(i => isPurse(i) && (request.purse ? i.id === request.purse : carrierId === request.actor)) ?? null;
  if (!purse && (way === "take" || request.purse || carrierId !== request.actor)) return no("NO_PURSE");
  const may = purse ? mayUsePurse(cut, { actor: request.actor, carrier: carrierId, item: purse.id }, { sender, reach }) : yes();
  if (!may.ok) return may;
  if (!enough(way === "put" ? acting.actor.coins : purse.coins)) return no("NO_COINS");
  return yes({ carrier: carrierId, purse: purse?.id ?? null, coins });
}
