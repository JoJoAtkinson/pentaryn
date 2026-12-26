/** Plays an ask with an engine and holds what it gave to the walls and to the answers. `play` knows no answer, `judge` no engine. */
import { Answers } from "./answer.mjs";
import { widthOf } from "./measure.mjs";
import { stands, view } from "./asks.mjs";
import { gapOf, long, meet } from "./solve.mjs";

/** How much longer than the shortest a way may be, as in the extreme set: one down the middle of crooked halls is longer. The ratio is always reported. */
export const OVER = 1.6;
/** An engine's limit may be off by one of its tiny squares (16 to a square). */
const SLACK = 1 / 16 + 0.01;

const along = (way, d) => { for (let i = 1; i < way.length; i++) { const l = Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]); if (l >= d) return way[i - 1].map((v, k) => v + (way[i][k] - v) * d / (l || 1)); d -= l; } return way.at(-1); };

/** [{ goal, from: { id: at }, out, sheetMs, planMs }], one entry an order; pixels. */
export async function play(engine, plan, a) {
  const { map, ask } = view(plan, a), room = widthOf(plan, a.size) / 2 * plan.grid, squares = a.size === "large" ? 2 : 1, orders = [];
  const order = async (from, goal) => {
    const t0 = performance.now(), sheet = await engine.sheet(map), t1 = performance.now();
    const out = await engine.plan(sheet, { heroes: Object.entries(from).map(([id, at]) => ({ id, at, room, squares, size: a.size })), goal });
    orders.push({ goal, from, out, sheetMs: t1 - t0, planMs: performance.now() - t1 });
    return out;
  };
  const from = Object.fromEntries(ask.heroes.map(h => [h.id, h.at])), first = await order(from, ask.goal);
  if (ask.then) await order(Object.fromEntries(Object.entries(from).map(([id, at]) => [id, first[id]?.way?.length > 1 ? along(first[id].way, long(first[id].way) * ask.then.share) : at])), ask.then.goal);
  return orders;
}

/** Where a body stands in front of a door: a little off its middle, one point on either side, the nearest with room for it. */
function before({ c: [ax, ay, bx, by] }, plan, g) {
  const L = Math.hypot(bx - ax, by - ay) || 1, at = d => [(ax + bx) / 2 - d * (by - ay) / L, (ay + by) / 2 + d * (bx - ax) / L], on = ([x, y]) => x > 0 && y > 0 && x < plan.W && y < plan.H;
  return [1, -1].map(s => [0.1, 0.2, 0.4, 0.6].map(d => at(s * (g.width / 2 + d))).find(p => on(p) && g.room(p) >= g.width / 2)).filter(Boolean);
}

