/**
 * Walls as geometry, for the extreme set. A generator draws in squares; finished walls are whole pixels at GRID to a
 * square, because Foundry stores whole pixels: the key and an engine then read exactly the same walls.
 *
 * Nothing here or in key.mjs is taken from the module, nor from the older key (../key): these ways are narrower than a
 * square and lie off the grid.
 */
export const GRID = 100;

/** mulberry32: a repeatable random in [0, 1). */
export function dice(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  next.under = n => Math.floor(next() * n);
  next.pick = list => list[next.under(list.length)];
  next.spread = x => (2 * next() - 1) * x;
  return next;
}

/** The walls with a crack in one of them (asks.mjs `crackOf`), or as they are. */
export const cracked = (walls, crack) => (crack ? walls.toSpliced(crack.wall, 1, ...crack.parts) : walls);

const px = v => Math.round(v * GRID);

/** Collects lines drawn in squares; `finish` gives walls [x0, y0, x1, y1] in whole pixels that meet only at their ends. */
export class Drawing {
  lines = [];
  /** A run of straight walls through these points. */
  line(points) {
    for (let i = 1; i < points.length; i++) this.lines.push([px(points[i - 1][0]), px(points[i - 1][1]), px(points[i][0]), px(points[i][1])]);
    return this;
  }
  finish() {
    let walls = unique(this.lines);
    // A wall that ends on another, or crosses it, splits it there. Rounding the spot bends a wall by under a pixel, which
    // can make a new touch: again until nothing changes.
    for (let round = 0; ; round++) {
      const cuts = touches(walls);
      if (!cuts.size) break;
      if (round > 30) throw new Error("the walls do not come to rest");
      walls = unique(walls.flatMap((w, i) => {
        const at = cuts.get(i);
        if (!at) return [w];
        const [x0, y0, x1, y1] = w, along = ([x, y]) => (x - x0) * (x1 - x0) + (y - y0) * (y1 - y0);
        const stops = [[x0, y0], ...at.toSorted((a, b) => along(a) - along(b)), [x1, y1]];
        return stops.slice(1).map((p, k) => [...stops[k], ...p]);
      }));
    }
    return joined(walls);
  }
}

function unique(walls) {
  const seen = new Set(), out = [];
  for (let [a, b, c, d] of walls) {
    if (a === c && b === d) continue;
    if (a > c || (a === c && b > d)) [a, b, c, d] = [c, d, a, b];
    const k = `${a},${b},${c},${d}`;
    if (!seen.has(k)) { seen.add(k); out.push([a, b, c, d]); }
  }
  return out;
}

/** wall -> the spots inside it where another wall ends on it (within 0.75 px) or crosses it. */
function touches(walls) {
  const index = new Index(walls, GRID), cuts = new Map(), cut = (i, p) => { const l = cuts.get(i) ?? []; if (!l.some(q => q[0] === p[0] && q[1] === p[1])) l.push(p); cuts.set(i, l); };
  const inside = ([x0, y0, x1, y1], x, y) => {
    if ((x === x0 && y === y0) || (x === x1 && y === y1)) return false;
    const dx = x1 - x0, dy = y1 - y0, n = dx * dx + dy * dy, t = (x - x0) * dx + (y - y0) * dy;
    if (t <= 0 || t >= n) return false;
    const s = (x - x0) * dy - (y - y0) * dx;
    return s * s <= 0.5625 * n;
  };
  for (let k = 0; k < index.first.length - 1; k++) for (let a = index.first[k]; a < index.first[k + 1]; a++) for (let b = a + 1; b < index.first[k + 1]; b++) {
    const i = index.items[a], j = index.items[b], p = walls[i], q = walls[j];
    let met = false;
    for (const [u, v, n] of [[p, q, i], [q, p, j]]) for (const e of [0, 2]) if (inside(u, v[e], v[e + 1])) { cut(n, [v[e], v[e + 1]]); met = true; }
    if (met || !crosses(...p, ...q)) continue;
    const [x0, y0, x1, y1] = p, [x2, y2, x3, y3] = q, d = (x1 - x0) * (y3 - y2) - (y1 - y0) * (x3 - x2), t = ((x2 - x0) * (y3 - y2) - (y2 - y0) * (x3 - x2)) / d;
    const at = [Math.round(x0 + t * (x1 - x0)), Math.round(y0 + t * (y1 - y0))];
    for (const [n, w] of [[i, p], [j, q]]) if (!(at[0] === w[0] && at[1] === w[1]) && !(at[0] === w[2] && at[1] === w[3])) cut(n, at);
  }
  return cuts;
}

