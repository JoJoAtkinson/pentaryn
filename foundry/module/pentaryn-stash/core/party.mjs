/**
 * pentaryn-stash core — who is in the party: the ticks of the Party tab. PURE.
 *
 * Every pinned hero is on one list or on none (`flags.pentaryn-stash.party`, `MemberCut.list`; null: not ticked). The
 * market, the window, reach, loot, buy and Undo all ask `party` (or `partyOf`, from one hero's side), so two groups in
 * one world never mix. Not ticked is as if not there; nothing of theirs is touched. No sight, no distance, no login.
 */

import { isPurse } from "./item.mjs";

/** @typedef {import("./claim.mjs").MemberCut} MemberCut  @typedef {import("./claim.mjs").PartyCut} PartyCut */

/** The heroes on a list; nobody for null. @param {{ members: MemberCut[] }} cut @param {string|null} list @returns {MemberCut[]} */
export const party = ({ members }, list) => (list === null ? [] : members.filter(m => m.list === list));

/** The party of one of the members; somebody who is not ticked is alone. */
export const partyOf = (members, me) => (me.list === null ? [me] : party({ members }, me.list));

/** The list a hero is on, null for none and for somebody who is no member. */
export const listOf = (cut, id) => cut.members.find(m => m.id === id)?.list ?? null;

/** Every Party Purse of these heroes. @param {MemberCut[]} members @returns {{ uuid: string, coins: Record<string, number> }[]} */
export const pursesOf = members => members.flatMap(m => m.items.filter(isPurse).map(p => ({ uuid: `${m.uuid}.Item.${p.id}`, coins: p.coins })));

/** Ids of everybody a hero has met, on record on either side; themself included. @returns {Set<string>} */
export function metWith(members, id) {
  const met = members.find(m => m.id === id)?.met ?? [];
  return new Set([id, ...met, ...members.filter(m => m.met?.includes(id)).map(m => m.id)]);
}

/**
 * The rows of the Party tab: the people the viewer has met, everybody on their list and everybody who was unticked from
 * it. Somebody who is not ticked sees only themself, a GM without a character everybody.
 * @param {PartyCut} cut  @param {string|null} viewer  @param {string|null} list  the one it shows
 * @returns {{ id: string, name: string, img: string, on: boolean, other: boolean, by: string|null, at: number|null }[]}
 *   on: ticked here; other: on another list; by: the name of who changed the tick last, null: a GM; at: ms, null: never changed
 */
export function peopleFor(cut, viewer, list) {
  const met = viewer !== null && metWith(cut.members, viewer);
  const shown = m => viewer === null || m.id === viewer || (list !== null && (m.list === list || met.has(m.id) || m.tick?.was === list));
  return cut.members.filter(shown).map(({ id, name, img, list: own = null, tick = null }) => {
    const on = own !== null && own === list, by = tick?.by ?? null;
    return { id, name, img, on, other: own !== null && !on, by: by && (cut.members.find(m => m.id === by)?.name ?? ""), at: tick?.at ?? null };
  });
}

/**
 * The list a GM without a character looks at, never two together: that of the selected token's hero, else the one they
 * looked at last (also with its last hero just unticked), else the first with somebody logged in.
 * @param {PartyCut} cut  @param {string|null} selected  root actor id  @param {string|null} last
 */
export function gmList(cut, selected, last) {
  const hero = cut.members.find(m => m.id === selected);
  if (hero) return hero.list;
  if (last !== null && cut.members.some(m => m.list === last || m.tick?.was === last)) return last;
  const ticked = cut.members.filter(m => m.list !== null);
  return (ticked.find(m => m.online) ?? ticked[0])?.list ?? null;
}

/**
 * Where a tick puts a hero who has never been unticked from a party, when nobody says which list: that of the people
 * they have met; a new one when nobody they have met is on any. Undefined: two parties, and somebody in one of them has
 * to do it. Everybody else goes back to the list they were on (plan-party.mjs tickSet).
 */
export function listToJoin(cut, hero) {
  const met = metWith(cut.members, hero.id);
  const lists = new Set(cut.members.filter(m => m.list !== null && m.id !== hero.id && met.has(m.id)).map(m => m.list));
  return lists.size > 1 ? undefined : [...lists][0] ?? hero.id;
}
