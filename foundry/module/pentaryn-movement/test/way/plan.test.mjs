// The planning itself (way/plan.mjs) over the thinnest page that will do: walls as edges, tokens as data, the GM's eyes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyFor } from "../../way/bodies.mjs";
import { Flood, leave, middleOf, now } from "../../way/search.mjs";
import { FINE, makeSheet } from "../../way/sheet.mjs";
import { beside, planTo, planning } from "../../way/plan.mjs";
import { readMap } from "../../way/read.mjs";
import { seeded } from "../rigs/table/globals.mjs";
import { rect } from "./maps.mjs";

const G = 100;

/** A map of `width` x `height` squares with these walls ([x0, y0, x1, y1] in squares; "door": a shut one; 1 or 2: one-way), these regions ([x0, y0, x1, y1], that teleport whoever comes in), and tokens put on it by their middles. */
function page(width, height, walls, regions = []) {
  globalThis.CONST = { WALL_DOOR_TYPES: { DOOR: 1 }, EDGE_DIRECTION_MODES: { BOTH: 0 }, TOKEN_DISPOSITIONS: { SECRET: -2 } };
  globalThis.CONFIG = { specialStatusEffects: { DEFEATED: "dead" }, Canvas: { polygonBackends: { move: class { initialize() {} _testEdgeInclusion() { return true; } } } } };
  globalThis.game = { user: { isGM: true }, settings: { get: () => 70 } };
  globalThis.canvas = {};
  const edges = new Map([...rect(0, 0, width, height), ...walls].map(([a, b, c, d, door], i) => [i, { type: "wall", object: { id: `w${i}`, door: door === "door" ? 1 : 0 }, a: { x: a * G, y: b * G }, b: { x: c * G, y: d * G }, direction: Number(door) || 0 }]));
  const scene = { grid: { isSquare: true, size: G, distance: 5 }, dimensions: { sceneRect: { x: 0, y: 0, right: width * G, bottom: height * G } }, levels: new Map(), tokens: [], regions: regions.map(([left, top, right, bottom], i) => ({ id: `r${i}`, _source: {}, bounds: { left: left * G, top: top * G, right: right * G, bottom: bottom * G }, behaviors: [{ type: "teleportToken" }], includedInLevel: () => true })) };
  globalThis.foundry = { data: { regionBehaviors: { RegionBehaviorType: class {} } } };
  scene.levels.set("l", { edges, parent: { initializeEdges() {} } });
  const add = (id, x, y, size = 1, high = size) => {
    const doc = { id, parent: scene, disposition: 1, flags: {}, actor: { type: "character", flags: {}, system: {} }, _source: { x: (x - size / 2) * G, y: (y - high / 2) * G, width: size, height: high, elevation: 0, level: "l" }, getCenterPoint: at => ({ x: at.x + (size * G) / 2, y: at.y + (high * G) / 2 }),
      testInsideRegion: ({ bounds: b }, { x, y }) => x < b.right && x + size * G > b.left && y < b.bottom && y + high * G > b.top,
      object: { movementAction: "walk", createTerrainMovementPath: p => p, measureMovementPath: () => ({ cost: 5 }) } };
    doc.object.document = doc;
    scene.tokens.push(doc);
    return doc;
  };
  return { add, regions: scene.regions };
}
const from = doc => ({ doc, from: { x: doc._source.x, y: doc._source.y } });
const plan = (docs, goal, more = {}) => now(planning(docs.map(from), goal, { speed: 6, known: null, ...more }));
/** Where a walker comes to rest: his middle, in squares. */
const rest = w => { const p = w.way.at(-1), c = w.doc.getCenterPoint({ x: 0, y: 0 }); return { x: (p.x + c.x) / G, y: (p.y + c.y) / G, width: w.doc._source.width }; };
/** Is a walker nowhere on his way in this region, by his token's own size? */
const dry = ({ doc, way }, region) => way.every((q, k) => { const p = way[k - 1] ?? q, n = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y)) || 1; return Array.from({ length: n + 1 }, (_, m) => ({ x: p.x + ((q.x - p.x) * m) / n, y: p.y + ((q.y - p.y) * m) / n })).every(at => !doc.testInsideRegion(region, at)); });
/** How many floods are run while `job` is. */
function floods(job) {
  const seen = new Set(), run = Flood.prototype.run;
  Flood.prototype.run = function (...args) { seen.add(this); return run.apply(this, args); };
  try { return { result: job(), count: seen.size }; } finally { Flood.prototype.run = run; }
}

