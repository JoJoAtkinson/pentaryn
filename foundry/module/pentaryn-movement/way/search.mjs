/**
 * Pentaryn Movement — the search (pure): the cheapest way over the sheet's tiny squares for a body, then pulled smooth.
 * It ends when it has seen everything it can reach, so "no way" is never a time-out. Everything long is a generator that
 * yields now and then: `now` runs one through, a page may rest between two slices (`sliced`).
 *
 * One flood spreads from the goal, backwards, until it has met every walker of that size; each walker's own search then
 * runs along it to his own resting square and looks at little else.
 */
import { DEAR, FINE, PLAIN, SLANTED, STRAIGHT, cellAt, halvedFor, kind, line, meets, middle, now, onSheet, pricesFor, shared, stops, toLine } from "./sheet.mjs";

/** Every cost still open lies within this of the lowest (a power of two above the dearest step there and back: ENTER on ground 255 times as dear). */
const RING = 1 << 18;
/** More than each tiny square of the map adds to the dearest way over it: no way takes more than every third. */
const dearest = ({ slow, dark }) => 5 * Math.min(255, 2 * PLAIN * (slow ? slow.reduce((a, b) => Math.max(a, b)) : 1) * (dark ? DEAR : 1));
/** An order's slice is so many tiny squares, in so many parts, about a ms each; after each part it is asked whether that is enough. */
const SLICE = 1 << 15, PARTS = 8;
/** In a fight what counts first is how many squares are entered: one is dearer than any winding inside one. */
const ENTER = 512, FINER = 6;

export { now, shared, toLine };
/** Run a job in slices of `ms`, `rest()` between them; `over()` true gives it up (undefined). The clock is looked at after every `steps` of the job: an order's slice may be some ms longer, a drag's (1) not. */
export async function sliced(job, { ms = 8, steps = PARTS, rest, over = () => false, clock = () => performance.now() }) {
  for (let from = clock(), n = 1; ; n++) {
    const { done, value } = job.next();
    if (done) return value;
    if (n % steps) continue;
    if (over()) return undefined;
    if (clock() - from > ms) { await rest(); from = clock(); }
  }
}

/** The eight steps, and which of a square's four quarters (sheet.mjs halvedFor) each leaves by and comes in by. */
const LEAVES = [10, 5, 12, 3, 8, 4, 2, 1], ENTERS = [5, 10, 3, 12, 1, 2, 4, 8];

/**
 * Cheapest first from a point (or several), counted in whole numbers on a ring of piles. `first`: the first look, at half the grain
 * and against the walkers' direction, from their goal. `along`: such a look, to run along to `to`. `squares`: a fight's
 * counting. `keep`: `met` holds every tiny square reached, in rising order of cost (only without `along`; rest.mjs spread relies on it).
 */
