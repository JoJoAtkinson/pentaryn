/**
 * What is asked of each maze, with the key's answer: `asksOf(map)`.
 *
 *   one        one hero from the start to the goal
 *   four, eight   a party from the start room
 *   scattered  eight heroes, each in another part of the maze with a way of his own, all to the one goal
 *   again      a party of four; halfway a second order sends them somewhere else in the maze
 *   door       a party of four; on their way the door ahead of them shuts
 *   sealed     the same maze shut at one spot: one hero, and there is no route
 *   crack      one hero; a crack a foot wide in one wall, where whoever could squeeze through would save the most
 *
 * An ask: { id, heroes: [{ id, at, far: [least, most] }], goal, sealed, crack, then }. Places and lengths in pixels. `far`:
 * the shortest way's length lies between these two (key.mjs), both Infinity where there is no way. `then` is what
 * happens halfway: { share, goal } a second order once everybody has walked that share of his way, or { share, shut: true }.
 * Where he then is depends on the way the engine chose, so the answer from there is asked of the key: `answers.from(...)`.
 */
import { Key, INNER } from "./key.mjs";
import { GRID, cracked, dice, lengthOf } from "./walls.mjs";

/** Half of the narrowest gap a Medium body fits through (1.5 ft), in pixels. */
export const MEDIUM = 15;
export const NAMES = ["one", "four", "eight", "scattered", "again", "door", "sealed", "crack"];

