/**
 * The extreme mazes, each from a seed and a difficulty that can be raised without end: `make(name, difficulty, seed)`.
 *
 *   jail         start and goal are two cells of one prison with a wall between them. The way goes through every block of
 *                the prison, out, round everything and back in, and each block is a maze of its own
 *   warren       a round maze. From one half of the middle room out to the rim, and back in to the other half
 *   gathering    a round maze of eight mazes wound into each other, one goal room in the middle with a door for each: eight
 *                heroes, eight ways that share nothing until the goal
 *   helix        spirals in spirals in spirals: a triple twisted one round seven, each of them round seven ...
 *   gorge        a long river of rugged rock, walls at any angle, long dead ends, here and there two ways that meet again
 *   masterpiece  all of it: from the middle of a warren out, a tour through every block round it (straight, rugged and
 *                twisted mazes, whirls, whirls round seven whirls), back into the warren, to the cell next door
 *
 * What comes back, in pixels (GRID to a square):
 *   { name, difficulty, seed, width, height, walls, start, goal, way, gates, door, seal, about }
 *   way     the middle line of the way it was built with: a proof that there is one, once it is seen to be clear
 *   gates   [{ c, at }] openings nobody gets to the goal without, in the order they are passed, `at` pixels along `way`
 *   door    one of them two thirds along, standing open; `seal` another, nearer: shut it for the twin without a way
 */
import { Cells, bush, middle, tour } from "./cells.mjs";
import { circle, coreFor, jambs, radiusOf, tower, whirl } from "./whirl.mjs";
import { Drawing, GRID, Index, dice } from "./walls.mjs";

const range = n => Array.from({ length: n }, (_, i) => i);
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const MAZES = {
  jail: { title: "The jail cell", why: "Start and goal are two cells with one wall between them. The only way leads out through every block of the prison, round everything and back in, so being near the goal never means anything.", make: jail },
  warren: { title: "The warren", why: "From the middle room all the way out to the rim through an outright maze, and all the way back in to the room's other half.", make: warren },
  gathering: { title: "The gathering", why: "Eight mazes wound into each other round one room. Each hero starts lost in his own, far out, and shares not a step with the others until they all walk in at the goal.", make: gathering },
  helix: { title: "The helix", why: "A spiral in a spiral in a spiral. Each is wound two or three times into itself out of short straight walls, with blind arms beside the true ones, and the one way goes through every one of them.", make: helix },
  gorge: { title: "The gorge", why: "Very long, all curves, walls off the grid at any angle, dead ends that run beside the true way for a long time, and places where two ways meet again.", make: gorge },
  masterpiece: { title: "The masterpiece", why: "Everything joined: out of the warren in the middle, through every block of a prison of straight, rugged and twisted mazes, whirls and whirls of whirls, back into the warren, to the cell next door.", make: masterpiece },
};
export const make = (name, difficulty = 1, seed = 1) => MAZES[name].make(difficulty, seed);

/* ------------------------------------------------------------------ what they all end with */

const centreOf = ([x, y]) => [Math.floor(x) + 0.5, Math.floor(y) + 0.5];

/** `way` and `gates` in squares, `size` [width, height] in squares. */
function done(name, difficulty, seed, drawing, size, { way, gates, start, goal, about = {} }) {
  const [W, H] = size, p = v => Math.round(v * GRID), at = ([x, y]) => [x * GRID, y * GRID];
  drawing.line([[0, 0], [W, 0], [W, H], [0, H], [0, 0]]);
  [start, goal] = [centreOf(start), centreOf(goal)];
  way = [start, ...way, goal].filter((q, i, l) => !i || far(q, l[i - 1]) > 1e-9).map(at);
  // Where along the way each opening is passed.
  const out = [];
  let i = 0, s = 0;
  for (const g of gates) {
    const c = [p(g[0][0]), p(g[0][1]), p(g.at(-1)[0]), p(g.at(-1)[1])], m = at(middle(g));
    let k = i, t = s;
    while (k < way.length && far(way[k], m) > 8) { k++; if (k < way.length) t += far(way[k], way[k - 1]); }
    if (k < way.length) { out.push({ c, at: t }); i = k; s = t; }
  }
  let long = 0;
  for (let k = 1; k < way.length; k++) long += far(way[k], way[k - 1]);
  const near = share => out.reduce((a, b) => (Math.abs(b.at - share * long) < Math.abs(a.at - share * long) ? b : a));
  const seal = near(0.4), door = near(0.66);
  // A maze that does not keep its promise is no maze: a Medium body has room all along the way it was built with.
  const walls = drawing.finish(), index = new Index(walls, GRID, [W * GRID, H * GRID]), tight = way.findIndex((q, k) => k && !index.clear(...way[k - 1], ...q, 15));
  if (tight > 0) throw new Error(`${name} ${difficulty} (seed ${seed}): no room on the built way at ${way[tight].map(v => (v / GRID).toFixed(1))}`);
  return { name, difficulty, seed, width: W * GRID, height: H * GRID, walls, start: at(start), goal: at(goal), way, gates: out, door: door.c, doorAt: door.at, seal: seal.c, sealAt: seal.at,
    about: { ...about, openings: out.length, swings: swings(way, at(goal)) } };
}

