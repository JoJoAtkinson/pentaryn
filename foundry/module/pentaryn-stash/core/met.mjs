/**
 * pentaryn-stash core — who has met whom: whose faces a character's window shows. PURE.
 *
 * Two characters have met once they have been in reach of each other (core/reach.mjs, a chain counts). The
 * active GM's client records it on both (`flags.pentaryn-stash.met`, a map by root actor id, so writes that
 * cross merge); from then on the face stays, grey while out of reach. It decides only who is SHOWN: what a
 * character knows, may claim and is told does not depend on it.
 */

import { rowsFor } from "./known.mjs";
import { placeProblem, reachOf } from "./reach.mjs";

/** `{ "<root actor id>": true }` as the flag holds it → sorted ids. */
export const metList = map => Object.keys(map ?? {}).filter(id => map[id] === true).sort();

/**
 * Everybody a character has met, themself included: in reach now (the record may still be on its way), recorded
 * on either side, or somebody who knows a shared item they know too, so no row is without its carrier's face.
 * @param {{ id: string, met?: string[] }[]} members
 * @param {string} viewer
 * @param {{ inReach: string[], rows: { knownTo: string[] }[] }} now  reachOf(viewer).inReach, rowsFor(members, viewer)
 * @returns {Set<string>}
 */
export function metWith(members, viewer, { inReach, rows }) {
  const me = members.find(m => m.id === viewer);
  return new Set([viewer, ...inReach, ...(me?.met ?? []), ...members.filter(m => m.met?.includes(viewer)).map(m => m.id),
    ...rows.flatMap(r => r.knownTo)]);
}

/**
 * The pairs in reach of each other that are not on record on both sides. Lines of sight are only looked at
 * where two who have not met stand on one map (and level), so a party on the move costs a glance at a list.
 * @param {{ members: { id: string, online: boolean, met: string[], tokens: object[] }[], scenes: object }} cut
 * @returns {[string, string][]}
 */
export function newPairs({ members = [], scenes = {} } = {}) {
  const strangers = (a, b) => a !== b && !(a.met.includes(b.id) && b.met.includes(a.id));
  const places = Map.groupBy(members.filter(m => !placeProblem(m)), m => `${m.tokens[0].sceneId} ${m.tokens[0].level ?? ""}`);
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

/**
 * Whose stash a GM's own window shows: the party that is playing. The first of these that gives anybody:
 *  1. the characters whose player is logged in, and everybody each of them has met. Two circles nobody has met
 *     across are two groups: then those with a token on the scene the GM looks at, or both when none has.
 *  2. nobody is logged in: the characters with a token on that scene, and everybody they have met.
 *  3. everybody.
 * @param {{ members: import("./claim.mjs").MemberCut[], scenes: object }} cut
 * @param {string|null} [scene]  the scene the GM looks at; null: none (a client without a canvas)
 * @returns {string[]|null}  root actor ids in member order; null: everybody
 */
export function gmParty(cut, scene = null) {
  const { members } = cut;
  const circle = m => metWith(members, m.id, { inReach: reachOf(m.id, cut).inReach, rows: rowsFor(members, m.id) });
  const here = m => scene !== null && m.tokens.some(t => t.sceneId === scene);
  const online = members.filter(m => m.online);
  const start = online.length ? online : members.filter(here);
  if (!start.length) return null;

  let groups = [];
  for (const m of start) {
    const mine = circle(m);
    const touching = groups.filter(g => members.some(x => g.has(x.id) && mine.has(x.id)));
    groups = [...groups.filter(g => !touching.includes(g)), new Set([mine, ...touching].flatMap(g => [...g]))];
  }
  const kept = groups.filter(g => members.some(m => g.has(m.id) && here(m)));
  const shown = kept.length ? kept : groups;
  return members.filter(m => shown.some(g => g.has(m.id))).map(m => m.id);
}
