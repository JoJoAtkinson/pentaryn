// Party stash suite: put the suite's world into one case's start state. Body of an async function; GM only. Reads globalThis.ZZSTASH (the spec).
// Touches ONLY the suite's scenes, heroes, users, piles, their combats, chat lines, History events and move records. Run setup.js once before.
// Spec: { heroes: { A: { str, at: ["cellar","A"] | [scene, [c,r]] | null | [at, at], items: [Item], coins: {gp}, pinned,
//                         list: 1 | 2 | null (whose party on the Party tab; left out: 1, for E none), ddb: true (a D&D Beyond character) } },
//         doors: { d1: "open"|"closed" }, piles: [{ key, spot, type: "pile"|"container"|"merchant", locked, distance, deleteWhenEmpty, items: [Item], coins, never: [name] }],
//         combats: [{ scene: "cellar", heroes: ["A"] }] }
// Item: { k: kind, n: name, q, w, shared: "all" | ["A"], price: gp, days: age of `since` in days, equipped, attuned, in: bag name, coins, hidden (unidentified name) }
const P = globalThis.ZZSTASH ?? {};
if (!game.user.isGM) return { ok: false, error: "GM only" };
const cellar = game.scenes.get("zzStashScene0001");
const L = cellar?.flags.world?.zzStash;
if (!L) return { ok: false, error: "scene zzStashScene0001 is missing (run setup.js)" };
const G = L.grid;
const KEYS = Object.keys(L.users);
const heroIds = new Set(KEYS.map(k => L.users[k].hero));
const sceneIds = Object.values(L.scenes).map(s => s.id);
const move = { pentarynStash: true };   // dropbin's ledger does not count these deletes as losses
const pins = game.modules.get("pentaryn-pins")?.api;
if (!pins) return { ok: false, error: "pentaryn-pins has no api" };
const dayMs = 86400000;
const now = Date.now();

// ---- leftovers of the case before
for (const c of [...game.combats]) if (sceneIds.includes(c.scene?.id) || c.combatants.some(x => heroIds.has(x.actorId))) await c.delete();
for (const id of sceneIds) {
  const s = game.scenes.get(id);
  if (s.tokens.size) await s.deleteEmbeddedDocuments("Token", s.tokens.map(t => t.id), { noHook: false });
}
const pileActors = game.actors.filter(a => a.name.startsWith("ZZ Stash Pile"));
if (pileActors.length) await Actor.deleteDocuments(pileActors.map(a => a.id));
const touches = value => { const s = JSON.stringify(value ?? null); return s.includes("zzStash"); };
for (const u of game.users.filter(u => u.isGM)) {
  const intents = u.getFlag("pentaryn-stash", "intents") ?? {};
  const mine = Object.entries(intents).filter(([, r]) => touches(r)).map(([id]) => id);
  if (mine.length) await u.update(Object.fromEntries(mine.map(id => [`flags.pentaryn-stash.intents.${id}`, _del])), { pentarynStash: "zzreset" });
}
if (game.settings.settings.has("pentaryn-stash.history")) {
  const log = game.settings.get("pentaryn-stash", "history") ?? [];
  const keep = log.filter(e => !touches(e));
  if (keep.length !== log.length) await game.settings.set("pentaryn-stash", "history", keep);
}
const lines = game.messages.filter(m => (m.content ?? "").includes("ZZ Stash") || (m.speaker?.alias ?? "").includes("ZZ Stash"));
if (lines.length) await ChatMessage.deleteDocuments(lines.map(m => m.id));

// who has met whom: the active GM records it up to half a second after the last token stood there, so wait before clearing
await new Promise(r => setTimeout(r, 700));
for (const id of heroIds) if (game.actors.get(id)?.getFlag("pentaryn-stash", "met")) await game.actors.get(id).update({ "flags.pentaryn-stash.met": _del });

// ---- doors
for (const w of cellar.walls.filter(w => w.door)) {
  const name = w.flags.world?.zzDoor;
  const want = (P.doors?.[name] ?? (name === "dE" ? "closed" : "open")) === "open" ? CONST.WALL_DOOR_STATES.OPEN : CONST.WALL_DOOR_STATES.CLOSED;
  if (w.ds !== want) await w.update({ ds: want });
}

