/**
 * pentaryn-stash core — an item as plain data, and what sharing means for it and its bag. PURE.
 *
 * `itemOf` is the one reader of dnd5e's item shape: everything else in core/ works on what it
 * returns (an `ItemCut`). An unidentified item never yields its real name, magic or rarity, except in
 * `sig`, which holds its real name and data: for planning a move only, never for an answer, record, chat or log.
 */

import { COIN_CP } from "./market-types.mjs";

/** Item types that are things you can hand over. */
export const PHYSICAL = Object.freeze(["weapon", "equipment", "consumable", "tool", "loot", "container"]);

/** dnd5e 6.1.1 CONFIG.DND5E.weightUnits conversions, in pounds, restated (item weights carry units). */
const POUNDS = Object.freeze({ lb: 1, tn: 2000, kg: 2.5, Mg: 2500 });

/** Coins to the pound (dnd5e's currencyPerWeight.imperial). */
export const COINS_PER_LB = 50;

const has = (bag, key) => (typeof bag?.has === "function" ? bag.has(key) : Array.isArray(bag) ? bag.includes(key) : false);
const first = bag => (typeof bag === "string" ? bag : [...(bag ?? [])][0]) ?? "";

/** Rounded to a thousandth of a pound: ball bearings weigh 0.002. */
export const pounds = n => Math.round((Number(n) || 0) * 1000) / 1000;

/** `{gp: 3, sp: 0}` → `{gp: 3}`: whole, positive amounts only. */
export function coinsOf(currency) {
  const out = {};
  for (const [k, v] of Object.entries(currency ?? {})) {
    const n = Math.floor(Number(v) || 0);
    if (n > 0) out[k] = n;
  }
  return out;
}

export const coinCount = coins => Object.values(coins ?? {}).reduce((n, v) => n + v, 0);

/** The stash flag on an item, normalised. `knownBy` keeps only the `true` entries. */
export function stashFlag(raw) {
  const f = raw?.flags?.["pentaryn-stash"] ?? {};
  return {
    shared: f.shared === true,
    since: Number.isFinite(f.since) ? f.since : null,
    knownBy: Object.keys(f.knownBy ?? {}).filter(k => f.knownBy[k] === true).sort(),
    group: typeof f.group === "string" ? f.group : null,
    purse: f.purse === true,
    stamp: typeof f.stamp === "string" ? f.stamp : null,
    sell: f.sell && typeof f.sell === "object" ? f.sell : null,
  };
}

/** What sharing writes of flags.pentaryn-stash; an item's `stamp` belongs to the moves, `sell` to the market: share and Make private touch neither. */
export const FLAG_KEYS = Object.freeze(["shared", "since", "group", "purse", "knownBy"]);

/** A list as the flag stores it. */
export const knownByMap = ids => Object.fromEntries([...ids].sort().map(id => [id, true]));

/** An ItemCut's flag as it is stored: absent keys left out, and the stamp. */
export function rawFlag({ shared, since, knownBy, group, purse }) {
  return { ...(shared ? { shared: true, knownBy: knownByMap(knownBy) } : {}), ...(since === null ? {} : { since }), ...(group ? { group } : {}), ...(purse ? { purse: true } : {}) };
}

