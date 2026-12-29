/**
 * pentaryn-stash core — who has met whom: whom a character's Party tab lists. PURE.
 *
 * Two characters have met once they have been in reach of each other (core/reach.mjs, a chain counts). The
 * active GM's client records it on both (`flags.pentaryn-stash.met`, a map by root actor id, so writes that
 * cross merge). It decides only who is LISTED there to be ticked (core/party.mjs): what a character knows, may
 * claim and is told does not depend on it.
 */

import { placeKey, placeProblem, reachOf } from "./reach.mjs";

/** `{ "<root actor id>": true }` as the flag holds it → sorted ids. */
export const metList = map => Object.keys(map ?? {}).filter(id => map[id] === true).sort();

/**
 * The pairs in reach of each other that are not on record on both sides. Lines of sight are only looked at
 * where two who have not met stand on one map (and level), so a party on the move costs a glance at a list.
 * @param {{ members: { id: string, online: boolean, met: string[], tokens: object[] }[], scenes: object }} cut
 * @returns {[string, string][]}
 */
export function newPairs({ members = [], scenes = {} } = {}) {
  const strangers = (a, b) => a !== b && !(a.met.includes(b.id) && b.met.includes(a.id));
  const places = Map.groupBy(members.filter(m => !placeProblem(m)), m => placeKey(m.tokens[0]));
  const out = [];
  for (const here of places.values()) {
    const seen = new Set();
    for (const m of here) {
      if (seen.has(m.id) || !here.some(o => strangers(m, o))) continue;
      const ids = reachOf(m.id, { members: here, scenes }).inReach;
      const group = here.filter(o => ids.includes(o.id));
      for (const o of group) seen.add(o.id);
      group.forEach((a, i) => out.push(...group.slice(i + 1).filter(b => strangers(a, b)).map(b => [a.id, b.id])));
    }
  }
  return out;
}

/**
 * What is still to be written of some pairs.
 * @param {[string, string][]} pairs  @param {{ id: string, met: string[] }[]} members  as they are now
 * @returns {{ id: string, met: string[] }[]}  who gets which ids added; nobody who has them, or is gone
 */
export function metToWrite(pairs, members) {
  const both = pairs.flatMap(([a, b]) => [[a, b], [b, a]]);
  const here = id => members.some(m => m.id === id);
  return members.map(m => ({ id: m.id, met: [...new Set(both.filter(([a, b]) => a === m.id && here(b) && !m.met.includes(b)).map(([, b]) => b))].sort() }))
    .filter(row => row.met.length);
}
