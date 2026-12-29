// The count of the party market: a buy and its Undo on random parties. Nothing is lost, doubled or below 0, and Undo is
// the start again, also after somebody took over a purse or a stack, changed coins, or the shop was restocked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMarket, copyData, hashId, itemOf, pieceCp, planBuy, planUndo, purseData, seededRandom } from "../stash-core.mjs";
import { IDS, LIST, NOW, member, rawItem } from "./fixtures/party.mjs";
import * as X from "./fixtures/market.mjs";

const { bram, dell, mira, sol } = IDS;
const KEYS = ["bram", "dell", "mira", "sol"], CP = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };
const copper = coins => Object.entries(coins ?? {}).reduce((n, [d, k]) => n + k * CP[d], 0);
const sum = (rows, of) => rows.reduce((n, r) => n + of(r), 0);
const raws = new Map([...KEYS, X.CURIO, X.SMITH].flatMap(k => (X.HEROES[k]?.items ?? X.SHOPS.find(s => s._id === k).items).map(i => [X.uuidOf(k, i.name), i])));
const REQUEST = { requestId: X.BUY_REQUEST, by: bram, now: NOW };
const buyOf = (over = {}) => planBuy({ market: X.MARKET, lots: X.LOTS, cut: X.marketCut(), rawOf: u => raws.get(u), ...REQUEST, ...over });

/** A world of raw data that takes a Deal as the server does: each row once, in the order of its fields. */
class World {
  constructor({ heroes, shops }) { Object.assign(this, structuredClone({ heroes, shops })); }
  hero(uuid) { return this.heroes.find(h => uuid.startsWith(`Actor.${h.id}`)); }
  raw(uuid) { const id = uuid.split(".").at(-1); return (this.hero(uuid)?.items ?? this.shops).find(i => i._id === id); }
  cut() {
    return { enabled: true, scenes: {}, members: this.heroes.map(({ key, id, items, coins, wishes, markers, ddb }) =>
      member(key, { id, coins: { ...coins }, items: items.map(i => itemOf(i)), wishes, markers: Object.values(markers), ddb, list: LIST, online: false })) };
  }
  add(to, raw) {
    assert.ok(!this.hero(to).items.some(i => i._id === raw._id), "an id twice");
    this.hero(to).items.push(raw);
  }
  apply(deal) {
    const plain = structuredClone(deal), count = n => (assert.ok(Number.isInteger(n) && n >= 0, `${n} is no count`), n);
    const touched = [...deal.stock, ...deal.sold, ...deal.back, ...deal.coins].map(r => r.uuid);
    assert.equal(new Set(touched).size, touched.length, "one document written twice in a batch");
    for (const { uuid, id, wish } of plain.wishes) { if (wish) this.hero(uuid).wishes[id] = wish; else delete this.hero(uuid).wishes[id]; }
    for (const { uuid, quantity } of [...plain.stock, ...plain.sold, ...plain.back]) this.raw(uuid).system.quantity = count(quantity);
    for (const { uuid, quantity } of plain.sold) if (!quantity) this.hero(uuid).items = this.hero(uuid).items.filter(i => i !== this.raw(uuid));
    for (const { actor, marker } of plain.mark) this.hero(actor).markers[marker.id] = marker;
    for (const { uuid, set } of plain.coins) {
      Object.values(set).forEach(count);
      Object.assign(uuid.includes(".Item.") ? this.raw(uuid).system.currency : this.hero(uuid).coins, set);
    }
    if (plain.newPurse) this.add(plain.newPurse.to, purseData(plain.newPurse, { name: "Party Purse", img: "" }));
    for (const { to, id, from, quantity, flag } of plain.items) this.add(to, copyData(typeof from === "string" ? this.raw(from) : from, { id, parent: null, quantity: count(quantity), flag }));
  }
  /** All that counts: pieces by carrier and name, own coins, party gold, wishes, stock. */
  state() {
    const things = {}, isPurse = i => i.flags["pentaryn-stash"]?.purse;
    for (const h of this.heroes) for (const i of h.items) if (!isPurse(i)) things[`${h.key} ${i.name}`] = (things[`${h.key} ${i.name}`] ?? 0) + i.system.quantity;
    return { things, own: this.heroes.map(h => copper(h.coins)), fund: sum(this.heroes.flatMap(h => h.items.filter(isPurse)), i => copper(i.system.currency)),
      wishes: this.heroes.map(h => structuredClone(h.wishes)), stock: Object.fromEntries(this.shops.map(i => [i._id, i.system.quantity])) };
  }
}

