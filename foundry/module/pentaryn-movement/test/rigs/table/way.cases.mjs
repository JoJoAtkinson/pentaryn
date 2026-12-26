/**
 * The new core's sheet (../../way) against Foundry's own wall test, on every map the table has, doors and one-way walls
 * changed at random: no way it draws and no straight line it calls open meets a wall core knows; where it says a line is
 * shut and core does not, a wall stands within a hair; one-way walls agree both ways; and what core's own steps from
 * square to square reach, a way reaches. Then what else the adapter reads: foes, ground, regions, heights, who
 * asks. Needs the installed app: node --experimental-vm-modules --test test/rigs/table/way.cases.mjs (SEED=47110: other changes)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { seeded } from "./globals.mjs";
import { Hand } from "./hand.mjs";
import { BUILDS } from "./key/builds.mjs";
import { mapOf, stationIds } from "./maps.mjs";
import { Table } from "./table.mjs";
import { noVault } from "./vault.mjs";
import { CHIEF, GM, HERO, PLAYER, SCENE, world } from "./worlds.mjs";

const file = name => fileURLToPath(new URL(`../../../way/${name}.mjs`, import.meta.url));

/** Sit a player down at a map: { table, bot, a, scene, token, doc, engine }. */
async function sit(map, { at: [x, y] = [0, 0], hero = {}, heroes = [], others = [], ...more } = {}) {
  const docs = world({ grid: map.grid, width: map.width, height: map.height, padding: map.padding, walls: map.walls, regions: map.regions, ...more, heroes: [{ name: "Hero 1", owner: "a", x, y, ...hero }, ...heroes] });
  const table = await Table.open({ world: docs, others }), bot = await table.sit(GM, { name: "bot", canvas: false }), a = await table.sit(PLAYER.a, { name: "a" });
  const load = async who => Object.assign({}, ...await Promise.all(["read", "sheet", "search", "rest", "bodies"].map(async n => ({ ...await who.realm.module(file(n)) }))));
  const engine = await load(a);
  const token = a.token(HERO(1));
  return { table, bot, a, engine, load, token, doc: token.document, scene: bot.game.scenes.get(SCENE),
    hit: (p, q) => token.checkCollision(a.data(q), { origin: a.data(p), type: "move", mode: "any" }) };
}
const told = async ({ table, a }, change) => { const was = a.game.scenes.get(SCENE).walls.size, now = () => JSON.stringify([...a.game.scenes.get(SCENE).walls].map(w => [w.id, w.c, w.dir, w.door, w.ds])), before = now(); await Promise.all([change(), table.until(() => now() !== before || was !== a.game.scenes.get(SCENE).walls.size, 20000)]); };

/** A hall full of walls at any angle, on the lines, the half lines and off both, most of them one-way: where a hair decides. */
function thicket(G, seed) {
  const rand = seeded(seed), W = 14, H = 12, at = n => (rand() < 0.5 ? (Math.floor(rand() * n * 2) / 2) * G : rand() * n * G), pad = [Math.ceil(W * 0.25) * G, Math.ceil(H * 0.25) * G];
  const walls = Array.from({ length: 60 }, (_, k) => { const p = [at(W), at(H)], L = (0.5 + rand() * 3) * G, turn = k % 2 ? rand() * 6.3 : (Math.floor(rand() * 4) * Math.PI) / 2; return { c: [p[0], p[1], p[0] + L * Math.cos(turn), p[1] + L * Math.sin(turn)].map((v, i) => Math.round(v) + pad[i % 2]), move: 20, sight: 20, dir: k % 5 ? 1 + (k % 2) : 0 }; });
  return { grid: G, width: W * G, height: H * G, padding: 0.25, walls, regions: [] };
}
const SEED = +(process.env.SEED ?? 500);
const MAPS = [...[100, 100, 150, 75, 70].map((G, i) => [`thicket ${i} at ${G}`, () => thicket(G, SEED + 90 + i)]), ...(noVault() ? [] : ["vault", "vault:open"].map(m => [m, () => mapOf(m)])), ...stationIds().map(id => [id, () => mapOf(id)]),
  ...[["tunnel", 3], ["corridor2", 4], ["hard", 5], ["deadEnd", 6]].map(([sim, seed]) => [`sim ${sim}`, () => mapOf({ sim, seed })]),
  ...Object.keys(BUILDS).flatMap((b, i) => [1, 2].map(n => [`${b} ${n}`, () => BUILDS[b](seeded(i * 31 + n), 18, 22).grid.table(100)]))];

