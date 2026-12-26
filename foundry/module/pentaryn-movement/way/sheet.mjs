/**
 * Pentaryn Movement — the sheet (pure): the map as tiny squares, 16 to a square, each holding how far its middle is from
 * the nearest wall. A snapshot: one order, one drag or the page's prepared map (drag.mjs) may hold it. `d`, `one`, `walls` and
 * `known` are shared by all copies of it and never written once made; `traps`, `prices` and `looks` belong to each copy. Units
 * are squares, x right, y down, (0, 0) the map's corner; tiny square n is column n % w, row n / w.
 *
 * One fact carries the whole engine: no wall runs through a tiny square whose middle is further than half its diagonal
 * (LEAST) from every wall. So a line that passes only such tiny squares crosses no wall, whatever the walls look like, and
 * so does a step between two that touch. A one-way wall stops only who crosses it the wrong way: it is no distance but a
 * question, asked where one is near (`stops`).
 */

export const FINE = 16;
/** A hair over half a tiny square's diagonal. */
export const LEAST = 0.0445;
/** The middle of a passage may lie half a tiny square beside the nearest middles; a passage a hand narrower still fails. */
const SLACK = 1 / (2 * FINE) + 1e-4;
/** What one tiny step costs in the open, straight and slanted (times the price of both its ends). */
export const STRAIGHT = 5;
export const SLANTED = 7;
/** Prices run from PLAIN in the open to twice that against a wall; difficult ground multiplies them. */
export const PLAIN = 16;
/** What walking one whole square in the open costs. */
export const SQUARE = FINE * STRAIGHT * 2 * PLAIN;
/** So many times as dear is ground he does not know, where it is hoped to be floor: he keeps to what he knows as far as that leads. */
export const DEAR = 4;
/** How far inside a foe's square its outline lies: two foes corner to corner leave a gap a man slips through. */
const INSET = 0.1;

/** So many tiny squares are gone through between two yields where a whole sheet is: well under a ms. */
const STRIP = 1 << 16;
/** `fn(from, to)` over n of them, a strip at a time. */
function* strips(n, fn) { for (let i = 0; i < n; i += STRIP) { fn(i, Math.min(n, i + STRIP)); yield; } }

/** A quarter of a square is so many tiny squares across. */
const PART = FINE / 4;
/** `fn(is, i)` for every quarter of a square of `known`, with its first tiny square; a yield as often as in `strips`. */
function* blocks(known, w, fn) {
  const across = w / PART;
  for (let q = 0; q < known.length; q++) { fn(known[q], Math.floor(q / across) * w * PART + (q % across) * PART); if (q % (STRIP / 16) === STRIP / 16 - 1) yield; }
}

export function now(job) { for (;;) { const { done, value } = job.next(); if (done) return value; } }
/** A job several may ask for: each goes on with it where the last one left it. (Done, it is let go: it would hold all it worked with.) */
export function shared(job) {
  let end = null;
  return function* () { for (;;) { if (end) return end.value; const step = job.next(); if (step.done) { end = step; job = null; } else yield; } };
}

/** Write into `d` how near (squared, squares) each tiny square's middle is to the line c, where nearer than `reach`. */
function stamp(d, w, h, c, reach) {
  const ax = c[0] * FINE - 0.5, ay = c[1] * FINE - 0.5, bx = c[2] * FINE - 0.5, by = c[3] * FINE - 0.5, R = reach * FINE;
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, unit = 1 / (FINE * FINE), wide = dy ? (R * Math.sqrt(L)) / Math.abs(dy) : Infinity;
  const y1 = Math.min(h - 1, Math.floor(Math.max(ay, by) + R)), left = Math.min(ax, bx) - R, right = Math.max(ax, bx) + R;
  for (let y = Math.max(0, Math.ceil(Math.min(ay, by) - R)); y <= y1; y++) {
    const on = dy ? ax + ((y - ay) * dx) / dy : ax, x1 = Math.min(w - 1, Math.floor(Math.min(right, on + wide)));
    for (let x = Math.max(0, Math.ceil(Math.max(left, on - wide))), i = y * w + x; x <= x1; x++, i++) {
      let t = L ? ((x - ax) * dx + (y - ay) * dy) / L : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - ax - dx * t, ey = y - ay - dy * t, q = (ex * ex + ey * ey) * unit;
      if (q < d[i]) d[i] = q;
    }
  }
}

