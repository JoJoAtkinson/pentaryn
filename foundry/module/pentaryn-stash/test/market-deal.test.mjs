// The party buy as it is written: one batch, a receipt that can be made only once, and what the GM's page makes of a
// refusal. The module's own code on the table; at the end everything is counted on the server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, rawItem, shared } from "./fixtures/party.mjs";
import * as X from "./fixtures/market.mjs";
import { apart, census, changed, sit } from "./fixtures/market-table.mjs";
import { play, sitDown } from "./fixtures/table.mjs";
import { MODULE, hashId } from "../stash-core.mjs";

const F = await sitDown();
const { bram, dell, mira, sol, uBram, gm } = IDS;
const RECEIPT = X.LAST.id;
const buying = (s, over = {}) => ({ requestId: X.BUY_REQUEST, digest: s.market().digest, ...over });
/** The example's buy: 1,050 gp for goods and gold, two things sold for 1,000. */
const BOUGHT = {
  fund: -5000, [bram]: { things: { "Potion of Healing": 3 }, own: 10000 }, [dell]: { things: { "Silver Ewer": -1 } }, [mira]: { things: { "Cloak of Protection": 1 } },
  [sol]: { things: { "Shortbow +1": 1, "Oil Painting": -1 } }, [X.CURIO]: { things: { "Cloak of Protection": -1 } }, [X.SMITH]: { things: { "Shortbow +1": -1 } },
};
/** Count the times a page loads again while `fn` runs. */
async function reloads(fn) {
  const real = foundry.utils.debouncedReload;
  let n = 0;
  foundry.utils.debouncedReload = () => { n++; };
  try { await fn(); } finally { foundry.utils.debouncedReload = real; }
  return n;
}

test("one player confirms, everybody else is offline on another map: the example's buy, item for item; Undo is the start", async () => {
  const s = sit(), start = census(s.table), wishes = structuredClone([bram, mira, sol].map(id => s.table.actor(id).flags[MODULE].wishes)), sell = s.sells();
  assert.deepEqual(await s.ask("buy", uBram, buying(s, { dryRun: true })), { ok: true, receipt: RECEIPT, dryRun: true });
  assert.deepEqual([s.table.batches, census(s.table)], [0, start]);
  assert.deepEqual(await s.ask("buy", uBram, buying(s)), { ok: true, receipt: RECEIPT });
  assert.deepEqual([s.table.batches, census(s.table)], [1, changed(start, BOUGHT)]);
  const steps = s.table.writes.map(w => `${w.op.documentName} ${w.op.action}`);
  assert.deepEqual([steps[0], steps.at(-1), s.table.writes.every(w => w.op.noHook && w.op.pentarynStash === RECEIPT)], ["ChatMessage create", "Item create", true]);
  const [message] = s.table.world.messages, everybody = [gm, "bot0000000000000", IDS.uBram, IDS.uDell, IDS.uMira, IDS.uSol].toSorted(), bow = s.table.item(sol, "Shortbow +1"), potion = s.table.item(bram, "Potion of Healing");
  assert.deepEqual([message.whisper.toSorted(), message.flags[MODULE].buy.fund], [everybody, -5000]);
  assert.deepEqual([bow.flags, potion.flags["item-piles"], bow.system.price, bow.system.equipped ?? false], [{ [MODULE]: {}, ddbimporter: { ignoreItemImport: true } }, undefined, { value: 400, denomination: "gp" }, false]);
  assert.deepEqual([Object.keys(s.table.actor(sol).flags[MODULE].markers), s.market().last, s.ids("buy")], [["7001"], { ...X.LAST, at: s.market().last.at }, []]);

  assert.deepEqual(await s.ask("undo", uBram, { receipt: RECEIPT }), { ok: true, receipt: hashId("undo", RECEIPT) });
  assert.deepEqual([s.table.batches, census(s.table)], [2, start]);
  assert.deepEqual([[bram, mira, sol].map(id => s.table.actor(id).flags[MODULE].wishes), s.sells(), s.market().last], [wishes, sell, null]);
  await s.ask("undo", uBram, { receipt: RECEIPT });
  assert.deepEqual([s.table.batches, census(s.table), s.table.shown], [2, start, []], "once");
});

test("the same request in two GM tabs, and sent again; an old list, too little money, an empty This buy", async () => {
  const s = sit(), start = census(s.table), second = s.table.open(), request = buying(s);
  assert.equal(await reloads(async () => {
    const both = await play(s.table, ...[s.tab, second].map(t => () => t.ask("buy", uBram, request)));
    assert.deepEqual(both, [{ ok: true, receipt: RECEIPT }, { ok: true, receipt: RECEIPT }]);
  }), 0);
  assert.deepEqual(await s.ask("buy", uBram, request), { ok: true, receipt: RECEIPT });
  assert.deepEqual(census(s.table), changed(start, BOUGHT));
  assert.deepEqual((await s.ask("buy", uBram, { ...request, requestId: "request0again000" })).code, "LIST_CHANGED");
  assert.deepEqual((await s.ask("buy", uBram, buying(s, { requestId: "request0empty000" }))).code, "LIST_CHANGED");
  await s.ask("wish.set", uBram, { wish: X.ROW.wand, list: "buy" });
  assert.deepEqual((await s.ask("buy", uBram, buying(s, { requestId: "request0short000" }))).code, "SHORT");
  assert.deepEqual((await s.ask("undo", uBram, { receipt: "nothing000000000" })).code, "LIST_CHANGED");
  assert.deepEqual(census(s.table), changed(start, BOUGHT));
});

