// Moving things exactly once (plan 5): the plan, then the same plan cut off anywhere and run twice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canMerge, checkLoot, coinData, copyData, decideIntent, flagFor, itemOf, kindOf, planMove, purseData, seededRandom, shareTheLoad, stackData, totalWeight } from "../stash-core.mjs";
import { DAY, IDS, NOW, cut, member, party, rawItem, shared, token } from "./fixtures/party.mjs";
import { World } from "./fixtures/sim.mjs";

const { bram, dell, mira, sol } = IDS;
const REQ = "request000000001";
const uuid = id => `Actor.${id}`;
const plan = (from, to, gives, over = {}) => planMove({ requestId: REQ, kind: "claim", by: IDS.uSol, now: NOW, how: "shared",
  from: { ddb: false, ...from }, to: Object.fromEntries(Object.entries(to).map(([k, items]) => [k, { uuid: uuid(k), items, markers: [] }])), gives, ...over });
const potions = (n, flag) => cut("Potion", { type: "consumable", subtype: "potion", quantity: n, weight: 0.5, flag });

test("a claim: a copy with an id from the request, the list and date kept, the giver told how many stay", () => {
  const item = potions(5, shared([bram, sol], NOW - 3 * DAY, { group: "gear" }));
  const from = { uuid: uuid(bram), items: [item] };
  const p = plan(from, { [sol]: [] }, [{ id: item.id, to: sol, quantity: 2 }], { knownBy: [sol] });
  assert.equal(p.create.length, 1);
  assert.match(p.create[0].id, /^[A-Za-z0-9]{16}$/);
  assert.deepEqual({ ...p.create[0], id: "" }, { to: uuid(sol), id: "", source: item.id, parent: null, quantity: 2,
    flag: { since: NOW - 3 * DAY, group: "gear", shared: true, knownBy: { [bram]: true, [sol]: true } } });
  assert.deepEqual(p.reduce, [{ id: item.id, was: 5, quantity: 3 }]);
  assert.deepEqual(p, plan(from, { [sol]: [] }, [{ id: item.id, to: sol, quantity: 2 }], { knownBy: [sol] }), "a second tab plans the same");
  assert.deepEqual(p, JSON.parse(JSON.stringify(p)), "stored as JSON");
  assert.doesNotMatch(JSON.stringify({ ...p, create: [], reduce: [] }), /Potion/);
});

test("a bag: contents remapped to the new bag, parents first, one delete for all of it; one thing out of it inherits its list", () => {
  const items = [cut("Gem", { container: "Pouch00000000000" }), cut("Pouch", { type: "container", container: "Bag0000000000000" }),
    cut("Bag", { type: "container", flag: shared([bram, sol]) })];
  const p = plan({ uuid: uuid(bram), items }, { [sol]: [] }, [{ id: items[2].id, to: sol, quantity: 1 }], { knownBy: [sol] });
  assert.deepEqual(p.create.map(c => c.source), [items[2].id, items[1].id, items[0].id]);
  assert.equal(p.create[1].parent, p.create[0].id);
  assert.equal(p.create[2].parent, p.create[1].id);
  assert.deepEqual(p.create[2].flag, { since: NOW });
  assert.deepEqual(p.reduce.map(r => r.quantity), [0, 0, 0]);
  const one = plan({ uuid: uuid(bram), items }, { [sol]: [] }, [{ id: items[0].id, to: sol, quantity: 1 }], { knownBy: [sol] });
  assert.deepEqual(one.create.map(c => [c.source, c.parent, Object.keys(c.flag.knownBy).sort()]), [[items[0].id, null, [bram, sol].sort()]]);
});