test("ways, lines and steps as core's wall test has them, on every map, doors and one-way walls changed at random", async () => {
  const sum = { maps: 0, lines: 0, open: 0, ways: 0, legs: 0, squares: 0, oneWay: 0, narrower: 0 }, wrong = [];
  for (const [n, [name, make]] of MAPS.entries()) {
    const map = make(), t = await sit(map), { a, scene, engine: { now, wayFor, readGround, pricesFor, line, stops, cellAt, middle, Flood }, doc } = t, rand = seeded(SEED + n), under = k => Math.floor(rand() * k), G = map.grid;
    for (let round = 0; round < 3; round++) {
      if (round) for (let k = 0; k < 6; k++) {
        const walls = [...scene.walls], w = walls[under(walls.length)], door = walls.filter(x => x.door)[0] && walls.filter(x => x.door)[under(walls.filter(x => x.door).length)];
        // A door elsewhere in its three states, a wall that becomes a door or a one-way wall, one off the grid.
        const at = { x: a.g.canvas.dimensions.sceneRect.x + under(map.width), y: a.g.canvas.dimensions.sceneRect.y + under(map.height) }, turn = rand() * 6.3, L = (1 + rand() * 3) * G;
        await told(t, [() => (door ?? w).update(t.bot.data(door ? { ds: (door.ds + 1 + under(2)) % 3 } : { door: 1, ds: 1 })), () => w.update(t.bot.data({ door: 1 + under(2), ds: under(3) === 1 ? 1 : 0, dir: 0 })), () => w.update(t.bot.data({ dir: ((w.dir || 0) + 1 + under(2)) % 3 })),
          () => scene.createEmbeddedDocuments("Wall", t.bot.data([{ c: [at.x, at.y, Math.round(at.x + L * Math.cos(turn)), Math.round(at.y + L * Math.sin(turn))], move: 20, sight: 20, dir: under(3) }]))][k % 4]);
      }
      const g = readGround([doc]), { sheet, toPixels } = g, body = g.bodies.get(doc.id), fine = pricesFor(sheet, { room: 0, width: 1, height: 1 }), prices = pricesFor(sheet, body);
      const centre = p => { const q = toPixels(p, doc); return { x: q.x + G / 2, y: q.y + G / 2 }; }, spot = () => ({ x: rand() * sheet.width, y: rand() * sheet.height });
      const say = text => wrong.push(`${name}, round ${round}: ${text}`), px = p => `${Math.round(centre(p).x)},${Math.round(centre(p).y)}`;
      for (let k = 0; k < 1500; k++) {
        const p = middle(sheet, cellAt(sheet, spot())), far = k % 3 ? 1.5 / 16 : 3, q = middle(sheet, cellAt(sheet, { x: Math.min(sheet.width - 0.1, Math.max(0.1, p.x + (rand() - 0.5) * 2 * far)), y: Math.min(sheet.height - 0.1, Math.max(0.1, p.y + (rand() - 0.5) * 2 * far)) }));
        if (p.x === q.x && p.y === q.y) continue;
        const ours = line(sheet, fine, p, q) < Infinity, core = !t.hit(centre(p), centre(q));
        sum.lines++; if (ours) sum.open++;
        if (ours && !core) say(`open to us, shut to core: ${px(p)} to ${px(q)}`);
        const one = !!sheet.one && stops(sheet, p, q);
        if (one) { sum.oneWay++; if (core) say(`a one-way wall stops us, not core: ${px(p)} to ${px(q)}`); }
        if (!ours && core && !one) {
          // Ours is shut by a wall a hair from the line: some tiny square on it (or the next, which it cuts) says so.
          const n = 200, near = Array.from({ length: n + 1 }, (_, m) => ({ x: p.x + ((q.x - p.x) * m) / n, y: p.y + ((q.y - p.y) * m) / n })).some(s => sheet.d[cellAt(sheet, s)] < 0.0445 + 0.0884);
          if (!near) say(`shut to us, open to core, no wall near: ${px(p)} to ${px(q)}`);
        }
      }
      // Ways, as they would be written: whole pixels, leg by leg.
      const open = () => { for (let k = 0; k < 400; k++) { const p = { x: under(sheet.width) + 0.5, y: under(sheet.height) + 0.5 }; if (prices[cellAt(sheet, p)]) return p; } return null; };
      const from = open(), reach = from && new Flood(sheet, body, from);
      if (!from) continue;
      now(reach.run());
      // (Beside a one-way wall the goal itself counts, not the middle of its tiny square: then a full look of its own.)
      const met = (to, who = body) => { if (!sheet.one && who === body) return reach.cost(to) < Infinity; const own = new Flood(sheet, who, from, { to }); now(own.run({ until: [to] })); return own.cost(to) < Infinity; };
      for (let k = 0; k < 12; k++) {
        const to = open(), there = met(to), way = now(wayFor(sheet, body, from, to)), fight = k % 3 ? null : now(wayFor(sheet, body, from, to, { squares: true }));
        if (!!way !== there) say(`way ${px(from)} to ${px(to)}: ${!!way}, a full look ${!way}`);
        for (const w of [way, fight]) {
          if (!w) continue;
          sum.ways++;
          for (let m = 1; m < w.length; m++) { sum.legs++; if (t.hit(centre(w[m - 1]), centre(w[m]))) say(`a way through a wall: ${px(w[m - 1])} to ${px(w[m])}`); }
        }
      }
      // What core's steps from middle to middle reach, his body aside.
      const { width: W, height: H } = sheet, been = new Uint8Array(W * H), key = p => Math.floor(p.y) * W + Math.floor(p.x), queue = [from];
      been[key(from)] = 1;
      if (W * H < 1600) {
        for (const p of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const q = { x: p.x + dx, y: p.y + dy };
          if (q.x < 0 || q.y < 0 || q.x >= W || q.y >= H || been[key(q)] || t.hit(centre(p), centre(q))) continue;
          been[key(q)] = 1; queue.push(q);
        }
        for (const q of queue) { sum.squares++; if (prices[cellAt(sheet, q)] && reach.cost(q) === Infinity) sum.narrower++; }
        for (const q of queue) if (prices[cellAt(sheet, q)] && reach.cost(q) === Infinity) { if (!met(q, { ...body, room: 0.045 })) say(`core reaches ${px(q)}, nobody does here`); break; }
      }
    }
    sum.maps++;
    t.table.close();
  }
  console.log(JSON.stringify(sum));
  assert.deepEqual(wrong.slice(0, 25), [], `${wrong.length} wrong`);
});