/** A random party with purses, things to sell (stacks, two of one D&D Beyond row), a shop, and This buy. */
function deal(seed) {
  const rnd = seededRandom(seed), int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), some = p => rnd() < p, pick = list => list[int(0, list.length - 1)];
  const coins = max => ({ pp: int(0, max / 10), gp: int(0, max), ep: int(0, 3), sp: int(0, 30), cp: int(0, 30) });
  const shops = Array.from({ length: 5 }, (_, n) => ({ ...rawItem(`Goods ${n}`, { type: "consumable", quantity: int(0, 60) }), lot: pick([1, 1, 20]), cp: int(1, 40000), endless: some(0.3) }));
  const heroes = KEYS.map(key => {
    const ddb = some(0.5), first = int(0, 4), uuid = X.actorUuid(key), items = [];
    if (some(0.5)) items.push(rawItem(`${key} purse`, { type: "container", currency: coins(400), flag: { shared: true, purse: true, knownBy: { [bram]: true } } }));
    for (let n = int(0, 4); n > 0; n--) {
      const i = rawItem(`Loot ${n} ${key}`, { quantity: int(1, 30), price: { value: int(1, 20000), denomination: "cp" }, ...(ddb && some(0.7) ? { ddb: { id: 70 + int(0, 2), definitionId: 7 } } : {}) });
      i.flags["pentaryn-stash"] = { ...(some(0.5) ? { shared: true, since: NOW, knownBy: { [sol]: true } } : {}), sell: { rank: rnd(), by: null, at: NOW, of: `${uuid}.Item.${i._id}` } };
      items.push(i);
    }
    const wishes = Object.fromEntries(Array.from({ length: int(0, 3) }, (_, n) => [hashId(key, n), some(0.3) ? { kind: "gold", list: "buy", rank: n, gp: int(1, 300) }
      : { kind: "item", list: "buy", rank: n, shop: `Actor.${X.CURIO}`, type: "consumable", img: "", name: shops[(first + n) % shops.length].name, quantity: int(1, 3) }]));
    return { key, id: IDS[key], ddb, coins: coins(50), markers: {}, items, wishes };
  });
  const world = new World({ heroes, shops }), cut = world.cut(), tradeInCut = pick([0, 0, 10, 33]), lots = {};
  for (const h of heroes) for (const [id, w] of Object.entries(h.wishes)) {
    const s = shops.find(i => i.name === w.name), stock = s && Math.floor(s.system.quantity / s.lot);
    if (s) lots[`${h.id}.${id}`] = { state: s.endless || stock ? "ok" : "out", item: `Actor.${X.CURIO}.Item.${s._id}`, img: "", cp: s.cp, lot: s.lot, stock: s.endless ? null : stock, have: s.endless ? null : s.system.quantity, pieceCp: s.cp };
  }
  return { world, lots, tradeInCut, market: buildMarket({ cut, viewer: bram, list: LIST, lots, tradeInCut, helpers: [], gm: false }) };
}

/** What a table does between a buy and its Undo, with what the start would then be. */
const BETWEEN = {
  nothing() {},
  "the purses change hands": ({ world }) => {
    const purses = world.heroes.flatMap(h => h.items.filter(i => i.flags["pentaryn-stash"].purse));
    for (const h of world.heroes) h.items = h.items.filter(i => !purses.includes(i));
    world.heroes[3].items.push(...purses.map((p, n) => ({ ...p, _id: hashId("claimed", n) })));
  },
  "the rest of a stack is claimed": ({ world, receipt, start }) => {
    for (const { uuid, name } of receipt.flag.sold) {
      const rest = world.raw(uuid), from = world.hero(uuid), to = world.heroes.find(h => h !== from);
      if (!rest) continue;
      from.items = from.items.filter(i => i !== rest);
      to.items.push({ ...rest, _id: hashId("claimed", uuid) });
      start.things[`${to.key} ${name}`] = rest.system.quantity;
      start.things[`${from.key} ${name}`] -= rest.system.quantity;
    }
  },
  "a restock": ({ world, start }) => {
    for (const i of world.shops) Object.assign(i, { _id: hashId("restock", i._id) }).system.quantity = 7;
    start.stock = Object.fromEntries(world.shops.map(i => [i._id, 7]));
  },
  "coins are changed": ({ world }) => {
    for (const h of world.heroes) h.coins = { pp: 0, gp: 0, ep: 0, sp: 0, cp: copper(h.coins) };
  },
};

