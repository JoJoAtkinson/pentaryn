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
 * Order of writes: intent → creates, raises and coins received → (decideIntent again) → markers →
 * reduces → deletes → coins given → history → intent done.
 *
 * A stamp remembers only the LAST move, and an absolute number written late undoes whatever was
 * written in between. So one tab at a time writes, one move at a time, and a move left open is
 * finished before the next one is planned: the steps are in the README, "Two sessions / who writes".
 */

import { hashId, newItemId } from "./ids.mjs";
import { byId, coinsOf, contentsOf, inUse } from "./item.mjs";
import { knownByMap, sinceOf, withKnowers } from "./known.mjs";
import { markerBack, markerFor } from "./markers.mjs";

/** The operation option on every stash write; dropbin's ledger skips a delete that carries it. */
export const MOVE_OPTION = "pentarynStash";

/**
 * @typedef {object} Intent  stored as JSON; ids and numbers only. The glue stores it inside a whole
 *   record (core/settle.mjs), whose History lines and answer carry the names players see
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
 * @property {{ to: string, id: string, parts: { source: string, take: number }[], was: number, quantity: number, take: number, since: number|null }[]} raise
 *   merge into the stack `id` on `to`: quantity is the absolute new number, take what `parts` add up
 *   to (two stacks on `from` may join the same one). Written with stackData
 * @property {{ id: string, was: number, quantity: number }[]} reduce  on `from`; quantity 0: delete, else stackData
 * @property {{ doc: string, side: "in"|"out", was: Record<string, number>, set: Record<string, number> }[]} coins
 *   doc: uuid of an actor or of a container item; set: absolute amounts. Written with coinData
 * @property {{ actor: string, marker: object }[]} mark      D&D Beyond markers to write whole (core/markers.mjs)
 * @property {{ actor: string, id: string }[]} unmark        markers to drop: all of it came back
 * @property {string|null} tab  the socket id of the tab that writes it; the glue fills it in as it stores the record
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
 * @param {{ uuid: string, id?: string, ddb?: boolean, items: import("./item.mjs").ItemCut[], markers?: object[] }} p.from
 *   items cut with `{ sig: true }`; id: the giving member's (none for a pile), who goes on knowing what
 *   they gave away; ddb: a D&D Beyond character, who keeps a marker for what leaves; markers: markerList
 * @param {Record<string, { uuid: string, items: import("./item.mjs").ItemCut[], markers?: object[] }>} p.to  by member id
 * @param {{ id: string, to: string, quantity: number }[]} p.gives  top-level items; a bag brings its contents
 * @param {"shared"|"private"} p.how
 * @param {string[]} [p.knownBy]  added to each item's own list (claim: the receiver); for kind "loot" the whole list (everyone in reach)
 * @param {{ doc: string, side: "in"|"out", have: Record<string, number>, coins: Record<string, number> }[]} [p.coins]
 * @param {{ to: string, coins: Record<string, number> }|null} [p.newPurse]  a Party Purse to make on
 *   that member with these coins in it (they have none yet); the coins still need their "out" row
 * @returns {Intent}
 */
