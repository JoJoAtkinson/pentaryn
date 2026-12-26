/**
 * The answers for the real maps, from plane geometry alone; no code and no constant of the module's.
 *
 * A walker is a disc as wide as the narrowest gap it fits through. Whether a way exists is not asked of a raster:
 * every two walls that stand closer together than the disc is wide get a bar between their nearest points. The disc's
 * middle can never cross a bar (it would be nearer to one of the two walls than its own radius), and the walls and bars
 * together enclose exactly the places the disc cannot leave: the walls' tubes are convex, so two of them meet in one
 * piece and the bars stand for all their meetings. So: a point walks from A to B without crossing a wall or a bar if and
 * only if the disc can. The point's walk is then found on a fine net of nodes (N to a square) whose steps are tested
 * against walls and bars exactly.
 *
 * Length comes as a bracket [low, high]: `low` is the net's shortest way less what a net of 16 directions can overstate,
 * `high` is a way pulled straight and checked against the walls again, and as much more as its bends lie a hair too close to
 * the corners. The true shortest lies between.
 *
 * One-way walls are no part of the tubes: they only refuse a step of the disc's middle in their direction. But where one
 * passes nearer to an ordinary wall than the disc's radius, the middle cannot cross it there at all, nor slip between the
 * two: that stretch is shut both ways and joined to the wall by a bar of its own (`seals`). The map's edge, which the
 * middle does not leave, is a line of the same kind.
 */

/** A hair for touching: 1e-7 squares. */
const HAIR = 1e-7;

const orient = (ax, ay, bx, by, cx, cy) => (ay - cy) * (bx - cx) - (ax - cx) * (by - cy);
/** Do two segments meet, ends and touching included? */
export function meet(ax, ay, bx, by, cx, cy, dx, dy) {
  if (Math.max(ax, bx) < Math.min(cx, dx) - HAIR || Math.max(cx, dx) < Math.min(ax, bx) - HAIR || Math.max(ay, by) < Math.min(cy, dy) - HAIR || Math.max(cy, dy) < Math.min(ay, by) - HAIR) return false;
  const e = 1e-10, s = v => (v > e ? 1 : v < -e ? -1 : 0);
  return s(orient(ax, ay, bx, by, cx, cy)) * s(orient(ax, ay, bx, by, dx, dy)) <= 0 && s(orient(cx, cy, dx, dy, ax, ay)) * s(orient(cx, cy, dx, dy, bx, by)) <= 0;
}
/** The point of segment a-b nearest to p, and how far. */
function nearest(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, l = vx * vx + vy * vy, t = l ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l)) : 0, x = ax + t * vx, y = ay + t * vy;
  return { x, y, d: Math.hypot(px - x, py - y) };
}
/** Two segments' nearest points: { d, a: [x, y], b: [x, y] }; d is 0 where they meet. */
export function gapOf(p, q) {
  if (meet(...p, ...q)) return { d: 0 };
  let best = { d: Infinity };
  for (const [s, o, swap] of [[p, q, false], [q, p, true]]) for (const i of [0, 2]) {
    const n = nearest(s[i], s[i + 1], ...o);
    if (n.d < best.d) best = { d: n.d, a: swap ? [n.x, n.y] : [s[i], s[i + 1]], b: swap ? [s[i], s[i + 1]] : [n.x, n.y] };
  }
  return best;
}

/** The sixteen steps of the net and their lengths in 1/408 of a node's distance (whole numbers, 0.05 % off). */
const STEP = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1]];
const COST = STEP.map(([x, y]) => (x && y ? (Math.abs(x) + Math.abs(y) === 2 ? 577 : 912) : 408));
const UNIT = 408, BACK = STEP.map(([x, y]) => STEP.findIndex(([u, v]) => u === -x && v === -y));
/** What sixteen directions overstate at worst: 1 / cos(half of 26.57 degrees). */
const CHAMFER = 1.0276;

