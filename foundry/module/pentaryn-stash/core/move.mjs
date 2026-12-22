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
 * Order of writes: intent → creates, raises and coins received → markers → reduces and coins given
 * → history → intent done.
 */

import { hashId, newItemId } from "./ids.mjs";
import { byId, coinsOf, contentsOf, inUse } from "./item.mjs";
import { knownByMap, sinceOf, withKnowers } from "./known.mjs";
import { markerFor } from "./markers.mjs";

/** The operation option on every stash write; dropbin's ledger skips a delete that carries it. */
export const MOVE_OPTION = "pentarynStash";

/**
 * @typedef {object} Intent  stored as JSON; ids and numbers only, never a name
 * @property {1} v
 * @property {string} id      the request id
 * @property {string} kind    "claim" | "loot" | "fund"
 * @property {string} by      the user who asked
 * @property {number} at      ms
 * @property {string} from    uuid of the actor (or pile actor) the items leave
 * @property {{ to: string, id: string, source: string|null, parent: string|null, quantity: number, flag: object, coins?: object }[]} create
 *   to: actor uuid; id: the new item's _id; source: item id on `from`; parent: the new container's
 *   id; flag: the whole flags.pentaryn-stash object to write on the copy. Parents come first.
 *   source null: a new Party Purse holding `coins` (purseData), not a copy (copyData).
 * @property {{ to: string, id: string, source: string, was: number, quantity: number, take: number, since: number|null }[]} raise
 *   merge into the stack `id` on `to`: quantity is the absolute new number
 * @property {{ id: string, was: number, quantity: number }[]} reduce  on `from`; quantity 0: delete
 * @property {{ doc: string, side: "in"|"out", was: Record<string, number>, set: Record<string, number> }[]} coins
 *   doc: uuid of an actor or of a container item; set: absolute amounts
 * @property {{ actor: string, marker: object }[]} mark      D&D Beyond markers to leave (core/markers.mjs)
 * @property {{ actor: string, id: string }[]} unmark        markers to drop: the item came back
 * @property {"open"|"done"} state
 * @property {object|null} result  the answer, once done: a repeated request gets it again
 */

