/**
 * pentaryn-stash core — who knows what (plan 3.1), the New clock (2.5), the load strip (2.4). PURE.
 */

import { byId, chainOf, isStashable, isShared, knownTo } from "./item.mjs";

const DAY = 86400000;

/** New for `days` real days from `since`; by the clock, nothing is stored. 0 days: never new. */
export function isNew(since, now, days) {
  return Number.isFinite(since) && days > 0 && now - since < days * DAY;
}

/** The date an item keeps: its first one. Sharing again, moving or splitting never resets it. */
export const sinceOf = (existing, now) => (Number.isFinite(existing) ? Math.min(existing, now) : now);

/** The list after somebody learns of it, sorted, each name once. */
export const withKnowers = (knownBy, ids) => [...new Set([...knownBy, ...ids])].sort();

/** A list as the flag stores it. */
export const knownByMap = ids => Object.fromEntries([...ids].sort().map(id => [id, true]));

/**
 * The stash rows one viewer has: every shared item they know, one row per item. An item inside a
 * shared bag they also know is part of the bag's row, not a row of its own.
 * @param {{id: string, items: import("./item.mjs").ItemCut[]}[]} members
 * @param {string|null} viewer  a root actor id; null: a GM, who sees every shared item
 * @returns {{ carrier: string, item: import("./item.mjs").ItemCut, knownTo: string[] }[]}
 */
export function rowsFor(members, viewer) {
  const out = [];
  for (const m of members) {
    const map = byId(m.items);
    const sees = i => i.flag.shared && (viewer === null || viewer === m.id || i.flag.knownBy.includes(viewer));
    for (const item of m.items) {
      if (!isStashable(item) || !sees(item)) continue;
      if (chainOf(item, map).slice(1).some(sees)) continue;
      out.push({ carrier: m.id, item, knownTo: knownTo(item, map, m.id) });
    }
  }
  return out;
}

/** Does this character know this item (in the stash sense)? */
export function knows(viewer, item, map, carrierId) {
  return isShared(item, map) && knownTo(item, map, carrierId).includes(viewer);
}

/**
 * The bar at the top: which of the rows I know are news to somebody in reach. People out of reach
 * are never counted or named.
 * @param {{ carrier: string, item: {id: string}, knownTo: string[] }[]} rows  rowsFor(members, viewer)
 * @param {string[]} inReach
 * @returns {{ count: number, who: string[], unknownTo: Record<string, string[]> }}
 *   count: how many of my rows; who: ids in reach order; unknownTo: `${carrier}.${itemId}` → ids
 */
export function tellBar(rows, inReach) {
  const unknownTo = {};
  for (const r of rows) {
    const missing = inReach.filter(id => !r.knownTo.includes(id));
    if (missing.length) unknownTo[`${r.carrier}.${r.item.id}`] = missing;
  }
  const lists = Object.values(unknownTo);
  return { count: lists.length, who: inReach.filter(id => lists.some(l => l.includes(id))), unknownTo };
}

/** Orange from here. */
export const LOAD_WARN = 0.8;

/**
 * @param {number} carried  @param {number|null} limit  pounds
 * @returns {{ carried: number, limit: number|null, pct: number, state: "ok"|"warn"|"over"|"none", over: number }}
 *   state none: no limit known; over: pounds past the limit (0 when not)
 */
export function loadOf(carried, limit) {
  const tenth = n => Math.round(n * 10) / 10;
  const c = tenth(Number(carried) || 0);
  if (!Number.isFinite(limit) || limit <= 0) return { carried: c, limit: null, pct: 0, state: "none", over: 0 };
  const over = tenth(Math.max(0, c - limit));
  return { carried: c, limit, pct: Math.round((c / limit) * 100), state: over > 0 ? "over" : c >= limit * LOAD_WARN ? "warn" : "ok", over };
}

/**
 * The load strip: everyone's bar, and one for the party over the people in reach only.
 * @param {{ id: string, load: { carried: number, limit: number|null } }[]} members
 * @param {string[]} inReach
 */
export function loadStrip(members, inReach) {
  const bars = members.map(m => ({ id: m.id, inReach: inReach.includes(m.id), ...loadOf(m.load?.carried, m.load?.limit) }));
  const near = bars.filter(b => b.inReach && b.limit !== null);
  return { members: bars, party: loadOf(near.reduce((n, b) => n + b.carried, 0), near.reduce((n, b) => n + b.limit, 0)) };
}
