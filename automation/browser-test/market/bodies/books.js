// Party market tests, body `books` (async function of P = { L }): every item and coin of the tests' heroes, shops and chests. Heroes and shops are asked of the SERVER, not read off this
// page: after a batch that was cut, a page may have taken steps for written that were not (plan-deal.mjs).
const { L } = P, stash = "pentaryn-stash";
const COIN = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 }, cpOf = c => Object.entries(c ?? {}).reduce((n, [d, v]) => n + (COIN[d] ?? 0) * (v || 0), 0);
const real = ["weapon", "equipment", "consumable", "tool", "loot", "container"];
const read = src => (src.items ?? []).filter(i => real.includes(i.type)).map(i => {
  const f = i.flags?.[stash] ?? {}, s = i.system, q = s.quantity ?? 1;
  // the price stands on every single piece; D&D Beyond (and dnd5e's own arrows) write that of the whole bundle of 20
  return { id: i._id, name: i.name, q, cp: Math.round(Math.floor((s.price?.value ?? 0) * (COIN[s.price?.denomination] ?? 100) / (s.type?.value === "ammo" ? 20 : 1)) * q), price: s.price?.value ?? 0, purse: f.purse === true, coins: cpOf(s.currency),
    rank: f.sell && f.sell.of?.endsWith(i._id) ? f.sell.rank : null, shared: f.shared === true, tag: f.tag ?? null, worn: s.equipped === true, in: s.container ?? null, at: i._stats?.modifiedTime ?? null };
});
const people = Object.entries(L.PEOPLE), shops = Object.entries(L.SHOPS), ids = [...people.map(([, p]) => p.hero), ...shops.map(([, s]) => s.id)];
const docs = new Map((await CONFIG.DatabaseBackend.get(Actor.implementation, { query: { _id__in: ids } })).map(a => [a.id, a._source]));
const out = { heroes: {}, shops: {}, chests: {} };
for (const [k, p] of people) {
  const src = docs.get(p.hero), f = src?.flags?.[stash] ?? {};
  if (src) out.heroes[k] = { own: cpOf(src.system.currency), coins: src.system.currency, items: read(src), list: f.party?.list ?? null, by: f.party?.by ?? null, here: f.coinsHere === true, wishes: Object.values(f.wishes ?? {}).length };
}
for (const [k, s] of shops) if (docs.has(s.id)) out.shops[k] = read(docs.get(s.id));
for (const t of game.scenes.get(L.MAPS.fire.id)?.tokens ?? []) {
  const name = game.actors.get(t.actorId)?.name ?? "";
  if (name.startsWith("ZZ Market ") && t.actor) out.chests[name.slice(10)] = { items: read(t.actor.toObject()), coins: cpOf(t.actor._source.system.currency) };
}
const kinds = ["buy", "undo"].flatMap(kind => game.messages.filter(m => m.flags[stash]?.[kind] && /zzMkt/.test(JSON.stringify(m.flags[stash]))).map(m => ({ id: m.id, kind, open: Boolean(m.flags[stash][kind].open), undone: m.flags[stash][kind].undone === true,
  list: m.flags[stash][kind].list ?? null, whisper: m.whisper })));
out.receipts = kinds;
return out;