test("merging: only the same thing, shared the same way with the same list", () => {
  const list = shared([bram, sol]);
  const moved = potions(1, list);
  const flag = flagFor("shared", { existing: moved.flag, now: NOW, knownBy: [bram, sol] });
  const potion = ({ effects = [], flags = {} }) => itemOf({ ...rawItem("Potion", { type: "consumable", subtype: "potion", quantity: 3, weight: 0.5, flag: list, flags }), effects }, { sig: true });
  const table = [
    ["the same", potions(3, list), true],
    ["off a monster", cut("Potion", { type: "consumable", subtype: "potion", quantity: 3, weight: 0.5, props: ["gear"], flag: list }), true],
    ["private", potions(3, null), false],
    ["another list", potions(3, shared([bram])), false],
    ["another group", potions(3, shared([bram, sol], NOW, { group: "gear" })), false],
    ["another weight", cut("Potion", { type: "consumable", subtype: "potion", weight: 1, flag: list }), false],
    ["in a bag", { ...potions(3, list), container: "Bag" }, false],
    ["in use", { ...potions(3, list), equipped: true }, false],
    ["D&D Beyond lists it", { ...potions(3, list), ddb: { id: "7", definitionId: null, action: false } }, false],
    ["with an effect of its own", potion({ effects: [{ _id: "e1", name: "Giant's strength", changes: [{ key: "x", value: "1" }] }] }), false],
    ["another find's code", potion({ flags: { world: { idCode: "Q7" } } }), false],
    ["it gives light", potion({ flags: { "pentaryn-senses": { light: { dim: 5 } } } }), false],
    ["bound to somebody", potion({ flags: { "pentaryn-attunement": { bond: { key: "k" } } } }), false],
    ["never looted", potion({ flags: { "pentaryn-dropbin": { noLoot: true } } }), false],
    ["marked by the GM", potion({ flags: { "pentaryn-ties": { mark: { icon: "fa-fire", tip: "Warm" } } } }), false],
    ["a pact weapon", potion({ flags: { "pentaryn-combat": { pactWeapon: true } } }), false],
    ["only the importers' marks differ", potion({ flags: { ddbimporter: { x: 1 }, "scene-packer": { y: 2 } } }), true],
  ];
  for (const [label, target, want] of table) assert.equal(canMerge(target, moved, flag), want, label);
  const p = plan({ uuid: uuid(bram), items: [moved] }, { [sol]: [potions(3, list)] }, [{ id: moved.id, to: sol, quantity: 1 }], { knownBy: [sol] });
  assert.equal(p.create.length, 0);
  assert.deepEqual([p.raise[0].was, p.raise[0].quantity, p.raise[0].take], [3, 4, 1]);
});

test("To sell goes with a claimed thing, whole or in part and out of a bag; a copy's old mark does not; marked and unmarked never join", () => {
  const list = shared([bram, sol]), marked = (n, of = `${uuid(bram)}.Item.Potion0000000000`, rank = 4) => potions(n, { ...list, sell: { rank, by: bram, at: NOW, of } });
  const claim = (item, there, items = [item]) => plan({ uuid: uuid(bram), items }, { [sol]: there }, [{ id: items[0].id, to: sol, quantity: 1 }], { knownBy: [sol] });
  const { create: [row] } = claim(marked(5), []);
  assert.deepEqual(row.flag.sell, { rank: 4, by: bram, at: NOW, of: `${uuid(sol)}.Item.${row.id}` });
  assert.equal(claim(marked(5, "Actor.other.Item.x"), []).create[0].flag.sell, undefined);
  const bag = cut("Bag", { type: "container", flag: list }), inside = { ...marked(2), container: bag.id };
  assert.deepEqual(claim(null, [], [bag, inside]).create.map(c => c.flag.sell?.of ?? null), [null, `${uuid(sol)}.Item.${claim(null, [], [bag, inside]).create[1].id}`]);
  const his = `${uuid(sol)}.Item.Potion0000000000`, joins = (item, target) => claim(item, [target]).raise.length === 1;
  assert.deepEqual([joins(marked(5), marked(3, his)), joins(marked(5), potions(3, list)), joins(potions(5, list), marked(3, his)), joins(potions(5, list), marked(3, "Actor.other.Item.x"))],
    [true, false, false, true]);
});