/**
 * `width`, `height`: whole squares. `walls`: [ax, ay, bx, by] that stop from both sides; `oneWay`: [ax, ay, bx, by, dir],
 * passed only by who starts on side `dir` (1 left, 2 right of a → b, as Foundry has it). `foes`: [x0, y0, x1, y1], squares
 * nobody enters. `slow`: how many times the plain cost each whole square is (row by row), or null. `traps`: places to
 * keep out of, { box: [x0, y0, x1, y1], holds(x, y, body) }. `reach`: how far from a wall it still counts how far:
 * at least every priced body's `room` (or it has room nowhere) and half its width and height.
 * `px`: pixels to a square, where places are written in whole ones. `known`: the ground the asker knows, in quarters of a
 * square row by row (1: known; 2, 4, 8, 16: that corner of it), or null: all of it. The rest holds nobody, or with `guess` is open floor,
 * walls and all, and DEAR; a wall in a quarter he knows a corner of stands. (`making`: the same in slices.)
 */
export const makeSheet = spec => now(making(spec));
export function* making({ width, height, walls, oneWay = [], foes = [], slow = null, traps = [], reach = 0.5, px = 0, known = null, guess = false }) {
  const w = width * FINE, h = height * FINE, d = new Float32Array(w * h);
  yield* strips(d.length, (i, end) => d.fill(reach * reach, i, end));
  // (A wall he knows nothing of is none, or a way that bends for it, or a "No route there", would tell him of it.)
  if (known) [walls, oneWay] = [walls, oneWay].map(list => list.filter(c => met(known, width, height, c, reach)));
  for (const [k, c] of walls.entries()) { stamp(d, w, h, c, reach); if (k % 16 === 15) yield; }
  const one = oneWay.length ? new Float32Array(w * h).fill(1) : null;
  for (const c of oneWay) stamp(one, w, h, c, 3 / FINE);  // further than any step, from where somebody really stands too
  for (const foe of foes) {
    for (const c of outline(foe)) stamp(d, w, h, c, reach);
    each({ w, h }, foe, i => { d[i] = 0; });
  }
  if (known) yield* blocks(known, w, (is, i) => {
    if (guess ? is : is === 1) return;
    for (let y = 0; y < PART; y++) for (let x = 0; x < PART; x++) if (guess || !(is & (2 << ((x >> 1) + 2 * (y >> 1))))) d[i + y * w + x] = guess ? reach * reach : 0;
  });
  // The rim is shut, so no search ever steps off the sheet.
  d.fill(0, 0, w); d.fill(0, w * (h - 1));
  for (let i = 0; i < d.length; i += w) d[i] = d[i + w - 1] = 0;
  yield* strips(d.length, (i, end) => { for (; i < end; i++) d[i] = Math.sqrt(d[i]); });
  return { width, height, w, h, d, walls, oneWay, one, slow, traps, reach, px, dark: guess ? known : null, prices: new Map() };
}

/** A foe's square as the lines nobody comes near. */
const outline = ([x0, y0, x1, y1]) => { const [l, t, r, b] = [x0 + INSET, y0 + INSET, x1 - INSET, y1 - INSET]; return [[l, t, r, t], [r, t, r, b], [r, b, l, b], [l, b, l, t]]; };

/** Which quarter of a square (of `known`) a point is in, and whether that point of it is known. */
const quarter = (width, x, y) => Math.floor(y * 4) * width * 4 + Math.floor(x * 4);
export const knownAt = (known, width, x, y) => { const is = known[quarter(width, x, y)]; return is === 1 || (is & (2 << ((Math.floor(x * 8) & 1) + 2 * (Math.floor(y * 8) & 1)))) > 0; };