test("foes, the dead, the hidden and the unseen; ground, regions, heights and doors as the asker knows them", async () => {
  // A hall of 20 x 12 with a wall across it at x = 10, passed at rows 1 (a gap), 4 (a door), 7 (a secret door) and 10 (one-way, eastward).
  const G = 100, bar = (y0, y1, more = {}) => ({ c: [10 * G, y0 * G, 10 * G, y1 * G], move: 20, sight: 20, ...more }), D = "door000000000001", S = "secret0000000001";
  const walls = [bar(0, 1), bar(2, 4), bar(4, 5, { _id: D, door: 1, ds: 0 }), bar(5, 7), bar(7, 8, { _id: S, door: 2, ds: 0 }), bar(8, 10), bar(10, 11, { dir: 1 }), bar(11, 12)];
  const map = { grid: G, width: 20 * G, height: 12 * G, padding: 0.25, walls: walls.map(w => ({ ...w, c: w.c.map((v, i) => v + (i % 2 ? 3 : 5) * G) })),
    regions: [{ name: "stairs", at: [3 + 0, 5 + 14, 2, 2], teleport: 2 }, { name: "landing", at: [3 + 10, 5 + 18, 1, 1] }, { name: "mud", at: [3 + 5, 5 + 2, 3, 2], terrain: 3 }] };
  const npc = (name, r, c, more = {}) => ({ name, owner: null, type: "npc", disposition: -1, x: (c + 5) * G, y: (r + 3) * G, ...more });
  const t = await sit(map, { at: [7 * G, 7 * G], tokenVision: true, heroes: [npc("Foe", 6, 5), npc("Dead", 6, 7, { hp: 0 }), npc("Lurker", 8, 5, { hidden: true }), npc("Ogre", 2, 15, { size: 2 }), { ...npc("Friend", 6, 3), disposition: 1 }, npc("Unseen", 9, 17)] });
  const { a, bot, scene, doc, engine: { readGround, now, wayFor, wayToDoor, cellAt } } = t, at = (r, c) => ({ x: c + 0.5, y: r + 0.5 });
  // (He stands in row 4, column 2 of the map.)
  a.explored = p => p.x < 21 * G;                                // he has not seen the far east, nor who stands there
  await t.table.run(200);
  let g = readGround([doc]);
  const shut = (r, c) => g.sheet.d[cellAt(g.sheet, at(r, c))] === 0, here = g.toSquares({ x: 7.5 * G, y: 7.5 * G });
  assert.deepEqual([here, g.toPixels(here, doc), g.sheet.width, g.sheet.height], [{ x: 2.5, y: 4.5 }, { x: 7 * G, y: 7 * G }, 20, 12].map(v => a.data(v)));
  assert.deepEqual([shut(6, 5), shut(6, 7), shut(8, 5), shut(6, 3)], [true, false, false, false], "the foe; not the dead, the hidden, the friend");
  assert.equal(shut(9, 17), true, "ground he has not seen");
  a.explored = () => true;                                       // he has been there, and does not see who stands there now
  a.token(HERO(7)).visible = false;
  g = readGround([doc]);
  assert.equal(shut(9, 17), false, "a foe he cannot see is not given away");
  assert.deepEqual([g.sheet.slow[5 * 20 + 2], g.sheet.slow[7 * 20 + 3], g.sheet.slow[5 * 20 + 4]], [3, 3, 1]);
  assert.deepEqual([...g.doors].map(d => d.id), [D], "of the secret door not a word");

  const body = g.bodies.get(doc.id), go = (from, to) => now(wayFor(g.sheet, body, from, to)), cross = w => w && w.map((p, k) => k && (w[k - 1].x - 10) * (p.x - 10) < 0 ? w[k - 1].y + ((10 - w[k - 1].x) * (p.y - w[k - 1].y)) / (p.x - w[k - 1].x) : null).filter(Boolean).map(Math.floor);
  assert.deepEqual([...cross(go(at(9, 8), at(9, 12)))], [10], "east by the one-way wall");
  assert.deepEqual([...cross(go(at(9, 12), at(9, 8)))], [1], "west by the gap");
  await told(t, () => scene.walls.find(w => w.c[1] === 3 * G).update(bot.data({ c: [15 * G, 3 * G, 15 * G, 5 * G] })));
  g = readGround([doc]);
  assert.equal(go(at(9, 12), at(9, 8)), null);
  const upTo = now(wayToDoor(g.sheet, g.ajar(), g.doors, body, at(9, 12), at(9, 8)));
  assert.equal(upTo.why, "door");
  assert.ok(upTo.points.at(-1).x > 10 && upTo.points.at(-1).x < 10.4);
  await told(t, () => scene.walls.get(D).update(bot.data({ ds: 1 })));
  g = readGround([doc]);
  assert.deepEqual([...cross(go(at(9, 12), at(9, 8)))], [4], "by the door, now open");

  // The stairs: round them, unless the goal is there; a Large one too, who covers four squares.
  const through = w => w.some((p, k) => k && Array.from({ length: 50 }, (_, m) => ({ x: w[k - 1].x + ((p.x - w[k - 1].x) * m) / 50, y: w[k - 1].y + ((p.y - w[k - 1].y) * m) / 50 })).some(q => q.x > 14 && q.x < 16 && q.y > 0 && q.y < 2));
  assert.equal(through(go(at(1, 12), at(1, 18))), false);
  g = readGround([doc], { goal: { x: 20.5 * G, y: 4.5 * G } });
  assert.ok(through(go(at(1, 12), at(1, 15))));

  // A wall over his head (Wall Height's test, put where it puts it).
  const proto = a.g.foundry.canvas.geometry.ClockwiseSweepPolygon.prototype, own = proto._testEdgeInclusion;
  proto._testEdgeInclusion = function (edge, types) { const h = edge.object?.flags?.["wall-height"]; const who = this.config.source?.object?.document; return own.call(this, edge, types) && !(h && who && who.elevation < h.bottom); };
  await told(t, () => scene.createEmbeddedDocuments("Wall", bot.data([{ c: [11 * G, 3 * G, 11 * G, 15 * G], move: 20 }])));
  g = readGround([doc]);
  assert.equal(go(at(9, 5), at(9, 7)), null);
  const high = scene.walls.find(w => w.c[0] === 11 * G && w.c[2] === 11 * G);
  high.update(bot.data({ flags: { "wall-height": { bottom: 10, top: 20 } } }));
  await t.table.until(() => a.game.scenes.get(SCENE).walls.get(high.id).flags["wall-height"], 5000);
  g = readGround([doc]);
  assert.ok(go(at(9, 5), at(9, 7)), "it hangs over him");
  t.table.close();
});

