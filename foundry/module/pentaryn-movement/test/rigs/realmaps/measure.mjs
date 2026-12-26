/**
 * How hard a real map is to walk, measured: what `rank.mjs` sorts by and `make.mjs` picks its places from.
 */
import { Ground, rimOf } from "./solve.mjs";

/** The smallest gaps, in feet: Small, Medium, Large (Joe, 2026-12-23), and a hand. */
export const FEET = { small: 1, medium: 1.5, large: 4 };
export const HAND = 1 / 3;
export const widthOf = (plan, size) => FEET[size] / plan.dist;

/**
 * What stops a walker: `doors` id -> 0 shut, 1 open, 2 locked over the scene's own; `all` for every door not named. A
 * secret door that is not open is a wall like any other, unless `known` (the GM, or who found it) and it is opened.
 * `edge`: the map's edge is a wall as well.
 */
export function groundOf(plan, width, { doors = {}, all = null, secrets = false, net = 16, edge = false } = {}) {
  const state = l => doors[l.id] ?? (l.door === 2 && !secrets ? (l.ds === 1 && all === null ? 1 : 0) : all ?? l.ds);
  const holds = plan.lines.filter(l => !(l.door && state(l) === 1)), rim = edge ? rimOf(plan.area) : [];
  return new Ground({ lines: [...holds.filter(l => !l.dir).map(l => l.c), ...rim], oneWay: holds.filter(l => l.dir), area: plan.area }, width, { net });
}

/** Middles of the squares that lie wholly on the map. */
export function squares(plan) {
  const [x0, y0, x1, y1] = plan.area, out = [];
  for (let r = Math.ceil(y0); r + 1 <= y1; r++) for (let c = Math.ceil(x0); c + 1 <= x1; c++) out.push([c + 0.5, r + 0.5]);
  return out;
}

/**
 * The parts of the map between which nobody walks, by the squares whose middle has room; the one people play in first.
 * Drawn caves often have two lines, the cave and the rock behind it, and the strip between them is as long as the cave
 * and full of walls: so a part counts by its lamps and by the doors it lies on both sides of, and by its walls only then.
 */
export function parts(plan, g) {
  const left = squares(plan).filter(p => g.room(p) >= g.width / 2), out = [], part = new Int16Array(g.cols * g.rows).fill(-1);
  for (const p of left) {
    if (part[g.node(p)] >= 0) continue;
    const f = g.flood(p), n = out.length;
    for (let k = 0; k < part.length; k++) if (f.dist[k] >= 0 && part[k] < 0) part[k] = n;
    out.push({ squares: [], walls: 0, doors: 0, lamps: 0 });
  }
  for (const p of left) out[part[g.node(p)]].squares.push(p);
  // Whose walls are they: a node or two to either side of each wall's middle.
  for (const l of plan.lines) {
    const [ax, ay, bx, by] = l.c, len = Math.hypot(bx - ax, by - ay), seen = [];
    for (const s of [-1, 1]) {
      const off = 0.3; const x = (ax + bx) / 2 - s * off * (by - ay) / len, y = (ay + by) / 2 + s * off * (bx - ax) / len; const k = x >= 0 && y >= 0 ? g.node([x, y]) : -1; if (k >= 0 && k < part.length && part[k] >= 0) seen.push(part[k]);
    }
    for (const n of new Set(seen)) { out[n].walls++; if (l.door && seen.filter(x => x === n).length > 1) out[n].doors++; }
  }
  for (const [x, y] of plan.lights ?? []) { const k = x >= 0 && y >= 0 && x * g.N < g.cols && y * g.N < g.rows ? g.node([x, y]) : -1; if (part[k] >= 0) out[part[k]].lamps++; }
  const played = p => p.walls + 20 * p.doors + 20 * p.lamps;
  return out.sort((a, b) => played(b) - played(a));
}

const turn = way => { let sum = 0, net = 0; for (let i = 2; i < way.length; i++) { const a = Math.atan2(way[i - 1][1] - way[i - 2][1], way[i - 1][0] - way[i - 2][0]), b = Math.atan2(way[i][1] - way[i - 1][1], way[i][0] - way[i - 1][0]); let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; sum += Math.abs(d); net += d; } return [sum / Math.PI / 2, Math.abs(net) / Math.PI / 2]; };
/** Doors a way goes through. */
export const doorsOn = (plan, way) => plan.lines.filter(l => l.door).map(l => { for (let i = 1; i < way.length; i++) { const [a, b] = [way[i - 1], way[i]], o = (p, q, r) => (p[1] - r[1]) * (q[0] - r[0]) - (p[0] - r[0]) * (q[1] - r[1]), [A, B] = [[l.c[0], l.c[1]], [l.c[2], l.c[3]]];
  if (o(a, b, A) * o(a, b, B) <= 0 && o(A, B, a) * o(A, B, b) <= 0) return { id: l.id, at: i }; } return null; }).filter(Boolean).sort((a, b) => a.at - b.at);

