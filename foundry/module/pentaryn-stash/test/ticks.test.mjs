// Who is in (core/party.mjs, plan-party.mjs): two parties and a loose hero in one world never see, count or pay for each
// other; the ticks, and the party gold of somebody who leaves. The module's own code on the table.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, LIST, member } from "./fixtures/party.mjs";
import * as X from "./fixtures/market.mjs";
import { apart, census, sit } from "./fixtures/market-table.mjs";
import { marketNow } from "../market-cut.mjs";
import { partyCut } from "../party-adapter.mjs";
import { Table, play, sitDown } from "./fixtures/table.mjs";
import { MODULE, buildView, gmList, listOf, listToJoin, peopleFor } from "../stash-core.mjs";

await sitDown();
const { gm, bram, dell, mira, sol, uBram, uDell, uMira, uSol } = IDS;
const ONE = "partyone00000000", TWO = "partytwo00000000";

/** Bram and Dell in one party, Mira in the other, Sol in none. */
function split(w = apart()) {
  for (const [id, list] of [[bram, ONE], [dell, ONE], [mira, TWO], [sol, null]]) w.actors.find(a => a._id === id).flags[MODULE].party = { list, by: null, at: 1 };
  return w;
}
const names = m => m.party.map(p => p.name);

test("two parties and one loose hero: nobody sees, counts or pays for another party's things", async () => {
  const s = sit(split()), start = census(s.table), doc = id => JSON.stringify(s.table.actor(id));
  const before = [doc(mira), doc(sol)], m = s.market(bram);
  assert.deepEqual([names(m), m.coins, m.sell.map(r => r.name), m.buy.map(r => r.name)], [["Bram", "Dell"], 40000, ["Silver Ewer", "Longsword", "Old Coffer"], ["Potion of Healing", ""]]);
  assert.deepEqual([names(s.market(mira)), s.market(mira).coins, s.market(mira).buy.map(r => r.name)], [["Mira"], 6000, ["Cloak of Protection"]]);
  assert.equal((await s.ask("buy", uBram, { requestId: X.BUY_REQUEST, digest: m.digest })).ok, true);
  assert.equal(census(s.table).fund, start.fund - 25000, "150 for the potions and 100 in gold, out of their own purse");
  assert.deepEqual([doc(mira), doc(sol)], before, "not a letter of the others has changed");
  assert.equal(s.market(mira).last, null, "nor is there a buy of theirs to undo");
});

test("who sees whom on the Party tab, whose party a GM looks at, and where a tick puts somebody", () => {
  const cut = { members: [["bram", ONE, [dell, sol]], ["dell", ONE, []], ["mira", TWO, []], ["sol", null, []]].map(([key, list, met]) => member(key, { list, met, online: key === "mira", tick: { by: dell, at: 5 } })) };
  const people = (viewer, list = listOf(cut, viewer)) => peopleFor(cut, viewer, list).map(p => [p.name, p.on, p.other]);
  assert.deepEqual(people(bram), [["Bram", true, false], ["Dell", true, false], ["Sol", false, false]], "Mira: never met");
  assert.deepEqual(people(sol), [["Sol", false, false]], "not ticked: only oneself");
  assert.deepEqual(people(null, TWO), [["Bram", false, true], ["Dell", false, true], ["Mira", true, false], ["Sol", false, false]], "a GM: everybody");
  assert.equal(peopleFor(cut, bram, ONE)[0].by, "Dell");
  assert.deepEqual([gmList(cut, dell, TWO), gmList(cut, sol, TWO), gmList(cut, null, ONE), gmList(cut, null, "gone000000000000"), gmList({ members: [] }, null, null)], [ONE, null, ONE, TWO, null]);
  assert.equal(listToJoin(cut, cut.members[3]), ONE, "Bram has met Sol: on either side counts");
  const alone = member("sol", { list: null });
  assert.equal(listToJoin({ members: [alone, member("bram", { list: null, met: [sol] })] }, alone), sol, "nobody met is in a party: a new one");
  const emptied = { members: [member("bram", { list: null, tick: { by: bram, at: 5, was: ONE } }), member("mira", { list: TWO, online: true })] };
  assert.equal(gmList(emptied, null, ONE), ONE, "its last hero is unticked: still the party the window shows");
});