// ---- items
const base = { gem: ["loot", "gem", 0.1, "icons/commodities/gems/gem-faceted-oval-blue.webp"], trinket: ["loot", "", 0.1, "icons/svg/item-bag.svg"],
  potion: ["consumable", "potion", 0.5, "icons/consumables/potions/bottle-round-corked-red.webp"], scroll: ["consumable", "scroll", 0.1, "icons/sundries/scrolls/scroll-bound-black-tan.webp"],
  arrows: ["consumable", "ammo", 0.05, "icons/weapons/ammunition/arrows-broadhead-white.webp"], sword: ["weapon", "martialM", 3, "icons/weapons/swords/greatsword-crossguard-steel.webp"],
  dagger: ["weapon", "simpleM", 1, "icons/weapons/daggers/dagger-straight-blue.webp"], claws: ["weapon", "natural", 0, "icons/creatures/claws/claw-hooked-curved.webp"],
  armor: ["equipment", "heavy", 65, "icons/equipment/chest/breastplate-banded-steel.webp"], ring: ["equipment", "ring", 0.1, "icons/equipment/finger/ring-band-engraved-lines-gold.webp"],
  junk: ["loot", "gear", 10, "icons/svg/item-bag.svg"], bag: ["container", "", 5, "icons/containers/bags/pack-leather-brown.webp"], purse: ["container", "", 1, "icons/containers/bags/coinpouch-simple-leather-tan.webp"] };
const since = it => now - (it.days ?? 0) * dayMs - 60000;
const knowers = list => Object.fromEntries((list === "all" ? KEYS.filter(k => k !== "E") : list).map(k => [L.users[k].hero, true]));
function dataOf(it) {
  const [type, subtype, weight, img] = base[it.k] ?? base.trinket;
  const system = { quantity: it.q ?? 1, weight: { value: it.w ?? weight, units: "lb" } };
  if (subtype) system.type = { value: subtype };
  if (it.price !== undefined) system.price = { value: it.price, denomination: "gp" };
  if (type === "weapon") system.properties = it.k === "dagger" ? ["lgt", "fin"] : [];
  if (it.equipped) system.equipped = true;
  if (it.attune) system.attunement = "required";
  if (it.attuned) { system.attunement = "required"; system.attuned = true; system.equipped = true; }
  if (it.hidden) { system.identified = false; system.unidentified = { name: it.hidden, description: "<p>A cloudy thing.</p>" }; }
  if (it.coins) system.currency = it.coins;
  const data = { name: it.n, type, img, system, flags: {} };
  if (it.code) data.flags.world = { idCode: it.code };
  if (it.k === "purse") data.flags["pentaryn-stash"] = { purse: true };
  if (it.shared) data.flags["pentaryn-stash"] = { ...data.flags["pentaryn-stash"], shared: true, since: since(it), knownBy: knowers(it.shared) };
  else if (it.days !== undefined) data.flags["pentaryn-stash"] = { ...data.flags["pentaryn-stash"], since: since(it) };
  return data;
}
async function addItems(actor, items) {
  if (!items?.length) return;
  const outer = items.filter(i => !i.in);
  const made = await actor.createEmbeddedDocuments("Item", outer.map(dataOf), move);
  const bags = new Map(made.map(d => [d._source.name, d.id]));   // by name: they do not come back in the order they were sent
  const inner = items.filter(i => i.in);
  if (inner.length) {
    const bagIdOf = i => bags.get(i.in);
    await actor.createEmbeddedDocuments("Item", inner.map(i => { const d = dataOf(i); d.system.container = bagIdOf(i); return d; }), move);
  }
}

