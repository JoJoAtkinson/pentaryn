// Party market tests, body `teardown` (async function of P = { L, go }), GM only. Finds everything the tests made; without `go` it only lists it.
// Ours is: one of the ids of layout.mjs, the flag `flags.world.zzMarket`, or a name "ZZ Market …" (chests and shops a case put there).
const { L, go = false } = P;
if (!game.user.isGM) return { ok: false, error: "GM only" };
const ids = JSON.stringify(L).match(/\b(?:00)?zzMkt[A-Za-z0-9]{9,11}\b/g), known = new Set(ids);
const ours = d => known.has(d.id) || d.flags?.world?.zzMarket === true || (d.documentName === "Actor" && d.name.startsWith("ZZ Market "));
const mine = value => /zzMkt/.test(JSON.stringify(value ?? null));
const heroes = Object.values(L.PEOPLE).map(p => p.name);
const find = () => {
  const users = game.users.filter(ours);
  return { users, actors: game.actors.filter(ours), scenes: game.scenes.filter(ours), items: game.items.filter(ours), folders: game.folders.filter(ours),
    messages: game.messages.filter(m => mine(m.toObject()) || heroes.some(n => (m.content ?? "").includes(n))),
    journals: game.journal.filter(j => users.some(u => u.id === j.getFlag("pentaryn-journal", "userId")) || mine(j.flags) || heroes.some(n => j.name.includes(n))),
    combats: game.combats.filter(c => mine(c.toObject())) };
};
const names = f => Object.fromEntries(Object.entries(f).map(([k, l]) => [k, k === "messages" || k === "combats" ? l.length : l.map(d => d.name).join(", ")]));
const f = find(), found = names(f);
if (!go) return { ok: true, listed: true, found };

const was = game.scenes.get(L.MAPS.fire.id)?.getFlag("world", "zzMarketWas");
for (const [key, value] of Object.entries(was ?? {})) if (game.settings.settings.has(`pentaryn-stash.${key}`) && game.settings.get("pentaryn-stash", key) !== value) await game.settings.set("pentaryn-stash", key, value);
const quiet = () => ({ pentarynStash: "zzMktTeardown" });
for (const a of f.actors.filter(a => a.items.size)) await a.deleteEmbeddedDocuments("Item", a.items.map(i => i.id), quiet());      // empty first: unpinning a hero with shared things tells the GMs
const pins = game.modules.get("pentaryn-pins")?.api;
for (const u of f.users) if (u.getFlag("pentaryn-pins", "actor")) await pins?.unpin(u);
for (const c of f.combats) await c.delete();
if (f.scenes.length) await Scene.deleteDocuments(f.scenes.map(s => s.id));
if (f.actors.length) await Actor.deleteDocuments(f.actors.map(a => a.id), quiet());
if (f.items.length) await Item.implementation.deleteDocuments(f.items.map(i => i.id));
for (const j of f.journals) await j.delete();
await new Promise(r => setTimeout(r, 800));
const history = game.settings.get("pentaryn-stash", "history") ?? [], keep = history.filter(e => !mine(e));
if (keep.length !== history.length) await game.settings.set("pentaryn-stash", "history", keep);
for (const u of game.users.filter(u => u.isGM && !ours(u))) {
  const open = Object.entries(u.getFlag("pentaryn-stash", "intents") ?? {}).filter(([, r]) => mine(r)).map(([id]) => id);
  if (open.length) await u.update(Object.fromEntries(open.map(id => [`flags.pentaryn-stash.intents.${id}`, _del])), quiet());
}
const stay = [];
for (const u of f.users) {
  // core keeps a deleted user who is still connected in its list of who is online, and then nobody can log in until a restart
  for (let n = 0; n < 20 && u.active; n++) await new Promise(r => setTimeout(r, 250));
  if (u.active) stay.push(`${u.name}: still connected, close that page and run this again`);
  else await u.delete();
}
const late = find();                                   // chat lines the steps above brought up, too
if (late.messages.length) await ChatMessage.deleteDocuments(late.messages.map(m => m.id));
if (late.folders.length) await Folder.deleteDocuments(late.folders.map(d => d.id));
const left = names(find());
return { ok: !Object.values(left).some(Boolean), removed: found, left, stay };
