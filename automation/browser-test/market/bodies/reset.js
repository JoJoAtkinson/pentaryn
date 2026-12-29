// Party market tests, body `reset` (async function of P = { L, S, nonce }), GM only: S0, and on top of it what the case's start S says (kit.mjs `start`).
// Touches ONLY the tests' own actors, users, maps, chat lines, History events and move records, and the two market settings.
const { L, S = {}, nonce = foundry.utils.randomID() } = P;
if (!game.user.isGM) return { ok: false, error: "GM only" };
const t0 = Date.now(), people = Object.entries(L.PEOPLE), fire = game.scenes.get(L.MAPS.fire.id), G = L.GRID;
if (!fire || people.some(([, p]) => !game.actors.has(p.hero))) return { ok: false, error: "the test bed is not there: run setup" };
const quiet = () => ({ pentarynStash: "zzMktReset" });        // the ledger and the History take none of this for a loss
const wait = ms => new Promise(r => setTimeout(r, ms));
const mine = value => /zzMkt/.test(JSON.stringify(value ?? null));
const maps = Object.values(L.MAPS).map(m => game.scenes.get(m.id));

// ---- what the case before left: tokens, chests, extra shops, chat, History, move records
for (const s of maps) if (s?.tokens.size) await s.deleteEmbeddedDocuments("Token", s.tokens.map(t => t.id), { noHook: false });
const gone = Date.now(), extra = game.actors.filter(a => a.name.startsWith("ZZ Market "));
if (extra.length) await Actor.deleteDocuments(extra.map(a => a.id), quiet());
const lines = game.messages.filter(m => mine(m.toObject()) || people.some(([, p]) => (m.content ?? "").includes(p.name)));
if (lines.length) await ChatMessage.deleteDocuments(lines.map(m => m.id));
const history = game.settings.get("pentaryn-stash", "history") ?? [], keep = history.filter(e => !mine(e));
if (keep.length !== history.length) await game.settings.set("pentaryn-stash", "history", keep);
for (const u of game.users.filter(u => u.isGM)) {
  const ids = Object.entries(u.getFlag("pentaryn-stash", "intents") ?? {}).filter(([, r]) => mine(r)).map(([id]) => id);
  if (ids.length) await u.update(Object.fromEntries(ids.map(id => [`flags.pentaryn-stash.intents.${id}`, _del])), quiet());
}
for (const [key, value] of Object.entries({ ...L.SETTINGS, ...S.settings })) {
  if (game.settings.settings.has(`pentaryn-stash.${key}`) && game.settings.get("pentaryn-stash", key) !== value) await game.settings.set("pentaryn-stash", key, value);
}

// ---- things
const KINDS = { potion: ["consumable", "potion", 0.5, "icons/consumables/potions/bottle-round-corked-red.webp"], scroll: ["consumable", "scroll", 0.1, "icons/sundries/scrolls/scroll-bound-black-tan.webp"],
  arrows: ["consumable", "ammo", 0.05, "icons/weapons/ammunition/arrows-broadhead-white.webp"], sword: ["weapon", "martialM", 3, "icons/weapons/swords/greatsword-crossguard-steel.webp"],
  mace: ["weapon", "simpleM", 4, "icons/weapons/maces/mace-round-spiked-black.webp"], bow: ["weapon", "martialR", 2, "icons/weapons/bows/shortbow-recurve.webp"],
  heavy: ["equipment", "heavy", 65, "icons/equipment/chest/breastplate-banded-steel.webp"], medium: ["equipment", "medium", 20, "icons/equipment/chest/breastplate-banded-steel.webp"],
  light: ["equipment", "light", 13, "icons/equipment/chest/breastplate-banded-steel.webp"], shield: ["equipment", "shield", 6, "icons/svg/shield.svg"], cloak: ["equipment", "clothing", 1, "icons/svg/item-bag.svg"],
  gloves: ["equipment", "clothing", 2, "icons/svg/item-bag.svg"], ring: ["equipment", "ring", 0.1, "icons/equipment/finger/ring-band-engraved-lines-gold.webp"],
  tool: ["tool", "", 1, "icons/svg/item-bag.svg"], kit: ["consumable", "", 3, "icons/svg/item-bag.svg"], gem: ["loot", "gem", 0.01, "icons/commodities/gems/gem-faceted-oval-blue.webp"],
  junk: ["loot", "", 1, "icons/svg/item-bag.svg"], bag: ["container", "", 5, "icons/containers/bags/pack-leather-brown.webp"], purse: ["container", "", 1, "icons/containers/bags/coinpouch-simple-leather-tan.webp"],
  feature: ["feat", "class", 0, "icons/svg/book.svg"] };
