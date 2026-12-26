// Who rests where (way/rest.mjs): arriving, loosely or on squares; stopped, and pushed apart; in rooms, one-wide tunnels and stairs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeSheet } from "../../way/sheet.mjs";
import { middleOf, now, wayFor } from "../../way/search.mjs";
import { PUSH, aside, clear, spread, surround } from "../../way/rest.mjs";
import { bodyFor } from "../../way/bodies.mjs";
import { rng } from "../fixtures/narrow.mjs";
import { rect, sheetOf } from "./maps.mjs";

const share = 0.7, medium = bodyFor(), large = bodyFor({ width: 2 }), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const party = (n, to, body = medium) => Array.from({ length: n }, (_, i) => ({ id: `h${i + 1}`, body, to }));
const rest = (sheet, movers, taken = [], more = {}) => [...now(spread(sheet, movers, taken, { share, ...more })).values()];
const apart = (all, s = share) => all.every((a, i) => clear(a, a, all.slice(i + 1), s));
/** A one-wide tunnel along row 2 from x = 0 to `n`, a room of 5 x 5 at its west end when `room`. */
const tunnel = (n, room = false) => {
  const x = room ? 5 : 0, walls = [[x, 2, x + n, 2], [x, 3, x + n, 3], [x + n, 2, x + n, 3], ...(room ? [[0, 0, 5, 0], [0, 0, 0, 5], [0, 5, 5, 5], [5, 0, 5, 2], [5, 3, 5, 5]] : [[0, 2, 0, 3]])];
  return makeSheet({ width: x + n, height: 5, walls, reach: 1 });
};
const open = makeSheet({ width: 12, height: 12, walls: rect(0, 0, 12, 12), reach: 1 });

test("arriving in the open: eight stand close round the goal, circles clear, the first on it, whoever rests there left alone", () => {
  const goal = { x: 6.5, y: 6.5 }, all = rest(open, party(8, goal));
  assert.deepEqual([all[0].x, all[0].y], [6.5, 6.5]);
  assert.ok(apart(all) && all.every(r => dist(r, goal) < 1.6), JSON.stringify(all));
  const other = { x: 6.5, y: 6.5, width: 1 };
  assert.ok(apart([other, ...rest(open, party(3, goal), [other])]));
});

test("in a one-wide tunnel they line up; behind a wall is no place; with no room left they stand on the goal, on each other", () => {
  const to = { x: 9.5, y: 2.5 }, all = rest(tunnel(12), party(6, to));
  assert.ok(apart(all) && all.every(r => Math.abs(r.y - 2.5) < 0.3));
  const split = makeSheet({ width: 9, height: 5, walls: [...rect(0, 0, 9, 5), [4, 0, 4, 4]] });
  assert.ok(rest(split, party(8, { x: 3.5, y: 0.5 })).every(r => r.x < 4));
  const full = rest(makeSheet({ width: 1, height: 1, walls: rect(0, 0, 1, 1) }), party(3, { x: 0.5, y: 0.5 }));
  assert.ok(full.every(r => dist(r, { x: 0.5, y: 0.5 }) < 0.05));
});

test("in a fight each has a whole square", () => {
  const all = rest(open, [...party(4, { x: 6.5, y: 6.5 }), { id: "x", body: large, to: { x: 6, y: 6 } }], [], { whole: true });
  for (const [i, a] of all.entries()) { assert.ok((a.x - a.width / 2) % 1 === 0 && (a.y - a.width / 2) % 1 === 0); for (const b of all.slice(i + 1)) assert.ok(dist(a, b) >= (a.width + b.width) / 2 - 0.02, JSON.stringify([a, b])); }
});

test("where all is full each one's look for a place goes in slices, also over ground another has looked at before him", () => {
  const n = 24, sheet = makeSheet({ width: n, height: n, walls: rect(0, 0, n, n), reach: 1 }), taken = Array.from({ length: n * n }, (_, i) => ({ x: (i % n) + 0.5, y: Math.floor(i / n) + 0.5, width: 1 }));
  const steps = count => { const job = spread(sheet, party(count, { x: 12, y: 12 }, large), taken, { share, whole: true }); let k = 0; while (!job.next().done) k++; return k; };
  assert.ok(steps(2) - steps(1) > 1, `${steps(1)}, ${steps(2)}`);
});

