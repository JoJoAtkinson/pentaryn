// The party market's rules (core/worth, pay, market): every number and row of the design's section 3 on the worked
// example, the market from anywhere (section 13), then random parties: nothing is lost or made on the way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DAY, IDS, LIST, NOW, cut as thing, member, shared, token } from "./fixtures/party.mjs";
import * as X from "./fixtures/market.mjs";
import { buildMarket, cpOf, gearCp, itemOf, mint, pieceCp, planPay, rankFor, seededRandom } from "../stash-core.mjs";
import { priceFor } from "../core/worth.mjs";

const { bram, dell, mira, sol } = IDS;
const GP = 100;
const gp = value => ({ price: { value, denomination: "gp" } });
const build = (cut, over = {}) => buildMarket({ cut, viewer: bram, list: LIST, lots: X.LOTS, tradeInCut: 0, helpers: ["tobbin"], gm: false, ...over });
const same = (got, want) => assert.deepEqual({ ...got, digest: "" }, { ...want, digest: "" });
const marked = (key, name, rank, over = {}) => ({ sell: { rank, by: null, at: NOW, of: X.uuidOf(key, name) }, ...over });
const of = (key, items, over = {}) => member(key, { items, wishes: {}, list: LIST, online: false, ...over });
const partyOf = (...members) => ({ enabled: true, scenes: {}, members });
/** The example with one hero's wish changed. */
function wishing(key, w, over, cut = X.marketCut()) {
  Object.assign(cut.members.find(m => m.id === IDS[key]).wishes[X.W[w]], over);
  return cut;
}

test("the worked example, to the last field: a player, a GM, a cut of 10 %, over budget, empty", () => {
  same(build(X.marketCut()), X.MARKET);
  same(build(X.marketCut(), { viewer: null, gm: true }), X.MARKET_GM);
  same(build(X.marketCut(), { tradeInCut: 10 }), X.MARKET_CUT);
  same(build(wishing("bram", "wand", { list: "buy", rank: 5 })), X.MARKET_OVER);
  const empty = X.marketCut();
  for (const m of empty.members) Object.assign(m, { wishes: {}, items: m.items.filter(i => !i.flag.sell || i.equipped || i.name === "Silver Mirror").map(i => ({ ...i, flag: { ...i.flag, sell: null } })) });
  same(build(empty), X.MARKET_EMPTY);
});

test("digest: the same for whoever looks, another one when the buy changes", () => {
  const at = (cut, over) => build(cut, over).digest, now = at(X.marketCut());
  assert.deepEqual([at(X.marketCut(), { viewer: sol }), at(X.marketCut(), { viewer: null, gm: true }), at(wishing("dell", "bag", { quantity: 2 }))], [now, now, now]);
  const dearer = { ...X.LOTS, [X.ROW.cloak]: { ...X.LOTS[X.ROW.cloak], cp: 401 * GP } };
  const others = [at(X.marketCut(), { tradeInCut: 10 }), at(X.marketCut(), { lots: dearer }), at(wishing("bram", "gold", { gp: 99 })), at(wishing("dell", "bag", { list: "buy" }))];
  assert.equal(new Set([now, ...others]).size, 5);
});

test("what one piece is worth: bundles divided, single prices left alone, nothing while unidentified", () => {
  const cp = (name, opts) => pieceCp(thing(name, opts)), ammo = { type: "consumable", subtype: "ammo" }, bits = { type: "consumable", subtype: "trinket" };
  const cents = value => ({ price: { value, denomination: "cp" } });
  assert.deepEqual([pieceCp(itemOf(X.ddbArrows())), cp("Arrows", { ...ammo, ...cents(5) }), cp("Arrows", { ...ammo, ...cents(99) }), cp("Arrows +1", { ...ammo, ...gp(25) })], [5, 5, 99, 125]);
  assert.deepEqual([cp("Caltrops", { ...bits, weight: 0.1, ...gp(1) }), cp("Caltrops", { ...bits, weight: 2, ...gp(1) })], [5, 100]);
  assert.deepEqual([cp("Ball Bearings", { ...bits, weight: 0.002, ...gp(1) }), cp("Ball Bearings (bag of 1,000)", { ...bits, weight: 2, ...gp(1) }), cp("Ball Bearings", { ...bits, weight: 0.002, ...gp(25) })], [0, 100, 2]);
  assert.deepEqual([cp("Rope", gp(1)), cp("Rope", {}), cp("Ring", { ...gp(2000), identified: false })], [100, 0, 0]);
});

