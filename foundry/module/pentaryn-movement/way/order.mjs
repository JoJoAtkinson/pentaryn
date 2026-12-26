/**
 * Pentaryn Movement — order (pure): the life of a walk. A walk is one hero's part of an order: `way`, the places of his
 * token ({ x, y }, the document's pixels), `times`, when he is at each. Every time and every `u` is ms from `start`; a walk
 * with a way before it (`leadIn`) has times below 0, and `began` is when he is where he was drawn as the order came. From it
 * and the clock every page knows where everybody is. Whatever comes between is one thing: the walk ends there (`endAt`).
 */
import { bars, side } from "./sheet.mjs";

/** The longest a step may take however hard the ground (core draws none slower). */
const SLOWEST = 10;

/**
 * When he is where, along points in squares: ms from the first, for `speed` squares a second, slower on hard ground as
 * core draws it (`slow` of the sheet).
 */
export function timesFor(points, { speed, sheet = null }) {
  const { slow, width } = sheet ?? {}, out = [0];
  for (let k = 1; k < points.length; k++) {
    const p = points[k - 1], q = points[k], L = Math.hypot(q.x - p.x, q.y - p.y), n = slow ? Math.max(1, Math.ceil(L * 4)) : 1;
    let hard = 0;
    for (let i = 0; i < n; i++) hard += slow ? Math.min(SLOWEST, slow[Math.floor(p.y + ((q.y - p.y) * (i + 0.5)) / n) * width + Math.floor(p.x + ((q.x - p.x) * (i + 0.5)) / n)] || 1) : 1;
    out.push(out[k - 1] + (L * (hard / n) * 1000) / speed);
  }
  return out;
}

const mix = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
/** When the walk is over (ms after `start`). */
export const lasts = walk => walk.times.at(-1);
/** Where he is `u` ms after `start`; below 0: on his way to where this walk begins (`leadIn`). */
export function at({ way, times }, u) {
  if (u <= times[0]) return way[0];
  const k = times.findIndex(t => t > u);
  return k < 0 ? way.at(-1) : mix(way[k - 1], way[k], (u - times[k - 1]) / (times[k] - times[k - 1]));
}
/** The points he passes from u to v ms, both ends included, as { x, y, u }; backwards when v is before u. */
export function between(walk, u, v) {
  if (v < u) return between(walk, v, u).reverse();
  const { way, times } = walk, inner = way.map((p, k) => ({ ...p, u: times[k] })).filter(p => p.u > u && p.u < v);
  return [{ ...at(walk, u), u }, ...inner, { ...at(walk, v), u: v }];
}
/** When he is at p, a point of his way (within `near` pixels of it), at `from` ms or later; null: never. */
export function whenAt({ way, times }, p, { from = 0, near = 3 } = {}) {
  for (let k = 0; k < way.length; k++) {
    const a = way[Math.max(0, k - 1)], b = way[k], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, f = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 1, q = mix(a, b, f);
    const u = k ? times[k - 1] + (times[k] - times[k - 1]) * f : times[0];
    if (u >= from - 1 && Math.hypot(p.x - q.x, p.y - q.y) <= near) return u;
  }
  return null;
}
/** The walk ended `u` ms after `start`. */
export function endAt(walk, u) {
  const done = between(walk, walk.times[0], Math.max(walk.times[0], Math.min(u, lasts(walk))));
  return { way: done.map(({ x, y }) => ({ x, y })), times: done.map(p => p.u) };
}

/** So much of the older walk (ms) stays before a new one. */
const BEFORE = 5000;
/**
 * A new walk with the way to its beginning before it, at times below 0: from where he is, `s` ms on his older walk `was`,
 * on (or back) along that to where the new one leaves it, and straight over where it begins beside it, `ms` for each pixel.
 * So the way still ahead of him is one, for the picture, a click and a door that shuts. `began`: when he is there. Before
 * it is what he had walked by then: a page with a slower line has him further back, and a click there means that place.
 */
export function leadIn(walk, was, s, ms) {
  const [to] = walk.way, gap = walk.start - was.start, u = Math.min(gap, lasts(was)), leaves = whenAt(was, to, { from: u }) ?? whenAt(was, to, { from: was.began ?? -Infinity }) ?? u;
  // (By the clock of the older walk; who had come to rest has nothing to catch up with.)
  const left = s < lasts(was) ? gap : leaves, led = between(was, s, leaves).map(p => ({ ...p, u: s > leaves ? (leaves - p.u) / 2 : p.u - left })), end = led.at(-1), over = Math.hypot(to.x - end.x, to.y - end.y) * ms, late = Math.max(0, end.u + over);
  // (By the clock of the older walk again, the same on every page, wherever each has him.)
  const began = led[0].u - late, by = gap + Math.max(0, leaves - gap + over), here = Math.min(s, leaves), till = Math.min(here, began + by);
  // (Never by a float's hair after `began`: he would be drawn there first, and a wall between the two would end his walk.)
  const past = between(was, Math.min(till, Math.max(was.times[0], till - BEFORE)), till).filter(p => p.u < here - 0.01 || p.u - by < began - 0.01).map(p => ({ ...p, u: Math.min(began, p.u - by) }));
  return { way: [...[...past, ...led].map(({ x, y }) => ({ x, y })), ...walk.way], times: [...past.map(p => p.u), ...led.map(p => p.u - late), ...walk.times], began };
}

/** Of two orders for one hero the later start wins, then the id. */
export const newer = (a, b) => (a.start - b.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) > 0;

/**
 * The first place where the way after `u` goes through one of `walls` ([x0, y0, x1, y1, dir?] in pixels of the token's
 * middle; `dir` as core's: passed freely from that side), as ms; null: nowhere. `mid`: from a place to the middle.
 */
export function crossing(walk, u, walls, mid) {
  const points = between(walk, u, lasts(walk));
  for (let k = 1; k < points.length; k++) {
    let first = null;
    const a = mid(points[k - 1]), b = mid(points[k]);
    for (const c of walls) {
      if (!bars(c, a, b)) continue;
      const s = side(c, a.x, a.y), t = side(c, b.x, b.y), when = points[k - 1].u + ((points[k].u - points[k - 1].u) * s) / (s - t);
      if (first === null || when < first) first = when;
    }
    if (first !== null) return first;
  }
  return null;
}

/**
 * How a page draws a walk by the clock when it is behind (it heard late) or ahead (he turned back): `u0` ms on the way he
 * is drawn, `now` ms after the start. He goes twice as fast until in step, or waits. `at`: how far for a time, `when`: back; `join`: where he is in step.
 */
export function inStep(u0, now) {
  const join = 2 * now - u0;
  return { join, at: t => (u0 >= now ? Math.max(u0, t) : Math.max(u0, Math.min(t, u0 + 2 * (t - now)))), when: u => (u0 >= now || u >= join ? Math.max(now, u) : now + (u - u0) / 2) };
}
