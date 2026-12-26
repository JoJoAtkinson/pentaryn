// The new engine's search beside one-way walls: every check of a way is brute force over the walls themselves, none uses
// the sheet's own answers. RIG_SELF=1 (the table's wide tier sets it): every pixel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cellAt, line, makeSheet, meets, middle, pricesFor } from "../../way/sheet.mjs";
import { Flood, now, wayFor } from "../../way/search.mjs";
import { bodyFor } from "../../way/bodies.mjs";
import { rng } from "../fixtures/narrow.mjs";
import { rect } from "./maps.mjs";

const FULL = !!process.env.RIG_SELF, medium = bodyFor(), large = bodyFor({ width: 2 });
const way = (sheet, body, a, b, more) => now(wayFor(sheet, body, a, b, more));

test("one-way walls at any angle: a way crosses them only the right way, and what a search over every tiny square finds, this one finds", () => {
  let crossed = 0, none = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const r = rng(seed * 3), walls = rect(0, 0, 9, 9), oneWay = [], at = () => 0.5 + r() * 8;
    for (let k = 0; k < 7; k++) { const x = r() * 9, y = r() * 9, a = r() * 6.3, L = 1 + r() * 3; walls.push([x, y, x + L * Math.cos(a), y + L * Math.sin(a)]); }
    for (let k = 0; k < 6; k++) { const x = r() * 9, y = r() * 9, a = r() * 6.3, L = 2 + r() * 6; oneWay.push([x, y, x + L * Math.cos(a), y + L * Math.sin(a), 1 + (k % 2)]); }
    const sheet = makeSheet({ width: 9, height: 9, walls, oneWay }), a = { x: at(), y: at() }, b = { x: at(), y: at() }, prices = pricesFor(sheet, medium);
    if (!prices[cellAt(sheet, a)] || !prices[cellAt(sheet, b)]) continue;
    const w = way(sheet, medium, a, b), all = new Flood(sheet, medium, a);
    now(all.run());
    assert.equal(!!w, all.cost(b) < Infinity, `seed ${seed}`);
    if (!w) { none++; continue; }
    for (let k = 1; k < w.length; k++) for (const c of oneWay) if (meets(c, w[k - 1], w[k])) {
      crossed++;
      const o = (c[1] - w[k - 1].y) * (c[2] - w[k - 1].x) - (c[0] - w[k - 1].x) * (c[3] - w[k - 1].y);
      assert.equal(o < 0 ? 1 : 2, c[4], `seed ${seed}: the wrong way through a one-way wall`);
    }
  }
  assert.ok(crossed > 100 && none > 5, `${crossed} crossed, ${none} without a way`);
});

/** Foundry's own answer for one move across a line x = `wall` from top to bottom that lets through who starts on side `from` (-1 west, 1 east), on whole pixels: the token's corner first, then its middle. */
const letsBy = (wall, from, px, body) => (p, q) => { const half = (body.width * px) / 2, at = v => Math.sign(Math.round(Math.round(v * px - half) + half) - Math.round(wall * px)); return !at(p.x) || at(p.x) === from || at(q.x) === at(p.x); };

test("a one-way wall across a room, anywhere and a hair from where he stands or goes: a way just when Foundry lets him by, and each leg of it", () => {
  let ways = 0, none = 0;
  // Every pixel in full; with the module's suite the wall on and beside where he stands and goes, and every fifth.
  const near = (at, px) => [2.5, 2.53].some(x => Math.abs(at - x * px) < 1.6);
  for (const px of [100, 150, 75]) for (const body of [medium, large]) for (let at = Math.round(2.4 * px); at <= 2.65 * px; at++) if (FULL || at % 5 === 0 || near(at, px)) for (const [dir, from] of [[1, -1], [2, 1]]) {
    const wall = at / px, sheet = makeSheet({ width: 8, height: 3, walls: rect(0, 0, 8, 3), oneWay: [[wall, 0, wall, 3, dir]], px, reach: 1 }), by = letsBy(wall, from, px, body), y = 1.5;
    const xs = body === medium ? [0.5, 2.5, 6.5, Math.round(2.53 * px - px / 2) / px + 0.5] : [1, 2, Math.round(2.53 * px) / px, 3, 6];
    for (const a of xs) for (const b of xs) if (a !== b && Math.abs(a - b) > 0.1) for (const squares of [false, true]) {
      const p = { x: a, y }, q = { x: b, y }, w = way(sheet, body, p, q, { squares }), what = `${px} px, ${body.width} wide, wall ${wall} for who comes from ${from}, ${a} to ${b}`;
      // (Whoever starts on it is let off; whoever ends on it has met it.)
      assert.equal(!!w, by(p, q), what);
      if (!w) { none++; continue; }
      ways++;
      for (let k = 1; k < w.length; k++) assert.ok(by(w[k - 1], w[k]), `${what}: ${JSON.stringify(w)}`);
    }
  }
  assert.ok(ways > (FULL ? 1500 : 700) && none > (FULL ? 500 : 250), `${ways}, ${none}`);
});

