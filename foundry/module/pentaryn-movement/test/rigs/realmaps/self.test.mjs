/**
 * The real maps' answers, held to what is known without them: gaps of every width, ways whose length a formula gives,
 * random walls against a much finer picture of the same; the judge against engines with a fault; and, where the maps are
 * installed, the recorded answers worked out again. Needs no Foundry but for the last.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Answers } from "./answer.mjs";
import { MAPS, load, pick } from "./asks.mjs";
import { judge, play } from "./judge.mjs";
import { Ground } from "./solve.mjs";
import { planOf, tableMap } from "./sources.mjs";
import { CHOSEN } from "./chosen.mjs";
import own from "./engines/own.mjs";

/** In full with run.mjs --self (about a minute); a short part with the module's suite. */
const FULL = !!process.env.RIG_SELF;
const area = [0, 0, 10, 10], passes = (lines, w, a = [2, 5], b = [8, 5], more = {}) => { const g = new Ground({ lines, area, ...more }, w); return g.low(g.flood(a), b) < Infinity; };
const slit = (gap, turn = 0) => [[-5, -gap / 2], [5, gap / 2]].map(([far, end]) => { const c = Math.cos(turn), s = Math.sin(turn), p = y => [5 - s * y, 5 + c * y]; return [...p(far * 2), ...p(end)]; });

test("a gap lets through what is no wider, at any angle", () => {
  for (const gap of [0.2, 0.3, 0.8]) for (const turn of [0, 0.2, 0.5, 0.7]) {
    assert.ok(passes(slit(gap, turn), gap - 0.002), `${gap} at ${turn}`);
    assert.ok(!passes(slit(gap, turn), gap + 0.002), `${gap} at ${turn}, a hair wider`);
  }
  assert.ok(passes(slit(0.3), 0.3), "exactly its width");
  assert.ok(passes(slit(0.02), 0) && !passes(slit(0.02), 0.2), "a line slips through, a body does not");
});

test("a one-way wall holds one side only", () => {
  const wall = dir => ({ oneWay: [{ c: [5, 0, 5, 10], dir }] });
  assert.notEqual(passes([], 0.3, [2, 5], [8, 5], wall(1)), passes([], 0.3, [8, 5], [2, 5], wall(1)));
  assert.equal(passes([], 0.3, [2, 5], [8, 5], wall(1)), passes([], 0.3, [8, 5], [2, 5], wall(2)));
});

test("a one-way wall close to a wall's end: the body's middle cannot slip between the two, nor cross there", () => {
  // The ordinary wall comes up from below and ends `gap` short of a one-way wall that runs right across; round its end is the only way.
  const area = [0, 0, 6, 6], over = (gap, w, dir) => { const g = new Ground({ lines: [[3, 3 + gap, 3, 6]], oneWay: [{ c: [0, 3, 6, 3], dir }], area }, w); return g.low(g.flood([1, 5]), [5, 5]) < Infinity; };
  // (0.04 and a body 0.2 wide: as on PRISM, where the solver once let a body through.)
  for (const dir of [1, 2]) assert.ok(!over(0.04, 0.2, dir));
  for (const gap of [0.1, 0.15, 0.35]) for (const dir of [1, 2]) assert.equal([0.98, 1.02].map(k => over(gap, 2 * gap * k, dir)).join(), "true,false", `${gap} squares, direction ${dir}: out over it and back in is not to be had`);
  // A doorway a one-way wall lies across: open for a body that fits between the posts, however little is to spare.
  for (const w of [0.2, 0.3, 0.8]) for (const [k, open] of [[1.01, true], [0.99, false]]) {
    const g = new Ground({ lines: [[0, 3, 3 - w * k / 2, 3], [3 + w * k / 2, 3, 6, 3]], oneWay: [{ c: [3 - w * k / 2, 3, 3 + w * k / 2, 3], dir: 1 }], area }, w), way = (a, b) => g.low(g.flood(a), b) < Infinity;
    assert.deepEqual([way([3, 1], [3, 5]), way([3, 5], [3, 1])].toSorted(), open ? [false, true] : [false, false], `${w} wide, opening ${w * k}`);
  }
});

test("a place a hair from a one-way wall is on its own side of it", () => {
  const g = new Ground({ lines: [], oneWay: [{ c: [0, 3.03, 6, 3.03], dir: 1 }], area: [0, 0, 6, 6] }, 0.3), open = (a, b) => g.low(g.flood(a), b) < Infinity;
  const down = open([3, 1], [3, 5]);
  for (const x of [2.02, 3, 4.51]) for (const off of [0.001, 0.01, 0.04]) assert.deepEqual([open([x, 3.03 - off], [3, 5]), open([x, 3.03 + off], [3, 1]), open([3, 1], [x, 3.03 + off]), open([3, 5], [x, 3.03 - off])], [down, !down, down, !down], `${x}, ${off} off`);
});

