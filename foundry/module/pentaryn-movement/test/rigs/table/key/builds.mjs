/**
 * Maps whose answer is known by how they are built: each builder returns { grid, from, to, known }, where `known` is
 * what the construction itself says about the way from `from` to `to`: `reach` (is there one at all) and, where the
 * building fixes it, `steps`: how many squares the book's shortest way is. self.test.mjs holds the key (answer.mjs) to
 * it, so the key is checked by something that did not use it.
 *
 * `rand` is a seeded random; H and W the size in squares.
 */
import { AJAR, FORE, Grid, LOCKED, SHUT, WALL } from "./grid.mjs";

const pick = (rand, list) => list[Math.floor(rand() * list.length)];
const under = (rand, n) => Math.floor(rand() * n);
const shuffle = (rand, list) => { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const j = under(rand, i + 1); [out[i], out[j]] = [out[j], out[i]]; } return out; };

/** A random spanning tree of a rows x cols lattice: { parent, depth, links: [[a, b]] }, cells numbered row * cols + col. */
function tree(rand, rows, cols) {
  const n = rows * cols, parent = new Int32Array(n).fill(-1), depth = new Int32Array(n), seen = new Uint8Array(n), links = [], stack = [under(rand, n)];
  seen[stack[0]] = 1;
  while (stack.length) {
    const a = stack.at(-1), r = Math.floor(a / cols), c = a % cols;
    const free = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([i, j]) => i >= 0 && j >= 0 && i < rows && j < cols && !seen[i * cols + j]);
    if (!free.length) { stack.pop(); continue; }
    const [i, j] = pick(rand, free), b = i * cols + j;
    seen[b] = 1; parent[b] = a; depth[b] = depth[a] + 1; links.push([a, b]); stack.push(b);
  }
  return { parent, depth, links };
}
function between({ parent, depth }, a, b) {
  let n = 0;
  while (a !== b) { if (depth[a] >= depth[b]) a = parent[a]; else b = parent[b]; n++; }
  return n;
}
const two = (rand, n) => { const a = under(rand, n); let b = under(rand, n - 1); if (b >= a) b++; return [a, b]; };

/** One-wide corridors through rock: the one way between two cells, twice as many squares as links. */
export function maze(rand, H, W) {
  const rows = (H - 1) >> 1, cols = (W - 1) >> 1, g = new Grid(H, W).fill(0, 0, H - 1, W - 1), t = tree(rand, rows, cols);
  const at = a => [2 * Math.floor(a / cols) + 1, 2 * (a % cols) + 1];
  for (let a = 0; a < rows * cols; a++) g.fill(...at(a), ...at(a), 0);
  for (const [a, b] of t.links) { const p = at(a), q = at(b), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; g.fill(...m, ...m, 0); }
  const [a, b] = two(rand, rows * cols);
  return { grid: g, from: at(a), to: at(b), known: { reach: true, steps: 2 * between(t, a, b) } };
}

/** Every square a cell, walls on the lines: in a tree no two ways round a corner are both open, so no diagonals. */
export function thinMaze(rand, H, W) {
  const g = new Grid(H, W), t = tree(rand, H, W);
  g.east.fill(WALL); g.south.fill(WALL);
  for (const [a, b] of t.links) { const [r, c] = [Math.floor(a / W), a % W], [i, j] = [Math.floor(b / W), b % W]; g.setLine(r, c, i - r, j - c, 0); }
  const [a, b] = two(rand, H * W);
  return { grid: g, from: [Math.floor(a / W), a % W], to: [Math.floor(b / W), b % W], known: { reach: true, steps: between(t, a, b) } };
}

/** A one-wide way wound inwards, a line of rock between its turns. */
export function spiral(rand, H, W) {
  const g = new Grid(H, W).fill(0, 0, H - 1, W - 1), path = [[0, 0]];
  let r = 0, c = 0, top = 0, left = 0, bottom = H - 1, right = W - 1;
  const go = (dr, dc, end) => { while ((dr ? r : c) !== end) { r += dr; c += dc; path.push([r, c]); } };
  for (;;) {
    if (right - c < 2) break;
    go(0, 1, right); if (bottom - r < 2) break;
    go(1, 0, bottom); if (c - left < 2) break;
    go(0, -1, left); top += 2; if (r - top < 2) break;
    go(-1, 0, top); right -= 2; bottom -= 2; left += 2;
  }
  for (const p of path) g.fill(...p, ...p, 0);
  const deep = Math.floor(path.length * (0.4 + 0.6 * rand())), i = under(rand, Math.max(1, path.length >> 3)), j = Math.max(i + 1, Math.min(path.length - 1, deep));
  const [a, b] = rand() < 0.5 ? [i, j] : [j, i];
  return { grid: g, from: path[a], to: path[b], known: { reach: true, steps: Math.abs(a - b) } };
}

