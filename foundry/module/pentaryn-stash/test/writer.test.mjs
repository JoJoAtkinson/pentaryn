// Which GM login writes: the always-on one ("Claude") while it is connected, whoever else is; never two at once, also when
// one comes, goes, or sleeps with a request in its hand. The real API and moves on the table's server, tabs and clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS } from "./fixtures/party.mjs";
import * as X from "./fixtures/market.mjs";
import { apart, census } from "./fixtures/market-table.mjs";
import { Table, play, sitDown, tabNow } from "./fixtures/table.mjs";
import { MANIFEST } from "../api-manifest.mjs";
import { buildApiFor } from "../api.mjs";
import { marketNow } from "../market-cut.mjs";
import { partyCut } from "../party-adapter.mjs";
import { WRITER_G, isWriter, writer } from "../settings.mjs";
import { registerQueries } from "../lib/queries.mjs";

await sitDown();
registerQueries(MANIFEST, () => tabNow().api, { g: WRITER_G });
const { bram, uBram, gm } = IDS, CLAUDE = "bot0000000000000", LONG = 60_000;

/** The market's example with the Gamemaster's page (role 4), Claude's (role 3) and Bram's. `on`: which GMs are connected. */
function sit({ on = [gm, CLAUDE], name = "Claude" } = {}) {
  const w = apart();
  Object.assign(w.users.find(u => u._id === CLAUDE), { name });
  for (const id of [gm, CLAUDE]) w.users.find(u => u._id === id).active = on.includes(id);
  const table = new Table(w), [joe, claude, player] = [gm, CLAUDE, uBram].map((user, n) => table.open({ user, socketId: ["joe", "claude", "bram"][n] }));
  for (const tab of table.tabs) tab.api = tab.do(() => buildApiFor({ log: tab.log, reg: { ids: () => [] }, setting: () => 9, contributions: [], exposed: { partyCut, marketNow, moves: tab.moves }, uninstall() {} }));
  return { table, joe, claude, player, digest: () => player.do(() => marketNow(partyCut(), bram).market.digest),
    ask: (path, request) => () => player.do(() => path.split(".").reduce((o, k) => o[k], player.api)(request)),
    /** A GM comes or goes: the server says so to every page, each hears it in its turn. */
    connected(id, active) {
      table.world.users.find(u => u._id === id).active = active;
      for (const tab of table.tabs) tab.hear([{ action: "update", documentName: "User", parentUuid: null, updates: [{ _id: id, active }] }]);
    } };
}
const later = (table, ms, fn) => () => new Promise(resolve => table.clock.set(() => resolve(fn()), ms));
const pages = table => [...new Set(table.writes.map(w => w.tab))];

test("the always-on login while it is connected, else the highest role, else nobody", () => {
  const who = opts => { const s = sit(opts); return s.player.do(() => writer()?.id ?? null); };
  assert.deepEqual(who(), CLAUDE);
  assert.deepEqual(who({ on: [gm] }), gm);
  assert.deepEqual(who({ on: [CLAUDE] }), CLAUDE);
  assert.deepEqual(who({ name: "Another" }), gm, "nobody of that name: core's active GM");
  assert.deepEqual(who({ on: [] }), null);
  const s = sit();
  assert.deepEqual(s.table.tabs.map(t => t.do(isWriter)), [false, true, false], "one page thinks so of itself");
  s.table.world.settings.push({ _id: "pentaryn-stash.writer", value: "Gamemaster" });
  for (const t of s.table.tabs) t.world.settings.push({ _id: "pentaryn-stash.writer", value: "Gamemaster" });
  assert.deepEqual(s.table.tabs.map(t => t.do(isWriter)), [true, false, false], "the setting names it");
});

test("the Gamemaster's page sleeps: a wish, a buy and its Undo at normal speed, all by Claude's page; nothing twice when it wakes", async () => {
  const s = sit(), { table, joe } = s, start = census(table), from = table.clock.now;
  joe.heldUntil = from + LONG;
  let took = 0;
  const [answers] = await play(table, async () => {
    const out = [await s.ask("wish.set", { wish: X.ROW.gold, list: "buy", before: null })()];
    out.push(await s.ask("buy", { digest: s.digest() })());
    out.push(await s.ask("undo", { receipt: out[1].receipt })());
    took = table.clock.now - from;
    return out;
  });
  assert.deepEqual(answers.map(a => a.ok), [true, true, true]);
  assert.ok(took < 3000, `${took} ms`);
  assert.ok(table.clock.now >= from + LONG, "and he has woken");
  assert.deepEqual(pages(table), ["claude"]);
  assert.equal(census(table).fund + Object.values(census(table)).reduce((n, a) => n + (a.own ?? 0), 0), start.fund + Object.values(start).reduce((n, a) => n + (a.own ?? 0), 0));
  assert.deepEqual(joe.world, table.world);
});

test("a request in the sleeping page's hand when Claude came is not done when it wakes, soon or late: only Claude writes", async () => {
  for (const [ms, code] of [[3000, "CONFLICT"], [LONG, "TIMEOUT"]]) {
    const s = sit({ on: [gm] }), { table, joe } = s;
    joe.heldUntil = table.clock.now + ms;
    const [first, , second] = await play(table, s.ask("buy", { digest: s.digest() }), later(table, 1000, () => s.connected(CLAUDE, true)), later(table, 1200, s.ask("purse.put", { coins: { gp: 5 } })));
    const want = sit();
    await play(want.table, want.ask("purse.put", { coins: { gp: 5 } }));
    assert.deepEqual([first.code, second.ok, pages(table)], [code, true, ["claude"]], `woke after ${ms} ms`);
    assert.deepEqual(census(table), census(want.table));
  }
});

test("Claude comes, or goes, at any moment of a buy and an amount put in: each is there once or refused, and every copper counts", async () => {
  const want = {};
  for (const buys of [0, 1]) for (const puts of [0, 1]) {
    const s = sit();
    await play(s.table, async () => { if (buys) await s.ask("buy", { digest: s.digest() })(); if (puts) await s.ask("purse.put", { coins: { gp: 5 } })(); });
    want[`${buys}${puts}`] = census(s.table);
  }
  let both = 0;
  for (const comes of [true, false]) for (let ms = 0; ms <= 1500; ms += 15) {
    const s = sit({ on: comes ? [gm] : [gm, CLAUDE] }), { table } = s;
    const [buy, put] = await play(table, s.ask("buy", { digest: s.digest() }), later(table, 5, s.ask("purse.put", { coins: { gp: 5 } })), later(table, ms, () => s.connected(CLAUDE, comes)));
    const at = `${comes ? "comes" : "goes"} after ${ms} ms: ${buy.code ?? "bought"}, ${put.code ?? "put in"}`;
    assert.deepEqual(census(table), want[`${Number(buy.ok)}${Number(put.ok)}`], at);
    assert.deepEqual(table.records.filter(r => r.state !== "done"), [], at);
    both += buy.ok && put.ok ? 1 : 0;
  }
  assert.ok(both > 150, `${both} of 202 had both`);
});
