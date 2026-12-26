/**
 * Pentaryn Movement — rest (pure): where somebody stands when he walks no more. Loosely: each token has a circle, `share`
 * of its width across, kept clear of the others' where there is room; one circle in another is allowed and is never a
 * reason to stop, delay or refuse a move. In a fight each has a whole square instead (`whole`). They take their places one
 * after the other: whoever is first in the list never makes way for a later one. Units are squares, places are middles.
 */
import { SQUARE, cellAt, kind, meets, onSheet, pricesFor } from "./sheet.mjs";
import { Flood, across, middleOf, toLine } from "./search.mjs";

/** Places are written in whole pixels: circles this much into each other are beside each other. */
const HAIR = 0.02;
/** The pages may have who was stopped a pixel or three apart: nobody steps aside a second time for that. */
export const NUDGE = 0.05;
/** Who is bigger than a square goes this many squares further for a place his circle fits on, when he arrives. */
const ROOMY = 4;
/** Nobody is pushed further than this (squares), times half the width of the widest who steps where that is more than 1 (Huge 3, Gargantuan 4); a fight's square may be further away. */
export const PUSH = 2;
const SQUARES = 8;
/** Walls so near (squares) are all that `square` and `beside` can meet, the widest body included. */
export const REACH = SQUARES + 2;

const apart = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
export const clear = (p, { width }, others, share, by = HAIR) => others.every(o => apart(p, o) >= ((width + o.width) / 2) * share - by);

/**
 * Arriving: `movers` [{ id, body, to }], `taken` who rests already [{ x, y, width }]. Each gets the nearest place to `to`, by
 * walking from there; where all is full he stands at `to`. Returns id → { x, y, width }.
 */
export function* spread(sheet, movers, taken, { share, whole = false }) {
  const rests = new Map(), others = [...taken], floods = new Map();
  for (const { id, body, to } of movers) {
    const key = `${to.x} ${to.y} ${kind(body)}`, flood = floods.get(key) ?? new Flood(sheet, body, to, { keep: true });
    floods.set(key, flood);
    let best = null;
    for (let k = 0; ; k++) {
      if (k % 16384 === 16383) yield;
      while (k >= flood.met.length && flood.open) yield* flood.run({ most: flood.at + SQUARE });
      const c = flood.met[k], cost = flood.costs[c] - 1;
      if (c === undefined || best?.cost <= cost) break;
      const at = flood.point(c), p = whole ? middleOf(body, at) : at, of = cost + (body.width > 1 && sheet.d[c] < (body.width * share) / 2 ? ROOMY * SQUARE : 0);
      if (!(best?.cost <= of) && flood.on(p) === c && clear(p, body, others, whole ? 1 : share)) best = { ...p, cost: of };
    }
    const { x, y } = best ?? to;
    rests.set(id, { x, y, width: body.width });
    others.push(rests.get(id));
  }
  return rests;
}

/** So many rings of squares about a creature are looked at. */
const AROUND = 4;
/**
 * Places round a creature (`target`: { x, y (its top left), width, height }) for `movers` [{ id, body, from }]: the ring
 * of squares that touch it before the next, and in a ring as far from those already given as can be, so that it is
 * surrounded; in a fight (`whole`) on the grid's squares. No wall between it and a place, and always whole widths apart, in a fight or not: `share` is not asked. Returns id → [place, ...]: the one given first, then what else is free
 * (should he find no way to it).
 */
export function surround(sheet, movers, target, taken, { whole = false } = {}) {
  const mid = { x: target.x + target.width / 2, y: target.y + target.height / 2 }, angle = p => Math.atan2(p.y - mid.y, p.x - mid.x), given = [], out = new Map();
  const c = whole ? middleOf(target, mid) : mid, W = across(target.width), H = across(target.height);
  const gap = p => Math.min(Math.PI, ...given.map(g => Math.abs(Math.atan2(Math.sin(angle(p) - g.angle), Math.cos(angle(p) - g.angle)))));
  for (const { id, body, from } of [...movers].sort((a, b) => apart(a.from, mid) - apart(b.from, mid) || (a.id < b.id ? -1 : 1))) {
    const w = across(body.width), h = across(body.height), prices = pricesFor(sheet, body), free = [];
    for (let k = 0; k < AROUND; k++) {
      const wide = W + w + 2 * k, high = H + h + 2 * k, ring = [];
      for (let i = 0; i <= wide; i++) for (let j = 0; j <= high; j++) {
        const p = { x: c.x + i - wide / 2, y: c.y + j - high / 2 };
        if ((i % wide === 0 || j % high === 0) && onSheet(sheet, p) && prices[cellAt(sheet, p)] && !sheet.walls.some(c => meets(c, mid, p)) && clear(p, body, [...taken, ...given], 1)) ring.push(p);
      }
      free.push(...ring.sort((a, b) => Math.round((gap(b) - gap(a)) * 8) || apart(from, a) - apart(from, b)));
    }
    out.set(id, free);
    if (free[0]) given.push({ ...free[0], width: body.width, angle: angle(free[0]) });
  }
  return out;
}

