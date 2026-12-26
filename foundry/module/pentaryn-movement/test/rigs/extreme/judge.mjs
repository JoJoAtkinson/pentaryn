/** Plays the asks with an engine, and holds what it gave to the key. Neither knows of the other: `play` needs no key, `judge` no engine. */
import { settled, sharing } from "./asks.mjs";
import { GRID, Index, along, between, cracked, lengthOf } from "./walls.mjs";

/** Feet to a pixel. A gap a hand (4 inches) narrower than the body needs is refused; what lies between, the plan leaves open. */
const FEET = 5 / GRID, HAND = 1 / 3 / FEET;
/**
 * How near to ONE wall a body may come, with room on his other side. An engine that measures at the middles of tiny
 * squares, 16 to a square, may find the middle of a passage half of one off, and a straight line over such squares passes
 * up to half a diagonal beside their middles. How wide the gap is, is asked apart from this (`narrowest`).
 */
const TINY = GRID / 16, beside = room => Math.max(1, room - TINY / 2 - TINY * Math.SQRT1_2);
/** How much longer than the shortest a way may be (the new engine needs 1.07 at most), and by how much whatever its length, in pixels. The ratio is always reported. */
export const OVER = 1.15, SPARE = GRID;

/** The map as an engine gets it. */
export const view = (map, { door = false, seal = false, crack = null } = {}) => ({ grid: GRID, width: map.width, height: map.height,
  walls: [...cracked(map.walls, crack), ...(seal ? [map.seal] : [])].map(c => ({ c, door: 0, ds: 0 })).concat({ c: map.door, door: 1, ds: door ? 0 : 1 }) });

/** One ask, played: [{ state, goal, from: { id: at }, out, sheetMs, planMs }], one entry an order. */
export async function play(engine, map, ask, room) {
  const orders = [];
  const order = async (state, from, goal) => {
    const v = view(map, state), t0 = performance.now(), sheet = await engine.sheet(v), t1 = performance.now();
    const out = await engine.plan(sheet, { heroes: Object.entries(from).map(([id, at]) => ({ id, at, room })), goal });
    orders.push({ state, goal, from, out, sheetMs: t1 - t0, planMs: performance.now() - t1 });
    return out;
  };
  const from = Object.fromEntries(ask.heroes.map(h => [h.id, h.at])), first = await order({ seal: !!ask.sealed, ...(ask.crack ? { crack: ask.crack } : {}) }, from, ask.goal);
  if (ask.then) {
    const now = Object.fromEntries(Object.entries(from).map(([id, at]) => { const way = first[id]?.way; return [id, way?.length > 1 ? along(way, lengthOf(way) * ask.then.share).at : at]; }));
    await order({ door: !!ask.then.shut }, now, ask.then.goal ?? ask.goal);
  }
  return orders;
}

/**
 * What there is to say of it: { wrong, notes, key, ratio }.
 *   wrong   [text] what breaks a rule
 *   notes   [text] what the plan leaves open: a gap less than a hand too narrow, walked through
 *   key     [text] where the engine's own way shows that the KEY is wrong; never the engine's fault
 *   ratio   the worst way's length over the shortest there is
 *
 * A shut door in the way is a goal like any other: the place right before it. Up to it, nobody back and forth, each on a
 * place of his own, as near it on foot as the free ones are. Heroes rest loosely (the design, "Loose resting and
 * push-apart", 2026-12-24): no squares, but nobody in another's circle, 70 % of a token wide, where he had room to be clear of it.
 */