test("what the asker is not told: a shut door he has not seen, a foe on another floor, ground in a hidden region; and for the GM a hidden foe", async () => {
  // A hall of 20 x 12: across it at x = 10 a wall with a shut door he has seen, at x = 18 one with a shut door he has not.
  const G = 100, bar = (x, y0, y1, more = {}) => ({ c: [(x + 5) * G, (y0 + 3) * G, (x + 5) * G, (y1 + 3) * G], move: 20, sight: 20, ...more }), D = "door000000000001", E = "door000000000002";
  const map = { grid: G, width: 20 * G, height: 12 * G, padding: 0.25, walls: [bar(10, 0, 4), bar(10, 4, 5, { _id: D, door: 1, ds: 0 }), bar(10, 5, 12), bar(18, 0, 4), bar(18, 4, 5, { _id: E, door: 1, ds: 0 }), bar(18, 5, 12)],
    regions: [{ name: "bog", at: [3 + 8, 5 + 2, 2, 2], terrain: 3, hidden: true }, { name: "pit", at: [3 + 1, 5 + 6, 1, 2], terrain: 5 }] };
  const npc = (name, r, c, more = {}) => ({ name, owner: null, type: "npc", disposition: -1, x: (c + 5) * G, y: (r + 3) * G, ...more });
  const t = await sit(map, { at: [7 * G, 7 * G], tokenVision: true, heroes: [npc("Lurker", 6, 5, { hidden: true }), npc("Upstairs", 2, 3, { up: true }), npc("Foe", 10, 3)] }), { a, doc, engine } = t, at = (r, c) => ({ x: c + 0.5, y: r + 0.5 });
  a.explored = p => p.x < 21 * G;
  await t.table.run(200);
  // (Core's own behaviour has no "nobody may enter"; another module's says so like this.)
  [...[...t.token.document.parent.regions].find(r => r.name === "pit").behaviors][0].system._getTerrainEffects = () => a.data([{ name: "difficulty" }]).map(e => Object.assign(e, { difficulty: Infinity }));
  const shut = (g, r, c) => g.sheet.d[engine.cellAt(g.sheet, at(r, c))] === 0;
  let g = engine.readGround([doc]);
  assert.deepEqual([...g.doors].map(d => d.id), [D], "the door in the far wall is a wall, and not spoken of");
  const over = (sheet, from, to) => engine.now(engine.wayFor(sheet, g.bodies.get(doc.id), from, to));
  assert.ok(over(g.ajar(), at(4, 8), at(4, 12)) && !over(g.sheet, at(4, 8), at(4, 12)));
  const past = engine.now(engine.wayToDoor(g.sheet, g.ajar(), g.doors, g.bodies.get(doc.id), at(4, 12), at(4, 19)));
  assert.equal(past.why, "dark", "of the wall and the door he has not seen not a word");
  assert.ok(past.points.at(-1).x > 15.5 && past.points.at(-1).x <= 16, `as far as he knows: ${past.points.at(-1).x}`);
  assert.deepEqual([shut(g, 6, 5), shut(g, 2, 3), shut(g, 10, 3)], [false, false, true], "the hidden, the one upstairs, the foe");
  assert.deepEqual([shut(g, 1, 6), shut(g, 1, 7), shut(g, 1, 5), shut(g, 2, 6)], [true, true, false, false], "ground nobody may enter, and round it");
  assert.equal(g.sheet.slow?.[8 * 20 + 2] ?? 1, 1, "of the hidden bog not a word");

  const chief = await t.table.sit(CHIEF, { name: "chief" }), gm = await t.load(chief), theirs = chief.token(HERO(1)).document;
  g = gm.readGround([theirs]);
  assert.deepEqual([shut(g, 6, 5), shut(g, 2, 3), shut(g, 10, 3)], [false, false, true], "the GM's drag neither");
  assert.deepEqual([...g.doors].map(d => d.id).sort(), [D, E], "he knows every door");
  t.table.close();
});