/** The key for a map, its state (which openings are shut) and goal; each worked out once. */
export class Answers {
  #keys = new Map(); #fields = new Map();
  constructor(map, room = MEDIUM) { this.map = map; this.room = room; }
  walls({ door = false, seal = false, crack = null } = {}) { return [...cracked(this.map.walls, crack), ...(door ? [this.map.door] : []), ...(seal ? [this.map.seal] : [])]; }
  field(goal, state = {}, inner = false, room = this.room) {
    const k = `${!!state.door}${!!state.seal}${state.crack?.wall}${inner}${room}`, f = `${k}${goal}`;
    if (!this.#keys.has(k)) this.#keys.set(k, new Key(this.walls(state), room * (inner ? INNER : 1), [this.map.width, this.map.height]));
    if (!this.#fields.has(f)) this.#fields.set(f, this.#keys.get(k).from(goal));
    return this.#fields.get(f);
  }
  /** [least, most] of the shortest way from a point to a goal. */
  far(p, goal, state) { return [this.field(goal, state, true).at(p).far, this.field(goal, state).at(p).far]; }
  way(p, goal, state) { return this.field(goal, state).way(p); }
  /** The place right before the shut door, on the side one gets to from `p`; null if he gets to neither. */
  front(p, state) {
    const [ax, ay, bx, by] = this.map.door, l = Math.hypot(bx - ax, by - ay), u = [(bx - ax) / l, (by - ay) / l];
    for (let d = this.room + 0.01; d < this.room + GRID; d += 4) for (const t of [0.5, 0.4, 0.6, 0.3, 0.7]) for (const s of [1, -1]) {
      const from = [ax + t * l * u[0], ay + t * l * u[1]], on = k => [from[0] - s * k * u[1], from[1] + s * k * u[0]], at = on(d), { index } = this.field(this.map.goal, state).key;
      if (index.clear(...at, ...at, this.room) && index.clear(...on(0.5), ...at, 0) && this.field(at, state).at(p).far < Infinity) return at;
    }
    return null;
  }
}

/** The free middles of squares round a point, nearest by walking first: [{ at, far }]. */
export function rests(field, count, reach = 6) {
  const { gx, gy } = field, out = [], i0 = Math.floor(gx / GRID), j0 = Math.floor(gy / GRID);
  for (let i = i0 - reach; i <= i0 + reach; i++) for (let j = j0 - reach; j <= j0 + reach; j++) {
    const at = [(i + 0.5) * GRID, (j + 0.5) * GRID], { far } = i < 0 || j < 0 ? { far: Infinity } : field.at(at);
    if (far < Infinity) out.push({ at, far });
  }
  return out.toSorted((a, b) => a.far - b.far).slice(0, count);
}

/** How much of a token's width its circle has (the module's setting, as it comes). */
export const CIRCLE = 0.7;
/** Are two who rest here and there in each other's circles? `spare`: pixels let pass. */
export const sharing = (a, b, spare = 0) => Math.hypot(a[0] - b[0], a[1] - b[1]) < CIRCLE * GRID - spare;

/** The places in a square, its middle first and then ever farther from it. */
const PLACES = Array.from({ length: 225 }, (_, i) => [((i % 15) - 7) * GRID / 16, (Math.floor(i / 15) - 7) * GRID / 16]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
/**
 * Where a party comes to rest round a point, nearest by walking first: [{ at, far }]. A hall half a square wide seldom
 * runs through the middle of a square: one rests in a square as near its middle as there is room. No two of them are
 * in each other's circles (`sharing`). `taken`: where others rest already.
 */
export function settled(field, count, taken = []) {
  const { gx, gy, key: { room, index } } = field, { W, H } = index, i0 = Math.floor(gx / GRID), j0 = Math.floor(gy / GRID);
  for (let reach = 2; ; reach *= 2) {
    const all = [], out = [];
    for (let i = Math.max(0, i0 - reach); i <= Math.min(W, i0 + reach); i++) for (let j = Math.max(0, j0 - reach); j <= Math.min(H, j0 + reach); j++) for (const [u, v] of PLACES) {
      const at = [(i + 0.5) * GRID + u, (j + 0.5) * GRID + v];
      if (!index.clear(...at, ...at, room)) continue;
      const { far } = field.at(at);
      if (far < Infinity) { all.push({ at, far }); break; }
    }
    for (const s of all.sort((a, b) => a.far - b.far)) if (out.length < count && !out.some(o => sharing(o.at, s.at)) && !taken.some(p => sharing(p, s.at))) out.push(s);
    // What lies outside the box is farther off than this.
    if ((out.length === count && out.at(-1).far <= reach * GRID) || reach > Math.max(W, H)) return out;
  }
}

/**
 * `n` places far from each other in the maze's own sense: each hero's way joins the ways of those before him as late as
 * can be. The first is the farthest place there is. { at, own }: how far he walks before he is on anybody else's way.
 */
export function scatter(map, field, n) {
  const { key } = field, spots = [], step = Math.max(1, Math.round(Math.sqrt((map.width * map.height) / GRID / GRID / 6000)));
  for (let x = GRID / 2; x < map.width; x += step * GRID) for (let y = GRID / 2; y < map.height; y += step * GRID) {
    // Room to stand, and not outside the maze.
    if (key.index.room(x, y) < key.room + 2) continue;
    const { far, via } = field.at([x, y]);
    if (far < Infinity) spots.push({ at: [x, y], far, via });
  }
  const used = new Uint8Array(key.n), out = [], own = s => { let i = s.via; while (i >= 0 && !used[i]) i = field.back[i]; return s.far - (i >= 0 ? field.far[i] : 0); };
  // Apart as the crow flies too, as far as the maze has room for it. Where it has a whole way for each (`ways`), a whole way.
  for (let apart = Math.max(map.width, map.height) / 6; out.length < n;) {
    let best = null;
    for (const s of spots) {
      if (out.some(o => Math.hypot(o.at[0] - s.at[0], o.at[1] - s.at[1]) < apart)) continue;
      const o = own(s), whole = map.about.ways >= n && o === s.far;
      if (!best || (whole && !best.whole) || (whole === best.whole && o > best.own)) best = { ...s, own: o, whole };
    }
    if (!best || (map.about.ways >= n && !best.whole && apart >= GRID)) { apart /= 2; if (apart < GRID / 2) throw new Error("nowhere to stand"); continue; }
    out.push(best);
    for (let i = best.via; i >= 0; i = field.back[i]) used[i] = 1;
  }
  return out;
}

/** How wide the crack is, in pixels: a foot, half a foot under what a Medium needs. */
const CRACK = 20;
/**
 * The crack that would save the most: { wall, parts }, the wall's number and what is left of it on either side. Of 400
 * walls all over the maze, the one with the longest walk from its one side round to its other.
 */
export function crackOf(map, answers) {
  const { walls, start, goal } = map, from = answers.field(start), to = answers.field(goal), step = Math.max(1, Math.floor(walls.length / 400));
  let best = null;
  for (let wall = 0; wall < walls.length; wall += step) {
    const [ax, ay, bx, by] = walls[wall], l = Math.hypot(bx - ax, by - ay), u = [(bx - ax) / l, (by - ay) / l], m = [(ax + bx) / 2, (ay + by) / 2];
    if (l < CRACK + 4) continue;
    const [p, q] = [20, -20].map(s => [m[0] - s * u[1], m[1] + s * u[0]]), way = Math.min(from.at(p).far + to.at(q).far, from.at(q).far + to.at(p).far);
    if (!best || way < best.way) best = { way, wall, parts: [[ax, ay, ...m.map((v, i) => Math.round(v - (u[i] * CRACK) / 2))], [...m.map((v, i) => Math.round(v + (u[i] * CRACK) / 2)), bx, by]] };
  }
  return { wall: best.wall, parts: best.parts };
}

export function asksOf(map, answers = new Answers(map), names = NAMES) {
  const { goal, start } = map, field = answers.field(goal), rand = dice(map.seed * 977 + map.difficulty);
  const hero = (at, i, state, to = goal) => ({ id: `Hero ${i + 1}`, at, far: answers.far(at, to, state) });
  const room = names.some(n => n !== "scattered") ? rests(answers.field(start), 8) : [], party = n => room.slice(0, n).map((r, i) => hero(r.at, i));
  const ask = {
    one: () => ({ heroes: [hero(start, 0)] }),
    four: () => ({ heroes: party(4) }),
    eight: () => ({ heroes: party(8) }),
    scattered: () => ({ heroes: scatter(map, field, 8).map((s, i) => ({ ...hero(s.at, i), own: s.own })) }),
    // Somewhere the way to the goal does not lead: as far off it as one of the scattered stands.
    again: () => ({ heroes: party(4), then: { share: 0.5, goal: rand.pick(scatter(map, field, 5).slice(1)).at } }),
    door: () => ({ heroes: party(4), then: { share: 0.4, shut: true } }),
    sealed: () => ({ heroes: [hero(start, 0, { seal: true })], sealed: true }),
    crack: () => { const crack = crackOf(map, answers); return { heroes: [hero(start, 0, { crack })], crack }; },
  };
  return names.map(id => ({ id, goal, ...ask[id]() }));
}

/** One line a person can read. */
export function told(ask) {
  const l = ask.heroes.map(h => h.far[1]), sq = v => (v / GRID).toFixed(1);
  if (l.every(v => v === Infinity)) return "no route";
  const gap = Math.max(...ask.heroes.map(h => (h.far[1] - h.far[0]) / h.far[1]));
  return `${sq(Math.min(...l))}${l.length > 1 ? ` to ${sq(Math.max(...l))}` : ""} squares, at most ${(100 * gap).toFixed(2)} % too long`;
}
export { lengthOf };
