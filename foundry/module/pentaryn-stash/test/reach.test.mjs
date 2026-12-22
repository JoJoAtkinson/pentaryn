// Reach (plan 2.1): the sight fixtures copied from pentaryn-prompts, then the connected line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { connected, rayPasses, reachOf, sightPoints, wallSegment, wallSegmentsOf } from "../stash-core.mjs";
import { segmentT, DIR, DOOR, DOOR_STATE, SENSE } from "../core/sight.mjs";
import { CORRIDOR, IDS, member, party, token, wall } from "./fixtures/party.mjs";

const A = { x: 50, y: 50 }, B = { x: 50, y: 250 };
const W = (x0, y0, x1, y1, over = {}) => wallSegment({ c: [x0, y0, x1, y1], ...over });
const across = over => [W(0, 150, 100, 150, over)];

test("rayPasses: pentaryn-prompts' fixtures", () => {
  const win = W(0, 100, 200, 100, { dir: DIR.RIGHT });
  const table = [
    ["no walls", A, B, [], true],
    ["wall across", A, B, across(), false],
    ["wall beside", A, B, [W(100, 150, 200, 150)], true],
    ["an invisible wall does not block sight", A, B, across({ sight: SENSE.NONE }), true],
    ["open door", A, B, across({ door: DOOR.DOOR, ds: DOOR_STATE.OPEN }), true],
    ["closed door", A, B, across({ door: DOOR.DOOR }), false],
    ["locked door", A, B, across({ door: DOOR.DOOR, ds: DOOR_STATE.LOCKED }), false],
    ["closed secret door", A, B, across({ door: DOOR.SECRET }), false],
    ["one terrain (limited) wall", A, B, across({ sight: SENSE.LIMITED }), true],
    ["two terrain walls", A, B, [W(0, 120, 100, 120, { sight: SENSE.LIMITED }), W(0, 180, 100, 180, { sight: SENSE.LIMITED })], false],
    ["collinear wall", A, B, [W(50, 100, 50, 200)], true],
    ["wall ending at the ray's origin", { x: 0, y: 150 }, { x: 0, y: 300 }, [W(-50, 150, 50, 150)], true],
    ["one-way, from its open side", { x: 100, y: 50 }, { x: 100, y: 150 }, [win], true],
    ["one-way, from the other", { x: 100, y: 150 }, { x: 100, y: 50 }, [win], false],
    ["proximity wall, near", { x: 50, y: 100 }, { x: 50, y: 300 }, across({ sight: SENSE.PROXIMITY, threshold: 100 }), true],
    ["proximity wall, far", { x: 50, y: -100 }, { x: 50, y: 300 }, across({ sight: SENSE.PROXIMITY, threshold: 100 }), false],
    ["reverse proximity wall, far", { x: 50, y: -100 }, { x: 50, y: 300 }, across({ sight: SENSE.DISTANCE, threshold: 100 }), true],
  ];
  for (const [label, from, to, walls, want] of table) assert.equal(rayPasses(from, to, walls).clear, want, label);
});

test("wallSegmentsOf: raw walls of a scene, by level, thresholds in pixels, see-through ones dropped", () => {
  const scene = { grid: { size: 100, distance: 5 }, walls: [
    { _id: "w1", c: [0, 0, 1, 1], sight: 30, threshold: { sight: 10 }, levels: [] },
    { _id: "w2", c: [0, 0, 1, 1], sight: 20, threshold: { sight: null }, levels: ["up"] },
    { _id: "w3", c: [0, 0, 1, 1], sight: 20, levels: new Set(["down"]) },
    { _id: "w4", c: [0, 0, 1, 1], sight: 0, levels: [] },
  ] };
  const ids = levelId => wallSegmentsOf(scene, { levelId }).map(w => w.id);
  assert.deepEqual(ids("up"), ["w1", "w2"]);
  assert.deepEqual(ids("down"), ["w1", "w3"]);
  assert.deepEqual(ids(null), ["w1", "w2", "w3"]);
  assert.deepEqual(wallSegmentsOf(scene).map(w => w.threshold), [200, 0, 0]);
});