test("lengths: straight, and round the end of a wall by the taut string", () => {
  const free = new Ground({ lines: [], area }, 0.3), w = free.way([1.5, 1.5], [8.5, 4.5]);
  assert.ok(w.low <= Math.hypot(7, 3) + 1e-9 && w.high >= Math.hypot(7, 3) && w.high < Math.hypot(7, 3) + 0.1);
  // From (4, 8) to (6, 8) round the end (5, 2): two tangents and an arc of radius r.
  for (const r of [0.15, 0.4]) {
    const d = Math.hypot(1, 6), tangent = Math.sqrt(d * d - r * r), arc = r * (2 * Math.PI - 2 * Math.acos(r / d) - 2 * Math.atan2(1, 6)), taut = 2 * tangent + arc;
    const g = new Ground({ lines: [[5, 2, 5, 10]], area }, 2 * r), way = g.way([4, 8], [6, 8]);
    assert.ok(way.low <= taut && way.high >= taut - 0.12 && way.high < taut * 1.02 + 0.1, `${way.low} ${taut} ${way.high}`);
  }
});

for (const some of [0, 5]) test(`random walls${some ? ", one-way ones among them" : ""}: the same answer as a picture 32 dots to a square, wherever that can tell`, () => {
  let seed = 7, told = 0, held = 0;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let n = 0; n < (FULL ? (some ? 400 : 150) : some ? 90 : 50); n++) {
    const all = Array.from({ length: 14 + (n % 12) }, () => { const x = rand() * 6, y = rand() * 6, a = rand() * 7, l = 0.4 + rand() * 3; return [x, y, x + Math.cos(a) * l, y + Math.sin(a) * l]; }), size = [0, 0, 6, 6], width = [0.2, 0.3, 0.8][n % 3];
    // Every other one of the one-way walls begins where an ordinary one ends, or a hair beside it, as they are drawn.
    const lines = all.slice(some), oneWay = all.slice(0, some).map((c, i) => { const e = lines[i], d = i % 2 ? [e[2] - c[0] + (rand() - 0.5) * 0.2, e[3] - c[1] + (rand() - 0.5) * 0.2] : [0, 0]; return { c: c.map((v, k) => v + d[k % 2]), dir: 1 + (n + i) % 2 }; });
    const g = new Ground({ lines, oneWay, area: size }, width), a = [0.5, 0.5], b = [5.5, 5.5];
    if (g.room(a) < width / 2 + 0.03 || g.room(b) < width / 2 + 0.03) continue;
    const N = 32, W = 6 * N + 1, off = new Float64Array(W * W);
    for (let k = 0; k < off.length; k++) { const x = (k % W) / N, y = Math.floor(k / W) / N; let d = 1; for (const [ax, ay, bx, by] of lines) { const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy))); d = Math.min(d, Math.hypot(x - ax - t * vx, y - ay - t * vy)); } off[k] = d; }
    // (A step of the picture against a one-way wall is refused, by the crossing of two lines and nothing of the solver's.)
    const side = (c, x, y) => (c[2] - c[0]) * (y - c[1]) - (c[3] - c[1]) * (x - c[0]), stop = (k, j) => { const p = [(k % W) / N, Math.floor(k / W) / N], q = [(j % W) / N, Math.floor(j / W) / N]; return oneWay.some(({ c, dir }) => { const s = side(c, ...p), t = side(c, ...q); return s * t < 0 && side([...p, ...q], c[0], c[1]) * side([...p, ...q], c[2], c[3]) < 0 && (s > 0 ? 1 : 2) !== dir; }); };
    const dots = keep => { const seen = new Uint8Array(W * W), q = [N / 2 * W + N / 2]; seen[q[0]] = 1; for (const k of q) for (const o of [1, -1, W, -W]) { const j = k + o; if (j >= 0 && j < W * W && !(o === 1 && j % W === 0) && !(o === -1 && k % W === 0) && off[j] >= keep && !seen[j] && !stop(k, j)) { seen[j] = 1; q.push(j); } } return !!seen[5.5 * N * W + 5.5 * N]; };
    const strict = dots(width / 2 + 0.023), loose = dots(width / 2 - (some ? 0.05 : 0.023));
    if (strict !== loose) continue;
    told++; if (oneWay.length && !strict) held++;
    assert.equal(g.low(g.flood(a), b) < Infinity, strict, `case ${n}`);
  }
  assert.ok(told > (FULL ? 50 : 15) && (!some || held > (FULL ? 20 : 4)), `only ${told} told anything, ${held} of them held`);
});

