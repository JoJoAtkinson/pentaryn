// The new engine's search on plain geometry: every check of a way is brute force over the walls themselves, none uses the
// sheet's own answers. The narrow ways are the old engine's (test/narrow.test.mjs): Joe's stations S05 and S06, the
// generated C stairs, the funnel, the hairpin, the pillars.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FINE, LEAST, cellAt, leaves, line, makeSheet, meets, middle, pricesFor, stops } from "../../way/sheet.mjs";
import { Flood, floodTo, leave, lookFrom, now, sliced, squareOf, wayFor, wayToDoor } from "../../way/search.mjs";
import { bodyFor } from "../../way/bodies.mjs";
import { cStair, judge, rng } from "../fixtures/narrow.mjs";
import { BUILDS } from "../rigs/table/key/builds.mjs";
import { Key } from "../rigs/table/key/answer.mjs";
import { seeded } from "../rigs/table/globals.mjs";
import { mapOf } from "../rigs/table/maps.mjs";
import { lengthOf, rect, sheetInput, sheetOf } from "./maps.mjs";

const medium = bodyFor(), small = bodyFor({ size: "sm" }), large = bodyFor({ width: 2 }), slime = bodyFor({ shapeless: true });
const SMALLEST = { small, medium, large };
const mid = ([r, c]) => ({ x: c + 0.5, y: r + 0.5 });
const way = (sheet, body, a, b, more) => now(wayFor(sheet, body, a, b, more));
/** Room a way keeps at least, by the design: half the smallest gap, less half a tiny square. */
const keeps = body => Math.max(body.room - 1 / (2 * FINE) - 2e-4, LEAST - 1e-6);
/** A way holds: it goes from a to b, through no wall, with room for the body all along but for its two ends. */
function holds(walls, body, w, a, b, what) {
  assert.ok(w, `${what}: no way`);
  assert.deepEqual([w[0].x, w[0].y, w.at(-1).x, w.at(-1).y], [a.x, a.y, b.x, b.y], what);
  for (let k = 1; k < w.length; k++) assert.ok(!walls.some(c => meets(c, w[k - 1], w[k])), `${what}: through a wall at ${JSON.stringify(w[k])}`);
  // (Points between tiny middles lie up to half a diagonal nearer than those.)
  const { minClearance } = judge(walls, w);
  assert.ok(minClearance >= keeps(body) - LEAST, `${what}: ${minClearance} from a wall`);
}

test("the sheet: each tiny square's distance is the nearest wall's, and no open line crosses a wall", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = rng(seed), at = n => r() * n, walls = rect(0, 0, 8, 7);
    for (let k = 0; k < 14; k++) { const x = at(8), y = at(7); walls.push([x, y, x + at(3) - 1.5, y + at(3) - 1.5]); }
    const sheet = makeSheet({ width: 8, height: 7, walls });
    const far = (p, [ax, ay, bx, by]) => { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.y - ay) * dy) / L)) : 0; return Math.hypot(p.x - ax - dx * t, p.y - ay - dy * t); };
    for (let k = 0; k < 400; k++) {
      const p = middle(sheet, cellAt(sheet, { x: 0.07 + at(7.8), y: 0.07 + at(6.8) }));
      assert.ok(Math.abs(sheet.d[cellAt(sheet, p)] - Math.min(0.5, ...walls.map(c => far(p, c)))) < 1e-5);
    }
    const prices = pricesFor(sheet, slime);
    let open = 0;
    for (let k = 0; k < 6000; k++) {
      const p = { x: at(8), y: at(7) }, q = { x: p.x + at(3) - 1.5, y: p.y + at(3) - 1.5 };
      if (q.x <= 0 || q.y <= 0 || q.x >= 8 || q.y >= 7 || line(sheet, prices, p, q) === Infinity) continue;
      open++;
      assert.ok(!walls.some(c => meets(c, p, q)), `seed ${seed}: ${JSON.stringify([p, q])}`);
    }
    assert.ok(open > 200);
  }
});

