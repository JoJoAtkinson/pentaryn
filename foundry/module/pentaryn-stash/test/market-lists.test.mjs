// The lists of the party market through the module's own code on the table: what a shop has, wishes made, moved and
// dropped, things put in To sell and kept. Nobody here is near anybody: four heroes on three maps, three of them offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, NOW, rawItem, shared } from "./fixtures/party.mjs";
import * as X from "./fixtures/market.mjs";
import { apart, sit } from "./fixtures/market-table.mjs";
import { itemUuid, play, sitDown, world } from "./fixtures/table.mjs";
import { MODULE, wishParts } from "../stash-core.mjs";
import { marketNow } from "../market-cut.mjs";
import { partyCut } from "../party-adapter.mjs";
import { isMerchant, lotOf } from "../shop-adapter.mjs";

await sitDown();
const { bram, dell, mira, sol, uBram, uDell, uMira, uSol, gm } = IDS;
const CURIO = `Actor.${X.CURIO}`, SMITH = `Actor.${X.SMITH}`;
const rowUuid = (shop, name) => X.uuidOf(shop, name);

/* ── the shops ─────────────────────────────────────────────────────────── */

test("a shop says what it has: the price of a lot, endless stock, a bundle, and what only the GM can sell", () => {
  const { tab, table } = sit();
  tab.do(() => {
    assert.deepEqual(marketNow(partyCut(), bram).lots, X.LOTS);
    assert.deepEqual(lotOf(SMITH, "Arrows", "consumable"), X.ARROWS_LOT);
    for (const name of X.ASK) {
      const { type } = table.item(X.CURIO, name);
      assert.deepEqual([lotOf(CURIO, name, type).state, lotOf(CURIO, name, type).cp], ["ask", 0], name);
    }
    assert.deepEqual([CURIO, `Actor.${bram}`, null].map(uuid => isMerchant(uuid && fromUuidSync(uuid))), [true, false, false]);
    assert.equal(lotOf(`Actor.${bram}`, "Longsword", "weapon").state, "out", "no shop");
    assert.equal(lotOf("Actor.gone000000000000", "Arrows", "consumable").state, "out");
  });
});

test("a purse with coins in it is the GM's to sell; less than one lot is none; an endless shop and its exceptions; a new price level", () => {
  const w = apart(), [curio, smith] = w.actors.slice(-2), row = (shop, name) => shop.items.find(i => i.name === name);
  row(curio, "Bag of Holding").system.currency = { gp: 5 };
  row(smith, "Arrows").system.quantity = 19;
  smith.flags["item-piles"].data.infiniteQuantity = true;
  smith.items.push(rawItem("Lance", { type: "weapon", price: { value: 10, denomination: "gp" }, flags: { "item-piles": { item: { infiniteQuantity: "no" } } } }));
  smith.flags["item-piles"].data.buyPriceModifier = 1.25;
  sit(w).tab.do(() => {
    assert.equal(lotOf(CURIO, "Bag of Holding", "container").state, "ask");
    assert.deepEqual([lotOf(SMITH, "Arrows", "consumable").state, lotOf(SMITH, "Shortbow +1", "weapon").stock, lotOf(SMITH, "Lance", "weapon").stock], ["ok", null, 1]);
    assert.deepEqual([lotOf(SMITH, "Lance", "weapon").cp, lotOf(SMITH, "Lance", "weapon").pieceCp], [1250, 1000]);
  });
  smith.items.at(-1).flags["item-piles"].item.notForSale = true;
  sit(w).tab.do(() => assert.equal(lotOf(SMITH, "Lance", "weapon").state, "out"));
  smith.flags["item-piles"].data.infiniteQuantity = false;
  sit(w).tab.do(() => assert.deepEqual([lotOf(SMITH, "Arrows", "consumable").state, lotOf(SMITH, "Arrows", "consumable").cp], ["out", 0]));
});

