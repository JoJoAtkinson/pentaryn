// Item cuts, who knows, the New clock, the load strip (plan 2.4, 2.5, 3.1).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  byId, coinsOf, contentsOf, historyFor, addHistory, isNew, isShared, itemOf, knownTo, loadOf, loadStrip, rowsFor, sinceOf, stashFlag,
  tellBar, totalWeight, withKnowers,
} from "../stash-core.mjs";
import { DAY, IDS, NOW, cut, member, party, rawItem, shared } from "./fixtures/party.mjs";

const { bram, dell, mira, sol } = IDS;

test("itemOf: an unidentified thing never shows its real name, magic or rarity", () => {
  const raw = rawItem("Ring of Secrets", { type: "equipment", subtype: "ring", identified: false, unidentified: { name: "Iron Band (Q7)" }, props: ["mgc"], rarities: ["rare"], flags: { world: { idCode: "Q7" } } });
  const item = itemOf(raw);
  assert.equal(item.name, "Iron Band (Q7)");
  assert.equal(item.code, "Q7");
  assert.equal(item.magic, false);
  assert.doesNotMatch(JSON.stringify({ ...item, id: "" }), /Secrets|rare/);
  assert.equal(itemOf({ ...raw, system: { ...raw.system, unidentified: {} } }, { unnamed: "Unidentified item" }).name, "Unidentified item");
  assert.equal(itemOf(rawItem("Ring", { rarities: new Set(["rare"]) })).magic, true);
  assert.equal(itemOf(rawItem("Ring", { rarity: "common" })).magic, true);
  const price = { value: 25, denomination: "sp" };
  assert.deepEqual([{ price, rarities: ["rare"] }, { price, rarities: ["rare"], identified: false }, {}].map(o => itemOf(rawItem("Ring", o))).map(i => [i.price, i.rarity]), [[250, "rare"], [0, ""], [0, ""]]);
});

test("itemOf: units, coins, D&D Beyond ids, flags as they are stored", () => {
  assert.equal(cut("Cannon", { weight: 0 }).weight, 0);
  assert.equal(itemOf({ ...rawItem("x"), system: { quantity: 1, weight: { value: 2, units: "kg" } } }).weight, 5);
  assert.deepEqual(cut("Purse", { type: "container", currency: { gp: 3, sp: 0, cp: null } }).coins, { gp: 3 });
  assert.deepEqual(coinsOf({ gp: "4", pp: -2 }), { gp: 4 });
  assert.deepEqual(cut("Rope", { ddb: { id: 983210627, definitionId: 12, ignoreItemImport: true } }).ddb, { id: "983210627", definitionId: "12", action: false });
  assert.equal(cut("Rope", { ddb: { id: 1, ignoreItemImport: true } }).frozen, true);
  assert.deepEqual(stashFlag({}), { shared: false, since: null, knownBy: [], group: null, purse: false, stamp: null, sell: null });
  assert.deepEqual(stashFlag({ flags: { "pentaryn-stash": { shared: true, knownBy: { b: true, a: true, c: false } } } }).knownBy, ["a", "b"]);
});

test("a bag: contents at any depth, weight with contents and coins, weightless, and no endless loop", () => {
  const items = [
    cut("Bag", { type: "container", weight: 5, currency: { gp: 100 } }),
    cut("Pouch", { type: "container", weight: 1, container: "Bag0000000000000" }),
    cut("Gem", { weight: 0.5, quantity: 4, container: "Pouch00000000000" }),
    cut("Outside", { weight: 9 }),
  ];
  const [bag] = items;
  assert.deepEqual(contentsOf(bag, items).map(i => i.name), ["Pouch", "Gem"]);
  assert.equal(totalWeight(bag, items), 5 + 1 + 2 + 2);
  assert.equal(totalWeight(bag, items, { coinsPerLb: 0 }), 8);
  assert.equal(totalWeight({ ...bag, weightless: true }, items), 5);
  const loop = [{ ...cut("A", { type: "container" }), id: "a", container: "b" }, { ...cut("B", { type: "container" }), id: "b", container: "a" }];
  assert.equal(isShared(loop[0], byId(loop)), false);
});

test("a shared bag counts for what is in it; the carrier always knows", () => {
  const items = [cut("Bag", { type: "container", flag: shared([bram]) }), cut("Gem", { container: "Bag0000000000000" }), cut("Own", {})];
  const map = byId(items);
  assert.equal(isShared(items[1], map), true);
  assert.deepEqual(knownTo(items[1], map, dell).sort(), [bram, dell].sort());
  assert.deepEqual(knownTo(items[2], map, dell), [], "private: nobody, not even a list");
});