/** Segments sorted into whole squares, for asking what is near. */
class Near {
  constructor(list, reach) {
    Object.assign(this, { list, reach, cells: new Map(), stamp: new Uint32Array(list.length), turn: 0 });
    list.forEach((c, i) => this.#cells(c, reach, k => { const l = this.cells.get(k); if (l) l.push(i); else this.cells.set(k, [i]); }));
  }
  #cells([ax, ay, bx, by], pad, visit) {
    for (let y = Math.floor(Math.min(ay, by) - pad); y <= Math.floor(Math.max(ay, by) + pad); y++) for (let x = Math.floor(Math.min(ax, bx) - pad); x <= Math.floor(Math.max(ax, bx) + pad); x++) visit(y * 4096 + x);
  }
  /** Every segment that may come within `reach` of this one, once. */
  *around(c) {
    const turn = ++this.turn, found = [];
    this.#cells(c, 0, k => { for (const i of this.cells.get(k) ?? []) if (this.stamp[i] !== turn) { this.stamp[i] = turn; found.push(i); } });
    yield* found;
  }
}

/** The bars for a disc `width` wide between these walls: [{ c, d, i, j }]. */
export function barsOf(lines, width, near = new Near(lines, width)) {
  const out = [];
  for (let i = 0; i < lines.length; i++) for (const j of near.around(lines[i])) {
    if (j <= i) continue;
    const g = gapOf(lines[i], lines[j]);
    if (g.d > HAIR && g.d < width - 1e-6) out.push({ c: [...g.a, ...g.b], d: g.d, i, j });
  }
  return out;
}

/** The map's edge as four lines. */
export const rimOf = ([x0, y0, x1, y1]) => [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];

/**
 * Where one-way walls and ordinary ones shut each other's gaps for a disc of this radius: the stretch of a one-way wall
 * that lies within a wall's tube is no place for the disc's middle, so it is shut both ways, and a bar joins it to that
 * wall. Bars like those of `barsOf`, `d` being the widest disc that still passes (twice the gap). A stretch is drawn only
 * between the bars' ends, and on to the one-way wall's own end where the tubes hold that too: a crossing between the last
 * bar and the end of the tube can be pushed along to where it is free, and the net needs every bit of a narrow opening.
 * (The opening left is as wide as the gap: the net, 1/16 of a square, finds its way where the radius is no less than that.)
 */
export function seals(lines, oneWay, area, radius, near = new Near(lines, radius)) {
  const out = [], r = radius - 1e-6;
  for (const c of rimOf(area)) for (const i of near.around(c)) { const g = gapOf(lines[i], c); if (g.d > HAIR && g.d < r) out.push({ c: [...g.a, ...g.b], d: 2 * g.d, i }); }
  for (const { c } of oneWay) {
    const L = Math.hypot(c[2] - c[0], c[3] - c[1]), at = t => [c[0] + (c[2] - c[0]) * t, c[1] + (c[3] - c[1]) * t], held = [];
    for (const i of near.around(c)) {
      const l = lines[i], g = gapOf(l, c);
      if (g.d >= r) continue;
      // How far a wall is from a point on a line falls and then rises: so what is within the radius is one stretch.
      const off = t => gapOf([...at(t), ...at(t)], l).d;
      let a = 0, b = 1;
      if (g.b) a = b = Math.abs(c[2] - c[0]) > Math.abs(c[3] - c[1]) ? (g.b[0] - c[0]) / (c[2] - c[0]) : (g.b[1] - c[1]) / (c[3] - c[1]);
      else { for (let n = 0; n < 60; n++) { const u = a + (b - a) / 3, v = b - (b - a) / 3; if (off(u) <= off(v)) b = v; else a = u; } a = b = (a + b) / 2; }
      const m = a, edge = end => { if (off(end) < r) return end; let lo = m, hi = end; for (let n = 0; n < 50; n++) { const x = (lo + hi) / 2; if (off(x) < r) lo = x; else hi = x; } return lo; };
      held.push({ from: edge(0), to: edge(1), m });
      if (g.d > HAIR) out.push({ c: [...g.a, ...g.b], d: 2 * g.d, i });
    }
    held.sort((x, y) => x.from - y.from);
    for (let n = 0; n < held.length;) {
      const one = { ...held[n], first: held[n].m, last: held[n].m };
      for (n++; n < held.length && held[n].from <= one.to + 1e-9; n++) { one.to = Math.max(one.to, held[n].to); one.first = Math.min(one.first, held[n].m); one.last = Math.max(one.last, held[n].m); }
      const s = one.from <= 0 ? 0 : one.first, e = one.to >= 1 ? 1 : one.last;
      if ((e - s) * L > HAIR) out.push({ c: [...at(s), ...at(e)], d: 0, along: true });
    }
  }
  return out;
}

