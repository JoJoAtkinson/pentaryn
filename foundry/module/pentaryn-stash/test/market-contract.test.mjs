// The party market's contract: the worked example agrees with itself and with the documents it stands for, a write
// alone on the desk, coins that live in Foundry, and the reads of the API. The rules, plans and lists have their own files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, LIST, NOW, rawItem, shared } from "./fixtures/party.mjs";
import * as X from "./fixtures/market.mjs";
import { PILE_UUID, REQ, Table, itemUuid, play, sitDown, world } from "./fixtures/table.mjs";
import { LISTS, MODULE, REFUSALS, WISH_ACTS, gpText, sellOf, wishFor, wishParts, wishRef } from "../stash-core.mjs";
import { makeDesk } from "../desk-adapter.mjs";
import { coinsHere, give, seen, send, takeAway } from "../write-adapter.mjs";
import { lastReceipt, receiptAt } from "../market-adapter.mjs";
import { partyCut } from "../party-adapter.mjs";
import { marketSettings } from "../settings.mjs";
import { boughtText, receiptLine, refusalText, sayMarket } from "../text-adapter.mjs";
import { buildApiFor } from "../api.mjs";

await sitDown();
const { bram, dell, mira, sol, uBram, uDell, uMira, uSol } = IDS;
const sum = (rows, of) => rows.reduce((n, r) => n + of(r), 0);
const CP = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };
const copper = coins => sum(Object.entries(coins), ([d, n]) => n * CP[d]);
const VARIANTS = { MARKET: X.MARKET, MARKET_GM: X.MARKET_GM, MARKET_CUT: X.MARKET_CUT, MARKET_OVER: X.MARKET_OVER, MARKET_EMPTY: X.MARKET_EMPTY };

test("the example adds up, in every variant", () => {
  const cut = X.marketCut();
  const purses = cut.members.flatMap(m => m.items.filter(i => i.flag.purse));
  for (const [name, m] of Object.entries(VARIANTS)) {
    const cost = sum(m.buy, r => r.cp), reach = n => sum([...m.buy, ...m.wishes].slice(0, n + 1), r => r.cp) <= m.power;
    assert.equal(m.coins, sum(purses, p => copper(p.coins)), name);
    assert.equal(m.sellSum, sum(m.sell.filter(r => r.counts), r => r.cp * r.quantity), name);
    assert.equal(m.power, m.coins + Math.floor(m.sellSum * (100 - m.cut) / 100), name);
    assert.deepEqual([m.pay.cost, m.left, m.pay.ok, m.pay.short], [cost, m.power - cost, cost > 0 && cost <= m.power, Math.max(0, cost - m.power)], name);
    assert.deepEqual([...m.buy, ...m.wishes].map(r => r.fits), [...m.buy, ...m.wishes].map((_, n) => reach(n)), name);
    for (const [id, pct] of Object.entries(m.share)) assert.equal(pct, Math.round(sum(m.buy.filter(r => r.wisher === id), r => r.cp) / cost * 100), name);
    assert.deepEqual(m.gear.map(g => g.pct), m.gear.map(g => g.pct).toSorted((a, b) => a - b), name);
    if (!m.pay.ok) continue;
    const paid = sum(m.pay.purses, p => copper(p.was) - copper(p.set)) + Math.floor(sum(m.pay.sold, s => s.cp) * (100 - m.cut) / 100);
    assert.deepEqual([paid, m.pay.goldAfter], [cost, sum(m.pay.purses, p => copper(p.set))], name);
  }
  const { raise } = X.MARKET_GM;
  assert.deepEqual([raise.total, raise.coins], [X.MARKET.power + raise.coins + raise.shared, sum(cut.members, m => copper(m.coins))]);
  for (const r of [...X.MARKET.buy, ...X.MARKET.wishes].filter(r => r.kind === "item")) assert.equal(r.cp, X.LOTS[r.id].cp * r.quantity, r.name);
  for (const r of X.MARKET.sell) assert.ok(sellOf(cut.members.find(m => m.id === r.carrier).items.find(i => i.id === r.id), r.uuid), r.name);
});