test("a pair: any clear line between centres or inset corners connects, in either direction", () => {
  const a = token(0, 0), b = token(0, 3);
  const at = (...walls) => walls.map(w => wallSegment(w));
  assert.equal(connected(a, b, at(wall(0, 2, 1, 2))), false, "wall over the whole square");
  assert.equal(connected(a, b, at(wall(0, 2, 0.7, 2))), true, "a gap by the right corner");
  assert.equal(connected(a, b, at(wall(-5, 2, 0.2, 2), wall(0.8, 2, 5, 2))), true, "a slit in the middle");
  const oneWay = at(wall(-5, 2, 5, 2, { dir: 1 }));
  assert.equal(connected(a, b, oneWay), connected(b, a, oneWay));
  assert.equal(connected(a, b, oneWay), true, "one of them sees the other: a line of sight");
});

test("a token drawn over a wall does not look out of its far side", () => {
  const over = [wallSegment(wall(0.6, -5, 0.6, 5))];
  assert.equal(sightPoints(token(0, 0), over).length, 3);
  assert.equal(connected(token(0, 0), token(3, 0), over), false);
  assert.equal(sightPoints(token(0, 0, { size: 0.5 }), []).length, 5);
});

const reach = (from, cut) => { const r = reachOf(IDS[from], cut); return { ...r, inReach: r.inReach.map(name), out: Object.fromEntries(Object.entries(r.out).map(([k, v]) => [name(k), v])) }; };
const name = id => Object.keys(IDS).find(k => IDS[k] === id);

test("chain: neighbours in a winding corridor are one group, whoever asks; nobody is visited twice", () => {
  for (const from of ["bram", "dell", "mira", "sol"]) {
    const r = reach(from, party());
    assert.deepEqual(r.inReach, ["bram", "dell", "mira", "sol"], from);
    assert.deepEqual(r.out, {});
  }
  assert.deepEqual(reachOf(IDS.bram, party()).via, { [IDS.dell]: IDS.bram, [IDS.mira]: IDS.dell, [IDS.sol]: IDS.mira });
  const loop = reach("bram", party({ walls: [] }));
  assert.deepEqual(loop.inReach, ["bram", "dell", "mira", "sol"]);
});

test("the middle one steps away, logs out, or a door shuts: the far side is cut off", () => {
  const with_ = (key, over) => party({ members: party().members.map(m => (m.id === IDS[key] ? { ...m, ...over } : m)) });
  assert.deepEqual(reach("bram", with_("dell", { tokens: [token(20, 20)] })).out, { dell: "NO_SIGHT", mira: "NO_SIGHT", sol: "NO_SIGHT" });
  assert.deepEqual(reach("bram", with_("dell", { online: false })).out, { dell: "OFFLINE", mira: "NO_SIGHT", sol: "NO_SIGHT" });
  const door = ds => party({ walls: [...CORRIDOR, wall(4, 3, 5, 3, { door: 1, ds })] });
  assert.deepEqual(reach("bram", door(1)).inReach, ["bram", "dell", "mira", "sol"]);
  assert.deepEqual(reach("bram", door(0)).inReach, ["bram", "dell"]);
  assert.deepEqual(reach("sol", door(0)).inReach, ["mira", "sol"]);
});

test("every reason, and the asker's own", () => {
  const cut = party({ walls: [], members: [
    member("bram", { tokens: [token(0, 0, { level: "up" })] }),
    member("dell", { tokens: [token(1, 0, { level: "down" })] }),
    member("mira", { tokens: [token(1, 0, { scene: IDS.other })] }),
    member("sol", { tokens: [] }),
    member("far", { tokens: [token(1, 1, { level: "up" }), token(2, 1, { level: "up" })] }),
  ] });
  assert.deepEqual(reach("bram", cut).out, { dell: "OTHER_LEVEL", mira: "OTHER_MAP", sol: "NO_TOKEN", far: "MANY_TOKENS" });
  const alone = reach("sol", cut);
  assert.equal(alone.code, "NO_TOKEN");
  assert.deepEqual(alone.inReach, ["sol"]);
  assert.deepEqual(alone.out, { bram: "NO_SIGHT", dell: "NO_SIGHT", mira: "NO_SIGHT", far: "MANY_TOKENS" });
  const stranger = reachOf("nobody", cut);
  assert.equal(stranger.code, "NOT_PINNED");
  assert.deepEqual(stranger.inReach, []);
});

