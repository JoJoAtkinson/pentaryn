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

const NAMES = new Intl.ListFormat("en", { style: "long", type: "conjunction" });
export const listNames = names => NAMES.format(names);

/** Pounds as shown: two decimals at most. */
export const fmtWeight = n => String(Math.round((Number(n) || 0) * 100) / 100);

/** `{ gp: 12, sp: 3 }` → "12 gp, 3 sp"; nothing → "". */
export function coinText(coins) {
  return DENOMS.filter(d => coins?.[d] > 0).map(d => `${coins[d]} ${d}`).join(", ");
}

/**
 * One row's state. `take`: null no button (mine, or a GM looking at everything), "ok", or "off"
 * (shown, not pressable). `why`: the API's own sentence, for the button; `reason`: the same on the row,
 * unless the line at the top says it for every row already (the reader's own fight).
 */
export function rowState(row, view) {
  const looking = view.viewer !== null && !row.mine;
  const out = !row.inReach;
  const claim = row.claim ?? { ok: false };
  if (out) {
    const reason = claim.code === "OUT_OF_REACH" ? claim.reason : row.reachText ?? claim.reason ?? null;
    return { out, blocked: false, reason, why: reason, take: looking ? "off" : null, over: 0 };
  }
  if (!looking) return { out, blocked: false, reason: null, why: null, take: null, over: 0 };
  if (claim.ok) return { out, blocked: false, reason: null, why: null, take: "ok", over: claim.over ?? 0 };
  const why = claim.reason ?? null;
  return { out, blocked: true, reason: view.inCombat && claim.code === "IN_COMBAT" ? null : why, why, take: "off", over: 0 };
}

/** A thing inside a shared bag, as a row: where its bag is, with its own claim (which moves only that thing). */
export const innerState = (inner, row, view) => rowState({ ...row, claim: inner.claim }, view);

/**
 * The Party Purse's Put in / Take out: null no buttons, "ok" or "off", by the GM's own check (core/claim.mjs
 * mayUsePurse). Out of reach is off for a GM too, like the take button.
 */
export function purseState(row, view) {
  if (!row.purse || view.viewer === null) return null;
  return row.purse.ok && (row.mine || row.inReach) ? "ok" : "off";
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

/** Whose load the reader is told: their own and of those in reach; a GM everybody's. */
const tells = (c, view) => c.inReach || c.id === view.viewer || view.viewer === null;

const bar = load => ({ state: load.state, width: Math.min(100, Math.max(0, load.pct)) });

/**
 * Who stands where in the load strip: the reader, then those in reach, then (after the party's bar) the rest.
 * Decided when the window opens and kept (`before`) while it is open, so nobody jumps when reach changes;
 * somebody who joins the party meanwhile goes to the end of their side. A GM has them all on one side.
 * @param {{ near: string[], far: string[] }|null} [before]
 */
export function stripOrder(view, before = null) {
  const all = view.carriers ?? [];
  const has = id => all.some(c => c.id === id);
  const near = (before?.near ?? all.filter(c => c.id === view.viewer).map(c => c.id)).filter(has);
  const far = (before?.far ?? []).filter(has);
  for (const c of all) if (!near.includes(c.id) && !far.includes(c.id)) (c.inReach || view.viewer === null ? near : far).push(c.id);
  return { near, far };
}

/**
 * The load strip: each member's bar (`near`, `far`: see stripOrder) and the party's (people in reach only, as
 * `view()` sums it). `overs`: the sentences naming the fix, one per member past their limit. Like the party's
 * bar it leaves out who is out of reach: another group's packs are nobody's business here, so their bar is
 * plain and their pounds are not told (`tip` null). A GM is told all of it.
 */
export function loadModel(view, order = stripOrder(view)) {
  if (!view.load) return null;
  const members = new Map((view.carriers ?? []).map(c => {
    const told = tells(c, view);
    return [c.id, { id: c.id, name: c.name, img: c.img, inReach: c.inReach, reachText: c.reachText ?? null, ...bar(c.load),
      ...(told ? {} : { state: "none" }), tip: told ? barTip(c.name, c.load) : null }];
  }));
  const overs = (view.carriers ?? []).filter(c => c.load.state === "over" && tells(c, view))
    .map(c => say("PENTARYN_STASH.Window.Over", { name: c.name, over: fmtWeight(c.load.over) }));
  const side = ids => ids.map(id => members.get(id)).filter(Boolean);
  return { near: side(order.near), far: side(order.far), overs, party: { ...bar(view.load), tip: view.load.limit === null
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
      quantity: c.quantity, stack: c.quantity > 1, weight: fmtWeight(c.weight), isNew: c.isNew, inUse: c.inUse,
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
      id: c.id, title: c.name, img: c.img, drop: c.id, out: !c.inReach, reachText: c.reachText ?? null,
      load: tells(c, view) ? carrying(c.load) : null, over: tells(c, view) && c.load.state === "over", rows: rows.filter(r => r.carrier.id === c.id).map(model),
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
 * @param {(ref: string|null) => string} nameOf  a root actor id (or a pile's name) → a name; null: a GM did it
 */
export function historyModel(events, nameOf) {
  return (events ?? []).map(e => {
    const by = nameOf(e.by), from = nameOf(e.from), to = listNames((e.to ?? []).map(nameOf));
    const coins = coinText(e.coins);
    const items = (e.items ?? []).map(i => (i.quantity > 1 ? `${i.name} ×${i.quantity}` : i.name));
    const key = {
      shared: "PENTARYN_STASH.History.shared",
      taken: e.by ? "PENTARYN_STASH.History.taken" : "PENTARYN_STASH.History.takenGM",
      looted: "PENTARYN_STASH.History.looted",
      private: "PENTARYN_STASH.History.private",
      used: "PENTARYN_STASH.History.used",
      gone: "PENTARYN_STASH.History.gone",
      told: "PENTARYN_STASH.History.told",
      // coins put in come from somebody; taken out they go to somebody
      fund: e.from ? "PENTARYN_STASH.History.fundPut" : "PENTARYN_STASH.History.fundTake",
    }[e.kind];
    const things = e.kind === "fund" ? [] : coins ? [...items, coins] : items;
    return { id: e.id, at: e.at, key, data: { by, from, to: to || by, coins },
      items: things.slice(0, HISTORY_ITEMS), more: Math.max(0, things.length - HISTORY_ITEMS) };
  }).filter(line => line.key);
}
