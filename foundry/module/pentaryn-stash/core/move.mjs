/**
 * pentaryn-stash core — moving things exactly once (plan 5). PURE: it plans, a glue file writes.
 *
 * A query reaches every tab of the active GM, and a tab can reload half-way. So a move is written
 * down first (an Intent), every write in it can be repeated without harm, and what is left to do is
 * read off the world, never remembered:
 *   - a new item's id comes from the request id (core/ids.mjs) and is created with `keepId`;
 *   - a changed quantity or purse is written as an ABSOLUTE number in the same update as
 *     `flags.pentaryn-stash.stamp = <request id>`, so "already applied" can be read back;
 *   - a source is reduced or deleted only after everything it gives has arrived.
 *
 * Order of writes: intent → creates, raises, coins received, flag rows and the `given` note → (stillToDo
 * again, core/settle.mjs) → markers, reduces, coins given, deletes → history → intent done.
 *
 * A stamp remembers only the LAST move, and an absolute number written late undoes whatever was
 * written in between. So one tab at a time writes, one move at a time, and a move left open is
 * finished before the next one is planned: the steps are in the README, "Two sessions / who writes".
 *
 * Here: the plan. What of it is still to be done is core/decide.mjs, the data written core/move-data.mjs.
 */

import { hashId, newItemId } from "./ids.mjs";
import { byId, coinsOf, contentsOf, inUse, rawFlag, sellOf } from "./item.mjs";
import { sinceOf, withKnowers } from "./known.mjs";
import { markerBack, markerFor, matchesMarker } from "./markers.mjs";

/**
 * @typedef {object} Intent  stored as JSON; ids and numbers only. The glue stores it inside a whole
 *   record (core/settle.mjs), whose History lines and answer carry the names players see
 * @property {1} v
 * @property {string} id      the request id
 * @property {string} kind    "claim" | "loot" | "fund"; flags only: "share" | "unshare" | "tell" | "group"
 * @property {string} by      the user who asked
 * @property {number} at      ms
 * @property {string|null} from  uuid of the actor (or pile actor) the items leave; null: flags only
 * @property {{ to: string, id: string, source: string|null, parent: string|null, quantity: number, flag: object, coins?: object }[]} create
 *   to: actor uuid; id: the new item's _id; source: item id on `from`; parent: the new container's
 *   id; flag: the whole flags.pentaryn-stash object to write on the copy. Parents come first.
 *   source null: a new Party Purse holding `coins` (purseData), not a copy (copyData).
 * @property {{ to: string, id: string, parts: { source: string, take: number }[], was: number, quantity: number, take: number, since: number|null }[]} raise
 *   merge into the stack `id` on `to`: quantity is the absolute new number, take what `parts` add up
 *   to (two stacks on `from` may join the same one). Written with stackData
 * @property {{ id: string, was: number, quantity: number }[]} reduce  on `from`; quantity 0: delete, else stackData
 * @property {{ doc: string, side: "in"|"out", was: Record<string, number>, set: Record<string, number> }[]} coins
 *   doc: uuid of an actor or of a container item; set: absolute amounts. Written with coinData. One "out" row
 *   at most: decideIntent leaves all that lost receivers did not get on it, and on a second one it would again
 * @property {{ actor: string, marker: object, source?: string }[]} mark  D&D Beyond markers to write whole (core/markers.mjs);
 *   source: the item on `from` it is about, for the giver's: when that stays after all, decideIntent drops the row.
 *   A receiver's, which got smaller, has none, and its marker.item is never an item on `from`
 * @property {{ actor: string, id: string }[]} unmark        markers to drop: all of it came back
 * @property {import("./settle.mjs").FlagRow[]} flags  the freeze of what stays of a D&D Beyond row; written with the first half
 * @property {true} [given]   written on the record as the last thing of the first half: every receiver has their part
 * @property {string|null} tab  the socket id of the tab that writes it; the glue fills it in as it stores the record
 * @property {"open"|"done"} state
 * @property {object|null} result  the answer, once done: a repeated request gets it again
 */

