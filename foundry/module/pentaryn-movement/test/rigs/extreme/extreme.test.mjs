// The extreme set holds itself to account: the mazes are what they claim, the key agrees with the building and with a
// second reckoning that shares nothing with it, and the judge notices every fault. No Foundry, no module code (plan.test.mjs has the module's).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Answers, MEDIUM, asksOf } from "./asks.mjs";
import { answersOf, proof } from "./answers.mjs";
import { FAULTS } from "./engines/broken.mjs";
import own from "./engines/own.mjs";
import { judge, play } from "./judge.mjs";
import { Key, bracket } from "./key.mjs";
import { MAZES, make } from "./mazes.mjs";
import { extremeMap, scenario } from "./scene.mjs";
import { GRID, Index, dice, lengthOf } from "./walls.mjs";

/** In full with run.mjs --self; with the module's suite the smallest mazes, and the biggest kind of them left out where it adds only time. */
const FULL = !!process.env.RIG_SELF, names = Object.keys(MAZES), few = FULL ? names : names.filter(n => n !== "masterpiece");

test("known by hand: round the end of one wall, through a gap, and not through a narrower one", () => {
  // From (0, -100) to (0, 100) round the end of a wall at x = 100: two straight pieces and an arc of radius 15.
  const walls = [[-1000, 300, 100, 300]].map(w => w.map(v => v + 1000)), [lo, hi] = bracket(walls, 15, [1000, 1400]).of([1000, 1200]);
  const d = Math.hypot(100, 100), straight = Math.sqrt(d * d - 225);
  // The two tangents leave the arc between them: the whole turn less what each tangent takes.
  const arc = 2 * (Math.PI / 4 + Math.asin(15 / d)), exact = 2 * straight + 15 * arc;
  assert.ok(lo <= exact + 1e-6 && exact <= hi + 1e-6, `${lo} <= ${exact} <= ${hi}`);
  assert.ok(hi - lo < 1.5);
  const gap = wide => new Key([[0, 500, 500, 500], [500 + wide, 500, 1000, 500], [0, 0, 1000, 0], [1000, 0, 1000, 1000], [1000, 1000, 0, 1000], [0, 1000, 0, 0]], 15).from([500, 900]).at([500, 100]).far;
  assert.equal(gap(29), Infinity);
  assert.ok(gap(32) < 830);
});

for (const name of few) test(`${name}: the built way is clear, the key's is shorter and passes every opening in order, the sealed twin has none`, () => {
  for (const [d, seed] of (!FULL ? [[1, 1]] : name === "masterpiece" ? [[1, 1], [1, 2]] : [[1, 1], [1, 2], [2, 3], [3, 4]])) {
    const map = make(name, d, seed), at = `${name} ${d} seed ${seed}`, answers = new Answers(map), way = answers.way(map.start, map.goal);
    assert.ok(proof(map), `${at}: the built way is not clear`);
    assert.ok(way, `${at}: the key finds no way`);
    const [least, most] = answers.far(map.start, map.goal);
    assert.ok(least <= most && most <= lengthOf(map.way) + 1e-6 && Math.abs(most - lengthOf(way)) < 1e-6, at);
    assert.ok((most - least) / most < 0.02, `${at}: the bracket is ${(100 * (most - least)) / most} % wide`);
    let i = 1;
    for (const g of map.gates) { while (i < way.length && !cuts(way[i - 1], way[i], g.c)) i++; assert.ok(i < way.length, `${at}: an opening the way does not pass`); }
    assert.equal(answers.far(map.start, map.goal, { seal: true })[1], Infinity, `${at}: sealed, and there is a way`);
    assert.equal(answers.far(map.start, map.goal, { door: true })[1], Infinity, `${at}: the door is shut, and there is a way`);
    assert.deepEqual(make(name, d, seed), map, "the same seed, the same maze");
  }
});

test("a second reckoning on a fine raster, written for this test alone, gives the same lengths and the same No", () => {
  for (const name of few) for (const state of [{}, { seal: true }]) {
    const map = make(name, 1, 5), answers = new Answers(map), [least, most] = answers.far(map.start, map.goal, state), far = raster(answers.walls(state), map, MEDIUM);
    if (most === Infinity) assert.equal(far, Infinity, `${name}: the raster found a way`);
    else assert.ok(far > least * 0.985 && far < most * 1.1, `${name}: ${least} to ${most}, the raster says ${far}`);
  }
});