/** (With 146 for 104 the cost is beyond 32 bits, and the sheet counts in floats: 17 s, tried 2026-12-25.) */
test("a way so long and hard that its cost is beyond 31 bits is found: a hall 3 tiny squares wide, to and fro over the worst ground", () => {
  const N = 104, W = 3 / FINE, walls = Array.from({ length: Math.floor(N / W) - 1 }, (_, i) => { const y = (i + 1) * W; return i % 2 ? [W, y, N, y] : [0, y, N - W, y]; });
  const sheet = makeSheet({ width: N, height: N, walls, slow: new Uint8Array(N * N).fill(12) }), start = { x: W / 2, y: W / 2 }, cost = now(floodTo(sheet, slime, { x: W / 2, y: W * (walls.length + 0.5) }, [start])).cost(start);
  assert.ok(cost > 2 ** 31 && cost < 2 ** 32, `${cost}`);
});

/**
 * How much narrower still fails: a hand (4 inches) in a passage; past two bare wall ends, where only the one tiny step
 * between them is tight, 5 inches for a Medium or a Large and 6 for a Small.
 */
const HAND = (body, bare) => (bare ? (body === small ? 6 : 5) : 4) / 60;

/** Two rooms and a straight passage of `gap` between them, turned by `angle` about the middle of a 16 x 16 map. */
function passage(gap, angle, long = 3) {
  const turn = ([x, y]) => [8 + x * Math.cos(angle) - y * Math.sin(angle), 8 + x * Math.sin(angle) + y * Math.cos(angle)], l = long / 2, g = gap / 2;
  const walls = [[-l, -g, l, -g], [-l, g, l, g], [-l, -3, -l, -g], [-l, g, -l, 3], [l, -3, l, -g], [l, g, l, 3], [-l - 4, -3, -l, -3], [-l - 4, 3, -l, 3], [-l - 4, -3, -l - 4, 3], [l, -3, l + 4, -3], [l, 3, l + 4, 3], [l + 4, -3, l + 4, 3]]
    .map(c => [...turn(c.slice(0, 2)), ...turn(c.slice(2))]);
  const p = v => { const [x, y] = turn(v); return { x, y }; };
  return { sheet: makeSheet({ width: 16, height: 16, walls: [...walls, ...rect(0, 0, 16, 16)], reach: 1 }), walls, a: p([-l - 2, 0.3]), b: p([l + 2, -0.4]) };
}

test("the bodies, in feet: Small 1, Medium 1.5, Large 4 by the token's own size, a slime nearly anything whatever its size; a ghost by no wall", () => {
  const gap = (o, feet) => +(bodyFor(o, feet).room * 2 * (feet ?? 5)).toFixed(6);
  assert.deepEqual([{ size: "sm" }, {}, { size: "med" }, { width: 2 }, { size: "lg", width: 2 }, { size: "med", width: 2 }, { size: "tiny", width: 0.5 }].map(o => gap(o)), [1, 1.5, 1.5, 4, 4, 4, 0.5]);
  assert.equal(gap({ size: "med" }, 10), 1.5, "squares of 10 ft");
  for (const o of [{}, { size: "lg", width: 2 }, { width: 4 }]) assert.ok(gap({ ...o, shapeless: true }) <= 1);
  assert.deepEqual([bodyFor({ width: 2, height: 3 }).width, bodyFor({ width: 2, height: 3 }).height], [2, 3]);
  const wall = makeSheet({ width: 6, height: 3, walls: [...rect(0, 0, 6, 3), [3, 0, 3, 3]] }), a = { x: 1.5, y: 1.5 }, b = { x: 4.5, y: 1.5 };
  assert.deepEqual(way(wall, bodyFor({ ghost: true }), a, b), [a, b]);
  assert.equal(way(wall, medium, a, b), null);
});

test("each body passes a gap of exactly its smallest width at any angle and place, and not one a hand narrower", () => {
  const r = rng(11);
  for (const [name, body] of Object.entries(SMALLEST)) for (let k = 0; k < 60; k++) {
    // (Every fourth lies along the grid's lines.)
    const angle = k % 4 ? r() * Math.PI : (k / 4 % 4) * Math.PI / 2, gap = 2 * body.room, long = k % 3 ? 3 : 0.01;
    const open = passage(gap, angle, long), shut = passage(gap - HAND(body, long < 1), angle, long);
    holds(open.walls, body, way(open.sheet, body, open.a, open.b), open.a, open.b, `${name}, ${gap} at ${angle}`);
    assert.equal(way(shut.sheet, body, shut.a, shut.b), null, `${name}, under ${gap} at ${angle}, ${long} long`);
  }
});

