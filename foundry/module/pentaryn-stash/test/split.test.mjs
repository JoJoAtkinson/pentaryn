// Share the load (plan 2.3): a fixture row per rule, then random piles.
import { test } from "node:test";
import assert from "node:assert/strict";
import { drawWeight, seededRandom, shareTheLoad } from "../stash-core.mjs";

const who = (id, room, counts = {}) => ({ id, carried: 100 - room, limit: 100, counts });
const thing = (id, weight, quantity = 1, kind = "gear", over = {}) => ({ id, name: id, weight, quantity, kind, ...over });
const run = (items, members, over = {}) => shareTheLoad({ items, members, looter: members[0].id, random: seededRandom("s"), ...over });
const got = (r, id) => Object.fromEntries(r.gives.filter(g => g.to === id).map(g => [g.id, g.quantity]));

test("coins: all of them to the looter, for the party purse; none, and nobody is named", () => {
  const three = [who("a", 10), who("b", 10), who("c", 10)];
  assert.deepEqual(run([], three, { looter: "b", coins: { gp: 10, sp: 2, cp: 9 } }).coins, { b: { gp: 10, sp: 2, cp: 9 } });
  assert.deepEqual([run([], three).coins, run([], three, { coins: { gp: 0 } }).coins], [{}, {}]);
});

test("coins go first and weigh on the looter: 300 gp fill six pounds of their room", () => {
  const armor = over => run([thing("armor", 45)], [who("a", 50), who("b", 44)], { coins: { gp: 300 }, ...over });
  assert.deepEqual(armor().left, [{ id: "armor", name: "armor", quantity: 1 }], "44 lb free on both after the coins");
  assert.deepEqual(armor().carried, { a: 56, b: 56 });
  assert.deepEqual(armor({ coinsPerLb: 0 }).gives, [{ id: "armor", to: "a", quantity: 1 }]);
});

test("heavy: heaviest first, each to whoever has the most room", () => {
  const r = run([thing("shield", 6), thing("plate", 65), thing("chain", 55)], [who("weak", 26), who("strong", 90), who("mid", 60)]);
  assert.deepEqual(got(r, "strong"), { plate: 1 });
  assert.deepEqual(got(r, "mid"), { chain: 1 });
  assert.deepEqual(got(r, "weak"), { shield: 1 }, "strong has 25 left after the plate, weak 26");
});

test("heavy: a stack that fits nobody whole is divided; what fits nobody stays and is named", () => {
  const r = run([thing("spikes", 5, 10)], [who("a", 22), who("b", 17)]);
  assert.deepEqual(r.gives, [{ id: "spikes", to: "a", quantity: 4 }, { id: "spikes", to: "b", quantity: 3 }]);
  assert.deepEqual(r.left, [{ id: "spikes", name: "spikes", quantity: 3 }]);
  const bag = run([thing("bag", 30, 1, "container", { whole: true })], [who("a", 22), who("b", 17)]);
  assert.deepEqual(bag.left, [{ id: "bag", name: "bag", quantity: 1 }]);
});

test("the line is lightWeight, and a stack counts by its total", () => {
  // the two-pound thing is light and leans to b; a hair more goes to the roomiest
  const members = [who("a", 90), who("b", 20, { gear: 5 })];
  const share = weight => {
    const random = seededRandom("line");
    let b = 0;
    for (let i = 0; i < 700; i++) b += shareTheLoad({ items: [thing("x", weight)], members, looter: "a", random }).gives[0].to === "b";
    return b / 700;
  };
  assert.ok(Math.abs(share(2) - 6 / 7) < 0.05);
  assert.equal(share(2.1), 0);
  assert.deepEqual(got(run([thing("arrows", 0.05, 41)], members), "a"), { arrows: 41 }, "41 arrows are 2.05 lb: heavy, together");
  assert.equal(run([thing("arrows", 0.05, 40)], members).gives.length, 1, "40 are 2 lb: one draw, not forty");
  assert.deepEqual(got(run([thing("x", 3)], members, { lightWeight: 0 }), "a"), { x: 1 });
});