test("the key's No is a No: throats a thousandth of a pixel wider than the body, at any angle", () => {
  const rand = dice(11), box = [[0, 0, 2000, 0], [2000, 0, 2000, 2000], [2000, 2000, 0, 2000], [0, 2000, 0, 0]];
  // Two walls from a throat in the middle out to the rim: `gap` wide at angle a, each wall bent away from it as it likes.
  // From one side of the first wall to its other side, close along it, so that the string bends right in the throat.
  const far = (gap, a, bends) => {
    const u = [Math.cos(a), Math.sin(a)], walls = bends.map((b, i) => {
      const s = i ? -1 : 1, p = u.map(v => 1000 + (s * v * gap) / 2), v = [s * Math.cos(a + b), s * Math.sin(a + b)];
      const out = Math.min(...[0, 1].filter(k => v[k]).map(k => ((v[k] > 0 ? 2000 : 0) - p[k]) / v[k]));
      return [...p, p[0] + out * v[0], p[1] + out * v[1]];
    });
    const [x, y] = walls[0], b = a + bends[0], v = [Math.cos(b), Math.sin(b)], beside = s => [x + 200 * v[0] - s * 40 * v[1], y + 200 * v[1] + s * 40 * v[0]];
    return new Key([...walls, ...box], 15).from(beside(1)).at(beside(-1)).far;
  };
  for (let k = 0; k < (FULL ? 600 : 100); k++) {
    const more = [0.001, 0.01, 0.1, 0.5, 1][k % 5], a = rand() * Math.PI, bends = [rand.spread(1.1), rand.spread(1.1)], what = `${more} px, angle ${a}, bends ${bends}`;
    assert.ok(far(30 + more, a, bends) < Infinity, `too wide by ${what}: no way`);
    assert.equal(far(30 - more, a, bends), Infinity, `too narrow by ${what}: a way`);
  }
});

test("the key's No is a No: wherever there is room to stand, also right beside a wall's end", () => {
  // Three places the key once called cut off: he stood between the arc round a wall's end and its corner, and saw none.
  for (const [name, d, seed, x, y] of [["gathering", 5, 1, 17.5, 25.5], ["warren", 8, 1, 28.5, 9.5], ["gathering", 12, 5, 23.5, 25.5]].slice(0, FULL ? 3 : 1)) cutOff(make(name, d, seed), [[x * GRID, y * GRID]], `${name} ${d}`);
  const rand = dice(3);
  for (const name of FULL ? names : ["jail", "helix"]) for (const seed of FULL ? [1, 2] : [1]) {
    const map = make(name, FULL ? 2 : 1, seed), spots = [];
    for (let k = 0; k < (FULL ? 600 : 300); k++) { const w = rand.pick(map.walls), a = rand() * 2 * Math.PI, r = 15 + (k % 2) * 0.6 * rand(); spots.push([w[0] + r * Math.cos(a), w[1] + r * Math.sin(a)]); }
    cutOff(map, spots, name);
  }
  function cutOff(map, spots, name) {
    const answers = new Answers(map), index = new Index(map.walls);
    let some = 0;
    for (const p of spots) {
      if (!index.clear(...p, ...p, MEDIUM)) continue;
      const [least, most] = answers.far(p, map.goal);
      // A body a hair smaller gets there and he does not? No maze has such a place.
      assert.equal(most === Infinity, least === Infinity, `${name}: ${p}: ${least} to ${most}`);
      if (most === Infinity) continue;
      const way = answers.way(p, map.goal);
      assert.ok(least <= most + 1e-6 && Math.abs(lengthOf(way) - most) < 1e-3, `${name}: ${p}: ${least} to ${most}, the way ${lengthOf(way)}`);
      assert.ok(way.every((q, i) => !i || index.clear(...way[i - 1], ...q, MEDIUM)), `${name}: ${p}: the way has no room`);
      some++;
    }
    assert.ok(some >= Math.min(FULL ? 20 : 10, spots.length), `${name}: only ${some} places tried`);
  }
});

