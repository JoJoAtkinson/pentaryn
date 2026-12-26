/**
 * Generated dungeons for the table, each a floor of text ('#' rock), its rooms (where tokens stand and drops land) and
 * its doors (a line across a corridor); and the vault's open squares, its doors open or shut at random.
 *
 *   tJunction    a corridor (1 or 2 wide) from room A to room B with a branch down to room C; a door on one arm
 *   corridor2    rooms A and B joined by a two-wide corridor with a door
 *   diagonal     rooms A and B joined by a diagonal passage, a door across it
 *   deadEnd      a room with a one-wide corridor that ends in rock, and a door out to room B
 *   hard         the hard-case dungeon: rooms A and B, a one-wide connector with the door, a maze
 *   tunnel       rooms A and B joined by a one-wide tunnel 10-16 long, sometimes with a bend; a door at B's mouth
 *   hall         two big rooms joined by a two- or three-wide corridor with a door
 */
import { DOOR_IDS, GRID, vaultWalls } from "./vault.mjs";

const DUNGEON = `
########################################
#..........##..........##..............#
#..........##..........##..............#
#..........##..........##..............#
#..........##..........##..............#
#......................................#
#..........##..........................#
#..........##..........##..............#
#..........##..........##..............#
#..........##..........................#
#..........##..........##..............#
##.###############.############.########
##.##############...###########.########
##.............##...###########.########
##.#####.#####.##...###########.########
##.#####.#####.################.########
##.##...#......################.########
##.##.#########################.########
##.##.####################............##
#..........###############............##
#..........###############............##
#..........###############............##
#..........###############............##
#..........###############............##
#..........###############............##
#..........###############............##
#.....................................##
#..........###############............##
#..........#############################
########################################`;

function blank(W, H) { return Array.from({ length: H }, () => Array(W).fill("#")); }
function carve(g, i0, j0, i1, j1) { for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) g[i][j] = "."; }
const cellsOf = (g, i0, j0, i1, j1) => {
  const out = [];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (g[i]?.[j] === ".") out.push({ i, j });
  return out;
};

/** A vertical door line across column j's cell(s) rows i0..i1 (a corridor running left-right). */
const vDoor = (id, i0, i1, j) => ({ id, a: { x: j + 0.5, y: i0 }, b: { x: j + 0.5, y: i1 + 1 }, cells: Array.from({ length: i1 - i0 + 1 }, (_, k) => ({ i: i0 + k, j })) });
/** A horizontal door line across row i's cell(s) cols j0..j1 (a corridor running up-down). */
const hDoor = (id, i, j0, j1) => ({ id, a: { x: j0, y: i + 0.5 }, b: { x: j1 + 1, y: i + 0.5 }, cells: Array.from({ length: j1 - j0 + 1 }, (_, k) => ({ i, j: j0 + k })) });

function tJunction(rand) {
  const W = 23, H = 16, g = blank(W, H);
  const wide = rand() < 0.4 ? 2 : 1;
  carve(g, 1, 1, 6, 6);                    // A
  carve(g, 1, 16, 6, 21);                  // B
  carve(g, 11, 8, 14, 14);                 // C
  carve(g, 3, 7, 3 + wide - 1, 15);        // the arm A-B
  carve(g, 3, 11, 10, 11 + wide - 1);      // the stem down to C
  const doors = [rand() < 0.5 ? vDoor("d1", 3, 3 + wide - 1, 14) : hDoor("d1", 8, 11, 11 + wide - 1)];
  return { name: `tJunction${wide}`, rows: g.map(r => r.join("")), doors,
    rooms: { A: cellsOf(g, 1, 1, 6, 6), B: cellsOf(g, 1, 16, 6, 21), C: cellsOf(g, 11, 8, 14, 14), way: [...cellsOf(g, 3, 7, 4, 15), ...cellsOf(g, 5, 11, 10, 12)] } };
}

function corridor2(rand) {
  const W = 24, H = 13, g = blank(W, H);
  carve(g, 1, 1, 11, 7);                   // A
  carve(g, 1, 16, 11, 22);                 // B
  const r0 = 4 + Math.floor(rand() * 4);
  carve(g, r0, 8, r0 + 1, 15);             // the two-wide corridor
  return { name: "corridor2", rows: g.map(r => r.join("")), doors: [vDoor("d1", r0, r0 + 1, 11 + Math.floor(rand() * 3))],
    rooms: { A: cellsOf(g, 1, 1, 11, 7), B: cellsOf(g, 1, 16, 11, 22), way: cellsOf(g, r0, 8, r0 + 1, 15) } };
}

