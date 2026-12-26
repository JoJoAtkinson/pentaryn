/** The answers' own ways standing in for an engine, to try the runner and the judge (interface: ../../extreme/engines/own.mjs). */
import { Answers } from "../answer.mjs";
import { gapOf } from "../solve.mjs";
const lines = map => map.walls.map((w, i) => ({ id: w.id ?? String(i), c: w.c.map(v => v / map.grid), door: w.door, ds: w.ds, dir: w.dir ?? 0 }));
/** The last point on the way from p to q that p can walk straight to. */
const stand = (A, p, q) => { let last = null; for (let i = 0; i <= 200; i++) { const x = p.map((v, k) => v + (q[k] - v) * i / 200); if (A.low(p, x) === Infinity || i && !A.ground().straight(p, x)) break; last = x; } return last; };
export default {
  name: "own",
  sheet: map => ({ map, plan: { dist: map.feet, area: [0, 0, map.width / map.grid, map.height / map.grid], lines: lines(map) } }),
  plan({ map, plan }, { heroes, goal }) {
    // (Beside one-way walls the net's way may be drawn nearer to a wall than it is: a finer one there.)
    const net = plan.lines.some(l => l.dir) || plan.dist > 5 ? 32 : 16, shut = plan.lines.filter(l => l.door === 1 && l.ds !== 1);
    const G = map.grid, state = d => plan.lines.filter(l => l.door === d && (d === 1) === (l.ds !== 1)).map(l => l.id), A = new Answers(plan, { shut: state(1), open: state(2) }, heroes[0].size, net), to = goal.map(v => v / G), out = {};
    // (Large ones walk alone here: one square is enough to keep apart.)
    const spots = A.rests(to, heroes.length), taken = [], ajar = new Answers(plan, { open: state(2) }, heroes[0].size, net), px = w => w.map(p => p.map(v => v * G));
    for (const h of heroes) {
      const at = h.at.map(v => v / G), way = A.way(at, to), spot = spots[0];
      if (!way) {
        // Up to the shut door on the way there would be, each to a square of his own before it; a word about it where that cannot be had.
        const open = ajar.low(at, to) < Infinity ? ajar.way(at, to) : null, k = open ? open.findIndex((_, i) => i && shut.some(d => gapOf([...open[i - 1], ...open[i]], d.c).d === 0)) : -1, step = k > 0 && stand(A, open[k - 1], open[k]);
        const place = step && A.rests(step, heroes.length + taken.length).find(s => A.low(at, s.at) < Infinity && !taken.some(t => Math.abs(t[0] - s.at[0]) < 1 && Math.abs(t[1] - s.at[1]) < 1));
        if (place) taken.push(place.at);
        out[h.id] = place ? { way: px(A.way(at, place.at)), stopped: "door" } : { none: true, why: open ? "A door is shut" : "No route there" };
        continue;
      }
      spots.shift();
      const last = A.ground().way(to, spot.at).way, whole = [...way, ...last.slice(1)];
      out[h.id] = { way: px(whole) };
    }
    return out;
  },
};
