// core/pile.mjs and core/settle.mjs: a pile's rules, and what is left of a record.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FLAG_KEYS, flagApplied, flagRecord, goesBefore, goesWhenEmpty, isEmptied, isNear, lastTaker, rawFlag, sharesAfter, squaresApart, stashFlag, stillToDo } from "../stash-core.mjs";
import { NOW, cut, shared } from "./fixtures/party.mjs";

const at = (x, y, w = 1, h = 1) => ({ x: x * 100, y: y * 100, w: w * 100, h: h * 100 });

test("squares apart as Item Piles counts them: touching is 1, then by the gap, straight or across", () => {
  for (const [a, b, want] of [[at(0, 0), at(0, 0), 1], [at(0, 0), at(1, 1), 1], [at(0, 0), at(2, 0), 2], [at(0, 0), at(0, -3), 3], [at(0, 0), at(3, 3), 3], [at(0, 0, 3, 3), at(4, 1), 2]]) {
    assert.equal(squaresApart(a, b), want);
    assert.equal(squaresApart(b, a), want);
  }
  const pile = { sceneId: "s", level: null, ...at(0, 0) };
  assert.equal(isNear(pile, [{ sceneId: "s", level: null, ...at(9, 0) }], { distance: 0 }), true);
  assert.equal(isNear(pile, [{ sceneId: "t", level: null, ...at(0, 0) }]), false);
  assert.equal(isNear(pile, []), false);
});

test("emptied: an empty stack, claws and a purse of nothing do not count", () => {
  const left = (items, coins = {}) => isEmptied({ items, coins });
  assert.equal(left([cut("Arrows", { quantity: 0 }), cut("Claws", { type: "weapon", subtype: "natural" })], { gp: 0 }), true);
  assert.equal(left([], { cp: 1 }), false);
  assert.equal(left([cut("Rope")]), false);
});

test("does an empty pile go: its own word first, then the world's", () => {
  for (const [flag, world, want] of [["default", true, true], ["default", false, false], [undefined, true, true], [true, false, true], ["true", false, true], [false, true, false], ["false", true, false]]) assert.equal(goesWhenEmpty(flag, world), want, `${flag} ${world}`);
});

test("share records: added up per actor, only for what the pile shares; nothing to record is null", () => {
  const raw = { _id: "a", name: "Rope", type: "loot", system: { container: null } };
  const how = { items: true, coins: true, similar: ["name", "type", "system.container"] };
  const once = sharesAfter(null, [{ who: "Actor.x", items: [{ raw, quantity: 2 }], coins: { gp: 3 } }], how);
  assert.deepEqual(once, { items: [{ _id: "a", name: "Rope", type: "loot", system: { container: null }, actors: [{ uuid: "Actor.x", quantity: 2 }] }], attributes: [{ path: "system.currency.gp", actors: [{ uuid: "Actor.x", quantity: 3 }] }] });
  const twice = sharesAfter(once, [{ who: "Actor.y", items: [{ raw: { ...raw, _id: "b" }, quantity: 1 }], coins: {} }, { who: "Actor.x", items: [], coins: { gp: 1 } }], how);
  assert.deepEqual([twice.items.length, twice.items[0].actors, twice.attributes[0].actors], [1, [{ uuid: "Actor.x", quantity: 2 }, { uuid: "Actor.y", quantity: 1 }], [{ uuid: "Actor.x", quantity: 4 }]]);
  assert.equal(once.items[0].actors.length, 1, "the old list is left alone");
  assert.equal(sharesAfter(once, [{ who: "Actor.x", items: [{ raw, quantity: 1 }], coins: { gp: 1 } }], { ...how, items: false, coins: false }), null);
});

test("flag rows: there already, still to write, begun or not", () => {
  const item = cut("Rope", { flag: { ...shared(["a", "b"]), stamp: "x" } });
  const want = rawFlag(item.flag);
  assert.equal("stamp" in want, false);
  assert.equal(flagApplied({ want, freeze: false }, item), true);
  assert.equal(flagApplied({ want, freeze: true }, item), false);
  assert.equal(flagApplied({ want: { since: NOW }, freeze: false }, item), false);
  const record = flagRecord({ requestId: "r", kind: "share", by: "u", now: NOW, flags: [{ actor: "A", id: "1", want, freeze: false }, { actor: "A", id: "2", want, freeze: false }] });
  const world = map => ({ flag: (_uuid, id) => map[id] ?? null });
  const bare = cut("Rope");
  assert.equal(stillToDo(record, world({ 1: bare, 2: bare })).action, "undo");
  assert.equal(stillToDo(record, world({ 1: bare, 2: bare }), { start: true }).flags.length, 2);
  assert.deepEqual([stillToDo(record, world({ 1: item, 2: bare })).action, stillToDo(record, world({ 1: item, 2: bare })).flags.length], ["finish", 1]);
  assert.equal(stillToDo(record, world({ 1: item, 2: item })).action, "done");
});

test("the flag's keys: read, written and listed alike", () => {
  const { stamp: _stamp, sell: _sell, ...read } = stashFlag({});      // the moves' and the market's own
  assert.deepEqual(new Set(Object.keys(read)), new Set(FLAG_KEYS));
  assert.deepEqual(new Set(Object.keys(rawFlag({ shared: true, since: NOW, group: "gear", purse: true, knownBy: ["a"] }))), new Set(FLAG_KEYS));
});

test("the older record first, then the id; the last one who took a thing whole", () => {
  assert.deepEqual([{ at: 2, id: "a" }, { at: 1, id: "b" }, { at: 1, id: "a" }].sort(goesBefore).map(r => `${r.at}${r.id}`), ["1a", "1b", "2a"]);
  const took = (id, by, quantity = 0) => ({ id, at: Number(id), kind: "claim", state: "done", from: "Actor.b", reduce: [{ id: "i", quantity }], result: { ok: true, to: { name: by } }, events: [{ knownBy: [by] }] });
  assert.deepEqual(lastTaker([took("1", "Sol"), took("3", "Dell"), took("4", "Mira", 2)], "Actor.b", "i"), { by: "Dell", knownBy: ["Dell"] });
  assert.equal(lastTaker([took("1", "Sol")], "Actor.c", "i"), null);
});