test("cases.json holds places and answers, and no walls", () => {
  const text = readFileSync(new URL("./cases.json", import.meta.url), "utf8");
  assert.ok(!/"(c|lines|name|src|img|text)":/.test(text));
  assert.ok(MAPS.VAULT, "the Flooded Dwarven Vaults are always in");
  for (const { ask } of pick()) for (const h of ask.heroes) assert.ok(["yes", "no", "unsure"].includes(h.reach) && (h.reach === "yes") === (h.far[1] !== null), ask.id);
});

test("the realistic asks begin and end where a picture shows ground", () => {
  for (const { key, ask } of pick(["real"])) for (const p of [ask.goal, ...ask.heroes.map(h => h.at)]) {
    const half = ask.size === "large" ? 1 : 0.5, box = (CHOSEN[key].off ?? []).find(([l, t, r, b]) => p[0] + half > l + 0.01 && p[0] - half < r - 0.01 && p[1] + half > t + 0.01 && p[1] - half < b - 0.01);
    assert.ok(!box, `${ask.id}: [${p}] is in ${box}`);
  }
});

/** A made-up map: a hall of 12 x 5, a wall across it at 6 with a door two squares wide, and a ledge at 9 that one may only drop from. */
const hall = { id: "hall", grid: 100, dist: 5, W: 12, H: 5, area: [0, 0, 12, 5], origin: { x: 0, y: 0 }, above: [], lights: [],
  lines: [[6, 0, 6, 1.5], [6, 3.5, 6, 5]].map((c, i) => ({ id: `w${i}`, c, door: 0, ds: 0, dir: 0 })).concat({ id: "door", c: [6, 1.5, 6, 3.5], door: 1, ds: 0, dir: 0 }, { id: "ledge", c: [9, 0, 9, 5], door: 0, ds: 0, dir: 1 }) };
const four = (at, reach) => at.map((p, i) => ({ id: `Hero ${i + 1}`, at: p, reach, far: [null, null] }));
const given = ways => ({ sheet: m => m, plan: (_, { heroes }) => Object.fromEntries(heroes.map((h, i) => [h.id, ways(h, i)])) }), px = p => p.map(v => v * 100);

test("the judge at a shut door: each on a square of his own, all as near it as there is room, and on their side of it", async () => {
  const ask = { id: "hall.shut", size: "medium", goal: [8.5, 2.5], doors: { shut: ["door"] }, door: { id: "door", far: 3 }, heroes: four([[1.5, 0.5], [1.5, 1.5], [1.5, 2.5], [1.5, 3.5]], "no") };
  const wrong = async ways => judge(hall, ask, await play(given(ways), hall, ask)).wrong, to = list => (h, i) => ({ way: [h.at, px(list[i % list.length])] });
  assert.deepEqual(await wrong(to([[5.5, 1.5], [5.5, 2.5], [5.5, 3.5], [4.5, 2.5]])), []);
  assert.deepEqual(await wrong(to([[5.5, 2.5], [4.5, 2.5], [3.5, 2.5], [2.5, 2.5]])), [], "one behind the other");
  assert.deepEqual((await wrong(to([[5.8, 2.5]]))).filter(t => /one square/.test(t)).length, 3, "all on one point");
  assert.match((await wrong(to([[5.5, 1.5], [5.5, 2.5], [5.5, 3.5], [5.5, 3]]))).join(), /Hero 4: and Hero [23] rest on one square/, "half a square apart");
  assert.match((await wrong((h, i) => (i ? { way: [h.at, px([5.5, i + 0.5])] } : { way: [h.at] }))).join(), /Hero 1: a shut door is in the way, he stops/, "one stays behind and says nothing");
  assert.match((await wrong((h, i) => (i ? { way: [h.at, px([1.5, 0.5])] } : { none: true, why: "A door is shut" }))).join(), /and Hero 1 rest on one square/, "on one who stayed where he was");
  assert.match((await wrong(h => ({ way: [h.at, px([8.5, 2.5])] }))).join(), /through a shut door/);
});