test("L13e: looted shared potions do not mix with private ones", () => {
  const p = plan({ uuid: "Pile", items: [potions(2, null)] }, { [sol]: [potions(4, null)] }, [{ id: "Potion0000000000", to: sol, quantity: 2 }], { kind: "loot", knownBy: [sol, mira] });
  assert.equal(p.raise.length, 0);
  assert.deepEqual(p.create[0].flag, { since: NOW, shared: true, knownBy: { [sol]: true, [mira]: true } });
  const keep = plan({ uuid: "Pile", items: [potions(2, null)] }, { [sol]: [potions(4, null)] }, [{ id: "Potion0000000000", to: sol, quantity: 2 }], { kind: "loot", how: "private" });
  assert.deepEqual([keep.create.length, keep.raise[0].quantity], [0, 6]);
});

test("looted: only who is there now knows it, whoever knew it before it was left in the pile; the date and the group stay", () => {
  const old = shared([bram, sol], NOW - 3 * DAY, { group: "arms" });
  const items = [cut("Rope", { flag: old }), cut("Bag", { type: "container", flag: old }), cut("Gem", { container: "Bag0000000000000", flag: old })];
  const go = over => plan({ uuid: "Pile", items }, { [dell]: [] }, [{ id: items[0].id, to: dell, quantity: 1 }, { id: items[1].id, to: dell, quantity: 1 }], { kind: "loot", knownBy: [dell], ...over }).create.map(c => c.flag);
  const flag = { since: NOW - 3 * DAY, group: "arms" };
  const now = { ...flag, shared: true, knownBy: { [dell]: true } };
  assert.deepEqual(go(), [now, now, flag], "a thing in the bag has the bag's list");
  assert.deepEqual(go({ how: "private" }), [flag, flag, flag]);
});

test("D&D Beyond: a marker for each thing that leaves, saying how many of a stack; dropped when all of it is back", () => {
  const ddb = id => ({ id, definitionId: 9 });
  const items = [cut("Bag", { type: "container", ddb: ddb(1), flag: shared([mira]) }), cut("Rope", { ddb: ddb(2), container: "Bag0000000000000" }), cut("Arrows", { quantity: 20, ddb: ddb(3), flag: shared([mira]) })];
  const from = { uuid: uuid(mira), items, ddb: true };
  const p = plan(from, { [sol]: [] }, [{ id: items[0].id, to: sol, quantity: 1 }, { id: items[2].id, to: sol, quantity: 5 }]);
  assert.deepEqual(p.mark.map(m => [m.actor, m.marker.id, m.marker.name]), [[uuid(mira), "1", "Bag"], [uuid(mira), "2", "Rope"], [uuid(mira), "3", "Arrows"]]);
  assert.deepEqual(p.mark.map(m => [m.marker.away, m.marker.part]), [[1, undefined], [1, undefined], [5, true]]);
  assert.equal(plan({ ...from, ddb: false }, { [sol]: [] }, [{ id: items[0].id, to: sol, quantity: 1 }]).mark.length, 0);
  const back = planMove({ requestId: REQ, kind: "claim", by: "u", now: NOW, how: "shared", from: { uuid: uuid(sol), items }, to: { [mira]: { uuid: uuid(mira), items: [], markers: [{ id: "2", away: 1 }, { id: "3", item: "x", away: 12, part: true }, { id: "8", away: 1 }] } },
    gives: [{ id: items[0].id, to: mira, quantity: 1 }, { id: items[2].id, to: mira, quantity: 7 }] });
  assert.deepEqual(back.unmark, [{ actor: uuid(mira), id: "2" }]);
  assert.deepEqual(back.mark, [{ actor: uuid(mira), marker: { id: "3", item: back.create.at(-1).id, away: 5, part: true } }], "seven of the twelve are home, as a new item: the old one is gone");
});

test("the copy: nothing worn, the link remapped, our flag whole, frozen; the original untouched", () => {
  const raw = { ...rawItem("Cloak", { type: "equipment", equipped: true, attuned: true, container: "old", quantity: 1, ddb: { id: 5 }, flag: { shared: true, stamp: "x" }, flags: { other: { a: 1 } } }), ownership: { default: 3 }, folder: "f", sort: 9 };
  const before = structuredClone(raw);
  const out = copyData(raw, { id: "new", parent: "newbag", quantity: 1, flag: { since: 1 } });
  assert.deepEqual([out._id, out.system.equipped, out.system.attuned, out.system.container], ["new", false, false, "newbag"]);
  assert.deepEqual(out.flags, { other: { a: 1 }, "pentaryn-stash": { since: 1 }, ddbimporter: { id: 5, ignoreItemImport: true } });
  assert.ok(!("ownership" in out) && !("folder" in out) && !("sort" in out));
  assert.deepEqual(raw, before);
  assert.ok(!("equipped" in copyData(rawItem("Rope"), { id: "a", parent: null, quantity: 2, flag: {} }).system));
});

