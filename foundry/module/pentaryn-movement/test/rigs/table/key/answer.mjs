/**
 * The answer key: what a token may walk and how far that is, written from the rules alone. Nothing of the module's code
 * is used or looked at: a plain Dijkstra over every square, exhaustive, on the map's own lines (grid.mjs).
 *
 *   - A square is 5 ft in all eight directions (the 2024 grid); a step into difficult ground costs two.
 *   - A step crosses no wall, shut door or locked door, and a one-way wall only its own way.
 *   - Corners, two readings, because the book and Foundry differ. `strict` (the book): a diagonal needs both ways round
 *     the corner open. `loose` (what Foundry lets a token do): one of them; past two walls at a corner nobody goes.
 *     What the strict key reaches, a token must reach; what even the loose key does not, it never may.
 *   - A token of size 2 fits where its four squares are floor with no line across it, and each of them takes the step.
 *   - `bodies`: living tokens that are no allies. No step enters one (strict: nor cuts its corner; loose: it does, where
 *     no wall stands on the other side: past one who stands on a doorstep nobody gets through the door).
 *   - Nobody ends on anybody (`free`).
 */
import { AJAR, BACK, FORE, LOCKED, OPEN, SHUT } from "./grid.mjs";

export const STEPS = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, -1], [-1, 1]];
export const overlaps = (a, b) => a.r < b.r + b.size && b.r < a.r + a.size && a.c < b.c + b.size && b.c < a.c + a.size;

export class Key {
  /** `doors`: "as" they stand, or "all" open (what would be reachable if only the doors were in the way). */
  constructor(grid, { size = 1, strict = true, doors = "as", bodies = [] } = {}) {
    Object.assign(this, { grid, size, strict, doors, bodies });
    const { H, W } = grid;
    this.ok = new Uint8Array(H * W);
    for (let r = 0; r + size <= H; r++) for (let c = 0; c + size <= W; c++) this.ok[grid.i(r, c)] = this.#fits(r, c) ? 1 : 0;
  }

  #open(code, forward) {
    if (code === OPEN || code === AJAR) return true;
    if (code === SHUT || code === LOCKED) return this.doors === "all";
    return code === (forward ? FORE : BACK);
  }
  /** One square to its neighbour, straight across a line. */
  #across(r, c, dr, dc) { return this.grid.floor(r + dr, c + dc) && this.#open(this.grid.line(r, c, dr, dc), dr + dc > 0); }
  #cross(r, c, dr, dc) {
    if (!dr || !dc) return this.#across(r, c, dr, dc);
    if (!this.grid.floor(r + dr, c + dc)) return false;
    const a = this.#across(r, c, dr, 0) && this.#across(r + dr, c, 0, dc), b = this.#across(r, c, 0, dc) && this.#across(r, c + dc, dr, 0);
    return this.strict ? a && b : a || b;
  }
  #fits(r, c) {
    const { grid, size } = this;
    // A line inside the token would stand across a wall.
    // A token astride a one-way wall as it goes through: the book reading says no, Foundry (its centre ray) yes.
    const clear = code => code === OPEN || code === AJAR || (!this.strict && (code === FORE || code === BACK)) || (this.doors === "all" && (code === SHUT || code === LOCKED));
    for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) {
      if (!grid.floor(r + i, c + j) || (i && !clear(grid.line(r + i, c + j, -1, 0))) || (j && !clear(grid.line(r + i, c + j, 0, -1)))) return false;
    }
    return true;
  }
  #inWay(r, c) { const me = { r, c, size: this.size }; return this.bodies.some(b => overlaps(me, b)); }

  /** May a token whose top left is (r, c) take the step (dr, dc)? */
  step(r, c, dr, dc) {
    const r2 = r + dr, c2 = c + dc;
    if (!this.grid.inside(r2, c2) || !this.ok[this.grid.i(r2, c2)]) return false;
    for (let i = 0; i < this.size; i++) for (let j = 0; j < this.size; j++) if (!this.#cross(r + i, c + j, dr, dc)) return false;
    if (!this.bodies.length) return true;
    if (this.#inWay(r2, c2)) return false;
    if (!dr || !dc) return true;
    const a = this.#inWay(r2, c), b = this.#inWay(r, c2), way = (i, j, k, l) => this.#cross(r, c, i, j) && this.#cross(r + i, c + j, k, l);
    return !a && !b || !this.strict && (this.size > 1 || (!a || way(0, dc, dr, 0)) && (!b || way(dr, 0, 0, dc)));
  }

  cost(r, c) {
    for (let i = 0; i < this.size; i++) for (let j = 0; j < this.size; j++) if (this.grid.rough[this.grid.i(r + i, c + j)]) return 2;
    return 1;
  }

  /** Every square the token reaches from `from` ([r, c]): the cost of each, Infinity where it does not. */
  walk([r0, c0]) {
    const { grid } = this, far = new Float64Array(grid.H * grid.W).fill(Infinity), queue = [[grid.i(r0, c0)]];
    far[queue[0][0]] = 0;
    for (let d = 0; d < queue.length; d++) for (const i of queue[d] ?? []) {
      if (far[i] !== d) continue;
      const r = Math.floor(i / grid.W), c = i % grid.W;
      for (const [dr, dc] of STEPS) {
        if (!this.step(r, c, dr, dc)) continue;
        const j = grid.i(r + dr, c + dc), to = d + this.cost(r + dr, c + dc);
        if (to < far[j]) { far[j] = to; (queue[to] ??= []).push(j); }
      }
    }
    return far;
  }

  /** Could it come to rest at [r, c], with `others` ({ r, c, size }: everybody who is in the way of resting) there? */
  free([r, c], others = []) {
    if (!this.grid.inside(r, c) || !this.ok[this.grid.i(r, c)]) return false;
    const me = { r, c, size: this.size };
    return !others.some(o => overlaps(me, o));
  }

  /** The squares within `n` of [r, c] (a square ring), nearest first. */
  *near([r, c], n) {
    for (let d = 0; d <= n; d++) for (let i = r - d; i <= r + d; i++) for (let j = c - d; j <= c + d; j++) if (Math.max(Math.abs(i - r), Math.abs(j - c)) === d && this.grid.inside(i, j)) yield [i, j];
  }
}