export function planMove({ requestId, kind, by, now, from, to, gives, how, knownBy = [], coins = [], newPurse = null }) {
  const map = byId(from.items);
  const intent = { v: 1, id: requestId, kind, by, at: now, from: from.uuid, create: [], raise: [], reduce: [], coins: [], mark: [], unmark: [], tab: null, state: "open", result: null };
  const learns = from.id ? [...knownBy, from.id] : knownBy;
  const found = kind === "loot";                   // off a pile: who knew it before it was left there is old news (plan 3.1)
  const taken = new Map();                         // source id → pieces leaving
  const back = new Map();                          // `${receiver} ${ddb id}` → { actor, marker, n }: pieces coming home

  for (const g of gives) {
    const item = map.get(g.id);
    const receiver = to[g.to];
    const contents = contentsOf(item, from.items);
    taken.set(item.id, (taken.get(item.id) ?? 0) + g.quantity);
    const list = withKnowers(found ? [] : listOf(item, map), learns);
    const flag = flagFor(how, { existing: item.flag, now, knownBy: list, group: item.flag.group });
    const stack = item.type === "container" ? null : receiver.items.find(t => canMerge(t, item, flag));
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
      const newId = i => newItemId(requestId, i.id, receiver.uuid);
      intent.create.push({ to: receiver.uuid, id: newId(item), source: item.id, parent: null, quantity: g.quantity, flag });
      for (const i of parentsFirst(contents, map)) {
        const inner = i.flag.shared && how === "shared" && !found
          ? flagFor("shared", { existing: i.flag, now, knownBy: withKnowers(i.flag.knownBy, learns) })
          : flagFor("private", { existing: i.flag, now });
        intent.create.push({ to: receiver.uuid, id: newId(i), source: i.id, parent: newId(map.get(i.container)), quantity: i.quantity, flag: inner });
        taken.set(i.id, i.quantity);
      }
    }
    for (const i of [item, ...contents]) {
      const marker = i.ddb && receiver.markers?.find(m => m.id === i.ddb.id);
      if (!marker) continue;
      const key = `${receiver.uuid} ${marker.id}`;
      const row = back.get(key) ?? back.set(key, { actor: receiver.uuid, marker, n: 0 }).get(key);
      row.n += i === item ? g.quantity : i.quantity;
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
    const marker = from.ddb ? markerFor(item, now, { gone: n, part: quantity > 0, before: from.markers?.find(m => m.id === item.ddb?.id) }) : null;
    if (marker) intent.mark.push({ actor: from.uuid, marker });
  }
  for (const { actor, marker, n } of back.values()) {
    const left = markerBack(marker, n);
    if (left) intent.mark.push({ actor, marker: left });
    else intent.unmark.push({ actor, id: marker.id });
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
 * that made it, a second tab that takes over, and the active GM at login for whatever a reload left
 * open. Write its create, raise and "in" coin rows, ask again, then write the rest.
 *
 * Quantities come back recomputed from what is there now (somebody may have drunk a potion since),
 * still as absolute numbers: two tabs looking at the same world write the same thing. Nothing is
 * given that the source no longer has, and nothing is taken for a receiver who is gone.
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
  const waiting = id => source(id) !== null && !stamped(source(id));      // still to be reduced or deleted
  const arrived = c => seen.item(c.to, c.id) !== null;
  const raised = r => stamped(seen.item(r.to, r.id));
  const paid = c => stamped(seen.purse(c.doc));
  const coinsIn = intent.coins.filter(c => c.side === "in");
  const coinsOut = intent.coins.filter(c => c.side === "out");
  const result = (action, rows = {}) => ({ action, create: [], raise: [], reduce: [], coins: [], mark: [], unmark: [], lost: [], ...rows });

  const anyIn = intent.create.some(arrived) || intent.raise.some(raised) || coinsIn.some(paid);
  // The giving side is stamped only after everything arrived: once it is, nothing is given again. A
  // source that is merely gone proves nothing about the others: somebody else may have deleted it.
  const outBegun = coinsOut.some(paid) || intent.reduce.some(r => stamped(source(r.id)));
  if (!anyIn && !outBegun && !start) return result("undo");

  const free = new Map();                          // source id → pieces nobody was given yet
  const spend = (id, n) => {
    const got = Math.min(n, Math.max(0, free.get(id) ?? source(id).quantity));
    free.set(id, (free.get(id) ?? source(id).quantity) - n);
    return got;
  };
  for (const c of intent.create) if (c.source !== null && arrived(c) && waiting(c.source)) spend(c.source, c.quantity);
  for (const r of intent.raise) if (raised(r)) for (const p of r.parts) if (waiting(p.source)) spend(p.source, p.take);

  const kept = new Map();                          // source id → pieces that stay after all
  const keep = (id, n) => kept.set(id, (kept.get(id) ?? 0) + n);
  const lost = new Set();
  const create = [], raise = [];
  for (const c of intent.create) {
    if (c.source === null || arrived(c) || !waiting(c.source)) continue;
    if (!seen.actor(c.to)) {
      lost.add(c.to);
      keep(c.source, c.quantity);
    } else if (!outBegun) {
      const quantity = spend(c.source, c.quantity);
      if (quantity || !c.quantity) create.push({ ...c, quantity });
    }
  }
  for (const r of intent.raise) {
    const stack = seen.item(r.to, r.id);
    const parts = r.parts.filter(p => waiting(p.source));
    if (stamped(stack) || !parts.length) continue;
    if (!stack) {
      if (!seen.actor(r.to)) lost.add(r.to);
      for (const p of parts) keep(p.source, p.take);
    } else if (!outBegun) {
      const now = parts.map(p => ({ ...p, take: spend(p.source, p.take) })).filter(p => p.take);
      const take = now.reduce((n, p) => n + p.take, 0);
      if (take) raise.push({ ...r, parts: now, take, was: stack.quantity, quantity: stack.quantity + take });
    }
  }

  const reduce = [];
  for (const r of intent.reduce) {
    const n = r.was - r.quantity - (kept.get(r.id) ?? 0);
    if (!waiting(r.id) || (n <= 0 && (kept.has(r.id) || r.was > 0))) continue;      // an empty stack in a bag goes with it
    const now = source(r.id);
    reduce.push({ id: r.id, was: now.quantity, quantity: Math.max(0, now.quantity - n) });
  }

  // coins: what the giver has now, less what already arrived, is all there is to hand out
  const moved = (row, d) => row.set[d] - row.was[d];
  const purseRows = intent.create.filter(c => c.source === null);
  const left = {};
  for (const c of coinsOut) if (!paid(c)) for (const d of Object.keys(c.set)) left[d] = (left[d] ?? 0) + (seen.purse(c.doc)?.coins?.[d] ?? 0);
  const hand = (d, n) => {
    if (!coinsOut.length) return n;
    const got = Math.min(n, Math.max(0, left[d] ?? 0));
    left[d] = (left[d] ?? 0) - n;
    return got;
  };
  for (const c of coinsIn) if (paid(c)) for (const d of Object.keys(c.set)) hand(d, moved(c, d));
  for (const c of purseRows) if (arrived(c)) for (const d of Object.keys(c.coins)) hand(d, c.coins[d]);

  const unpaid = {};                               // coins for a receiver that is gone
  const owe = (d, n) => { unpaid[d] = (unpaid[d] ?? 0) + n; };
  const coins = [];
  for (const c of purseRows) {
    if (arrived(c)) continue;
    if (!seen.actor(c.to)) {
      lost.add(c.to);
      for (const d of Object.keys(c.coins)) owe(d, c.coins[d]);
    } else if (!outBegun) create.push({ ...c, coins: Object.fromEntries(Object.keys(c.coins).map(d => [d, hand(d, c.coins[d])])) });
  }
  for (const c of coinsIn) {
    const purse = seen.purse(c.doc);
    if (!purse) {
      lost.add(c.doc);
      for (const d of Object.keys(c.set)) owe(d, moved(c, d));
    } else if (!stamped(purse) && !outBegun) {
      const got = Object.fromEntries(Object.keys(c.set).map(d => [d, hand(d, moved(c, d))]));
      if (Object.values(got).some(n => n > 0)) coins.push(withCoins(c, purse, d => got[d]));
    }
  }
  for (const c of coinsOut) {
    const purse = seen.purse(c.doc);
    if (purse && !stamped(purse)) coins.push(withCoins(c, purse, d => Math.min(0, moved(c, d) + (unpaid[d] ?? 0))));
  }

  const rows = { create, raise, reduce, coins, mark: intent.mark.filter(m => !kept.has(m.marker.item)), unmark: intent.unmark, lost: [...lost] };
  if (create.length + raise.length + reduce.length + coins.length) return result("finish", rows);
  return anyIn || outBegun ? result("done", rows) : result("undo", { lost: [...lost] });
}

/**
 * The update of a stack that was added to or taken from, for one `raise` row or one `reduce` row
 * with something left: the new number, its stamp, and the freeze (plan 4: a stack that got looted
 * pieces, and the part of a stack left behind, are both safe from a D&D Beyond sync).
 */
export function stackData(row, requestId) {
  return { _id: row.id, "system.quantity": row.quantity, "flags.pentaryn-stash.stamp": requestId, "flags.ddbimporter.ignoreItemImport": true,
    ...(row.since ? { "flags.pentaryn-stash.since": row.since } : {}) };
}

/** The update of an actor's or a container's coins, for one `coins` row. */
export function coinData(row, requestId) {
  return { "flags.pentaryn-stash.stamp": requestId, ...Object.fromEntries(Object.entries(row.set).map(([d, n]) => [`system.currency.${d}`, n])) };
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
