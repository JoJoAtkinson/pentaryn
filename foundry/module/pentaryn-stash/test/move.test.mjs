// Moving things exactly once (plan 5): the plan, then the same plan cut off anywhere and run twice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canMerge, checkLoot, copyData, decideIntent, flagFor, kindOf, planMove, purseData, seededRandom, shareTheLoad, totalWeight } from "../stash-core.mjs";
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
  const table = [
    ["the same", potions(3, list), true],
    ["private", potions(3, null), false],
    ["another list", potions(3, shared([bram])), false],
    ["another group", potions(3, shared([bram, sol], NOW, { group: "gear" })), false],
    ["another weight", cut("Potion", { type: "consumable", subtype: "potion", weight: 1, flag: list }), false],
    ["in a bag", { ...potions(3, list), container: "Bag" }, false],
    ["in use", { ...potions(3, list), equipped: true }, false],
    ["D&D Beyond lists it", { ...potions(3, list), ddb: { id: "7", definitionId: null, action: false } }, false],
  ];
  for (const [label, target, want] of table) assert.equal(canMerge(target, moved, flag), want, label);
  const p = plan({ uuid: uuid(bram), items: [moved] }, { [sol]: [potions(3, list)] }, [{ id: moved.id, to: sol, quantity: 1 }], { knownBy: [sol] });
  assert.equal(p.create.length, 0);
  assert.deepEqual([p.raise[0].was, p.raise[0].quantity, p.raise[0].take], [3, 4, 1]);
});

test("L13e: looted shared potions do not mix with private ones", () => {
  const p = plan({ uuid: "Pile", items: [potions(2, null)] }, { [sol]: [potions(4, null)] }, [{ id: "Potion0000000000", to: sol, quantity: 2 }], { kind: "loot", knownBy: [sol, mira] });
  assert.equal(p.raise.length, 0);
  assert.deepEqual(p.create[0].flag, { since: NOW, shared: true, knownBy: { [sol]: true, [mira]: true } });
  const keep = plan({ uuid: "Pile", items: [potions(2, null)] }, { [sol]: [potions(4, null)] }, [{ id: "Potion0000000000", to: sol, quantity: 2 }], { kind: "loot", how: "private" });
  assert.deepEqual([keep.create.length, keep.raise[0].quantity], [0, 6]);
});

test("D&D Beyond: a marker for each thing that leaves whole, none for part of a stack, dropped when it comes back", () => {
  const ddb = id => ({ id, definitionId: 9 });
  const items = [cut("Bag", { type: "container", ddb: ddb(1), flag: shared([mira]) }), cut("Rope", { ddb: ddb(2), container: "Bag0000000000000" }), cut("Arrows", { quantity: 20, ddb: ddb(3), flag: shared([mira]) })];
  const from = { uuid: uuid(mira), items, ddb: true };
  const p = plan(from, { [sol]: [] }, [{ id: items[0].id, to: sol, quantity: 1 }, { id: items[2].id, to: sol, quantity: 5 }]);
  assert.deepEqual(p.mark.map(m => [m.actor, m.marker.id, m.marker.name]), [[uuid(mira), "1", "Bag"], [uuid(mira), "2", "Rope"]]);
  assert.equal(plan({ ...from, ddb: false }, { [sol]: [] }, [{ id: items[0].id, to: sol, quantity: 1 }]).mark.length, 0);
  const back = planMove({ requestId: REQ, kind: "claim", by: "u", now: NOW, how: "shared", from: { uuid: uuid(sol), items }, to: { [mira]: { uuid: uuid(mira), items: [], markers: ["2", "8"] } },
    gives: [{ id: items[0].id, to: mira, quantity: 1 }] });
  assert.deepEqual(back.unmark, [{ actor: uuid(mira), id: "2" }]);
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
  assert.deepEqual(w.actors.get(uuid(bram)).items.map(i => i.name), ["Rope"]);
  assert.deepEqual(w.actors.get(uuid(bram)).markers, {}, "it never left: no marker");
  assert.equal(w.actors.get(uuid(bram)).coins.gp, 3);
});

test("the item vanished before the move began: nothing happens", () => {
  const { w, intent } = claimWorld();
  w.actors.get(uuid(bram)).items = [];
  const only = { ...intent, coins: [] };
  assert.equal(decideIntent(only, w.seen, { start: true }).action, "undo");
});

test("property: 5,000 random loots, two tabs in any order, cut off anywhere, finished at login — every unit in one place", () => {
  const rnd = seededRandom("two tabs");
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const heroes = [bram, dell, mira, sol];
  const met = { create: 0, raise: 0, left: 0, undo: 0 };
  for (let n = 0; n < 5000; n++) {
    const lists = [null, shared(heroes)];
    const pileItems = Array.from({ length: int(1, 6) }, (_, i) => {
      const bag = i > 0 && rnd() < 0.3 ? "Thing00000000000" : null;
      return cut(`Thing ${i}`, { type: i === 0 ? "container" : "consumable", subtype: i === 0 ? "" : ["potion", "scroll", "trinket"][int(0, 2)], quantity: i === 0 ? 1 : int(1, 9), weight: [0, 0.5, 3, 12][int(0, 3)], container: bag });
    }).map((x, i) => ({ ...x, id: `Thing${String(i).padStart(11, "0")}` }));
    const have = Object.fromEntries(heroes.map(h => [h, pileItems.filter(() => rnd() < 0.3).filter(i => i.type !== "container")
      .map(i => ({ ...i, id: `own${i.id}`, container: null, quantity: int(1, 4), flag: cut("x", { flag: lists[int(0, 1)] }).flag }))]));
    const members = heroes.map((h, i) => member(["bram", "dell", "mira", "sol"][i], { items: have[h], tokens: [token(i, 0)], load: { carried: int(0, 100), limit: 120 } }));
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
      coins: [...Object.entries(split.coins).map(([id, coins]) => ({ doc: uuid(id), side: "in", have: {}, coins })), { doc: "Pile", side: "out", have: { gp: pileGp }, coins: may.coins }] });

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