test("a new Party Purse holds its coins from the start and is shared with everyone who knows", () => {
  const p = plan({ uuid: "Pile", items: [] }, { [sol]: [] }, [], { kind: "loot", knownBy: [bram], newPurse: { to: sol, coins: { gp: 7, sp: 0 } },
    coins: [{ doc: "Pile", side: "out", have: { gp: 7 }, coins: { gp: 7 } }] });
  const data = purseData(p.create[0], { name: "Party Purse", img: "x" });
  assert.deepEqual(data.system.currency, { gp: 7 });
  assert.equal(data.flags["pentaryn-stash"].purse, true);
  assert.deepEqual(Object.keys(data.flags["pentaryn-stash"].knownBy).sort(), [bram, sol].sort());
  const w = new World({ Pile: { items: [], coins: { gp: 7 } }, [uuid(sol)]: { items: [] } });
  w.run(p, { start: true });
  assert.equal(w.actors.get("Pile").coins.gp, 0);
  assert.equal(w.coins(), 7);
});

test("giving more than there is is a bug, not a write", () => {
  assert.throws(() => plan({ uuid: "Pile", items: [potions(2, null)] }, { [sol]: [], [bram]: [] }, [{ id: "Potion0000000000", to: sol, quantity: 2 }, { id: "Potion0000000000", to: bram, quantity: 1 }]), RangeError);
});

/* ── exactly once ──────────────────────────────────────────────────────── */

const claimWorld = () => {
  const list = shared([bram, sol]);
  const giver = [potions(5, list)], taker = [potions(1, null)];
  const w = new World({ [uuid(bram)]: { items: giver, coins: { gp: 10 } }, [uuid(sol)]: { items: taker } });
  const intent = plan({ uuid: uuid(bram), items: giver }, { [sol]: taker }, [{ id: giver[0].id, to: sol, quantity: 3 }], { knownBy: [sol],
    coins: [{ doc: uuid(sol), side: "in", have: {}, coins: { gp: 4 } }, { doc: uuid(bram), side: "out", have: { gp: 10 }, coins: { gp: 4 } }] });
  return { w, intent };
};

test("cut off after any step, then finished at login: the same end; before the first step: undone", () => {
  const { w, intent } = claimWorld();
  const total = w.steps(intent, { start: true }).steps.length;
  assert.equal(total, 4);
  for (let stop = 0; stop <= total; stop++) {
    const { w: x } = claimWorld();
    x.steps(intent, { start: true }).steps.slice(0, stop).forEach(s => s());
    const action = decideIntent(intent, x.seen).action;
    assert.equal(action, stop === 0 ? "undo" : stop === total ? "done" : "finish", `after ${stop}`);
    x.run(intent);
    assert.deepEqual(x.count(), { Potion: 6 });
    assert.equal(x.coins(), 10);
    assert.equal(x.item(uuid(bram), intent.reduce[0].id).quantity, stop ? 2 : 5);
    assert.equal(decideIntent(intent, x.seen).action, stop ? "done" : "undo");
  }
});

test("somebody drinks one between the crash and the login: one fewer, not one more", () => {
  const { w, intent } = claimWorld();
  w.steps(intent, { start: true }).steps.slice(0, 1).forEach(s => s());     // the copy arrived, nothing else
  w.item(uuid(bram), intent.reduce[0].id).quantity = 4;
  w.run(intent);
  assert.equal(w.item(uuid(bram), intent.reduce[0].id).quantity, 1);
  assert.deepEqual(w.count(), { Potion: 5 });
});