export class Flood {
  constructor(sheet, body, from, { first = false, along = null, to = null, squares = false, keep = false } = {}) {
    const w = first ? sheet.w >> 1 : sheet.w;
    Object.assign(this, { sheet, first, along, squares, w, per: first ? FINE / 2 : FINE, long: first ? 2 : 1, one: first ? null : sheet.one, at: 0, open: 0, met: keep ? [] : null },
      first ? halvedFor(sheet, body) : { prices: pricesFor(sheet, body) });
    // 1 more than the cost, 0 where nobody has been: a fresh array costs nothing until it is written.
    // (A maze of some hundred squares a side, or one of hard ground, holds ways dearer than 32 bits can say.)
    this.costs = new (sheet.d.length * dearest(sheet) > 2 ** 32 ? Float64Array : Uint32Array)(this.prices.length);
    this.off = [1, -1, w, -w, w + 1, w - 1, 1 - w, -w - 1];
    this.shift = [body.width, body.height].map(n => (across(n) % 2 ? 0 : this.per / 2));
    this.top = new Int32Array(RING).fill(-1);
    this.cell = new Int32Array(4096); this.next = new Int32Array(4096); this.used = 0; this.free = -1;
    this.base = 0;
    // Where somebody really stands or goes to counts for its tiny square, not the middle: a one-way wall may lie between the two.
    this.real = new Map([from, to ?? []].flat().map(p => [this.on(p), p]));
    if (along) this.base = this.#left(this.on(to));
    for (const p of [from].flat()) {
      const c = onSheet(sheet, p) ? this.on(p) : 0;
      if (this.prices[c]) { this.costs[c] = 1; this.at = this.#left(c); this.#push(c, this.at); }
    }
  }

  /** The tiny square a point is on. */
  on(p) { return Math.floor(p.y * this.per) * this.w + Math.floor(p.x * this.per); }

  /** The point that stands for a tiny square. */
  point(c) { return this.real.get(c) ?? middle(this.sheet, c); }

  /**
   * What it costs at least from here to `to`. The first look's figure is a little off either way: an eighth is let go, or
   * who goes elsewhere than the party's goal looks at the same squares a hundred times over as each turns out cheaper.
   */
  #left(c) {
    const { along, w } = this;
    if (!along) return 0;
    const v = along.costs[(Math.floor(c / w) >> 1) * along.w + ((c % w) >> 1)] - 1;
    const left = Math.max(0, (v < 0 || v > along.at ? along.at : v) - this.base);
    return left - (left >> 3);
  }

  #push(c, key) {
    let e = this.free;
    if (e >= 0) this.free = this.next[e];
    else {
      e = this.used++;
      if (e === this.cell.length) for (const k of ["cell", "next"]) { const more = new Int32Array(e * 2); more.set(this[k]); this[k] = more; }
    }
    const pile = key & (RING - 1);
    this.cell[e] = c; this.next[e] = this.top[pile]; this.top[pile] = e; this.open++;
  }

  /** What the step from tiny square a to its neighbour b costs; Infinity where a one-way wall stops it. */
  step(a, b, slanted) {
    const { sheet, prices, w, per, one } = this, sum = this.long * (slanted ? SLANTED : STRAIGHT) * (prices[a] + prices[b]);
    if (one && one[a] < 1 && stops(sheet, this.point(a), this.point(b), prices.body)) return Infinity;
    if (!this.squares) return sum;
    const { slow, width } = sheet, [sx, sy] = this.shift, x = a % w, y = Math.floor(a / w), u = b % w, v = Math.floor(b / w), whole = n => Math.floor(n / per);
    const enters = whole(x + sx) !== whole(u + sx) || whole(y + sy) !== whole(v + sy);
    return (sum >> FINER) + (enters ? ENTER * (slow?.[whole(v) * width + whole(u)] || 1) : 0);
  }

  /** Go on until everything up to `most` is known, or all of `until` (points), or there is nothing left. */
  *run({ most = Infinity, until = null } = {}) {
    while (this.open && this.at <= most && !(until && until.every(p => this.knows(p)))) { this.#pump(most, SLICE / PARTS); yield; }
  }

  #pump(most, n) {
    const { prices, quarters, costs, off, top, first, met, along, long } = this, plain = !this.squares && !this.one;
    while (n > 0 && this.open) {
      const pile = this.at & (RING - 1), e = top[pile];
      if (e < 0) { if (++this.at > most) return; continue; }
      const c = this.cell[e], g = costs[c];
      top[pile] = this.next[e]; this.next[e] = this.free; this.free = e; this.open--;
      if (!along && g - 1 !== this.at) continue;                  // found cheaper since
      n--;
      if (met) met.push(c);
      const own = prices[c];
      for (let k = 0; k < 8; k++) {
        const b = c + off[k], price = prices[b], was = costs[b];
        // (Most neighbours are known by now, and cost no more thought.)
        if (!price || was && was <= g || quarters && !(quarters[c] & LEAVES[k] && quarters[b] & ENTERS[k])) continue;
        // (Plain, it is what step() says without one-way walls and squares: trail() prices again with step().)
        const cost = g + (plain ? long * (k < 4 ? STRAIGHT : SLANTED) * (own + price) : first ? this.step(b, c, k > 3) : this.step(c, b, k > 3));
        if (was && was <= cost || cost === Infinity) continue;
        costs[b] = cost;
        this.#push(b, Math.max(this.at, cost - 1 + (along ? this.#left(b) : 0)));
      }
    }
  }

  cost(p) { const g = this.costs[this.on(p)]; return g ? g - 1 : Infinity; }
  /** Is what it costs to p final? */
  knows(p) { const c = this.on(p); return !this.open || this.costs[c] > 0 && this.costs[c] - 1 + this.#left(c) < this.at; }

  /** The tiny squares from the start to the one p is on. */
  trail(p) {
    const { costs, off, prices } = this, out = [this.on(p)];
    for (let c = out[0]; costs[c] > 1; out.push(c)) c += off[off.findIndex((o, i) => prices[c + o] && costs[c + o] && costs[c + o] < costs[c] && costs[c + o] + this.step(c + o, c, i > 3) <= costs[c])];
    return out.reverse();
  }
}