test("the judge below a ledge nobody can climb: by the goal, each on a square of his own", async () => {
  const right = hall.lines[3], ask = { id: "hall.ledge", size: "medium", goal: [9.5, 2.5], heroes: four([[7.5, 0.5], [7.5, 1.5], [7.5, 2.5], [7.5, 3.5]], "no") };
  const map = { ...hall, lines: [...hall.lines.slice(0, 3), right] }, A = new Answers(map), ways = async list => judge(map, ask, await play(given((h, i) => ({ way: [h.at, px(list[i % list.length])] })), map, ask));
  // Whichever side the ledge lets through: the asks are for the one that it does not.
  const flip = A.reach([7.5, 2.5], [9.5, 2.5]) !== "no"; if (flip) map.lines[3] = { ...right, dir: 2 };
  const apart = await ways([[8.5, 1.5], [8.5, 2.5], [8.5, 3.5], [8.5, 0.5]]), piled = await ways([[8.5, 2.5]]);
  assert.deepEqual(apart.wrong, []); assert.equal(apart.unsure.length, 4);
  assert.equal(piled.wrong.filter(t => /one square/.test(t)).length, 3);
});

test("walls that hold nobody on this floor: listed apart, kept with their heights for the table", () => {
  const wall = (_id, c, bottom, top) => ({ _id, c, move: 20, flags: { "wall-height": { bottom, top } } }), scene = { grid: { size: 100, distance: 5, type: 1 }, width: 1000, height: 1000, padding: 0, flags: {} };
  const p = planOf({ id: "s", name: "s", scene, walls: [wall("a", [0, 0, 100, 0], 0, 30), wall("b", [0, 100, 100, 100], 31, 60), wall("c", [0, 200, 100, 200], null, null), wall("d", [0, 300, 100, 300], 45, 60)], levels: [{ _id: "up", elevation: { bottom: 40, top: 60 } }] }, "up");
  assert.deepEqual([p.lines.map(l => l.id), p.above.map(l => l.id)], [["b", "c"], ["a", "d"]]);
  assert.deepEqual(tableMap(p).walls.map(w => w.flags?.["wall-height"] ?? null), [{ bottom: -9, top: 20 }, null, { bottom: -40, top: -10 }, { bottom: 5, top: 20 }]);
});

const small = (FULL ? ["VAULT", "RING"] : ["RING"]).filter(k => MAPS[k]), there = await load(small);
for (const key of small) test(`${key}: the recorded answers, worked out again; the judge finds faults`, { skip: there[key].skip ?? false }, async () => {
  const { plan } = there[key];
  for (const { ask } of pick([key]).filter(({ ask }) => ["party", "shut", "corners", "next"].includes(ask.id.split(".")[1]))) {
    const A = new Answers(plan, ask.doors, ask.size);
    for (const h of ask.heroes.slice(0, 2)) { assert.equal(A.reach(h.at, ask.goal), h.reach, ask.id); assert.deepEqual(A.far(h.at, ask.goal).map(v => (v === Infinity ? null : +v.toFixed(2))), h.far, ask.id); }
    const good = judge(plan, ask, await play(own, plan, ask));
    assert.deepEqual(good.wrong, [], ask.id);
    const with_ = async change => judge(plan, ask, await play({ sheet: own.sheet, plan: (s, o) => Object.fromEntries(Object.entries(own.plan(s, o)).map(([id, r]) => [id, change(r, o.heroes.find(h => h.id === id), o)])) }, plan, ask)).wrong.join("\n");
    assert.match(await with_((r, h, o) => ({ way: [h.at, o.goal] })), /through a|stops|none for his body/, `${ask.id}: straight through`);
    // Everybody the honest way, and all to the very point where the first one rests.
    if (ask.heroes.length > 1) {
      const pile = { sheet: own.sheet, plan(s, o) { const out = own.plan(s, o), to = out[o.heroes[0].id].way.at(-1); return Object.fromEntries(o.heroes.map(h => [h.id, { way: A.way(h.at.map(v => v / plan.grid), to.map(v => v / plan.grid)).map(p => p.map(v => v * plan.grid)) }])); } };
      assert.equal(judge(plan, ask, await play(pile, plan, ask)).wrong.filter(t => /one square/.test(t)).length, ask.heroes.length - 1, `${ask.id}: all on one point`);
    }
    if (ask.heroes[0].reach === "yes") {
      assert.match(await with_(() => ({ none: true, why: "No route there" })), /said no route/);
      assert.match(await with_(r => ({ way: r.way.slice(0, r.way.length >> 1) })), /from the goal|no answer/);
      assert.match(await with_(r => ({ way: [...r.way, ...r.way.toReversed(), ...r.way] })), /times the shortest/);
      if (ask.heroes.length > 1) assert.match(await with_((r, h, o) => ({ way: [...r.way.slice(0, -1), o.goal] })), /one square|through|from a wall/);
    }
  }
});