test("round a creature, Large ones stand clear of each other, also where one has to take another place than his first", () => {
  // The first one's nearest place is in a niche whose mouth is too narrow for him.
  const map = page(20, 16, [[8.25, 6.25, 9.75, 6.25], [9.75, 6.25, 9.75, 7.45], [8.25, 7.75, 9.45, 7.75], [8.25, 7.75, 8.25, 6.25]]), target = map.add("wolf", 10.5, 8.5);
  const three = [[3, 8], [4, 6], [4, 11]].map(([x, y], i) => map.add(`m${i}`, x, y, 2));
  const all = plan(three, { x: 1050, y: 850 }, { around: target }).walkers.map(rest);
  assert.equal(all.length, 3);
  for (const [i, p] of all.entries()) for (const q of all.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 2 - 0.03, JSON.stringify(all));
});

test("round a creature, who has no way to it is not flooded for place after place", () => {
  const map = page(30, 30, [[5, 0, 5, 30]]), target = map.add("wolf", 15.5, 15.5), a = map.add("a", 2.5, 15.5);
  const { result, count } = floods(() => plan([a], { x: 1550, y: 1550 }, { around: target }));
  assert.deepEqual(result.stays.map(s => s.why), ["route"]);
  assert.ok(count <= 2, `${count} floods`);
});

test("ten round a creature: one flood back serves them all", () => {
  const map = page(100, 100, []), target = map.add("wolf", 70.5, 50.5), docs = Array.from({ length: 10 }, (_, i) => map.add(`m${i}`, 10.5 + 2 * (i % 5), 48.5 + 3 * Math.floor(i / 5)));
  const { result: { walkers, stays }, count } = floods(() => plan(docs, { x: 7050, y: 5050 }, { around: target }));
  assert.deepEqual([walkers.length, stays], [10, []]);
  for (const w of walkers) assert.ok(Math.hypot(rest(w).x - 70.5, rest(w).y - 50.5) < 3, JSON.stringify(rest(w)));
  assert.ok(count <= 12, `${count} floods`);
});

test("round a creature beyond a one-way wall: not flooded for place after place; from its open side he walks", () => {
  for (const dir of [2, 1]) {
    const map = page(60, 60, [[20, 0, 20, 60, dir]]), target = map.add("wolf", 40.5, 30.5), a = map.add("a", 5.5, 30.5);
    const { result: { walkers, stays }, count } = floods(() => plan([a], { x: 4050, y: 3050 }, { around: target }));
    assert.deepEqual([walkers.length, stays.map(s => s.why)], dir === 1 ? [1, []] : [0, ["route"]]);
    assert.ok(count <= 4, `${count} floods`);
  }
});

test("six on the wrong side of a wall: one failed search answers for them all, and who is on the right side walks", () => {
  for (const right of [false, true]) {
    const map = page(100, 100, [[50, 0, 50, 100]]), docs = Array.from({ length: 6 }, (_, i) => map.add(`m${i}`, right && i === 3 ? 60.5 : 10.5 + i, 50.5));
    const { result: { walkers, stays }, count } = floods(() => plan(docs, { x: 9050, y: 5050 }));
    assert.deepEqual([walkers.map(w => w.doc.id), stays.map(s => s.why)], [right ? ["m3"] : [], Array(right ? 5 : 6).fill("route")]);
    if (!right) assert.ok(count <= 3, `${count} floods`);
  }
});

test("a thing is in nobody's way outside a fight; in one it has its squares", () => {
  const map = page(60, 30, []), a = map.add("a", 3.5, 15.5), area = map.add("area", 40, 15.5, 20, 20), far = whole => { const p = rest(plan([a], { x: 4050, y: 1550 }, { whole }).walkers[0]); return Math.hypot(p.x - 40.5, p.y - 15.5); };
  area.actor = { type: "npc", flags: {}, system: { attributes: { hp: { max: 0 } } } };
  assert.ok(far(false) < 0.05 && far(true) > 5, `${far(false)}, ${far(true)}`);
});