test("random parties: a buy moves exactly what was agreed, and Undo is the start again", () => {
  const seen = { bought: 0, short: 0, soldPart: 0, sameGoods: 0, newPurse: 0, waits: 0, plus: 0, minus: 0, marks: 0 };
  for (let seed = 0; seed < 5000; seed++) {
    const { world, lots, tradeInCut, market } = deal(`deal ${seed}`), { pay, buy } = market, start = world.state();
    const plan = () => planBuy({ market, lots, cut: world.cut(), rawOf: u => structuredClone(world.raw(u)), ...REQUEST });
    if (!pay.ok) { assert.throws(plan, RangeError); seen.short++; continue; }
    const d = plan();
    if (seed < 50) assert.deepEqual(JSON.parse(JSON.stringify(d)), plan(), "plain data, and a second tab plans the same");
    world.apply(d);

    const after = world.state(), had = buy.filter(r => r.state === "ok"), want = structuredClone(start);
    for (const r of had) {
      const h = KEYS.findIndex(k => IDS[k] === r.wisher), s = r.kind === "item" && world.raw(lots[r.id].item);
      delete want.wishes[h][r.id.split(".")[1]];
      if (!s) { want.own[h] += r.cp; continue; }
      want.things[`${KEYS[h]} ${r.name}`] = (want.things[`${KEYS[h]} ${r.name}`] ?? 0) + r.pieces;
      if (!s.endless) want.stock[s._id] -= r.pieces;
    }
    for (const { carrier, name, take } of pay.sold) {
      const key = `${KEYS.find(k => IDS[k] === carrier)} ${name}`;
      if (!(want.things[key] -= take)) delete want.things[key]; else seen.soldPart++;
    }
    want.fund += Math.floor(sum(pay.sold, s => s.cp) * (100 - tradeInCut) / 100) - pay.cost;
    assert.deepEqual(after, want, `seed ${seed}`);
    assert.equal(after.fund, pay.goldAfter);

    const names = Object.keys(BETWEEN), what = names[seed % names.length];
    BETWEEN[what]({ world, receipt: d.receipt, start });
    const shops = Object.fromEntries(d.receipt.flag.stock.flatMap(({ uuid }) => (world.raw(uuid) ? [[uuid, world.raw(uuid).system.quantity]] : [])));
    const back = planUndo({ receipt: d.receipt, cut: world.cut(), shops, by: mira, now: NOW + 1 });
    assert.notEqual(back.ok, false, `seed ${seed}, ${what}: ${JSON.stringify(back)}`);
    world.apply(back);
    assert.deepEqual(world.state(), start, `seed ${seed}, ${what}`);

    const goods = had.filter(r => r.kind === "item").map(r => lots[r.id].item);
    for (const [key, yes] of Object.entries({ bought: true, sameGoods: new Set(goods).size < goods.length, newPurse: d.newPurse, waits: had.length < buy.length,
      plus: d.receipt.flag.fund > 0, minus: d.receipt.flag.fund < 0, marks: d.mark.length })) if (yes) seen[key]++;
  }
  for (const [key, n] of Object.entries(seen)) assert.ok(n > 50, `${key}: only ${n} of them`);
});

/** The example right after its buy. */
function bought() {
  const world = new World({ shops: X.SHOPS.flatMap(s => s.items), heroes: KEYS.map(key => ({ key, id: IDS[key], markers: {}, ddb: false, ...X.HEROES[key] })) });
  world.apply(X.DEAL);
  return world;
}

test("the example: planBuy and planUndo answer the contract's Deals", () => {
  assert.deepEqual(buyOf(), X.DEAL);
  const cut = X.marketCut();
  assert.deepEqual(buyOf({ market: buildMarket({ cut, viewer: bram, list: LIST, lots: X.LOTS, tradeInCut: 0, helpers: [], gm: false }) }), X.DEAL, "on the real Market");
  assert.deepEqual(planUndo({ receipt: X.DEAL.receipt, cut: bought().cut(), shops: Object.fromEntries(X.DEAL.stock.map(s => [s.uuid, s.quantity])), by: bram, now: NOW }), X.UNDO);
});