/** Everything about one plan: see README, "How they were ranked". */
export function measure(plan, net = 8, seed = null) {
  const w = widthOf(plan, "medium"), g = groundOf(plan, w, { all: 1, net }), all = parts(plan, g), main = (seed && all.find(p => p.squares.some(s => s[0] === seed[0] && s[1] === seed[1]))) || all[0], rest = all.filter(p => p !== main);
  const total = plan.lines.reduce((s, l) => s + Math.hypot(l.c[2] - l.c[0], l.c[3] - l.c[1]), 0), len = l => Math.hypot(l.c[2] - l.c[0], l.c[3] - l.c[1]);
  const on = v => Math.abs(v - Math.round(v)) < 0.04, straight = l => (on(l.c[0]) && on(l.c[2]) && Math.abs(l.c[0] - l.c[2]) < 0.04) || (on(l.c[1]) && on(l.c[3]) && Math.abs(l.c[1] - l.c[3]) < 0.04);
  const m = { walls: plan.lines.length, doors: plan.lines.filter(l => l.door === 1).length, secret: plan.lines.filter(l => l.door === 2).length, oneWay: plan.lines.filter(l => l.dir).length, size: plan.W * plan.H, levels: plan.levels,
    offGrid: plan.lines.filter(l => !straight(l)).reduce((s, l) => s + len(l), 0) / (total || 1), short: plan.lines.filter(l => len(l) < 0.6).length };
  if (!main || main.squares.length < 12) return { ...m, reach: main?.squares.length ?? 0, walk: 0 };
  // The farthest two: from any square to the farthest, from there to the farthest again, twice.
  let a = main.squares[0], b = a, f = null;
  for (let n = 0; n < 3; n++) { f = g.flood(a); b = main.squares.reduce((x, y) => (at(g, f, y) > at(g, f, x) ? y : x), a); if (n < 2) a = b; }
  const far = g.way(a, b, f), tours = [];
  // The longest detour: neighbours in the air, far apart on foot.
  let detour = { ratio: 1 };
  for (const p of [a, b, ...Array.from({ length: 10 }, (_, i) => main.squares[Math.floor((i + 0.5) * main.squares.length / 10)])]) { const q = g.flood(p); for (const s of main.squares) { const air = Math.hypot(s[0] - p[0], s[1] - p[1]), foot = at(g, q, s); if (air >= 1 && foot < Infinity && foot / air > detour.ratio && foot > 12) detour = { ratio: foot / air, foot, air, a: p, b: s }; } tours.push(q); }
  // What is lost to a wider body, and what a bare line of sight would add.
  // (The most that hangs together, from a few places: one of them may itself be the narrow spot.)
  const share = width => { const h = groundOf(plan, width, { all: 1, net }); let most = 0; for (const p of [a, b, ...[0.2, 0.5, 0.8].map(x => main.squares[Math.floor(x * main.squares.length)])]) { if (most > 0.5) break; const q = h.flood(p); most = Math.max(most, main.squares.filter(s => at(h, q, s) < Infinity).length / main.squares.length); } return most; };
  const own = new Set(main.squares.map(String)), point = groundOf(plan, 0, { all: 1, net }), free = point.flood(a), leak = squares(plan).filter(s => at(point, free, s) < Infinity && !own.has(String(s)) && g.room(s) >= w / 2).length;
  const shut = groundOf(plan, w, { all: 0, net }), sf = shut.flood(a);
  const [turns, wind] = far ? turn(far.way) : [0, 0];
  return { ...m, reach: main.squares.length, walk: far?.high ?? 0, a, b, turns, wind, series: far ? doorsOn(plan, far.way).length : 0, detour, wide: Object.fromEntries([0.4, 0.5, 0.6, 0.8].map(x => [x, +share(x).toFixed(3)])), leak, islands: rest.filter(r => r.squares.length > 5).length,
    shutIn: main.squares.filter(s => at(shut, sf, s) < Infinity).length / main.squares.length, tiny: g.bars.filter(x => !x.along && x.d < 0.05).length };
}
const at = (g, f, p) => g.low(f, p);