/** What the copy's stash flag is, by how it travels. */
export function flagFor(how, { existing, now, knownBy = [], group }) {
  const flag = { since: sinceOf(existing?.since, now) };
  const g = group ?? existing?.group;
  if (g) flag.group = g;
  if (existing?.purse) flag.purse = true;
  if (how === "shared") Object.assign(flag, { shared: true, knownBy: knownByMap(knownBy) });
  return flag;
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * May `moved` be added to the stack `target`? Only the same item, the same sharing and the same
 * list (plan 3.1), both loose, neither in use, and the same D&D Beyond row (or none).
 */
export function canMerge(target, moved, flag) {
  if (!target.sig || target.sig !== moved.sig) return false;
  if (target.type === "container" || target.container || inUse(target)) return false;
  if ((target.ddb?.id ?? null) !== (moved.ddb?.id ?? null)) return false;
  return target.flag.shared === (flag.shared === true)
    && (target.flag.group ?? null) === (flag.group ?? null)
    && sameList(target.flag.knownBy, Object.keys(flag.knownBy ?? {}).sort());
}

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
 * @param {{ uuid: string, id?: string, ddb?: boolean, items: import("./item.mjs").ItemCut[] }} p.from
 *   items cut with `{ sig: true }`; ddb: a D&D Beyond character, who keeps a marker for what leaves whole
 * @param {Record<string, { uuid: string, items: import("./item.mjs").ItemCut[], markers?: string[] }>} p.to  by member id
 * @param {{ id: string, to: string, quantity: number }[]} p.gives  top-level items; a bag brings its contents
 * @param {"shared"|"private"} p.how
 * @param {string[]} [p.knownBy]  added to each item's own list (claim: the receiver; loot: everyone in reach)
 * @param {{ doc: string, side: "in"|"out", have: Record<string, number>, coins: Record<string, number> }[]} [p.coins]
 * @param {{ to: string, coins: Record<string, number> }|null} [p.newPurse]  a Party Purse to make on
 *   that member with these coins in it (they have none yet); the coins still need their "out" row
 * @returns {Intent}
 */
export function planMove({ requestId, kind, by, now, from, to, gives, how, knownBy = [], coins = [], newPurse = null }) {
  const map = byId(from.items);
  const intent = { v: 1, id: requestId, kind, by, at: now, from: from.uuid, create: [], raise: [], reduce: [], coins: [], mark: [], unmark: [], state: "open", result: null };
  const taken = new Map();                         // source id → pieces leaving

  for (const g of gives) {
    const item = map.get(g.id);
    const receiver = to[g.to];
    const contents = contentsOf(item, from.items);
    taken.set(item.id, (taken.get(item.id) ?? 0) + g.quantity);
    const list = withKnowers(listOf(item, map), knownBy);
    const flag = flagFor(how, { existing: item.flag, now, knownBy: list, group: item.flag.group });
    const stack = item.type === "container" ? null : receiver.items.find(t => canMerge(t, item, flag));
    if (stack) {
      const earlier = intent.raise.find(r => r.to === receiver.uuid && r.id === stack.id);
      if (earlier) {
        earlier.quantity += g.quantity;
        earlier.take += g.quantity;
      } else {
        intent.raise.push({ to: receiver.uuid, id: stack.id, source: item.id, was: stack.quantity,
          quantity: stack.quantity + g.quantity, take: g.quantity, since: Math.max(stack.flag.since ?? 0, flag.since) || null });
      }
    } else {
      const newId = i => newItemId(requestId, i.id, receiver.uuid);
      intent.create.push({ to: receiver.uuid, id: newId(item), source: item.id, parent: null, quantity: g.quantity, flag });
      for (const i of parentsFirst(contents, map)) {
        const inner = i.flag.shared && how === "shared"
          ? flagFor("shared", { existing: i.flag, now, knownBy: withKnowers(i.flag.knownBy, knownBy) })
          : flagFor("private", { existing: i.flag, now });
        intent.create.push({ to: receiver.uuid, id: newId(i), source: i.id, parent: newId(map.get(i.container)), quantity: i.quantity, flag: inner });
        taken.set(i.id, i.quantity);
      }
    }
    for (const i of [item, ...contents]) {
      if (i.ddb && receiver.markers?.includes(i.ddb.id)) intent.unmark.push({ actor: receiver.uuid, id: i.ddb.id });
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
    const marker = quantity === 0 && from.ddb ? markerFor(item, now) : null;
    if (marker) intent.mark.push({ actor: from.uuid, marker });
  }
  for (const c of coins) {
    const moved = coinsOf(c.coins);
    if (Object.keys(moved).length) intent.coins.push({ doc: c.doc, side: c.side, ...coinChange(c.have, moved, c.side === "in" ? 1 : -1) });
  }
  return intent;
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

/**
 * What an intent still needs, read off the world: the ONE path every tab writes through — the tab
 * that made it, a second tab that got the same request, and the active GM at login for whatever a
 * reload left open. Write exactly the rows it returns, in the order above, then ask nothing more.
 *
 * Quantities come back recomputed from what is there now (somebody may have drunk a potion since),
 * still as absolute numbers: two tabs looking at the same world write the same thing.
 *
 * @param {Intent} intent
 * @param {object} seen
 * @param {(uuid: string) => boolean} seen.actor   does this receiving actor still exist
 * @param {(uuid: string, id: string) => { quantity: number, stamp: string|null }|null} seen.item
 * @param {(uuid: string) => { coins: Record<string, number>, stamp: string|null }|null} seen.purse
 *   the coins and stamp of an actor or container item
 * @param {{ start?: boolean }} [opts]  start: the request is being answered now, so an intent of
 *   which nothing arrived yet is begun. At login (the default) such an intent never happened: undo.
 * @returns {{ action: "finish"|"undo"|"done", create: object[], raise: object[], reduce: object[], coins: object[],
 *   mark: object[], unmark: object[], lost: string[] }}
 *   done: every row is written, close the record; undo: nothing happened, drop the record; lost:
 *   receivers that are gone (their part stays with the giver).
 */
export function decideIntent(intent, seen, { start = false } = {}) {
  const stamped = x => x?.stamp === intent.id;
  const source = id => seen.item(intent.from, id);
  const arrived = c => seen.item(c.to, c.id) !== null;
  const raised = r => stamped(seen.item(r.to, r.id));
  const paid = c => stamped(seen.purse(c.doc));
  const coinsIn = intent.coins.filter(c => c.side === "in");
  const coinsOut = intent.coins.filter(c => c.side === "out");
  const result = (action, rows = {}) => ({ action, create: [], raise: [], reduce: [], coins: [], mark: [], unmark: [], lost: [], ...rows });

  const anyIn = intent.create.some(arrived) || intent.raise.some(raised) || coinsIn.some(paid);
  // sources are only touched after everything arrived: once one is, nothing is created again
  const outBegun = coinsOut.some(paid) || intent.reduce.some(r => (source(r.id) ? stamped(source(r.id)) : anyIn));
  if (!anyIn && !outBegun && !start) return result("undo");

  const kept = new Map();                          // source id → pieces that stay after all
  const keep = (id, n) => kept.set(id, (kept.get(id) ?? 0) + n);
  const unpaid = {};                               // coins for a receiver that is gone
  const owe = (coins, n = d => coins[d]) => {
    for (const d of Object.keys(coins)) unpaid[d] = (unpaid[d] ?? 0) + n(d);
  };
  const create = [], raise = [], lost = new Set();
  if (!outBegun) {
    for (const c of intent.create) {
      if (arrived(c) || (c.source !== null && !source(c.source))) continue;
      if (seen.actor(c.to)) create.push(c);
      else {
        lost.add(c.to);
        if (c.source !== null) keep(c.source, c.quantity);
        owe(c.coins ?? {});
      }
    }
    for (const r of intent.raise) {
      const stack = seen.item(r.to, r.id);
      if (stamped(stack) || !source(r.source)) continue;
      if (stack) raise.push({ ...r, was: stack.quantity, quantity: stack.quantity + r.take });
      else {
        if (!seen.actor(r.to)) lost.add(r.to);
        keep(r.source, r.take);
      }
    }
  }

  const reduce = [];
  for (const r of intent.reduce) {
    const now = source(r.id);
    const n = r.was - r.quantity - (kept.get(r.id) ?? 0);
    if (!now || stamped(now) || n <= 0) continue;
    reduce.push({ id: r.id, was: now.quantity, quantity: Math.max(0, now.quantity - n) });
  }

  const coins = [];
  for (const c of coinsIn) {
    const purse = seen.purse(c.doc);
    const moved = d => c.set[d] - c.was[d];
    if (!purse) {
      lost.add(c.doc);
      owe(c.set, moved);
    } else if (!stamped(purse) && !outBegun) coins.push(withCoins(c, purse, moved));
  }
  for (const c of coinsOut) {
    const purse = seen.purse(c.doc);
    if (purse && !stamped(purse)) coins.push(withCoins(c, purse, d => c.set[d] - c.was[d] + (unpaid[d] ?? 0)));
  }

  const mark = intent.mark.filter(m => !(kept.get(m.marker.item) > 0));
  const rows = { create, raise, reduce, coins, mark, unmark: intent.unmark, lost: [...lost] };
  if (create.length + raise.length + reduce.length + coins.length) return result("finish", rows);
  return anyIn || outBegun ? result("done", rows) : result("undo", { lost: [...lost] });
}

/** A coin row against the purse as it is now. */
function withCoins(row, purse, change) {
  const was = {}, set = {};
  for (const d of Object.keys(row.set)) {
    was[d] = purse.coins?.[d] ?? 0;
    set[d] = Math.max(0, was[d] + change(d));
  }
  return { ...row, was, set };
}

/**
 * The source data of a moved copy (plan 5, "on every create"): not equipped, attuned or prepared,
 * the container link remapped, our flag written whole, frozen against a D&D Beyond sync.
 * @param {object} raw  item.toObject() of the source
 * @param {{ id: string, parent: string|null, quantity: number, flag: object }} row  an Intent `create` row
 */
export function copyData(raw, row) {
  const data = structuredClone(raw);
  for (const key of ["ownership", "folder", "sort"]) delete data[key];
  data._id = row.id;
  data.system = { ...data.system, quantity: row.quantity, container: row.parent };
  for (const key of ["equipped", "attuned"]) if (key in data.system) data.system[key] = false;
  if ("prepared" in data.system) data.system.prepared = typeof data.system.prepared === "number" ? 0 : false;
  data.flags = { ...data.flags, "pentaryn-stash": structuredClone(row.flag),
    ddbimporter: { ...data.flags?.ddbimporter, ignoreItemImport: true } };
  return data;
}

/**
 * A new Party Purse (plan 2.6): an ordinary container, weightless itself, its coins counting.
 * @param {{ id: string, flag: object, coins: Record<string, number> }} row  a `source: null` create row
 * @param {{ name: string, img: string }} look
 */
export function purseData(row, { name, img }) {
  return { _id: row.id, name, img, type: "container",
    system: { quantity: 1, weight: { value: 0, units: "lb" }, currency: { ...row.coins }, container: null },
    flags: { "pentaryn-stash": structuredClone(row.flag), ddbimporter: { ignoreItemImport: true } } };
}