test("sold out, then restocked under a new id: the wish finds its goods again", () => {
  const w = apart(), curio = w.actors.at(-2), cloak = curio.items.find(i => i.name === "Cloak of Protection");
  const row = () => sit(w).market().buy.find(r => r.id === X.ROW.cloak);
  cloak.system.quantity = 0;
  assert.deepEqual([row().state, row().why, row().cp], ["out", "NOT_IN_SHOP", 0]);
  curio.items.push({ ...structuredClone(cloak), _id: "newcloak00000000", system: { ...cloak.system, quantity: 2 } });
  assert.deepEqual([row().state, row().cp], ["ok", 40000]);
  sit(w).tab.do(() => assert.equal(lotOf(CURIO, "Cloak of Protection", "equipment").item, `${CURIO}.Item.newcloak00000000`));
});

test("a hidden row is not there: alone it is out, and a visible one of the same goods is taken instead", () => {
  const w = apart(), curio = w.actors.at(-2), cloak = curio.items.find(i => i.name === "Cloak of Protection");
  const lot = () => sit(w).tab.do(() => lotOf(CURIO, "Cloak of Protection", "equipment"));
  cloak.flags["item-piles"] = { item: { hidden: true } };
  assert.equal(lot().state, "out");
  curio.items.push({ ...structuredClone(cloak), _id: "showncloak000000", system: { ...cloak.system, price: { value: 500, denomination: "gp" } }, flags: {} });
  assert.deepEqual([lot().state, lot().item, lot().cp], ["ok", `${CURIO}.Item.showncloak000000`, 50000]);
});

/* ── wishes ────────────────────────────────────────────────────────────── */

test("a wish for goods: at the end of Wishes, for a hero whose player is away too; the same goods again are the same wish", async () => {
  const s = sit(), item = rowUuid(X.SMITH, "Arrows");
  const { ok, wish } = await s.ask("wish.add", uSol, { item, quantity: 2 });
  assert.equal(ok, true);
  assert.deepEqual(s.wish(wish), { kind: "item", shop: SMITH, name: "Arrows", type: "consumable", img: "icons/svg/item-bag.svg", quantity: 2, list: "wish",
    rank: s.wish(X.ROW.lamp).rank + 1, last: { by: sol, what: "wished", at: s.wish(wish).last.at } });
  assert.deepEqual(s.ids("wishes"), [X.ROW.bag, X.ROW.wand, X.ROW.lamp, wish]);
  assert.deepEqual([s.market().wishes.at(-1).pieces, s.market().wishes.at(-1).cp], [40, 200]);
  const writes = s.table.writes.length;
  assert.deepEqual(await s.ask("wish.add", uSol, { item }), { ok: true, wish });
  assert.equal(s.table.writes.length, writes);
  const other = await s.ask("wish.add", gm, { item, actor: `Actor.${mira}` });
  assert.deepEqual([wishParts(other.wish).wisher, s.wish(other.wish).last.by], [mira, null], "the GM, for Mira");
  assert.ok(s.table.writes.every(({ op }) => op.render === false && op.pentarynStash));
});

test("two tabs of the GM get the same request: one wish", async () => {
  const s = sit(), second = s.table.open();
  await s.ask("wish.add", uDell, { item: rowUuid(X.CURIO, "Cloak of Protection") }, [s.tab, second]);
  await s.ask("wish.add", uDell, { gold: 30 }, [s.tab, second]);
  assert.equal(Object.keys(s.table.actor(dell).flags[MODULE].wishes).length, 4);
  assert.deepEqual(s.table.shown, []);
});