/** Walls in one straight line become one wall where nothing else ends between them. */
function joined(walls) {
  const ends = new Map(), key = (x, y) => x * 4194304 + y, live = walls.map(w => w);
  const add = (k, i) => { const l = ends.get(k); if (l) l.push(i); else ends.set(k, [i]); };
  walls.forEach(([a, b, c, d], i) => { add(key(a, b), i); add(key(c, d), i); });
  for (const [k, l] of ends) {
    if (l.length !== 2) continue;
    const [i, j] = l, far = w => (key(w[0], w[1]) === k ? [w[2], w[3]] : [w[0], w[1]]);
    const w = live[i], v = live[j], x = Math.floor(k / 4194304 + 0.5), y = k - x * 4194304, [ax, ay] = far(w), [bx, by] = far(v);
    if ((ax - x) * (by - y) !== (ay - y) * (bx - x) || (ax - x) * (bx - x) + (ay - y) * (by - y) >= 0) continue;
    live[i] = [ax, ay, bx, by]; live[j] = null;
    const other = ends.get(key(bx, by)); other[other.indexOf(j)] = i;
  }
  return unique(live.filter(Boolean));
}

const side = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
/** Do two lines cross, inside both? */
export function crosses(ax, ay, bx, by, cx, cy, dx, dy) {
  const a = side(ax, ay, bx, by, cx, cy), b = side(ax, ay, bx, by, dx, dy);
  if ((a > 0 && b > 0) || (a < 0 && b < 0) || !a || !b) return false;
  const c = side(cx, cy, dx, dy, ax, ay), d = side(cx, cy, dx, dy, bx, by);
  return (c > 0 && d < 0) || (c < 0 && d > 0);
}
/** Squared distance from a point to a line. */
export function off(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, n = dx * dx + dy * dy;
  let t = n ? ((x - ax) * dx + (y - ay) * dy) / n : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const u = ax + t * dx - x, v = ay + t * dy - y;
  return u * u + v * v;
}

/** The point of a line nearest to (x, y). */
export function nearest(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, n = dx * dx + dy * dy, t = n ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / n)) : 0;
  return [ax + t * dx, ay + t * dy];
}

/** The shortest line between two lines: { l, c: [x0, y0, x1, y1] }; l is 0 where they meet. */
export function between(p, q) {
  if (crosses(...p, ...q)) return { l: 0, c: null };
  let best = { l: Infinity, c: null };
  for (const [u, v] of [[p, q], [q, p]]) for (const e of [0, 2]) { const at = nearest(u[e], u[e + 1], ...v), l = Math.hypot(at[0] - u[e], at[1] - u[e + 1]); if (l < best.l) best = { l, c: [u[e], u[e + 1], ...at] }; }
  return best;
}

