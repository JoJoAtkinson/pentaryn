/**
 * pentaryn-stash core — the History tab (plan 2.4): the last 200 events, each shown only to those
 * who knew the item when it happened. PURE.
 *
 * @typedef {object} HistoryEvent  the `history` world setting is a list of these, oldest first
 * @property {string} id      `<request id>.<n>`: a second GM tab writing the same event adds nothing
 * @property {number} at      ms
 * @property {"shared"|"taken"|"looted"|"private"|"used"|"gone"|"told"|"fund"} kind
 * @property {string|null} by    root actor id of who did it
 * @property {string|null} from  root actor id (or a pile's name) it left
 * @property {string[]} to       root actor ids that got it, or were told
 * @property {{ name: string, quantity: number }[]} items  always the name players see
 * @property {Record<string, number>} coins
 * @property {string[]} knownBy  who knew the item then
 */

export const HISTORY_MAX = 200;
export const HISTORY_KINDS = Object.freeze(["shared", "taken", "looted", "private", "used", "gone", "told", "fund"]);

/** The log with `events` added: each id once, the newest `cap` kept. */
export function addHistory(log, events, cap = HISTORY_MAX) {
  const ids = new Set((log ?? []).map(e => e.id));
  const fresh = events.filter(e => !ids.has(e.id) && HISTORY_KINDS.includes(e.kind));
  return fresh.length ? [...(log ?? []), ...fresh].slice(-cap) : log ?? [];
}

/**
 * What one reader sees, newest first. `viewer` null: a GM, who sees all of it, or all that somebody of `party`
 * did, got, gave or knew of.
 */
export function historyFor(log, viewer, limit = HISTORY_MAX, party = null) {
  const about = e => party === null || [e.by, e.from, ...(e.to ?? []), ...(e.knownBy ?? [])].some(id => party.includes(id));
  return (log ?? []).filter(e => (viewer === null ? about(e) : e.knownBy?.includes(viewer))).slice(-limit).reverse();
}