test("walls on the half lines, most of them one-way: no leg, the first and the last too, goes through one the wrong way, in whole pixels", () => {
  const body = medium, px = 100, whole = v => Math.round(v * px), side = ([ax, ay, bx, by], x, y) => Math.sign((ay - y) * (bx - x) - (ax - x) * (by - y));
  const cut = (c, p, q) => { const w = c.slice(0, 4).map(whole), m = [p.x, p.y, q.x, q.y].map(whole), a = side(w, m[0], m[1]), b = side(w, m[2], m[3]), e = side(m, w[0], w[1]), f = side(m, w[2], w[3]); return a && a !== b && e * f <= 0 && (!c[4] || (a < 0 ? 1 : 2) !== c[4]); };
  let ways = 0;
  // (2316 and 2751: the goal at the tip of a one-way wall, the last step from the tiny square across the corner.)
  for (const seed of [2316, 2751, ...Array(400).keys()]) {
    const r = rng(seed), half = n => Math.floor(r() * n * 2) / 2, walls = rect(0, 0, 7, 6), oneWay = [], spot = () => ({ x: Math.floor(r() * 7) + 0.5, y: Math.floor(r() * 6) + 0.5 });
    for (let k = 0; k < 8; k++) { const x = half(7), y = half(6), a = r() * 6.3, L = 1 + r() * 3; (k < 3 ? walls : oneWay).push([x, y, whole(x + L * Math.cos(a)) / px, whole(y + L * Math.sin(a)) / px, ...(k < 3 ? [] : [1 + (k % 2)])]); }
    const sheet = makeSheet({ width: 7, height: 6, walls, oneWay, px }), a = spot(), b = spot(), prices = pricesFor(sheet, body);
    if (!prices[cellAt(sheet, a)] || !prices[cellAt(sheet, b)]) continue;
    for (const squares of [false, true]) {
      const w = way(sheet, body, a, b, { squares });
      if (w) ways++;
      for (let k = 1; k < w?.length; k++) assert.ok(![...walls, ...oneWay].some(c => cut(c, w[k - 1], w[k])), `seed ${seed}: ${JSON.stringify(w)}`);
    }
  }
  assert.ok(ways > 400, `${ways}`);
});

test("beside a one-way wall: a bend pulled smooth as ever, a step of a hair, a slanted wall he stands on", () => {
  // Round a corner from a hair west of a wall that nobody passes eastward: a few points, not one a tiny square.
  const size = { width: 8, height: 6, px: 100 }, bend = makeSheet({ ...size, walls: [...rect(0, 0, 8, 6), [0, 3, 2, 3]], oneWay: [[2.51, 0, 2.51, 6, 2]] }), w = way(bend, medium, { x: 2.5, y: 1.5 }, { x: 0.5, y: 4.5 });
  assert.ok(w.length <= 5, JSON.stringify(w));
  // Both in one tiny square, and the wall between them.
  const hair = dir => way(makeSheet({ ...size, walls: rect(0, 0, 8, 6), oneWay: [[2.53, 0, 2.53, 6, dir]] }), medium, { x: 2.51, y: 1.5 }, { x: 2.55, y: 1.5 });
  assert.deepEqual([hair(1)?.at(-1).x, hair(2)], [2.55, null]);
  // 75 px a square: a Large's middle comes to pixel 200, west of the wall at 201; a Medium's to 201, on it, and he is let off.
  const odd = makeSheet({ ...size, px: 75, walls: rect(0, 0, 8, 6), oneWay: [[201 / 75, 0, 201 / 75, 6, 2]], reach: 1 }), p = { x: 200.3 / 75, y: 2 }, east = { x: 4, y: 2 };
  assert.deepEqual([large, medium].map(b => line(odd, pricesFor(odd, b), p, east) < Infinity), [false, true]);
  // On whole pixels he stands on it exactly; as fractions of a square he is 2e-16 beside it.
  const c = [1.01, 0.51, 1.63, 1.75], on = { x: 1.32, y: 1.13 };
  for (const q of [{ x: 2, y: 1 }, { x: 0.6, y: 1.4 }]) assert.equal(meets(c, on, q), false);
});

test("a one-way wall just where the ground he knows ends turns him as any wall there does, from either side", () => {
  const spots = [{ x: 4.5, y: 8.5 }, { x: 15.5, y: 8.5 }];
  // He knows all on one side of it, and the opening at its top; with 0 a wall for both sides stands there.
  for (const [at, knows] of [[9, x => x < 9], [11, x => x >= 11]]) for (const px of [0, 100]) for (const [a, b] of [spots, spots.toReversed()]) for (const dir of [0, 1, 2]) {
    const known = Uint8Array.from({ length: 80 * 48 }, (_, i) => { const x = (i % 80) / 4, y = Math.floor(i / 80) / 4; return knows(x) || (y < 2 && x >= 9 && x < 11) ? 1 : 0; });
    const wall = [at, 2, at, 12], sheet = makeSheet({ width: 20, height: 12, walls: [...rect(0, 0, 20, 12), ...(dir ? [] : [wall])], oneWay: dir ? [[...wall, dir]] : [], px, known, guess: true });
    const w = way(sheet, medium, a, b), through = w.some((q, k) => k && meets(wall, w[k - 1], q));
    // (1 lets by who comes from the west, 2 who comes from the east.)
    assert.equal(through, dir === (a.x < b.x ? 1 : 2), `wall at ${at}, dir ${dir}, ${px} px, from ${a.x}: ${JSON.stringify(w)}`);
  }
});
