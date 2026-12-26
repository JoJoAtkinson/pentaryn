/**
 * Pentaryn Stash — the plans for things and coins that change hands: "I'll carry it", the three loot
 * buttons, the party fund; and what a loot's answer becomes when a receiver got nothing (withoutLost).
 * What a plan is: moves.mjs, which puts them on the desk.
 *
 * Read back from finished records, to say who took a thing (core/settle.mjs lastTaker, lootedFrom): `reduce` rows with
 * quantity 0, a claim's `answer.to.name` and its first event's `knownBy`. Keep them when you change a plan.
 */

import {
  byId, checkClaim, checkLoot, checkPurse, coinCount, coinsOf, isEmptied, isPurse, kindCounts, kindOf, knownTo, lastTaker, loadOf, lootedFrom, no, planMove,
  rawFlag, reachOf, seededRandom, shareTheLoad, totalWeight, withKnowers, yes,
} from "./stash-core.mjs";
import { coinsPerLb, setting } from "./settings.mjs";
import { actorCut, audience, itemAt, looterOf, partyCut, signedItems } from "./party-adapter.mjs";
import { claimLine, lootLine } from "./text-adapter.mjs";
import { pileCut } from "./pile-cut.mjs";
import { Flags, acting, count, doer, event, memberOf, refuse } from "./plan-parts.mjs";

const giver = m => ({ uuid: m.uuid, id: m.id, ddb: m.ddb, items: signedItems(m.id), markers: m.markers });
const receiver = m => ({ uuid: m.uuid, items: signedItems(m.id), markers: m.markers });

/** "I'll carry it", and the GM dragging a row onto a carrier. */
export function claim(request, { sender, now }, desk) {
  const { requestId, actor, quantity = null } = request;
  const cut = partyCut();
  const id = acting(cut, actor, sender), at = itemAt(request.item);
  if (id === undefined || !at) return refuse("BAD_ARGS", { what: at ? "actor" : "item" });
  const taken = lastTaker(desk.done(), `Actor.${at.actor}`, at.id);
  const may = checkClaim(cut, { actor: id, carrier: at.actor, item: at.id, quantity }, { sender, taken, coinsPerLb: coinsPerLb() });
  if (!may.ok) return { answer: may };
  const from = memberOf(cut, at.actor), to = memberOf(cut, id);
  const item = from.items.find(i => i.id === may.item);
  const dest = receiver(to);
  const intent = planMove({ requestId, kind: "claim", by: sender.id, now, how: "shared", knownBy: [id],
    from: giver(from), to: { [id]: dest }, gives: [{ id: item.id, to: id, quantity: may.quantity }] });
  const flag = intent.create[0]?.flag;
  // a stack it joined has the same list already (core/move.mjs canMerge)
  const knownBy = flag ? Object.keys(flag.knownBy) : dest.items.find(i => i.id === intent.raise[0].id).flag.knownBy;
  const answer = yes({ item: `${to.uuid}.Item.${(intent.create[0] ?? intent.raise[0]).id}`, name: item.name, quantity: may.quantity,
    from: { id: from.id, name: from.name }, to: { id, name: to.name }, over: may.over });
  return { record: { ...intent, answer,
    events: [event(requestId, 0, now, { kind: "taken", by: doer(to, sender), from: from.id, to: [id], items: [{ name: item.name, quantity: may.quantity }], knownBy })],
    chat: { whisper: audience(cut, knownBy), content: claimLine(answer, { byGM: doer(to, sender) === null }) } } };
}

/** The Party Purse a character carries themselves, if any. */
const ownPurse = m => m.items.find(isPurse) ?? null;

/**
 * "Somebody already took that" and "is empty" only when that is known: a GM's page that was loading when the
 * pile was made can hold it without its things (core drops what it hears too early), and says so (`unseen`).
 */
function notSeen(refused, pile, items, records) {
  const missing = refused.code === "ALREADY_LOOTED" ? items.filter(id => !pile.held.includes(id)) : [];
  if (!missing.length && !(refused.code === "EMPTY" && !pile.held.length)) return refused;
  const looted = lootedFrom(records, pile.actor);
  const known = missing.length ? missing.every(id => looted.includes(id)) : looted.length > 0;
  return known ? refused : no(refused.code, { ...refused.data, unseen: true });
}

