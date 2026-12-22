/**
 * pentaryn-stash core — the window's render model (plan 2.4): what `view()` says, turned into what
 * is drawn. PURE: sentences the API already gave are passed through; anything the window words
 * itself is a `{ key, data }` for the UI to localise.
 *
 * Nothing here moves a row when reach changes: the order is `view()`'s, and reach only sets flags.
 */

import { searchRows } from "./view.mjs";

/** Coin denominations, largest first. */
export const DENOMS = Object.freeze(["pp", "gp", "ep", "sp", "cp"]);

/** History lines name at most this many things before "and N more". */
export const HISTORY_ITEMS = 5;

const say = (key, data = {}) => ({ key, data });

export const listNames = names => new Intl.ListFormat("en", { style: "long", type: "conjunction" }).format(names);

/** Pounds as shown: two decimals at most. */
export const fmtWeight = n => String(Math.round((Number(n) || 0) * 100) / 100);

/** `{ gp: 12, sp: 3 }` → "12 gp, 3 sp"; nothing → "". */
export function coinText(coins) {
  return DENOMS.filter(d => coins?.[d] > 0).map(d => `${coins[d]} ${d}`).join(", ");
}

/**
 * One row's state. `take`: null no button (mine, or a GM looking at everything), "ok", or "off"
 * (shown, not pressable). `reason`: the API's own sentence.
 */
export function rowState(row, view) {
  const looking = view.viewer !== null && !row.mine;
  const out = !row.inReach;
  const claim = row.claim ?? { ok: false };
  if (out) {
    const reason = claim.code === "OUT_OF_REACH" ? claim.reason : row.reachText ?? claim.reason ?? null;
    return { out, blocked: false, reason, take: looking ? "off" : null, over: 0 };
  }
  if (!looking) return { out, blocked: false, reason: null, take: null, over: 0 };
  if (claim.ok) return { out, blocked: false, reason: null, take: "ok", over: claim.over ?? 0 };
  return { out, blocked: true, reason: claim.reason ?? null, take: "off", over: 0 };
}

/**
 * A thing inside a shared bag (claiming it moves only that thing). `view()` gives no claim for it,
 * so it follows the bag's reach and the fight, plus its own use; the GM checks again anyway.
 * @returns {{ take: null|"ok"|"off", why: {key, data}|null, reason: string|null }}
 */
export function innerState(inner, row, view) {
  if (view.viewer === null || row.mine) return { take: null, why: null, reason: null };
  if (!row.inReach) return { take: "off", why: null, reason: rowState(row, view).reason };
  if (inner.inUse) return { take: "off", why: say("PENTARYN_STASH.Refusal.IN_USE", { name: row.carrier.name }), reason: null };
  if (view.inCombat || row.claim?.code === "IN_COMBAT") return { take: "off", why: say("PENTARYN_STASH.Refusal.IN_COMBAT"), reason: null };
  return { take: "ok", why: null, reason: null };
}

/**
 * The Party Purse's Put in / Take out: null no buttons, "ok" or "off". Your own purse is always
 * yours to use; somebody else's needs them in reach and no fight (core/claim.mjs checkPurse).
 */
export function purseState(row, view) {
  if (!row.purse || view.viewer === null) return null;
  if (row.mine) return "ok";
  return row.inReach && !view.inCombat && row.claim?.code !== "IN_COMBAT" ? "ok" : "off";
}

const nameOfIn = view => {
  const names = new Map((view.carriers ?? []).map(c => [c.id, c.name]));
  return id => names.get(id) ?? "";
};

/** The crossed-out eye: who in reach does not know this row, or null. */
export function eyeText(row, view) {
  if (view.viewer === null || !row.unknownTo?.length) return null;
  const names = row.unknownTo.map(nameOfIn(view));
  return say(names.length === 1 ? "PENTARYN_STASH.Window.UnknownOne" : "PENTARYN_STASH.Window.UnknownMany", { who: listNames(names) });
}

/** The bar at the top, or null. */
export function tellText(view) {
  const { count = 0, who = [] } = view.bar ?? {};
  if (view.viewer === null || !count || !who.length) return null;
  const names = listNames(who.map(w => w.name));
  return say(who.length === 1 ? "PENTARYN_STASH.Window.TellOne" : "PENTARYN_STASH.Window.TellMany", { who: names, count });
}

const barTip = (name, load) => (load.limit === null
  ? say("PENTARYN_STASH.Window.LoadNoLimit", { name, carried: fmtWeight(load.carried) })
  : say("PENTARYN_STASH.Window.Load", { name, carried: fmtWeight(load.carried), limit: fmtWeight(load.limit) }));

/** The load line of a carrier's header: "141 of 270 lb". */
const carrying = load => (load.limit === null
  ? say("PENTARYN_STASH.Window.CarryingNoLimit", { carried: fmtWeight(load.carried) })
  : say("PENTARYN_STASH.Window.Carrying", { carried: fmtWeight(load.carried), limit: fmtWeight(load.limit) }));

const bar = load => ({ state: load.state, width: Math.min(100, Math.max(0, load.pct)) });