test("a receiver deleted before their part arrived: it stays with the giver, its coins too", () => {
  const rope = cut("Rope", { ddb: { id: 4 } }), axe = cut("Axe", {});
  const to = { [sol]: [], [dell]: [] };
  const intent = plan({ uuid: uuid(bram), items: [rope, axe], ddb: true }, to, [{ id: rope.id, to: sol, quantity: 1 }, { id: axe.id, to: dell, quantity: 1 }], {
    coins: [{ doc: uuid(sol), side: "in", have: {}, coins: { gp: 3 } }, { doc: uuid(dell), side: "in", have: {}, coins: { gp: 3 } }, { doc: uuid(bram), side: "out", have: { gp: 6 }, coins: { gp: 6 } }] });
  const w = new World({ [uuid(bram)]: { items: [rope, axe], coins: { gp: 6 } }, [uuid(dell)]: { items: [] } });
  assert.deepEqual(w.steps(intent, { start: true }).lost, [uuid(sol)]);
  w.run(intent, { start: true });
  assert.deepEqual(w.count(), { Rope: 1, Axe: 1 });
  w.run(intent, { start: true });
  assert.equal(w.run(intent), "done", "a second look takes nothing more");
  assert.deepEqual(w.actors.get(uuid(bram)).items.map(i => i.name), ["Rope"]);
  assert.deepEqual(w.actors.get(uuid(bram)).markers, {}, "it never left: no marker");
  assert.equal(w.actors.get(uuid(bram)).coins.gp, 3);
});

test("a D&D Beyond thing that stays after all leaves no marker, also in a record from before a mark row had its source", () => {
  const rope = cut("Rope", { ddb: { id: 4 } });
  const intent = plan({ uuid: uuid(bram), items: [rope], ddb: true }, { [sol]: [] }, [{ id: rope.id, to: sol, quantity: 1 }]);
  const w = new World({ [uuid(bram)]: { items: [rope] } });
  const old = { ...intent, mark: intent.mark.map(({ source: _source, ...m }) => m) };
  // Dell got her part, so the record is not undone
  const got = { to: uuid(dell), id: "arrived", source: null, parent: null, quantity: 1, flag: {}, coins: {} };
  const seen = { ...w.seen, item: (to, id) => (id === "arrived" ? { quantity: 1, stamp: null } : w.seen.item(to, id)) };
  for (const x of [intent, old]) assert.deepEqual(decideIntent({ ...x, create: [...x.create, got] }, seen).mark, []);
});

test("one of two stacks of a D&D Beyond row stays after all: no marker, though it names the other stack", () => {
  const a = cut("Arrows", { ddb: { id: 4 } }), b = { ...cut("Arrows", { ddb: { id: 4 } }), id: "otherstack000000" }, axe = cut("Axe", {});
  const intent = plan({ uuid: uuid(bram), items: [a, b, axe], ddb: true }, { [sol]: [], [dell]: [] }, [{ id: a.id, to: sol, quantity: 1 }, { id: axe.id, to: dell, quantity: 1 }]);
  assert.deepEqual(intent.mark.map(m => [m.source, m.marker.item]), [[a.id, b.id]], "or this proves nothing");
  const w = new World({ [uuid(bram)]: { items: [a, b, axe] }, [uuid(dell)]: { items: [] } });       // Sol is gone
  w.run(intent, { start: true });
  assert.deepEqual([w.count(), w.actors.get(uuid(bram)).markers], [{ Arrows: 2, Axe: 1 }, {}]);
});

test("the item vanished before the move began: nothing happens", () => {
  const { w, intent } = claimWorld();
  w.actors.get(uuid(bram)).items = [];
  const only = { ...intent, coins: [] };
  assert.equal(decideIntent(only, w.seen, { start: true }).action, "undo");
});

/** A two-item loot, one thing for Sol and one for Dell, cut off after `done` round trips. */
const twoGives = done => {
  const rope = cut("Rope", {}), axe = cut("Axe", {});
  const intent = plan({ uuid: "Pile", items: [rope, axe] }, { [sol]: [], [dell]: [] }, [{ id: rope.id, to: sol, quantity: 1 }, { id: axe.id, to: dell, quantity: 1 }]);
  const w = new World({ Pile: { items: [rope, axe] }, [uuid(sol)]: { items: [] }, [uuid(dell)]: { items: [] } });
  w.steps(intent, { start: true }).steps.slice(0, done).forEach(s => s());
  return { w, intent, rope, axe };
};

