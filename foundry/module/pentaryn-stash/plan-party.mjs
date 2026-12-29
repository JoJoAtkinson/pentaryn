/**
 * Pentaryn Stash — the ticks of the Party tab, on the active GM: who is in which party (core/party.mjs).
 *
 * moves.mjs calls it alone on the desk. Anybody ticks and unticks anybody; who did it last stands beside it.
 */

import { listToJoin, no, passOn, yes } from "./stash-core.mjs";
import { partyCut, sheetParty } from "./party-adapter.mjs";
import { acting, memberOf } from "./plan-parts.mjs";
import { writeTick } from "./write-adapter.mjs";

const NO_GOLD = Object.freeze({ coins: [], newPurse: null });

/**
 * `{ requestId, who, on?, list? }` → `{ ok, who, on }`. list: the one the asker's window shows. Ticked into another party
 * a hero has left the old one. An untick remembers the list (`was`), and a tick without one goes back there.
 * @param {object} request @param {import("./plan-market.mjs").By} by
 */
export async function tickSet({ requestId, who, on = true, list, dryRun }, { sender, now }) {
  const cut = partyCut(), hero = who && memberOf(cut, acting(cut, who, sender));
  if (!hero) return no("NOT_PINNED");
  const to = on ? list ?? hero.tick?.was ?? listToJoin(cut, hero) : null, answer = yes({ who: hero.id, on });
  if (to === undefined) return no("MET_TWO");
  if (to === hero.list || dryRun) return answer;
  const by = cut.members.find(m => m.users.includes(sender.id))?.id ?? null;
  await writeTick(hero.id, { list: to, by, at: now, ...(on ? {} : { was: hero.list }) }, passOn({ cut, hero, id: requestId, now }), requestId);
  return answer;
}

/** Once in the life of a world: while nobody has ever been ticked, dnd5e's party sheet says who is in. */
export async function firstTicks() {
  const { members } = partyCut(), sheet = sheetParty();
  if (members.some(m => m.tick)) return;
  for (const { id } of members.filter(m => sheet.includes(m.id))) await writeTick(id, { list: game.actors.party.id, by: null, at: null }, NO_GOLD, "firstTicks");
}