/** Is the straight way p → q open to a body: through no wall, and past none nearer than he has room for (or than he stands)? */
function open(walls, room, p, q) {
  return walls.every(w => !meets(w, p, q) && Math.min(toLine(q, w), ...[[w[0], w[1]], [w[2], w[3]]].map(([x, y]) => toLine({ x, y }, [p.x, p.y, q.x, q.y]))) >= Math.min(room, toLine(p, w)) - 1e-6);
}
/** Places round p, nearest first, as { x, y } from it. */
const RINGS = Array.from({ length: PUSH * 8 }, (_, r) => Array.from({ length: 24 }, (_, k) => ({ x: ((r + 1) / 8) * Math.cos((k * Math.PI) / 12), y: ((r + 1) / 8) * Math.sin((k * Math.PI) / 12) }))).flat();

/** How far to go, { x, y }, to the nearest place in sight that is clear and that he may have (`keeps`), or null. `some`: one, or several who go together: that holds for each. */
function beside(some, others, share) {
  const far = Math.max(1, ...some.map(m => m.width / 2));
  for (const { x, y } of RINGS) if (some.every(m => { const q = { x: m.x + x * far, y: m.y + y * far }; return clear(q, m, others(m), share) && open(m.walls, m.room, m, q) && (m.keeps?.(q) ?? true); })) return { x: x * far, y: y * far };
  return null;
}
/** The nearest whole square he can walk to that is free and that he may have; without one the nearest free one, or null. */
function square(m, others) {
  const met = new Set(), queue = [m];
  let other = null;
  for (const p of queue) {
    if (p !== m && clear(p, m, others, 1)) { if (m.keeps?.(p) ?? true) return p; other ??= p; }
    const c = middleOf(m, p), round = [-1, 0, 1].flatMap(j => [-1, 0, 1].map(i => ({ x: c.x + i, y: c.y + j }))).sort((a, b) => apart(a, p) - apart(b, p));
    for (const q of round) if (!met.has(`${q.x},${q.y}`) && apart(q, m) <= SQUARES && open(m.walls, m.room, p, q)) { met.add(`${q.x},${q.y}`); queue.push(q); }
  }
  return other;
}

/**
 * Stopped: `list` [{ id, x, y, width, height, room, walls, keeps?, group?, near?, minds? }], where they stand and the walls round each ([x0, y0, x1, y1]);
 * who stands clear of all before him stays, the others step aside, one short straight way; no room: he stays where he is.
 * `keeps(place)`: may he have it? On whole squares he takes another only where there is none.
 * Those of one `group` are not in each other's way and step as one, by the same way, if one of them has to. `near`, `minds(id)`: whom he looks at, of those not in the list and in it, where that is not the same for all.
 * `moved`: they were put where they are, or have stepped aside once. The same list gives the same answer on every page. Returns [{ id, x, y, straight }] of those who are to move; `straight`: no wall between.
 */
export function aside(list, taken, { share, whole = false, moved = false }) {
  const given = [], out = [], others = m => [...(m.near ?? taken), ...(m.minds ? given.filter(o => m.minds(o.id)) : given)];
  for (const some of Map.groupBy(list, m => m.group ?? m).values()) {
    const [one] = some, c = whole ? middleOf(one, one) : one, stays = apart(c, one) < 1e-6 && some.every(m => clear(m, m, others(m), whole ? 1 : share, moved ? NUDGE : HAIR));
    const by = stays || whole ? null : beside(some, others, share), put = m => (whole ? !stays && square(m, others(m)) : by && { x: m.x + by.x, y: m.y + by.y }) || null;
    given.push(...some.map(m => {
      const to = put(m), { x, y } = to ?? m;
      if (to) out.push({ id: m.id, x, y, straight: !m.walls.some(w => meets(w, m, to)) });
      return { id: m.id, x, y, width: m.width };
    }));
  }
  return out;
}