test("the price to write on a thing so that one piece is worth cp: bundles and single things, below and above 1 gp", () => {
  const things = [["Arrows", { type: "consumable", subtype: "ammo" }], ["Caltrops", { type: "consumable", subtype: "trinket" }], ["Ball Bearings", { type: "consumable", subtype: "trinket" }], ["Rope", {}]];
  for (const [name, opts] of things) for (const cp of [1, 5, 99, 100, 101, 2000]) {
    const item = thing(name, opts);
    assert.equal(pieceCp({ ...item, price: priceFor(item, cp) }), cp, `${name} at ${cp}`);
  }
});

test("Gear value of magic without a price: by rarity, consumables half, scrolls whole, ten arrows as a potion", () => {
  const worth = (rarity, over = {}) => gearCp(thing("Thing", { type: "equipment", props: ["mgc"], rarities: rarity ? [rarity] : [], ...over })) / GP;
  assert.deepEqual(["common", "uncommon", "rare", "veryRare", "legendary", "artifact", ""].map(r => worth(r)), [100, 400, 4000, 40000, 200000, 200000, 0]);
  const used = subtype => worth("uncommon", { type: "consumable", subtype });
  assert.deepEqual([used("potion"), used("scroll"), used("ammo")], [200, 400, 20]);
  assert.deepEqual([worth("rare", gp(7)), worth("rare", { identified: false }), worth("", { props: [] })], [7, 0, 0]);
});

test("what counts for its carrier, and what does not", () => {
  const ALL = shared(X.ALL), bag = thing("Backpack", { type: "container" }), open = thing("Chest", { type: "container", flag: ALL });
  const potion = quantity => thing("Potion", { type: "consumable", subtype: "potion", quantity, ...gp(50) });
  const rows = [
    ["its own, in a bag", [bag, thing("Gem", { ...gp(10), container: bag.id })], 10],
    ["shared", [thing("Gem", { ...gp(10), flag: ALL })], 0],
    ["in a shared bag", [open, thing("Gem", { ...gp(10), container: open.id })], 0],
    ["to sell", [thing("Gem", { ...gp(10), flag: marked("bram", "Gem", 1) })], 0],
    ["worn, though shared and to sell", [thing("Helm", { type: "equipment", equipped: true, ...gp(10), flag: marked("bram", "Helm", 1, ALL) })], 10],
    ["attuned, though shared", [thing("Helm", { type: "equipment", attuned: true, ...gp(10), flag: ALL })], 10],
    ["potions, each until used up", [potion(3)], 150], ["one less", [potion(2)], 100],
    ["coins and purses", [thing("Party Purse", { type: "container", currency: { gp: 500 }, ...gp(5), flag: { ...ALL, purse: true } }), thing("Pouch", { type: "container", currency: { gp: 9 } })], 0],
    ["a natural weapon", [thing("Claws", { type: "weapon", subtype: "natural", ...gp(10) })], 0],
  ];
  for (const [name, items, worth] of rows) {
    const { gear } = build(partyOf(of("bram", items), of("dell", [thing("Plate", { type: "equipment", ...gp(1000) })])), { lots: {} });
    assert.deepEqual([gear[0].id, gear[0].pct], [bram, worth / 10], name);
  }
  const helper = build(partyOf(of("bram", [potion(1)]), of("dell", [], { name: "Tobbin" })), { lots: {} });
  assert.deepEqual([helper.gear.map(g => [g.id, g.pct, g.next]), helper.party.length], [[[bram, 100, true]], 2]);
  assert.deepEqual(build(partyOf(of("bram", []), of("dell", [])), { lots: {} }).gear.map(g => g.pct), [0, 0]);
});