const now = Date.now(), knowers = party => Object.fromEntries(people.filter(([, p]) => p.party === party).map(([, p]) => [p.hero, true]));
/** An item of layout.mjs, or of a case, as Foundry stores it. `on`: uuid of the actor it goes to; `order`: names, another order of To sell than S0's. */
function data(it, on, { order, ddb = 0, party = 1 } = {}) {
  const [type, subtype, weight, img] = KINDS[it.k], id = it.id ?? foundry.utils.randomID(), stash = {};
  if (type === "feat") return { _id: id, name: it.name, type, img, system: { type: { value: subtype } } };
  const system = { quantity: it.stock === undefined ? it.q ?? 1 : it.stock ?? 1, weight: { value: it.w ?? weight, units: "lb" }, price: { value: it.price, denomination: "gp" }, identified: !it.hidden };
  if (subtype) system.type = { value: subtype };
  if (it.magic) system.properties = ["mgc", ...(it.k === "bag" ? ["weightlessContents"] : [])];
  if (it.rarity) system.rarities = [it.rarity];
  if (it.worn) system.equipped = true;
  if (it.hidden) system.unidentified = { name: it.hidden, description: "" };
  if (it.coins) system.currency = it.coins;
  if (it.in) system.container = it.in;
  if (it.k === "purse") stash.purse = true;
  if (it.shared) Object.assign(stash, { shared: true, since: now - 60000, knownBy: knowers(party) });
  const rank = order?.indexOf(it.name);
  if (order ? rank >= 0 : it.rank) stash.sell = { rank: order ? rank + 1 : it.rank, by: null, at: now, of: `${on}.Item.${id}` };
  const flags = Object.keys(stash).length ? { "pentaryn-stash": stash } : {};
  if (ddb) flags.ddbimporter = { id: 990000 + ddb, definitionId: 880000 + ddb };
  if (it.stock !== undefined) flags["item-piles"] = { item: { infiniteQuantity: it.stock === null ? "yes" : "no", ...(it.service ? { isService: true } : {}) }, ...(it.lot ? { system: { quantityForPrice: it.lot } } : {}) };
  return { _id: id, name: it.name, type, img, system, flags };
}
async function fill(actor, items) {
  if (actor.items.size) await actor.deleteEmbeddedDocuments("Item", actor.items.map(i => i.id), quiet());
  const outer = items.filter(i => !i.system?.container), inner = items.filter(i => i.system?.container);
  for (const part of [outer, inner]) if (part.length) await actor.createEmbeddedDocuments("Item", part, { ...quiet(), keepId: true });
}

// ---- heroes
await Promise.all(people.map(async ([k, p]) => {
  const actor = game.actors.get(p.hero), hero = { ...p, ...S.heroes?.[k] }, on = p.party === 1 || S.second;
  const own = (hero.items ?? []).filter(i => !(S.without?.[k] ?? []).includes(i.name)).concat(S.extra?.[k] ?? []);
  await fill(actor, own.map((i, n) => data(i, actor.uuid, { order: p.party === 1 ? S.sell : undefined, party: p.party, ddb: p.ddb && i.k !== "purse" ? n + 1 : 0 })));
  const list = !on || !p.party || S.unticked?.includes(k) ? null : L.LISTS[p.party];
  const change = { "system.attributes.hp.value": 30, "flags.pentaryn-dropbin.noLedger": true, "flags.pentaryn-stash": _replace({ party: { list, by: null, at: null } }) };
  for (const d of ["pp", "gp", "ep", "sp", "cp"]) change[`system.currency.${d}`] = d === "gp" ? hero.gp : 0;
  if (p.ddb) change["flags.ddbimporter"] = _replace({ importId: "zzMktSync0" });
  await actor.update(change, quiet());
  if (p.room !== undefined) {                          // so many pounds below the limit: the two anvils make up for it
    const load = actor.system.attributes.encumbrance, anvil = actor.items.get(p.items.find(i => i.name === "Anvil").id), rest = load.value - 2 * anvil.system.weight.value;
    await anvil.update({ "system.weight.value": Math.round((load.max - p.room - rest) / 2 * 1000) / 1000 }, quiet());
  }
}));

// ---- shops
const pile = { enabled: true, type: "merchant", distance: 5, deleteWhenEmpty: false, canInspectItems: true, displayQuantity: "yes", infiniteCurrencies: true, keepZeroQuantity: false, buyPriceModifier: 1, sellPriceModifier: 0.5,
  purchaseOnly: true, description: "" };
await Promise.all(Object.values(L.SHOPS).map(async s => {
  let actor = game.actors.get(s.id);
  if (!actor) actor = await Actor.create({ _id: s.id, name: s.name, type: "npc", img: "icons/svg/item-bag.svg", folder: L.FOLDERS.Actor, ownership: { default: 0 },
    prototypeToken: { name: s.name, actorLink: true, lockRotation: true, disposition: 0, displayName: 30, texture: { src: "icons/svg/item-bag.svg" } }, flags: { world: { zzMarket: true } } }, { keepId: true });
  await actor.update({ "flags.item-piles": _replace({ data: pile }), "flags.world": _replace({ zzMarket: true }) });
  const idIn = code => s.items.find(g => g.id.startsWith(`zzMktG${code}`)).id;
  await fill(actor, s.items.map(g => data(g.in ? { ...g, in: idIn(g.in) } : g, actor.uuid)));
}));
// the shelf the restock macro fills from (F5): there, but no market stock until the case says so
const shelf = game.folders.get(L.FOLDERS.Item);
if (shelf.flags.world?.marketGroup) await shelf.update({ "flags.world.marketGroup": _del });
const stockIds = L.RESTOCK.items.map(i => i.id).filter(id => game.items.has(id));
if (stockIds.length !== L.RESTOCK.items.length) {
  if (stockIds.length) await Item.implementation.deleteDocuments(stockIds);
  await Item.implementation.createDocuments(L.RESTOCK.items.map(i => { const d = data(i, ""); return { ...d, folder: shelf.id, flags: { ...d.flags, world: { zzMarket: true } } }; }), { keepId: true });
}