test("everybody can walk to where he rests: up a stair off the grid, past a one-way wall", () => {
  const stair = sheetOf("S05"), top = { x: 16, y: 38.5 };
  for (const r of rest(stair, party(6, top))) assert.ok(now(wayFor(stair, medium, top, r)), JSON.stringify(r));
  for (const dir of [1, 2]) {
    const sheet = makeSheet({ width: 8, height: 2, walls: rect(0, 0, 8, 2), oneWay: [[2.5, 0, 2.5, 2, dir]] }), goal = { x: 0.5, y: 0.5 };
    for (const r of rest(sheet, party(7, goal))) assert.ok(now(wayFor(sheet, medium, goal, r)));
  }
});

test("a Large goes a little further for a place its circle fits on; in a long tunnel it stays", () => {
  const sheet = tunnel(12, true), at = x => rest(sheet, party(1, { x, y: 2.5 }, large))[0].x;
  assert.ok(at(6.5) < 5 && at(14.5) > 13, `${at(6.5)} ${at(14.5)}`);
});

/* ── stopped ── */

const box = rect(0, 0, 12, 12), figure = (id, x, y, walls = box, width = 1) => ({ id, x, y, width, height: width, room: bodyFor({ width }).room, walls });
const pushed = (list, taken = [], more = {}) => { const moves = aside(list, taken, { share, ...more }), at = new Map(moves.map(m => [m.id, m])); return { moves, all: list.map(m => ({ ...m, ...at.get(m.id) })) }; };

test("stopped apart nobody moves; on each other the first stays and the rest step just clear of him", () => {
  assert.deepEqual(pushed([figure("a", 3, 3), figure("b", 3.7, 3), figure("c", 3, 3.72)]).moves, []);
  const { moves, all } = pushed([figure("a", 3, 3), figure("b", 3, 3), figure("c", 3.1, 3)]);
  assert.deepEqual(moves.map(m => m.id), ["b", "c"]);
  assert.ok(apart(all) && moves.every(m => dist(m, { x: 3, y: 3 }) < 1.1), JSON.stringify(all));
  assert.equal(pushed([figure("a", 3, 3)], [{ x: 3, y: 3, width: 1 }]).moves.length, 1, "somebody else stood there first");
});

test("who would have to go further than two squares to be clear stays, on the others", () => {
  const crowd = Array.from({ length: 49 }, (_, i) => ({ x: 3 + (i % 7), y: 3 + Math.floor(i / 7), width: 1 })), at = d => pushed([figure("a", 6, 6)], crowd.filter(o => dist(o, { x: 6, y: 6 }) < d)).moves.length;
  assert.deepEqual([at(1.5), at(4)], [1, 0]);
});

test("he keeps to places he may have", () => {
  const { moves } = pushed([figure("a", 3, 3), { ...figure("b", 3.3, 3), keeps: q => q.x < 3 }]);
  assert.ok(moves.length === 1 && moves[0].x < 3, JSON.stringify(moves));
});