/**
 * From a point where the body has no room (squeezed in, off its square beside a wall) to the nearest tiny square where it
 * has: [{ x, y }, ...], the point itself first, or null. Each step gains room or keeps it, so nobody gets through a gap
 * that is too narrow by starting beside it; and each is held against the walls themselves. Who stands
 * on the very line of a wall may leave it to either side: to a place that is `good(q)`, where his way begins (asked only there).
 */
export function leave(sheet, body, p, good = () => true) {
  if (!onSheet(sheet, p)) return null;
  const far = 2.5, { d, w } = sheet, prices = pricesFor(sheet, body), start = cellAt(sheet, p), from = new Map([[start, null]]), queue = [start];
  if (prices[start]) return [p];
  const near = sheet.walls.filter(c => Math.min(c[0], c[2]) < p.x + far && Math.max(c[0], c[2]) > p.x - far && Math.min(c[1], c[3]) < p.y + far && Math.max(c[1], c[3]) > p.y - far);
  if (!near.some(l => toLine(p, l) < 1e-6)) good = () => true;
  for (const c of queue) {
    const here = c === start ? p : middle(sheet, c);
    if (prices[c] && good(middle(sheet, c))) { const out = []; for (let k = c; k !== start; k = from.get(k)) out.push(middle(sheet, k)); return [...out, p].reverse(); }
    for (const o of [1, -1, w, -w, w + 1, w - 1, 1 - w, -w - 1]) {
      const b = c + o, at = middle(sheet, b);
      if (from.has(b) || !(d[b] >= d[c]) || Math.hypot(at.x - p.x, at.y - p.y) > far || near.some(l => meets(l, here, at)) || stops(sheet, here, at, body)) continue;
      from.set(b, c); queue.push(b);
    }
  }
  return null;
}

/** Where a body has room by a point somebody is sent to: one place, or where the point lies on the very line of a wall one on each side of it (either may be meant). */
export function sides(sheet, body, p) {
  const by = q => leave(sheet, body, q)?.at(-1), first = by(p), out = first ? [first] : [];
  if (sheet.walls.some(l => toLine(p, l) < 1e-6)) for (const [x, y] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const q = by({ x: p.x + x / (4 * FINE), y: p.y + y / (4 * FINE) });
    if (q && !out.some(o => Math.hypot(o.x - q.x, o.y - q.y) < 2 / FINE)) out.push(q);
  }
  return out;
}

