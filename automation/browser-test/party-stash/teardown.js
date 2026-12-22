// Party stash suite: remove everything the suite made. Body of an async function; GM only. Run it as the headless GM (mcp__foundry__eval-js) to remove the ZZ Stash GM users too.
// Reads globalThis.ZZSTASH: { dryRun?: true, keepUser?: <user id that runs this and therefore stays> }. Removes ONLY documents named "ZZ Stash ..." or with a "zzStash"/"00zzStash" id.
const P = globalThis.ZZSTASH ?? {};
if (!game.user.isGM) return { ok: false, error: "GM only" };
const mine = d => d && (d.name?.startsWith("ZZ Stash") || /^(00)?zzStash/.test(d.id));
const touches = value => JSON.stringify(value ?? null).includes("zzStash");
const users = game.users.filter(u => mine(u) && u.name.startsWith("ZZ Stash"));
const actors = game.actors.filter(a => a.name.startsWith("ZZ Stash"));
const scenes = game.scenes.filter(s => s.name.startsWith("ZZ Stash"));
const combats = game.combats.filter(c => scenes.includes(c.scene) || c.combatants.some(x => actors.some(a => a.id === x.actorId)));
const messages = game.messages.filter(m => (m.content ?? "").includes("ZZ Stash") || (m.speaker?.alias ?? "").includes("ZZ Stash") || users.some(u => u.id === m.author?.id));
const journals = game.journal.filter(j => j.name.includes("ZZ Stash") || users.some(u => u.id === j.getFlag("pentaryn-journal", "userId")));
const folders = game.folders.filter(f => f.name.includes("ZZ Stash"));
const found = { users: users.map(u => u.name), actors: actors.map(a => a.name), scenes: scenes.map(s => s.name), combats: combats.length, messages: messages.length, journals: journals.map(j => j.name), folders: folders.map(f => f.name) };
if (P.dryRun) return { ok: true, dryRun: true, found };

// empty the heroes first: unpinning somebody with shared things on them would whisper the GMs about it
for (const a of actors.filter(a => a.items.size)) await a.deleteEmbeddedDocuments("Item", a.items.map(i => i.id), { pentarynStash: true });
const pins = game.modules.get("pentaryn-pins")?.api;
for (const u of users) if (u.getFlag("pentaryn-pins", "actor") && pins) await pins.unpin(u);
for (const c of combats) await c.delete();
if (messages.length) await ChatMessage.deleteDocuments(messages.map(m => m.id));
if (scenes.length) await Scene.deleteDocuments(scenes.map(s => s.id));
if (actors.length) await Actor.deleteDocuments(actors.map(a => a.id));
for (const j of journals) await j.delete();
for (const f of folders.filter(f => game.folders.has(f.id))) await f.delete({ deleteSubfolders: true, deleteContents: true });
if (game.settings.settings.has("pentaryn-stash.history")) {
  const log = game.settings.get("pentaryn-stash", "history") ?? [];
  const keep = log.filter(e => !touches(e));
  if (keep.length !== log.length) await game.settings.set("pentaryn-stash", "history", keep);
}
// a thing a test hero lost by hand (thrown away, dropped) is in dropbin's ledger; the counter stays
if (game.settings.settings.has("pentaryn-dropbin.log")) {
  const log = game.settings.get("pentaryn-dropbin", "log") ?? [];
  const keep = log.filter(e => !touches(e.fromActorId));
  if (keep.length !== log.length) await game.settings.set("pentaryn-dropbin", "log", keep);
}
for (const u of game.users.filter(u => u.isGM && !users.includes(u))) {
  const intents = u.getFlag("pentaryn-stash", "intents") ?? {};
  const gone = Object.entries(intents).filter(([, r]) => touches(r)).map(([id]) => id);
  if (gone.length) await u.update(Object.fromEntries(gone.map(id => [`flags.pentaryn-stash.intents.${id}`, _del])), { pentarynStash: "zzteardown" });
}
const leftUsers = [];
for (const u of users) {
  if (u.id === game.user.id || u.id === P.keepUser) { leftUsers.push(u.name); continue; }
  try { await u.delete(); } catch (err) { leftUsers.push(`${u.name}: ${err.message}`); }
}
const left = {
  users: leftUsers,
  actors: game.actors.filter(a => a.name.startsWith("ZZ Stash")).map(a => a.name),
  scenes: game.scenes.filter(s => s.name.startsWith("ZZ Stash")).map(s => s.name),
  ledger: (game.settings.settings.has("pentaryn-dropbin.log") ? game.settings.get("pentaryn-dropbin", "log") : []).filter(touches).length,
  history: (game.settings.settings.has("pentaryn-stash.history") ? game.settings.get("pentaryn-stash", "history") : []).filter(touches).length,
};
return { ok: !left.actors.length && !left.scenes.length, removed: found, left };