test("a ghost's way asks for no flood", () => {
  const map = page(30, 30, [[5, 0, 5, 30]]), a = map.add("a", 2.5, 15.5);
  const { result, count } = floods(() => now(planning([{ ...from(a), ghost: true }], { x: 2050, y: 1550 }, { speed: 6, known: null })));
  assert.equal(result.walkers.length, 1);
  // (Where he rests is still looked for from the spot: one flood.)
  assert.equal(count, 1, `${count} floods`);
});

test("at a shut door, also who walks on another sheet than those before him (higher up, taller) is planned for", () => {
  const map = page(20, 10, [[10, 0, 10, 4], [10, 4, 10, 5, "door"], [10, 5, 10, 10]]), a = map.add("a", 2.5, 4.5), b = map.add("b", 2.5, 6.5);
  b._source.elevation = 5;
  assert.deepEqual(plan([a, b], { x: 1550, y: 450 }).walkers.map(w => [w.doc.id, w.why]), [["a", "door"], ["b", "door"]]);
});

/** The ground a page knows: quarters of squares (read.mjs knownGround), those whose middle is in one of these boxes [x0, y0, x1, y1]. */
const knowing = (width, height, ...boxes) => Uint8Array.from({ length: width * height * 16 }, (_, i) => { const x = ((i % (width * 4)) + 0.5) / 4, y = (Math.floor(i / (width * 4)) + 0.5) / 4; return boxes.some(([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1) ? 1 : 0; });

test("the ground of who stands where the asker has never been is laid out in slices too", () => {
  const map = page(60, 60, []), docs = [map.add("a", 3, 6), map.add("b", 3, 50)], job = planning(docs.map(from), { x: 1600, y: 600 }, { speed: 6, known: knowing(60, 60, [0, 0, 60, 20]) });
  const { Float32Array: F, Uint8Array: U } = globalThis, whole = 60 * 60 * 256;
  let made = new Set(), sheets = 0;
  const noted = A => class extends A { constructor(...args) { super(...args); if (args[0] === whole) made.add(A); } };
  Object.assign(globalThis, { Float32Array: noted(F), Uint8Array: noted(U) });
  try {
    for (let done = false; !done; made = new Set()) { ({ done } = job.next()); sheets += made.has(F); assert.ok(made.size < 2, "a sheet and what it costs in one step"); }
  } finally { Object.assign(globalThis, { Float32Array: F, Uint8Array: U }); }
  assert.equal(sheets, 2);
});

test("a shut door on the ground he knows comes before a shorter way over ground he does not know, also when that is one step beside the door", () => {
  const map = page(20, 12, [[10, 0, 10, 1], [10, 1, 10, 2, "door"], [10, 2, 10, 12]]), a = map.add("a", 8.5, 8.5);
  const { walkers: [w] } = plan([a], { x: 1150, y: 850 }, { known: knowing(20, 12, [0, 0, 20, 7], [0, 7, 9.5, 12], [10.5, 7, 20, 12]) });
  assert.equal(w.why, "door");
  assert.ok(Math.hypot(rest(w).x - 10, rest(w).y - 1.5) < 1, JSON.stringify(rest(w)));
});

test("a few steps past a foe in the gap are no walk through half the house to a shut door", () => {
  // Rooms side by side; the short way is over a strip he has not seen, the long one through a corridor he knows to a door he sees shut.
  const walls = [[10, 0, 10, 8], [10, 9, 10, 10], [1, 10, 18, 10], [20, 0, 20, 10], [0, 38, 20, 38], [20, 10, 20, 38], [0, 30, 1, 30, "door"], [1, 30, 18, 30], [18, 10, 18, 30]];
  const known = knowing(40, 40, [0, 0, 40, 7], [10, 0, 40, 40], [0, 0, 8, 40], [0, 10, 40, 40]), map = page(40, 40, walls), a = map.add("a", 13.5, 5.5);
  const { walkers: [w] } = plan([a], { x: 650, y: 550 }, { known });
  assert.equal(w.why, "dark");
  assert.ok(Math.hypot(rest(w).x - 13.5, rest(w).y - 5.5) < 8, JSON.stringify(rest(w)));
});

test("let go on a foe in the gap he stops on his side of it, not at a shut door on the long way round to the other", () => {
  const walls = [[10, 0, 10, 4], [10, 5, 10, 10], [1, 10, 18, 10], [20, 0, 20, 10], [0, 38, 20, 38], [20, 10, 20, 38], [0, 30, 1, 30, "door"], [1, 30, 18, 30], [18, 10, 18, 30]];
  const map = page(40, 40, walls), a = map.add("a", 13.5, 4.5), foe = map.add("foe", 10, 4.5);
  foe._source.disposition = foe.disposition = -1;
  // (On the foe's far half: the nearest spot beside it is behind it.)
  const { walkers: [w] } = plan([a], { x: 970, y: 450 }, { known: knowing(40, 40, [0, 0, 40, 40]) });
  assert.ok(rest(w).x > 10 && rest(w).y < 10, JSON.stringify([w.why, rest(w)]));
});

test("let go on a foe in the next room, he goes up to the shut door near by, and does not stop at the wall between them", () => {
  const map = page(20, 12, [[10, 0, 10, 8], [10, 8, 10, 9, "door"], [10, 9, 10, 12]]), a = map.add("a", 8.5, 3.5), foe = map.add("foe", 11, 3.5);
  foe._source.disposition = foe.disposition = -1;
  const { walkers: [w] } = plan([a], { x: 1100, y: 350 });
  assert.equal(w?.why, "door");
});

test("where a long way to a shut door is the only one there is, he goes up to it", () => {
  const walls = [[10, 0, 10, 10], [1, 10, 18, 10], [20, 0, 20, 10], [0, 38, 20, 38], [20, 10, 20, 38], [0, 30, 1, 30, "door"], [1, 30, 18, 30], [18, 10, 18, 30]];
  const map = page(40, 40, walls), a = map.add("a", 13.5, 5.5), { walkers: [w] } = plan([a], { x: 650, y: 550 }, { known: knowing(40, 40, [0, 0, 40, 40]) });
  assert.deepEqual([w.why, Math.hypot(rest(w).x - 0.5, rest(w).y - 30) < 1], ["door", true]);
});

test("a hoped-for map is laid out only when it is reached: beyond a shut door on the ground he knows never the one with the unknown open too", () => {
  const known = knowing(20, 12, [0, 0, 20, 7]), asked = goal => {
    const map = page(20, 12, [[10, 0, 10, 1], [10, 1, 10, 2, "door"], [10, 2, 10, 12]]), a = map.add("a", 2.5, 4.5), ground = readMap([a], { known }), names = [];
    const { walkers: [w] } = plan([a], goal, { map: { at: g => { const it = ground.at(g); return { ...it, lay: (which, list) => { names.push(which); return it.lay(which, list); } }; } } });
    return [w.why, [...new Set(names)].filter(n => ["opened", "ajar"].includes(n))];
  };
  assert.deepEqual([asked({ x: 1550, y: 450 }), asked({ x: 450, y: 1050 })], [["door", ["opened"]], ["dark", ["opened", "ajar"]]]);
});

test("into ground he does not know he keeps to what he knows as far as that leads there, not straight into the dark from where he stands", () => {
  const map = page(20, 12, []), a = map.add("a", 1.5, 1.5);
  const { walkers: [w] } = plan([a], { x: 1850, y: 1050 }, { known: knowing(20, 12, [0, 0, 20, 3]) });
  assert.equal(w.why, "dark");
  assert.ok(rest(w).x > 14, JSON.stringify(rest(w)));
});

test("of a wall he has never seen nothing is told: neither a way that bends for it nor a No route", () => {
  // The goal lies on a ledge nobody gets onto, out in the dark; and once with a wall there as well.
  const known = knowing(20, 12, [0, 0, 8, 12]), ledge = [[13, 3, 17, 3], [17, 3, 17, 9], [17, 9, 13, 9], [13, 9, 13, 3]];
  const go = walls => { const map = page(20, 12, walls); return plan([map.add("a", 2.5, 6.5)], { x: 1550, y: 650 }, { known }); }, plain = go([]);
  assert.equal(plain.walkers[0].why, "dark");
  for (const dir of [1, 2, 0]) { const { walkers, stays } = go(ledge.map(c => [...c, dir])); assert.deepEqual([stays, walkers.map(w => [w.why, w.way])], [[], [["dark", plain.walkers[0].way]]]); }
  // Just beyond what he knows: also there an unseen wall leads him nowhere else.
  const near = walls => { const map = page(20, 12, walls); return plan([map.add("a", 2.5, 6.5)], { x: 1000, y: 650 }, { known }).walkers.map(w => [w.why, w.way]); };
  assert.deepEqual(near([[9, 0, 9, 12]]), near([]));
  // Nor by a teleport across the line there, a ring of them round the goal, or one-way walls that begin on the ground he knows.
  const past = (walls, regions) => { const map = page(20, 12, walls, regions); return plan([map.add("a", 2.5, 6.5)], { x: 1550, y: 650 }, { known }); };
  const ways = [past([], [[10, 2, 11, 11]]), past([], [[12, 3, 13, 10], [18, 3, 19, 10], [12, 3, 19, 4], [12, 9, 19, 10]]), ...[1, 2].map(dir => past([[7, 5, 12, 7, dir], [7, 8, 12, 6, dir]]))];
  assert.deepEqual(ways.map(({ walkers, stays }) => [stays, walkers.map(w => [w.why, w.way])]), ways.map(() => [[], [["dark", plain.walkers[0].way]]]));
});

test("a big token keeps out of a teleport also where core no longer says which of its points it tests", () => {
  const map = page(20, 12, [], [[8, 3, 10, 9]]), a = map.add("a", 3, 6, 2), { walkers: [w] } = plan([a], { x: 1600, y: 600 });
  assert.ok(rest(w).x > 15 && dry(w, map.regions[0]), JSON.stringify(w.way));
});

test("in one order with a man of a square, one of 1 x 2 keeps out of a teleport by his own size", () => {
  const map = page(20, 12, [], [[8, 6.7, 10, 10]]), { walkers } = plan([map.add("a", 3.5, 6), map.add("b", 3.5, 6, 1, 2)], { x: 1600, y: 600 });
  assert.deepEqual(walkers.map(w => [w.doc.id, rest(w).x > 14, dry(w, map.regions[0])]).sort(), [["a", true, true], ["b", true, true]]);
});

test("who stands on a stair walks off it, and the others keep out of it all the same", () => {
  const map = page(20, 12, [], [[8, 3, 10, 9]]), a = map.add("a", 9, 6), b = map.add("b", 3, 6);
  for (const docs of [[a, b], [b, a]]) {
    const { walkers, stays } = plan(docs, { x: 1600, y: 600 }), way = of => walkers.find(w => w.doc === of);
    assert.deepEqual(stays, []);
    assert.ok(dry(way(b), map.regions[0]), JSON.stringify(way(b).way));
    for (const w of [a, b].map(way)) assert.ok(rest(w).x > 14, JSON.stringify(w.way));
  }
});

test("hard ground on another floor is not measured", () => {
  const measured = level => {
    const map = page(20, 12, [], level === null ? [] : [[8, 3, 10, 9]]), a = map.add("a", 3.5, 6.5);
    let n = 0;
    a.object.measureMovementPath = () => { n++; return { cost: 5 }; };
    for (const r of map.regions) Object.assign(r, { behaviors: [{ system: { _getTerrainEffects() {} } }], includedInLevel: id => id === level });
    plan([a], { x: 1650, y: 650 });
    return n;
  };
  assert.deepEqual([measured("other"), measured("l") > 0], [measured(null), true]);
});

test("sent to the very line of a wall, he goes to the side he can get to, whichever way the hair falls", () => {
  // Rock below the line, a way in only from above, and the same upside down; a Large one and one of a square.
  for (const size of [2, 1]) for (const down of [false, true]) {
    const y = v => (down ? 8 - v : v), map = page(12, 8, [[4, 4, 9, 4], [4, 4, 4, 8], [9, 4, 9, 8]].map(([a, b, c, d]) => [a, y(b), c, y(d)])), a = map.add("a", 2, y(2), size);
    const { walkers, stays } = plan([a], { x: 650, y: 400 });
    assert.deepEqual([stays.length, walkers.length], [0, 1], `size ${size}${down ? ", upside down" : ""}: ${JSON.stringify(stays.map(s => s.why))}`);
    const p = rest(walkers[0]);
    assert.ok(Math.abs(p.x - 6.5) < 1.5 && Math.abs(p.y - 4) < 1.6 && (p.y < 4) !== down, JSON.stringify([size, down, p]));
  }
});

test("the nearest spot beside a place: as near as by looking through all he gets to, of two as near the one with the shorter walk, and soon known once he has looked round", () => {
  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), off = (body, p, to) => far(middleOf(body, p), to) + far(middleOf(body, p), p) / 100;
  let found = 0, none = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const r = seeded(seed), size = seed % 3 ? 1 : 2, body = bodyFor({ width: size }), n = v => 1 + Math.floor(r() * v), from = { x: 2, y: 2 }, to = { x: n(26) + 0.5, y: n(18) + 0.5 };
    const box = (w, h) => { const x = 4 + n(20), y = n(14); return rect(x, y, x + w, y + h); }, pocket = seed % 2 ? rect(to.x - 1, to.y - 1, to.x + 1, to.y + 1) : [];
    const made = makeSheet({ width: 30, height: 20, walls: [...rect(0, 0, 30, 20), ...(seed % 6 ? [] : rect(0.5, 0.5, 3.5, 3.5)), ...pocket, ...Array.from({ length: 12 }, () => box(r(), r())).flat()], foes: [[to.x - 0.5, to.y - 0.5, to.x + 0.5, to.y + 0.5], ...Array.from({ length: 5 }, () => { const x = 4 + n(20), y = n(14); return [x, y, x + 1, y + 1]; })],
      oneWay: seed % 4 ? [] : [[to.x - 1.5, 0, to.x - 1.5, 20, 2]], reach: size });
    const sheet = { ...made, looks: new Map() }, start = leave(sheet, body, from).at(-1), all = new Flood(sheet, body, start, { keep: true });
    now(all.run());
    const spots = all.met.map(c => all.point(c)).map(p => ({ p, d: off(body, p, to) })).filter(({ d }) => d <= 2.51), least = Math.min(...spots.map(s => s.d)), near = spots.filter(({ d }) => d < least + 1e-6).map(({ p }) => all.cost(p));
    let kept = 0;
    const run = Flood.prototype.run;
    Flood.prototype.run = function (...args) { kept += !!this.met; return run.apply(this, args); };
    try {
      const is = now(beside(sheet, { body, from }, to)), again = beside(sheet, { body, from }, to), what = `seed ${seed}`;
      assert.equal(kept, 0, what);
      assert.equal(!is, !spots.length, what);
      let steps = 0;
      while (!again.next().done) steps++;
      assert.ok(steps < 3, `${what}: ${steps} steps`);
      if (!is) { none++; continue; }
      found++;
      assert.ok(Math.abs(off(body, is, to) - least) < 1e-5 + 1 / FINE / 100, `${what}: ${off(body, is, to)}, not ${least}`);
      assert.ok(all.cost(is) <= Math.min(...near) * 1.05 + 500, `${what}: ${all.cost(is)}, not ${Math.min(...near)}`);
    } finally { Flood.prototype.run = run; }
  }
  assert.ok(found > 12 && none, `${found} found, ${none} not`);
});

test("a plan nobody waits for any more is given up", async () => {
  const hero = page(30, 30, []).add("a", 2.5, 2.5), ask = over => planTo([from(hero)], { x: 2750, y: 2750 }, { speed: 6, known: null, over });
  assert.equal(await ask(() => true), undefined);
  assert.equal((await ask(() => false)).walkers.length, 1);
});