test("the example's Deal moves exactly what the Market says, and its Undo gives all of it back", () => {
  const start = { ...Object.fromEntries(X.MARKET.pay.purses.map(p => [p.uuid, copper(p.was)])), [X.actorUuid("bram")]: 2900 };
  const after = { ...start, ...Object.fromEntries(X.DEAL.coins.map(c => [c.uuid, copper(c.set)])) };
  const back = { ...after, ...Object.fromEntries(X.UNDO.coins.map(c => [c.uuid, copper(c.set)])) };
  const all = coins => sum(Object.values(coins), n => n);
  assert.equal(all(after), all(start) + X.RECEIPT.fund + 10000);
  assert.equal(all(back), all(start));
  assert.deepEqual(X.UNDO.items.map(i => i.from.name), X.MARKET.pay.sold.map(s => s.name));
  assert.deepEqual(X.UNDO.sold.map(s => s.uuid), X.RECEIPT.items.map(i => i.uuid));
  assert.deepEqual(X.DEAL.items.map(i => `${i.to}.Item.${i.id}`), X.RECEIPT.items.map(i => i.uuid));
  assert.equal(X.DEAL.mark.length, 1, "the painting is on D&D Beyond");
  const ids = [X.DEAL, X.UNDO].flatMap(d => [d.receipt.id, ...d.items.map(i => i.id)]);
  assert.equal(new Set(ids.filter(id => /^[A-Za-z0-9]{16}$/.test(id))).size, 7);
});

test("the example on the table: the documents give the same cut, and Item Piles the same prices", async () => {
  const tab = new Table(world(X.marketWorld())).open();
  const plain = m => [m.id, m.uuid, m.ddb, m.list, m.coins, m.wishes, m.items.map(i => [i.id, i.name, i.quantity, i.price, i.rarity, i.flag, i.ddb, i.container])];
  assert.deepEqual(tab.do(() => partyCut()).members.map(plain), X.marketCut().members.map(plain));
  tab.do(() => {
    const { API } = game.itempiles;
    for (const lot of [...Object.values(X.LOTS), X.ARROWS_LOT].filter(l => l.item)) assert.equal(API.getPricesForItem(fromUuidSync(lot.item))[0].totalCost * 100, lot.cp, lot.item);
    const shops = [...game.actors].filter(a => API.isItemPileMerchant(a));
    assert.deepEqual(shops.map(a => a.id), [X.CURIO, X.SMITH]);
    const price = name => API.getPricesForItem(shops[0].items.find(i => i.name === name))[0];
    assert.deepEqual([price("Nameless Charm").free, price("Dream Bottle").primary], [true, false]);
    assert.deepEqual(marketSettings(), { tradeInCut: 0, helpers: ["tobbin"] });
  });
});

/* ── alone on the desk ─────────────────────────────────────────────────── */

const deskOn = tab => tab.do(() => makeDesk({ log: tab.log, seen, give, takeAway, after: async record => record.answer }));
const mark = (actor, key, value, id) => send([{ action: "update", documentName: "Actor", updates: [{ _id: actor, [`flags.${MODULE}.wishes.${key}`]: value }] }], id);

test("alone: 20 edits by four users in a second all land, one after the other", async () => {
  const table = new Table(world()), tab = table.open(), desk = deskOn(tab), heroes = [bram, dell, mira, sol];
  let inside = 0;
  const edit = n => async () => {
    await new Promise(resolve => tab.do(() => setTimeout(resolve, n * 50)));
    return tab.do(() => desk.alone({}, async () => {
      assert.equal(++inside, 1, "two at once");
      await mark(heroes[n % 4], `key${n}`.padEnd(16, "0"), n, `request${n}`.padEnd(16, "0"));
      inside--;
      return { ok: true, n };
    }));
  };
  const answers = await play(table, ...Array.from({ length: 20 }, (_, n) => edit(n)));
  assert.deepEqual(answers.map(a => a.n), Array.from({ length: 20 }, (_, n) => n));
  assert.deepEqual(heroes.map(id => Object.keys(table.actor(id).flags[MODULE].wishes).length), [5, 5, 5, 5]);
  assert.deepEqual([table.records, table.shown], [[], []]);
});

test("alone: a claim another tab left open is finished first; a late request and a dry run write nothing", async () => {
  const items = { bram: [rawItem("Rope", { flag: shared(X.ALL) })] };
  const table = new Table(world({ items })), first = table.open();
  table.cut(2);                                                       // the stake, then the copy: Sol has it, Bram still too
  await play(table, () => first.ask("claim", uSol, { requestId: REQ, item: itemUuid("bram", "Rope") }));
  assert.deepEqual([first.dead, table.actor(bram).items.length, table.actor(sol).items.length], [true, 1, 1]);
  const next = table.open(), desk = deskOn(next), look = () => ({ ok: true, things: [bram, sol].map(id => game.actors.get(id).items.size), open: desk.open().length });
  const writes = table.writes.length;
  const [dry, late] = await play(table, () => next.do(() => desk.alone({ dryRun: true }, look)), () => next.do(() => desk.alone({ asked: table.clock.now - 15000 }, look)));
  assert.deepEqual([dry, late.code, table.writes.length], [{ ok: true, things: [1, 1], open: 1, dryRun: true }, "CONFLICT", writes]);
  const [answer] = await play(table, () => next.do(() => desk.alone({}, look)));
  assert.deepEqual(answer, { ok: true, things: [0, 1], open: 0 });
});