/** Does the line c come within `reach` squares of any quarter he knows something of? */
export function met(known, width, height, [ax, ay, bx, by], reach) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 4) || 1, r = Math.ceil(reach * 4), W = width * 4;
  for (let k = 0; k <= n; k++) {
    const x = Math.floor((ax + ((bx - ax) * k) / n) * 4), y = Math.floor((ay + ((by - ay) * k) / n) * 4);
    for (let j = Math.max(0, y - r); j <= Math.min(height * 4 - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(W - 1, x + r); i++) if (known[j * W + i]) return true;
  }
  return false;
}

/** Every tiny square whose middle lies in a box. */
function each({ w, h }, [x0, y0, x1, y1], fn) {
  const at = v => Math.ceil(v * FINE - 0.5 - 1e-9);
  for (let y = Math.max(0, at(y0)); y < Math.min(h, at(y1)); y++) for (let x = Math.max(0, at(x0)); x < Math.min(w, at(x1)); x++) fn(y * w + x, x, y);
}

export const cellAt = (sheet, p) => Math.min(sheet.h - 1, Math.max(0, Math.floor(p.y * FINE))) * sheet.w + Math.min(sheet.w - 1, Math.max(0, Math.floor(p.x * FINE)));
export const middle = (sheet, i) => ({ x: ((i % sheet.w) + 0.5) / FINE, y: (Math.floor(i / sheet.w) + 0.5) / FINE });
export const onSheet = (sheet, p) => p.x >= 0 && p.y >= 0 && p.x < sheet.width && p.y < sheet.height;

/** Nearer than this to a wall a tiny square's middle is no place for a body. */
export const limitFor = body => Math.max(body.room - SLACK, LEAST);
/** So little beside a tiny square's corners may no trap lie. */
const CORNERS = [-0.1, 1.1].flatMap(dx => [-0.1, 1.1].map(dy => [dx, dy]));
/** Does this body in tiny square x, y lie in the trap? Kept on the trap: Foundry thinks long about it, and many sheets hold the same one. */
function catches(trap, body) {
  const kinds = trap.asked ??= new Map(), key = kind(body), asked = kinds.get(key) ?? new Map();
  kinds.set(key, asked);
  return (x, y) => {
    const at = y * 65536 + x;
    if (!asked.has(at)) asked.set(at, CORNERS.some(([dx, dy]) => trap.holds((x + dx) / FINE, (y + dy) / FINE, body)));
    return asked.get(at);
  };
}

/**
 * What each tiny square costs a body, 0 where it has no room: dearer the nearer the wall, once nearer than half the
 * body's own space, so that a way keeps to the middle. Worked out once for each kind of body on the sheet.
 */
export const pricesFor = (sheet, body) => sheet.prices.get(kind(body)) ?? now(pricing(sheet, body));
export const kind = body => `${body.room}|${body.width}|${body.height}`;
/** Both prices of a body, here and halvedFor's, in slices. */
export function* ready(sheet, body) {
  const prices = sheet.prices.get(kind(body)) ?? (yield* pricing(sheet, body));
  if (!sheet.prices.has(prices)) yield* halving(sheet, prices);
}
function* pricing(sheet, body) {
  const { d, w, width, slow, dark } = sheet, limit = limitFor(body), ease = Math.max(body.width, body.height, 1) / 2;
  const out = new Uint8Array(d.length);
  yield* strips(d.length, (i, end) => { for (; i < end; i++) if (d[i] >= limit) { const near = d[i] < ease ? 1 - d[i] / ease : 0; out[i] = PLAIN + PLAIN * near * near; } });
  if (slow) yield* strips(d.length, (i, end) => { for (; i < end; i++) if (out[i]) { const n = slow[(Math.floor(i / w) >> 4) * width + ((i % w) >> 4)]; if (n > 1) out[i] = Math.min(255, out[i] * n); } });
  if (dark) yield* blocks(dark, w, (is, i) => { if (!is) for (let y = 0; y < PART; y++) for (let x = i + y * w, end = x + PART; x < end; x++) out[x] = Math.min(255, out[x] * DEAR); });
  // (Of a trap on ground he does not know he is told nothing.)
  const told = (x, y) => !dark || dark[Math.floor(y / PART) * width * 4 + Math.floor(x / PART)];
  for (const trap of sheet.traps) {
    // (A way may run along the very edge of a tiny square: none of its corners, and a hair, may lie inside.)
    const { box: [x0, y0, x1, y1] } = trap, wide = body.width / 2 + 1 / FINE, high = body.height / 2 + 1 / FINE, caught = catches(trap, body);
    // (A row at a time: Foundry is asked, and thinks long about a big one.)
    for (let y = y0 - high; y < y1 + high; y += 1 / FINE) { each(sheet, [x0 - wide, y, x1 + wide, Math.min(y1 + high, y + 1 / FINE)], (i, x, y) => { if (out[i] && told(x, y) && caught(x, y)) out[i] = 0; }); yield; }
  }
  out.body = body;
  sheet.prices.set(kind(body), out);
  return out;
}

