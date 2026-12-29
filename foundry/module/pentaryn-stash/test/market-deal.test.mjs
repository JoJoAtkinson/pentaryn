// The party buy as it is written: one batch, a receipt that can be made only once, and what the GM's page makes of a
// refusal. The module's own code on the table; at the end everything is counted on the server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, rawItem, shared } from "./fixtures/party.mjs";
import * as X from "./fixtures/market.mjs";
import { apart, census, changed, sit } from "./fixtures/market-table.mjs";
import { play, sitDown } from "./fixtures/table.mjs";
import { MODULE, hashId } from "../stash-core.mjs";
import { lotOf } from "../shop-adapter.mjs";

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
  assert.deepEqual([s.table.batches, census(s.table)], [2, changed(start, BOUGHT)], "all of it, then the receipt is closed");
  assert.equal(open(s), false);
  const steps = s.table.writes.filter(w => w.batch === 1).map(w => `${w.op.documentName} ${w.op.action}`);
  assert.deepEqual([steps[0], steps.at(-1), s.table.writes.every(w => w.op.noHook && w.op.pentarynStash === RECEIPT)], ["ChatMessage create", "Item create", true]);
  const [message] = s.table.world.messages, everybody = [gm, "bot0000000000000", IDS.uBram, IDS.uDell, IDS.uMira, IDS.uSol].toSorted(), bow = s.table.item(sol, "Shortbow +1"), potion = s.table.item(bram, "Potion of Healing");
  assert.deepEqual([message.whisper.toSorted(), message.flags[MODULE].buy.fund], [everybody, -5000]);
  assert.deepEqual([bow.flags, potion.flags["item-piles"], bow.system.price, bow.system.equipped ?? false], [{ [MODULE]: { tag: bow._id }, ddbimporter: { ignoreItemImport: true } }, undefined, { value: 400, denomination: "gp" }, false]);
  assert.deepEqual([Object.keys(s.table.actor(sol).flags[MODULE].markers), s.market().last, s.ids("buy")], [["7001"], { ...X.LAST, at: s.market().last.at }, []]);

  assert.deepEqual(await s.ask("undo", uBram, { receipt: RECEIPT }), { ok: true, receipt: hashId("undo", RECEIPT) });
  assert.deepEqual([s.table.batches, census(s.table)], [4, start]);
  assert.deepEqual([[bram, mira, sol].map(id => s.table.actor(id).flags[MODULE].wishes), s.sells(), s.market().last], [wishes, sell, null]);
  s.table.world.messages.splice(1);                                                          // somebody deletes the line that says so
  s.tab.world.messages.splice(1);
  assert.equal(s.market().last, null, "undone all the same");
  assert.equal((await s.ask("undo", uBram, { receipt: RECEIPT })).code, "LIST_CHANGED");
  assert.deepEqual([s.table.batches, census(s.table), s.table.shown], [4, start, []], "once");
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

test("a thing in it is deleted while the server writes: the page loads again and does the rest, by the receipt", async () => {
  const s = sit(), start = census(s.table);
  s.table.between = world => { const { items } = world.actors.find(a => a._id === sol); items.splice(items.findIndex(i => i.name === "Oil Painting"), 1); };
  assert.equal(await reloads(async () => assert.equal((await s.ask("buy", uBram, buying(s))).ok, true)), 1);
  assert.deepEqual([census(s.table).fund, open(s)], [start.fund, true], "giving comes last");
  const next = s.table.open();
  await play(s.table, () => next.do(() => next.moves.resume()));
  assert.deepEqual([census(s.table), open(s)], [changed(start, BOUGHT), false]);
});

/** Is the last buy's receipt still open? */
const open = s => s.table.world.messages.some(m => (m.flags?.[MODULE]?.buy ?? m.flags?.[MODULE]?.undo)?.open !== undefined);
/** The GM's page is closed right after the n-th write of `ask`; the next one starts. How many writes there were. */
async function closedAt(n, w, ask, prepare = async () => {}) {
  const s = sit(w);
  await prepare(s);
  const from = s.table.writes.length;
  s.table.cut(n);
  await ask(s);
  const next = s.table.open(), sent = s.table.writes.length - from;
  await play(s.table, () => next.do(() => next.moves.resume()));
  const once = [census(s.table), s.table.batches];
  await play(s.table, () => next.do(() => next.moves.resume()));
  assert.deepEqual([census(s.table), s.table.batches], once, `after write ${n}: settled twice changes nothing`);
  assert.deepEqual([open(s), s.table.shown], [false, []], `after write ${n}`);
  return { s, sent };
}