// ---- heroes, pins and tokens
const spot = at => (Array.isArray(at?.[1]) ? at[1] : L.spots[at[0]][at[1]]);
const out = { ok: true, items: {}, ids: {}, piles: {}, at: now };
for (const k of KEYS) {
  const u = L.users[k];
  const actor = game.actors.get(u.hero);
  if (!actor) return { ok: false, error: `hero ${u.heroName} is missing (run setup.js)` };
  const h = P.heroes?.[k] ?? {};
  if (actor.items.size) await actor.deleteEmbeddedDocuments("Item", actor.items.map(i => i.id), move);
  const update = { "system.abilities.str.value": h.str ?? 10, "system.attributes.hp.value": 20, "system.attributes.hp.max": 20 };
  for (const d of ["pp", "gp", "ep", "sp", "cp"]) update[`system.currency.${d}`] = h.coins?.[d] ?? 0;
  if (actor.getFlag("pentaryn-stash", "markers")) update["flags.pentaryn-stash.markers"] = _del;
  for (const flag of ["stamp", "wishes", "coinsHere"]) if (actor.getFlag("pentaryn-stash", flag) !== undefined) update[`flags.pentaryn-stash.${flag}`] = _del;
  const list = h.list === undefined ? (k === "E" ? null : 1) : h.list;
  update["flags.pentaryn-stash.party"] = _replace({ list: list && `zzStashList0000${list}`, by: null, at: null });
  if (h.ddb) update["flags.ddbimporter"] = _replace({ importId: "zzSync1" });
  else if (actor.flags.ddbimporter) update["flags.ddbimporter"] = _del;
  await actor.update(update);
  await addItems(actor, h.items);
  out.items[k] = Object.fromEntries(actor.items.map(i => [i._source.name, i.id]));
  out.ids[k] = actor.items.map(i => i.id).sort().join();
  const at = h.at === undefined ? ["cellar", k] : h.at;
  const places = at === null ? [] : Array.isArray(at[0]) ? at : [at];
  let n = 0;
  for (const place of places) {
    const scene = game.scenes.get(L.scenes[place[0]].id);
    const [c, r] = spot(place);
    const td = await actor.getTokenDocument({ x: c * G, y: r * G }, { parent: scene });
    const data = td.toObject();
    data._id = n ? foundry.utils.randomID() : u.token;
    Object.assign(data, { x: c * G, y: r * G, actorLink: true });
    await scene.createEmbeddedDocuments("Token", [data], { keepId: true });
    n++;
  }
}
for (const k of KEYS) {
  const u = L.users[k];
  const user = game.users.get(u.id);
  const want = (P.heroes?.[k]?.pinned ?? true) ? u.hero : null;
  if ((user.getFlag("pentaryn-pins", "actor") ?? null) === want) continue;
  const res = want ? await pins.pin(user, { actor: game.actors.get(want), replace: true }) : await pins.unpin(user);
  if (res && res.ok === false) return { ok: false, error: `pin ${u.name}: ${res.code} ${res.reason}` };
}

// ---- piles (Item Piles' own creation; the loot window and the stash read them as any other pile)
for (const p of P.piles ?? []) {
  const [c, r] = L.spots.cellar[p.spot];
  const res = await game.itempiles.API.createItemPile({
    sceneId: cellar.id, position: { x: c * G, y: r * G }, createActor: true, actor: `ZZ Stash Pile ${p.key}`,
    // with ids: Item Piles files what it is handed under each item's `_id`, and without them only the last one arrives
    items: (p.items ?? []).map(it => ({ _id: foundry.utils.randomID(), ...dataOf(it) })),
    itemPileFlags: { enabled: true, type: p.type ?? "pile", locked: !!p.locked, closed: false, distance: p.distance ?? 10, deleteWhenEmpty: p.deleteWhenEmpty ?? false, shareItemsEnabled: true, shareCurrenciesEnabled: true },
  });
  const token = await fromUuid(res.tokenUuid ?? res);
  if (!token) return { ok: false, error: `pile ${p.key} was not created` };
  // Item Piles adds an unlinked pile's items a quarter second after its token
  for (let n = 0; n < 60 && token.actor.items.size < (p.items?.length ?? 0); n++) await new Promise(r => setTimeout(r, 100));
  if (token.actor.items.size < (p.items?.length ?? 0)) return { ok: false, error: `pile ${p.key}: its items did not arrive` };
  await token.update({ name: `ZZ Stash Pile ${p.key}` });
  const actor = token.actor;
  if (p.coins) await actor.update(Object.fromEntries(Object.entries(p.coins).map(([d, v]) => [`system.currency.${d}`, v])));
  for (const name of p.never ?? []) {
    const item = actor.items.find(i => i._source.name === name);
    const done = await game.modules.get("pentaryn-dropbin").api.noLoot(item, { on: true });
    if (done && done.ok === false) return { ok: false, error: `never loot ${name}: ${done.reason}` };
  }
  out.piles[p.key] = { token: token.uuid, actor: actor.uuid, tokenId: token.id, items: Object.fromEntries(actor.items.map(i => [i._source.name, i.id])) };
}

// ---- fights
for (const f of P.combats ?? []) {
  const scene = game.scenes.get(L.scenes[f.scene].id);
  const combat = await Combat.create({ scene: scene.id, active: false });
  await combat.createEmbeddedDocuments("Combatant", f.heroes.map(k => ({ actorId: L.users[k].hero, tokenId: L.users[k].token, sceneId: scene.id })));
  await combat.update({ round: 1, turn: 0 });
}
return out;
