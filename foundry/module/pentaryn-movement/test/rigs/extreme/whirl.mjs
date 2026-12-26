/**
 * Spirals. A whirl is a disc: an outer ring walk, a band in which several arms wind into each other, an inner ring walk,
 * and a core. Its walls are many short straight pieces, like the live 2 ft spiral stair.
 *
 *   passed through (double twisted)   in by one arm to the core, out by the other
 *   ended in (triple twisted)         in by the first arm, back out by the second, in again by the third, to the core
 *   blind arms                        wind all the way in beside the true ones and end at a wall
 *   nested                            the core is a circle of seven smaller whirls, one way through all seven
 *
 * Every arm's middle line is r = R1 + w/2 - K w phi / 2 pi, so the way through is known from the drawing. In squares.
 */
const TAU = 2 * Math.PI, polar = ([x, y], r, a) => [x + r * Math.cos(a), y + r * Math.sin(a)];
const turn = a => ((a % TAU) + TAU) % TAU;
/** How long one straight piece of a curve is. */
const PIECE = 0.55;

const steps = (r, a, b) => Math.max(1, Math.ceil(Math.abs(b - a) / Math.min(Math.PI / 7, PIECE / Math.max(r, 0.2))));
function arc(c, r, a, b) { const n = steps(r, a, b); return Array.from({ length: n + 1 }, (_, i) => polar(c, r, a + ((b - a) * i) / n)); }

/** A circle with openings { angle, half } (half the width, in squares). Gives the ends of each opening as they are drawn. */
export function circle(draw, c, r, doors = []) {
  const cuts = doors.map(d => { const h = Math.asin(d.half / r); return { d, from: turn(d.angle - h), to: turn(d.angle - h) + 2 * h }; }).toSorted((a, b) => a.from - b.from);
  if (!cuts.length) draw.line(arc(c, r, 0, TAU));
  cuts.forEach((cut, i) => { const next = cuts[(i + 1) % cuts.length].from + (i === cuts.length - 1 ? TAU : 0); draw.line(arc(c, r, cut.to, next)); });
  return doors.map(d => { const h = Math.asin(d.half / r); return [polar(c, r, d.angle - h), polar(c, r, d.angle + h)]; });
}

/** Smallest disc a nested whirl's core has room for: seven of radius s, one in the middle. */
const GAP = 0.1;
export const coreFor = s => 3 * s + 3 * GAP;
export const HALL = 2.35;

/** The radius a whirl needs. `turns`: how often an arm goes round. */
export function radiusOf({ level, w, turns, blind = 0 }) {
  const arms = 3 + blind;
  if (level === 1) return HALL + 2 * w + arms * w * turns;
  return coreFor(radiusOf({ level: level - 1, w, turns, blind })) + 2 * w + arms * w * (0.9 + 0.5 * turns);
}

/**
 * Draw a whirl of radius R round c. `from`: the angle of the way in; `to`: the angle of the way out, or null to end in the
 * core. `out` collects { gates, way, turns }: the openings in the order they are passed and the middle line walked.
 */