/**
 * The same at half the grain, for a first look over the whole map: a square of 2 x 2 costs the mean of those of its four that have
 * room, a little off either way (search.mjs #left lets an eighth go for that); `quarters` says which have (1 2 over 4 8). All four touch, so two such squares are joined just when two of theirs are:
 * what can be reached is the same, for a quarter of the work. (One-way walls are left to the search itself.)
 */
export function halvedFor(sheet, body) {
  const prices = pricesFor(sheet, body);
  return sheet.prices.get(prices) ?? now(halving(sheet, prices));
}
function* halving(sheet, prices) {
  const { w, h } = sheet, out = { prices: new Uint8Array(prices.length >> 2), quarters: new Uint8Array(prices.length >> 2) };
  for (let y = 0, i = 0; y < h; y += 2) { if (y % 64 === 62) yield; for (let x = y * w, end = x + w; x < end; x += 2, i++) {
    const a = prices[x], b = prices[x + 1], c = prices[x + w], d = prices[x + w + 1];
    if (!(a | b | c | d)) continue;
    out.quarters[i] = (a && 1) | (b && 2) | (c && 4) | (d && 8);
    out.prices[i] = Math.ceil((a + b + c + d) / ((a && 1) + (b && 1) + (c && 1) + (d && 1)));
  } }
  sheet.prices.set(prices, out);
  return out;
}

/** On which side of a line a point is, 0 on it (whole pixels are never so near it but on it). */
export const side = (c, x, y) => { const s = (c[1] - y) * (c[2] - x) - (c[0] - x) * (c[3] - y); return Math.abs(s) < 1e-9 ? 0 : s; };
/** Does the straight move p → q meet the line c? One that starts on it is let off, one that ends on it is not (as core). */
export function meets(c, p, q) {
  const a = side(c, p.x, p.y), b = side(c, q.x, q.y);
  if (!a || (b && (a > 0) === (b > 0))) return false;
  const m = [p.x, p.y, q.x, q.y], e = side(m, c[0], c[1]), f = side(m, c[2], c[3]);
  return !e || !f || (e > 0) !== (f > 0);
}
/** Does the wall c stop it? A one-way one ([4]: its dir) lets pass who starts on its side `dir`. */
export const bars = (c, p, q) => meets(c, p, q) && !(c[4] && (side(c, p.x, p.y) < 0 ? 1 : 2) === c[4]);
/** A place as core's wall test has it: the token's corner is written on a whole pixel, and its middle rounded to one. */
const onPixels = (px, { width, height }, p) => { const at = (v, half) => Math.round(Math.round(v * px - half) + half) / px; return { x: at(p.x, (width * px) / 2), y: at(p.y, (height * px) / 2) }; };
/** Does he know the ground where the move p → q meets the line c, or a hair before or behind it? (Often the line is just where that ground ends.) */
const told = ({ dark, width }, c, p, q) => { const a = side(c, p.x, p.y), f = a / (a - side(c, q.x, q.y)), hair = 1 / FINE / Math.hypot(q.x - p.x, q.y - p.y); return [f - hair, f, f + hair].some(t => dark[quarter(width, p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t)]); };
/** Does a one-way wall stop the straight move p → q? Asked of whole pixels, as core does: a hair decides here. One met on ground he does not know (`dark`) says nothing. */
export function stops(sheet, p, q, body = { width: 1, height: 1 }) {
  if (!sheet.one) return false;
  if (sheet.px) [p, q] = [onPixels(sheet.px, body, p), onPixels(sheet.px, body, q)];
  return sheet.oneWay.some(c => bars(c, p, q) && (!sheet.dark || told(sheet, c, p, q)));
}