test("rows: only what the viewer knows, one row per item, a bag's contents inside the bag's row", () => {
  const { members } = party();
  const names = viewer => rowsFor(members, viewer).map(r => r.item.name);
  assert.deepEqual(names(bram), ["Rope", "Potion of Healing", "Backpack", "Cloak of Eyes", "Cold Iron Band (Q7)", "Party Purse"]);
  assert.deepEqual(names(sol), ["Rope", "Potion of Healing", "Cloak of Eyes", "Cold Iron Band (Q7)", "Party Purse", "Garnet"]);
  assert.equal(names(null).length, 7, "a GM sees all of it, private things excepted");
  assert.deepEqual(names(IDS.far), [], "a stranger sees nothing, and no hint of it");
  // the viewer knows a thing in a bag they were never told about: it is a row of its own, for them only
  const inBag = [member("dell", { items: [cut("Bag", { type: "container", flag: shared([dell]) }), cut("Gem", { container: "Bag0000000000000", flag: shared([sol]) })] })];
  assert.deepEqual(rowsFor(inBag, sol).map(r => r.item.name), ["Gem"]);
  assert.deepEqual(rowsFor(inBag, dell).map(r => r.item.name), ["Bag"]);
});

test("the bar: how many of mine somebody in reach does not know, and who; nobody out of reach is named", () => {
  const { members } = party();
  const rows = rowsFor(members, bram);
  assert.deepEqual(tellBar(rows, [bram, dell]), { count: 0, who: [], unknownTo: {} });
  const all = tellBar(rows, [bram, dell, mira, sol]);
  assert.equal(all.count, 1);
  assert.deepEqual(all.who, [mira, sol]);
  assert.deepEqual(all.unknownTo, { [`${dell}.Backpack00000000`]: [mira, sol] });
  assert.deepEqual(tellBar(rows, [bram, sol]).who, [sol]);
});

test("the New clock: nine real days, by the clock", () => {
  const table = [[NOW, true], [NOW - 8 * DAY, true], [NOW - 9 * DAY + 1, true], [NOW - 9 * DAY, false], [NOW - 10 * DAY, false], [NOW + 5000, true], [null, false], [undefined, false]];
  for (const [since, want] of table) assert.equal(isNew(since, NOW, 9), want, String(since));
  assert.equal(isNew(NOW, NOW, 0), false);
});

test("the date an item keeps is its first; a list only grows", () => {
  assert.equal(sinceOf(null, NOW), NOW);
  assert.equal(sinceOf(NOW - DAY, NOW), NOW - DAY);
  assert.deepEqual(withKnowers(["c", "a"], ["b", "a"]), ["a", "b", "c"]);
});

test("load: orange from 80 %, red over the limit, and how far over", () => {
  const table = [[79.9, "ok", 0], [80, "warn", 0], [100, "warn", 0], [100.04, "warn", 0], [112, "over", 12]];
  for (const [carried, state, over] of table) {
    const l = loadOf(carried, 100);
    assert.deepEqual([l.state, l.over], [state, over], String(carried));
  }
  assert.equal(loadOf(141, 270).pct, 52);
  assert.equal(loadOf(10, null).state, "none");
  assert.equal(loadOf(10, 0).state, "none");
});

test("the strip: everyone's bar, the party's over those in reach only", () => {
  const s = loadStrip(party().members, [bram, dell]);
  assert.deepEqual(s.members.map(m => [m.inReach, m.state]), [[true, "ok"], [true, "warn"], [false, "over"], [false, "ok"]]);
  assert.equal(s.party.carried, 311);
  assert.equal(s.party.limit, 450);
  assert.equal(loadStrip([], []).party.state, "none");
});

test("history: 200 kept, a repeated event once, each reader only what they knew", () => {
  const e = (n, knownBy) => ({ id: `r.${n}`, at: n, kind: "taken", by: bram, from: dell, to: [bram], items: [{ name: `thing ${n}`, quantity: 1 }], coins: {}, knownBy });
  let log = addHistory([], [e(1, [bram]), e(2, [bram, dell])]);
  assert.equal(addHistory(log, [e(2, [bram])]).length, 2);
  assert.deepEqual(historyFor(log, bram).map(x => x.at), [2, 1]);
  assert.deepEqual(historyFor(log, dell).map(x => x.at), [2]);
  assert.deepEqual(historyFor(log, sol), []);
  assert.equal(historyFor(log, null).length, 2);
  log = addHistory(log, Array.from({ length: 300 }, (_, i) => e(i + 10, [bram])));
  assert.equal(log.length, 200);
  assert.equal(log.at(-1).at, 309);
  assert.deepEqual(addHistory(log, [{ ...e(999, []), kind: "gossip" }]), log);
});