test("400 ways through generated C stairs, off every line of the grid, 0.3 to 1 square wide", () => {
  let off = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const C = cStair(seed), sheet = makeSheet({ width: 40, height: 40, walls: C.walls }), a = C.pick(C.rooms[0]), b = C.pick(C.rooms[1]);
    for (const [p, q] of [[a, b], [b, a]]) {
      const w = way(sheet, medium, p, q);
      holds(C.walls, medium, w, p, q, `C ${seed}, ${C.wmin.toFixed(3)} wide`);
      // It keeps to the middle: where the stair is narrower than he is, as far from the one wall as from the other.
      for (const s of judge(C.walls, w).samples) {
        const d = Math.hypot(s.x - C.O.x, s.y - C.O.y), near = Math.min(...C.inner.slice(1).map((v, k) => gapTo(s, C.inner[k], v))), other = Math.min(...C.outer.slice(1).map((v, k) => gapTo(s, C.outer[k], v)));
        if (Math.abs(d - C.R) < 0.5 && near + other < 0.7) off = Math.max(off, Math.abs(near - other) / 2);
      }
    }
  }
  assert.ok(off < 0.14, `${off} square off the middle`);
  console.log(`# C stairs: 400 of 400 found, at most ${off.toFixed(3)} square off the middle`);
});
function gapTo(p, a, b) { const dx = b.x - a.x, dy = b.y - a.y, t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))); return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t); }

test("the C stair at exactly a Medium's smallest width", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const C = cStair(seed, { wmin: 0.3 }), sheet = makeSheet({ width: 40, height: 40, walls: C.walls }), a = C.pick(C.rooms[0]), b = C.pick(C.rooms[1]);
    holds(C.walls, medium, way(sheet, medium, a, b), a, b, `C ${seed}`);
  }
});

const STATIONS = Object.fromEntries(JSON.parse(readFileSync(new URL("../fixtures/narrow-stations.json", import.meta.url), "utf8")).stations.map(s => [s.id, s]));
const pointOf = (id, name) => { const [x, y] = STATIONS[id].points[name].c; return { x, y }; };
const startsOf = (id, w = 1) => STATIONS[id].tokens.filter(t => t.w === w).map(t => ({ x: t.x + w / 2, y: t.y + w / 2 }));

test("S05, Joe's spiral stair: room to room and to its middle for a Medium, no way for a Large, the long way round when there is one", () => {
  const { walls } = sheetInput(mapOf("S05")), sheet = sheetOf("S05"), b = pointOf("S05", "dropB");
  for (const from of startsOf("S05")) for (const to of ["dropB", "dropMid", "dropStair45", "dropA"]) holds(walls, medium, way(sheet, medium, from, pointOf("S05", to)), from, pointOf("S05", to), to);
  assert.equal(way(sheet, large, startsOf("S05", 2)[0], b), null);
  const long = sheetOf("S05:long"), m = way(long, medium, startsOf("S05")[0], b), l = way(long, large, startsOf("S05", 2)[0], { x: b.x, y: b.y });
  assert.ok(m && l && lengthOf(l) > lengthOf(m) + 3, "the Medium by the stair, the Large round");
  assert.ok(Math.min(...l.map(p => p.y)) < 29);
});

test("S06, passage shapes: the S-curve, the 0.4 slit, the 0.3 funnel, the hairpin and the pillars pass, the 0.2 slit does not; a Small passes all", () => {
  const { walls } = sheetInput(mapOf("S06")), sheet = sheetOf("S06");
  for (const from of startsOf("S06")) for (const name of Object.keys(STATIONS.S06.points)) {
    const to = pointOf("S06", name);
    if (name === "dropSlit") assert.equal(way(sheet, medium, from, to), null); else holds(walls, medium, way(sheet, medium, from, to), from, to, name);
    holds(walls, small, way(sheet, small, from, to), from, to, `${name}, small`);
  }
  const u = way(sheet, medium, startsOf("S06")[0], pointOf("S06", "dropHairpin"));
  assert.ok(Math.max(...u.map(p => p.x)) > 40.1, "round the U, not through the wall between its lanes");
});