test("To sell: why a thing is no money now; a Party Purse and a copy never are for sale", () => {
  const mine = (name, opts, rank) => thing(name, { ...opts, flag: marked("bram", name, rank, opts.flag) });
  const chest = mine("Chest", { type: "container", ...gp(5) }, 3);
  const m = build(partyOf(of("bram", [
    mine("Helm", { type: "equipment", attuned: true, ...gp(5) }, 1), mine("Pouch", { type: "container", currency: { sp: 1 }, ...gp(5) }, 2), chest, thing("Key", { container: chest.id }),
    mine("Rock", {}, 4), mine("Ring", { type: "equipment", identified: false, ...gp(5) }, 5), mine("Sack", { type: "container", ...gp(5) }, 6),
    mine("Party Purse", { type: "container", currency: { gp: 3 }, ...gp(5), flag: { ...shared(X.ALL), purse: true } }, 0), thing("Gem", { ...gp(5), flag: marked("dell", "Gem", 7) }),
  ])), { lots: {} });
  assert.deepEqual(m.sell.map(r => [r.name, r.why]), [["Helm", "IN_USE"], ["Pouch", "EMPTY_IT"], ["Chest", "EMPTY_IT"], ["Rock", "NO_PRICE"], ["?", "NO_PRICE"], ["Sack", null]]);
  assert.deepEqual([m.sellSum, m.coins, m.sell[0].data], [500, 300, { name: "Bram" }]);
});

test("the shop has too few: the lower rows of This buy wait and cost nothing; the pile's own words for the rest", () => {
  const stock = n => ({ ...X.LOTS, [X.ROW.potion]: { ...X.LOTS[X.ROW.potion], stock: n, have: n } });
  const row = (cut, lots, w) => { const m = build(cut, { lots }); return [...m.buy, ...m.wishes].find(r => r.id === X.ROW[w]); };
  const short = ({ state, why, data, cp }) => [state, why, data, cp];
  assert.deepEqual(short(row(X.marketCut(), stock(3), "potion")), ["ok", null, {}, 150 * GP]);
  assert.deepEqual(short(row(X.marketCut(), stock(2), "potion")), ["out", "NOT_IN_SHOP", { left: 2 }, 0]);
  // Dell wishes for Mira's very cloak: hers stands higher.
  const cloak = { ...X.HEROES.mira.wishes[X.W.cloak] }, lots = { ...X.LOTS, [X.ROW.bag]: X.LOTS[X.ROW.cloak] };
  const both = list => wishing("dell", "bag", { ...cloak, list, rank: 9 });
  assert.deepEqual([short(row(both("buy"), lots, "cloak")), short(row(both("buy"), lots, "bag"))], [["ok", null, {}, 400 * GP], ["out", "NOT_IN_SHOP", { left: 0 }, 0]]);
  assert.equal(row(both("wish"), lots, "bag").state, "ok", "only This buy takes from the shop");
  assert.equal(build(both("buy"), { lots }).pay.cost, X.MARKET.pay.cost);
  assert.deepEqual(short(row(X.marketCut(), { ...X.LOTS, [X.ROW.cloak]: { ...X.LOTS[X.ROW.cloak], state: "ask", cp: 0 } }, "cloak")), ["ask", "ASK_GM", {}, 0]);
  const arrows = row(X.marketCut(), { ...X.LOTS, [X.ROW.potion]: X.ARROWS_LOT }, "potion");
  assert.deepEqual([arrows.quantity, arrows.pieces, arrows.cp], [3, 60, 300]);
  const many = row(wishing("bram", "potion", { quantity: 4 }), { ...X.LOTS, [X.ROW.potion]: X.ARROWS_LOT }, "potion");
  assert.deepEqual([many.pieces, many.data], [80, { left: 60 }], "in pieces, as the row counts");
});