test("asked what an order would do for one who stands where the asker has never been: that he comes, not by what way", async () => {
  const G = 100, map = { grid: G, width: 20 * G, height: 12 * G, padding: 0.25, walls: [{ c: [15 * G, 3 * G, 15 * G, 14 * G], move: 20, sight: 20 }], regions: [] };
  const t = await sit(map, { at: [7 * G, 7 * G], tokenVision: true, heroes: [{ name: "Friend", owner: "b", x: 20 * G, y: 5 * G }] }), { a } = t, x = 10.5 * G, y = 8.5 * G;
  a.explored = p => p.x < 15 * G;
  await t.table.run(200);
  const [hero] = (await a.api.plan(a.data({ how: "one", token: HERO(2), x, y }))).walkers, [own] = (await a.api.plan(a.data({ how: "here", x, y }))).walkers;
  assert.deepEqual([...hero.way].map(p => [p.x, p.y]), [[x, y]]);
  assert.ok(own.way.length > 1);
  t.table.close();
});

test("a body as the token and the creature are: its size on the sheet, an ooze, a big one, a ghost; a Large keeps all four squares off a teleport", async () => {
  const G = 100, map = { grid: G, width: 20 * G, height: 12 * G, padding: 0.25, walls: [], regions: [{ name: "stairs", at: [3 + 5, 5 + 8, 2, 2], teleport: 2 }, { name: "landing", at: [3 + 10, 5 + 18, 1, 1] }] };
  const other = (name, c, more) => ({ name, owner: "a", x: (c + 5) * G, y: (10 + 3) * G, ...more });
  const t = await sit(map, { at: [6 * G, 8 * G], hero: { size: 2, body: "lg" }, heroes: [other("Small", 1, { body: "sm" }), other("Medium", 2, { body: "med" }), other("Ooze", 3, { type: "npc", body: "lg", size: 2, creature: "ooze" }), other("Beast", 6, { type: "npc", body: "med", creature: "beast" })] });
  const { a, doc, engine: { bodyOf, readGround, now, wayFor } } = t, feet = n => +(bodyOf(a.token(HERO(n)).document).room * 10).toFixed(6);
  assert.deepEqual([1, 2, 3, 5].map(feet), [4, 1, 1.5, 1.5]);
  assert.ok(feet(4) <= 1, `an ooze passes nearly anything: ${feet(4)}`);
  assert.deepEqual([bodyOf(doc).throughWalls, bodyOf(doc, { ghost: true }).throughWalls, readGround([doc]).bodies.get(doc.id).throughWalls, readGround([doc], { ghost: true }).bodies.get(doc.id).throughWalls].map(Boolean), [false, true, false, true]);
  // From the west to the east of the stairs, whose middle row is his own: no middle of a square of his comes in, which is when core sends him off.
  const g = readGround([doc]), from = { x: 4, y: 6 }, to = { x: 14, y: 6 }, w = now(wayFor(g.sheet, g.bodies.get(doc.id), from, to));
  for (let k = 1; k < w.length; k++) for (let m = 0; m <= 50; m++) {
    const x = w[k - 1].x + ((w[k].x - w[k - 1].x) * m) / 50, y = w[k - 1].y + ((w[k].y - w[k - 1].y) * m) / 50;
    for (const [i, j] of [[-0.5, -0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5]]) assert.ok(!(x + i > 8.02 && x + i < 9.98 && y + j > 5.02 && y + j < 6.98), `in by a corner at ${x.toFixed(2)}, ${y.toFixed(2)}`);
  }
  t.table.close();
});