test("fields of small pillars off the grid", () => {
  const r = rng(77);
  let n = 0;
  for (let trial = 0; trial < 40; trial++) {
    const walls = rect(1, 1, 21, 13);
    for (let k = 0; k < 18; k++) { const x = 3 + r() * 16, y = 2.5 + r() * 9, s = 0.2 + r() * 0.4; walls.push(...rect(x, y, x + s, y + s)); }
    const sheet = makeSheet({ width: 22, height: 14, walls }), a = { x: 2 + r(), y: 2 + r() * 10 }, b = { x: 19 + r(), y: 2 + r() * 10 }, prices = pricesFor(sheet, medium);
    if (!prices[cellAt(sheet, a)] || !prices[cellAt(sheet, b)]) continue;
    n++;
    holds(walls, medium, way(sheet, medium, a, b), a, b, `trial ${trial}`);
  }
  assert.ok(n > 30);
});

test("the answer key's maps: what its strict reading reaches is found, what its loose one does not is not, and the way is no longer than it need be", () => {
  const counts = {}, sizes = { maze: 25, thinMaze: 20, spiral: 21, comb: 21, hall: 20, tunnel: 30, rooms: 30, pillars: 24, island: 20, oneWay: 18, terrain: 20, jail: 24 };
  for (const [name, size] of Object.entries(sizes)) for (let seed = 1; seed <= 25; seed++) {
    const { grid, from, to } = BUILDS[name](seeded(seed * 7), size, size), input = sheetInput(grid.table(100)), sheet = makeSheet({ ...input, slow: grid.rough.map(v => v + 1) });
    for (const [body, cells] of [[medium, 1], [large, 2]]) {
      const strict = new Key(grid, { size: cells }).walk(from), loose = new Key(grid, { size: 1, strict: false }).walk(from), i = grid.i(...to), at = ([r, c]) => ({ x: c + cells / 2, y: r + cells / 2 });
      if (cells === 2 && !(new Key(grid, { size: 2 }).free(from) && new Key(grid, { size: 2 }).free(to))) continue;
      const w = way(sheet, body, at(from), at(to)), what = `${name} ${seed}, ${cells}`;
      if (strict[i] < Infinity) {
        assert.ok(w, `${what}: a way there is, none found\n${grid.art().join("\n")}`);
        for (let k = 1; k < w.length; k++) assert.ok(!input.walls.some(c => meets(c, w[k - 1], w[k])), `${what}: through a wall`);
        const direct = Math.hypot(from[0] - to[0], from[1] - to[1]);
        if (name !== "terrain") assert.ok(lengthOf(w) <= Math.max(strict[i] * 1.42, direct) + 1.5, `${what}: ${lengthOf(w)} for ${strict[i]}`);
      }
      // (Between the two readings, and for a Large, who fits where his space does not, either is right.)
      if (cells === 1 && loose[i] === Infinity) assert.equal(w, null, `${what}: a way found where none is\n${grid.art().join("\n")}`);
      counts[w ? "found" : "none"] = (counts[w ? "found" : "none"] ?? 0) + 1;
    }
  }
  console.log(`# key maps: ${counts.found} ways found, ${counts.none} times none`);
});

test("a move that ends on a wall has met it, one that starts on it has not", () => {
  const c = [2, 0, 2, 4];
  assert.deepEqual([[1, 2], [3, 2], [2, 1], [2, 3], [1, 3], [1, 1.5]].map(([a, b]) => meets(c, { x: a, y: 1 }, { x: b, y: 2 })), [true, true, false, false, true, false]);
});

test("a shut door he can see: up to it; a secret one: no way, whatever door lies before it", () => {
  // Three rooms in a row; a door between the first two, and between the last two a door or a secret one.
  const walls = [...rect(0, 0, 15, 5), [5, 0, 5, 2], [5, 3, 5, 5], [10, 0, 10, 2], [10, 3, 10, 5]], a = { x: 1.5, y: 2.5 }, d1 = { id: "one", c: [5, 2, 5, 3] }, d2 = { id: "two", c: [10, 2, 10, 3] };
  const size = { width: 15, height: 5 }, shut = makeSheet({ ...size, walls: [...walls, d1.c, d2.c] }), go = (ajar, doors, to) => now(wayToDoor(shut, ajar, doors, medium, a, to));
  assert.equal(way(shut, medium, a, { x: 7.5, y: 2.5 }), null);
  const both = makeSheet({ ...size, walls }), first = makeSheet({ ...size, walls: [...walls, d2.c] });
  for (const x of [7.5, 13.5]) {
    const got = go(both, [d2, d1], { x, y: 2.5 });
    assert.equal(got.why, "door");
    assert.ok(got.points.at(-1).x > 4.7 && got.points.at(-1).x < 5, `beside the door: ${got.points.at(-1).x}`);
  }
  assert.equal(go(first, [d1], { x: 7.5, y: 2.5 }).why, "door");
  assert.equal(go(first, [d1], { x: 13.5, y: 2.5 }), null, "a secret door beyond: nothing is said of it");
});

