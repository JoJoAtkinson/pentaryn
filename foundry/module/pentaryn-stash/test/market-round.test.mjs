// One whole round of the party market ("Proof" in the design), as it is played: wish, wish for gold, add, sort, mark, claim, buy, claim
// again, Undo, restock, buy again. Four heroes on three maps, three of them offline. After every step every item and
// every copper is counted on the server: what a step does not name has not changed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDS, rawItem, shared } from "./fixtures/party.mjs";
import * as X from "./fixtures/market.mjs";
import { apart, census, changed, sit } from "./fixtures/market-table.mjs";
import { sitDown } from "./fixtures/table.mjs";
import { MODULE } from "../stash-core.mjs";

await sitDown();
const { bram, dell, mira, sol, uBram, uDell, uSol, gm } = IDS;
const GEM = "Moonstone", gem = X.uuidOf("bram", GEM);

test("a round of the market: every item and every copper, at every step", async () => {
  const w = apart(), shop = w.actors.find(a => a._id === X.SMITH), stock = structuredClone(shop.items);
  w.actors.find(a => a._id === bram).items.push(rawItem(GEM, { subtype: "gem", quantity: 5, price: { value: 100, denomination: "gp" }, flag: shared(X.ALL) }));
  const s = sit(w);
  let now = census(s.table);
  /** One step: it is answered ok, and the count is what it was but for `by`. */
  const step = async (path, who, request, by = {}) => {
    const answer = await s.ask(path, who, request);
    assert.equal(answer?.ok, true, `${path} ${JSON.stringify(answer)}`);
    now = changed(now, by);
    assert.deepEqual(census(s.table), now, path);
    return answer;
  };
  const gems = () => Object.fromEntries(s.table.world.actors.map(a => [a._id, a.items.filter(i => i.name === GEM).reduce((n, i) => n + i.system.quantity, 0)]).filter(([, n]) => n));

  // the lists: nothing changes hands
  const { wish: arrows } = await step("wish.add", uDell, { item: X.uuidOf(X.SMITH, "Arrows"), quantity: 2 });
  const { wish: gold } = await step("wish.add", uSol, { gold: 50 });
  await step("wish.set", uBram, { wish: arrows, list: "buy" });
  await step("wish.set", uBram, { wish: gold, list: "buy", before: X.ROW.cloak });
  await step("sell.set", uDell, { item: gem, before: X.uuidOf("dell", "Silver Ewer") });
  assert.deepEqual([s.ids("buy"), s.sells().slice(0, 3)], [[gold, X.ROW.cloak, X.ROW.bow, X.ROW.potion, X.ROW.gold, arrows], [GEM, "Silver Ewer", "Oil Painting"]]);
  assert.deepEqual([s.market().power, s.market().pay.cost], [251000, 110200]);

  // the GM moves two of the marked gems to Mira: they stay in To sell, and count once
  await step("claim", gm, { item: gem, actor: mira, quantity: 2 }, { [bram]: { things: { [GEM]: -2 } }, [mira]: { things: { [GEM]: 2 } } });
  assert.deepEqual([s.market().power, s.sells().filter(n => n === GEM).length], [251000, 2]);

  // Bram confirms. 1,102 gp: the 460, five gems at 100 and the ewer at 250 make 1,210; 108 are left over
  const sold = s.market().pay.sold.map(p => [p.name, p.take]);
  assert.deepEqual(sold.toSorted(), [[GEM, 2], [GEM, 3], ["Silver Ewer", 1]]);
  const bought = {
    fund: -35200, [bram]: { things: { "Potion of Healing": 3, [GEM]: -3 }, own: 10000 }, [dell]: { things: { Arrows: 40, "Silver Ewer": -1 } },
    [mira]: { things: { "Cloak of Protection": 1, [GEM]: -2 } }, [sol]: { things: { "Shortbow +1": 1 }, own: 5000 },
    [X.CURIO]: { things: { "Cloak of Protection": -1 } }, [X.SMITH]: { things: { "Shortbow +1": -1, Arrows: -40 } },
  };
  const first = await step("buy", uBram, { digest: s.market().digest }, bought);
  assert.deepEqual([s.ids("buy"), s.table.actor(sol).flags[MODULE].coinsHere, gems()], [[], true, {}]);

  // things move on: the Party Purse with the change in it changes hands, then a coin is put in
  await step("claim", gm, { item: X.uuidOf("dell", "Party Purse"), actor: bram });
  await step("purse.put", uBram, { coins: { gp: 1 } }, { fund: 100, [bram]: { own: -100 } });
  const undone = structuredClone(bought);
  const back = x => (typeof x === "number" ? -x : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, back(v)])));
  await step("undo", uSol, { receipt: first.receipt }, back(undone));
  assert.deepEqual([gems(), s.ids("buy").length, s.market().last], [{ [bram]: 3, [mira]: 2 }, 6, null]);
  assert.deepEqual([s.market().coins, s.market().pay.cost, s.sells().slice(0, 3)], [46100, 110200, [GEM, GEM, "Silver Ewer"]]);

  // the restock macro: the goods are new rows with new ids. The wishes find them; an Undo after another one gives the shop nothing twice
  const restock = n => { s.table.actor(X.SMITH).items = stock.map(i => ({ ...structuredClone(i), _id: `restock${n}${i._id}`.slice(0, 16) })); s.tab.world = structuredClone(s.table.world); };
  restock(1);
  now = census(s.table);
  const second = await step("buy", uDell, { digest: s.market().digest }, bought);
  restock(2);
  const full = changed(now, { [X.SMITH]: { things: { "Shortbow +1": 1, Arrows: 40 } } });
  assert.deepEqual(census(s.table), full);
  now = full;
  await step("undo", uBram, { receipt: second.receipt }, { ...back(bought), [X.SMITH]: {} });
  assert.deepEqual(s.table.shown, [], "the server refused nothing");
});

/** Every file of the market that says yes or no, or shows it. "Shop prices…" alone looks at a map: the GM's own, for its shops. */
const FILES = ["core/market.mjs", "core/pay.mjs", "core/worth.mjs", "core/deal.mjs", "plan-market.mjs", "plan-deal.mjs", "market-cut.mjs", "market-adapter.mjs", "shop-adapter.mjs", "market-pane.mjs", "buy-dialog.mjs", "../pentaryn-dropbin/shop.mjs"];

test("nothing in the market asks for sight, reach, a map, having met, a fight or who is online", () => {
  for (const file of FILES) {
    const code = readFileSync(new URL(`../${file}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(code, /reach|sight|\bmet\b|metOf|online|inCombat|\.tokens|\.scenes|canvas|checkClaim|checkLoot/i, file);
  }
});
