/**
 * The mazes for a player who has not seen all of them: what he has explored, and the answer for it, reckoned here on a
 * raster of its own (nothing of the module's, nor of the key).
 *
 *   trail   the right way alone, two squares of walking to either side of it: he can get there, and by that way only
 *   half    the first half of it: he goes as far as he knows
 *   near    what lies nearest to him by walking, half of all the floor
 *
 * Seen is floor, up to the walls round it: behind a wall nothing is.
 *
 *   node explored.mjs [--maze jail,helix] [--difficulty 1,2] [--seed 1,2] [--heroes 8]    plays them with the module's plan
 */
import { fileURLToPath } from "node:url";
import { Answers, MEDIUM, rests } from "./asks.mjs";
import { MAZES, make } from "./mazes.mjs";
import { GRID, Index, along, lengthOf } from "./walls.mjs";

/** Pixels from one point of the raster to the next. */
const P = 5;
export const VIEWS = ["trail", "half", "near"];

export class Explored {
  constructor(map, walls) {
    Object.assign(this, { map, W: Math.floor(map.width / P) + 1, H: Math.floor(map.height / P) + 1 });
    // How near the next wall is, up to 25 px.
    this.near = new Float32Array(this.W * this.H).fill(25);
    for (const [ax, ay, bx, by] of walls) {
      const { W, H, near } = this, dx = bx - ax, dy = by - ay, n = dx * dx + dy * dy;
      for (let j = Math.max(0, Math.floor((Math.min(ay, by) - 25) / P)); j <= Math.min(H - 1, (Math.max(ay, by) + 25) / P); j++) for (let i = Math.max(0, Math.floor((Math.min(ax, bx) - 25) / P)); i <= Math.min(W - 1, (Math.max(ax, bx) + 25) / P); i++) {
        const x = i * P - ax, y = j * P - ay, t = Math.max(0, Math.min(1, (x * dx + y * dy) / n)), d = Math.hypot(x - t * dx, y - t * dy);
        if (d < near[j * W + i]) near[j * W + i] = d;
      }
    }
  }
  at([x, y]) { return Math.round(y / P) * this.W + Math.round(x / P); }
  /** Cheapest first from points, over floor at least `room` from a wall, where `ok(i)`: the length to each (px), as far as `most` or until `to`. */
  flood(from, { room, ok = () => true, most = Infinity, to = -1 }) {
    const { W, H, near } = this, far = new Float32Array(W * H).fill(Infinity), buckets = [], steps = [];
    for (const [x, y] of [[1, 0], [1, 1], [2, 1], [1, 2]]) for (const [u, v] of [[x, y], [-y, x], [-x, -y], [y, -x]]) steps.push([u, v, Math.hypot(u, v) * P, u && v && Math.abs(u) + Math.abs(v) === 3 ? [Math.trunc(u / 2) + Math.trunc(v / 2) * W, Math.sign(u) + Math.sign(v) * W] : []]);
    for (const p of from) { far[this.at(p)] = 0; (buckets[0] ??= []).push(this.at(p)); }
    for (let b = 0; b < buckets.length && b * P <= most; b++) { for (let k = 0; k < (buckets[b]?.length ?? 0); k++) {
      // (A tenth of a pixel counts for nothing: a long way is not held more exactly.)
      const a = buckets[b][k], x = a % W, y = (a - x) / W;
      if (Math.floor(far[a] / P) < b) continue;
      if (a === to) return far;
      for (const [u, v, l, between] of steps) {
        const c = a + u + v * W, d = far[a] + l;
        if (x + u < 0 || y + v < 0 || x + u >= W || y + v >= H || near[c] < room || !(d < far[c] - 0.1) || !ok(c) || between.some(s => near[a + s] < room || !ok(a + s))) continue;
        far[c] = d; (buckets[Math.floor(d / P)] ??= []).push(c);
      }
    } buckets[b] = undefined; }
    return far;
  }
  /** What he has seen: 1 for each point of the raster. `way`: the right one; `stands`: where he and the others are, which they all see. */
  seen(view, way, stands = []) {
    // (A step of the raster passes no wall that lies more than half its length off.)
    const thick = P * 0.75, from = [...stands], out = new Uint8Array(this.W * this.H), path = view === "half" ? along(way, lengthOf(way) / 2).done : way;
    let far;
    if (view === "near") {
      far = this.flood([way[0]], { room: thick });
      const all = far.filter(v => v < Infinity).sort(), most = all[all.length >> 1];
      far = far.map(v => (v <= most ? v : Infinity));
    } else {
      for (let i = 1; i < path.length; i++) { const [a, b] = [path[i - 1], path[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 20); for (let k = 0; k <= n; k++) from.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }
      far = this.flood(from, { room: thick, most: 2 * GRID });
    }
    // Up to the walls themselves.
    for (let i = 0; i < out.length; i++) if (far[i] < Infinity) { out[i] = 1; for (const o of [1, -1, this.W, -this.W]) if (this.near[i + o] < thick) out[i + o] = 1; }
    return out;
  }
  /** The shortest way over what is seen (px), a few hundredths too long; Infinity: none. */
  far(p, q, seen, room) { return this.flood([p], { room, ok: i => seen[i] === 1, to: this.at(q) })[this.at(q)]; }
  /**
   * Is there ground he does not know, next to p (within `most` px of walking), as far as the walls he has seen let him by?
   * `walls`: the maze's.
   */
  edge(p, seen, walls, room, most = GRID) {
    const { W } = this, touches = ([ax, ay, bx, by]) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / P); for (let k = 0; k <= n; k++) { const c = this.at([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]); for (const o of [0, 1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1]) if (seen[c + o] === 1) return true; } return false; };
    const here = new Explored(this.map, walls.filter(([ax, ay, bx, by]) => Math.max(ax, bx) > p[0] - 2 * most && Math.min(ax, bx) < p[0] + 2 * most && Math.max(ay, by) > p[1] - 2 * most && Math.min(ay, by) < p[1] + 2 * most).filter(touches));
    return here.flood([p], { room, most }).some((v, i) => v < Infinity && !seen[i]);
  }
  /** What the module asks: has he explored this point? */
  known(seen) { return (x, y) => seen[this.at([x, y])] === 1; }
}

