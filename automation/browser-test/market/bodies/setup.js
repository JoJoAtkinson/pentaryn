// Party market tests, body `setup` (async function of P = { L }), GM only. Makes or repairs ONLY documents with the ids of layout.mjs, each flagged
// `flags.world.zzMarket`. Copies of the maps come without their tokens, regions (their teleports lead to the real maps), notes and sounds.
const { L } = P;
if (!game.user.isGM) return { ok: false, error: "GM only" };
for (const id of ["pentaryn-stash", "pentaryn-pins", "pentaryn-dropbin", "item-piles"]) if (!game.modules.get(id)?.active) return { ok: false, error: `module ${id} is not active` };
const mark = { world: { zzMarket: true } }, made = [];
const people = Object.values(L.PEOPLE);
/** What stands under one of our ids must be ours. */
const taken = (doc, name) => doc && doc.name !== name && !doc.flags?.world?.zzMarket ? `${doc.id} is taken by ${doc.name}` : null;

for (const [type, id] of Object.entries(L.FOLDERS)) if (!game.folders.has(id)) { await Folder.create({ _id: id, name: "ZZ Market tests", type, flags: mark }, { keepId: true }); made.push(`folder ${type}`); }

// logins: a password nobody ever sees; the runner gives each a new one when it needs it
// the two GM logins are made anew by the runner (bot.mjs openLogins): an Assistant GM may make and delete another one, but not give it a new password
const logins = people.map(p => ({ id: p.user, name: p.login, role: CONST.USER_ROLES.TRUSTED }));
for (const u of logins) {
  const have = game.users.get(u.id), wrong = taken(have, u.name) ?? (!have && game.users.getName(u.name) ? `a user ${u.name} is there already` : null);
  if (wrong) return { ok: false, error: wrong };
  if (have) continue;
  await User.create({ _id: u.id, name: u.name, role: u.role, password: foundry.utils.randomID(32), color: "#7f8c8d", flags: mark }, { keepId: true });
  made.push(`user ${u.name}`);
}

const players = Object.fromEntries(people.map(p => [p.user, 2]));
for (const [key, m] of Object.entries(L.MAPS)) {
  if (game.scenes.has(m.id)) continue;
  const from = game.scenes.get(m.from);
  if (!from) return { ok: false, error: `the map ${m.from} for ${m.name} is not there` };
  const data = from.toObject();
  for (const part of ["_id", "_stats", "tokens", "regions", "notes", "sounds", "drawings", "templates", "thumb"]) delete data[part];
  data.tiles = data.tiles.filter(t => !t.flags?.["pentaryn-prompts"]);
  Object.assign(data, { _id: m.id, name: m.name, navName: "", folder: L.FOLDERS.Scene, navigation: true, active: false, journal: null, playlist: null, playlistSound: null, tokenVision: false,
    ownership: { default: 0, ...players }, flags: mark });
  if (data.environment) data.environment.darknessLevel = 0;
  if (data.fog) data.fog.mode = CONST.FOG_EXPLORATION_MODES?.DISABLED ?? data.fog.mode;
  if (key === "fire") {
    const [c, r] = L.SPOTS.fire.hut, G = L.GRID, [x0, y0, x1, y1] = [c * G - 30, r * G - 30, (c + 1) * G + 30, (r + 1) * G + 30];
    for (const c of [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]]) data.walls.push({ c, sight: 20, move: 20, light: 20, sound: 20 });
  }
  await Scene.create(data, { keepId: true });
  made.push(`scene ${m.name}`);
}

const pins = game.modules.get("pentaryn-pins").api;
for (const p of people) {
  const wrong = taken(game.actors.get(p.hero), p.name);
  if (wrong) return { ok: false, error: wrong };
  if (!game.actors.has(p.hero)) {
    await Actor.create({ _id: p.hero, name: p.name, type: "character", img: "icons/svg/mystery-man.svg", folder: L.FOLDERS.Actor, ownership: { default: 0, [p.user]: 3 },
      system: { abilities: { str: { value: p.str } }, traits: { size: "med" }, attributes: { hp: { value: 30, max: 30 } } },
      prototypeToken: { name: p.name, actorLink: true, lockRotation: true, disposition: 1, sight: { enabled: false } },
      flags: { ...mark, "pentaryn-dropbin": { noLedger: true }, ...(p.ddb ? { ddbimporter: { importId: "zzMktSync0" } } : {}) } }, { keepId: true });
    made.push(`hero ${p.name}`);
  }
  const user = game.users.get(p.user);
  if (user.character?.id !== p.hero) await user.update({ character: p.hero });
  if (user.getFlag("pentaryn-pins", "actor") !== p.hero) {
    const res = await pins.pin(user, { actor: game.actors.get(p.hero), replace: true });
    if (res?.ok === false) return { ok: false, error: `pin ${p.login}: ${res.code} ${res.reason}` };
  }
}

for (const s of Object.values(L.SHOPS)) {
  const wrong = taken(game.actors.get(s.id), s.name);
  if (wrong) return { ok: false, error: wrong };
  if (game.actors.has(s.id)) continue;
  await Actor.create({ _id: s.id, name: s.name, type: "npc", img: "icons/svg/item-bag.svg", folder: L.FOLDERS.Actor, ownership: { default: 0 },
    prototypeToken: { name: s.name, actorLink: true, lockRotation: true, disposition: 0, displayName: 30, texture: { src: "icons/svg/item-bag.svg" } }, flags: mark }, { keepId: true });
  made.push(`shop ${s.name}`);
}
// what the two world settings are when they are not the tests' own: put back at the end of a run and by teardown
const fire = game.scenes.get(L.MAPS.fire.id), was = { ...fire.getFlag("world", "zzMarketWas") };
for (const [key, value] of Object.entries(L.SETTINGS)) if (game.settings.settings.has(`pentaryn-stash.${key}`)) {
  const now = game.settings.get("pentaryn-stash", key);
  if (now !== value || !(key in was)) was[key] = now;
}
if (Object.keys(was).length) await fire.setFlag("world", "zzMarketWas", was);
return { ok: true, made };