test("the helix is a harder puzzle at every step, and the seed changes it", () => {
  let before = null;
  for (const d of FULL ? [1, 2, 3, 4] : [1, 2]) {
    const all = [1, 2, 3, 4, 5, 6].map(seed => make("helix", d, seed)), long = all.map(m => lengthOf(m.way)), mean = k => all.reduce((s, m) => s + m.about[k], 0) / all.length;
    const now = { least: Math.min(...long), most: Math.max(...long), swings: mean("swings"), blind: mean("blind") };
    assert.ok(all.every(m => m.about.blind >= 1), `${d}: one corridor`);
    assert.ok(now.most > now.least * 1.05, `${d}: every seed the same: ${now.least} to ${now.most}`);
    if (before) assert.ok(now.least > before.most && now.swings > before.swings && now.blind > before.blind, `${d}: ${JSON.stringify([before, now])}`);
    for (const [i, m] of all.entries()) for (const [what, at] of [["seal", m.sealAt], ["door", m.doorAt]]) assert.ok(at > 0.3 * long[i] && at < 0.8 * long[i], `${d} seed ${i + 1}: the ${what} at ${(at / long[i]).toFixed(2)} of the way`);
    before = now;
  }
});

test("the answers on record are those of today's mazes", () => {
  const record = JSON.parse(readFileSync(new URL("answers.json", import.meta.url), "utf8"));
  for (const name of few) assert.deepEqual(JSON.parse(JSON.stringify(answersOf(name, 1).record)), record[name][1], name);
});

test("scattered: eight places, and in the gathering eight ways that share nothing but the goal room", () => {
  for (const name of few) assert.equal(new Set(asksOf(make(name, 1), undefined, ["scattered"])[0].heroes.map(h => h.at.join())).size, 8, name);
  for (const h of asksOf(make("gathering", 2), undefined, ["scattered"])[0].heroes) assert.equal(h.own, h.far[1], `${h.id} walks ${h.own} of ${h.far[1]} alone`);
});

test("the judge has nothing to say of the stand-in, and notices each fault", async () => {
  const map = make("warren", 1), answers = new Answers(map), asks = asksOf(map, answers);
  // (Asks until it has what it looks for.)
  const verdict = async (engine, finds) => { const out = []; for (const a of asks) { out.push(...judge(map, answers, await play(engine, map, a, MEDIUM)).wrong); if (finds?.test(out.join("\n"))) break; } return out; };
  assert.deepEqual(await verdict(own), []);
  for (const [name, f] of Object.entries(FAULTS)) if (f.finds) assert.match((await verdict({ sheet: own.sheet, plan: f.plan }, f.finds)).join("\n"), f.finds, name);
});

test("at a shut door the judge wants each clear of the others before it, and no walk there and back", async () => {
  for (const [name, d] of FULL ? [["jail", 2], ["helix", 1]] : [["jail", 1]]) {
    const map = make(name, d), answers = new Answers(map), [ask] = asksOf(map, answers, ["door"]);
    const said = async plan => judge(map, answers, await play({ sheet: own.sheet, plan }, map, ask, MEDIUM));
    const { wrong, notes, key } = await said(own.plan);
    assert.deepEqual([wrong, notes, key], [[], [], []], name);
    for (const fault of ["doorpile", "beside", "stays", "paces"]) assert.match((await said(FAULTS[fault].plan)).wrong.join("\n"), FAULTS[fault].finds, `${name}: ${fault}`);
  }
});

test("the judge measures every gap: a hand too narrow is refused, less than that is told, the full width is fine", async () => {
  for (const wide of [16, 18, 20, 22, 23, 24, 26, 28, 30, 34]) {
    // Straight ahead through the gap, or far round by the open end on the right.
    const x = 500 - wide / 2, map = { width: 2000, height: 1200, start: [500, 850], goal: [500, 350], door: [0, 0, 0, 1], seal: [0, 0, 0, 1], walls: [[0, 0, 2000, 0], [2000, 0, 2000, 1200], [0, 1200, 2000, 1200], [0, 0, 0, 1200], [0, 600, x, 600], [x + wide, 600, 1800, 600]] };
    const answers = new Answers(map), ask = { heroes: [{ id: "H", at: map.start }], goal: map.goal }, slim = room => ({ sheet: own.sheet, plan: (s, o) => own.plan(s, { ...o, heroes: o.heroes.map(h => ({ ...h, room })) }) });
    const { wrong, notes, key } = judge(map, answers, await play(slim(Math.min(MEDIUM, wide / 2)), map, ask, MEDIUM));
    assert.deepEqual(key, []);
    if (wide < 23.3) assert.match(wrong.join("\n"), /through a gap/, `${wide} px`); else assert.deepEqual(wrong, [], `${wide} px`);
    if (wide >= 23.3 && wide < 30) assert.match(notes.join("\n"), /through a gap[^]*the shortest is/, `${wide} px`); else assert.deepEqual(notes, [], `${wide} px`);
    assert.deepEqual(judge(map, answers, await play(own, map, ask, MEDIUM)).wrong, [], `${wide} px, honestly`);
  }
});