test("the GM's page is closed after any single write of a buy or its Undo: the next one finishes it, exactly", async () => {
  const start = census(sit().table), undo = s => s.ask("undo", uBram, { receipt: RECEIPT }), buy = s => s.ask("buy", uBram, buying(s));
  let n = 1;
  for (let more = true; more; n++) {
    const { s, sent } = await closedAt(n, undefined, buy);
    assert.deepEqual(census(s.table), changed(start, BOUGHT), `a buy, after write ${n}`);
    more = sent === n;
  }
  assert.ok(n > 14, `${n} writes`);
  for (let more = true, k = 1; more; k++) {
    const { s, sent } = await closedAt(k, undefined, undo, buy);
    assert.deepEqual([census(s.table), s.table.world.messages[0].flags[MODULE].buy.undone], [start, true], `an Undo, after write ${k}`);
    more = sent === k;
  }
  // nobody has a purse, and 200 gp are left over: a new one
  const poor = () => { const w = apart(); for (const a of w.actors) a.items = a.items.filter(i => !i.flags[MODULE]?.purse); return w; }, first = census(sit(poor()).table);
  for (let more = true, k = 1; more; k++) {
    const { s, sent } = await closedAt(k, poor(), buy);
    assert.equal(census(s.table).fund, first.fund + 150000 - 105000, `a new purse, after write ${k}`);
    more = sent === k;
  }
});

/** The server and every page, half-way: the receipt is there and open, `change` says what else. */
async function halfWay(change) {
  const s = sit();
  await s.ask("buy", uBram, buying(s));
  const { open: sent } = s.table.writes[0].op.data[0].flags[MODULE].buy;
  s.table.world.messages[0].flags[MODULE].buy.open = structuredClone(sent);
  change(s.table);
  const next = s.table.open();
  await play(s.table, () => next.do(() => next.moves.resume()));
  assert.equal(open(s), false);
  return s;
}

test("still open: a second copy goes, a split stack stays, coins that came meanwhile count; a hero who is gone", async () => {
  const start = census(sit().table), full = changed(start, BOUGHT), potion = t => t.item(bram, "Potion of Healing");
  const copy = (item, over = {}) => ({ ...structuredClone(item), _id: `copy${item._id}`.slice(0, 16), ...over });
  const twice = await halfWay(t => t.actor(dell).items.push(copy(potion(t))));
  assert.deepEqual(census(twice.table), full, "3 + 3: one of them goes");
  const split = await halfWay(t => { potion(t).system.quantity = 2; t.actor(dell).items.push(copy(potion(t), { system: { ...potion(t).system, quantity: 1 } })); });
  assert.deepEqual(census(split.table), changed(full, { [bram]: { things: { "Potion of Healing": -1 } }, [dell]: { things: { "Potion of Healing": 1 } } }), "2 + 1 is what was bought");
  const coins = await halfWay(t => { const { system, flags } = t.actor(bram); system.currency.gp += 7 - 100; delete flags[MODULE].stamp; });
  assert.deepEqual(census(coins.table), changed(full, { [bram]: { own: 700 } }));
  const gone = await halfWay(t => { t.world.actors = t.world.actors.filter(a => a._id !== mira); for (const u of t.world.users) if (u.pin === mira) u.pin = null; });
  assert.deepEqual([census(gone.table)[bram].things["Cloak of Protection"], /Cloak of Protection/.test(gone.table.world.messages.at(-1).content)], [1, true], "whoever pressed the button has it, and the GM a line");
});