test("coins the stash writes on a D&D Beyond hero live in Foundry from then on; nobody else is marked", async () => {
  const ddb = { flags: { ddbimporter: { importId: "x" } } };
  const table = new Table(world({ coins: { sol: { gp: 9 }, bram: { gp: 9 } }, actors: { sol: ddb, mira: ddb }, pileCoins: { gp: 8 } })), tab = table.open();
  await play(table, () => tab.ask("purse.put", uSol, { requestId: REQ, coins: { gp: 4 } }), () => tab.ask("purse.put", uBram, { requestId: "request000000002", coins: { gp: 4 } }));
  const here = () => [bram, dell, mira, sol].map(id => table.actor(id).flags[MODULE]?.coinsHere ?? false);
  assert.deepEqual([here(), table.actor(sol).system.currency.gp], [[false, false, false, true], 5]);
  assert.equal(table.item(sol, "Party Purse")?.flags[MODULE].coinsHere, undefined);
  await play(table, () => tab.ask("loot", uMira, { requestId: "request000000003", pile: PILE_UUID, mode: "keep" }));
  assert.deepEqual(here(), [false, false, true, true]);
  assert.deepEqual(tab.do(() => [coinsHere(game.actors.get(sol)), coinsHere(game.actors.get(dell)), coinsHere(null)]), [{ [`flags.${MODULE}.coinsHere`]: true }, {}, {}]);
});

/* ── words, receipts, the API ──────────────────────────────────────────── */

test("small helpers: gold as text, a wish's name taken apart, the same goods found again", () => {
  assert.deepEqual([201000, 105050, 5, 0, -304000].map(gpText), ["2,010", "1,050.5", "0.05", "0", "-3,040"]);
  assert.deepEqual(wishParts(wishRef(bram, X.W.potion)), { wisher: bram, id: X.W.potion });
  for (const bad of [null, "", bram, `${bram}.x`, `${bram}.${X.W.potion}.more`]) assert.equal(wishParts(bad), null);
  const { wishes } = X.HEROES.bram, shop = `Actor.${X.CURIO}`;
  assert.equal(wishFor(wishes, { shop, name: "Potion of Healing", type: "consumable" }), X.W.potion);
  assert.deepEqual([wishFor(wishes, { shop: `Actor.${X.SMITH}`, name: "Potion of Healing", type: "consumable" }), wishFor(undefined, { shop })], [null, null]);
  assert.deepEqual([LISTS.length, WISH_ACTS.length], [2, 5]);
});

test("the last buy: the newest receipt of this party, until it is undone; what a line says of it", async () => {
  const message = (_id, flag) => ({ _id, flags: { [MODULE]: flag } });
  const older = { ...X.RECEIPT, at: NOW - 1000 }, others = { ...X.RECEIPT, at: NOW + 1000, list: "someoneelse00000" };
  const table = new Table(world());
  table.world.messages.push(message(X.LAST.id, { buy: X.RECEIPT }), message("older00000000000", { buy: older }), message("others0000000000", { buy: others }), { _id: "chatter000000000", flags: {} });
  const before = table.open();
  before.do(() => {
    assert.deepEqual([lastReceipt(LIST).id, receiptAt("chatter000000000"), receiptAt("nothing000000000")], [X.LAST.id, null, null]);
    assert.equal(boughtText(X.RECEIPT), X.LAST.text);
    assert.equal(boughtText({ ...X.RECEIPT, by: null, gold: [], items: X.RECEIPT.items.slice(0, 1) }), "The GM bought 1 thing");
    const line = receiptLine({ ...X.RECEIPT, names: { ...X.RECEIPT.names, [bram]: "<Bram>" } });
    assert.match(line, /&lt;Bram&gt;<\/strong>: .*Potion of Healing.*100 gold/);
    assert.match(line, /Silver Ewer \(Dell\), Oil Painting \(Sol\)/);
    const bags = receiptLine({ ...X.RECEIPT, gold: [], sold: [], items: [1, 1, 1].map(quantity => ({ ...X.RECEIPT.items[0], name: "Sack", quantity })) });
    assert.equal(bags.split("Sack").length, 2, "three bags are three rows, and named once");
    assert.match(bags, /3/);
  });
  table.world.messages.find(m => m._id === X.LAST.id).flags[MODULE].buy.undone = true;
  table.open().do(() => assert.equal(lastReceipt(LIST), null, "the one before it stays bought"));
});