test("the server refuses it: nothing is written, the page that believes otherwise plans no more and loads again", async () => {
  const s = sit(), request = buying(s), painting = s.table.actor(sol).items;
  painting.splice(painting.findIndex(i => i.name === "Oil Painting"), 1);                     // the GM's page has not heard of it yet
  const start = census(s.table);
  assert.equal(await reloads(async () => assert.equal((await s.ask("buy", uBram, request)).code, "LIST_CHANGED")), 1);
  assert.equal(s.tab.do(() => game.messages.has(RECEIPT)), true, "what the page takes for written");
  assert.deepEqual([census(s.table), s.table.world.messages], [start, []]);
  assert.equal(await s.ask("sell.set", uBram, { item: X.uuidOf("dell", "Longbow") }), null, "no answer from that page");
  const again = sit(s.table.world);                                                            // that page, loaded again
  assert.equal((await again.ask("buy", uBram, buying(again))).ok, true);
  const ruby = { fund: -30000, [mira]: { things: { "Cloak of Protection": 1, Ruby: -1 } }, [sol]: { things: { "Shortbow +1": 1 } } };
  assert.deepEqual(census(again.table), changed(start, { ...BOUGHT, ...ruby }), "the ruby is sold in its place");
});

test("somebody deletes a sold thing while the server writes: half of it stands, and everybody is told", async () => {
  const s = sit(), start = census(s.table);
  s.table.between = world => { const { items } = world.actors.find(a => a._id === sol); items.splice(items.findIndex(i => i.name === "Oil Painting"), 1); };
  assert.equal(await reloads(async () => assert.equal((await s.ask("buy", uBram, buying(s))).code, "HALF_DONE")), 0);
  const now = census(s.table), [receipt, note] = s.table.world.messages;
  assert.deepEqual([now.fund, now[mira]], [start.fund, start[mira]], "giving comes last: too little, never double");
  assert.deepEqual([receipt.flags[MODULE].buy.items.length, note.whisper, /F5/.test(note.content)], [3, receipt.whisper, true]);
});

test("the GM's page goes right after sending: all of it is there, and the next tab knows", async () => {
  const s = sit(), start = census(s.table), request = buying(s);
  s.tab.blip = 1;                                                                            // the server has it, the reply never comes
  assert.equal(await s.ask("buy", uBram, request), null);
  s.tab.dead = true;
  assert.deepEqual(census(s.table), changed(start, BOUGHT));
  assert.deepEqual(await s.ask("buy", uBram, request, [s.table.open()]), { ok: true, receipt: RECEIPT });
  assert.deepEqual(census(s.table), changed(start, BOUGHT));
});

test("part of a D&D Beyond stack is sold, nobody has a purse, a shop is at half price, a bought bag was filled", async () => {
  const w = apart({ coins: {} });
  for (const a of w.actors) a.items = a.items.filter(i => !i.flags[MODULE]?.purse && !["Silver Ewer", "Oil Painting"].includes(i.name));
  w.actors.find(a => a._id === X.SMITH).flags["item-piles"].data.buyPriceModifier = 0.5;
  const seller = w.actors.find(a => a._id === sol), stack = rawItem("Topaz", { subtype: "gem", quantity: 20, price: { value: 300, denomination: "gp" }, ddb: { id: 7003 }, flag: shared(X.ALL) });
  seller.items.push(stack);
  const s = sit(w), start = census(s.table);
  await s.ask("sell.set", uBram, { item: X.uuidOf("sol", "Topaz"), before: X.uuidOf("mira", "Ruby") });
  await s.ask("wish.set", uBram, { wish: X.ROW.bag, list: "buy" });
  const buy = await s.ask("buy", uBram, buying(s));
  assert.deepEqual([buy.ok, s.table.item(sol, "Topaz").system.quantity, s.table.item(sol, "Topaz").flags.ddbimporter.ignoreItemImport, census(s.table).fund], [true, 15, true, 25000]);
  assert.deepEqual([s.table.item(sol, "Shortbow +1").system.price, s.table.item(mira, "Cloak of Protection").system.price], [{ value: 200, denomination: "gp" }, { value: 400, denomination: "gp" }], "what was paid, when that is less");
  s.table.actor(dell).items.push(rawItem("Pebble", { container: s.table.item(dell, "Bag of Holding")._id }));
  const next = [s.table.open()], undo = { receipt: buy.receipt };
  assert.deepEqual(await s.ask("undo", uBram, undo, next), { ok: false, code: "EMPTY_IT", data: { item: "Bag of Holding" } });
  s.table.actor(dell).items.pop();
  assert.equal((await s.ask("undo", uBram, undo, [s.table.open()])).ok, true);
  assert.deepEqual(census(s.table), start);
});