/** How often the way turns from coming nearer to going away, or back, by a tenth of the farthest it gets from the goal. */
function swings(way, goal) {
  const d = way.map(q => far(q, goal)), big = Math.max(...minmax(d)) / 10;
  let n = 0, up = true, best = d[0];
  for (const v of d) { if (up ? v > best : v < best) best = v; else if (Math.abs(v - best) > big) { up = !up; best = v; n++; } }
  return n;
}
const minmax = d => [d.reduce((a, b) => Math.min(a, b), Infinity), d.reduce((a, b) => Math.max(a, b), 0)];

/* ------------------------------------------------------------------ the warren */

/**
 * A round maze: a middle room in two halves (or, with `arms`, whole, and as many trees from as many doors in it), `rings` rings of cells about `w` wide. Two trees grow at once, one from each
 * half, and never touch. Gives { cells, rooms, tree, outer: [{ cell, from, to }] }: the outer ring's cells and their angles.
 */
function rings(rand, { c, rho, count, w, arms = 0 }) {
  const cells = new Cells(), TAU = 2 * Math.PI, at = (r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)], tilt = 0.35;
  const rooms = arms ? [cells.cell(c)] : [0.5, -0.5].map(k => cells.cell(at(rho * 0.45, tilt + k * Math.PI)));
  const arc = (r, a, b) => { const n = Math.max(1, Math.ceil((Math.abs(b - a) * r) / 0.55)); return range(n + 1).map(i => at(r, a + ((b - a) * i) / n)); };
  if (!arms) cells.side(rooms[0], rooms[1], [at(rho, tilt), at(rho, tilt + Math.PI)]);
  const even = arms || 2;
  let n = even * Math.max(1, Math.floor((TAU * rho) / (w * 1.15) / even)), before = null, r = rho, roots = rooms;
  for (let k = 0; k < count; k++, r += w) {
    if (before && (TAU * r) / n > 2.2 * w) n *= 2;
    const ang = j => tilt + (j * TAU) / n, here = range(n).map(j => cells.cell(at(r + w / 2, ang(j + 0.5))));
    here.forEach((a, j) => {
      cells.side(a, here[(j + 1) % n], [at(r, ang(j + 1)), at(r + w, ang(j + 1))]);
      cells.side(a, before ? before[Math.floor((j * before.length) / n)] : rooms[arms || j < n / 2 ? 0 : 1], arc(r, ang(j), ang(j + 1)));
    });
    if (!before && arms) roots = range(arms).map(i => here[(i * n) / arms]);
    before = here;
  }
  const outer = before.map((cell, j) => { const a = tilt + (j * TAU) / n, b = tilt + ((j + 1) * TAU) / n; return { cell, from: a, to: b, mid: (a + b) / 2, side: cells.side(cell, -1, arc(r, a, b)) }; });
  return { cells, rooms, outer, radius: r, roots, tree: cells.carve(rand, roots, { turn: 0.04, may: a => !arms || a !== rooms[0] }) };
}