// ---- who has met whom: the GM's page writes it up to half a second after the last token stood there
await wait(Math.max(0, 800 - (Date.now() - gone)));
await Actor.updateDocuments(people.map(([k, p]) => ({ _id: p.hero, "flags.pentaryn-stash.met": S.met?.some(pair => pair.includes(k))
  ? _replace(Object.fromEntries(S.met.filter(pair => pair.includes(k)).map(([a, b]) => [L.PEOPLE[a === k ? b : a].hero, true]))) : _del })), quiet());

// ---- wishes
const wishes = {};
for (const [n, w] of (S.wishes ?? []).entries()) {
  const id = `zzMktWish${String(n).padStart(7, "0")}`, hero = L.PEOPLE[w.who].hero, s = L.SHOPS[w.shop], g = s?.items.find(i => i.name === w.name);
  if (!w.gold && !g) return { ok: false, error: `no such goods: ${w.shop} ${w.name}` };
  const base = { list: w.list, rank: n + 1, last: { by: L.PEOPLE[w.by ?? w.who].hero, what: w.list === "buy" ? "added" : "wished", at: now - (w.days ?? 0) * 86400000 } };
  (wishes[hero] ??= {})[`flags.pentaryn-stash.wishes.${id}`] = _replace(w.gold ? { ...base, kind: "gold", gp: w.gold }
    : { ...base, kind: "item", shop: `Actor.${s.id}`, name: g.name, type: KINDS[g.k][0], img: KINDS[g.k][3], quantity: w.q ?? 1 });
}
if (Object.keys(wishes).length) await Actor.updateDocuments(Object.entries(wishes).map(([_id, change]) => ({ _id, ...change })), quiet());

// ---- tokens: S.at = { O: "f1", W: "hut", B: null }; left out: at the fire
for (const [key, m] of Object.entries(L.MAPS)) {
  const scene = game.scenes.get(m.id), rows = [];
  const put = async (actor, id, [c, r], more = {}) => { const d = (await actor.getTokenDocument({ x: c * G, y: r * G }, { parent: scene })).toObject(); rows.push({ ...d, _id: id, x: c * G, y: r * G, ...more }); };
  for (const [k, p] of people) {
    if (k === "T" || (p.party !== 1 && !S.second)) continue;
    const at = S.at && k in S.at ? S.at[k] : "fire", where = at === "hut" ? "fire" : at;
    if (where === key) await put(game.actors.get(p.hero), p.token, L.SPOTS[key][at === "hut" ? "hut" : k]);
  }
  for (const s of Object.values(L.SHOPS)) if (s.map === key) await put(game.actors.get(s.id), s.token, L.SPOTS[key][s.spot], { flags: { "item-piles": { data: pile } } });
  if (rows.length) await scene.createEmbeddedDocuments("Token", rows, { keepId: true });
}

// ---- chests at the fire (H1): Item Piles' own creation, as any other pile
const chests = {};
for (const c of S.chests ?? []) {
  const [x, y] = L.SPOTS.fire[c.spot];
  const res = await game.itempiles.API.createItemPile({ sceneId: fire.id, position: { x: x * G, y: y * G }, createActor: true, actor: `ZZ Market ${c.name}`, items: c.items.map(i => data({ ...i, id: foundry.utils.randomID() }, "")),
    itemPileFlags: { enabled: true, type: "container", locked: false, closed: false, distance: 10, deleteWhenEmpty: false, shareItemsEnabled: true, shareCurrenciesEnabled: true } });
  const token = await fromUuid(res.tokenUuid ?? res);
  for (let n = 0; n < 60 && token.actor.items.size < c.items.length; n++) await wait(100);        // they come a quarter second after the token
  if (token.actor.items.size < c.items.length) return { ok: false, error: `${c.name}: its items did not arrive` };
  await token.update({ name: `ZZ Market ${c.name}` });
  if (c.coins) await token.actor.update(Object.fromEntries(Object.entries(c.coins).map(([d, n]) => [`system.currency.${d}`, n])));
  chests[c.name] = token.id;
}
await fire.setFlag("world", "zzMarketReset", nonce);   // the last write: a page that has it has all of the above
return { ok: true, nonce, chests, ms: Date.now() - t0 };
