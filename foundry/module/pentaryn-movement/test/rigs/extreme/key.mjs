/**
 * The answer key of the extreme set: is there a way for a body, and how long is the shortest? Worked out on the walls as
 * lines, with no squares of any size, and by nothing of the module's.
 *
 * A body is a disc of radius `room` (half the narrowest gap it fits through) and may come no nearer than that to a wall.
 * The shortest way is then a taut string: straight pieces that bend only round the ends of walls, at `room` from them.
 * So the only points that matter are those bends, and two bends are joined when the disc can slide straight from one to
 * the other. Dijkstra over that, to the end: what it does not reach cannot be reached.
 *
 * The bend round a wall's end is an arc; here it is a corner every 30 degrees or less, just outside the arc. That makes
 * a way that can truly be walked, a trifle too long. With `room` made smaller by cos 15 degrees the same corners lie
 * inside the arc, and the answer is a trifle too short. The truth is between the two: `bracket`.
 *
 * Just outside the arc is up to half a pixel too far out in two cases, and there the corners come closer to it:
 *   a passage hardly wider than the body: the corner is halved, and halved again, until it has room to spare in there or
 *     lies within a ten-thousandth of a pixel of the arc (`#corner`)
 *   somebody who stands between the arc and its corner sees no corner at all, the wall's end is in the way: he gets
 *     corners of his own round the rest of that arc (`#steps`)
 * So a No is a No for every body but one that fits by less than about that ten-thousandth.
 *
 * All in pixels (GRID to a square).
 */
import { Index, lengthOf } from "./walls.mjs";

const PIECE = Math.PI / 6;
/** The smaller radius whose corners lie within the arc of the full one. */
export const INNER = Math.cos(PIECE / 2);
/** How far outside the arc the finest corner may lie, in pixels. */
const FINEST = 1e-4;

export class Key {
  /** `walls`: [[x0, y0, x1, y1]] in pixels, those that block now. `room` in pixels. */
  constructor(walls, room, size) {
    this.room = room; this.index = new Index(walls, 100, size);
    this.#bends(walls);
  }