function diagonal(rand) {
  const W = 22, H = 18, g = blank(W, H);
  carve(g, 1, 1, 5, 6);                    // A
  carve(g, 12, 15, 16, 20);                // B
  // A two-thick staircase from A's corner to B's: (5+k, 6+k) and (5+k, 7+k) for k = 0..9.
  for (let k = 0; k <= 9; k++) { g[5 + k][6 + k] = "."; g[5 + k][7 + k] = "."; g[6 + k][6 + k] = "."; }
  // A door across the passage, on the diagonal (x + y constant) through the centre of cell (5+m, 6+m): shut, that cell
  // is rock for the planner, and the two diagonal steps past it are corner squeezes (refused).
  const m = 3 + Math.floor(rand() * 4);
  const ci = 5 + m, cj = 6 + m;
  const door = { id: "d1", a: { x: cj - 1, y: ci + 2 }, b: { x: cj + 2, y: ci - 1 }, cells: [{ i: ci, j: cj }] };
  const way = [];
  for (let k = 0; k <= 9; k++) way.push({ i: 5 + k, j: 6 + k }, { i: 5 + k, j: 7 + k });
  return { name: "diagonal", rows: g.map(r => r.join("")), doors: [door], rooms: { A: cellsOf(g, 1, 1, 5, 6), B: cellsOf(g, 12, 15, 16, 20), way } };
}

function deadEnd(rand) {
  const W = 22, H = 14, g = blank(W, H);
  carve(g, 1, 1, 8, 9);                    // A
  carve(g, 1, 14, 8, 20);                  // B
  carve(g, 4, 10, 4, 13);                  // the door corridor A-B
  const col = 3 + Math.floor(rand() * 5);
  carve(g, 9, col, 12, col);               // the dead end, down from A
  return { name: "deadEnd", rows: g.map(r => r.join("")), doors: [vDoor("d1", 4, 4, 11 + Math.floor(rand() * 2))],
    rooms: { A: cellsOf(g, 1, 1, 8, 9), B: cellsOf(g, 1, 14, 8, 20), end: cellsOf(g, 9, col, 12, col), way: cellsOf(g, 4, 10, 4, 13) } };
}

function hard() {
  const rows = DUNGEON.trim().split("\n").map(r => r.trim());
  const g = rows.map(r => [...r]);
  return { name: "hard", rows, doors: [vDoor("d1", 5, 5, 11)],
    rooms: { A: cellsOf(g, 1, 1, 10, 10), B: cellsOf(g, 1, 13, 10, 22), way: cellsOf(g, 5, 11, 5, 12) } };
}

function tunnel(rand) {
  const L = 10 + Math.floor(rand() * 7), bend = rand() < 0.35;
  const W = 7 + L + 7 + 1, H = 13, g = blank(W, H);
  carve(g, 2, 1, 10, 6);                   // A
  const r0 = 4 + Math.floor(rand() * 3);
  const way = [];
  if (!bend) { carve(g, r0, 7, r0, 6 + L); for (let j = 7; j <= 6 + L; j++) way.push({ i: r0, j }); }
  else {
    const half = Math.floor(L / 2), r1 = r0 + 2 <= 9 ? r0 + 2 : r0 - 2;
    carve(g, r0, 7, r0, 6 + half); for (let j = 7; j <= 6 + half; j++) way.push({ i: r0, j });
    const [ra, rb] = r0 < r1 ? [r0, r1] : [r1, r0];
    carve(g, ra, 6 + half, rb, 6 + half); for (let i = ra; i <= rb; i++) if (i !== r0) way.push({ i, j: 6 + half });
    carve(g, r1, 6 + half, r1, 6 + L); for (let j = 7 + half; j <= 6 + L; j++) way.push({ i: r1, j });
  }
  const b0 = 7 + L;
  carve(g, 2, b0, 10, b0 + 5);             // B
  const last = way.at(-1);
  return { name: `tunnel${bend ? "Bend" : ""}`, rows: g.map(r => r.join("")), doors: [vDoor("d1", last.i, last.i, last.j)],
    rooms: { A: cellsOf(g, 2, 1, 10, 6), B: cellsOf(g, 2, b0, 10, b0 + 5), way } };
}