test("closed: what happens to a bought thing is nobody's business any more", async () => {
  const s = sit();
  await s.ask("buy", uBram, buying(s));
  const items = s.table.actor(bram).items, drunk = items.findIndex(i => i.name === "Potion of Healing"), bow = s.table.item(sol, "Shortbow +1");
  items.splice(drunk, 1);
  s.table.actor(dell).items.push({ ...structuredClone(bow), _id: "gmscopy000000000" });
  const now = census(s.table), next = s.table.open();
  await play(s.table, () => next.do(() => next.moves.resume()));
  assert.deepEqual(census(s.table), now);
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

/** Nobody has a coin or a purse, a shop is at half price, and Sol carries a D&D Beyond stack of 20 topazes. */
function topazWorld() {
  const w = apart({ coins: {} });
  for (const a of w.actors) a.items = a.items.filter(i => !i.flags[MODULE]?.purse && !["Silver Ewer", "Oil Painting"].includes(i.name));
  w.actors.find(a => a._id === X.SMITH).flags["item-piles"].data.buyPriceModifier = 0.5;
  const seller = w.actors.find(a => a._id === sol), stack = rawItem("Topaz", { subtype: "gem", quantity: 20, price: { value: 300, denomination: "gp" }, ddb: { id: 7003 }, flag: shared(X.ALL) });
  seller.items.push(stack);
  return w;
}
/** The topazes go to To sell, the finite shop's only bag into This buy. */
async function topazBuy(s) {
  await s.ask("sell.set", uBram, { item: X.uuidOf("sol", "Topaz"), before: X.uuidOf("mira", "Ruby") });
  await s.ask("wish.set", uBram, { wish: X.ROW.bag, list: "buy" });
}

const BAG = "Bag of Holding", COURIER = "Courier Bag";
const actorIn = (w, id) => w.actors.find(a => a._id === id);
/** A wish in This buy, written straight onto the hero. */
const wishFor = (w, hero, key, shop, name, quantity, rank, list = "buy") => {
  actorIn(w, hero).flags[MODULE].wishes[key.padEnd(16, "0")] = { kind: "item", list, rank, shop: `Actor.${shop}`, name, type: "container", img: "icons/svg/item-bag.svg", quantity, last: { by: hero, what: "added", at: 0 } };
};
/** An endless shop row of bags, and Bram wishes for three. */
function courier(w) {
  actorIn(w, X.SMITH).items.push(rawItem(COURIER, { type: "container", price: { value: 5, denomination: "gp" }, flags: { "item-piles": { item: { infiniteQuantity: "yes" } } } }));
  wishFor(w, bram, "wishcourier", X.SMITH, COURIER, 3, 10);
  return w;
}

test("containers: three of an endless one are three rows of 1; the only one of a finite shop is sold out until Undo", async () => {
  const w = courier(apart());
  wishFor(w, mira, "wishsecondbag", X.CURIO, BAG, 1, 20, "wish");
  const s = sit(w), start = census(s.table), had = () => s.tab.do(() => lotOf(`Actor.${X.CURIO}`, BAG, "container").state);
  for (const ref of [X.ROW.bag, `${mira}.${"wishsecondbag".padEnd(16, "0")}`]) await s.ask("wish.set", uBram, { wish: ref, list: "buy" });
  const buy = await s.ask("buy", uBram, buying(s));
  const rows = id => s.table.actor(id).items.filter(i => i.name === COURIER || i.name === BAG).map(i => i.system.quantity);
  assert.deepEqual([buy.ok, rows(bram), rows(dell), rows(mira)], [true, [1, 1, 1], [1], []]);
  const bought = census(s.table);
  assert.deepEqual([bought[bram].things[COURIER], bought[dell].things[BAG], bought[X.CURIO].things[BAG], bought.fund], [3, 1, undefined, 49500], "460 gp, 1,500 sold, 1,050 + 400 + 3 × 5 spent");
  assert.deepEqual([had(), s.market().buy.map(r => r.state), (await s.ask("buy", uBram, buying(s, { requestId: "request0again000" }))).ok, census(s.table)], ["out", ["out"], false, bought]);

  assert.equal((await s.ask("undo", uBram, { receipt: buy.receipt })).ok, true);
  assert.deepEqual([census(s.table), had()], [start, "ok"]);
  assert.equal((await s.ask("buy", uBram, buying(s, { requestId: "request0third000" }))).ok, true);
  assert.deepEqual(census(s.table), bought);
});

test("containers and part of a D&D Beyond stack: closed after any single write of a buy or its Undo, exactly", async () => {
  const w = courier(topazWorld()), buy = s => s.ask("buy", uBram, buying(s)), undo = s => s.ask("undo", uBram, { receipt: RECEIPT });
  const whole = sit(w), start = census(whole.table);
  await topazBuy(whole);
  await buy(whole);
  const bought = census(whole.table);
  assert.deepEqual([bought[bram].things[COURIER], bought[dell].things[BAG], bought[sol].things.Topaz < 20], [3, 1, true]);
  for (let more = true, k = 1; more; k++) {
    const { s, sent } = await closedAt(k, w, buy, topazBuy);
    assert.deepEqual(census(s.table), bought, `a buy, after write ${k}`);
    more = sent === k;
  }
  for (let more = true, k = 1; more; k++) {
    const { s, sent } = await closedAt(k, w, undo, async s => { await topazBuy(s); await buy(s); });
    assert.deepEqual(census(s.table), start, `an Undo, after write ${k}`);
    more = sent === k;
  }
});

test("part of a D&D Beyond stack is sold, nobody has a purse, a shop is at half price, a bought bag was filled", async () => {
  const s = sit(topazWorld()), start = census(s.table);
  await topazBuy(s);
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
