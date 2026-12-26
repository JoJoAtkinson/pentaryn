/**
 * The answer to an ask on a real map, with the honest doubt in it. Three readings of the same walls:
 *
 *   sure    the body's smallest gap as Joe set it (1.5 ft for a Medium), all of it on the map: what this lets through, an
 *           engine must find
 *   lax     a hand (a third of a foot) less, and only its middle on the map: what even this keeps out, an engine must refuse
 *   line    no body at all, only the middle: what Foundry's own wall test lets through
 *
 * A way in `sure` is "yes"; none in `lax` is "no"; between them lies a gap that one honest reader calls open and another
 * shut: "unsure", listed with its width and never held against an engine.
 */
import { FEET, HAND, groundOf, widthOf } from "./measure.mjs";
import { barsOf, gapOf, seals } from "./solve.mjs";

export class Answers {
  #grounds = new Map(); #floods = new Map();
  /** `doors`: { shut: [ids], open: [ids] }: every other plain door is open, every other secret one shut. `net`: finer where feet are smaller in squares. */
  constructor(plan, { shut = [], open = [] } = {}, size = "medium", net = plan.dist > 5 ? 32 : 16) {
    Object.assign(this, { plan, size, net, width: widthOf(plan, size), doors: { ...Object.fromEntries(open.map(i => [i, 1])), ...Object.fromEntries(shut.map(i => [i, 0])) } });
  }
  widthFor(reading) { return reading === "sure" ? this.width : reading === "line" ? 0 : this.width - HAND / this.plan.dist; }
  ground(reading = "sure") {
    if (!this.#grounds.has(reading)) this.#grounds.set(reading, groundOf(this.plan, this.widthFor(reading), { all: 1, doors: this.doors, net: this.net, edge: reading === "sure" }));
    return this.#grounds.get(reading);
  }
  /** Every node's distance to a place (as the walkers go: one-way walls hold). */
  to(goal, reading = "sure") {
    const k = `${reading}${goal}`;
    if (!this.#floods.has(k)) { if (this.#floods.size > 7) this.#floods.delete(this.#floods.keys().next().value); this.#floods.set(k, this.ground(reading).flood(goal, { back: true })); }
    return this.#floods.get(k);
  }
  /** ... and from it. */
  from(goal, reading = "sure") { const k = `from ${reading}${goal}`; if (!this.#floods.has(k)) this.#floods.set(k, this.ground(reading).flood(goal)); return this.#floods.get(k); }
  low(at, goal, reading = "sure") { return this.ground(reading).low(this.to(goal, reading), at); }
  reach(at, goal) { return this.low(at, goal) < Infinity ? "yes" : this.low(at, goal, "lax") < Infinity ? "unsure" : "no"; }
  /** [least, most] of the shortest way in squares; both Infinity where there is none. `least` allows the lax reader his short cuts. */
  far(at, goal) {
    const sure = this.ground().way(at, goal, this.to(goal)), lax = this.ground("lax").way(at, goal, this.to(goal, "lax"));
    return sure ? [Math.min(sure.low, lax?.low ?? Infinity), sure.high] : [Infinity, Infinity];
  }
  way(at, goal, reading = "sure") { return this.ground(reading).way(at, goal, this.to(goal, reading))?.way ?? null; }
  /** The way a reader takes who refuses every gap he can: through the widest there is, which may be a long way round a narrower one. */
  widest(at, goal) {
    const p = this.pinch(at, goal);
    for (const less of p ? [0.02, 0.06, 0.12] : []) { const way = groundOf(this.plan, p.feet / this.plan.dist - less / this.plan.dist, { all: 1, doors: this.doors, net: this.net, edge: p.edge }).way(at, goal)?.way; if (way) return way; }
    return this.way(at, goal, "lax");
  }
  /** The widest body's gap that still gets through, in feet, and where: { feet, at }, `edge` where it is one between a wall's end and the map's edge. */
  pinch(at, goal) {
    let lo = 0, hi = this.width;
    if (!(this.low(at, goal, "line") < Infinity)) return null;
    const passes = w => { const g = groundOf(this.plan, w, { all: 1, doors: this.doors, edge }); return g.low(g.flood(at), goal) < Infinity; }, passed = n => { const g = groundOf(this.plan, n, { all: 1, doors: this.doors }); return g.low(g.flood(at), goal) < Infinity; }, edge = passed(this.width);
    for (let n = 0; n < 9; n++) { const m = (lo + hi) / 2; if (passes(m)) lo = m; else hi = m; }
    const g = groundOf(this.plan, lo, { all: 1, doors: this.doors, edge }), way = g.way(at, goal)?.way ?? [];
    // The bar that stops the next wider body: the one of this width the way goes over.
    const bars = [...barsOf(g.lines, hi + 0.002), ...seals(g.lines, g.oneWay, g.area, hi / 2 + 0.001)].filter(b => !b.along && b.d > lo - 0.004), near = b => Math.min(...way.slice(1).map((p, i) => { let m = Infinity; for (let k = 0; k <= 20; k++) { const x = way[i][0] + (p[0] - way[i][0]) * k / 20, y = way[i][1] + (p[1] - way[i][1]) * k / 20; m = Math.min(m, Math.hypot(x - (b.c[0] + b.c[2]) / 2, y - (b.c[1] + b.c[3]) / 2)); } return m; }));
    const bar = bars.toSorted((a, b) => near(a) - near(b))[0];
    return { feet: +((bar?.d ?? (lo + hi) / 2) * this.plan.dist).toFixed(2), at: bar ? [+((bar.c[0] + bar.c[2]) / 2).toFixed(1), +((bar.c[1] + bar.c[3]) / 2).toFixed(1)] : null, ...(edge ? { edge } : {}) };
  }
  /** Can a body of this size stand in the square: is its middle as far from every wall as the body needs, and a bit; and not on a one-way wall, where nobody can say on which side he is. */
  stands(p) { const g = this.ground(); return g.room(p) >= this.width / 2 + 0.04 && g.oneWay.every(o => gapOf([...p, ...p], o.c).d >= 0.08); }
  /** The nearest `n` squares to stand on round a place by walking, those a walker can go on to from it: [{ at, far }]. */
  rests(goal, n, reach = 8) {
    const g = this.ground(), f = this.from(goal), out = [], half = this.size === "large" ? 0 : 0.5;
    for (let y = Math.floor(goal[1]) - reach; y <= goal[1] + reach; y++) for (let x = Math.floor(goal[0]) - reach; x <= goal[0] + reach; x++) {
      const at = [x + half, y + half];
      if (at[0] < 0.5 || at[1] < 0.5 || at[0] > this.plan.area[2] - 0.5 || at[1] > this.plan.area[3] - 0.5) continue;
      const far = g.low(f, at);
      if (far < Infinity && this.stands(at)) out.push({ at, far });
    }
    return out.sort((a, b) => a.far - b.far).slice(0, n);
  }
}
export { FEET };