/** What the straight walk p → q costs on these prices; Infinity where it is not open. */
export function line(sheet, prices, p, q) {
  const { w } = sheet, x0 = p.x * FINE, y0 = p.y * FINE, dx = q.x * FINE - x0, dy = q.y * FINE - y0, L = Math.hypot(dx, dy);
  const sx = Math.sign(dx), sy = Math.sign(dy), tx = sx ? 1 / Math.abs(dx) : Infinity, ty = sy ? 1 / Math.abs(dy) : Infinity;
  let x = Math.floor(x0), y = Math.floor(y0), cost = 0, t = 0;
  let nx = sx > 0 ? (x + 1 - x0) * tx : sx < 0 ? (x0 - x) * tx : Infinity, ny = sy > 0 ? (y + 1 - y0) * ty : sy < 0 ? (y0 - y) * ty : Infinity;
  for (;;) {
    const price = prices[y * w + x], end = Math.min(nx, ny, 1);
    if (!price) return Infinity;
    cost += (end - t) * price;
    if (end >= 1 - 1e-12) break;
    t = end;
    // Through a corner exactly: straight into the square across it.
    const across = nx < ny + 1e-9, down = ny < nx + 1e-9;
    if (across) { x += sx; nx += tx; }
    if (down) { y += sy; ny += ty; }
  }
  return stops(sheet, p, q, prices.body) ? Infinity : cost * L * STRAIGHT * 2;
}

/** How far p is from the line c. */
export function toLine(p, [ax, ay, bx, by]) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.y - ay) * dy) / L)) : 0;
  return Math.hypot(p.x - ax - dx * t, p.y - ay - dy * t);
}

/**
 * Do these (`walls`, `oneWay`, `foes`, `traps` as for a sheet, all of them come since the way was found) leave a body its way? By the same
 * measure as the sheet's, tiny square by tiny square, but for the few they are no sheet is laid out. What he stands too near to at the start he may walk away from.
 */
export function leaves({ walls, oneWay, foes, traps, px }, body, way) {
  const limit = limitFor(body), solid = [...walls, ...foes.flatMap(outline)], spots = [];
  for (let k = 1; k < way.length; k++) {
    const p = way[k - 1], q = way[k], n = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) * FINE * 4) || 1;
    if (solid.some(c => meets(c, p, q)) || stops({ one: oneWay.length, oneWay, px }, p, q, body)) return false;
    for (let m = 0; m <= n; m++) spots.push([Math.floor((p.x + ((q.x - p.x) * m) / n) * FINE), Math.floor((p.y + ((q.y - p.y) * m) / n) * FINE)]);
  }
  const free = shut => { let out = false; return spots.every(([x, y]) => { const is = !shut((x + 0.5) / FINE, (y + 0.5) / FINE, x, y); out ||= is; return is || !out; }); };
  return solid.every(c => free((x, y) => toLine({ x, y }, c) < limit)) && foes.every(([x0, y0, x1, y1]) => free((x, y) => x >= x0 && x < x1 && y >= y0 && y < y1)) && traps.every(t => { const caught = catches(t, body); return free((_x, _y, x, y) => caught(x, y)); });
}
