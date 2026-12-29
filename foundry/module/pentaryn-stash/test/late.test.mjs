// The active GM has the world open in two tabs, and one of them is behind: what it hears late it must not write again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS } from "./fixtures/party.mjs";
import * as X from "./fixtures/market.mjs";
import { apart, census, sit } from "./fixtures/market-table.mjs";
import { play, sitDown } from "./fixtures/table.mjs";

await sitDown();
const { bram, uBram, uDell } = IDS;

/** Requests as User#query brings them: to both tabs of the GM, each at `at` ms; the second one stands still for `ms` from `start` on. */
async function twoTabs([start, ms], ...requests) {
  const s = sit(), second = s.table.open(), { clock } = s.table;
  clock.set(() => { second.heldUntil = clock.now + ms; }, start);
  const from = clock.now;
  await play(s.table, ...requests.flatMap(([at, path, user, make]) => [s.tab, second].map(tab => () => new Promise(resolve => {
    let request;
    clock.set(() => { request = { requestId: `${path}${at}`.replace(/\W/g, "").padEnd(16, "0"), at: from + at, ...make(s) }; clock.set(() => resolve(tab.ask(path, user, request)), 20, tab); }, at);
  }))));
  return s;
}
const frozen = [0, 10, 30, 60, 150, 260, 300, 500, 700, 730, 800].flatMap(start => [30, 100, 228, 300, 600, 1000, 1500, 2500, 3000, 5000, 8000].map(ms => [start, ms]));

test("coins put in, then a buy: every copper is counted once, however late the second tab is", async () => {
  const put = [0, "purse.put", uBram, () => ({ coins: { gp: 5 } })], buy = [700, "buy", uDell, s => ({ digest: s.market(bram).digest })], only = census((await twoTabs([0, 0], put)).table);
  const once = await twoTabs([0, 0], put, buy), want = census(once.table);
  assert.equal(want[bram].own, 3000 - 500 + 10000);
  let bought = 0;
  for (const ms of frozen) {
    const s = await twoTabs(ms, put, buy), refused = !s.table.world.messages.length;                // the coins were on their way when Dell looked: look again
    assert.deepEqual(census(s.table), refused ? only : want, `still for ${ms}`);
    bought += refused ? 0 : 1;
  }
  assert.ok(bought > frozen.length * 0.6, `${bought} of ${frozen.length} bought`);
});

test("a wish put into This buy, then bought: the late tab does not put it back", async () => {
  for (const ms of frozen) {
    const s = await twoTabs(ms, [0, "wish.set", uBram, () => ({ wish: X.ROW.gold, list: "buy", before: null })], [700, "buy", uDell, t => ({ digest: t.market(bram).digest })]);
    assert.deepEqual([s.ids("buy"), s.table.actor(bram).flags["pentaryn-stash"].wishes[X.W.gold]], [[], undefined], `still for ${ms}`);
  }
});

test("two amounts put in 700 ms apart", async () => {
  for (const ms of frozen) assert.equal(census((await twoTabs(ms, [0, "purse.put", uBram, () => ({ coins: { gp: 5 } })], [700, "purse.put", uBram, () => ({ coins: { gp: 3 } })])).table)[bram].own, 2200, `still for ${ms}`);
});