test("a Huge and a Gargantuan pass a gap of theirs and no narrower one; who stands in a teleport walks out of it; ground others stand on costs double; by Wall Height who is above a wall is not held by it, whoever is asked first", async () => {
  const G = 100, W = (c, more = {}) => ({ c: c.map((v, i) => (v + (i % 2 ? 4 : 6)) * G), move: 20, sight: 20, ...more }), at = (c, r, more = {}) => ({ x: (c + 6) * G, y: (r + 4) * G, ...more });
  const gaps = [1.7, 2, 2.7, 3], walls = gaps.flatMap((g, i) => [W([5 * i + 5, 0, 5 * i + 5, 4]), W([5 * i + 5, 4 + g, 5 * i + 5, 14])]);
  let t = await sit({ grid: G, width: 24 * G, height: 14 * G, padding: 0.25, walls, regions: [] }, { at: [7 * G, 8 * G], hero: { size: 3 }, heroes: [{ name: "Garg", owner: "a", size: 4, ...at(1, 4) }] });
  for (const [n, half, passes] of [[1, 1.5, [false, true, true, true]], [2, 2, [false, false, false, true]]]) {
    const d = t.a.token(HERO(n)).document, { readGround, now, wayFor } = t.engine, g = readGround([d]), body = g.bodies.get(d.id);
    // From one side of each wall to the other, by the gap or not at all.
    assert.deepEqual(gaps.map((_, i) => !!now(wayFor(g.sheet, body, { x: 5 * i + (i ? 2.5 : half + 0.2), y: 8 }, { x: 5 * i + 7.5, y: 8 }))), passes, d.name);
  }
  t.table.close();

  // He stands on the stairs himself; between him and the goal two rows, one of them full of strangers.
  t = await sit({ grid: G, width: 24 * G, height: 14 * G, padding: 0.25, walls: [W([4, 2, 20, 2]), W([4, 4, 20, 4])], regions: [{ name: "stairs", at: [4 + 2, 6 + 1, 2, 2], teleport: 2 }, { name: "landing", at: [4 + 12, 6 + 20, 1, 1] }] },
    { at: [7 * G, 6 * G], heroes: [6, 7, 8, 9, 10, 11, 12].map(c => ({ name: `Stranger ${c}`, owner: null, type: "npc", disposition: 0, ...at(c, 2) })) });
  const { readGround, now, wayFor } = t.engine, g = readGround([t.doc]), way = now(wayFor(g.sheet, g.bodies.get(t.doc.id), { x: 1.5, y: 2.5 }, { x: 21.5, y: 2.5 }));
  assert.ok(way, "out of the stairs he stands on");
  assert.ok([7, 9, 11].every(x => { const k = way.findIndex((p, i) => i && way[i].x >= x), p = way[k - 1], q = way[k]; return p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x) >= 2.9; }), `beside the strangers, not over them: ${JSON.stringify(way)}`);
  assert.deepEqual([g.sheet.slow[2 * 24 + 8], g.sheet.slow[3 * 24 + 8]], [2, 1]);
  t.table.close();

  t = await sit({ grid: G, width: 24 * G, height: 14 * G, padding: 0.25, walls: [W([10, 0, 10, 14], { flags: { "wall-height": { bottom: 0, top: 5 } } })], regions: [] }, { at: [7 * G, 8 * G], heroes: [{ name: "High", owner: "a", fly: true, ...at(1, 6) }], others: ["wall-height"] });
  for (const n of [1, 2, 1]) {
    const d = t.a.token(HERO(n)).document, { sheet, bodies } = t.engine.readGround([d]);
    assert.equal(!!t.engine.now(t.engine.wayFor(sheet, bodies.get(d.id), { x: 1.5, y: 4.5 }, { x: 15.5, y: 4.5 })), n === 2, d.name);
  }
  t.table.close();
});

