/**
 * Every scenario one step smaller than a keyed one, the biggest cuts first: fewer events and tokens, then less map
 * (bands of rows and columns nobody stands in), then fewer rocks, lines and difficult squares. The key answers any map,
 * so a cut scenario is judged like the one it came from.
 */
import { Grid } from "./grid.mjs";

const copy = s => structuredClone(s);
/** The rows or columns the scenario speaks of: tokens' squares and every destination. */
function held(s, axis) {
  const out = new Set();
  for (const t of s.world.add) for (let k = 0; k < (t.size ?? 1); k++) out.add(t.at[axis] + k);
  for (const x of s.steps) if (Array.isArray(x.to)) out.add(x.to[axis]);
  return out;
}

/** The map without rows (axis 0) or columns (axis 1) `from` .. `from + n - 1`, everybody moved up. */
function cut(s, axis, from, n) {
  const g = Grid.parse(s.map.art), out = new Grid(g.H - (axis ? 0 : n), g.W - (axis ? n : 0)), next = copy(s);
  for (let r = 0; r < out.H; r++) for (let c = 0; c < out.W; c++) {
    const a = out.i(r, c), b = g.i(axis || r < from ? r : r + n, axis && c >= from ? c + n : c);
    for (const k of ["rock", "rough", "east", "south"]) out[k][a] = g[k][b];
  }
  const move = p => { if (p[axis] >= from + n) p[axis] -= n; };
  for (const t of next.world.add) move(t.at);
  for (const x of next.steps) if (Array.isArray(x.to)) move(x.to);
  next.map = { art: out.art() };
  dropDoors(next, out);
  return next;
}
/** A door step whose door is gone goes with it (doors are named in reading order). */
function dropDoors(s, grid) { const names = new Set(grid.doors().map(d => d.name)); s.steps = s.steps.filter(x => x.do !== "door" || names.has(x.door)); }

function without(s, names) {
  const next = copy(s), gone = new Set(names);
  next.world.add = next.world.add.filter(t => !gone.has(t.name));
  for (const x of next.steps) for (const k of ["with", "tokens"]) if (x[k]) x[k] = x[k].filter(n => !gone.has(n));
  return next;
}

/** Halves, quarters, ... ones of a list. */
function* chunks(list) {
  for (let n = Math.ceil(list.length / 2); n >= 1; n = n === 1 ? 0 : Math.ceil(n / 2)) for (let i = 0; i < list.length; i += n) yield list.slice(i, i + n);
}

export function* smallerKeyed(s) {
  const main = s.steps.find(x => ["drag", "party", "api", "go"].includes(x.do));
  for (let i = 0; i < s.steps.length; i++) if (s.steps[i] !== main && s.steps[i].do !== "control") yield { ...copy(s), steps: copy(s.steps).toSpliced(i, 1) };
  // Hero 1 is the player's character: the one who leads Move party here.
  const lead = main.token ?? "Hero 1";
  for (const names of chunks(s.world.add.map(t => t.name).filter(n => n !== lead))) yield without(s, names);
  const g = Grid.parse(s.map.art);
  for (const axis of [0, 1]) {
    const size = axis ? g.W : g.H, used = held(s, axis);
    for (let n = Math.floor(size / 2); n >= 1; n = Math.floor(n / 2)) for (let from = 0; from + n <= size; from += n) if (![...Array(n).keys()].some(k => used.has(from + k))) yield cut(s, axis, from, n);
  }
  for (const k of ["rock", "rough", "east", "south"]) {
    const set = [...g[k].keys()].filter(i => g[k][i]);
    for (const some of chunks(set)) {
      if (some.length > 1 && set.length > 400 && some.length < set.length / 64) break;
      const out = Grid.parse(s.map.art), next = copy(s);
      for (const i of some) out[k][i] = 0;
      next.map = { art: out.art() };
      dropDoors(next, out);
      yield next;
    }
  }
  if (s.jitter) yield { ...copy(s), jitter: 0 };
  if (s.latency !== 20) yield { ...copy(s), latency: 20 };
  for (const t of s.world.add) if (t.size > 1) yield { ...copy(s), world: { ...copy(s.world), add: s.world.add.map(x => (x.name === t.name ? { ...x, size: 1 } : x)) } };
}