/** One of the three loot buttons (plan 2.3). */
export function loot(request, { sender, now }, desk) {
  const { requestId, mode, items = null, pile: ref } = request;
  // an object here is not a document but whatever the sender made up: its items, its place, its uuid
  if (ref !== undefined && ref !== null && typeof ref !== "string") return refuse("BAD_ARGS", { what: "pile" });
  const cut = partyCut();
  const id = acting(cut, request.actor, sender);
  if (id === undefined) return refuse("BAD_ARGS", { what: "actor" });
  const doc = looterOf(request.actor, id);
  const looter = memberOf(cut, id) ?? (doc ? actorCut(doc) : null);
  const pile = pileCut(ref, id, { sig: true });
  const reach = reachOf(id, cut);
  const may = checkLoot(cut, { actor: id, mode, items }, { sender, pile, looter, reach });
  if (!may.ok) return { answer: notSeen(may, pile, items, desk.done()) };

  const map = byId(pile.items), perLb = coinsPerLb();
  const weightOf = i => (i.type === "container" ? totalWeight(i, pile.items, { coinsPerLb: perLb }) : i.weight);
  const near = mode === "share" ? may.inReach.map(x => memberOf(cut, x)) : [looter];
  const split = mode === "share"
    ? shareTheLoad({ random: seededRandom(requestId), looter: id, coins: may.coins, coinsPerLb: perLb, lightWeight: setting("lightWeight"),
      members: near.map(m => ({ id: m.id, ...m.load, counts: kindCounts(m.items) })),
      items: may.items.map(x => map.get(x)).map(i => ({ id: i.id, name: i.name, quantity: i.quantity, weight: weightOf(i), kind: kindOf(i), whole: i.type === "container" })) })
    : { gives: may.items.map(x => ({ id: x, to: id, quantity: map.get(x).quantity })), left: [], coins: coinCount(may.coins) ? { [id]: may.coins } : {},
      carried: { [id]: looter.load.carried + may.items.reduce((n, x) => n + weightOf(map.get(x)) * map.get(x).quantity, 0) + (perLb ? coinCount(may.coins) / perLb : 0) } };
  if (!split.gives.length && !Object.keys(split.coins).length) return { answer: yes({ mode, got: [], left: split.left.map(count), emptied: false }) };

  const knownBy = mode === "keep" ? [id] : may.inReach;
  const purse = mode === "carry" && coinCount(may.coins) ? ownPurse(looter) : null;
  const newPurse = mode === "carry" && coinCount(may.coins) && !purse ? { to: id, coins: may.coins } : null;
  const coins = [];
  if (purse) coins.push({ doc: `${looter.uuid}.Item.${purse.id}`, side: "in", have: purse.coins, coins: may.coins });
  else if (!newPurse) for (const m of near) if (split.coins[m.id]) coins.push({ doc: m.uuid, side: "in", have: m.coins, coins: split.coins[m.id] });
  if (coinCount(may.coins)) coins.push({ doc: pile.actor, side: "out", have: pile.coins, coins: may.coins });

  const intent = planMove({ requestId, kind: "loot", by: sender.id, now, how: mode === "keep" ? "private" : "shared", knownBy, coins, newPurse,
    from: { uuid: pile.actor, items: pile.items }, to: Object.fromEntries(near.map(m => [m.id, receiver(m)])), gives: split.gives });
  const flags = new Flags();
  if (purse) flags.set(looter, purse, rawFlag({ ...purse.flag, knownBy: withKnowers(purse.flag.knownBy, knownBy) }));

  const got = near.map(m => ({ id: m.id, name: m.name, items: split.gives.filter(g => g.to === m.id).map(g => ({ name: map.get(g.id).name, quantity: g.quantity })),
    coins: split.coins[m.id] ?? {}, over: loadOf(split.carried[m.id], m.load.limit).over })).filter(g => g.items.length || coinCount(g.coins));
  const after = { coins: items === null ? {} : pile.coins, items: pile.items.map(i => ({ ...i, quantity: intent.reduce.find(r => r.id === i.id)?.quantity ?? i.quantity })) };
  const answer = yes({ mode, got, left: split.left.map(count), emptied: isEmptied(after) });
  return { record: { ...intent, flags: flags.rows, answer, pile: { actor: pile.actor, token: pile.token },
    events: [event(requestId, 0, now, { kind: "looted", by: doer(looter, sender), from: pile.name, ...lootedBy(got), knownBy })],
    chat: { whisper: audience(cut, mode === "keep" ? [] : knownBy), content: lootLine({ mode, name: looter.name, pile: pile.name, got, left: answer.left }) } } };
}