test("api.market: for the caller's own hero, with the sentences; a GM without one looks at a list", () => {
  const asked = [], members = X.marketCut().members;
  const exposed = { partyCut: () => ({ enabled: true, scenes: {}, members }), marketNow: (_cut, viewer, opts) => { asked.push([viewer, opts.list, opts.gm]); return { market: X.MARKET, lots: X.LOTS }; } };
  const api = buildApiFor({ log: { info() {}, error() {}, traces: () => [] }, reg: { ids: () => [] }, setting: () => 9, contributions: [], exposed, uninstall() {} });
  const table = new Table(world({ items: { bram: [rawItem("Rope")] } }));
  table.world.users.push({ _id: "stranger00000000", name: "Stranger", role: 1, active: true, flags: {} });
  const as = (user, fn) => table.open({ user }).do(fn);
  const m = as(uDell, () => api.market());
  assert.deepEqual(m.sell.filter(r => r.why).map(r => r.reason), ["Mira is using it.", REFUSED.EMPTY_IT, REFUSED.NO_PRICE]);
  assert.deepEqual([m.wishes[2].reason, m.buy[0].reason], [REFUSED.NOT_IN_SHOP, null]);
  as(IDS.gm, () => api.market());
  assert.throws(() => as("stranger00000000", () => api.market()), { code: "NOT_PINNED" });
  assert.throws(() => as(IDS.gm, () => api.market({ list: null })), { code: "NOT_TICKED" });
  as(IDS.gm, () => api.market({ actor: sol }));
  assert.deepEqual(asked, [[dell, LIST, false], [null, LIST, true], [sol, LIST, true]]);
  assert.deepEqual(as(uDell, () => api.canWish({ item: itemUuid("bram", "Rope") })), { ok: false, code: "NOT_IN_SHOP", reason: REFUSED.NOT_IN_SHOP, wish: null });
});

const REFUSED = { NO_PRICE: "No price yet. Ask the GM.", EMPTY_IT: "Empty it first.", NOT_IN_SHOP: "Not in the shop now." };

test("the market's refusals say what to do next", () => {
  new Table(world()).open().do(() => {
    for (const [code, text] of Object.entries(REFUSED)) assert.equal(refusalText(code), text);
    assert.deepEqual([1, 0].map(left => refusalText("NOT_IN_SHOP", { left })), ["Only 1 in the shop.", "The rows above take all the shop has."]);
    assert.equal(refusalText("CANNOT_UNDO", { away: "Bram" }), "Bram is not in the party now. Tick them on the Party tab first.");
    assert.equal(refusalText("NOT_TICKED"), "Tick yourself on the Party tab first.");
    assert.deepEqual([refusalText("LIST_CHANGED", { list: true }), refusalText("TIMEOUT", { what: "buy" })], ["Something changed. Look again.", "It takes a moment longer. The list shows it when it is done."]);
    assert.deepEqual([{ purse: true }, { sell: true }].map(d => refusalText("NOT_STASHABLE", d)), ["That is party gold already.", "Only things the heroes carry can go in To sell."]);
    assert.equal(refusalText("EMPTY_IT", { item: "Bag of Holding" }), "Empty the Bag of Holding first.");
    assert.equal(refusalText("CANNOT_UNDO", { item: "Potion" }), "Potion is used up or gone. Ask the GM.");
    assert.equal(refusalText("CANNOT_UNDO", { name: "Bram" }), "Bram does not have the gold any more. Ask the GM.");
    assert.equal(refusalText("CANNOT_UNDO", { fund: true }), "The party gold is spent already. Ask the GM.");
    for (const code of ["ASK_GM", "LIST_CHANGED", "SHORT", "CANNOT_UNDO"]) assert.ok(REFUSALS[code] && refusalText(code).endsWith("."), code);
    assert.deepEqual(sayMarket(X.MARKET_EMPTY).sell, []);
  });
});