test("a wish for gold through both lists, sorted, changed and dropped", async () => {
  const s = sit(), { wish } = await s.ask("wish.add", uMira, { gold: 250 });
  assert.deepEqual([s.wish(wish).kind, s.wish(wish).gp, s.ids("wishes").at(-1)], ["gold", 250, wish]);
  const step = async (sender, request) => { assert.deepEqual(await s.ask("wish.set", sender, { wish, ...request }), { ok: true, wish }); return [s.wish(wish).last.by, s.wish(wish).last.what]; };
  assert.deepEqual(await step(uBram, { list: "buy" }), [bram, "added"]);
  assert.deepEqual([s.ids("buy").at(-1), s.market().pay.cost], [wish, 130000]);
  assert.deepEqual(await step(uSol, { before: X.ROW.bow }), [sol, "sorted"]);
  assert.deepEqual(s.ids("buy"), [X.ROW.cloak, wish, X.ROW.bow, X.ROW.potion, X.ROW.gold]);
  assert.deepEqual(await step(gm, { gold: 40 }), [null, "amount"]);
  assert.deepEqual([s.ids("buy")[1], s.market().buy[1].cp], [wish, 4000], "its place stays");
  assert.deepEqual(await step(uDell, { list: "wish", before: X.ROW.bag }), [dell, "off"]);
  assert.equal(s.ids("wishes")[0], wish);
  assert.deepEqual(await s.ask("wish.set", uDell, { wish, gold: 0 }), { ok: true, wish });
  assert.equal(s.wish(wish), undefined);
  assert.deepEqual(await s.ask("wish.set", uDell, { wish, gold: 0 }), { ok: true, wish }, "gone already");
  assert.equal((await s.ask("wish.set", uDell, { wish, list: "buy" })).code, "LIST_CHANGED");
});

test("what cannot be wished for says so; a dry run, a row dropped on itself and a refusal write nothing", async () => {
  const s = sit(), add = async (sender, request) => (await s.ask("wish.add", sender, request)).code, set = async request => (await s.ask("wish.set", uBram, { wish: X.ROW.potion, ...request })).code;
  assert.deepEqual([await add(uBram, { item: rowUuid(X.CURIO, "Fortune Telling") }), await add(uBram, { item: itemUuid("dell", "Longbow") }), await add(uBram, { item: `${CURIO}.Item.gone000000000000` }),
    await add(uBram, { gold: 1.5 }), await add(uBram, { gold: 0 }), await add(uBram, {}), await add(uBram, { item: rowUuid(X.SMITH, "Arrows"), quantity: 0 }), await add(uBram, { gold: 5, actor: "Nobody" }), await add(gm, { gold: 5 })],
  ["ASK_GM", "NOT_IN_SHOP", "NOT_IN_SHOP", "BAD_ARGS", "BAD_ARGS", "BAD_ARGS", "BAD_ARGS", "BAD_ARGS", "NOT_PINNED"]);
  assert.deepEqual([await set({ quantity: -1 }), await set({ list: "sell" }), await set({ wish: "x" }), await set({ before: X.ROW.potion })], ["BAD_ARGS", "BAD_ARGS", "BAD_ARGS", undefined]);
  assert.deepEqual((await s.ask("wish.add", uBram, { gold: 5, dryRun: true })).dryRun, true);
  assert.deepEqual((await s.ask("wish.set", uBram, { wish: X.ROW.potion, quantity: 0, dryRun: true })).dryRun, true);
  assert.deepEqual((await s.ask("sell.set", uBram, { item: itemUuid("dell", "Longbow"), dryRun: true })).dryRun, true);
  assert.equal(s.table.writes.length, 0);
});

test("bought, wished for again, then Undo: one wish, not two", async () => {
  const s = sit(), { receipt } = await s.ask("buy", uBram, { digest: s.market().digest });
  const { wish } = await s.ask("wish.add", uBram, { item: rowUuid(X.CURIO, "Potion of Healing"), quantity: 3 });
  await s.ask("wish.set", uBram, { wish, list: "buy" });
  assert.equal((await s.ask("undo", uBram, { receipt })).ok, true);
  assert.deepEqual(s.market().buy.map(r => [r.name, r.quantity]).toSorted(), [["", 100], ["Cloak of Protection", 1], ["Potion of Healing", 3], ["Shortbow +1", 1]]);
});

/* ── To sell ───────────────────────────────────────────────────────────── */

