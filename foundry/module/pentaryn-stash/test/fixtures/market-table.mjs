/**
 * The party market's example on the table, with nobody near anybody: four heroes on three maps, three of them offline,
 * nobody has met anybody.
 */
import { IDS } from "./party.mjs";
import * as X from "./market.mjs";
import { Table, play, world } from "./table.mjs";
import { MODULE, wishParts } from "../../stash-core.mjs";
import { marketNow } from "../../market-cut.mjs";
import { partyCut } from "../../party-adapter.mjs";

const { bram, uBram } = IDS;

/** The example, the heroes on three maps, everybody but Bram logged off, nobody has met anybody. */
export function apart(over) {
  const w = world(X.marketWorld(over)), [cave] = w.scenes, away = (id, tokens) => ({ ...structuredClone(cave), _id: id.padEnd(16, "0"), name: id, tokens });
  const [first, second, third, fourth, chest] = cave.tokens;
  cave.tokens = [first, chest];
  w.scenes.push(away("ruins", [second, third]), away("tower", [fourth]));
  for (const u of w.users) if (u.pin && u._id !== uBram) u.active = false;
  return w;
}

export function sit(w = apart()) {
  const table = new Table(w), tab = table.open();
  let n = 0;
  const ask = async (path, sender, request, tabs = [tab]) => {
    const requestId = request.requestId ?? `request${++n}`.padEnd(16, "0");
    return (await play(table, ...tabs.map(t => () => t.ask(path, sender, { requestId, ...request }))))[0];
  };
  const wish = ref => { const { wisher, id } = wishParts(ref); return table.actor(wisher).flags[MODULE].wishes[id]; };
  const market = (viewer = bram) => tab.do(() => marketNow(partyCut(), viewer).market);
  return { table, tab, ask, wish, market, ids: list => market()[list].map(r => r.id), sells: () => market().sell.map(r => r.name) };
}

const COIN = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };
const copper = coins => Object.entries(coins ?? {}).reduce((n, [d, v]) => n + v * COIN[d], 0);

/**
 * Every item and every copper, as the SERVER has them: by actor (shops too) `{ things: { name: pieces }, own: copper }`, and
 * `fund`, what is in all Party Purses. What stands at 0 in a shop is not listed, nor a row marked not for sale (a sold
 * out container).
 */
export function census(table) {
  const out = { fund: 0 };
  for (const a of table.world.actors) {
    const things = {};
    for (const i of a.items) {
      if (i.flags?.[MODULE]?.purse) out.fund += copper(i.system.currency);
      else if (i.system.quantity && !i.flags?.["item-piles"]?.item?.notForSale) things[i.name] = (things[i.name] ?? 0) + i.system.quantity;
    }
    out[a._id] = { things, own: copper(a.system.currency) };
  }
  return out;
}

/** A census with some of it changed: `{ [actor id]: { things: { name: by }, own: by }, fund: by }`. */
export function changed(before, by) {
  const out = structuredClone(before);
  out.fund += by.fund ?? 0;
  for (const [id, { things = {}, own = 0 }] of Object.entries(by).filter(([id]) => id !== "fund")) {
    out[id].own += own;
    for (const [name, n] of Object.entries(things)) {
      out[id].things[name] = (out[id].things[name] ?? 0) + n;
      if (!out[id].things[name]) delete out[id].things[name];
    }
  }
  return out;
}