test("a tick: anybody sets it for anybody; the party gold stays with the party, once; back in, all is as it was", async () => {
  const s = sit(split()), start = census(s.table), second = s.table.open();
  const purses = id => s.table.actor(id).items.filter(i => i.flags[MODULE]?.purse).map(i => i.system.currency.pp * 10 + i.system.currency.gp);
  assert.deepEqual(await s.ask("party.set", uBram, { requestId: "requesttick00000", who: dell, on: false, list: ONE }, [s.tab, second]), { ok: true, who: dell, on: false });
  assert.deepEqual([census(s.table), purses(dell), purses(bram)], [start, [0], [400]], "a new purse, from two tabs at once: 400 and no more");
  assert.deepEqual([names(s.market(bram)), s.market(bram).coins], [["Bram"], 40000]);
  assert.deepEqual([s.table.actor(dell).flags[MODULE].party.by, Object.keys(s.table.actor(dell).flags[MODULE].wishes).length], [bram, 2], "Dell's wishes wait");
  const writes = s.table.writes.length;
  await s.ask("party.set", uSol, { who: dell, on: false });
  assert.equal(s.table.writes.length, writes, "out already");
  assert.deepEqual([(await s.ask("wish.add", uDell, { gold: 5 })).code, (await s.ask("sell.set", uDell, { item: X.uuidOf("dell", "Longbow") })).code, (await s.ask("wish.set", uBram, { wish: X.ROW.bag, list: "buy" })).code],
    ["NOT_TICKED", "NOT_TICKED", "LIST_CHANGED"]);

  await s.ask("party.set", uMira, { who: dell, list: TWO });
  assert.deepEqual([names(s.market(mira)), s.market(mira).coins], [["Dell", "Mira"], 6000], "in the other party");
  await s.ask("party.set", uBram, { who: dell, list: ONE });
  assert.deepEqual([names(s.market(bram)), s.market(bram).wishes.some(r => r.name === "Bag of Holding"), census(s.table)], [["Bram", "Dell"], true, start]);

  await s.ask("party.set", uBram, { who: bram, on: false });
  assert.deepEqual([purses(bram), purses(dell)], [[0], [400]], "into the purse that is there");
  await s.ask("party.set", uBram, { who: dell, on: false });
  assert.deepEqual([purses(dell), census(s.table), s.table.shown], [[400], start, ["The _id already exists"]], "the last one out: it stays; the purse was refused to the second tab once");
});

test("cut off after any step of a tick, the party gold is finished by itself, once: into a purse that is there, and into a new one", async () => {
  for (const [who, steps] of [[dell, 4], [bram, 4]]) for (let n = 1; n <= steps; n++) {
    const s = sit(split()), start = census(s.table);
    if (who === bram) await s.ask("party.set", uBram, { who: dell, on: false }).then(() => s.ask("party.set", uBram, { who: dell, list: ONE }));      // the purse is Bram's now, Dell's is empty
    s.table.cut(n);
    await s.ask("party.set", uBram, { who, on: false, list: ONE });
    const next = s.table.open(), settle = () => play(s.table, () => next.do(() => next.moves.resume()));
    await settle();
    const { list, open } = s.table.actor(who).flags[MODULE].party, writes = s.table.writes.length;
    assert.deepEqual([census(s.table), list, open], [start, null, undefined], `after step ${n}`);
    await settle();
    assert.equal(s.table.writes.length, writes, "and nothing more the second time");
  }
});

test("ticked again with no list said, a hero is back in the party he left, though nobody has met anybody", async () => {
  const s = sit(), start = census(s.table), tick = (sender, who, on) => s.ask("party.set", sender, { who, on });
  const lists = () => [bram, dell, mira, sol].map(id => s.table.actor(id).flags[MODULE].party.list);
  await tick(uBram, bram, false);
  assert.equal((await tick(uBram, bram, true)).ok, true);
  assert.deepEqual([lists()[0], names(s.market()), census(s.table)], [LIST, ["Bram", "Dell", "Mira", "Sol"], start]);
  const all = [[uBram, bram], [uDell, dell], [uMira, mira], [uSol, sol]];
  for (const [user, who] of all) await tick(user, who, false);
  await tick(uBram, bram, false);
  assert.deepEqual(lists(), [null, null, null, null]);
  for (const [user, who] of all) await tick(user, who, true);
  assert.deepEqual([lists(), names(s.market()), census(s.table)], [[LIST, LIST, LIST, LIST], ["Bram", "Dell", "Mira", "Sol"], start]);
});

