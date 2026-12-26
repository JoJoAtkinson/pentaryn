// Shapes and checks for the search's tests, on pure geometry in squares: a seeded generator, a C-shaped stair, and the
// independent judge of a way (brute force over every wall, never the module's own index).

/** A seeded generator (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Does the segment p→q cross (or touch) the segment a→b? Collinear overlaps count as touching.
 */
function cross(p, q, a, b) {
  const EPS = 1e-9;
  const d = (u, v, w) => (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x);
  const on = (u, v, w) => Math.min(u.x, v.x) - EPS <= w.x && w.x <= Math.max(u.x, v.x) + EPS
    && Math.min(u.y, v.y) - EPS <= w.y && w.y <= Math.max(u.y, v.y) + EPS;
  const d1 = d(a, b, p), d2 = d(a, b, q), d3 = d(p, q, a), d4 = d(p, q, b);
  if (((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))) return true;
  return (Math.abs(d1) <= EPS && on(a, b, p)) || (Math.abs(d2) <= EPS && on(a, b, q))
    || (Math.abs(d3) <= EPS && on(p, q, a)) || (Math.abs(d4) <= EPS && on(p, q, b));
}

function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
  const t = L2 ? Math.min(Math.max(((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, 0), 1) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}
const seg = w => [{ x: w[0], y: w[1] }, { x: w[2], y: w[3] }];

/** Samples of a polyline every `step`. */
export function samples(pts, step = 0.125) {
  const out = [];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let s = k === 1 ? 0 : 1; s <= n; s++) out.push({ x: a.x + (b.x - a.x) * (s / n), y: a.y + (b.y - a.y) * (s / n) });
  }
  return out;
}

/** Brute force: the least distance from the polyline's samples to any wall, and whether a segment crosses one. */
export function judge(walls, pts, { skipEnds = 0 } = {}) {
  const W = walls.map(seg);
  let through = false;
  for (let k = 1; k < pts.length && !through; k++) if (W.some(([a, b]) => cross(pts[k - 1], pts[k], a, b))) through = true;
  const S = samples(pts);
  let min = Infinity;
  for (let k = 0; k < S.length; k++) {
    if (k < skipEnds || k >= S.length - skipEnds) continue;
    for (const [a, b] of W) min = Math.min(min, segDist(S[k], a, b));
  }
  return { through, minClearance: min, samples: S };
}

const e = t => ({ x: Math.cos(t), y: Math.sin(t) });

/**
 * A seeded C: two curved off-grid walls in segments of 8°–15°, the centre line's radius 3–8 squares, sweep 120°–270°,
 * narrowest width 0.3–1.0 square mid-way (1.0–1.25 at the mouths), a room at each end (4 × 4, off-grid, turned with the
 * C). Rejection-sampled until the rooms and the C do not overlap. { walls, inner, outer, rooms: [A, B], pick(room, r) }.
 */
export function cStair(seed, o = {}) {
  const r = rng(seed);
  for (let tries = 0; tries < 200; tries++) {
    const R = o.R ?? 3 + r() * 5;
    const sweep = (o.sweep ?? 120 + r() * 150) * Math.PI / 180;
    const stepDeg = o.stepDeg ?? 8 + r() * 7;
    const wmin = o.wmin ?? 0.3 + r() * 0.7;
    const wmouth = o.wmouth ?? 1 + r() * 0.25;
    const t0 = r() * 2 * Math.PI;
    const O = { x: 20 + r(), y: 20 + r() };
    const N = Math.max(2, Math.ceil((sweep * 180 / Math.PI) / stepDeg));
    const width = u => wmouth + (Math.min(wmin, wmouth) - wmouth) * Math.sin(Math.PI * u);
    const inner = [], outer = [];
    for (let k = 0; k <= N; k++) {
      const u = k / N, t = t0 + sweep * u, w = width(u);
      // The outer wall's vertices stand out by 1 / cos(half a segment), so its chords keep outside the circle of
      // radius R + w / 2 and the clear width is never under w (the "narrowest width" is the true one).
      const ro = (R + w / 2) / Math.cos(sweep / N / 2);
      inner.push({ x: O.x + (R - w / 2) * Math.cos(t), y: O.y + (R - w / 2) * Math.sin(t) });
      outer.push({ x: O.x + ro * Math.cos(t), y: O.y + ro * Math.sin(t) });
    }
    const room = (u, dir) => {
      // The mouth line is radial at angle t; the room extends along `dir` (out of the C), 4 deep, 4 wide.
      const t = t0 + sweep * u, rad = e(t), w = width(u);
      const D = 4, Wd = 4;
      const P = rr => ({ x: O.x + rr * rad.x, y: O.y + rr * rad.y });
      const a = P(R - Wd / 2), b = P(R + Wd / 2);
      const off = p => ({ x: p.x + dir.x * D, y: p.y + dir.y * D });
      const gi = P(R - w / 2), go = P(R + w / 2);
      const ws = [[a, gi], [go, b], [b, off(b)], [off(b), off(a)], [off(a), a]];
      return { walls: ws, a, b, dir, rad, D, Wd, inside: (q, m = 0) => {
        const v = { x: q.x - a.x, y: q.y - a.y };
        const s = v.x * rad.x + v.y * rad.y, d = v.x * dir.x + v.y * dir.y;
        return s > m && s < Wd - m && d > m && d < D - m;
      } };
    };
    const tan = t => ({ x: -Math.sin(t), y: Math.cos(t) });
    const A = room(0, { x: -tan(t0).x, y: -tan(t0).y });
    const B = room(1, tan(t0 + sweep));
    // Overlaps: a room point in the C's band, or in the other room.
    let bad = false;
    const inBand = q => {
      const d = Math.hypot(q.x - O.x, q.y - O.y);
      if (d < R - 1.2 || d > R + 1.2) return false;
      let a = Math.atan2(q.y - O.y, q.x - O.x) - t0;
      a = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      return a > 0.02 && a < sweep - 0.02;
    };
    for (const [X, Y] of [[A, B], [B, A]]) {
      for (let s = 0.1; s < 4 && !bad; s += 0.2) for (let d = 0.1; d < 4 && !bad; d += 0.2) {
        const q = { x: X.a.x + X.rad.x * s + X.dir.x * d, y: X.a.y + X.rad.y * s + X.dir.y * d };
        if (inBand(q) || Y.inside(q, -0.6)) bad = true;
      }
    }
    if (bad) continue;
    const walls = [];
    for (let k = 1; k <= N; k++) {
      walls.push([inner[k - 1].x, inner[k - 1].y, inner[k].x, inner[k].y]);
      walls.push([outer[k - 1].x, outer[k - 1].y, outer[k].x, outer[k].y]);
    }
    for (const X of [A, B]) for (const [p, q] of X.walls) walls.push([p.x, p.y, q.x, q.y]);
    const pick = (X, m = 0.7) => {
      const s = m + r() * (X.Wd - 2 * m), d = m + r() * (X.D - 2 * m);
      return { x: X.a.x + X.rad.x * s + X.dir.x * d, y: X.a.y + X.rad.y * s + X.dir.y * d };
    };
    return { seed, R, sweep, stepDeg, wmin: Math.min(wmin, wmouth), wmouth, O, inner, outer, walls, rooms: [A, B], pick, width };
  }
  throw new Error(`cStair ${seed}: no layout`);
}
