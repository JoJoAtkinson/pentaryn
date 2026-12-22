/**
 * pentaryn-stash core — the whole record of one request, and what of it is still to be written. PURE.
 *
 * A record is an Intent (core/move.mjs) with, for the glue:
 *   flags    stash flags to write on items that stay where they are (share, private, tell, Move to…)
 *   pile     { actor, token }: the pile it was taken from
 *   events   the History lines · chat  { whisper, content } | null · answer  what the caller is told
 * so any tab of the active GM can finish it, also after a reload. Names in it are those players see.
 */

import { decideIntent } from "./move.mjs";
import { knownByMap } from "./known.mjs";
import { stashFlag } from "./item.mjs";

/** An ItemCut's flag as it is stored: absent keys left out, and the stamp, which belongs to the moves. */
export function rawFlag({ shared, since, knownBy, group, purse }) {
  return { ...(shared ? { shared: true, knownBy: knownByMap(knownBy) } : {}), ...(since === null ? {} : { since }), ...(group ? { group } : {}), ...(purse ? { purse: true } : {}) };
}

/**
 * @typedef {{ actor: string, id: string, want: object|null, freeze: boolean }} FlagRow
 *   actor: uuid; want: the flags.pentaryn-stash object without its stamp, null: leave it; freeze: against a D&D Beyond sync
 */

/** Is this row there already? */
export function flagApplied(row, item) {
  if (row.freeze && !item.frozen) return false;
  if (row.want === null) return true;
  const plain = f => JSON.stringify(rawFlag(f));
  return plain(stashFlag({ flags: { "pentaryn-stash": row.want } })) === plain(item.flag);
}

const ROWS = ["create", "raise", "reduce", "coins"];
export const isMove = record => ROWS.some(k => record[k]?.length);

/** A record that only writes flags. */
export function flagRecord({ requestId, kind, by, now, flags }) {
  return { v: 1, id: requestId, kind, by, at: now, from: null, create: [], raise: [], reduce: [], coins: [], mark: [], unmark: [], flags, tab: null, state: "open", result: null };
}

/**
 * `decideIntent` for a whole record: the same answer, with `flags`, the flag rows still to write.
 * @param {object} seen  decideIntent's, and `flag(uuid, id)` → ItemCut | null
 */
export function stillToDo(record, seen, { start = false } = {}) {
  const all = record.flags ?? [];
  const flags = all.filter(r => {
    const item = seen.flag(r.actor, r.id);
    return item && !flagApplied(r, item);
  });
  if (isMove(record)) {
    const d = decideIntent(record, seen, { start });
    if (d.action === "undo") return { ...d, flags: [] };
    return { ...d, action: flags.length ? "finish" : d.action, flags };
  }
  const none = { create: [], raise: [], reduce: [], coins: [], mark: [], unmark: [], lost: [] };
  if (!flags.length) return { ...none, action: "done", flags };
  return start || flags.length < all.length ? { ...none, action: "finish", flags } : { ...none, action: "undo", flags: [] };
}

/** Does anybody still have to receive something? Until then nothing may be taken away. */
export const isGiving = d => d.create.length + d.raise.length + d.flags.length > 0 || d.coins.some(c => c.side === "in");

/** The actors and purses a decision still has to give something to. */
export const receiversOf = d => new Set([...d.create.map(c => c.to), ...d.raise.map(r => r.to), ...d.coins.filter(c => c.side === "in").map(c => c.doc)]);

/**
 * The same world with some receivers taken for gone: a create or update some other module vetoes will
 * never arrive, so its part stays with the giver. What did arrive is still seen.
 * @param {Set<string>} stuck  actor and purse uuids
 */
export function withoutReceivers(seen, record, stuck) {
  if (!stuck.size) return seen;
  const mine = x => (x?.stamp === record.id ? x : null);
  const made = new Set(record.create.map(c => c.id));
  return { ...seen,
    actor: uuid => !stuck.has(uuid) && seen.actor(uuid),
    item: (uuid, id) => (stuck.has(uuid) && uuid !== record.from && !made.has(id) ? mine(seen.item(uuid, id)) : seen.item(uuid, id)),
    purse: uuid => (stuck.has(uuid) && uuid !== record.from ? mine(seen.purse(uuid)) : seen.purse(uuid)),
    flag: (uuid, id) => (stuck.has(uuid) ? null : seen.flag(uuid, id)) };
}

/** Which of two open records goes first, the same in every tab. */
export const goesBefore = (a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Ids that left a pile whole by a loot button. @param {object[]} records  finished ones */
export const lootedFrom = (records, pile) => records.filter(r => r.kind === "loot" && r.state === "done" && r.result?.ok && r.from === pile)
  .flatMap(r => r.reduce.filter(x => x.quantity === 0).map(x => x.id));

/**
 * Who took this item off its carrier last, for "Marwen already took it".
 * @param {object[]} records  finished ones
 * @returns {{ by: string, knownBy: string[] }|null}
 */
export function lastTaker(records, carrier, itemId) {
  const hit = records.filter(r => r.kind === "claim" && r.state === "done" && r.result?.ok && r.from === carrier && r.reduce.some(x => x.id === itemId && x.quantity === 0))
    .sort(goesBefore).at(-1);
  return hit ? { by: hit.result.to.name, knownBy: hit.events?.[0]?.knownBy ?? [] } : null;
}