function warren(d, seed) {
  const w = Math.max(0.42, 0.62 - 0.02 * d), count = 5 + 5 * d, rho = 2.7, R = rho + count * w, size = Math.ceil(2 * R + 2), c = [size / 2, size / 2];
  // Of the places on the rim where the two trees lie side by side, the one farthest from both rooms.
  let m = null, best = null;
  for (let k = 0; !best; k++) {
    m = rings(dice(seed * 7919 + d * 101 + k), { c, rho, count, w });
    m.outer.forEach((o, j) => {
      const q = m.outer[(j + 1) % m.outer.length], a = o.cell, b = q.cell;
      if (m.tree.root[a] !== m.tree.root[b] && (!best || m.tree.deep[a] + m.tree.deep[b] > best.deep)) best = { deep: m.tree.deep[a] + m.tree.deep[b], side: m.cells.of[a].find(s => m.cells.over(s, a) === b) };
    });
  }
  m.cells.sides[best.side].open = true;
  const drawing = new Drawing(), sides = m.cells.path(...m.rooms);
  m.cells.draw(drawing);
  return done("warren", d, seed, drawing, [size, size], { way: m.cells.way(m.rooms[0], sides), gates: sides.map(s => m.cells.sides[s].line), start: m.cells.centre[m.rooms[0]], goal: m.cells.centre[m.rooms[1]],
    about: { cells: m.cells.centre.length, corridor: w } });
}

function gathering(d, seed) {
  const w = Math.max(0.42, 0.62 - 0.02 * d), count = 6 + 6 * d, rho = 2.7, size = Math.ceil(2 * (rho + count * w) + 2), c = [size / 2, size / 2];
  // A tree can be walled in by the others early: of many tries the one whose shortest arm reaches deepest.
  let m = null, fair = -1;
  for (let k = 0; k < Math.max(6, Math.round(120 / d)); k++) {
    const t = rings(dice(seed * 9241 + d + 1009 * k), { c, rho, count, w, arms: 8 }), deep = new Map(t.roots.map(r => [r, 0]));
    t.tree.root.forEach((r, i) => { if (r >= 0) deep.set(r, Math.max(deep.get(r), t.tree.deep[i])); });
    const least = Math.min(...deep.values());
    if (least > fair) { fair = least; m = t; }
  }
  const { cells, tree } = m, [room] = m.rooms, drawing = new Drawing();
  for (const a of m.roots) cells.sides[cells.of[a].find(s => cells.over(s, a) === room)].open = true;
  // From the deepest place that has the middle of a square in it, with room to stand.
  const stands = i => far(centreOf(cells.centre[i]), cells.centre[i]) < 0.47 * w - 0.17;
  const first = tree.deep.reduce((a, v, i) => (v > (a < 0 ? 0 : tree.deep[a]) && stands(i) ? i : a), -1), sides = cells.path(first, room);
  cells.draw(drawing);
  return done("gathering", d, seed, drawing, [size, size], { way: cells.way(first, sides), gates: sides.map(s => cells.sides[s].line), start: cells.centre[first], goal: c, about: { cells: cells.centre.length, corridor: w, ways: 8 } });
}

/* ------------------------------------------------------------------ the helix */

function helix(d, seed) {
  // Difficulty 1 is one whirl, 2 and 3 a whirl round seven, 4 to 6 three deep, then a level more every four.
  const level = d <= 1 ? 1 : d <= 3 ? 2 : d <= 6 ? 3 : 4 + Math.floor((d - 7) / 4), w = [0.5, 0.5, 0.46, 0.5, 0.46, 0.42][d - 1] ?? 0.42;
  const turns = [3, 0.8, 1.55][d - 1] ?? 0.8 + 0.25 * ((d - (d <= 6 ? 4 : 7)) % 4), blind = 1, rand = dice(seed * 6151 + d);
  const R = radiusOf({ level, w, turns, blind }), room = 2.4, size = [Math.ceil(2 * R + 2 * room + 2.4), Math.ceil(2 * R + 2)], c = [size[0] - R - 1, size[1] / 2], hall = [c[0] - R - room - 0.1, c[1]];
  // Each whirl draws how many blind arms it has: the seed changes the way's length, not only where the doors look.
  const drawing = new Drawing(), out = { gates: [], way: [], few: d === 1 || d === 3 ? 1 : 0, many: 2, marks: level === 1 };
  const [gate] = circle(drawing, hall, room, [{ angle: 0, half: w * 0.45 }]);
  tower(drawing, out, { c, level, w, turns, blind, from: Math.PI, rand });
  jambs(drawing, gate, out.gates[0]);
  return done("helix", d, seed, drawing, size, { way: out.way, gates: [gate, ...out.gates], start: hall, goal: out.end, about: { spirals: out.spirals, arms: out.arms, blind: out.blind, deep: level, corridor: w } });
}