/** A spine along the top and one-wide teeth hanging from it: up one, along, down the other. */
export function comb(rand, H, W) {
  const g = new Grid(H, W).fill(0, 0, H - 1, W - 1).fill(0, 0, 0, W - 1, 0), depth = [];
  for (let c = 0; c < W; c += 2) { const d = 1 + under(rand, H - 1); depth[c] = d; g.fill(1, c, d, c, 0); }
  const [a, b] = two(rand, Math.ceil(W / 2)).map(n => 2 * n);
  // At each end the corner into the spine is square, so nothing is cut.
  return { grid: g, from: [depth[a], a], to: [depth[b], b], known: { reach: true, steps: depth[a] + Math.abs(a - b) + depth[b] } };
}

/** An open floor: as many squares as the longer side of the way. */
export function hall(rand, H, W) {
  const g = new Grid(H, W), from = [under(rand, H), under(rand, Math.max(1, W >> 3))], to = [under(rand, H), W - 1 - under(rand, Math.max(1, W >> 3))];
  return { grid: g, from, to, known: { reach: true, steps: Math.max(Math.abs(from[0] - to[0]), Math.abs(from[1] - to[1])) } };
}

/** Two rooms and a one-wide tunnel with bends between them. */
export function tunnel(rand, H, W) {
  const room = Math.max(3, Math.min(8, W >> 2)), g = new Grid(H, W).fill(0, 0, H - 1, W - 1), tall = Math.min(H, room + 2);
  g.fill(0, 0, tall - 1, room - 1, 0).fill(H - tall, W - room, H - 1, W - 1, 0);
  let r = under(rand, tall), c = room;
  g.fill(r, c, r, c, 0);
  const end = H - tall + under(rand, tall), last = W - room - 1;
  while (c < last || r !== end) {
    const along = Math.min(last, c + 2 + under(rand, 4));
    g.fill(r, c, r, along, 0); c = along;
    const next = c >= last ? end : under(rand, H);
    g.fill(Math.min(r, next), c, Math.max(r, next), c, 0); r = next;
  }
  return { grid: g, from: [under(rand, tall), under(rand, room - 1)], to: [H - tall + under(rand, tall), W - 1 - under(rand, room - 1)], known: { reach: true } };
}

/**
 * Rooms side by side, walls on the lines, an opening or a door (open, shut, locked) between neighbours. What can be
 * reached is what the open ways join, and with the doors opened, everything: both known from the building.
 */
export function rooms(rand, H, W) {
  const size = Math.max(3, Math.min(12, 3 + under(rand, Math.max(1, Math.min(H, W) >> 2)))), rows = Math.max(1, Math.floor(H / size)), cols = Math.max(2, Math.floor(W / size));
  const g = new Grid(H, W), edge = (k, n, len) => (k === n ? len : k * Math.floor(len / n));
  const box = a => { const r = Math.floor(a / cols), c = a % cols; return [edge(r, rows, H), edge(c, cols, W), edge(r + 1, rows, H) - 1, edge(c + 1, cols, W) - 1]; };
  for (let a = 0; a < rows * cols; a++) {
    const [r0, c0, r1, c1] = box(a);
    if (a % cols < cols - 1) for (let r = r0; r <= r1; r++) g.setLine(r, c1, 0, 1, WALL);
    if (a < (rows - 1) * cols) for (let c = c0; c <= c1; c++) g.setLine(r1, c, 1, 0, WALL);
  }
  const t = tree(rand, rows, cols), extra = [];
  for (let a = 0; a < rows * cols; a++) for (const b of [a % cols < cols - 1 ? a + 1 : -1, a + cols < rows * cols ? a + cols : -1]) if (b >= 0 && rand() < 0.2 && !t.links.some(l => l.includes(a) && l.includes(b))) extra.push([a, b]);
  const root = Array.from({ length: rows * cols }, (_, i) => i), find = i => (root[i] === i ? i : (root[i] = find(root[i])));
  const wide = rand() < 0.5 ? 2 : 1;
  for (const [x, y] of [...t.links, ...extra]) {
    const [a, b] = [Math.min(x, y), Math.max(x, y)], [r0, c0, r1, c1] = box(a), side = b === a + 1, [from, to] = side ? [r0, r1] : [c0, c1];
    const code = rand() < 0.45 ? 0 : pick(rand, [AJAR, AJAR, SHUT, SHUT, LOCKED]);
    const n = code ? 1 : Math.min(wide, to - from + 1), s = from + under(rand, to - from + 2 - n);
    for (let k = s; k < s + n; k++) g.setLine(side ? k : r1, side ? c1 : k, side ? 0 : 1, side ? 1 : 0, code);
    if (code !== SHUT && code !== LOCKED) root[find(a)] = find(b);
  }
  const [a, b] = two(rand, rows * cols), inRoom = x => { const [r0, c0, r1, c1] = box(x); return [r0 + under(rand, r1 - r0 + 1), c0 + under(rand, c1 - c0 + 1)]; };
  return { grid: g, from: inRoom(a), to: inRoom(b), known: { reach: find(a) === find(b), reachDoors: true } };
}