/** What the copy's stash flag is, by how it travels. */
export function flagFor(how, { existing, now, knownBy = [] }) {
  return rawFlag({ shared: how === "shared", since: sinceOf(existing?.since, now), knownBy, group: existing?.group, purse: existing?.purse });
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * May `moved` be added to the stack `target`? Only the same item, the same sharing and the same
 * list (plan 3.1), and the same D&D Beyond row (or none); the target loose and not in use; both in To sell or
 * neither. `flag`: what the moved one's flag will be, in the shape it is stored in (flagFor); `uuid`: the target's.
 */
export function canMerge(target, moved, flag, uuid) {
  if (!target.sig || target.sig !== moved.sig) return false;
  if (target.type === "container" || target.container || inUse(target)) return false;
  if ((target.ddb?.id ?? null) !== (moved.ddb?.id ?? null)) return false;
  return target.flag.shared === (flag.shared === true)
    && (sellOf(target, uuid) !== null) === (flag.sell !== undefined)
    && (target.flag.group ?? null) === (flag.group ?? null)
    && sameList(target.flag.knownBy, Object.keys(flag.knownBy ?? {}).sort());
}

/** `flag` for the copy `uuid`, in To sell when `item` was: at its old place in the order. */
const stillForSale = (flag, item, was, uuid) => {
  const sell = sellOf(item, was);
  return sell ? { ...flag, sell: { ...sell, of: uuid } } : flag;
};

/** `coins` added to (`sign` 1) or taken from (-1) a purse: `{ was, set }` for the denominations touched. */
function coinChange(have, coins, sign) {
  const was = {}, set = {};
  for (const [d, n] of Object.entries(coins)) {
    was[d] = have?.[d] ?? 0;
    set[d] = was[d] + sign * n;
  }
  return { was, set };
}

/**
 * Plan one move.
 * @param {object} p
 * @param {string} p.requestId  @param {string} p.kind  @param {string} p.by  @param {number} p.now
 * @param {{ uuid: string, id?: string, ddb?: boolean, items: import("./item.mjs").ItemCut[], markers?: object[] }} p.from
 *   items cut with `{ sig: true }`; id: the giving member's (none for a pile), who goes on knowing what
 *   they gave away; ddb: a D&D Beyond character, who keeps a marker for what leaves; markers: markerList
 * @param {Record<string, { uuid: string, items: import("./item.mjs").ItemCut[], markers?: object[] }>} p.to  by member id
 * @param {{ id: string, to: string, quantity: number }[]} p.gives  a bag brings its contents; a thing
 *   given out of a bag arrives loose
 * @param {"shared"|"private"} p.how
 * @param {string[]} [p.knownBy]  added to each item's own list (claim: the receiver); for kind "loot" the whole list (everyone in reach)
 * @param {{ doc: string, side: "in"|"out", have: Record<string, number>, coins: Record<string, number> }[]} [p.coins]
 * @param {{ to: string, coins: Record<string, number> }|null} [p.newPurse]  a Party Purse to make on
 *   that member with these coins in it (they have none yet); the coins still need their "out" row
 * @returns {Intent}
 */
export function planMove({ requestId, kind, by, now, from, to, gives, how, knownBy = [], coins = [], newPurse = null }) {
  const map = byId(from.items);
  const intent = { v: 1, id: requestId, kind, by, at: now, from: from.uuid, create: [], raise: [], reduce: [], coins: [], mark: [], unmark: [], flags: [], tab: null, state: "open", result: null };
  const learns = from.id ? [...knownBy, from.id] : knownBy;
  const found = kind === "loot";                   // off a pile: who knew it before it was left there is old news (plan 3.1)
  const taken = new Map();                         // source id → pieces leaving
  const back = new Map();                          // `${receiver} ${ddb id}` → { actor, marker, n, item }: pieces coming home

  for (const g of gives) {
    const item = map.get(g.id);
    const receiver = to[g.to];
    const contents = contentsOf(item, from.items);
    taken.set(item.id, (taken.get(item.id) ?? 0) + g.quantity);
    const list = withKnowers(found ? [] : listOf(item, map), learns);
    const newId = i => newItemId(requestId, i.id, receiver.uuid);
    const marked = (i, plain) => stillForSale(plain, i, `${from.uuid}.Item.${i.id}`, `${receiver.uuid}.Item.${newId(i)}`);
    const flag = marked(item, flagFor(how, { existing: item.flag, now, knownBy: list }));
    const stack = item.type === "container" ? null : receiver.items.find(t => canMerge(t, item, flag, `${receiver.uuid}.Item.${t.id}`));
    if (stack) {
      const earlier = intent.raise.find(r => r.to === receiver.uuid && r.id === stack.id);
      if (earlier) {
        earlier.quantity += g.quantity;
        earlier.take += g.quantity;
        earlier.since = Math.max(earlier.since ?? 0, flag.since);
        earlier.parts.push({ source: item.id, take: g.quantity });
      } else {
        intent.raise.push({ to: receiver.uuid, id: stack.id, parts: [{ source: item.id, take: g.quantity }], was: stack.quantity,
          quantity: stack.quantity + g.quantity, take: g.quantity, since: Math.max(stack.flag.since ?? 0, flag.since) || null });
      }
    } else {
      intent.create.push({ to: receiver.uuid, id: newId(item), source: item.id, parent: null, quantity: g.quantity, flag });
      for (const i of parentsFirst(contents, map)) {
        const inner = i.flag.shared && how === "shared" && !found
          ? flagFor("shared", { existing: i.flag, now, knownBy: withKnowers(i.flag.knownBy, learns) })
          : flagFor("private", { existing: i.flag, now });
        intent.create.push({ to: receiver.uuid, id: newId(i), source: i.id, parent: newId(map.get(i.container)), quantity: i.quantity, flag: marked(i, inner) });
        taken.set(i.id, i.quantity);
      }
    }
    for (const i of [item, ...contents]) {
      const marker = i.ddb && receiver.markers?.find(m => m.id === i.ddb.id);
      if (!marker) continue;
      const key = `${receiver.uuid} ${marker.id}`;
      const row = back.get(key) ?? back.set(key, { actor: receiver.uuid, marker, n: 0 }).get(key);
      row.n += i === item ? g.quantity : i.quantity;
      row.item = receiver.items.some(x => x.id === marker.item) ? marker.item : stack?.id ?? newId(i);
    }
  }

  if (newPurse) {
    const { uuid } = to[newPurse.to];
    intent.create.push({ to: uuid, id: hashId("purse", requestId, uuid), source: null, parent: null, quantity: 1,
      flag: { ...flagFor("shared", { now, knownBy: withKnowers(knownBy, [newPurse.to]) }), purse: true }, coins: coinsOf(newPurse.coins) });
  }
  for (const [id, n] of taken) {
    const item = map.get(id);
    const quantity = item.quantity - n;
    if (quantity < 0) throw new RangeError(`planMove: ${id} gives ${n} of ${item.quantity}`);
    intent.reduce.push({ id, was: item.quantity, quantity });
  }
  if (from.ddb) markRows(intent, from, map, taken, now);
  for (const { actor, marker, n, item } of back.values()) {
    const left = markerBack(marker, n, item);
    if (left) intent.mark.push({ actor, marker: left });
    else intent.unmark.push({ actor, id: marker.id });
  }
  for (const c of coins) {
    const moved = coinsOf(c.coins);
    if (Object.keys(moved).length) intent.coins.push({ doc: c.doc, side: c.side, ...coinChange(c.have, moved, c.side === "in" ? 1 : -1) });
  }
  return intent;
}

/**
 * One marker per D&D Beyond row, however many of its stacks leave. What stays of the row, in whichever
 * stack, is frozen: else the next correction run would take it for a sync's copy. The marker names what stays
 * as its `item`, so that it is spared even if somebody unfreezes it.
 * @param {{ mark: object[], flags: object[] }} intent  the rows are added to these two
 * @param {{ uuid: string, items: import("./item.mjs").ItemCut[], markers?: object[] }} from
 * @param {Map<string, import("./item.mjs").ItemCut>} map  byId(from.items)
 * @param {Map<string, number>} taken  item id → pieces leaving
 */
export function markRows(intent, from, map, taken, now) {
  const leaving = [...taken.keys()].map(id => map.get(id)).filter(i => i.ddb && !i.ddb.action);
  for (const [id, stacks] of Map.groupBy(leaving, i => i.ddb.id)) {
    const [item] = stacks;
    const stays = from.items.filter(i => i.ddb?.id === id && !i.ddb.action && (taken.has(i.id) ? i.quantity > taken.get(i.id) : i.frozen || matchesMarker(i, item.ddb)));
    for (const i of stays) if (!i.frozen && !taken.has(i.id)) intent.flags.push({ actor: from.uuid, id: i.id, want: null, freeze: true });
    const gone = stacks.reduce((n, i) => n + taken.get(i.id), 0);
    const marker = markerFor(item, now, { gone, part: stays.length > 0, before: from.markers?.find(m => m.id === id) });
    intent.mark.push({ actor: from.uuid, marker: { ...marker, item: stays[0]?.id ?? item.id }, source: item.id });
  }
}

/** An item's own list, or that of the shared bag it leaves. */
function listOf(item, map) {
  const lists = [];
  const seen = new Set();
  for (let cur = item; cur && !seen.has(cur); cur = cur.container ? map.get(cur.container) : null) {
    seen.add(cur);
    if (cur.flag.shared) lists.push(...cur.flag.knownBy);
  }
  return [...new Set(lists)].sort();
}

/** Bag contents ordered so a container always comes before what is in it. */
function parentsFirst(contents, map) {
  const depth = i => {
    let n = 0;
    for (let cur = i; cur?.container && n < 20; cur = map.get(cur.container)) n++;
    return n;
  };
  return [...contents].sort((a, b) => depth(a) - depth(b));
}