test("what a player has explored is asked in slices, once in a drag however many steps the pointer takes", async () => {
  const G = 100, t = await sit({ grid: G, width: 40 * G, height: 40 * G, padding: 0.25, walls: [], regions: [] }, { at: [15 * G, 15 * G], tokenVision: true }), hand = new Hand(t.a), cells = 40 * 40 * 16;
  let asked = 0;
  t.a.explored = () => (asked++, true);
  assert.ok([...t.engine.knownGround(t.a.g.canvas.scene)].length > 10, "in slices");
  assert.equal(asked, cells);
  asked = 0;
  // (Counted from one letting go to the next: as he comes to rest under the pointer his map is read for the next drag.)
  for (const drags of [1, 2]) {
    const c = t.token.center, p = { x: c.x, y: c.y };
    await hand.drag(p, { x: p.x + 6 * G, y: p.y }, { via: [1, 2, 3, 4, 5].map(n => ({ x: p.x + n * G, y: p.y + (n % 2) * G })) });
    const n = asked;
    asked = 0;
    await t.table.run(4000);
    assert.ok(t.doc._source.x > p.x, `drag ${drags} went`);
    assert.ok(n >= cells && n < 1.5 * cells, `drag ${drags}: ${n} questions for ${cells} places`);
  }
  t.table.close();
});