  /** Every corner the string can bend round: place, the outward direction, and the sine of half the turn it covers. */
  #bends(walls) {
    const joints = new Map(), { index } = this, x = [], y = [], nx = [], ny = [], turn = [], halves = [];
    const take = (px, py, u, v, half) => { x.push(px); y.push(py); nx.push(u); ny.push(v); turn.push(Math.sin(half) + 1e-6); halves.push(half); };
    for (const [a, b, c, d] of walls) for (const [px, py, qx, qy] of [[a, b, c, d], [c, d, a, b]]) {
      const k = px * 4194304 + py, at = Math.atan2(qy - py, qx - px), j = joints.get(k);
      if (j) j.out.push(at); else joints.set(k, { x: px, y: py, out: [at] });
    }
    for (const j of joints.values()) {
      // The directions in which this end is the nearest thing of all the walls that meet here: half a circle each, away from the wall.
      let lo = j.out[0] + Math.PI / 2, hi = lo + Math.PI;
      for (const at of j.out.slice(1)) {
        const mid = (lo + hi) / 2;
        let c = at + Math.PI;
        c += 2 * Math.PI * Math.round((mid - c) / (2 * Math.PI));
        lo = Math.max(lo, c - Math.PI / 2); hi = Math.min(hi, c + Math.PI / 2);
        if (hi - lo < 1e-7) break;
      }
      if (hi - lo < 1e-7) continue;
      const n = Math.ceil((hi - lo) / PIECE - 1e-9), half = (hi - lo) / n / 2;
      for (let i = 0; i < n; i++) this.#corner(j.x, j.y, lo + (2 * i + 1) * half, half, take);
    }
    Object.assign(this, { n: x.length, x: Float64Array.from(x), y: Float64Array.from(y), nx: Float64Array.from(nx), ny: Float64Array.from(ny), turn: Float64Array.from(turn), half: Float64Array.from(halves) });
    const { cell, W, H } = index, first = new Int32Array(W * H + 1), of = i => Math.min(H - 1, Math.max(0, Math.floor(y[i] / cell))) * W + Math.min(W - 1, Math.max(0, Math.floor(x[i] / cell)));
    for (let i = 0; i < this.n; i++) first[of(i) + 1]++;
    for (let k = 0; k < W * H; k++) first[k + 1] += first[k];
    const at = first.slice(), items = new Int32Array(this.n);
    for (let i = 0; i < this.n; i++) items[at[of(i)]++] = i;
    this.first = first; this.items = items; this.seen = new Int32Array(W * H); this.look = 0;
  }

  /** The corner for the arc round (jx, jy), `half` to either side of the angle `a`; finer ones where it has no room, or hardly any. */
  #corner(jx, jy, a, half, take) {
    const { room, index } = this, u = Math.cos(a), v = Math.sin(a), far = room / Math.cos(half), px = jx + far * u, py = jy + far * v, last = far - room < FINEST;
    const free = index.clear(px, py, px, py, room);
    // What stands across from it has corners that lie as far out as this one.
    if (free && (last || !index.across(px, py, u, v, room + 2 * (far - room)))) return take(px, py, u, v, half);
    // Nowhere on this arc is there room: its middle is nearer to a wall than all of the arc could make good.
    if (last || index.room(jx + room * u, jy + room * v, room) < room - room * half - 1e-6) return;
    this.#corner(jx, jy, a - half / 2, half / 2, take); this.#corner(jx, jy, a + half / 2, half / 2, take);
  }

  /** Corners for one who stands at (px, py) between an arc and its corner: [{ x, y, way }], `way` the points from him to it. Mostly none. */
  #steps(px, py) {
    const { room, x, y, nx, ny, half, first, items, index: { cell, W, H } } = this, out = [], reach = room * 0.3 + 1;
    for (let i = Math.max(0, Math.floor((px - reach) / cell)); i <= Math.min(W - 1, Math.floor((px + reach) / cell)); i++) for (let j = Math.max(0, Math.floor((py - reach) / cell)); j <= Math.min(H - 1, Math.floor((py + reach) / cell)); j++) {
      for (let k = first[j * W + i]; k < first[j * W + i + 1]; k++) {
        const n = items[k], h = half[n], far = room / Math.cos(h), jx = x[n] - far * nx[n], jy = y[n] - far * ny[n], u = px - jx, v = py - jy, l = Math.hypot(u, v);
        if (l > far) continue;
        // Where he stands on this arc, and how much farther round it a string from him first touches it.
        const at = Math.atan2(u * ny[n] * -1 + v * nx[n], u * nx[n] + v * ny[n]), lift = Math.acos(Math.min(1, room / l)), mid = Math.atan2(ny[n], nx[n]);
        if (Math.abs(at) > h) continue;
        for (const s of [1, -1]) {
          const rest = (h - lift - s * at) / 2, way = [[px, py]], corners = [];
          if (rest < 1e-9) continue;
          this.#corner(jx, jy, mid + s * (h - rest), rest, (cx, cy) => corners.push([cx, cy]));
          corners.sort((a, b) => Math.hypot(a[0] - px, a[1] - py) - Math.hypot(b[0] - px, b[1] - py));
          for (const c of corners) { if (!this.index.clear(...way.at(-1), ...c, room)) break; way.push(c); out.push({ x: c[0], y: c[1], way: way.slice() }); }
        }
      }
    }
    return out;
  }

  /** Every bend that one who stands at (px, py) gets to first: take(i, distance, the points between if there are any). */
  leave(px, py, take) {
    this.sight(px, py, (i, l) => take(i, l, null));
    for (const s of this.#steps(px, py)) { const l = lengthOf(s.way); this.sight(s.x, s.y, (i, m) => take(i, l + m, s.way)); }
  }
  /** The way from (px, py) to (qx, qy) with no bend but his own few corners, or null. */
  straight(px, py, qx, qy) {
    const { index, room } = this;
    if (index.clear(px, py, qx, qy, room)) return [[px, py], [qx, qy]];
    let best = null, least = Infinity;
    const a = [{ x: px, y: py, way: [[px, py]] }, ...this.#steps(px, py)], b = [{ x: qx, y: qy, way: [[qx, qy]] }, ...this.#steps(qx, qy)];
    if (a.length + b.length > 2) for (const s of a) for (const t of b) if (index.clear(s.x, s.y, t.x, t.y, room)) { const way = [...s.way, ...t.way.toReversed()], l = lengthOf(way); if (l < least) { least = l; best = way; } }
    return best;
  }

  /**
   * Every bend in sight of (px, py) that a taut string can reach from there: take(i, distance). `from`: the bend it
   * stands on. Cell by cell outwards; a line of sight goes through one cell of each |dx| + |dy| in turn, so a wall seen in
   * a nearer cell hides what is behind it in every farther one, and a cell wholly hidden ends that branch.
   */
  sight(px, py, take, from = -1) {
    const { index, x, y, nx, ny, turn, room, seen } = this, { cell, W, H, c, first, items } = index, look = ++this.look;
    const i0 = Math.min(W - 1, Math.max(0, Math.floor(px / cell))), j0 = Math.min(H - 1, Math.max(0, Math.floor(py / cell)));
    let hidden = [], queue = [j0 * W + i0], nears = [];
    seen[queue[0]] = look;
    while (queue.length) {
      const next = [];
      nears.length = 0;
      for (const k of queue) {
        const i = k % W, j = (k - i) / W, left = i * cell, top = j * cell;
        if (k !== queue[0] || i !== i0 || j !== j0) {
          const box = extent(px, py, left, top, left + cell, top + cell);
          if (box && covered(hidden, box[0], box[1])) continue;
        }
        for (let a = this.first[k]; a < this.first[k + 1]; a++) {
          const n = this.items[a];
          if (n === from) continue;
          const dx = x[n] - px, dy = y[n] - py, l = Math.sqrt(dx * dx + dy * dy);
          if (l > 1e-9 && (Math.abs(dx * nx[n] + dy * ny[n]) > turn[n] * l || (from >= 0 && Math.abs(dx * nx[from] + dy * ny[from]) > turn[from] * l))) continue;
          if (index.clear(px, py, x[n], y[n], room)) take(n, l);
        }
        for (let a = first[k]; a < first[k + 1]; a++) {
          const n = 4 * items[a], part = clip(c[n], c[n + 1], c[n + 2], c[n + 3], left, top, left + cell, top + cell);
          if (part) nears.push(part);
        }
        const go = (u, v) => { if (u < 0 || v < 0 || u >= W || v >= H) return; const m = v * W + u; if (seen[m] !== look) { seen[m] = look; next.push(m); } };
        if (i >= i0) go(i + 1, j); if (i <= i0) go(i - 1, j);
        if (j >= j0) go(i, j + 1); if (j <= j0) go(i, j - 1);
      }
      for (const [ax, ay, bx, by] of nears) hidden = hide(hidden, Math.atan2(ay - py, ax - px), Math.atan2(by - py, bx - px));
      queue = next;
    }
  }

  /** How far everything is from `goal`: a Field. */
  from([gx, gy]) { return new Field(this, gx, gy); }
}

export class Field {
  constructor(key, gx, gy) {
    const { n } = key, far = new Float64Array(n).fill(Infinity), back = new Int32Array(n).fill(-1), first = this.first = new Map(), done = new Uint8Array(n), heap = new Heap();
    Object.assign(this, { key, gx, gy, far, back });
    this.open = key.index.clear(gx, gy, gx, gy, key.room);
    if (!this.open) return;
    key.leave(gx, gy, (i, l, way) => { if (l < far[i]) { far[i] = l; if (way) first.set(i, way); else first.delete(i); heap.push(l, i); } });
    for (let i; (i = heap.pop()) >= 0;) {
      if (done[i]) continue;
      done[i] = 1;
      key.sight(key.x[i], key.y[i], (j, l) => { const d = far[i] + l; if (!done[j] && d < far[j]) { far[j] = d; back[j] = i; heap.push(d, j); } }, i);
    }
  }
  /** The first bend on the way from a point to the goal: { far, via, by } (via -1: straight there; by: his own corners before it, or null); far is Infinity where no way is. */
  at([x, y]) {
    const { key, far, gx, gy } = this;
    if (!this.open || !key.index.clear(x, y, x, y, key.room)) return { far: Infinity, via: -1 };
    if (key.index.clear(x, y, gx, gy, key.room)) return { far: Math.hypot(gx - x, gy - y), via: -1, by: null };
    let best = Infinity, via = -1, by = null;
    key.leave(x, y, (i, l, way) => { if (l + far[i] < best) { best = l + far[i]; via = i; by = way; } });
    // Near the goal: with a corner or two of his own, or of the goal's.
    if (Math.hypot(gx - x, gy - y) < Math.min(best, 4 * key.room)) { const way = key.straight(x, y, gx, gy); if (way && lengthOf(way) < best) return { far: lengthOf(way), via: -1, by: way.slice(0, -1) }; }
    return { far: best, via, by };
  }
  /** The shortest way from a point to the goal, as points; null where there is none. */
  way(p) {
    const { far, via, by } = this.at(p);
    if (far === Infinity) return null;
    const out = by ? [...by] : [p];
    for (let i = via; i >= 0; i = this.back[i]) { out.push([this.key.x[i], this.key.y[i]]); if (this.back[i] < 0 && this.first.has(i)) out.push(...this.first.get(i).slice(1).reverse()); }
    out.push([this.gx, this.gy]);
    return out;
  }
}

/** The shortest way's length is between these two (pixels), both Infinity where there is none. */
export function bracket(walls, room, goal, size) {
  const outer = new Key(walls, room, size).from(goal), inner = new Key(walls, room * INNER, size).from(goal);
  return { outer, inner, of: p => [inner.at(p).far, outer.at(p).far] };
}

const TURN = 2 * Math.PI;
/** The angles a box covers, seen from outside it: [from, to] with from in [-pi, pi]; null from inside. */
function extent(px, py, x0, y0, x1, y1) {
  if (px >= x0 && px <= x1 && py >= y0 && py <= y1) return null;
  const mid = Math.atan2((y0 + y1) / 2 - py, (x0 + x1) / 2 - px);
  let lo = 0, hi = 0;
  for (let i = 0; i < 4; i++) {
    let d = Math.atan2((i & 1 ? y1 : y0) - py, (i & 2 ? x1 : x0) - px) - mid;
    if (d > Math.PI) d -= TURN; else if (d < -Math.PI) d += TURN;
    if (d < lo) lo = d; if (d > hi) hi = d;
  }
  return [mid + lo, mid + hi];
}
const within = (list, a, b) => { for (const [u, v] of list) if (u <= a + 1e-12 && v >= b - 1e-12) return true; return false; };
function covered(list, a, b) {
  if (a < -Math.PI) return within(list, a + TURN, Math.PI) && within(list, -Math.PI, b);
  if (b > Math.PI) return within(list, a, Math.PI) && within(list, -Math.PI, b - TURN);
  return within(list, a, b);
}
/** Adds the angles between a and b (the short way round) to the hidden ones. */
function hide(list, a, b) {
  if (a > b) [a, b] = [b, a];
  if (b - a > Math.PI) return add(add(list, -Math.PI, a), b, Math.PI);
  return add(list, a, b);
}
function add(list, a, b) {
  const out = [];
  for (const s of list) { if (s[1] < a - 1e-12 || s[0] > b + 1e-12) out.push(s); else { a = Math.min(a, s[0]); b = Math.max(b, s[1]); } }
  out.push([a, b]);
  return out;
}
/** The part of a line within a box, or null. The cut at a cell's edge is the same number for the cell on either side. */
function clip(ax, ay, bx, by, x0, y0, x1, y1) {
  if (ax > bx || (ax === bx && ay > by)) { let t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; }
  const dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  if (dx) { t0 = Math.max(t0, (x0 - ax) / dx); t1 = Math.min(t1, (x1 - ax) / dx); } else if (ax < x0 || ax > x1) return null;
  if (dy) { const p = (y0 - ay) / dy, q = (y1 - ay) / dy; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); } else if (ay < y0 || ay > y1) return null;
  return t0 < t1 ? [ax + t0 * dx, ay + t0 * dy, ax + t1 * dx, ay + t1 * dy] : null;
}

export class Heap {
  cost = []; item = [];
  push(c, v) {
    const { cost, item } = this;
    let i = cost.length;
    cost.push(c); item.push(v);
    while (i) { const p = (i - 1) >> 1; if (cost[p] <= c) break; cost[i] = cost[p]; item[i] = item[p]; i = p; }
    cost[i] = c; item[i] = v;
  }
  pop() {
    const { cost, item } = this;
    if (!cost.length) return -1;
    const out = item[0], c = cost.pop(), v = item.pop(), n = cost.length;
    if (n) {
      let i = 0;
      for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && cost[k + 1] < cost[k]) k++; if (cost[k] >= c) break; cost[i] = cost[k]; item[i] = item[k]; i = k; }
      cost[i] = c; item[i] = v;
    }
    return out;
  }
}