test("after this buy: a bought thing counts at the lower of listed and paid, wished gold does not", () => {
  const next = (cp, pieceCp) => build(wishing("bram", "wand", { list: "buy", rank: 5 }), { lots: { ...X.LOTS, [X.ROW.wand]: { ...X.LOTS[X.ROW.wand], cp, pieceCp } } }).afterNext;
  assert.deepEqual([next(4000 * GP, 4000 * GP), next(10 * GP, 4000 * GP), next(4000 * GP, 10 * GP)], [dell, bram, bram]);
  assert.equal(build(wishing("bram", "gold", { gp: 5000 })).afterNext, bram);
});

test("coins: counted, minted few, and paid from the fullest purse", () => {
  assert.deepEqual([cpOf({ pp: 1, gp: 2, ep: 1, sp: 3, cp: 4 }), cpOf({}), mint(41234), mint(0)], [1284, 0, { pp: 41, gp: 2, ep: 0, sp: 3, cp: 4 }, { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }]);
  const purses = [{ uuid: "a", coins: { gp: 3 } }, { uuid: "b", coins: { pp: 1 } }], ware = (uuid, cp, quantity, counts = true) => ({ uuid, carrier: `of ${uuid}`, name: uuid, cp, quantity, counts });
  const pay = over => planPay({ purses, sell: [], tradeInCut: 0, cost: 0, ...over });
  assert.deepEqual(pay({ cost: 400 }).purses, [{ uuid: "b", was: { pp: 1 }, set: mint(600) }], "the other one is not touched");
  assert.deepEqual([pay({}).ok, pay({ cost: 1301 }).short, pay({ cost: 1301 }).goldAfter], [false, 1, 1300]);
  const sold = pay({ purses: [], cost: 250, sell: [ware("x", 500, 9, false), ware("y", 100, 2), ware("z", 40, 5)] });
  assert.deepEqual([sold.sold.map(s => [s.uuid, s.take, s.cp]), sold.newPurse, sold.goldAfter], [[["y", 2, 200], ["z", 2, 80]], { carrier: "of z", cp: 30 }, 30]);
  assert.equal(pay({ purses: [], cost: 200, sell: [ware("y", 100, 2)] }).newPurse, null);
});

test("a rank goes between its neighbours, to the top, to the end", () => {
  const rows = [{ id: "a", rank: 1 }, { id: "b", rank: 2 }];
  assert.deepEqual([rankFor([], null), rankFor(rows, "a"), rankFor(rows, "b"), rankFor(rows, null), rankFor(rows, "gone")], [1, 0, 1.5, 3, 3]);
});

test("from anywhere: three maps, never met, three offline, one in a fight; wish, This buy and To sell are the same", () => {
  const spots = { bram: [token(0, 0)], dell: [token(9, 9, { scene: IDS.other })], mira: [token(0, 0, { scene: "third00000000000" })], sol: [] };
  const apart = Object.fromEntries(Object.entries(spots).map(([key, tokens]) => [key, { tokens, met: [], online: key === "bram", inCombat: key === "dell" }]));
  const together = Object.fromEntries(Object.keys(spots).map(key => [key, { tokens: [token(1, 1)], met: X.ALL, online: true }]));
  assert.deepEqual(build(X.marketCut(apart)), build(X.marketCut(together)));
  // An offline hero wishes, somebody else moves it into This buy, a third one's thing goes into To sell.
  const cut = wishing("dell", "bag", { list: "buy", rank: rankFor(X.MARKET.buy, null) }, X.marketCut(apart));
  const spyglass = cut.members.find(m => m.id === sol).items.find(i => i.name === "Spyglass");
  spyglass.flag = { ...spyglass.flag, ...marked("sol", "Spyglass", rankFor(X.MARKET.sell, X.MARKET.sell[0].uuid)) };
  const m = build(cut);
  assert.deepEqual([m.buy.at(-1).id, m.sell.find(r => r.name === "Spyglass").counts, m.power, m.pay.ok], [X.ROW.bag, true, X.MARKET.power + 549 * GP, true]);
});