test("in the dark Foundry's slow test of what he sees is asked only where there is light, or he needs none; the answer is Foundry's", async () => {
  const G = 100, t = await sit({ grid: G, width: 20 * G, height: 20 * G, padding: 0.25, walls: [], regions: [] }, { at: [15 * G, 15 * G], tokenVision: true }), { canvas } = t.a.g, { visibility } = canvas;
  t.a.explored = () => false;
  canvas.scene.updateSource(t.a.data({ environment: { globalLight: { enabled: false } } })); canvas.environment.initialize();
  const was = visibility.testVisibility; let asked = 0;
  visibility.testVisibility = function (...args) { asked++; return was.apply(this, args); };
  const known = async change => { t.doc.updateSource(t.a.data({ sight: { enabled: true, range: 0 }, light: { dim: 0, bright: 0 }, ...change })); t.doc.reset(); t.token.initializeSources(); await t.table.run(500); asked = 0; return t.engine.now(t.engine.knownGround(canvas.scene)); };
  const origin = canvas.dimensions.sceneRect, seen = (i, w) => was.call(visibility, { x: origin.x + ((i % w) + 0.5) * G / 4, y: origin.y + (Math.floor(i / w) + 0.5) * G / 4 }, { tolerance: 0 });
  assert.ok((await known({})).every(v => !v)); assert.equal(asked, 0);
  for (const change of [{ sight: { enabled: true, range: 20 } }, { light: { dim: 30, bright: 10 } }]) {
    const out = await known(change);
    assert.ok(asked > 0 && asked < out.length, `${asked} asked of ${out.length}`);
    assert.ok(out.some(Boolean)); assert.ok(out.every((v, i) => !!(v & 1) === seen(i, 80)), "as Foundry has it");
  }
  t.table.close();
});