/**
 * One maze as `view` leaves it known, asked of an engine (engines/core.mjs) for `heroes` from the start room; what is right
 * by the raster: { said: [text] what is wrong, how: what they did, ms }. Where he knows a way he goes it. Where he knows
 * none he goes over ground he knows to where it ends, to an opening and not to a wall he has seen, and is told so.
 */
export async function ask(engine, map, view, { heroes = 1, answers = new Answers(map) } = {}) {
  const way = answers.way(map.start, map.goal), its = new Explored(map, map.walls), index = new Index(map.walls), said = [], did = new Set();
  const from = heroes > 1 ? rests(answers.field(map.start), heroes).map(r => r.at) : [map.start], seen = its.seen(view, way, from), known = its.known(seen), walls = map.walls.map(c => ({ c, door: 0, ds: 0 })), t0 = performance.now();
  const out = await engine.plan(engine.sheet({ grid: GRID, width: map.width, height: map.height, walls }), { heroes: from.map((at, i) => ({ id: `Hero ${i + 1}`, at, room: MEDIUM })), goal: map.goal, known }), ms = Math.round(performance.now() - t0);
  from.forEach((at, i) => {
    const id = `Hero ${i + 1}`, { way: w, stopped, why } = out[id], far = its.far(at, map.goal, seen, MEDIUM - 1), say = text => said.push(`${id}: ${text}`);
    did.add(w ? stopped ?? "arrives" : "stays");
    for (let k = 1; k < (w?.length ?? 0); k++) {
      const [p, q] = [w[k - 1], w[k]], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / P) || 1;
      if (!index.clear(...p, ...q, 0)) { say("through a wall"); break; }
      // (The module holds what he knows by quarters of a square.)
      if (Array.from({ length: n + 1 }, (_, m) => m / n).filter(t => !known(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)).length * P > GRID / 4) { say("over ground he does not know"); break; }
    }
    if (far < Infinity) { if (!w || stopped) say(`knows a way of ${(far / GRID).toFixed(1)} squares, and ${w ? `stops, "${stopped}"` : `stays, "${why}"`}`); else if (lengthOf(w) > far * 1.15 + GRID) say(`${(lengthOf(w) / GRID).toFixed(1)} squares, he knows a way of ${(far / GRID).toFixed(1)}`); }
    else if (w && !stopped) say("arrives by a way he does not know");
    else if (!its.edge(w?.at(-1) ?? at, seen, map.walls, MEDIUM - 1, heroes > 1 ? 3 * GRID : GRID)) say(w ? "stops before a wall he has seen, and what he knows goes on elsewhere" : `stays, "${why}", and what he knows goes on`);
  });
  return { said, how: [...did].join(", "), ms };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; }, list = (name, or) => arg(name, or).split(",");
  const { default: engine } = await import("./engines/core.mjs"), heroes = +arg("heroes", 1);
  for (const name of list("maze", Object.keys(MAZES).join())) for (const d of list("difficulty", "1")) for (const seed of list("seed", "1")) {
    const map = make(name, +d, +seed), answers = new Answers(map);
    for (const view of VIEWS) { const { said, how, ms } = await ask(engine, map, view, { heroes, answers }); console.log(`${name.padEnd(12)}${d.padStart(3)} seed ${seed}  ${view.padEnd(6)}${`${map.width / GRID} x ${map.height / GRID}`.padEnd(11)}${String(ms).padStart(6)} ms  ${how}${said.length ? `\n     ${said.slice(0, 3).join("\n     ")}` : ""}`); }
  }
}