/** A straight line may be this much dearer than the winding it saves. */
const EASY = 1.01;
/** Pull a way straight: from each point as far on as the straight walk is open and no dearer than the way itself. */
function pull(sheet, prices, points) {
  const sum = [0], out = [points[0]], last = points.length - 1;
  for (let k = 1; k <= last; k++) sum[k] = sum[k - 1] + line(sheet, prices, points[k - 1], points[k]);
  // Eight directions make a slanted way up to 8 % longer than it is: that much a straight line does not get for free.
  const ok = (i, j) => {
    const dx = Math.abs(points[j].x - points[i].x), dy = Math.abs(points[j].y - points[i].y), steps = Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy), cost = line(sheet, prices, points[i], points[j]);
    return cost < Infinity && cost <= (sum[j] - sum[i]) * (Math.hypot(dx, dy) / steps || 1) * EASY + 1;
  };
  for (let i = 0; i < last;) {
    let good = i + 1, bad = last + 1;
    for (let n = 2; good < last; n *= 2) { const j = Math.min(last, i + n); if (ok(i, j)) good = j; else { bad = j; break; } }
    while (bad - good > 1) { const j = (good + bad) >> 1; if (ok(i, j)) good = j; else bad = j; }
    out.push(points[i = good]);
  }
  return out;
}

/** So many whole squares a body so wide covers. */
export const across = n => Math.max(1, Math.round(n));
/** The whole square a body with its middle at p is on: [column, row] of its top left. */
export const squareOf = (body, p) => [Math.round(p.x - across(body.width) / 2), Math.round(p.y - across(body.height) / 2)];
/** The middle of the whole square (or squares) a body with its middle at p is on. */
export const middleOf = (body, p) => { const [i, j] = squareOf(body, p); return { x: i + across(body.width) / 2, y: j + across(body.height) / 2 }; };

/** A fight's way: one point in every square it enters, the middle where that is open, and what it takes between two. */
function bySquares(sheet, prices, body, points) {
  const key = p => squareOf(body, p).join(), out = [points[0]];
  const runs = [];
  points.forEach((p, k) => { const at = key(p); if (runs.at(-1)?.at === at) runs.at(-1).end = k; else runs.push({ at, from: k, end: k }); });
  let k0 = 0;
  runs.forEach((run, n) => {
    if (!n && runs.length > 1) return;
    const mid = middleOf(body, points[run.from]), final = n === runs.length - 1;
    // The way's own point in that square nearest its middle, and the middle itself if one can stand there from it.
    let k = run.end;
    if (!final) for (let m = run.from; m <= run.end; m++) if (Math.hypot(points[m].x - mid.x, points[m].y - mid.y) < Math.hypot(points[k].x - mid.x, points[k].y - mid.y)) k = m;
    const at = !final && line(sheet, prices, points[k], mid) < Infinity && line(sheet, prices, mid, points[k]) < Infinity ? mid : points[k], was = out.at(-1);
    const straight = line(sheet, prices, was, at) < Infinity && inside(was, at, [key(was), run.at], key);
    if (!straight) out.push(...pull(sheet, prices, [was, ...points.slice(k0, k + 1), at]).slice(1, -1));
    out.push({ ...at, square: true });
    k0 = k;
  });
  return out;
}
/** Does the straight line p → q stay on these squares? */
function inside(p, q, keys, key) {
  const n = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) * FINE);
  for (let k = 1; k < n; k++) if (!keys.includes(key({ x: p.x + ((q.x - p.x) * (k + 0.01)) / n, y: p.y + ((q.y - p.y) * (k + 0.01)) / n }))) return false;
  return true;
}

/** The whole look round from where a body stands (`first`: at half the grain, that asks nothing of a one-way wall), once for a sheet that is asked often (its `looks`): { flood, job }. */
export function lookFrom(sheet, body, p, first = true) {
  const key = `${kind(body)} ${p.x} ${p.y} ${first}`;
  let look = sheet.looks?.get(key);
  if (!look) { const flood = new Flood(sheet, body, p, { first }); look = { flood, job: shared(flood.run()) }; sheet.looks?.set(key, look); }
  return look;
}

/**
 * The flood from a goal back to everybody who starts out for it (points); a start it did not meet has no way there. Where that is
 * not known soon, on a sheet that is asked often, one look from a lone starter goes on beside it: the smaller side of a shut door ends it, and he has that look for his next goal. (A single order only gets slower by it.)
 */