/** A hall with pillars of rock in it, sometimes thick enough to shut a part off. */
export function pillars(rand, H, W) {
  const g = new Grid(H, W), density = 0.08 + 0.25 * rand(), size = rand() < 0.3 ? 2 : 1;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (rand() < density / size) g.fill(r, c, r + size - 1, c + size - 1);
  const floor = g.squares(), [a, b] = two(rand, floor.length);
  return { grid: g, from: floor[a], to: floor[b], known: {} };
}

/** A hall with a closed chamber in it: what is inside is reached from nowhere outside (rock, a moat, or walls). */
export function island(rand, H, W) {
  const g = new Grid(H, W), h = 2 + under(rand, Math.max(1, H >> 2)), w = 2 + under(rand, Math.max(1, W >> 2)), r = 1 + under(rand, Math.max(1, H - h - 3)), c = 2 + under(rand, Math.max(1, W - w - 4));
  if (rand() < 0.5) { g.fill(r, c, r + h + 1, c + w + 1); g.fill(r + 1, c + 1, r + h, c + w, 0); }
  else {
    for (let j = c + 1; j <= c + w; j++) { g.setLine(r, j, 1, 0, WALL); g.setLine(r + h, j, 1, 0, WALL); }
    for (let i = r + 1; i <= r + h; i++) { g.setLine(i, c, 0, 1, WALL); g.setLine(i, c + w, 0, 1, WALL); }
  }
  return { grid: g, from: [under(rand, H), under(rand, Math.min(c, W))], to: [r + 1 + under(rand, h), c + 1 + under(rand, w)], known: { reach: false, reachDoors: false } };
}

/** A wall across the middle with a one-way stretch in it, and sometimes a gap further on: forth is short, back is round. */
export function oneWay(rand, H, W) {
  const g = new Grid(H, W), at = (W >> 1) - 1, wide = 1 + under(rand, Math.max(1, H >> 2)), top = under(rand, Math.max(1, H - wide - 1));
  for (let r = 0; r < H; r++) g.setLine(r, at, 0, 1, r >= top && r < top + wide ? FORE : WALL);
  const gap = rand() < 0.6 && top + wide < H ? H - 1 : -1;
  if (gap >= 0) g.setLine(gap, at, 0, 1, 0);
  const west = [under(rand, H), under(rand, at)], east = [under(rand, H), at + 1 + under(rand, W - at - 1)], forth = rand() < 0.5;
  return { grid: g, from: forth ? west : east, to: forth ? east : west, known: { reach: forth || gap >= 0 } };
}

/** A hall with a belt of difficult ground across it, sometimes with a way round its end: what it costs is known. */
export function terrain(rand, H, W) {
  const g = new Grid(H, W), at = (W >> 1) - 1, thick = 1 + under(rand, Math.max(1, Math.min(4, W - at - 3))), gap = rand() < 0.6 ? 1 + under(rand, 2) : 0;
  for (let r = 0; r < H - gap; r++) for (let c = at; c < at + thick; c++) g.rough[g.i(r, c)] = 1;
  const row = under(rand, H), from = [row, under(rand, Math.max(1, at - 1))], to = [under(rand, H), at + thick + under(rand, Math.max(1, W - at - thick))];
  return { grid: g, from, to, known: { reach: true } };
}

/**
 * Joe's jail cell: start and goal side by side with a wall between them, and the only way runs away from the goal, down one
 * half of the map and up the other. Neither how near it is nor "getting nearer" says how long to look. `how`: what is at
 * the far end of the wall: "open" a gap, "none" nothing (no way at all), "door" a shut door, "ajar" an open one; "slit" a
 * gap and none of the wall between start and goal (a case puts up as much of it as it likes).
 */
export function jail(rand, H, W, how = pick(rand, ["open", "none", "door", "ajar"])) {
  const g = new Grid(H, W), mid = W >> 1, row = 4;
  for (let r = 0; r < H; r++) g.setLine(r, mid - 1, 0, 1, WALL);
  if (how !== "none") g.setLine(H - 1, mid - 1, 0, 1, { open: 0, slit: 0, door: SHUT, ajar: AJAR }[how]);
  if (how === "slit") g.setLine(0, mid - 1, 0, 1, 0);
  // Both halves are packed with walls: rows of them with a few gaps, and between two rows cells open at one end.
  for (const [left, right] of [[0, mid - 1], [mid, W - 1]]) for (let r = row - 1; r < H - 1; r += row) {
    for (let c = left; c <= right; c++) g.setLine(r, c, 1, 0, WALL);
    for (let n = 0; n < 1 + (W >> 5); n++) g.setLine(r, left + under(rand, right - left + 1), 1, 0, 0);
    for (let c = left + 2 + under(rand, 3); c < right; c += 3 + under(rand, 3)) for (let k = 0, gap = under(rand, row); k < row && r + 1 + k < H; k++) if (k !== gap && r + 1 + k < H - 1) g.setLine(r + 1 + k, c, 0, 1, WALL);
  }
  return { grid: g, from: [0, mid - 1], to: [0, mid], known: { reach: how === "open" || how === "ajar", reachDoors: how !== "none" } };
}

export const BUILDS = { maze, thinMaze, spiral, comb, hall, tunnel, rooms, pillars, island, oneWay, terrain, jail };