/* ------------------------------------------------------------------ the gorge */

function gorge(d, seed) {
  const rand = dice(seed * 4801 + d), w = Math.max(0.7, 0.8 - 0.02 * d), rows = 6 + Math.floor(d / 2), wide = rows * w, wave = 10 * wide, bends = 1 + d, end = 6;
  const cols = Math.round((bends * wave) / w) + 2 * end, swing = 1.25;
  // The river's middle: its heading swings like a sine along its length, which is how real rivers bend.
  const fine = 8, line = [[0, 0]], head = [];
  for (let i = 0; i <= cols * fine; i++) {
    const s = (i / fine - end) * w, a = i / fine < end || i / fine > cols - end ? swing : swing * Math.cos((2 * Math.PI * s) / wave) * (0.9 + 0.1 * Math.cos(s / (1.7 * wave)));
    head.push(a);
    line.push([line[i][0] + (w / fine) * Math.cos(a), line[i][1] + (w / fine) * Math.sin(a)]);
  }
  // On the inside of a bend the cells are squeezed: there the rock is less rugged, or a hall would close.
  const spot = [], ease = (k, i) => { const s = 1 - ((head[Math.min(k + fine, head.length - 1)] - head[Math.max(0, k - fine)]) / (2 * w)) * (i - rows / 2) * w; return Math.max(0, Math.min(1, (s - 0.56) * 1.8)); };
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    const k = j * fine, a = head[Math.min(k, head.length - 1)], v = (i - rows / 2) * w, edge = (i === 0 || i === rows ? 0.5 : 1) * ease(k, i);
    spot.push([line[k][0] - v * Math.sin(a) + rand.spread(0.1 * w) * edge, line[k][1] + v * Math.cos(a) + rand.spread(0.1 * w) * edge]);
  }
  const x0 = spot.reduce((m, p) => Math.min(m, p[0]), Infinity) - 1, y0 = spot.reduce((m, p) => Math.min(m, p[1]), Infinity) - 1;
  for (const p of spot) { p[0] -= x0; p[1] -= y0; }
  const size = [0, 1].map(k => Math.ceil(spot.reduce((m, p) => Math.max(m, p[k]), 0) + 1));
  const at = (i, j) => spot[i * (cols + 1) + j], cells = new Cells(), number = new Int32Array(rows * cols), mean = l => [0, 1].map(k => l.reduce((s, p) => s + p[k], 0) / l.length);
  // The two rooms at the ends are one cell each.
  const box = j0 => mean([at(0, j0), at(rows, j0), at(0, j0 + end), at(rows, j0 + end)]), first = cells.cell(box(0)), last = cells.cell(box(cols - end));
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) number[i * cols + j] = j < end ? first : j >= cols - end ? last : cells.cell(mean([at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)]));
  // Rugged: each wall in three pieces that do not quite line up.
  const rugged = (p, q, much) => { const l = far(p, q), u = [(q[1] - p[1]) / l, (p[0] - q[0]) / l]; return [p, ...[0.33, 0.67].map(t => { const s = rand.spread(0.055 * w) * much; return [p[0] + t * (q[0] - p[0]) + s * u[0], p[1] + t * (q[1] - p[1]) + s * u[1]]; }), q]; };
  const join = (a, b, [i, j], [k, l]) => { if (a !== b) return cells.side(a, b, rugged(at(i, j), at(k, l), Math.min(ease(j * fine, i), ease(l * fine, k)))); };
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = number[i * cols + j];
    join(a, j < cols - 1 ? number[i * cols + j + 1] : -1, [i, j + 1], [i + 1, j + 1]);
    join(a, i < rows - 1 ? number[(i + 1) * cols + j] : -1, [i + 1, j], [i + 1, j + 1]);
    if (!i) join(a, -1, [0, j], [0, j + 1]);
    if (!j) join(a, -1, [i, 0], [i + 1, 0]);
  }
  const tree = cells.carve(rand, [first], { may: a => a !== last });
  // The goal opens where the way to it is longest; the dead ends stop at its other walls.
  const doors = cells.of[last].filter(s => cells.over(s, last) >= 0), into = doors.reduce((a, b) => (tree.deep[cells.over(b, last)] > tree.deep[cells.over(a, last)] ? b : a));
  cells.sides[into].open = true;
  const sides = cells.path(first, last), way = cells.way(first, sides), over = (m, c) => [2 * m[0] - c[0], 2 * m[1] - c[1]];
  // Straight through the two rooms' doors, not slanting in along the wall.
  way.splice(1, 0, over(way[1], way[2])); way.splice(-1, 0, over(way.at(-2), way.at(-3)));
  // Now and then a wall between two ways falls: they meet again. Never beside the goal.
  const shut = cells.sides.map((s, i) => i).filter(i => !cells.sides[i].open && cells.sides[i].b >= 0 && ![cells.sides[i].a, cells.sides[i].b].some(a => a === last || a === first));
  const loops = Math.max(1, Math.round(cells.centre.length / 300));
  for (let k = 0; k < loops; k++) { const [s] = shut.splice(rand.under(shut.length), 1); const { a, b } = cells.sides[s], round = cells.path(a, b).length; if (round < 60) cells.sides[s].open = true; }
  const must = cells.bridges(), drawing = new Drawing();
  cells.draw(drawing);
  return done("gorge", d, seed, drawing, size, { way, gates: sides.filter(s => must.has(s)).map(s => cells.sides[s].line), start: cells.centre[first], goal: cells.centre[last],
    about: { cells: cells.centre.length, corridor: w, bends: 2 * bends, loops } });
}