export function* floodTo(sheet, body, goal, starts, { squares = false } = {}) {
  const flood = new Flood(sheet, body, goal, { first: true, squares }), until = starts.map(p => leave(sheet, body, p)?.at(-1)).filter(Boolean);
  // (Who is squeezed in where he stands may leave to more than one side: no look of his.)
  const [p] = starts, look = sheet.looks && starts.length === 1 && until[0] === p ? lookFrom(sheet, body, p) : null, beside = look?.job();
  let over = !look;
  for (const _ of flood.run({ until })) {
    if (!over) over = beside.next().done;
    if (over && look && look.flood.cost(goal) === Infinity) break;
    yield;
  }
  return flood;
}

/**
 * The way of a body from one point to another, [{ x, y }, ...] with both its ends, or null: there is none. `along`: the
 * flood back from the goal its party walks to, when there is one. `squares`: in a fight, square to square.
 */
export function* wayFor(sheet, body, from, to, { along = null, squares = false } = {}) {
  if (body.throughWalls) return [from, to];
  const prices = pricesFor(sheet, body);
  if (!onSheet(sheet, to) || !prices[cellAt(sheet, to)]) return null;
  along ??= yield* floodTo(sheet, body, to, [from], { squares });
  const out = leave(sheet, body, from, p => along.cost(p) < Infinity), start = out?.at(-1);
  if (!out || along.cost(start) === Infinity) return null;
  const flood = new Flood(sheet, body, start, { along, to, squares });
  yield* flood.run({ until: [to] });
  if (flood.cost(to) === Infinity) return null;
  // The middles of the first and the last tiny square belong to the way too, but where a one-way wall cuts one off.
  const cells = flood.trail(to), inner = cells.slice(1, -1).map(c => middle(sheet, c)), by = (p, c, q) => { const m = middle(sheet, c); return stops(sheet, p, m, body) || stops(sheet, m, q, body) ? [] : [m]; };
  const head = [start, ...by(start, cells[0], inner[0] ?? to), ...inner], points = [...head, ...by(head.at(-1), cells.at(-1), to), to];
  if (points.length === 2 && stops(sheet, start, to, body)) return null;
  return [...out.slice(0, -1), ...(squares ? bySquares(sheet, prices, body, points) : pull(sheet, prices, points))];
}

/**
 * How far a body gets on the way it would go by `ajar`, the sheet as its asker would hope for it (read.mjs): up to the last
 * spot that is open on the real one, { points, why, door }, or null: no way even so. `why` it ends there: "door" (`door`, the
 * nearest of `doors`, { id, c }), "dark" (ground he does not know), or null: it does not, the way is open to its end. `along`: as for wayFor, on `ajar`.
 */
export function* wayToDoor(sheet, ajar, doors, body, from, to, { along = null } = {}) {
  const way = yield* wayFor(ajar, body, from, to, { along }), prices = pricesFor(sheet, body);
  if (!way) return null;
  for (let k = 1; k < way.length; k++) {
    if (line(sheet, prices, way[k - 1], way[k]) < Infinity) continue;
    const [p, q] = [way[k - 1], way[k]], n = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) * FINE), at = m => ({ x: p.x + ((q.x - p.x) * m) / n, y: p.y + ((q.y - p.y) * m) / n });
    if (!prices[cellAt(sheet, p)]) continue;                    // still squeezing out of where he stands
    let m = 0;
    while (m < n && line(sheet, prices, p, at(m + 1)) < Infinity) m++;
    const end = at(m), [door] = doors.map(({ id, c }) => ({ id, far: toLine(end, c) })).filter(d => d.far < body.room + 3 / FINE).sort((a, b) => a.far - b.far);
    return { points: [...way.slice(0, k), end], why: door ? "door" : "dark", door: door?.id };
  }
  return { points: way, why: null };
}
