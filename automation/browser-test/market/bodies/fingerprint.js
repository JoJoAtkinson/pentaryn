// Party market tests, body `fingerprint` (async function of P = { L }): the standing check R. Reads only. Made as baseline.md was (SHA-256, first 6 bytes, keys sorted, `_stats` left
// out, lists by `_id`), without the tests' own documents, so it is the same number with and without the test bed. Beside it what baseline.md does not hold (use-cases.md question 20).
const hash = async o => {
  const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).filter(k => k !== "_stats").sort().map(k => [k, sort(v[k])])) : v;
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(sort(o))));
  return [...new Uint8Array(b)].slice(0, 6).map(x => x.toString(16).padStart(2, "0")).join("");
};
const byId = l => l.sort((a, b) => (a._id < b._id ? -1 : 1));
const known = new Set(JSON.stringify(P.L).match(/\b(?:00)?zzMkt[A-Za-z0-9]{9,11}\b/g));
const ours = d => known.has(d.id) || known.has(d.flags?.["pentaryn-journal"]?.userId) || d.flags?.world?.zzMarket === true || (d.documentName === "Actor" && d.name.startsWith("ZZ Market "));
const mine = value => /zzMkt/.test(JSON.stringify(value ?? null)), names = Object.values(P.L.PEOPLE).map(p => p.name);
const heroes = {}, real = [...new Set(game.modules.get("pentaryn-pins").api.pins().map(p => p.actor?.id))].map(id => game.actors.get(id)).filter(a => a && !/^ZZ/.test(a.name));
for (const a of real) {
  const o = a.toObject(), c = o.system.currency;
  heroes[a.id] = { name: a.name, items: o.items.length, pieces: o.items.reduce((n, i) => n + (i.system.quantity ?? 1), 0), coins: [c.pp, c.gp, c.ep, c.sp, c.cp].join("/"), itemsHash: await hash(byId(o.items)), flagsHash: await hash(o.flags) };
}
const piles = game.actors.filter(a => a.flags.world?.marketGroup && !ours(a)), folders = game.folders.filter(f => f.type === "Item" && f.flags.world?.marketGroup && !ours(f)), log = game.settings.get("pentaryn-dropbin", "log");
const count = c => c.filter(d => !ours(d)).length;
const base = {
  heroes,
  piles: { n: piles.length, items: piles.reduce((n, a) => n + a.items.size, 0), hash: await hash(byId(piles.map(a => ({ _id: a.id, items: byId(a.toObject().items), f: a.flags })))) },
  stock: { n: folders.length, items: folders.reduce((n, f) => n + f.contents.length, 0), hash: await hash(byId(folders.flatMap(f => f.contents.map(i => i.toObject())))) },
  log: { n: log.length, hash: await hash(log) },
  world: { actors: count(game.actors), items: count(game.items), scenes: count(game.scenes), users: count(game.users), messages: game.messages.filter(m => !mine(m.toObject()) && !names.some(n => (m.content ?? "").includes(n))).length },
};
const more = {
  history: await hash((game.settings.get("pentaryn-stash", "history") ?? []).filter(e => !mine(e))),
  tokens: await hash(game.scenes.filter(s => !ours(s)).flatMap(s => s.tokens.filter(t => heroes[t.actorId]).map(t => ({ _id: t.id, s: s.id, x: t._source.x, y: t._source.y }))).sort((a, b) => (a._id < b._id ? -1 : 1))),
  scenes: await hash(byId(game.scenes.filter(s => !ours(s)).map(s => ({ _id: s.id, name: s.name, active: s.active, tokens: s.tokens.size, walls: s.walls.size, tiles: s.tiles.size, regions: s.regions.size })))),
  folders: count(game.folders), journals: count(game.journal),
  pinning: game.settings.get("pentaryn-pins", "pinning"),
};
return { at: new Date().toISOString(), base, more, versions: Object.fromEntries(["pentaryn-stash", "pentaryn-dropbin", "pentaryn-importer"].map(m => [m, game.modules.get(m)?.version ?? null])) };