test("one source gone says nothing about the others: what has not arrived is still given", () => {
  const { w, intent, axe } = twoGives(1);                                  // Sol has the rope, Dell nothing
  w.actors.get("Pile").items = [axe];                                      // somebody deletes the rope left in the pile
  w.run(intent);
  assert.deepEqual(w.count(), { Rope: 1, Axe: 1 });
  assert.deepEqual(w.actors.get(uuid(dell)).items.map(i => i.name), ["Axe"]);
});

test("the giver has less than was planned: no more is given than there is", () => {
  const { w, intent } = claimWorld();
  w.item(uuid(bram), intent.reduce[0].id).quantity = 2;                    // three were asked for
  w.actors.get(uuid(bram)).coins.gp = 3;                                   // and four coins
  w.run(intent, { start: true });
  assert.deepEqual(w.count(), { Potion: 3 });
  assert.equal(w.coins(), 3);
  assert.equal(w.run(intent), "done");
});

test("two stacks of a pile that join one stack: each source counts for itself, the newest date wins", () => {
  const a = potions(2, null), b = { ...potions(3, null), id: "other" }, own = { ...potions(1, null), id: "own" };
  const intent = plan({ uuid: "Pile", items: [a, b] }, { [sol]: [own] }, [{ id: a.id, to: sol, quantity: 2 }, { id: b.id, to: sol, quantity: 3 }], { how: "private" });
  assert.deepEqual(intent.raise, [{ to: uuid(sol), id: "own", parts: [{ source: a.id, take: 2 }, { source: "other", take: 3 }], was: 1, quantity: 6, take: 5, since: NOW }]);
  for (const [label, pile, want] of [["both there", [a, b], 6], ["the first is gone", [b], 4]]) {
    const w = new World({ Pile: { items: pile }, [uuid(sol)]: { items: [own] } });
    w.run(intent, { start: true });
    assert.deepEqual(w.count(), { Potion: want }, label);
  }
  const w = new World({ Pile: { items: [a, b] }, [uuid(sol)]: { items: [] } });
  w.run(intent, { start: true });
  assert.deepEqual(w.count(), { Potion: 5 }, "the stack to join is gone: all of it stays in the pile");
});

test("an empty stack in a bag goes with the bag, not left on the giver", () => {
  const bag = cut("Bag", { type: "container" }), quiver = cut("Arrows", { quantity: 0, container: "Bag0000000000000" });
  const intent = plan({ uuid: uuid(bram), items: [bag, quiver] }, { [sol]: [] }, [{ id: bag.id, to: sol, quantity: 1 }]);
  const w = new World({ [uuid(bram)]: { items: [bag, quiver] }, [uuid(sol)]: { items: [] } });
  w.run(intent, { start: true });
  assert.deepEqual([w.actors.get(uuid(bram)).items.length, w.actors.get(uuid(sol)).items.length], [0, 2]);
});

test("whoever gives a thing away goes on knowing it, listed or not", () => {
  const rope = cut("Rope", { flag: shared([sol]) });                       // dragged onto Bram's sheet: he only knows it by carrying it
  const p = plan({ id: bram, uuid: uuid(bram), items: [rope] }, { [mira]: [] }, [{ id: rope.id, to: mira, quantity: 1 }], { knownBy: [mira] });
  assert.deepEqual(Object.keys(p.create[0].flag.knownBy).sort(), [bram, mira, sol].sort());
});

test("the updates: an absolute number, its stamp, and the freeze on what was joined or left behind", () => {
  assert.deepEqual(stackData({ id: "a", was: 5, quantity: 2 }, REQ), { _id: "a", "system.quantity": 2, "flags.pentaryn-stash.stamp": REQ, "flags.ddbimporter.ignoreItemImport": true });
  assert.equal(stackData({ id: "a", quantity: 2, since: NOW }, REQ)["flags.pentaryn-stash.since"], NOW);
  assert.deepEqual(coinData({ doc: "x", set: { gp: 0, sp: 4 } }, REQ), { "flags.pentaryn-stash.stamp": REQ, "system.currency.gp": 0, "system.currency.sp": 4 });
});