test("property: 5,000 random parties — gold and goods before are gold, goods and the cost after; no more sold than needed", () => {
  const rnd = seededRandom("market"), int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), some = (n, make) => Array.from({ length: int(0, n) }, (_, i) => make(i));
  let paid = 0;
  for (let n = 0; n < 5000; n++) {
    const members = ["bram", "dell", "mira"].map(key => of(key, [
      ...some(1, () => thing("Party Purse", { type: "container", currency: { pp: int(0, 9), gp: int(0, 40), ep: int(0, 3), sp: int(0, 30), cp: int(0, 30) }, flag: { ...shared(X.ALL, NOW - DAY), purse: true } })),
      ...some(4, i => thing(`Ware ${i}`, { quantity: int(1, 25), equipped: rnd() < 0.1, price: { value: int(0, 900), denomination: rnd() < 0.5 ? "gp" : "cp" }, flag: marked(key, `Ware ${i}`, int(1, 5)) })),
    ], { wishes: Object.fromEntries(some(2, i => [`wish${i}`, { kind: "gold", list: "buy", gp: int(1, 900), rank: i, last: null }])) }));
    const tradeInCut = rnd() < 0.3 ? 0 : int(1, 90), m = build(partyOf(...members), { lots: {}, tradeInCut }), { pay } = m;
    const bring = sold => Math.floor(sold.reduce((sum, s) => sum + s.cp, 0) * (100 - tradeInCut) / 100);
    assert.deepEqual([pay.ok, pay.short, m.left], [pay.cost > 0 && pay.cost <= m.power, Math.max(0, pay.cost - m.power), m.power - pay.cost], `run ${n}`);
    if (!pay.ok) continue;
    paid++;
    const change = pay.purses.reduce((sum, p) => sum + cpOf(p.set) - cpOf(p.was), 0) + (pay.newPurse?.cp ?? 0);
    assert.deepEqual([change, m.coins + change], [bring(pay.sold) - pay.cost, pay.goldAfter], `run ${n}`);
    assert.ok(pay.purses.every(p => Object.values(p.set).every(v => Number.isInteger(v) && v >= 0)), `run ${n}`);
    for (const s of pay.sold) assert.ok(s.take > 0 && s.take <= m.sell.find(r => r.uuid === s.uuid && r.counts).quantity, `run ${n}`);
    const last = pay.sold.at(-1);
    if (last) assert.ok(m.coins + bring([...pay.sold.slice(0, -1), { cp: last.cp - last.cp / last.take }]) < pay.cost, `run ${n}: one piece less would not do`);
    const wanted = m.sell.filter(r => r.counts && r.quantity > 0).slice(0, pay.sold.length);
    assert.deepEqual(pay.sold.map(s => s.uuid), wanted.map(r => r.uuid), `run ${n}: from the top`);
  }
  assert.ok(paid > 1000, `${paid} buys`);
});

test("a helper is known by the first name too, and nobody else by a part of theirs", () => {
  const gear = name => build(partyOf(of("bram", [thing("Sword", { type: "weapon", ...gp(10) })]), { ...of("dell", []), name })).gear.map(g => g.name);
  assert.deepEqual([gear("Tobbin Quick-Step"), gear("Tobbin"), gear("Tobbinson")], [["Bram"], ["Bram"], ["Tobbinson", "Bram"]]);
});