test("never through a wall or shut door, nor far; with no room they stay on each other", () => {
  const cell = rect(3, 3, 4, 4), full = pushed([figure("a", 3.5, 3.5, cell), figure("b", 3.5, 3.5, cell)]);
  assert.deepEqual(full.moves, []);
  let moved = 0, left = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const r = rng(seed), walls = [...box, ...Array.from({ length: 8 }, () => { const x = Math.floor(r() * 12), y = Math.floor(r() * 12); return r() < 0.5 ? [x, y, x + 2, y] : [x, y, x, y + 2]; })];
    const list = Array.from({ length: 6 }, (_, i) => figure(`h${i}`, 5 + r() * 2, 5 + r() * 2, walls)), { moves, all } = pushed(list);
    assert.deepEqual(aside(structuredClone(list), [], { share }), moves, "every page finds the same");
    for (const m of moves) {
      const from = list.find(o => o.id === m.id), side = (p, q, o) => (p.y - o.y) * (q.x - o.x) - (p.x - o.x) * (q.y - o.y);
      moved++;
      assert.ok(dist(m, from) <= PUSH + 1e-6);
      for (const [x0, y0, x1, y1] of walls) { const c = { x: x0, y: y0 }, d = { x: x1, y: y1 }; assert.ok(!(side(c, d, from) * side(c, d, m) < 0 && side(from, m, c) * side(from, m, d) < 0), `seed ${seed}: through a wall`); }
    }
    if (!apart(all)) left++;
  }
  console.log(`# 500 heaps of six: ${moved} stepped aside, ${left} heaps not wholly apart`);
  assert.ok(moved > 500 && left < 50, `${moved} ${left}`);
});

test("as a fight begins each gets a free square of his own that he can walk to, round corners too", () => {
  const { all } = pushed([figure("a", 3.2, 3.4), figure("b", 3.3, 3.4), figure("c", 3.5, 3.5), figure("d", 7, 7.1, box, 2)], [{ x: 4.5, y: 3.5, width: 1 }], { whole: true });
  for (const [i, a] of all.entries()) { const m = middleOf(a, a); assert.ok(dist(a, m) < 1e-6); for (const b of [...all.slice(i + 1), { x: 4.5, y: 3.5, width: 1 }]) assert.ok(dist(a, b) >= (a.width + b.width) / 2 - 0.02); }
  const lane = [...rect(2, 2, 3, 6), ...rect(3, 5, 6, 6).filter(([x0, , x1]) => x0 !== 3 || x1 !== 3)].filter(([x0, y0, x1, y1]) => !(x0 === 3 && x1 === 3 && y0 === 2 && y1 === 6)).concat([[3, 2, 3, 5]]);
  const line = pushed(Array.from({ length: 6 }, (_, i) => figure(`h${i}`, 2.5, 2.5, lane)), [], { whole: true }).all, on = new Set(line.map(p => `${p.x},${p.y}`));
  assert.equal(on.size, 6, [...on].join(" "));
  assert.ok(line.every(p => p.x === 2.5 && p.y < 6 || p.y === 5.5 && p.x < 6), [...on].join(" "));
});

test("as a fight begins he gets the nearest free square he may have; where he may have none, the nearest free one", () => {
  const at = keeps => pushed([{ ...figure("a", 3.7, 3.6), keeps }], [], { whole: true }).moves.map(({ x, y }) => [x, y]);
  assert.deepEqual([at(q => q.x > 4 || q.y > 4), at(() => false)], [[[4.5, 3.5]], [[3.5, 3.5]]]);
});

test("at the edge of the map, loosely and on squares, everybody stays on it", () => {
  const edge = rect(0, 0, 10, 10), on = p => p.x > 0 && p.y > 0 && p.x < 10 && p.y < 10;
  for (const [x, y, whole] of [[9.5, 5, false], [0.5, 0.5, true], [9.5, 0.5, true]]) {
    const { moves, all } = pushed([figure("a", x, y, edge), figure("b", x, y, edge)], [], { whole });
    assert.ok(moves.length && all.every(on), JSON.stringify(all));
  }
});

test("round a creature that stands by a wall nobody is given a place beyond it", () => {
  const sheet = makeSheet({ width: 12, height: 12, walls: [...rect(0, 0, 12, 12), [6, 2, 6, 9]], reach: 1 }), movers = Array.from({ length: 6 }, (_, i) => ({ id: `h${i}`, body: medium, from: { x: 2, y: 5 } }));
  const places = [...surround(sheet, movers, { x: 5, y: 5, width: 1, height: 1 }, []).values()].flat();
  assert.ok(places.length > 6);
  assert.deepEqual(places.filter(p => p.x > 6 && p.y > 3 && p.y < 8), []);
});