test("ground he does not know: as far as he knows, on ground he knows; a shut door before it is a door, and a wall he does not know of is not told", () => {
  // The same rooms; he knows the first, and of the second the first three columns.
  const size = { width: 15, height: 5 }, walls = [...rect(0, 0, 15, 5), [5, 0, 5, 2], [5, 3, 5, 5], [10, 0, 10, 5]], door = { id: "one", c: [5, 2, 5, 3] }, known = Uint8Array.from({ length: 60 * 20 }, (_, i) => (i % 60 < 32 ? 1 : 0));
  const hope = makeSheet({ ...size, walls, known, guess: true }), go = (all, from, to) => { const sheet = makeSheet({ ...size, walls: all, known }), got = now(wayToDoor(sheet, hope, [door], medium, from, to)); return [got.why, got.points.at(-1).x]; };
  const a = { x: 1.5, y: 2.5 }, [shut, at] = go([...walls, door.c], a, { x: 13.5, y: 2.5 });
  assert.equal(shut, "door");
  assert.ok(at > 4.7 && at < 5, `${at}`);
  const [dark, end] = go(walls, a, { x: 13.5, y: 2.5 });
  assert.equal(dark, "dark");
  assert.ok(end > 7.9 && end <= 8, `${end}`);
  assert.equal(go(walls, a, { x: 7.5, y: 2.5 })[0], null);
});

test("squeezed in beside a wall he still walks up to the shut door, not to where he stands", () => {
  const walls = [...rect(0, 0, 10, 5), [5, 0, 5, 2], [5, 3, 5, 5]], door = { id: "one", c: [5, 2, 5, 3] }, size = { width: 10, height: 5 };
  const got = now(wayToDoor(makeSheet({ ...size, walls: [...walls, door.c] }), makeSheet({ ...size, walls }), [door], medium, { x: 1.5, y: 0.03 }, { x: 7.5, y: 2.5 }));
  assert.equal(got.why, "door");
  assert.ok(got.points.at(-1).x > 4.7 && got.points.at(-1).x < 5, `beside the door: ${JSON.stringify(got.points.at(-1))}`);
});

test("foes block their squares, a man slips between two corner to corner, a Large does not; difficult ground is walked round when that is shorter", () => {
  const size = { width: 7, height: 7 }, walls = rect(0, 0, 7, 7), a = { x: 1.5, y: 3.5 }, b = { x: 5.5, y: 3.5 }, wall = [0, 1, 2, 4, 5, 6].map(y => [3, y, 4, y + 1]);
  assert.ok(way(makeSheet({ ...size, walls, foes: wall }), medium, a, b));
  assert.equal(way(makeSheet({ ...size, walls, foes: [...wall, [3, 3, 4, 4]] }), medium, a, b), null);
  const stairs = [0, 1, 2, 3, 4, 5, 6].map(n => [n, n, n + 1, n + 1]), slant = makeSheet({ ...size, walls, foes: stairs, reach: 1 });
  assert.ok(way(slant, medium, { x: 1.5, y: 5.5 }, { x: 5.5, y: 1.5 }));
  assert.equal(way(slant, large, { x: 2, y: 5 }, { x: 5, y: 2 }), null);
  const mud = new Uint8Array(49).fill(1);
  for (let r = 1; r < 6; r++) mud[r * 7 + 3] = 3;
  const round = way(makeSheet({ width: 7, height: 7, walls, slow: mud }), medium, { x: 2.5, y: 1.5 }, { x: 4.5, y: 1.5 });
  assert.ok(Math.min(...round.map(p => p.y)) < 1, "by the dry row");
  // The mud lies on its own squares, to the tiny one, and costs so many times the plain.
  const sheet = makeSheet({ width: 7, height: 7, walls, slow: mud }), prices = pricesFor(sheet, slime), at = x => prices[cellAt(sheet, { x, y: 3.5 })];
  assert.deepEqual([2.6, 2.97, 3.03, 3.5, 3.97, 4.03].map(at), [16, 16, 48, 48, 48, 16]);
  assert.deepEqual([0.6, 0.97, 1.03, 5.97, 6.03].map(y => prices[cellAt(sheet, { x: 3.5, y })]), [16, 16, 48, 48, 16]);
});

