/**
 * pentaryn-stash core — what a planned move still needs, read off the world. PURE.
 *
 * The other half of core/move.mjs, whose header says why a move can be stopped anywhere and finished
 * by another tab: the plan says what should happen, this says which of its rows are not there yet.
 */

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
 * @param {{ start?: boolean, given?: boolean }} [opts]  start: the request is being answered now, so an
 *   intent of which nothing arrived yet is begun. At login (the default) such an intent never happened: undo.
 *   given: the record says that everything was given. What a receiver who is still there no longer has was
 *   used up since: it counts as arrived.
 * @returns {{ action: "finish"|"undo"|"done", create: object[], raise: object[], reduce: object[], coins: object[],
 *   mark: object[], unmark: object[], lost: string[] }}
 *   done: every row is written, close the record; undo: nothing happened, drop the record; lost:
 *   receivers that are gone (their part stays with the giver). mark and unmark are what is right, written or
 *   not: core/settle.mjs stillToDo drops those that are there. Its flag rows are stillToDo's business too.
 */
export function decideIntent(intent, seen, { start = false, given = false } = {}) {
  const stamped = x => x?.stamp === intent.id;
  const source = id => seen.item(intent.from, id);
  const waiting = id => source(id) !== null && !stamped(source(id));      // still to be reduced or deleted
  const had = uuid => given && seen.actor(uuid);
  const arrived = c => seen.item(c.to, c.id) !== null || had(c.to);
  const raised = r => stamped(seen.item(r.to, r.id)) || had(r.to);
  const paid = c => stamped(seen.purse(c.doc)) || (c.side === "in" && had(c.doc.split(".Item.")[0]));
  const coinsIn = intent.coins.filter(c => c.side === "in");
  const coinsOut = intent.coins.filter(c => c.side === "out");            // one at most: see `unpaid`
  const result = (action, rows = {}) => ({ action, create: [], raise: [], reduce: [], coins: [], mark: [], unmark: [], lost: [], ...rows });

  const anyIn = given || intent.create.some(arrived) || intent.raise.some(raised) || coinsIn.some(paid);
  // The giving side is stamped only after everything arrived: once it is, nothing is given again. A
  // source that is merely gone proves nothing about the others: somebody else may have deleted it. What is
  // not there by then never will be (another module vetoed it), and stays with the giver.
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
    if (outBegun || !seen.actor(c.to)) {
      lost.add(c.to);
      keep(c.source, c.quantity);
    } else {
      const quantity = spend(c.source, c.quantity);
      if (quantity || !c.quantity) create.push({ ...c, quantity });
    }
  }
  for (const r of intent.raise) {
    const stack = seen.item(r.to, r.id);
    const parts = r.parts.filter(p => waiting(p.source));
    if (raised(r) || !parts.length) continue;
    if (outBegun || !stack) {
      if (outBegun || !seen.actor(r.to)) lost.add(r.to);
      for (const p of parts) keep(p.source, p.take);
    } else {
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
    if (outBegun || !seen.actor(c.to)) {
      lost.add(c.to);
      for (const d of Object.keys(c.coins)) owe(d, c.coins[d]);
    } else create.push({ ...c, coins: Object.fromEntries(Object.keys(c.coins).map(d => [d, hand(d, c.coins[d])])) });
  }
  for (const c of coinsIn) {
    if (paid(c)) continue;
    const purse = seen.purse(c.doc);
    if (outBegun || !purse) {
      lost.add(c.doc);
      for (const d of Object.keys(c.set)) owe(d, moved(c, d));
    } else {
      const got = Object.fromEntries(Object.keys(c.set).map(d => [d, hand(d, moved(c, d))]));
      if (Object.values(got).some(n => n > 0)) coins.push(withCoins(c, purse, d => got[d]));
    }
  }
  for (const c of coinsOut) {
    const purse = seen.purse(c.doc);
    if (purse && !stamped(purse)) coins.push(withCoins(c, purse, d => Math.min(0, moved(c, d) + (unpaid[d] ?? 0))));
  }

  const rows = { create, raise, reduce, coins, mark: intent.mark.filter(m => !kept.has(m.source ?? m.marker.item)), unmark: intent.unmark, lost: [...lost] };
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