export function whirl(draw, out, { c, R, level, w, blind = 0, from, to = null, half = w * 0.45, rand, inner }) {
  const ends = to === null, leaf = level === 1, real = ends ? 3 : 2;
  // `out.few`, `out.many`: each whirl draws its own number of blind arms. More of them, and the true ones go round less often.
  if (out.many) blind = out.few + rand.under(out.many - out.few + 1);
  // Room for the arms: too many blind ones for this disc are left out.
  let K = real + blind, rho, R1 = R - w, rho1;
  if (leaf) { rho = ends ? HALL : 0; rho1 = ends ? rho + w : Math.max(0.75, 1.5 * w); }
  else { rho = coreFor(inner); rho1 = rho + w; }
  const band = R1 - rho1;
  if (band < 0.3 * w) throw new Error(`no room for a spiral: ${R} ${rho1}`);
  // Where the walls start: both openings well inside a stretch of their own.
  const fit = k => {
    let best = null;
    for (const s of rand() < 0.5 ? [1, -1] : [-1, 1]) for (let i = 0; i < 360; i++) {
      const t0 = (i * TAU) / 360, x = turn(s * (from - t0)), y = ends ? null : turn(s * (to - t0)) - TAU / k;
      const room = Math.min(x, TAU / k - x, ends ? Infinity : Math.min(y, TAU / k - y));
      if (!best || room > best.room + 1e-9) best = { room, s, t0, k };
    }
    return best;
  };
  let f = fit(K);
  while (K > real && f.room * R1 < half + 0.3 * w) f = fit(--K);
  if (f.room * R1 < half + 0.1 * w) throw new Error("no place for the openings");
  const { s, t0 } = f, pitch = K * w, N = band / pitch, tip = j => t0 + (s * TAU * j) / K, last = tip0 => tip0 + s * TAU * N;
  const mid = phi => R1 + w / 2 - (pitch * phi) / TAU, end = TAU * N;
  out.spirals = (out.spirals ?? 0) + 1; out.arms = Math.max(out.arms ?? 0, K); out.blind = (out.blind ?? 0) + K - real;

  const [a0, a1] = [from, to];
  const doors = circle(draw, c, R, ends ? [{ angle: a0, half }] : [{ angle: a0, half }, { angle: a1, half }]);
  const arms = [];
  for (let j = 0; j < K; j++) {
    const n = Math.max(2, Math.ceil(TAU * N * 1.0001 / Math.min(Math.PI / 9, PIECE / ((R1 + rho1) / 2)))), pts = [];
    for (let i = 0; i <= n; i++) { const phi = (end * i) / n; pts.push(polar(c, R1 - (pitch * phi) / TAU, tip(j) + s * phi)); }
    draw.line(pts); arms.push(pts);
    // The ring walks are cut where one arm's stretch ends and the next begins, except where the way turns back or a blind arm waits.
    const outer = j === 1 || j === real || (j === 0 && K === real);
    if (outer) draw.line([polar(c, R1, tip(j)), polar(c, R, tip(j))]);
    const e = last(tip(j));
    if (leaf && !ends) { if (j >= real) draw.line([polar(c, rho1, e), polar(c, rho1 + w, e)]); }
    else if (!(ends && j === 1)) draw.line([polar(c, rho1, e), polar(c, rho, e)]);
  }

  // The way, all from the one line every arm has. `phi` runs from an arm's outer stretch to its inner one.
  const step = TAU / K, piece = (j, p, q) => { const n = steps(R1, p, q); for (let i = 0; i <= n; i++) { const phi = p + ((q - p) * i) / n; out.way.push(polar(c, mid(phi), tip(j) + s * phi)); } };
  // `out.marks`: a line across the hall once a round, from this arm's wall to the next one's: nothing stands there, but a
  // door may (a single whirl has no other openings than its two ends).
  const arm = (j, p, q) => {
    const up = q > p, n = arms[j].length - 1, on = [];
    if (out.marks) for (let phi = step + 0.3; phi < end - 0.3; phi += TAU) { const i = Math.round((phi / end) * n), at = (end * i) / n; if (at > Math.min(p, q) + 0.2 && at < Math.max(p, q) - 0.2) on.push([at, i]); }
    if (!up) on.reverse();
    for (const [phi, i] of on) {
      piece(j, p, phi); p = phi;
      const wall = arms[j][i], a = tip(j) + s * phi;
      out.gates.push([wall, across(c, a, arms[(j + 1) % K], Math.hypot(wall[0] - c[0], wall[1] - c[1]) + w)]);
    }
    piece(j, p, q);
  };
  const at = (r, a) => out.way.push(polar(c, r, a));
  const enter = turn(s * (from - tip(0)));
  out.gates.push(doors[0]); at(R, from);
  if (leaf && !ends) {
    const on = end + Math.min(step * 0.45, 0.8), exit = turn(s * (to - tip(1)));
    arm(0, enter, on); out.way.push(c); arm(1, on, exit);
    out.gates.push(doors[1]); at(R, to);
    return;
  }
  // Round the end of a wall: by a quarter turn at half an arm's width from it.
  const round = (r, a, inwards, way) => { for (let i = -2; i <= 2; i++) { const t = (i * Math.PI) / 4; const rr = r + (inwards ? 1 : -1) * (w / 2) * Math.sin(t), aa = a + (way * (w / 2) * Math.cos(t)) / rr; at(rr, aa); } };
  const angleIn = j => last(tip(j)) + (s * step) / 2;   // the middle of an arm's inner stretch
  if (ends) {
    arm(0, enter, end + step); round(rho1, last(tip(1)), true, s);
    arm(1, end, step); round(R1, tip(2), true, -s);
    arm(2, 0, end + step / 2);
    const door = angleIn(2), h = Math.min(half, w * 0.45);
    const [gate] = circle(draw, c, rho, [{ angle: door, half: h }]);
    out.gates.push(gate); at(rho, door);
    if (leaf) { out.way.push(c); out.end = c; return; }
    const discs = flower(c, inner, door, 1);
    chain(draw, out, [...discs.ring, c], { level, w, blind, rand, inner, first: door, gate, to: null });
    return;
  }
  // Passed through, with seven inside: turn the seven so that the first and the last of them lie in front of the two arms.
  let best = null;
  for (const hand of [1, -1]) for (let i = 0; i < 360; i++) {
    const rot = (i * TAU) / 360, x = turn(s * (rot - last(tip(0)))), y = turn(s * (rot - hand * (TAU / 6) - last(tip(0)))) - step, room = Math.min(x, step - x, y, step - y);
    if (!best || room > best.room) best = { room, hand, rot };
  }
  const first = best.rot, final = first - best.hand * (TAU / 6), [gin, gout] = circle(draw, c, rho, [{ angle: first, half }, { angle: final, half }]);
  arm(0, enter, end + turn(s * (first - last(tip(0)))));
  out.gates.push(gin); at(rho, first);
  const { ring } = flower(c, inner, first, best.hand);
  chain(draw, out, [ring[0], ring[1], ring[2], c, ring[3], ring[4], ring[5]], { level, w, blind, rand, inner, first, gate: gin, to: final, gateOut: gout });
  out.gates.push(gout); at(rho, final);
  arm(1, end + turn(s * (final - last(tip(1)))), turn(s * (to - tip(1))));
  out.gates.push(doors[1]); at(R, to);
}