/** The walls by place: which run through each cell of `cell` pixels. Coordinates may be anything from 0 up. */
export class Index {
  constructor(walls, cell = GRID, [w, h] = [0, 0]) {
    let right = w, bottom = h;
    for (const [a, b, c, d] of walls) { right = Math.max(right, a, c); bottom = Math.max(bottom, b, d); }
    this.cell = cell; this.W = Math.floor(right / cell) + 2; this.H = Math.floor(bottom / cell) + 2; this.n = walls.length;
    this.c = new Float64Array(4 * walls.length);
    walls.forEach((x, i) => this.c.set(x, 4 * i));
    const count = new Int32Array(this.W * this.H + 1);
    for (let i = 0; i < this.n; i++) this.#cells(i, k => count[k + 1]++);
    for (let k = 0; k < this.W * this.H; k++) count[k + 1] += count[k];
    this.first = count; this.items = new Int32Array(count[this.W * this.H]);
    const at = count.slice();
    for (let i = 0; i < this.n; i++) this.#cells(i, k => { this.items[at[k]++] = i; });
    this.stamp = new Int32Array(this.n); this.now = 0;
  }
  #cells(i, take) {
    const { c, cell, W, H } = this;
    let ax = c[4 * i], ay = c[4 * i + 1], bx = c[4 * i + 2], by = c[4 * i + 3];
    if (ax > bx) [ax, ay, bx, by] = [bx, by, ax, ay];
    const slope = bx > ax ? (by - ay) / (bx - ax) : 0, at = x => ay + (x - ax) * slope;
    // A pixel to spare on every side: a wall on the line between two cells belongs to both.
    for (let i0 = Math.max(0, Math.floor((ax - 1) / cell)), i1 = Math.min(W - 1, Math.floor((bx + 1) / cell)); i0 <= i1; i0++) {
      const x0 = Math.max(ax, i0 * cell - 1), x1 = Math.min(bx, (i0 + 1) * cell + 1);
      const [u, v] = bx > ax ? [at(x0), at(x1)] : [ay, by], top = Math.min(u, v), low = Math.max(u, v);
      for (let j = Math.max(0, Math.floor((top - 1) / cell)), j1 = Math.min(H - 1, Math.floor((low + 1) / cell)); j <= j1; j++) take(j * W + i0);
    }
  }
  /** Can a disc of radius `r` slide straight from a to b without coming nearer than `r` to a wall? */
  clear(ax, ay, bx, by, r) {
    const { c, cell, W, H, first, items, stamp } = this, now = ++this.now, least = r > 0 ? (r - 1e-6) * (r - 1e-6) : 0;
    if (ax > bx) { let t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; }
    const wide = bx - ax > 1e-9, slope = wide ? (by - ay) / (bx - ax) : 0, low = Math.min(ay, by), high = Math.max(ay, by);
    for (let i = Math.max(0, Math.floor((ax - r) / cell)), i1 = Math.min(W - 1, Math.floor((bx + r) / cell)); i <= i1; i++) {
      let u = low, v = high;
      if (wide) { const p = ay + (Math.max(ax, i * cell - r) - ax) * slope, q = ay + (Math.min(bx, (i + 1) * cell + r) - ax) * slope; u = Math.max(low, Math.min(p, q)); v = Math.min(high, Math.max(p, q)); }
      for (let j = Math.max(0, Math.floor((u - r) / cell)), j1 = Math.min(H - 1, Math.floor((v + r) / cell)); j <= j1; j++) for (let k = j * W + i, a = first[k]; a < first[k + 1]; a++) {
        const n = items[a];
        if (stamp[n] === now) continue;
        stamp[n] = now;
        const cx = c[4 * n], cy = c[4 * n + 1], dx = c[4 * n + 2], dy = c[4 * n + 3];
        if (off(cx, cy, ax, ay, bx, by) < least || off(dx, dy, ax, ay, bx, by) < least || off(ax, ay, cx, cy, dx, dy) < least || off(bx, by, cx, cy, dx, dy) < least || crosses(ax, ay, bx, by, cx, cy, dx, dy)) return false;
      }
    }
    return true;
  }
  /** The walls that come within `r` of the line from a to b, as [x0, y0, x1, y1]. */
  near(ax, ay, bx, by, r) {
    const { c, cell, W, H, first, items, stamp } = this, now = ++this.now, out = [];
    for (let i = Math.max(0, Math.floor((Math.min(ax, bx) - r) / cell)); i <= Math.min(W - 1, Math.floor((Math.max(ax, bx) + r) / cell)); i++) for (let j = Math.max(0, Math.floor((Math.min(ay, by) - r) / cell)); j <= Math.min(H - 1, Math.floor((Math.max(ay, by) + r) / cell)); j++) {
      // A long slanting line has many cells in its box and few beside it.
      if (off((i + 0.5) * cell, (j + 0.5) * cell, ax, ay, bx, by) > (r + 0.71 * cell) ** 2) continue;
      for (let k = j * W + i, a = first[k]; a < first[k + 1]; a++) {
        const n = items[a];
        if (stamp[n] === now) continue;
        stamp[n] = now;
        const w = [c[4 * n], c[4 * n + 1], c[4 * n + 2], c[4 * n + 3]];
        if (between([ax, ay, bx, by], w).l < r) out.push(w);
      }
    }
    return out;
  }
  /** Is there a wall within `r` of a point on the side that (u, v) points to? */
  across(x, y, u, v, r) {
    const { c, cell, W, H, first, items } = this;
    for (let i = Math.max(0, Math.floor((x - r) / cell)); i <= Math.min(W - 1, Math.floor((x + r) / cell)); i++) for (let j = Math.max(0, Math.floor((y - r) / cell)); j <= Math.min(H - 1, Math.floor((y + r) / cell)); j++) {
      for (let k = j * W + i, a = first[k]; a < first[k + 1]; a++) {
        const n = 4 * items[a], [px, py] = nearest(x, y, c[n], c[n + 1], c[n + 2], c[n + 3]), dx = px - x, dy = py - y;
        if (dx * u + dy * v > 0 && dx * dx + dy * dy < r * r) return true;
      }
    }
    return false;
  }
  /** Distance from a point to the nearest wall, `most` if none is that near. */
  room(x, y, most = GRID) {
    const { c, cell, W, H, first, items } = this;
    let best = most * most;
    for (let i = Math.max(0, Math.floor((x - most) / cell)); i <= Math.min(W - 1, Math.floor((x + most) / cell)); i++) for (let j = Math.max(0, Math.floor((y - most) / cell)); j <= Math.min(H - 1, Math.floor((y + most) / cell)); j++) {
      for (let k = j * W + i, a = first[k]; a < first[k + 1]; a++) { const n = 4 * items[a]; best = Math.min(best, off(x, y, c[n], c[n + 1], c[n + 2], c[n + 3])); }
    }
    return Math.sqrt(best);
  }
}

export const lengthOf = way => { let s = 0; for (let i = 1; i < way.length; i++) s += Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]); return s; };
/** The place `far` along a way, and the way up to it. */
export function along(way, far) {
  const done = [way[0]];
  for (let i = 1; i < way.length; i++) {
    const [ax, ay] = way[i - 1], [bx, by] = way[i], l = Math.hypot(bx - ax, by - ay);
    if (l >= far) { const t = l ? far / l : 0, at = [ax + t * (bx - ax), ay + t * (by - ay)]; return { at, done: [...done, at] }; }
    far -= l; done.push(way[i]);
  }
  return { at: way.at(-1), done };
}