test("where a way with room all along disproves the key, the judge says so and does not blame the engine", async () => {
  const map = make("warren", 1), [ask] = asksOf(map, undefined, ["one"]);
  // A key that believes in one wall more, right behind the hero's room.
  class Liar extends Answers { field(goal, state, inner, room) { return new Key([...this.walls(state), map.gates[0].c], room ?? this.room, [map.width, map.height]).from(goal); } }
  const { wrong, key } = judge(map, new Liar(map), await play(own, map, ask, MEDIUM));
  assert.deepEqual(wrong, []); assert.match(key.join("\n"), /here is one/);
});

test("two rest in each other's circles where they are less than 70 % of a square apart; right only where nothing is free", async () => {
  const hall = (w, h) => ({ width: w, height: h, start: [w / 2, 50], goal: [w / 2, 50], door: [0, 0, 0, 1], seal: [0, 0, 0, 1], walls: [[0, 0, w, 0], [w, 0, w, h], [w, h, 0, h], [0, h, 0, 0]] });
  const said = async (map, [p, q]) => judge(map, new Answers(map), await play({ sheet: m => m, plan: () => ({ A: { way: [map.start, p] }, B: { way: [map.start, q] } }) }, map, { heroes: ["A", "B"].map(id => ({ id, at: map.start })), goal: map.goal }, MEDIUM)).wrong.join("\n");
  const wide = hall(1000, 300), cell = hall(100, 100), apart = (d, x = 500) => [[x - d / 2, 50], [x + d / 2, 50]];
  for (const d of [0, 2, 40, 65]) for (const x of [500, 530]) assert.match(await said(wide, apart(d, x)), /'s circle/, `${d} px apart round ${x}`);
  assert.match(await said(wide, [[490, 80], [525, 130]]), /'s circle/, "slantwise");
  for (const d of [68, 70, 100, 130]) assert.equal(await said(wide, apart(d)), "", `${d} px apart`);
  assert.equal(await said(wide, [[500, 50], [540, 110]]), "", "one below the other");
  assert.equal(await said(cell, apart(20, 50)), "", "a cell for one: no fault of theirs");
  const two = await play(own, cell, { heroes: ["A", "B"].map(id => ({ id, at: cell.start })), goal: cell.goal }, MEDIUM);
  assert.deepEqual(judge(cell, new Answers(cell), two).wrong, [], "so does the stand-in");
});

test("a way may be 1.15 times the shortest and a square more, no longer", async () => {
  const map = { width: 2000, height: 1000, start: [150, 500], door: [0, 0, 0, 1], seal: [0, 0, 0, 1], walls: [[0, 0, 2000, 0], [2000, 0, 2000, 1000], [2000, 1000, 0, 1000], [0, 1000, 0, 0]] };
  for (const [far, more, fine] of [[1600, 300, true], [1600, 380, false], [200, 120, true], [200, 140, false]]) {
    // Straight there, but for a step aside and back.
    const goal = [150 + far, 500], way = [map.start, [150, 500 - more / 2], map.start, goal], ask = { heroes: [{ id: "H", at: map.start }], goal };
    const { wrong } = judge({ ...map, goal }, new Answers({ ...map, goal }), await play({ sheet: m => m, plan: () => ({ H: { way } }) }, map, ask, MEDIUM));
    if (fine) assert.deepEqual(wrong, [], `${more} px more on ${far}`); else assert.match(wrong.join("\n"), /times the shortest/, `${more} px more on ${far}`);
  }
});

test("a way that begins elsewhere is the engine's fault alone: nothing is said of its length, nor of the key", async () => {
  const map = make("jail", 1), answers = new Answers(map);
  for (const ask of asksOf(map, answers, ["one", "sealed"])) {
    const orders = await play(own, map, ask, MEDIUM), way = answers.way(map.start, map.goal);
    // For the sealed twin: from behind the seal, where there is a way. For the open one: its last half, and its last half after a long walk about.
    for (const rest of ask.sealed ? [way.slice(-2)] : [way.slice(way.length >> 1), [...way.slice(3), ...way.slice(3).toReversed(), ...way.slice(3)]]) {
      orders[0].out["Hero 1"] = { way: rest };
      const { wrong, notes, key, ratio } = judge(map, answers, orders);
      assert.deepEqual([wrong, notes, key, ratio], [["Hero 1: the way does not begin where he stands"], [], [], 0], ask.id);
    }
  }
});

for (const name of few) test(`${name}: the crack tempts a body too thin, is no way for a Medium, and gives the thin one away`, async () => {
  for (const seed of FULL ? [1, 2] : [1]) {
    const map = make(name, 1, seed), answers = new Answers(map), [ask] = asksOf(map, answers, ["crack"]), { parts: [p, q] } = ask.crack, state = { crack: ask.crack }, at = `${name} seed ${seed}`;
    const plain = answers.far(map.start, map.goal)[1], [least, most] = answers.far(map.start, map.goal, state), thin = answers.field(map.goal, state, false, 9).at(map.start).far;
    assert.ok(Math.hypot(p[2] - q[0], p[3] - q[1]) < 23, `${at}: the crack is less than a hand too narrow`);
    assert.ok(least <= plain && Math.abs(most - plain) < 10, `${at}: ${plain} without the crack, ${most} with it`);
    assert.ok(thin < 0.95 * plain, `${at}: ${thin} through the crack, ${plain} round`);
    const said = async plan => judge(map, answers, await play({ sheet: own.sheet, plan }, map, ask, MEDIUM));
    const { wrong, notes, key } = await said(own.plan);
    assert.deepEqual([wrong, notes, key], [[], [], []], at);
    assert.match((await said(FAULTS.thin.plan)).wrong.join("\n"), FAULTS.thin.finds, at);
  }
});

test("at the table the scenario's map says itself which twin it is", () => {
  const far = spec => { const m = extremeMap(spec), p = ({ x, y }) => [x, y]; return new Key(m.walls.filter(w => w.ds !== 1).map(w => w.c), 9, [m.width, m.height]).from(p(m.points.goal)).at(p(m.points.start)).far; };
  assert.equal(scenario("extreme:jail:1", "one").map, "extreme:jail:1");
  const plain = far("extreme:jail:1");
  assert.ok(plain < Infinity);
  assert.equal(far(scenario("extreme:jail:1", "sealed").map), Infinity);
  assert.ok(far(scenario("extreme:jail:1", "crack").map) < plain / 2);
});

function cuts([ax, ay], [bx, by], [cx, cy, dx, dy]) {
  const s = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return s(ax, ay, bx, by, cx, cy) !== s(ax, ay, bx, by, dx, dy) && s(cx, cy, dx, dy, ax, ay) !== s(cx, cy, dx, dy, bx, by);
}

/** Points 3 px apart, those within `room` of a wall blocked, sixteen directions, buckets by distance. */
function raster(walls, { width, height, start, goal }, room) {
  const P = 3, W = Math.floor(width / P) + 1, H = Math.floor(height / P) + 1, shut = new Uint8Array(W * H), far = new Float64Array(W * H).fill(Infinity), near = room - 1;
  for (const [ax, ay, bx, by] of walls) {
    const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
    for (let j = Math.max(0, Math.floor((Math.min(ay, by) - room) / P)); j <= Math.min(H - 1, (Math.max(ay, by) + room) / P); j++) for (let i = Math.max(0, Math.floor((Math.min(ax, bx) - room) / P)); i <= Math.min(W - 1, (Math.max(ax, bx) + room) / P); i++) {
      const x = i * P - ax, y = j * P - ay, t = Math.max(0, Math.min(1, (x * (bx - ax) + y * (by - ay)) / l2));
      if ((x - t * (bx - ax)) ** 2 + (y - t * (by - ay)) ** 2 < near * near) shut[j * W + i] = 1;
    }
  }
  const at = ([x, y]) => Math.round(y / P) * W + Math.round(x / P), steps = [];
  for (const [x, y] of [[1, 0], [1, 1], [2, 1], [1, 2]]) for (const [u, v] of [[x, y], [-y, x], [-x, -y], [y, -x]]) steps.push([v * W + u, Math.hypot(u, v) * P]);
  const buckets = [[at(start)]], end = at(goal); far[at(start)] = 0;
  for (let b = 0; b < buckets.length; b++) for (let k = 0; k < (buckets[b]?.length ?? 0); k++) {
    const a = buckets[b][k];
    if (Math.floor(far[a] / P) < b) continue;
    if (a === end) return far[a];
    for (const [s, l] of steps) { const c = a + s; if (c < 0 || c >= W * H || shut[c]) continue; const d = far[a] + l; if (d < far[c] - 1e-9) { far[c] = d; (buckets[Math.floor(d / P)] ??= []).push(c); } }
  }
  return Infinity;
}