/** The ground of one body on one map: { lines, oneWay, area } in squares. `width` 0 is a bare point: walls only, as a line of sight. */
export class Ground {
  constructor({ lines, oneWay = [], area }, width, { net = 16 } = {}) {
    const [x0, y0, x1, y1] = area;
    Object.assign(this, { lines, oneWay, area, width, N: net, cols: Math.floor(x1 * net) + 1, rows: Math.floor(y1 * net) + 1 });
    this.bars = width ? [...barsOf(lines, width), ...seals(lines, oneWay, area, width / 2)] : [];
    this.solid = [...lines, ...this.bars.map(b => b.c)];
    /** Which of the sixteen steps are refused, a bit each. */
    this.shut = new Uint16Array(this.cols * this.rows);
    /** Nodes nearer to a wall than the disc's middle may ever come: only for length, less the net's own coarseness. */
    this.tight = new Uint8Array(this.cols * this.rows);
    // Between two walls that leaves room for the net on both sides of the middle; between a wall and a one-way wall, or the map's edge, there is only the one side, so there it is twice as much.
    const keep = Math.max(0, width / 2 - 0.75 / net), less = Math.max(0, width / 2 - 1.5 / net), thin = [...oneWay.map(o => o.c), ...rimOf(area)], beside = new Near(thin, width / 2), one = (x, y) => { for (const i of beside.around([x, y, x, y])) if (nearest(x, y, ...thin[i]).d < width / 2) return true; return false; };
    for (const c of lines) if (keep) this.#nodes(c, keep, (k, x, y) => { if (this.tight[k]) return; const d = nearest(x, y, ...c).d; if (d < less || d < keep && !one(x, y)) this.tight[k] = 1; });
    for (const c of this.solid) this.#refuse(c, 0);
    for (const o of oneWay) this.#refuse(o.c, o.dir);
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (c / net < x0 || r / net < y0) this.tight[r * this.cols + c] = 1;
    this.near = new Near(lines, Math.max(width / 2, 0.01));
    this.nearBars = new Near(this.bars.map(b => b.c), 0.01);
    this.keep = keep; this.least = less;
  }
  #nodes([ax, ay, bx, by], pad, visit) {
    const { N, cols, rows } = this;
    // Only the nodes along the segment, row by row, not the whole box of a long slanting one.
    const r0 = Math.max(0, Math.ceil((Math.min(ay, by) - pad) * N)), r1 = Math.min(rows - 1, Math.floor((Math.max(ay, by) + pad) * N));
    for (let r = r0; r <= r1; r++) {
      let lo = Math.min(ax, bx), hi = Math.max(ax, bx);
      if (Math.abs(by - ay) > 1e-9) {
        const a = ax + (bx - ax) * Math.max(0, Math.min(1, (r / N - pad - ay) / (by - ay))), b = ax + (bx - ax) * Math.max(0, Math.min(1, (r / N + pad - ay) / (by - ay)));
        lo = Math.min(a, b); hi = Math.max(a, b);
      }
      for (let c = Math.max(0, Math.ceil((lo - pad) * N)), end = Math.min(cols - 1, Math.floor((hi + pad) * N)); c <= end; c++) visit(r * cols + c, c / N, r / N);
    }
  }
  #refuse(c, dir) {
    const { N } = this;
    this.#nodes(c, 2.3 / N, (k, x, y) => {
      for (let s = 0; s < 16; s++) {
        if (this.shut[k] & (1 << s)) continue;
        const X = x + STEP[s][0] / N, Y = y + STEP[s][1] / N;
        if (!meet(x, y, X, Y, ...c)) continue;
        // Core: a one-way wall lets pass whoever comes from the side its direction names (1: left of the drawn line, 2: right).
        if (dir) { const o = orient(...c, x, y), side = o < 0 ? 1 : o > 0 ? 2 : 0; if (!side || side === dir) continue; }
        this.shut[k] |= 1 << s;
      }
    });
  }

  /** The net's point for a place: the nearest, but on the same side of every one-way wall, however close by it is. */
  node([x, y]) {
    const cx = Math.round(x * this.N), cy = Math.round(y * this.N), here = cy * this.cols + cx, over = k => this.oneWay.some(o => meet(x, y, ...this.place(k), ...o.c));
    if (!this.oneWay.length || !over(here)) return here;
    let best = here, least = Infinity;
    for (let j = Math.max(0, cy - 2); j <= Math.min(this.rows - 1, cy + 2); j++) for (let i = Math.max(0, cx - 2); i <= Math.min(this.cols - 1, cx + 2); i++) {
      const d = Math.hypot(i / this.N - x, j / this.N - y), k = j * this.cols + i;
      if (d < least && !this.tight[k] && !over(k)) { best = k; least = d; }
    }
    return best;
  }
  place(k) { return [(k % this.cols) / this.N, Math.floor(k / this.cols) / this.N]; }
  /** How far the nearest wall is from a point, up to one square. */
  room([x, y]) { let d = 1; for (const i of (this.wide ??= new Near(this.lines, 1)).around([x, y, x, y])) { const c = this.lines[i]; if (Math.min(c[0], c[2]) - 1 > x || Math.max(c[0], c[2]) + 1 < x || Math.min(c[1], c[3]) - 1 > y || Math.max(c[1], c[3]) + 1 < y) continue; d = Math.min(d, nearest(x, y, ...c).d); } return d; }

  /** Every node's distance from a point (or, `back`, to it), as whole numbers; -1 where none leads. `prev`: the step that led there. */
  flood(from, { back = false, until = -1 } = {}) {
    const { cols, rows, shut, tight } = this, dist = new Int32Array(cols * rows).fill(-1), prev = new Int8Array(cols * rows).fill(-1), done = new Uint8Array(cols * rows);
    const ring = Array.from({ length: 913 }, () => []), start = this.node(from);
    dist[start] = 0; ring[0].push(start);
    let left = 1;
    for (let d = 0; left; d++) {
      const slot = ring[d % 913];
      for (let n = 0; n < slot.length; n++) {
        const k = slot[n]; left--;
        if (done[k] || dist[k] !== d) continue;
        done[k] = 1;
        if (k === until) return { dist, prev, start, back };
        const c = k % cols, r = (k - c) / cols;
        for (let s = 0; s < 16; s++) {
          const C = c + STEP[s][0], R = r + STEP[s][1];
          if (C < 0 || R < 0 || C >= cols || R >= rows) continue;
          const j = R * cols + C;
          if (done[j] || tight[j] || (back ? shut[j] & (1 << BACK[s]) : shut[k] & (1 << s))) continue;
          const e = d + COST[s];
          if (dist[j] !== -1 && dist[j] <= e) continue;
          dist[j] = e; prev[j] = s; ring[e % 913].push(j); left++;
        }
      }
      slot.length = 0;
    }
    return { dist, prev, start, back };
  }
  /** Of a flood: the least the way to a point can be long, in squares; Infinity where none leads. */
  low(flood, to) { const d = flood.dist[this.node(to)]; return d < 0 ? Infinity : d / UNIT / this.N; }
  /** The nodes from the flood's point to this one, as points. */
  trail(flood, to) {
    const out = []; let k = this.node(to);
    if (flood.dist[k] < 0) return null;
    while (k !== flood.start) { out.push(this.place(k)); const s = flood.prev[k]; k -= STEP[s][1] * this.cols + STEP[s][0]; }
    out.push(this.place(k));
    return flood.back ? out : out.reverse();
  }
  /** May the disc's middle go straight from a to b? No wall or bar crossed, no one-way wall against it, and as far from every wall as the nodes are. */
  straight(a, b) {
    const s = [...a, ...b];
    for (const i of this.near.around(s)) if (gapOf(s, this.lines[i]).d < Math.max(this.keep - 1e-6, 1e-6)) return false;
    for (const i of this.nearBars.around(s)) if (meet(...s, ...this.bars[i].c)) return false;
    for (const o of this.oneWay) if (meet(...s, ...o.c)) { const v = orient(...o.c, ...a), side = v < 0 ? 1 : v > 0 ? 2 : 0; if (side !== o.dir) return false; }
    return true;
  }
  /** A trail pulled straight: from each point on to the farthest one in a straight line. */
  pull(trail) {
    const once = t => {
      const out = [t[0]];
      for (let i = 0; i < t.length - 1;) {
        let ok = i + 1, bad = t.length;
        for (let hop = 1; i + hop < bad; hop *= 2) { if (hop === 1 || this.straight(t[i], t[i + hop])) ok = i + hop; else bad = i + hop; }
        if (bad === t.length && t.length - 1 > ok && this.straight(t[i], t[t.length - 1])) ok = t.length - 1;
        while (bad - ok > 1) { const m = (ok + bad) >> 1; if (this.straight(t[i], t[m])) ok = m; else bad = m; }
        out.push(t[ok]); i = ok;
      }
      return out;
    };
    const cut = t => t.slice(1).flatMap((p, i) => { const q = t[i], n = Math.max(1, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) * 8)); return Array.from({ length: n }, (_, k) => [q[0] + (p[0] - q[0]) * (k + 1) / n, q[1] + (p[1] - q[1]) * (k + 1) / n]); });
    let best = once(trail);
    // Cut into short pieces again and pulled from the middles: what a corner of the net left bent.
    for (let n = 0; n < 4; n++) { const fine = [best[0], ...cut(best)], half = [fine[0], ...fine.slice(1).filter((_, i) => i % 2 === n % 2), fine.at(-1)], next = once(this.#sound(half) ? half : fine); if (long(next) < long(best) - 1e-4) best = next; }
    return best;
  }
  #sound(t) { for (let i = 1; i < t.length; i++) if (!this.straight(t[i - 1], t[i])) return false; return true; }

  /** The way from a to b: { low, high, way } in squares, or null where none leads. */
  way(a, b, flood = this.flood(a)) {
    const end = flood.back ? a : b, trail = this.trail(flood, end);
    if (!trail) return null;
    const way = this.pull(trail), straight = Math.hypot(a[0] - b[0], a[1] - b[1]), net = flood.dist[this.node(end)] / UNIT / this.N;
    return { low: Math.max(straight, net / CHAMFER - 0.1), high: Math.min(net, long(way)) + 0.05 + 1.1 * (this.width / 2 - this.least) * turned(way), way };
  }
}
/** How much a way turns, in radians. */
const turned = w => { let sum = 0; for (let i = 2; i < w.length; i++) { const d = Math.abs(Math.atan2(w[i][1] - w[i - 1][1], w[i][0] - w[i - 1][0]) - Math.atan2(w[i - 1][1] - w[i - 2][1], w[i - 1][0] - w[i - 2][0])); sum += Math.min(d, 2 * Math.PI - d); } return sum; };
export const long = t => t.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - t[i][0], p[1] - t[i][1]), 0);