export function judge(map, answers, orders, { over = OVER } = {}) {
  const wrong = [], notes = [], blame = [], room = answers.room, sq = v => (v / GRID).toFixed(1), feet = v => (v * FEET).toFixed(2), least = beside(room);
  let ratio = 0;
  orders.forEach(({ state, goal, from, out }, turn) => {
    const index = new Index(answers.walls(state), GRID, [map.width, map.height]), ids = Object.keys(from), groups = new Map();
    const line = (id, text) => `${orders.length > 1 ? `order ${turn + 1}, ` : ""}${id}: ${text}`, say = (id, text) => wrong.push(line(id, text));
    for (const id of ids) {
      const stands = standing(index, from[id], room), blocked = answers.field(goal, state).at(stands).far === Infinity, door = blocked && !!state.door && answers.field(goal).at(stands).far < Infinity;
      const to = door ? answers.front(stands, state) : goal;
      if (!to) { blame.push(line(id, "the key finds no place before the shut door")); continue; }
      const field = answers.field(to, state), { far } = field.at(stands), g = groups.get(field) ?? { count: 0, rested: [], what: door ? "the shut door" : "the goal" };
      groups.set(field, g); g.count++;
      let r = out?.[id];
      if (!r || (!r.none && !r.way?.length)) { say(id, "no answer"); continue; }
      if (r.none) {
        if (!door) { if (far < Infinity) say(id, `said no route ("${r.why}"), there is one of ${sq(far)} squares`); continue; }
        if (!/door/i.test(r.why ?? "")) say(id, `a shut door is in the way, said "${r.why}"`);
        // He stays where he is: right only if that is before the door.
        r = { way: [from[id]] };
      }
      const { way } = r, rest = way.at(-1), long = lengthOf(way);
      if (way.some(p => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) { say(id, "a way with holes in it"); continue; }
      // A way from somewhere else is wrong, and its length says nothing: of him or of the key.
      const astray = Math.hypot(way[0][0] - from[id][0], way[0][1] - from[id][1]) > 2;
      if (astray) say(id, "the way does not begin where he stands");
      let i = 1;
      while (i < way.length && index.clear(...way[i - 1], ...way[i], 0)) i++;
      if (i < way.length) { say(id, `through a wall near ${way[i].map(sq)} (square)`); if (far === Infinity) say(id, "a way that is not there"); continue; }
      const gap = narrowest(index, way, 2 * room), left = field.at(standing(index, rest, room)).far;
      if (gap.l < 2 * room - HAND) { say(id, `through a gap of ${feet(gap.l)} ft at ${gap.at.map(sq)}, he needs ${feet(2 * room)}`); continue; }
      const tight = way.findIndex((p, k) => k && !index.clear(...way[k - 1], ...p, least));
      if (tight > 0) { say(id, `nearer than ${feet(least)} ft to a wall at ${way[tight].map(sq)}, he needs ${feet(room)}`); continue; }
      const squeezed = gap.l < 2 * room - 0.01;
      if (squeezed) notes.push(line(id, `through a gap of ${feet(gap.l)} ft at ${gap.at.map(sq)}, less than a hand under his ${feet(2 * room)}`));
      if (far === Infinity) {
        if (left === Infinity) { say(id, "a way that is not there"); continue; }
        // He got there with room all the way. In a gap a trifle narrow either answer is right; else it is the key that errs.
        if (!squeezed && !astray) { blame.push(line(id, "the key says there is no way, and here is one")); continue; }
      }
      g.rested.push({ id, left, rest, field });
      if (far === Infinity || left === Infinity || astray) continue;
      // By the goal and on to his square: the shortest way to where he rests is no longer than that.
      const best = Math.max(GRID, far + left), times = long / best;
      // A step or two proves nothing: only over some distance is a way called long.
      if (long > GRID * 5) ratio = Math.max(ratio, times);
      if (long > best * over + SPARE) say(id, `${sq(long)} squares, ${times.toFixed(2)} times the shortest`);
      // Nor can it be shorter than the shortest for a body as much smaller as is let pass above.
      if (long < 0.9 * (answers.field(to, state, true).at(stands).far - left)) {
        const none = answers.field(to, state, true, squeezed ? gap.l / 2 : least).at(stands).far - left, text = `${sq(long)} squares, and the shortest is ${sq(far - left)}`;
        if (long < none - 1) blame.push(line(id, text)); else notes.push(line(id, text));
      }
    }
    const all = [...groups.values()].flatMap(g => g.rested), alone = r => !settled(r.field, 1, all.filter(o => o !== r).map(o => o.rest)).length;
    // (Places are written in whole pixels, and the module lets circles be a fiftieth of a square into each other.)
    all.forEach((b, i) => { for (const a of all.slice(0, i)) if (sharing(a.rest, b.rest, 4) && ![a, b].some(alone)) say(b.id, `rests in ${a.id}'s circle, and there was room beside`); });
    // The nearest of those who rest has the nearest free square, the next the next: a square and a half to spare each.
    for (const [field, { count, rested, what }] of groups) {
      const near = rested.length ? settled(field, count) : [];
      rested.sort((a, b) => a.left - b.left).forEach(({ id, left }, k) => { const free = near[Math.min(k, near.length - 1)]?.far ?? 0; if (left > free + 1.5 * GRID) say(id, `rests ${sq(left)} squares from ${what}, there was room at ${sq(free)}`); });
    }
  });
  return { wrong, notes, key: blame, ratio };
}

/** The narrowest gap between two walls that a way goes through, if under `most`: { l, at }. Whoever is on the line across it is no farther from a wall than half of it. */
function narrowest(index, way, most) {
  let best = { l: Infinity, at: null };
  for (let i = Math.min(1, way.length - 1); i < way.length; i++) {
    const step = [...way[Math.max(0, i - 1)], ...way[i]], near = index.near(...step, most);
    for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) {
      const { l, c } = between(near[a], near[b]);
      if (l > 1e-6 && l < Math.min(most, best.l) && between(step, c).l < 1e-6) best = { l, at: c.slice(0, 2) };
    }
  }
  return best;
}

/** The key takes a body's room exactly; whoever stands a hair nearer to a wall than that is asked from a hair farther off. */
function standing(index, p, room) {
  if (index.clear(...p, ...p, room)) return p;
  for (const r of [0.5, 1, 2, 4, 8]) for (let a = 0; a < 16; a++) { const q = [p[0] + r * Math.cos((a * Math.PI) / 8), p[1] + r * Math.sin((a * Math.PI) / 8)]; if (index.clear(...p, ...q, 0) && index.clear(...q, ...q, room)) return q; }
  return p;
}