test("light odds: 1 + what you carry of the kind, at most 5 counted", () => {
  for (const [n, want] of [[undefined, 1], [0, 1], [1, 2], [3, 4], [5, 6], [6, 6], [400, 6]]) assert.equal(drawWeight(n), want, String(n));
  // 10,000 seeded draws: 3 scrolls against 1 is 4 to 2; none against a hoard still 1 to 6
  const odds = (a, b) => {
    const members = [who("a", 1e6, { scroll: a }), who("b", 1e6, { scroll: b })].map(m => ({ ...m, limit: 1e7 }));
    const r = shareTheLoad({ items: [thing("scrolls", 0, 10000, "scroll")], members, looter: "a", random: seededRandom(`${a}-${b}`) });
    return got(r, "a").scrolls / 10000;
  };
  assert.ok(Math.abs(odds(3, 1) - 4 / 6) < 0.02);
  assert.ok(Math.abs(odds(0, 500) - 1 / 7) < 0.02);
  assert.ok(Math.abs(odds(0, 0) - 1 / 2) < 0.02);
});

test("light: the count is taken once — one pile does not run away to one person", () => {
  const members = [who("a", 90), who("b", 90)];
  const random = seededRandom("fair");
  let a = 0;
  for (let i = 0; i < 400; i++) a += got(shareTheLoad({ items: [thing("p", 0.5, 10, "potion")], members, looter: "a", random }), "a").p ?? 0;
  assert.ok(Math.abs(a / 4000 - 0.5) < 0.03);
});

test("light: potions and scrolls singly, someone full is passed over, weightless things always fit", () => {
  const r = run([thing("p", 0.5, 6, "potion")], [who("a", 1), who("b", 1)]);
  assert.equal(r.gives.reduce((n, g) => n + g.quantity, 0), 4);
  assert.deepEqual(r.left, [{ id: "p", name: "p", quantity: 2 }]);
  assert.deepEqual(run([thing("dagger", 1, 1, "light weapon")], [who("full", 0.5, { "light weapon": 5 }), who("b", 9)]).gives, [{ id: "dagger", to: "b", quantity: 1 }]);
  assert.equal(run([thing("gem", 0, 1, "gem")], [who("over", -20)]).left.length, 0);
});

test("no limit known: takes anything", () => {
  assert.deepEqual(run([thing("anvil", 500)], [{ id: "a", carried: 0, limit: null }, who("b", 90)]).gives, [{ id: "anvil", to: "a", quantity: 1 }]);
});

test("property: 5,000 random piles and parties — every unit in one place, nobody pushed over, same seed same split", () => {
  const rnd = seededRandom("piles");
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const kinds = ["potion", "scroll", "gem", "weapon", "gear", "container", "light weapon", "unidentified"];
  const weights = [0, 0.002, 0.05, 0.5, 1, 2, 2.5, 6, 20, 65];
  for (let n = 0; n < 5000; n++) {
    const items = Array.from({ length: int(0, 9) }, (_, i) => {
      const kind = kinds[int(0, kinds.length - 1)];
      const whole = kind === "container";
      return thing(`i${i}`, weights[int(0, weights.length - 1)], whole ? 1 : int(1, 25), kind, { whole });
    });
    const members = Array.from({ length: int(1, 5) }, (_, i) => ({ id: `m${i}`, carried: int(0, 160), limit: rnd() < 0.05 ? null : int(40, 150),
      counts: { potion: int(0, 8), scroll: int(0, 3), gem: int(0, 20) } }));
    const looter = members[int(0, members.length - 1)].id;
    const coins = { gp: int(0, 500), cp: int(0, 40) };
    const go = () => shareTheLoad({ items, coins, members, looter, random: seededRandom(`n${n}`) });
    const r = go();
    assert.deepEqual(r, go());
    for (const i of items) {
      const out = r.gives.filter(g => g.id === i.id);
      const stays = r.left.find(l => l.id === i.id)?.quantity ?? 0;
      assert.equal(out.reduce((s, g) => s + g.quantity, 0) + stays, i.quantity, `run ${n} ${i.id}`);
      assert.ok(out.every(g => g.quantity > 0) && new Set(out.map(g => g.to)).size === out.length);
      if (i.whole) assert.ok(out.length <= 1);
    }
    for (const d of ["gp", "cp"]) assert.equal(Object.values(r.coins).reduce((s, c) => s + (c[d] ?? 0), 0), coins[d]);
    for (const m of members) {
      const mine = r.gives.filter(g => g.to === m.id);
      const load = mine.reduce((s, g) => s + g.quantity * items.find(i => i.id === g.id).weight, 0);
      const before = m.carried + Object.values(r.coins[m.id] ?? {}).reduce((a, b) => a + b, 0) / 50;
      assert.ok(Math.abs(r.carried[m.id] - before - load) < 0.01);
      if (m.limit !== null && load > 0) assert.ok(before + load <= m.limit + 0.001, `run ${n} ${m.id} over`);
    }
  }
});