test("in a fight ground costs what it is: round it when that is fewer squares' worth, through it when not, however dear; for a Large by the square its corner is on", () => {
  const walls = rect(0, 0, 10, 4), a = { x: 1.5, y: 1.5 }, b = { x: 8.5, y: 1.5 }, ground = (n, rows, cols = [5]) => { const s = new Uint8Array(40).fill(1); for (const y of rows) for (const x of cols) s[y * 10 + x] = n; return s; };
  const squares = (slow, body = medium, p = a, q = b) => { const w = way(makeSheet({ width: 10, height: 4, walls, slow, reach: 1 }), body, p, q, { squares: true }); return w && w.filter(p => p.square).map(p => squareOf(body, p)); };
  const wet = (slow, list) => list.filter(([x, y]) => slow[y * 10 + x] > 1).length;
  for (const n of [2, 4, 16, 32, 40, 255]) { const s = ground(n, [0, 1, 2, 3]), got = squares(s); assert.ok(got, `no way over ground ${n} times as dear`); assert.deepEqual([got.length, wet(s, got)], [7, 1]); }
  const some = ground(3, [0, 1, 2]);
  assert.equal(wet(some, squares(some)), 0, "by the dry row");
  // Two squares through it (five with the mud counted), or four round it.
  const near = ground(4, [0, 1]), got = squares(near, medium, { x: 4.5, y: 0.5 }, { x: 6.5, y: 0.5 });
  assert.deepEqual([got.length, wet(near, got)], [4, 0]);
  // Seven squares from his to the goal, whichever way he goes: none more for a Large, whose squares are counted by his corner.
  assert.equal(squares(null, large, { x: 2, y: 2 }, { x: 8, y: 2 }).length, 6);
  const flood = new Flood(makeSheet({ width: 10, height: 4, walls, reach: 1 }), large, { x: 2, y: 2 }, { squares: true });
  now(flood.run());
  const entered = x => Math.floor(flood.cost({ x, y: 2 }) / 512);
  assert.deepEqual([2.4, 2.6, 3.4, 3.6].map(entered), [0, 1, 1, 2], "a Large enters the next square as his middle passes the half");
});

test("in a fight a body narrower than half a square enters the same squares as one of a whole one", () => {
  const slow = new Uint8Array(50).fill(1), tiny = bodyFor({ size: "tiny", width: 0.4 });
  for (let y = 0; y < 5; y++) slow[y * 10 + 5] = 3;
  const sheet = makeSheet({ width: 10, height: 5, walls: rect(0, 0, 10, 5), slow }), squares = body => way(sheet, body, { x: 1.5, y: 1.5 }, { x: 8.5, y: 3.5 }, { squares: true }).filter(p => p.square).map(p => [...squareOf(body, p), p.x, p.y]);
  assert.deepEqual(squares(tiny), squares(medium));
  // What a square costs is counted where he comes onto it, not half a square before.
  const flood = body => { const f = new Flood(sheet, body, { x: 1.5, y: 1.5 }, { squares: true }); now(f.run()); return [4.9, 5.1, 5.9, 6.1].map(x => Math.floor(f.cost({ x, y: 1.5 }) / 512)); };
  assert.deepEqual(flood(tiny), flood(medium));
});

test("getting out of a squeeze nobody goes through a wall", () => {
  // He stands a hair west of a wall in a slot: the nearest room is beyond it.
  const walls = [...rect(0, 0, 8, 3), [3, 0, 3, 3], [2.9, 0, 2.9, 3]], sheet = makeSheet({ width: 8, height: 3, walls });
  assert.equal(leave(sheet, medium, { x: 2.95, y: 1.5 }), null);
  const half = makeSheet({ width: 8, height: 3, walls: [...rect(0, 0, 8, 3), [3, 0, 3, 3]] });
  for (const x of [2.93, 2.97, 2.99]) assert.ok(leave(half, medium, { x, y: 1.5 }).at(-1).x < 3, `from ${x}`);
  // On the very line of it he may leave to either side: to the one he is sent to.
  for (const x of [1, 6]) assert.ok(now(wayFor(half, medium, { x: 3, y: 1.5 }, { x, y: 1.5 }))?.slice(1).every(p => p.x < 3 === x < 3), `from the line to ${x}`);
  const one = makeSheet({ width: 8, height: 3, walls: [...rect(0, 0, 8, 3), [0, 1, 8, 1]], oneWay: [[4, 0, 4, 3, 2]] });
  assert.ok(leave(one, medium, { x: 3.9, y: 1.05 }).every(p => p.x < 4), "nor the wrong way through a one-way one");
});