function hall(rand) {
  const W = 34, H = 16, g = blank(W, H);
  carve(g, 1, 1, 14, 13);                  // A
  carve(g, 1, 20, 14, 32);                 // B
  const wide = 2 + Math.floor(rand() * 2), r0 = 4 + Math.floor(rand() * 6);
  carve(g, r0, 14, r0 + wide - 1, 19);
  return { name: `hall${wide}`, rows: g.map(r => r.join("")), doors: [vDoor("d1", r0, r0 + wide - 1, 16 + Math.floor(rand() * 2))],
    rooms: { A: cellsOf(g, 1, 1, 14, 13), B: cellsOf(g, 1, 20, 14, 32), way: cellsOf(g, r0, 14, r0 + wide - 1, 19) } };
}

export const MAPS = Object.freeze({ tJunction, corridor2, diagonal, deadEnd, hard, tunnel, hall });

/** Does the straight move p -> q cross or touch the wall [x, y, x, y]? (One that only starts on its line does not.) */
function meets(p, q, [ax, ay, bx, by]) {
  const a = { x: ax, y: ay }, b = { x: bx, y: by }, E = 1e-9, o = (u, v, w) => (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x);
  const on = (u, v, w) => Math.min(u.x, v.x) - E <= w.x && w.x <= Math.max(u.x, v.x) + E && Math.min(u.y, v.y) - E <= w.y && w.y <= Math.max(u.y, v.y) + E;
  const d1 = o(a, b, p), d2 = o(a, b, q), d3 = o(p, q, a), d4 = o(p, q, b);
  if (((d1 > E && d2 < -E) || (d1 < -E && d2 > E)) && ((d3 > E && d4 < -E) || (d3 < -E && d4 > E))) return true;
  if (Math.abs(d1) <= E) return false;
  return (Math.abs(d2) <= E && on(a, b, q)) || (Math.abs(d2) > E && ((Math.abs(d3) <= E && on(p, q, a)) || (Math.abs(d4) <= E && on(p, q, b))));
}

/** The vault for a scenario: its regular doors open or shut at random, and the squares one can reach from the hall by whole squares: A the hall's, B the rest. */
export function vault(rand) {
  const S = GRID, [i0, j0, i1, j1] = [10, 8, 50, 38];                          // the picture within its padding
  const moves = vaultWalls().filter(w => w.move > 0), doors = DOOR_IDS.map(id => ({ id, open: rand() < 0.6 }));
  const walls = moves.filter(w => !doors.find(d => d.id === w._id)?.open).map(w => w.c.map(v => v / S)), at = new Map();
  for (const w of walls) for (let i = Math.floor(Math.min(w[1], w[3])) - 1; i <= Math.max(w[1], w[3]) + 1; i++) for (let j = Math.floor(Math.min(w[0], w[2])) - 1; j <= Math.max(w[0], w[2]) + 1; j++) at.set(`${i},${j}`, [...(at.get(`${i},${j}`) ?? []), w]);
  const near = (i, j) => at.get(`${i},${j}`) ?? [], c = (i, j) => ({ x: j + 0.5, y: i + 0.5 });
  const open = (i, j, k, l) => k >= i0 && k < i1 && l >= j0 && l < j1 && ![...near(i, j), ...near(k, l)].some(w => meets(c(i, j), c(k, l), w)) && (i === k || j === l || (open(i, j, i, l) && open(i, l, k, l)) || (open(i, j, k, j) && open(k, j, k, l)));
  const stands = (i, j) => { const b = [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]].map(([u, v]) => ({ x: j + u, y: i + v })); return !near(i, j).some(w => [0, 2].some(k => w[k] > j + 0.1 && w[k] < j + 0.9 && w[k + 1] > i + 0.1 && w[k + 1] < i + 0.9) || b.some((p, k) => meets(p, b[(k + 1) % 4], w))); };
  const seen = new Set(["33,21"]), rooms = { A: [], B: [] };
  for (const key of seen) { const [i, j] = key.split(",").map(Number); for (let k = i - 1; k <= i + 1; k++) for (let l = j - 1; l <= j + 1; l++) if (!seen.has(`${k},${l}`) && open(i, j, k, l)) seen.add(`${k},${l}`); }
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) if (seen.has(`${i},${j}`) && stands(i, j)) (i >= 28 && i <= 35 && j >= 18 && j <= 27 ? rooms.A : rooms.B).push({ i, j });
  return { doors, rooms };
}