test("what a bought piece is worth: as listed, or what was paid when that was less, rounded down", () => {
  const price = lot => buyOf({ lots: { ...X.LOTS, [X.ROW.potion]: { ...X.LOTS[X.ROW.potion], ...lot } } }).items[2].cp;
  assert.deepEqual([{}, { cp: 6000 }, { cp: 4000 }, { cp: 100, lot: 20, pieceCp: 5 }, { cp: 100, lot: 30, pieceCp: 5 }, { cp: 100, lot: 30, pieceCp: 3 }].map(price), [null, null, 4000, null, 3, null]);
  // ammunition is priced by the bundle of 20: listed at 500 gp, a lot of 20 sold for 400 gp
  const arrows = rawItem("Arrows", { type: "consumable", subtype: "ammo", price: { value: 500, denomination: "gp" } });
  const lots = { ...X.LOTS, [X.ROW.potion]: { ...X.LOTS[X.ROW.potion], item: X.uuidOf(X.SMITH, "Arrows"), cp: 40000, lot: 20, pieceCp: pieceCp(itemOf(arrows)) } };
  const { cp } = buyOf({ lots, rawOf: u => (u === X.uuidOf(X.SMITH, "Arrows") ? arrows : raws.get(u)) }).items[2];
  assert.deepEqual([lots[X.ROW.potion].pieceCp, cp, pieceCp(itemOf({ ...arrows, system: { ...arrows.system, price: { value: cp / 100, denomination: "gp" } } }))], [2500, 40000, 2000]);
});

test("part of a D&D Beyond stack sold: the rest of the row is frozen, and a marker counts what left", () => {
  const cut = X.marketCut(), arrows = X.uuidOf("sol", "Arrows"), second = itemOf({ ...X.ddbArrows(5), _id: "secondstack00000" });
  cut.members.find(m => m.id === sol).items.push(second);
  const pay = { ...X.MARKET.pay, sold: [{ uuid: arrows, carrier: sol, name: "Arrows", take: 6, cp: 30 }] };
  const d = buyOf({ cut, market: { ...X.MARKET, pay } });
  assert.deepEqual([d.sold, d.freeze], [[{ uuid: arrows, quantity: 14, take: 6 }], [{ actor: `Actor.${sol}`, id: second.id, want: null, freeze: true }]]);
  assert.deepEqual([d.mark.length, d.mark[0].marker.away, d.mark[0].marker.part], [1, 6, true]);
});

test("Undo is all or nothing: what is missing says why; a purse that is gone is made again", () => {
  const { receipt } = X.DEAL;
  const undo = (change, flag = {}) => {
    const w = bought();
    change(w);
    return planUndo({ receipt: { id: receipt.id, flag: { ...receipt.flag, ...flag } }, cut: w.cut(), shops: {}, by: dell, now: NOW });
  };
  const potions = w => w.raw(receipt.flag.items[2].uuid), cloak = w => w.raw(receipt.flag.items[0].uuid);
  const bag = w => Object.assign(cloak(w), { type: "container" });
  const without = key => w => { w.heroes = w.heroes.filter(h => h.key !== key); };
  assert.deepEqual([
    undo(w => { potions(w).system.quantity = 2; }), undo(w => { w.heroes[0].coins = { gp: 99, sp: 9 }; }), undo(without("dell")), undo(without("sol")), undo(() => {}, { fund: 50000 }),
    undo(w => { bag(w).system.currency = { sp: 1 }; }), undo(w => { w.hero(`Actor.${mira}`).items.push(rawItem("Pebble", { container: bag(w)._id })); }),
  ].map(r => [r.code, r.data]), [
    ["CANNOT_UNDO", { item: "Potion of Healing" }], ["CANNOT_UNDO", { name: "Bram" }], ["CANNOT_UNDO", {}], ["CANNOT_UNDO", { item: "Shortbow +1" }], ["CANNOT_UNDO", { fund: true }],
    ["EMPTY_IT", { item: "Cloak of Protection" }], ["EMPTY_IT", { item: "Cloak of Protection" }],
  ]);
  const more = undo(w => { potions(w).system.quantity = 5; });
  assert.equal(more.sold[2].quantity, 2, "found two more since: they stay");
  assert.deepEqual(more.stock, [], "restocked: nothing goes back");
  const gone = undo(w => { for (const h of w.heroes) h.items = h.items.filter(i => i.name !== "Party Purse"); });
  assert.deepEqual([gone.newPurse.to, copper(gone.newPurse.coins), gone.newPurse.flag.purse, gone.coins.length], [`Actor.${dell}`, 5000, true, 1]);
});