test("a trap is walked round, or nobody goes; who stands squeezed gets out, but through no gap too narrow for him", () => {
  const size = { width: 9, height: 5 }, walls = rect(0, 0, 9, 5), trap = (y0, y1) => ({ box: [4, y0, 5, y1], holds: (x, y) => x >= 4 && x < 5 && y >= y0 && y < y1 }), a = { x: 1.5, y: 1.5 }, b = { x: 7.5, y: 1.5 };
  const w = way(makeSheet({ ...size, walls, traps: [trap(0, 4)] }), medium, a, b);
  assert.ok(Math.max(...w.map(p => p.y)) >= 4);
  assert.equal(way(makeSheet({ ...size, walls, traps: [trap(0, 5)] }), medium, a, b), null);
  const split = makeSheet({ ...size, walls: [...walls, [4.5, 0, 4.5, 2.4], [4.5, 2.6, 4.5, 5]] }), beside = { x: 4.44, y: 1.2 };
  assert.ok(way(split, medium, beside, a));
  assert.equal(way(split, medium, beside, b), null, "a 0.2 gap two feet from him");
  assert.equal(way(split, medium, { x: 4.4, y: 2.5 }, b), null, "in the mouth of it");
});

test("Foundry is asked once whether a body in a tiny square lies in a trap, however many sheets hold it", () => {
  let asked = 0;
  const trap = { box: [4, 1, 5, 4], holds: (x, y, { width }) => { asked++; return x > 4 - width / 2 && x < 5 + width / 2 && y >= 1 && y < 4; } }, sheet = () => makeSheet({ width: 9, height: 5, walls: rect(0, 0, 9, 5), traps: [trap] });
  const first = pricesFor(sheet(), medium), once = asked;
  assert.deepEqual(pricesFor(sheet(), medium), first);
  assert.ok(once > 0 && asked === once, `${asked} times for ${once}`);
  assert.notDeepEqual(pricesFor(sheet(), large), first, "another body is asked for anew");
  assert.ok(asked > once);
});

test("a fight's way goes square to square: as few squares as there are, one point each, the middle where it is open", () => {
  for (const [name, size] of [["pillars", 20], ["rooms", 24], ["maze", 21], ["thinMaze", 14]]) for (let seed = 1; seed <= 25; seed++) {
    const { grid, from, to } = BUILDS[name](seeded(seed * 13), size, size), input = sheetInput(grid.table(100)), far = new Key(grid).walk(from)[grid.i(...to)], w = way(makeSheet(input), medium, mid(from), mid(to), { squares: true });
    if (far === Infinity) continue;
    const steps = w.filter(p => p.square);
    assert.equal(steps.length, far, `${name} ${seed}: ${steps.length} squares for ${far}\n${JSON.stringify(w)}`);
    assert.ok(steps.every(p => p.x % 1 === 0.5 && p.y % 1 === 0.5), `${name} ${seed}`);
    assert.equal(w.length, far + 1, "nothing between the squares");
    for (let k = 1; k < w.length; k++) assert.ok(!input.walls.some(c => meets(c, w[k - 1], w[k])));
  }
  // Up the stair, where no square's middle is open: still one point in each square, and through no wall.
  const { walls } = sheetInput(mapOf("S05")), from = startsOf("S05")[0], to = pointOf("S05", "dropB"), goal = { x: Math.floor(to.x) + 0.5, y: Math.floor(to.y) + 0.5 }, w = way(sheetOf("S05"), medium, from, goal, { squares: true });
  holds(walls, medium, w, from, goal, "S05 in a fight");
  const entered = w.filter(p => p.square).map(p => squareOf(medium, p).join());
  assert.equal(new Set(entered).size, entered.length);
});