/** Where the ray from c at angle a meets a run of walls, nearest to the distance r. */
function across(c, a, run, r) {
  const u = Math.cos(a), v = Math.sin(a);
  let best = null;
  for (let i = 1; i < run.length; i++) {
    const [p, q] = [run[i - 1], run[i]].map(([x, y]) => [(x - c[0]) * u + (y - c[1]) * v, (y - c[1]) * u - (x - c[0]) * v]);
    if (p[1] * q[1] > 0 || p[1] === q[1]) continue;
    const l = p[0] + (p[1] / (p[1] - q[1])) * (q[0] - p[0]);
    if (l > 0 && (best === null || Math.abs(l - r) < Math.abs(best - r))) best = l;
  }
  return polar(c, best, a);
}

const flower = (c, s, rot, hand) => ({ ring: Array.from({ length: 6 }, (_, i) => polar(c, 2 * s + 2 * GAP, rot + (hand * i * TAU) / 6)) });

/** Whirls one after another, each opening into the next where they touch. */
function chain(draw, out, centres, { level, w, blind, rand, inner, first, gate, to, gateOut }) {
  const half = w * 0.45, angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  let before = gate;
  centres.forEach((c, i) => {
    const from = i ? angle(c, centres[i - 1]) : first, next = i < centres.length - 1 ? angle(c, centres[i + 1]) : to, n = out.gates.length;
    whirl(draw, out, { c, R: inner, level: level - 1, w, blind, from, to: next, half, rand, inner: level > 2 ? out.sizes[level - 2] : 0 });
    jambs(draw, before, out.gates[n]);
    before = next === null ? null : out.gates.at(-1);
  });
  if (gateOut) jambs(draw, before, gateOut);
}

/** The two short walls that join one opening to the one across from it, end to nearest end. */
export function jambs(draw, [a, b], [c, d]) {
  const l = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  if (l(a, c) + l(b, d) > l(a, d) + l(b, c)) [c, d] = [d, c];
  draw.line([a, c]).line([b, d]);
}

/** A whole whirl of `level`, sized for its arms; radii of each level in `sizes`. */
export function tower(draw, out, { c, level, w, turns, blind = 0, from, to = null, rand, R }) {
  out.sizes = Array.from({ length: level + 1 }, (_, l) => (l ? radiusOf({ level: l, w, turns, blind }) : 0));
  whirl(draw, out, { c, R: R ?? out.sizes[level], level, w, blind, from, to, rand, inner: out.sizes[level - 1] });
}