/**
 * The load strip: each member's bar and the party's (people in reach only, as `view()` sums it).
 * `overs`: the sentences naming the fix, one per member past their limit.
 */
export function loadModel(view) {
  if (!view.load) return null;
  const members = (view.carriers ?? []).map(c => ({
    id: c.id, name: c.name, img: c.img, inReach: c.inReach, reachText: c.reachText ?? null, ...bar(c.load), tip: barTip(c.name, c.load),
  }));
  const overs = (view.carriers ?? []).filter(c => c.load.state === "over")
    .map(c => say("PENTARYN_STASH.Window.Over", { name: c.name, over: fmtWeight(c.load.over) }));
  return { members, overs, party: { ...bar(view.load), tip: view.load.limit === null
    ? say("PENTARYN_STASH.Window.PartyNoLimit", { carried: fmtWeight(view.load.carried) })
    : say("PENTARYN_STASH.Window.Party", { carried: fmtWeight(view.load.carried), limit: fmtWeight(view.load.limit) }) } };
}

/** Does every word of the query appear in this thing inside a bag? (A match opens the bag.) */
function innerMatches(row, words) {
  return words.length > 0 && row.contents.some(c => words.every(w => `${c.name} ${c.code ?? ""}`.toLowerCase().includes(w)));
}

function rowModel(row, view, { open, words, busy }) {
  const state = rowState(row, view);
  const expandable = row.contents.length > 0;
  const expanded = expandable && (open.has(row.uuid) || innerMatches(row, words));
  return {
    uuid: row.uuid, name: row.name, img: row.img,
    code: row.code && !row.name.includes(row.code) ? row.code : null,
    quantity: row.quantity, stack: row.quantity > 1, weight: fmtWeight(row.weight),
    carrier: row.carrier, mine: row.mine, isNew: row.isNew, eye: eyeText(row, view),
    ...state, busy: busy.has(row.uuid),
    purse: row.purse ? { coins: coinText(row.purse.coins), state: purseState(row, view) } : null,
    expandable, expanded,
    contents: expanded ? row.contents.map(c => ({
      uuid: c.uuid, name: c.name, img: c.img, code: c.code && !c.name.includes(c.code) ? c.code : null,
      quantity: c.quantity, stack: c.quantity > 1, weight: fmtWeight(c.weight), isNew: c.isNew, out: state.out,
      ...innerState(c, row, view), busy: busy.has(c.uuid),
    })) : [],
  };
}

/**
 * The list: sections (the six groups, or the carriers in party order) with their rows.
 * @param {object} view  `api.view()`'s answer
 * @param {{ query?: string, by?: "kind"|"carrier", open?: Set<string>, busy?: Set<string> }} [ui]
 * @returns {{ sections: object[], total: number, shown: number }}
 */
export function listModel(view, { query = "", by = "kind", open = new Set(), busy = new Set() } = {}) {
  const titles = Object.fromEntries((view.groups ?? []).map(g => [g.id, g.title]));
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const rows = searchRows(view.rows ?? [], query, titles);
  const model = row => rowModel(row, view, { open, words, busy });
  const sections = by === "carrier"
    ? (view.carriers ?? []).map(c => ({
      id: c.id, title: c.name, img: c.img, drop: c.id, out: !c.inReach, reachText: c.reachText ?? null, load: carrying(c.load),
      over: c.load.state === "over", rows: rows.filter(r => r.carrier.id === c.id).map(model),
    }))
    : (view.groups ?? []).map(g => ({
      id: g.id, title: g.title, img: null, drop: null, out: false, reachText: null, load: null, over: false,
      rows: rows.filter(r => r.group === g.id).map(model),
    }));
  return { sections: sections.filter(s => s.rows.length), total: (view.rows ?? []).length, shown: rows.length };
}

/**
 * History events → what each line says.
 * @param {object[]} events  `api.history()`, newest first
 * @param {(ref: string|null) => string} nameOf  a root actor id (or a pile's name) → a name
 */
export function historyModel(events, nameOf) {
  return (events ?? []).map(e => {
    const by = nameOf(e.by), from = nameOf(e.from), to = listNames((e.to ?? []).map(nameOf));
    const coins = coinText(e.coins);
    const items = (e.items ?? []).map(i => (i.quantity > 1 ? `${i.name} ×${i.quantity}` : i.name));
    const fund = (e.to ?? []).includes(e.by) ? "PENTARYN_STASH.History.fundTake" : e.from === e.by ? "PENTARYN_STASH.History.fundPut" : "PENTARYN_STASH.History.fund";
    const key = {
      shared: "PENTARYN_STASH.History.shared",
      taken: "PENTARYN_STASH.History.taken",
      looted: "PENTARYN_STASH.History.looted",
      private: "PENTARYN_STASH.History.private",
      used: "PENTARYN_STASH.History.used",
      told: "PENTARYN_STASH.History.told",
      fund,
    }[e.kind];
    const things = e.kind === "fund" ? [] : coins ? [...items, coins] : items;
    return { id: e.id, at: e.at, key, data: { by, from, to: to || by, coins },
      items: things.slice(0, HISTORY_ITEMS), more: Math.max(0, things.length - HISTORY_ITEMS) };
  }).filter(line => line.key);
}
