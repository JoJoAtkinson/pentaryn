/**
 * pentaryn-stash core — what the window shows (plan 2.4), as plain data. PURE.
 *
 * One list of rows in the fixed order; the window groups it by `row.group` or by `row.carrier.id`.
 * Reach only changes how a row looks, never where it is. `carriers` leaves out who the viewer has not met.
 * A GM looking at no one character's stash sees all of the party they are given (core/met.mjs gmParty).
 */

import { byId, chainOf, contentsOf, inUse, isPurse, totalWeight } from "./item.mjs";
import { GROUPS, groupOf } from "./groups.mjs";
import { checkClaim, mayUsePurse } from "./claim.mjs";
import { isNew, loadStrip, rowsFor, tellBar } from "./known.mjs";
import { metWith } from "./met.mjs";
import { REACH, reachOf } from "./reach.mjs";

/** One collator for every comparison: `localeCompare` looks its own up each time. */
const byText = new Intl.Collator("en", { sensitivity: "base", numeric: true }).compare;

/** Fixed group order, then name, then carrier, then id: nothing in it depends on reach. */
export function compareRows(a, b) {
  return GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || byText(a.name, b.name)
    || byText(a.carrier.name, b.carrier.name) || (a.uuid < b.uuid ? -1 : a.uuid > b.uuid ? 1 : 0);
}

/**
 * @param {import("./claim.mjs").PartyCut} whole
 * @param {{ viewer: string|null, sender: { id: string, isGM: boolean }, now: number, newDays: number, party?: string[]|null, coinsPerLb?: number }} opts
 *   viewer: the character looking; null: a GM looking at everything
 *   party: with viewer null, the ids it is about (null: everybody)
 *   coinsPerLb: 0 while coins weigh nothing (totalWeight's default without it)
 * @returns the `view` API row's shape without the localised texts (documented in api-manifest.mjs)
 */
export function buildView(whole, { viewer, sender, now, newDays, party = null, coinsPerLb }) {
  const cut = viewer === null && party ? { ...whole, members: whole.members.filter(m => party.includes(m.id)) } : whole;
  const member = cut.members.find(m => m.id === viewer);
  const code = !cut.enabled ? "PINNING_OFF" : viewer !== null && !member ? "NOT_PINNED" : null;
  if (code) return { code, viewer, inCombat: false, party: null, rows: [], carriers: [], load: null, bar: { count: 0, who: [] } };

  const reach = viewer === null
    ? { from: null, code: null, inReach: cut.members.map(m => m.id), out: {}, via: {} }
    : reachOf(viewer, cut);
  const known = rowsFor(cut.members, viewer);
  const bar = viewer === null ? { count: 0, who: [], unknownTo: {} } : tellBar(known, reach.inReach);
  const members = new Map(cut.members.map(m => [m.id, m]));

  const rows = known.map(({ carrier, item, knownTo }) => {
    const m = members.get(carrier);
    const { group, guessed } = groupOf(item);
    const claimOf = id => {
      const may = viewer === null ? { ok: false, code: null, data: {} } : checkClaim(cut, { actor: viewer, carrier, item: id }, { sender, reach, coinsPerLb });
      return may.ok ? { ok: true, code: null, over: may.over } : { ok: false, code: may.code, data: may.data };
    };
    return {
      uuid: `${m.uuid}.Item.${item.id}`,
      id: item.id,
      name: item.name,
      img: item.img,
      code: item.code,
      group,
      guessed,
      quantity: item.quantity,
      weight: totalWeight(item, m.items, { coinsPerLb }),
      carrier: { id: m.id, name: m.name, img: m.img },
      mine: carrier === viewer,
      inReach: reach.inReach.includes(carrier),
      reach: reach.out[carrier] ?? null,
      inUse: inUse(item),
      claim: claimOf(item.id),
      isNew: isNew(item.flag.since, now, newDays),
      since: item.flag.since,
      knownTo,
      unknownTo: bar.unknownTo[`${carrier}.${item.id}`] ?? [],
      purse: item.flag.purse
        ? { coins: item.coins, ok: viewer !== null && mayUsePurse(cut, { actor: viewer, carrier, item: item.id }, { sender, reach }).ok } : null,
      container: item.type === "container",
      contents: insideOf(item, m, { now, newDays, coinsPerLb }).map(c => ({ ...c, claim: claimOf(c.id) })),
    };
  }).sort(compareRows);

  const met = viewer === null ? null : metWith(cut.members, viewer, { inReach: reach.inReach, rows: known });
  const strip = loadStrip(cut.members, reach.inReach);
  // a GM has nobody out of reach, but whoever is not here today is grey while others are
  const away = m => viewer === null && !m.online && cut.members.some(x => x.online);
  const named = id => ({ id, name: members.get(id).name });
  return {
    code: null,
    viewer,
    party: viewer === null && party ? cut.members.map(m => m.id) : null,
    self: reach.code,
    inCombat: member?.inCombat === true,
    rows,
    carriers: cut.members.filter(m => met === null || met.has(m.id)).map(m => ({ id: m.id, name: m.name, img: m.img, inReach: reach.inReach.includes(m.id) && !away(m),
      reach: away(m) ? REACH.OFFLINE : reach.out[m.id] ?? null, load: withoutId(strip.members.find(b => b.id === m.id)), rows: rows.filter(r => r.carrier.id === m.id).length })),
    load: strip.party,
    bar: { count: bar.count, who: bar.who.map(named) },
  };
}

const withoutId = ({ id: _id, inReach: _near, ...load }) => load;

/**
 * What a shared bag holds, flat, each with the bag it sits in (the row opens to show them). A Party Purse in it
 * has a row of its own (core/known.mjs rowsFor), so it and what lies in it are left out here.
 */
function insideOf(bag, m, { now, newDays, coinsPerLb }) {
  const map = byId(m.items);
  const inPurse = i => { const chain = chainOf(i, map); return chain.slice(0, chain.indexOf(bag)).some(isPurse); };
  return contentsOf(bag, m.items).filter(i => !inPurse(i)).map(i => ({
    uuid: `${m.uuid}.Item.${i.id}`, id: i.id, name: i.name, img: i.img, code: i.code, group: groupOf(i).group, quantity: i.quantity,
    weight: totalWeight(i, m.items, { coinsPerLb }), parent: map.get(i.container)?.id ?? bag.id, inUse: inUse(i),
    isNew: isNew(i.flag.since ?? bag.flag.since, now, newDays),
  })).sort((a, b) => byText(a.name, b.name) || (a.id < b.id ? -1 : 1));
}

/**
 * The one search box: every word must be in the name, code, carrier or group title (a bag also
 * matches by what is in it).
 * @param {object[]} rows  @param {string} text  @param {Record<string, string>} groupTitles  localised
 */
export function searchRows(rows, text, groupTitles = {}) {
  const words = String(text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  const hay = r => [r.name, r.code, r.carrier.name, groupTitles[r.group], ...r.contents.flatMap(c => [c.name, c.code])]
    .filter(Boolean).join(" ").toLowerCase();
  return rows.filter(r => words.every(w => hay(r).includes(w)));
}