test("property: 3,000 loots with somebody meddling between the writes — never a unit too many, none lost but what they destroyed", () => {
  const rnd = seededRandom("meddling");
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const heroes = [bram, dell, sol];
  let meddled = 0;
  for (let n = 0; n < 3000; n++) {
    const items = Array.from({ length: int(1, 4) }, (_, i) => ({ ...potions(int(1, 6), null), id: `src${i}`, name: `P${int(0, 1)}` })).map(i => ({ ...i, sig: i.name }));
    const own = Object.fromEntries(heroes.map(h => [h, rnd() < 0.5 ? [{ ...potions(int(1, 3), null), id: `own${h}`, name: "P0", sig: "P0" }] : []]));
    const gp = int(0, 9);
    const gives = items.flatMap(i => {
      const first = int(0, i.quantity), [a, b] = [heroes[int(0, 2)], heroes[int(0, 2)]];
      const rows = a === b ? [{ id: i.id, to: a, quantity: i.quantity }] : [{ id: i.id, to: a, quantity: first }, { id: i.id, to: b, quantity: i.quantity - first }];
      return rows.filter(r => r.quantity && rnd() < 0.9);
    });
    const intent = plan({ uuid: "Pile", items }, own, gives, { how: "private", coins: gp ? [{ doc: uuid(sol), side: "in", have: {}, coins: { gp } }, { doc: "Pile", side: "out", have: { gp }, coins: { gp } }] : [] });
    const w = new World({ Pile: { items, coins: { gp } }, ...Object.fromEntries(heroes.map(h => [uuid(h), { items: own[h] }])) });
    const units = () => Object.values(w.count()).reduce((a, b) => a + b, 0);
    const start = units();
    let destroyed = 0, coinsGone = 0;
    const meddle = () => {
      meddled++;
      const before = units(), coins = w.coins();
      const pile = w.actors.get("Pile");
      const at = int(0, 3);
      if (at === 0 && pile.items.length) pile.items.splice(int(0, pile.items.length - 1), 1);
      else if (at === 1 && pile.items.length && pile.items[0].quantity > 1) pile.items[0].quantity--;
      else if (at === 2) w.actors.delete(uuid(heroes[int(0, 2)]));
      else pile.coins.gp = Math.max(0, (pile.coins.gp ?? 0) - 1);
      destroyed += before - units();
      coinsGone += coins - w.coins();
    };
    if (rnd() < 0.5) meddle();
    for (let i = 0; i < 40; i++) {                                         // one writer that looks again before each round trip
      const { action, steps } = w.steps(intent, { start: true });
      if (action !== "finish") break;
      steps[0]();
      if (rnd() < 0.15) meddle();
      assert.ok(i < 39, `run ${n} never ends`);
    }
    assert.ok(units() <= start && units() >= start - destroyed, `run ${n}: ${start} - ${destroyed} → ${units()}`);
    assert.ok(w.coins() <= gp && w.coins() >= gp - coinsGone, `run ${n}: ${gp} - ${coinsGone} coins → ${w.coins()}`);
  }
  assert.ok(meddled > 1000);
});