test("walls of another level do not count", () => {
  const cut = party({ walls: [wall(-5, 2, 5, 2, { levels: ["down"] })], members: [
    member("bram", { tokens: [token(0, 0, { level: "up" })] }), member("dell", { tokens: [token(0, 3, { level: "up" })] })] });
  assert.deepEqual(reach("bram", cut).inReach, ["bram", "dell"]);
});

test("a big map is quick: seven tokens among 1,600 walls", () => {
  const walls = Array.from({ length: 1600 }, (_, i) => wall((i % 40) * 2 + 0.95, Math.floor(i / 40) * 2 + 0.95, (i % 40) * 2 + 1.9, Math.floor(i / 40) * 2 + 0.95));
  const members = ["bram", "dell", "mira", "sol", "far"].map((k, i) => member(k, { tokens: [token(i * 15, (i % 2) * 60)] }));
  const t0 = performance.now();
  reachOf(IDS.bram, party({ members, walls }));
  assert.ok(performance.now() - t0 < 500);
});

/** connected() as it was: every wall of the map against every pair of points. */
function connectedByAll(a, b, walls, gridSize) {
  const pa = sightPoints(a, walls, gridSize), pb = sightPoints(b, walls, gridSize);
  return pa.some(p => pb.some(q => rayPasses(p, q, walls).clear || rayPasses(q, p, walls).clear));
}

test("only the walls round the two tokens are looked at: the same answer as with all of them, on every kind", () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = list => list[Math.floor(rnd() * list.length)];
  const tally = { yes: 0, no: 0, threshold: 0 };
  for (let n = 0; n < 6000; n++) {
    // on the grid's lines, on half squares, or anywhere
    const step = pick([100, 50, 0.01]), at = max => Math.round((rnd() * max) / step) * step;
    const walls = Array.from({ length: 5 + Math.floor(rnd() * 40) }, () => {
      const sight = pick([SENSE.NORMAL, SENSE.NORMAL, SENSE.LIMITED, SENSE.PROXIMITY, SENSE.DISTANCE]);
      const x = at(2000), y = at(1400), long = pick([100, 100, 300, 1500]), way = pick(["h", "v", "any"]);
      return wallSegment({ c: [x, y, way === "v" ? x : x + (way === "h" ? long : (rnd() - 0.5) * 2 * long), way === "h" ? y : y + (way === "v" ? long : (rnd() - 0.5) * 2 * long)],
        sight, dir: pick([0, 0, DIR.LEFT, DIR.RIGHT]), door: pick([0, 0, DOOR.DOOR, DOOR.SECRET]), ds: pick([DOOR_STATE.CLOSED, DOOR_STATE.OPEN, DOOR_STATE.LOCKED]),
        threshold: sight >= SENSE.PROXIMITY ? pick([0, 60, 200, 500, 2500]) : 0 });
    });
    const size = () => pick([50, 100, 100, 200, 300]);
    const a = { x: at(2000), y: at(1400), w: size(), h: size() }, b = rnd() < 0.5 ? { x: at(2000), y: at(1400), w: size(), h: size() } : { x: a.x + at(500), y: a.y + at(300), w: size(), h: size() };
    const want = connectedByAll(a, b, walls, 100);
    assert.equal(connected(a, b, walls, 100), want, JSON.stringify({ n, a, b, walls }));
    tally[want ? "yes" : "no"]++;
    // did a threshold decide it? then it is a case the box could have got wrong
    if (want !== connectedByAll(a, b, walls.map(w => ({ ...w, threshold: 0 })), 100)) tally.threshold++;
  }
  for (const [what, times] of Object.entries(tally)) assert.ok(times > 100, `${what}: ${times}`);
});

test("why the box is enough: a wall no ray crosses is passed over, near its threshold or not", () => {
  const p = { x: 0, y: 0 }, q = { x: 100, y: 0 };
  for (const sight of Object.values(SENSE)) for (const threshold of [0, 10, 1e6]) {
    const beside = wallSegment({ c: [0, 5, 100, 5], sight, threshold });
    assert.equal(segmentT(p, q, beside.a, beside.b), null);
    assert.equal(rayPasses(p, q, [beside]).clear, true);
  }
});