/** { wrong: [text], ratio, unsure: [text] }: `ratio` the worst way's length over the shortest there is; `unsure`: which way it read a gap. */
export function judge(plan, a, orders) {
  const G = plan.grid, sq = p => p.map(v => v / G), A = new Answers(plan, a.doors, a.size), holds = stands(plan, a), width = widthOf(plan, a.size), wide = a.size === "large" ? 2 : 1;
  const closed = plan.lines.filter(l => holds(l)), wrong = [], unsure = [], round = v => v.toFixed(1);
  let ratio = 0;
  for (const [n, { goal: g, from, out }] of orders.entries()) {
    const goal = sq(g), ids = Object.keys(from), near = A.rests(goal, ids.length).at(-1)?.far ?? 0, held = [];
    // Who has nowhere to go stays where he is, and that square is taken.
    for (const id of ids) if (out?.[id]?.none) held.push({ id, p: sq(from[id]) });
    /** Wherever he ends, by the goal, at a door or below a ledge: loosely, not on top of anybody (the circles are 0.7 of a token). */
    const own = (id, rest) => { const over = held.find(h => Math.hypot(h.p[0] - rest[0], h.p[1] - rest[1]) < wide * 0.7 - 0.1); if (over) say(id, `and ${over.id} rest on one square (${Math.hypot(over.p[0] - rest[0], over.p[1] - rest[1]).toFixed(2)} apart)`); held.push({ id, p: rest }); };
    // The places before the shut doors, each with the squares round it and who stopped there.
    let fronts = null;
    const doorsteps = () => (fronts ??= closed.filter(l => l.door === 1).flatMap(l => before(l, plan, A.ground("lax"))).map(p => ({ p, room: A.rests(p, ids.length), stopped: [] })));
    const say = (id, text) => wrong.push(`${orders.length > 1 ? `order ${n + 1}, ` : ""}${id}: ${text}`);
    for (const id of ids) {
      const at = sq(from[id]), r = out?.[id], hero = a.heroes.find(h => h.id === id);
      // Where the second order finds him is a place of the engine's choosing, so that answer is worked out now.
      const known = n === 0, reach = known ? hero.reach : A.reach(at, goal);
      if (!r || (!r.none && !r.way?.length)) { say(id, "no answer"); continue; }
      if (r.none) {
        if (reach === "yes") say(id, `said no route ("${r.why}"), there is one of ${round(known ? hero.far[1] : A.low(at, goal))} squares`);
        else if (reach === "unsure") unsure.push(`${id} was told there is no route`);
        else if (a.door && !/door/i.test(r.why ?? "")) say(id, `a shut door is in the way, was told "${r.why}"`);
        if (a.secret && /door|secret/i.test(r.why ?? "")) say(id, `was told of a door he has not found: "${r.why}"`);
        continue;
      }
      const way = r.way.map(sq), rest = way.at(-1);
      if (way.some(p => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) { say(id, "a way with holes in it"); continue; }
      if (Math.hypot(way[0][0] - at[0], way[0][1] - at[1]) > 0.05) say(id, "the way does not begin where he stands");
      let bad = null, tight = null;
      for (let i = 1; i < way.length && !bad; i++) {
        const s = [...way[i - 1], ...way[i]], [x0, x1, y0, y1] = [Math.min(s[0], s[2]) - 1, Math.max(s[0], s[2]) + 1, Math.min(s[1], s[3]) - 1, Math.max(s[1], s[3]) + 1];
        for (const l of closed) {
          const c = l.c;
          if (Math.max(c[0], c[2]) < x0 || Math.min(c[0], c[2]) > x1 || Math.max(c[1], c[3]) < y0 || Math.min(c[1], c[3]) > y1) continue;
          if (l.dir) { const o = (c[1] - s[1]) * (c[2] - s[0]) - (c[0] - s[0]) * (c[3] - s[1]); if (o && (o < 0 ? 1 : 2) !== l.dir && meet(...s, ...c)) bad = { l, p: way[i] }; continue; }
          const d = gapOf(s, c).d;
          if (d === 0) { bad = { l, p: way[i] }; break; }
          // (Where a square is 25 ft a tiny square is wider than half a body: never forgive more than that half's half.)
          if (d < width / 2 - Math.min(SLACK, width / 4) && (!tight || d < tight.d)) tight = { d, p: way[i] };
        }
      }
      if (bad) { say(id, `through ${bad.l.dir ? "a one-way wall, against it," : bad.l.door === 2 ? "a secret door nobody has found" : bad.l.door ? "a shut door" : "a wall"} near ${bad.p.map(round)}`); continue; }
      if (tight) say(id, `${(tight.d * plan.dist).toFixed(2)} ft from a wall at ${tight.p.map(round)}, a ${a.size} body needs ${(width / 2 * plan.dist).toFixed(2)}`);
      if (reach === "no" && a.door) {
        // Before a door he can walk up to; how near is asked when all have stopped, below.
        const g = A.ground("lax"), here = A.from(at, "lax"), best = doorsteps().map(f => ({ f, far: g.low(here, f.p) < Infinity ? g.low(A.to(f.p, "lax"), rest) : Infinity })).reduce((x, y) => (y.far < x.far ? y : x), { far: Infinity });
        if (best.far < Infinity) best.f.stopped.push({ id, far: best.far }); else say(id, "a shut door is in the way, he does not stop before one he can walk up to");
        own(id, rest);
        continue;
      }
      // From the goal on to his square, as the walkers go; one who cannot reach the goal itself may rest by it, below a ledge.
      const left = A.ground("lax").low(A.from(goal, "lax"), rest);
      if (reach === "no" && left <= near + 1.5 && A.low(at, rest) < Infinity) { unsure.push(`${id} rests by the goal, which he cannot reach`); own(id, rest); continue; }
      if (reach === "no") { say(id, "a way where there is none for his body"); continue; }
      if (reach === "unsure") unsure.push(`${id} went through`);
      const most = reach === "unsure" ? A.widest(at, goal) : A.way(at, goal);
      if (left > near + 1.5) { say(id, `rests ${round(left)} squares from the goal`); continue; }
      const went = long(way), best = Math.max(1, (most ? long(most) : 0) + left);
      // A step or two proves nothing: only over some distance is a way called long.
      if (went > 5) ratio = Math.max(ratio, went / best);
      if (went > best * OVER + 2) say(id, `${round(went)} squares, ${(went / best).toFixed(2)} times the shortest`);
      // (Shorter than the shortest: through something this judge did not see.)
      if (reach === "yes" && !plan.lines.some(l => l.dir) && went + left < Math.max(0, A.low(at, goal, "lax") / 1.0276 - 0.6)) say(id, `${round(went)} squares, shorter than the shortest there is`);
      own(id, rest);
    }
    // The first right at the door; each next one round about where there is room, or in the line, a square behind the one before him.
    for (const { room, stopped } of fronts ?? []) stopped.sort((x, y) => x.far - y.far).forEach(({ id, far }, k) => {
      const most = k ? Math.max(room[k]?.far ?? 0, stopped[k - 1].far + 1.42 * wide) + 0.6 : 1.5;
      if (far > most) say(id, `a shut door is in the way, he stops ${round(far)} squares from it, there is room at ${round(most)}`);
    });
  }
  return { wrong, ratio, unsure };
}