test("a long search rests between slices, says the same, and can be given up", async () => {
  const { grid, from, to } = BUILDS.jail(seeded(3), 60, 60, "open"), sheet = makeSheet(sheetInput(grid.table(100)));
  let rests = 0, t = 0;
  const w = await sliced(wayFor(sheet, medium, mid(from), mid(to)), { ms: 0, clock: () => t++, rest: async () => { rests++; } });
  assert.ok(rests > 3);
  assert.deepEqual(w, way(sheet, medium, mid(from), mid(to)));
  assert.equal(await sliced(wayFor(sheet, medium, mid(from), mid(to)), { rest: async () => {}, over: () => true }), undefined);
});

test("is a way still open to him: only what came since counts, by his own width; what he stood too near to at the start he walks away from", () => {
  const nothing = { walls: [], oneWay: [], foes: [], traps: [], px: 100 }, body = { room: 0.4, width: 2, height: 2 }, way = [{ x: 2, y: 5 }, { x: 8, y: 5 }, { x: 8, y: 9 }], open = more => leaves({ ...nothing, ...more }, body, way);
  assert.ok(open({}));
  assert.deepEqual([[5, 4, 5, 6], [5, 5.3, 6, 5.3], [5, 5.5, 6, 5.5], [1, 5.2, 2, 5.2], [8, 9.2, 9, 9.2]].map(c => open({ walls: [c] })), [false, false, true, true, false], "across, too near, beside, at his start, at his goal");
  assert.deepEqual([1, 2].map(dir => open({ oneWay: [[5, 0, 5, 9, dir]] })), [1, 2].map(dir => !stops({ one: true, oneWay: [[5, 0, 5, 9, dir]], px: 100 }, way[0], way[1], body)));
  assert.notEqual(open({ oneWay: [[5, 0, 5, 9, 1]] }), open({ oneWay: [[5, 0, 5, 9, 2]] }));
  assert.deepEqual([[5, 5, 6, 6], [5, 6, 6, 7]].map(foe => open({ foes: [foe] })), [false, true]);
  assert.deepEqual([5, 7].map(y0 => open({ traps: [{ holds: (x, y) => x > 4 && x < 5 && y > y0 - 0.5 && y < y0 + 0.5 }] })), [false, true]);
});

test("an order's slices are the big ones: the clock is looked at after every eighth step, a drag's after each", async () => {
  const job = function* () { for (let i = 0; i < 80; i++) yield; }, reads = async more => { let n = 0; await sliced(job(), { clock: () => n++, rest: async () => {}, ms: Infinity, ...more }); return n; };
  assert.deepEqual([await reads({}), await reads({ steps: 1 })], [11, 81]);
});

test("a search ends as soon as it knows what it was asked: a step away on a big map it looks at little", () => {
  const flood = new Flood(makeSheet({ width: 60, height: 60, walls: rect(0, 0, 60, 60) }), medium, { x: 30.5, y: 30.5 }, { keep: true }), to = { x: 31.5, y: 30.5 };
  now(flood.run({ until: [to] }));
  assert.ok(flood.knows(to) && flood.met.length < 10000, `${flood.met.length}`);
});

test("in a drag no way is known as soon as the smaller side is seen: a closed room on a big map; a single order takes no second look", () => {
  const walls = [...rect(0, 0, 120, 120), ...rect(4, 4, 8, 8)], once = makeSheet({ width: 120, height: 120, walls }), sheet = { ...once, looks: new Map() }, body = { room: 0.15, width: 1, height: 1 }, from = { x: 6, y: 6 }, to = { x: 100, y: 100 };
  const steps = job => { let n = 0; while (!job.next().done) n++; return n; };
  pricesFor(sheet, body);
  assert.ok(steps(floodTo(sheet, body, to, [from])) < 8);
  assert.ok(steps(floodTo(once, body, to, [from])) > 8);
  assert.equal(now(wayFor(once, body, from, to)), null);
  assert.equal(now(wayFor(sheet, body, from, to)), null);
  assert.equal(now(floodTo(sheet, body, from, [to])).cost(to), Infinity);
});

test("the look the hover made serves the search too: one for the sheet", () => {
  const sheet = { ...makeSheet({ width: 20, height: 20, walls: [...rect(0, 0, 20, 20), [10, 0, 10, 20]] }), looks: new Map() }, from = { x: 5, y: 5 };
  now(lookFrom(sheet, medium, from).job());
  assert.equal(now(floodTo(sheet, medium, { x: 15, y: 5 }, [from])).cost(from), Infinity);
  assert.equal(sheet.looks.size, 1);
});