/** Who got something of a loot, and what they got together, one line a name: its History line. */
function lootedBy(got) {
  const things = new Map(), coins = {};
  for (const { name, quantity } of got.flatMap(g => g.items)) things.set(name, (things.get(name) ?? 0) + quantity);
  for (const [d, n] of got.flatMap(g => Object.entries(g.coins))) coins[d] = (coins[d] ?? 0) + n;
  return { to: got.map(g => g.id), items: [...things].map(([name, quantity]) => ({ name, quantity })), coins };
}

/** Put coins in the party fund, or take them out (plan 2.6). */
export const fund = way => ({ requestId, purse: ref, coins: asked, actor }, { sender, now }) => {
  const cut = partyCut();
  const id = acting(cut, actor, sender), at = ref === undefined || ref === null ? null : itemAt(ref);
  if (id === undefined || (ref && !at)) return refuse("BAD_ARGS", { what: ref && !at ? "purse" : "actor" });
  const reach = reachOf(id, cut);
  const may = checkPurse(cut, { actor: id, carrier: at?.actor, purse: at?.id, coins: asked }, way, { sender, reach });
  if (!may.ok) return { answer: may };
  const m = memberOf(cut, id), carrier = memberOf(cut, may.carrier);
  const purse = carrier.items.find(i => i.id === may.purse) ?? null;
  const [taken, given] = way === "put" ? ["out", "in"] : ["in", "out"];
  const coins = [{ doc: m.uuid, side: taken, have: m.coins, coins: may.coins }];
  const uuid = purse && `${carrier.uuid}.Item.${purse.id}`;
  if (purse) coins.push({ doc: uuid, side: given, have: purse.coins, coins: may.coins });
  const intent = planMove({ requestId, kind: "fund", by: sender.id, now, how: "shared", knownBy: reach.inReach, gives: [], coins,
    from: { uuid: m.uuid, id, items: [] }, to: { [id]: { uuid: m.uuid, items: [] } }, newPurse: purse ? null : { to: id, coins: may.coins } });
  const [made] = intent.create;
  const knownBy = purse ? withKnowers(knownTo(purse, byId(carrier.items), carrier.id), []) : Object.keys(made.flag.knownBy);
  const answer = yes({ purse: uuid ?? `${carrier.uuid}.Item.${made.id}`, coins: purse ? coinsOf({ ...purse.coins, ...intent.coins.find(c => c.doc === uuid).set }) : made.coins });
  return { record: { ...intent, answer, chat: null,
    events: [event(requestId, 0, now, { kind: "fund", by: doer(m, sender), ...(way === "put" ? { from: id } : { to: [id] }), coins: may.coins, knownBy })] } };
};

/**
 * What a receiver who is gone, or whom some module lets have nothing, did not get stayed in the pile; with only a
 * Party Purse gone, just its coins. The ready-made chat line is dropped: it is no longer true.
 */
export function withoutLost({ answer = yes(), events = [], chat = null, ...record }, lost) {
  if (record.kind !== "loot" || !lost.length) return { answer, events, chat };
  const gone = g => lost.includes(`Actor.${g.id}`), noPurse = g => lost.some(uuid => uuid.startsWith(`Actor.${g.id}.Item.`));
  const got = answer.got.filter(g => !gone(g)).map(g => (noPurse(g) ? { ...g, coins: {} } : g)).filter(g => g.items.length || coinCount(g.coins));
  const left = [...answer.left, ...answer.got.filter(gone).flatMap(g => g.items)];
  return { answer: { ...answer, got, left }, events: got.length ? events.map(e => ({ ...e, ...lootedBy(got) })) : [], chat: null };
}