/* ------------------------------------------------------------------ the jail and the masterpiece: a tour of blocks */

function jail(d, seed) { return blocks("jail", d, seed, { places: d + 1, hole: 0, m: 7, w: d <= 2 ? 0.6 : d <= 5 ? 0.5 : 0.42 }); }
function masterpiece(d, seed) { return blocks("masterpiece", d, seed, { places: 2 * d + 1, hole: 1, m: 17, w: 0.5, all: true }); }

/** `places` x `places` places of 2 x 2 blocks of m x m cells `w` wide; `hole`: how many places in the middle hold the warren. */
function blocks(name, d, seed, { places, hole, m, w, all = false }) {
  const rand = dice(seed * 3571 + d), S = m * w, N = 2 * places, F = N * m, edge = 1 + ((((0.5 - w / 2) % 1) + 1) % 1), size = Math.ceil(edge + N * S + 1), lo = (places - hole) / 2;
  const free = p => { const r = Math.floor(p / places), c = p % places; return !(hole && r >= lo && r < lo + hole && c >= lo && c < lo + hole); };
  let order = tour(bush(rand, places, places, free), places, places, free);
  // Cut the tour where two blocks that follow each other lie side by side at the middle: there it starts, there it ends.
  const n = order.length, mid = N / 2, away = ([r, c]) => Math.max(Math.abs(r + 0.5 - mid), Math.abs(c + 0.5 - mid)), facing = ([r, c], [q, b]) => {
    if (!hole) return true;
    const a = 2 * lo, z = a + 2 * hole, on = (u, v) => (u === a - 1 || u === z) && v >= a && v < z;
    return (r === q && on(r, c) && on(q, b)) || (c === b && on(c, r) && on(b, q));
  };
  const cuts = range(n).filter(k => facing(order[k], order[(k + 1) % n])), near = Math.min(...cuts.map(k => away(order[k]) + away(order[(k + 1) % n]))), cut = rand.pick(cuts.filter(k => away(order[k]) + away(order[(k + 1) % n]) === near));
  order = [...order.slice(cut + 1), ...order.slice(0, cut + 1)];

  // What stands in each block. A place the tour passes in one go, four blocks in a row, can hold one big whirl.
  const units = [];
  const middleOf = ([r, c], k = 1) => [edge + (c + k / 2) * S, edge + (r + k / 2) * S];
  for (let k = 0; k < n;) {
    const four = order.slice(k, k + 4), [r, c] = order[k], same = four.length === 4 && four.every(([a, b]) => a >> 1 === r >> 1 && b >> 1 === c >> 1);
    if (all && k && k + 4 < n && same) { units.push({ kind: "nest", in: four[0], out: four[3], blocks: four, c: middleOf([r & ~1, c & ~1], 2), R: S - 0.05 }); k += 4; continue; }
    const kind = !all ? (k === 0 || k === n - 1 ? "room" : "maze") : rand.pick(["maze", "rough", "rough", "twist", "twist", "whirl", "whirl"]);
    units.push({ kind, in: [r, c], out: [r, c], blocks: [[r, c]], c: middleOf([r, c]), R: S / 2 - 0.05 }); k++;
  }
  const unitOf = new Map(units.flatMap(u => u.blocks.map(b => [b[0] * N + b[1], u]))), at = (r, c) => (r < 0 || c < 0 || r >= N || c >= N ? null : unitOf.get(r * N + c) ?? null);
  const solid = u => !u || u.kind === "whirl" || u.kind === "nest";

  // The lattice's corners, moved about where the rock is rugged and turned where a block is twisted.
  const corner = new Map(), V = (i, j) => {
    const k = i * (F + 1) + j; let p = corner.get(k);
    if (p) return p;
    p = [edge + j * w, edge + i * w];
    const r = Math.min(N - 1, Math.floor(i / m)), c = Math.min(N - 1, Math.floor(j / m)), round = [at(r, c), i % m ? null : at(r - 1, c), j % m ? null : at(r, c - 1), i % m || j % m ? null : at(r - 1, c - 1)];
    const touching = [round[0], ...(i % m ? [] : [round[1]]), ...(j % m ? [] : [round[2]]), ...(i % m || j % m ? [] : [round[3]])];
    if (!touching.some(solid) && i && j && i < F && j < F) {
      if (touching.some(u => u.kind === "rough")) p = [p[0] + rand.spread(0.1 * w), p[1] + rand.spread(0.1 * w)];
      else if (i % m && j % m && round[0].kind === "twist") {
        const u = round[0], x = p[0] - u.c[0], y = p[1] - u.c[1], q = Math.hypot(x, y) / (S / 2), a = q < 1 ? (u.hand ??= rand() < 0.5 ? 0.6 : -0.6) * (1 - q * q) ** 2 : 0;
        p = [u.c[0] + x * Math.cos(a) - y * Math.sin(a), u.c[1] + x * Math.sin(a) + y * Math.cos(a)];
      }
    }
    corner.set(k, p); return p;
  };
  const lineOf = (i, j, k, l, rough) => {
    const p = V(i, j), q = V(k, l);
    if (!rough) return [p, q];
    const n = [(q[1] - p[1]), (p[0] - q[0])];
    return [p, ...[0.33, 0.67].map(t => { const s = rand.spread(0.06); return [p[0] + t * (q[0] - p[0]) + s * n[0], p[1] + t * (q[1] - p[1]) + s * n[1]]; }), q];
  };

  const cells = new Cells(), number = new Map(), drawing = new Drawing();
  for (const u of units) {
    if (solid(u)) continue;
    const [r, c] = u.in, i0 = r * m, j0 = c * m, rough = u.kind === "rough", id = (i, j) => number.get(i * F + j);
    if (u.kind === "room") { u.cell = cells.cell(u.c); for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) number.set((i0 + i) * F + j0 + j, u.cell); continue; }
    for (let i = i0; i < i0 + m; i++) for (let j = j0; j < j0 + m; j++) { const q = [V(i, j), V(i + 1, j), V(i, j + 1), V(i + 1, j + 1)]; number.set(i * F + j, cells.cell([0, 1].map(k => (q[0][k] + q[1][k] + q[2][k] + q[3][k]) / 4))); }
    for (let i = i0; i < i0 + m; i++) for (let j = j0; j < j0 + m; j++) {
      if (j < j0 + m - 1) cells.side(id(i, j), id(i, j + 1), lineOf(i, j + 1, i + 1, j + 1, rough));
      if (i < i0 + m - 1) cells.side(id(i, j), id(i + 1, j), lineOf(i + 1, j, i + 1, j + 1, rough));
    }
    cells.carve(rand, [id(i0 + rand.under(m), j0 + rand.under(m))]);
  }

  // The lines between blocks: `k`-th piece of the line from block (r, c) towards (dr, dc). Walls, but for one opening where the tour passes.
  const open = new Set(), piece = ([r, c], dr, dc, k) => (dc ? [r * m + k, (c + (dc > 0 ? 1 : 0)) * m, r * m + k + 1, (c + (dc > 0 ? 1 : 0)) * m] : [(r + (dr > 0 ? 1 : 0)) * m, c * m + k, (r + (dr > 0 ? 1 : 0)) * m, c * m + k + 1]);
  const cellAt = ([r, c], dr, dc, k) => number.get((dc ? r * m + k : r * m + (dr > 0 ? m - 1 : 0)) * F + (dc ? c * m + (dc > 0 ? m - 1 : 0) : c * m + k));
  const lines = new Map(), pieceLine = q => { const k = q.join(); let l = lines.get(k); if (!l) { const [i, j] = q, down = q[0] !== q[2], a = at(Math.min(N - 1, Math.floor((i - (down ? 0 : 0.5)) / m)), Math.min(N - 1, Math.floor((j - (down ? 0.5 : 0)) / m))), b = at(Math.floor(i / m), Math.floor(j / m)); lines.set(k, (l = lineOf(...q, !solid(a) && !solid(b) && (a.kind === "rough" || b.kind === "rough")))); } return l; };
  const half = (m - 1) / 2, way = [], gates = [], tally = {};
  let warr = null, hub = [edge + mid * S, edge + mid * S], entry = null, facingHole = null;
  if (hole) {
    // Which way the two blocks at the cut look into the middle.
    facingHole = [[0, 1], [1, 0], [0, -1], [-1, 0]].find(([dr, dc]) => [order[0], order[n - 1]].every(([r, c]) => { const a = 2 * lo, z = a + 2 * hole, x = r + dr, y = c + dc; return x >= a && x < z && y >= a && y < z; }));
    const spots = [order[0], order[n - 1]].map(b => { const q = piece(b, ...facingHole, solid(unitOf.get(b[0] * N + b[1])) ? half : rand.under(m)), line = pieceLine(q); open.add(q.join()); return line; });
    const count = Math.floor((hole * S - 0.35 - 2.7) / w);
    for (let k = 0; !warr; k++) {
      const g = rings(dice(seed * 7919 + d * 101 + k), { c: hub, rho: 2.7, count, w: (hole * S - 0.35 - 2.7) / count });
      const doors = spots.map(l => { const t = middle(l), a = Math.atan2(t[1] - hub[1], t[0] - hub[0]); return g.outer.reduce((p, q) => { const o = x => Math.abs(((x.mid - a + 5 * Math.PI) % (2 * Math.PI)) - Math.PI); return o(q) < o(p) ? q : p; }); });
      if (g.tree.root[doors[0].cell] === g.tree.root[doors[1].cell]) continue;
      warr = { ...g, doors, spots, from: g.tree.root[doors[0].cell], to: g.tree.root[doors[1].cell] };
    }
    warr.doors.forEach((o, i) => { const s = warr.cells.sides[o.side]; s.open = true; jambs(drawing, [s.line[0], s.line.at(-1)], [spots[i][0], spots[i].at(-1)]); });
    warr.cells.draw(drawing);
    const sides = warr.cells.path(warr.from, warr.doors[0].cell);
    way.push(...warr.cells.way(warr.from, sides), middle(warr.cells.sides[warr.doors[0].side].line)); gates.push(...sides.map(s => warr.cells.sides[s].line), warr.cells.sides[warr.doors[0].side].line, spots[0]);
    entry = { line: spots[0], block: order[0], dir: facingHole, k: null };
    entry.cell = solid(units[0]) ? -1 : range(m).map(k => [piece(order[0], ...facingHole, k).join(), cellAt(order[0], ...facingHole, k)]).find(([k]) => open.has(k))[1];
  }
  units.forEach((u, i) => {
    tally[u.kind] = (tally[u.kind] ?? 0) + 1;
    const next = units[i + 1], dir = next ? [next.in[0] - u.out[0], next.in[1] - u.out[1]] : facingHole;
    let hops = null, exit = null;
    if (!solid(u) && entry) hops = steps(cells, entry.cell);
    if (next) {
      const fixed = solid(u) || solid(next);
      // Out where the way through this block is longest.
      const k = fixed ? half : u.kind === "room" ? rand.under(m) : range(m).reduce((a, b) => (hops[cellAt(u.out, ...dir, b)] > hops[cellAt(u.out, ...dir, a)] ? b : a), 0), q = piece(u.out, ...dir, k);
      open.add(q.join());
      exit = { line: pieceLine(q), cell: solid(next) ? -1 : cellAt(next.in, -dir[0], -dir[1], k), own: solid(u) ? -1 : cellAt(u.out, ...dir, k) };
    } else if (hole) exit = { line: warr.spots[1], own: solid(u) ? -1 : range(m).map(k => [piece(u.out, ...dir, k).join(), cellAt(u.out, ...dir, k)]).find(([k]) => open.has(k))[1] };
    if (entry) way.push(middle(entry.line));
    if (solid(u)) {
      const out = { gates: [], way: [], sizes: [0, 0] }, nest = u.kind === "nest", v = nest ? 0.45 : w;
      // Straight in from the opening to the rim, wherever on its side it is.
      const rim = l => { const p = middle(l), x = p[0] - u.c[0], y = p[1] - u.c[1], flat = Math.abs(x) > Math.abs(y); return flat ? Math.atan2(y, Math.sign(x) * Math.sqrt(u.R ** 2 - y * y)) : Math.atan2(Math.sign(y) * Math.sqrt(u.R ** 2 - x * x), x); };
      whirl(drawing, out, { c: u.c, R: u.R, level: nest ? 2 : 1, w: v, blind: nest ? 0 : rand.under(2), from: rim(entry.line), to: rim(exit.line), half: (v * 0.45) / (nest ? 0.86 : 1), rand, inner: nest ? (u.R - 0.3 - 2 * v - 1.8 * v) / 3 : 0 });
      jambs(drawing, [entry.line[0], entry.line.at(-1)], out.gates[0]); jambs(drawing, [exit.line[0], exit.line.at(-1)], out.gates.at(-1));
      way.push(...out.way); gates.push(...out.gates); tally.spirals = (tally.spirals ?? 0) + out.spirals;
    } else {
      const from = entry ? entry.cell : u.cell, to = exit ? exit.own : u.cell, sides = cells.path(from, to);
      way.push(...cells.way(from, sides)); gates.push(...sides.map(s => cells.sides[s].line));
    }
    if (exit) gates.push(exit.line);
    entry = exit;
  });
  if (hole) {
    const o = warr.doors[1], sides = warr.cells.path(o.cell, warr.to);
    way.push(middle(entry.line), middle(warr.cells.sides[o.side].line), ...warr.cells.way(o.cell, sides)); gates.push(warr.cells.sides[o.side].line, ...sides.map(s => warr.cells.sides[s].line));
  }
  cells.draw(drawing);
  for (const u of units) for (const b of u.blocks) for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    if (at(b[0] + dr, b[1] + dc) === u) continue;
    for (let k = 0; k < m; k++) { const q = piece(b, dr, dc, k); if (!open.has(q.join())) drawing.line(pieceLine(q)); }
  }
  const [start, goal] = hole ? [warr.cells.centre[warr.from], warr.cells.centre[warr.to]] : [units[0].c, units.at(-1).c];
  return done(name, d, seed, drawing, [size, size], { way, gates, start, goal, about: { blocks: n + (hole ? 4 * hole * hole : 0), cells: cells.centre.length + (warr?.cells.centre.length ?? 0), corridor: w, ...(all ? tally : {}) } });
}

/** How many openings each cell is from one, through what is open. */
function steps(cells, from) {
  const out = new Int32Array(cells.centre.length).fill(-1), queue = [from];
  out[from] = 0;
  for (let i = 0; i < queue.length; i++) for (const s of cells.of[queue[i]]) { const b = cells.sides[s].open ? cells.over(s, queue[i]) : -1; if (b >= 0 && out[b] < 0) { out[b] = out[queue[i]] + 1; queue.push(b); } }
  return out;
}
