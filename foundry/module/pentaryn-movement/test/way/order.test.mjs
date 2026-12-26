// The life of a walk (way/order.mjs): where somebody is at a time, where a walk ends, which order counts, when a wall is met.
import { test } from "node:test";
import assert from "node:assert/strict";
import { at, between, crossing, endAt, inStep, lasts, leadIn, newer, timesFor, whenAt } from "../../way/order.mjs";
import { bars, makeSheet, stops } from "../../way/sheet.mjs";
import { rng } from "../fixtures/narrow.mjs";

const walk = { way: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 200 }], times: [0, 1000, 3000] };
const close = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what ?? ""} ${a} is not ${b}`);

test("by the clock: before the start he stands at the first place, after the end at the last", () => {
  assert.deepEqual([-5, 0, 500, 1000, 2000, 3000, 9e9].map(u => at(walk, u)), [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 100, y: 200 }, { x: 100, y: 200 }]);
});

test("a stretch of the way, forth and back, and when he is at a place, also the second time he comes by", () => {
  assert.deepEqual(between(walk, 500, 2000).map(p => [p.x, p.y, p.u]), [[50, 0, 500], [100, 0, 1000], [100, 100, 2000]]);
  assert.deepEqual(between(walk, 2000, 500).map(p => p.u), [2000, 1000, 500]);
  assert.equal(whenAt(walk, { x: 100, y: 50 }), 1500);
  assert.equal(whenAt(walk, { x: 50, y: 60 }), null);
  const twice = { way: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }], times: [0, 1000, 2000] };
  assert.deepEqual([whenAt(twice, { x: 50, y: 0 }), whenAt(twice, { x: 50, y: 0 }, { from: 600 })], [500, 1500]);
});

test("hard ground takes its time, and never more than ten times as long", () => {
  const slow = new Float32Array(40).fill(1); for (let i = 20; i < 30; i++) slow[i] = 2; for (let i = 30; i < 40; i++) slow[i] = Infinity;
  const t = timesFor([{ x: 0, y: 0.5 }, { x: 20, y: 0.5 }, { x: 30, y: 0.5 }, { x: 40, y: 0.5 }], { speed: 10, sheet: { slow, width: 40 } });
  [0, 2000, 4000, 14000].forEach((ms, k) => close(t[k], ms));
});

test("an end cuts the way there; an end after the last place changes nothing", () => {
  const e = endAt(walk, 1500);
  assert.deepEqual([e.way, e.times], [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }], [0, 1000, 1500]]);
  assert.equal(lasts(endAt(walk, 9000)), 3000);
  assert.equal(walk.times.length, 3);
});

test("of two orders the later start wins, then the id, whichever a page hears first", () => {
  const a = { id: "a", start: 5 }, b = { id: "b", start: 5 }, c = { id: "a", start: 6 };
  assert.deepEqual([newer(b, a), newer(a, b), newer(c, b), newer(b, c), newer(a, a)], [true, false, true, false, false]);
});

test("the first wall across the way still ahead; a one-way wall from its shut side only", () => {
  const mid = p => ({ x: p.x + 50, y: p.y + 50 });
  assert.equal(crossing(walk, 0, [[0, 150, 400, 150]], mid), 2000);
  assert.equal(crossing(walk, 2001, [[0, 150, 400, 150]], mid), null);
  assert.equal(crossing(walk, 0, [[0, 150, 400, 150], [100, 0, 100, 90]], mid), 500);
  const one = [1, 2].map(dir => crossing(walk, 0, [[0, 150, 400, 150, dir]], mid)), back = [1, 2].map(dir => crossing(walk, 0, [[400, 150, 0, 150, dir]], mid));
  assert.equal(one.filter(u => u === 2000).length, 1);
  assert.deepEqual(back, one.toReversed());
  // Which side: as the sheet has it, which is held against core's own test (test/rigs/table/way.cases.mjs).
  for (const dir of [1, 2]) for (const c of [[0, 1.5, 4, 1.5], [4, 1.5, 0, 1.5]]) {
    const sheet = makeSheet({ width: 4, height: 4, walls: [], oneWay: [[...c, dir]] }), p = { x: 1.5, y: 0.5 }, q = { x: 1.5, y: 2.5 }, down = { way: [p, q], times: [0, 2] };
    assert.equal(crossing(down, 0, [[...c, dir]], x => x) !== null, stops(sheet, p, q), `${c}, ${dir}`);
  }
});

test("who sets out from the very line of a wall is let off it, to either side; who comes to it is not", () => {
  const on = [[0, 0, 100, 0]], mid = p => p, down = { way: [{ x: 50, y: 0 }, { x: 50, y: 100 }], times: [0, 1000] }, up = { ...down, way: [{ x: 50, y: 0 }, { x: 50, y: -100 }] };
  assert.deepEqual([crossing(down, 0, on, mid), crossing(up, 0, on, mid)], [null, null]);
  assert.equal(crossing({ way: [{ x: 50, y: -100 }, { x: 50, y: 0 }, { x: 50, y: 100 }], times: [0, 1000, 2000] }, 0, on, mid), 1000);
});

test("a walk ends at a wall just where the search would not go through it: random walls and moves on whole pixels, one-way ones too", () => {
  const r = rng(5), at = () => Math.floor(r() * 12), met = [0, 0, 0];
  for (let k = 0; k < 60000; k++) {
    const c = [at(), at(), at(), at(), k % 3], p = { x: at(), y: at() }, q = { x: at(), y: at() }, is = bars(c, p, q);
    assert.equal(crossing({ way: [p, q], times: [0, 1000] }, 0, [c], x => x) !== null, is, JSON.stringify([c, p, q]));
    if (is) met[k % 3]++;
  }
  assert.ok(met.every(n => n > 1000), `${met}`);
});

test("a page that heard late catches up at twice the speed, one that is ahead waits", () => {
  const late = inStep(0, 1000);
  assert.deepEqual([1000, 1500, 2000, 2500].map(late.at), [0, 1000, 2000, 2500]);
  assert.deepEqual([0, 1000, 2000, 2500].map(late.when), [1000, 1500, 2000, 2500]);
  const early = inStep(1500, 1000);
  assert.deepEqual([1000, 1500, 1800].map(early.at), [1500, 1500, 1800]);
});

test("a new walk begins where he is on the older one: on along that, or back, and straight over to where the new one starts beside it", () => {
  const was = { ...walk, start: 0 }, to = (x, y, start) => ({ start, way: [{ x, y }, { x, y: y + 100 }], times: [0, 1000] });
  // Sent on at 500 from where he will be at 1500: round the corner, not across it.
  const on = leadIn(to(100, 50, 1500), was, 500, 10);
  assert.deepEqual([on.began, at(on, -1000), at(on, -500), at(on, 0), at(on, 1000)], [-1000, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 100, y: 150 }]);
  // Drawn further on already: back.
  const back = leadIn(to(100, 50, 1500), was, 2000, 10);
  assert.deepEqual([back.began, at(back, -250), at(back, 0)], [-250, { x: 100, y: 100 }, { x: 100, y: 50 }]);
  // It begins beside his way: over to there from where he is left, in his own time.
  const over = leadIn(to(300, 200, 3000), was, 3000, 10);
  assert.deepEqual([over.began, at(over, -1000), at(over, 0)], [-2000, { x: 200, y: 200 }, { x: 300, y: 200 }]);
  // At rest for a while: no older clock to catch up with.
  assert.deepEqual(leadIn(to(100, 200, 9000), was, 3000, 10).times.slice(-4), [0, 0, 0, 1000]);
  // A third order before the second has begun goes by both.
  const third = leadIn(to(100, 25, 1250), { ...to(100, 50, 1500), ...on }, -900, 10);
  assert.deepEqual([at(third, third.began), third.way.some(p => p.x === 100 && p.y === 0), at(third, 0)], [{ x: 60, y: 0 }, true, { x: 100, y: 25 }]);
  // Ended on it, or cut by a wall: as anywhere on his way.
  assert.deepEqual(endAt(on, -750).way, [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 75, y: 0 }]);
  assert.deepEqual([crossing(on, -1000, [[80, -9, 80, 9]], p => p), crossing(on, -1000, [[0, 260, 200, 260]], p => p)], [-700, null]);
});

test("a click on the giver's page before the new walk begins is the same place on a page that has him further on already", () => {
  const was = { ...walk, start: 0 }, next = { start: 1500, way: [{ x: 100, y: 50 }, { x: 100, y: 150 }], times: [0, 1000] };
  // The giver still draws him at 200 of the older walk; the page that writes him has him at 900, at 1400, past the new beginning, or at rest.
  const giver = leadIn(next, was, 200, 10);
  assert.deepEqual([giver.began, at(giver, -1100)], [-1300, { x: 40, y: 0 }]);
  for (const s of [900, 1400, 1700, 3000]) { const other = leadIn(next, was, s, 10); assert.ok(other.began > -1100); assert.deepEqual(endAt(other, -1100).way.at(-1), { x: 40, y: 0 }, `drawn at ${s}`); }
  // He came by there before, on the older walk: back to where he passed it last, not all the way round.
  const loop = { start: 0, way: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }], times: [-1000, 0, 1000], began: 0 }, turned = leadIn({ start: 900, way: [{ x: 60, y: 0 }, { x: 60, y: 90 }], times: [0, 900] }, loop, 700, 10);
  assert.ok(turned.way.slice(turned.times.indexOf(turned.began)).every(p => p.x <= 60), JSON.stringify(turned));
});

test("what he had walked before never comes after where he is drawn as the new walk begins, not by a float's hair", () => {
  // Found at the table (line:239): on the page that moves him he was past a corner; the hair put him back behind the wall, for a frame or for good.
  for (let n = 0; n < 400; n++) {
    const was = { ...walk, times: walk.times.map(t => t * 1.0371), start: 471.6044629408 + n * 0.137 }, next = { start: was.start + 1500 + n / 7, way: [{ x: 100, y: 50 }, { x: 0, y: 50 }], times: [0, 1000] };
    const on = leadIn(next, was, 2000 + n * 1.013, 1000 / 937), here = at(was, 2000 + n * 1.013), first = between(on, on.began, 0);
    assert.ok(on.times.every((t, k) => !k || t >= on.times[k - 1] - 1e-9), `${n}: the times go up`);
    assert.ok(first.every(p => p.x === 100 && p.y <= here.y + 1e-6 && p.y >= 50 - 1e-6), `${n}: ${JSON.stringify([here, first])}`);
    assert.equal(crossing(on, on.began, [[90, 20, 110, 20]], p => p), null, `${n}: no wall behind him ends his walk`);
  }
});

test("... and on a page where he has come to rest already", () => {
  const was = { ...walk, start: 0 }, end = was.times.at(-1), last = was.way.at(-1), next = { start: end + 900, way: [last, { x: last.x, y: last.y + 100 }], times: [0, 1000] }, rested = leadIn(next, was, end, 10);
  for (const s of [500, 1500, end - 100]) { const { began } = leadIn(next, was, s, 10), p = at(rested, began), q = at(was, s); assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 0.01, `drawn at ${s}: ${JSON.stringify([p, q])}`); }
});