test("property: 5,000 random loots, two tabs in any order, cut off anywhere, finished at login — every unit in one place", () => {
  const rnd = seededRandom("two tabs");
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const heroes = [bram, dell, mira, sol];
  const met = { create: 0, raise: 0, left: 0, undo: 0, oldPurse: 0 };
  for (let n = 0; n < 5000; n++) {
    const lists = [null, shared(heroes)];
    const pileItems = Array.from({ length: int(1, 6) }, (_, i) => {
      const bag = i > 0 && rnd() < 0.3 ? "Thing00000000000" : null;
      return cut(`Thing ${i}`, { type: i === 0 ? "container" : "consumable", subtype: i === 0 ? "" : ["potion", "scroll", "trinket"][int(0, 2)], quantity: i === 0 ? 1 : int(1, 9), weight: [0, 0.5, 3, 12][int(0, 3)], container: bag });
    }).map((x, i) => ({ ...x, id: `Thing${String(i).padStart(11, "0")}` }));
    const have = Object.fromEntries(heroes.map(h => [h, pileItems.filter(() => rnd() < 0.3).filter(i => i.type !== "container")
      .map(i => ({ ...i, id: `own${i.id}`, container: null, quantity: int(1, 4), flag: cut("x", { flag: lists[int(0, 1)] }).flag }))]));
    const members = heroes.map((h, i) => member(["bram", "dell", "mira", "sol"][i], { items: have[h], tokens: [token(i, 0)], load: { carried: int(0, 100), limit: 120 } }));
    const purse = n % 2 ? { ...cut("Party Purse", { type: "container", flag: { ...shared(heroes), purse: true } }), coins: { gp: 5 } } : null;
    if (purse) have[sol].push(purse);
    const world = new World({ Pile: { items: pileItems, coins: { gp: int(0, 50) } }, ...Object.fromEntries(heroes.map(h => [uuid(h), { items: have[h] }])) });
    const start = { units: world.count(), gp: world.coins() };
    const pileGp = world.actors.get("Pile").coins.gp;

    const seen = { uuid: "Pile", name: "Pile", isPile: true, near: true, items: pileItems, coins: { gp: pileGp } };
    const may = checkLoot(party({ members, walls: [] }), { actor: sol, mode: "share" }, { sender: { id: IDS.uSol, isGM: false }, pile: seen });
    assert.equal(may.ok, true);
    const split = shareTheLoad({ random: seededRandom(`r${n}`), looter: sol, coins: may.coins,
      members: members.map(m => ({ id: m.id, ...m.load })),
      items: may.items.map(id => pileItems.find(i => i.id === id)).map(i => ({ id: i.id, name: i.name, quantity: i.quantity, kind: kindOf(i),
        weight: i.type === "container" ? totalWeight(i, pileItems) : i.weight, whole: i.type === "container" })) });
    const intent = planMove({ requestId: `request${n}000`, kind: "loot", by: IDS.uSol, now: NOW, how: "shared", knownBy: may.inReach,
      from: { uuid: "Pile", items: pileItems }, to: Object.fromEntries(heroes.map(h => [h, { uuid: uuid(h), items: have[h] }])), gives: split.gives,
      newPurse: pileGp && !purse ? { to: sol, coins: split.coins[sol] } : null,
      coins: [...(pileGp && purse ? [{ doc: `${uuid(sol)}.Item.${purse.id}`, side: "in", have: purse.coins, coins: split.coins[sol] }] : []), { doc: "Pile", side: "out", have: { gp: pileGp }, coins: may.coins }] });

    // two tabs, each planning from the world as it finds it, their round trips interleaved, both cut off at random
    const queues = [world.steps(intent, { start: true }).steps];
    let left = int(0, 30);
    let second = rnd() < 0.7;
    while (left-- > 0) {
      if (second && rnd() < 0.3) { queues.push(world.steps(intent, { start: true }).steps); second = false; }
      const q = queues.filter(x => x.length);
      if (!q.length) break;
      q[int(0, q.length - 1)].shift()();
    }
    if (world.run(intent) === "undo") met.undo++;
    met.create += intent.create.length;
    met.raise += intent.raise.length;
    met.left += split.left.length;
    met.oldPurse += pileGp && purse ? 1 : 0;

    assert.deepEqual(world.count(), start.units, `run ${n}`);
    assert.equal(world.coins(), start.gp, `run ${n} coins`);
    assert.ok(["done", "undo"].includes(decideIntent(intent, world.seen).action), `run ${n}`);
    for (const a of world.actors.values()) {
      assert.equal(new Set(a.items.map(i => i.id)).size, a.items.length);
      for (const i of a.items) if (i.container) assert.ok(a.items.some(b => b.id === i.container), `run ${n}: ${i.name} lost its bag`);
    }
  }
  for (const [what, times] of Object.entries(met)) assert.ok(times > 100, `the piles never made a ${what}`);
});