test("a thing goes to the end of To sell, up in the order, and is kept again; anybody may, for anybody's", async () => {
  const s = sit(), item = itemUuid("dell", "Longbow"), before = s.sells();
  assert.deepEqual(await s.ask("sell.set", uBram, { item }), { ok: true, item, on: true });
  assert.deepEqual(s.sells(), [...before, "Longbow"]);
  const { at, ...mark } = s.table.item(dell, "Longbow").flags[MODULE].sell;
  assert.deepEqual([mark, Number.isFinite(at)], [{ rank: 8, by: bram, of: item }, true]);
  const writes = s.table.writes.length;
  await s.ask("sell.set", uSol, { item });
  assert.equal(s.table.writes.length, writes, "in it already: it keeps its place");
  await s.ask("sell.set", uSol, { item, before: itemUuid("sol", "Oil Painting") });
  assert.deepEqual(s.sells().slice(0, 3), ["Silver Ewer", "Longbow", "Oil Painting"]);
  await s.ask("sell.set", uSol, { item, before: null });
  assert.equal(s.sells().at(-1), "Longbow");
  assert.deepEqual(await s.ask("sell.set", uMira, { item, on: false }), { ok: true, item, on: false });
  assert.deepEqual([s.sells(), s.table.item(dell, "Longbow").flags[MODULE].sell], [before, undefined]);
});

test("a copy starts unmarked and can be marked itself; the purse, a thing that is gone and a stranger's cannot", async () => {
  const s = sit(), item = itemUuid("bram", "Silver Mirror"), code = async ref => (await s.ask("sell.set", uBram, { item: ref })).code;
  assert.ok(!s.sells().includes("Silver Mirror"));
  await s.ask("sell.set", uBram, { item });
  assert.equal(s.sells().at(-1), "Silver Mirror");
  assert.deepEqual([await code(itemUuid("dell", "Party Purse")), await code(itemUuid("dell", "Dust")), await code(rowUuid(X.SMITH, "Arrows")), await code("x")],
    ["NOT_STASHABLE", "LIST_CHANGED", "NOT_STASHABLE", "NOT_STASHABLE"]);
});

test("a class feature is nothing to sell, and neither is a copy D&D Beyond put back of a thing sold already: it would be paid out twice", async () => {
  const w = world({ items: { bram: [rawItem("Second Wind", { type: "feat" }), rawItem("Old Vase", { price: { value: 90, denomination: "gp" }, ddb: { id: 555, definitionId: 5 } })] } });
  const { flags } = w.actors.find(a => a._id === bram || a.id === bram);
  flags[MODULE] = { ...flags[MODULE], markers: { 555: { id: "555", definitionId: "5", name: "Old Vase", type: "loot", item: "x", at: NOW, away: 1 } } };
  const s = sit(w), code = async name => (await s.ask("sell.set", uBram, { item: itemUuid("bram", name) })).code;
  assert.deepEqual([await code("Second Wind"), await code("Old Vase")], ["NOT_STASHABLE", "SYNC_COPY"]);
  assert.ok(!s.sells().includes("Old Vase"));
});

test("I'll carry it: what was in To sell still is, with whoever has it now, at its old place; sharing does not touch it", async () => {
  const w = world({ items: { bram: [rawItem("Gem", { quantity: 5, price: { value: 10, denomination: "gp" }, flag: { ...shared(X.ALL), sell: { rank: 2, by: bram, at: NOW, of: itemUuid("bram", "Gem") } } })],
    dell: [rawItem("Ring", { price: { value: 5, denomination: "gp" } })] } });
  const s = sit(w);
  await s.ask("sell.set", uDell, { item: itemUuid("dell", "Ring") });
  const { item } = await s.ask("claim", uSol, { item: itemUuid("bram", "Gem"), quantity: 2 });
  assert.deepEqual(s.market().sell.map(r => [r.carrier, r.quantity, r.uuid === item]), [[bram, 3, false], [sol, 2, true], [dell, 1, false]].toSorted((a, b) => (a[0] === dell) - (b[0] === dell)));
  assert.equal(s.market().sellSum, 5500);
  await s.ask("unshare", uSol, { items: [item] });
  assert.equal(s.market().sellSum, 5500);
});