/** Stable text of a value: keys sorted, Sets as sorted arrays. */
function stable(v) {
  if (v instanceof Set) return stable([...v].sort());
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map(k => `${k}:${stable(v[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

/** `system` fields that differ between two otherwise identical stacks. */
const VOLATILE = new Set(["quantity", "container", "equipped", "attuned", "prepared"]);

/** What an effect does; its id, origin and dates differ between two copies of one item. */
const effectOf = ({ _id, _stats, origin, sort, start, flags, ...effect }) => effect;

/**
 * The flags that make a thing another thing: a find's code, the light it gives, whose bond it carries,
 * "Never loot this", the GM's mark on it, a pact weapon.
 */
function lastingFlags(flags = {}) {
  const all = {
    world: flags.world, light: flags["pentaryn-senses"]?.light, bond: flags["pentaryn-attunement"]?.bond,
    noLoot: flags["pentaryn-dropbin"]?.noLoot === true, mark: flags["pentaryn-ties"]?.mark, pactWeapon: flags["pentaryn-combat"]?.pactWeapon,
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v));
}

/**
 * What makes two stacks "the same item": name, type, every lasting system field, its effects and the
 * flags above. A joined stack keeps only one of the two, so what differs would be lost. dnd5e puts
 * "gear" on what a monster carries and takes it off a character's.
 */
function signature(raw) {
  const system = Object.fromEntries(Object.entries(raw.system ?? {}).filter(([k]) => !VOLATILE.has(k)));
  if (system.properties) system.properties = [...system.properties].filter(p => p !== "gear").sort();
  return stable({ name: raw.name, type: raw.type, system, effects: (raw.effects ?? []).map(effectOf), flags: lastingFlags(raw.flags) });
}

/**
 * @typedef {object} ItemCut
 * @property {string} id
 * @property {string} name       the name players see
 * @property {string} img
 * @property {string} type       dnd5e item type
 * @property {string} subtype    system.type.value
 * @property {boolean} light     a weapon with the Light property
 * @property {number} quantity
 * @property {number} weight     pounds for ONE, contents not counted
 * @property {boolean} identified
 * @property {string|null} code  the two-character code of an unidentified find (flags.world.idCode)
 * @property {boolean} magic     false while unidentified
 * @property {boolean} natural   a natural weapon or natural armor
 * @property {boolean} equipped
 * @property {boolean} attuned
 * @property {string|null} container  the id of the container it is in
 * @property {boolean} weightless     a container whose contents weigh nothing
 * @property {Record<string, number>} coins  a container's own coins
 * @property {number} price      copper for one as listed on the item; 0 while unidentified. Its worth: core/worth.mjs
 * @property {string} rarity     dnd5e's key ("veryRare"); "" for none and while unidentified
 * @property {{shared, since, knownBy, group, purse, stamp, sell: import("./market-types.mjs").Sell|null}} flag
 *   sell: as stored; whether it counts says `sellOf`
 * @property {boolean} frozen    ddb-importer leaves it alone (ignoreItemImport)
 * @property {{id: string, definitionId: string|null, action: boolean}|null} ddb
 * @property {string} [sig]      sameness key for merging (only with `{ sig: true }`); holds an unidentified item's real name and data, see the header
 */

/**
 * @param {object} raw  an Item document or `item.toObject()`
 * @param {{ sig?: boolean, unnamed?: string }} [opts]  sig: also compute the merge signature (pass
 *   source data, not a document); unnamed: the label of an unidentified item without a name
 * @returns {ItemCut}
 */
export function itemOf(raw, { sig = false, unnamed = "?" } = {}) {
  const s = raw?.system ?? {};
  const identified = s.identified !== false;
  const subtype = String(s.type?.value ?? "");
  const rarity = first(s.rarities ?? s.rarity);
  const ddb = raw.flags?.ddbimporter;
  return {
    id: raw.id ?? raw._id,
    name: identified ? String(raw.name ?? "") : s.unidentified?.name || unnamed,
    img: raw.img ?? "",
    type: String(raw.type ?? ""),
    subtype,
    light: raw.type === "weapon" && has(s.properties, "lgt"),
    quantity: Number.isFinite(s.quantity) ? s.quantity : 1,
    weight: pounds((Number(s.weight?.value) || 0) * (POUNDS[s.weight?.units] ?? 1)),
    identified,
    code: identified ? null : raw.flags?.world?.idCode ?? null,
    magic: identified && (has(s.properties, "mgc") || rarity !== ""),
    natural: (raw.type === "weapon" || raw.type === "equipment") && subtype === "natural",
    equipped: s.equipped === true,
    attuned: s.attuned === true,
    container: s.container ?? null,
    weightless: raw.type === "container" && has(s.properties, "weightlessContents"),
    coins: raw.type === "container" ? coinsOf(s.currency) : {},
    price: identified ? Math.max(0, Math.round((Number(s.price?.value) || 0) * (COIN_CP[s.price?.denomination] ?? COIN_CP.gp))) : 0,
    rarity: identified ? rarity : "",
    flag: stashFlag(raw),
    frozen: ddb?.ignoreItemImport === true,
    ddb: ddb?.id === undefined || ddb?.id === null ? null
      : { id: String(ddb.id), definitionId: ddb.definitionId == null ? null : String(ddb.definitionId), action: ddb.action === true },
    ...(sig ? { sig: signature(raw) } : {}),
  };
}

/** Can this kind of thing be in the stash at all? */
export const isStashable = item => PHYSICAL.includes(item?.type) && !item.natural;

/** A Party Purse in the stash. Only a container keeps coins: put into anything else they would be gone. */
export const isPurse = item => item.type === "container" && item.flag.purse && item.flag.shared;

/** The mark of a thing in To sell, or null. A copy still names the item it was made of, and is not for sale. @param {string} uuid  the item's own */
export const sellOf = (item, uuid) => (item.flag.sell?.of === uuid ? item.flag.sell : null);

/** Worn, wielded or attuned: its carrier is using it. */
export const inUse = item => item.equipped || item.attuned;

export const byId = items => new Map(items.map(i => [i.id, i]));

/** The item, then the bag it is in, then that bag's bag… (a loop or a missing bag ends it). */
export function chainOf(item, map) {
  const out = [];
  for (let cur = item; cur && !out.includes(cur); cur = cur.container ? map.get(cur.container) : null) out.push(cur);
  return out;
}

/** The nearest shared bag this item is in, at any depth; null: none. */
export const sharedBagOf = (item, map) => chainOf(item, map).slice(1).find(i => i.flag.shared) ?? null;

/** Everything inside a container, at any depth, in item order. */
export function contentsOf(item, items) {
  if (item.type !== "container") return [];
  const map = byId(items);
  return items.filter(i => i !== item && isStashable(i) && chainOf(i, map).includes(item));
}

/** Pounds of the whole stack, with a container's contents and coins (as dnd5e counts them). */
export function totalWeight(item, items, { coinsPerLb = COINS_PER_LB } = {}) {
  if (item.type !== "container") return pounds(item.weight * item.quantity);
  if (item.weightless) return item.weight;
  const inside = items.filter(i => i.container === item.id && i !== item).reduce((n, i) => n + totalWeight(i, items, { coinsPerLb }), 0);
  return pounds(item.weight + inside + (coinsPerLb ? coinCount(item.coins) / coinsPerLb : 0));
}

/** Shared by its own flag or by a bag it is in. */
export const isShared = (item, map) => chainOf(item, map).some(i => i.flag.shared);

/**
 * Who knows this shared item: its own list and the lists of the shared bags it is in, plus its
 * carrier. Empty for a private item.
 */
export function knownTo(item, map, carrierId) {
  const lists = chainOf(item, map).filter(i => i.flag.shared).map(i => i.flag.knownBy);
  return lists.length ? [...new Set([carrierId, ...lists.flat()])] : [];
}