test("who was unticked from a party stays on its Party tab, met or not; another party does not see them", async () => {
  const s = sit();
  await s.ask("party.set", uMira, { who: mira, on: false });
  await s.ask("party.set", uMira, { who: mira, list: TWO });
  await s.ask("party.set", uBram, { who: bram, on: false });
  const cut = s.tab.do(() => partyCut()), row = (viewer, list) => peopleFor(cut, viewer, list).find(p => p.name === "Bram");
  assert.equal(row(dell, LIST)?.on, false);
  assert.equal(row(mira, TWO), undefined);
  assert.deepEqual(peopleFor(cut, bram, listOf(cut, bram)).map(p => p.name), ["Bram"], "not ticked: only oneself");
});

test("a GM's party with its last hero unticked: it can still be shown, and ticked again it is there, not in the other one", async () => {
  const s = sit(split()), other = s.market(mira).coins;
  await s.ask("party.set", gm, { who: dell, on: false, list: ONE });
  await s.ask("party.set", gm, { who: bram, on: false, list: ONE });
  s.tab.do(() => {
    const cut = partyCut();
    assert.equal(gmList(cut, null, ONE), ONE);
    marketNow(cut, null, { list: ONE });
    buildView(cut, { viewer: null, list: ONE, sender: { id: gm, isGM: true }, now: 1, newDays: 9 });
  });
  await s.ask("party.set", gm, { who: bram, list: ONE });
  assert.deepEqual([s.table.actor(bram).flags[MODULE].party.list, s.market(mira).coins], [ONE, other]);
});

test("a hero ticks himself: into the party he has met; two of them, and somebody in one has to do it", async () => {
  const meet = ids => { const w = split(); w.actors.find(a => a._id === sol).flags[MODULE].met = Object.fromEntries(ids.map(id => [id, true])); return sit(w); };
  const one = meet([mira]);
  assert.equal((await one.ask("party.set", uSol, { who: sol })).ok, true);
  assert.equal(one.table.actor(sol).flags[MODULE].party.list, TWO);
  const both = meet([mira, bram]);
  assert.equal((await both.ask("party.set", uSol, { who: sol })).code, "MET_TWO");
  assert.equal((await both.ask("party.set", uBram, { who: sol, list: ONE })).ok, true);
  assert.equal((await both.ask("party.set", uBram, { who: "nobody" })).code, "NOT_PINNED");
});

test("somebody who was in the last buy is not ticked now: no Undo, and their name; ticked again, it goes through", async () => {
  const s = sit(), start = census(s.table), { receipt } = await s.ask("buy", uBram, { digest: s.market().digest });
  await s.ask("party.set", uBram, { who: sol, on: false });
  assert.deepEqual(await s.ask("undo", uBram, { receipt }), { ok: false, code: "CANNOT_UNDO", data: { away: "Sol" } });
  await s.ask("party.set", uBram, { who: sol, list: LIST });
  assert.equal((await s.ask("undo", uBram, { receipt })).ok, true);
  assert.deepEqual(census(s.table), start);
});

test("the first ticks are dnd5e's party sheet, once in the life of a world", async () => {
  const w = apart();
  for (const a of w.actors) delete a.flags[MODULE]?.party;
  const table = new Table(w), tab = table.open(), sheet = { id: "groupactor000000", system: { members: [bram, dell].map(id => ({ actor: { id } })) } };
  const { get } = Object.getOwnPropertyDescriptor(tab.game, "actors");
  Object.defineProperty(tab.game, "actors", { configurable: true, get: () => Object.assign(get.call(tab.game), { party: sheet }) });
  const fill = () => play(table, () => tab.do(() => tab.moves.resume()));
  const lists = () => [bram, dell, mira, sol].map(id => table.actor(id).flags[MODULE]?.party?.list ?? null);
  await fill();
  assert.deepEqual(lists(), [sheet.id, sheet.id, null, null]);
  for (const who of [bram, dell]) await play(table, () => tab.ask("party.set", uBram, { requestId: `requestout${who}`.slice(0, 16), who, on: false }));
  const writes = table.writes.length;
  await fill();
  assert.deepEqual([lists(), table.writes.length], [[null, null, null, null], writes], "after that only ticks count");
});
