/** The stand-in with one fault, BROKEN=<which>, to see that the judge and the runner notice each. */
import { along, lengthOf } from "../walls.mjs";
import own from "./own.mjs";

/** The way up to the last spot within 2.5 squares of its end as the crow flies and more than 15 squares of walking from it; where there is none, half of it. */
function beside(way) {
  const end = way.at(-1);
  let far = 0;
  for (let i = way.length - 1; i > 0; i--) {
    const [ax, ay] = way[i], [bx, by] = way[i - 1], l = Math.hypot(bx - ax, by - ay);
    for (let s = 0; s < l; s += 10) { const p = [ax + (s / l) * (bx - ax), ay + (s / l) * (by - ay)]; if (far + s > 1500 && Math.hypot(p[0] - end[0], p[1] - end[1]) < 250) return [...way.slice(0, i), p]; }
    far += l;
  }
  return way.slice(0, Math.max(1, way.length >> 1));
}
const tenth = way => along(way, lengthOf(way) / 10).done;
const each = (out, change) => Object.fromEntries(Object.entries(out).map(([id, r], i) => [id, change(r, i, id)]));
export const FAULTS = {
  wall: { finds: /wall/, plan: (s, o) => each(own.plan(s, o), (r, i) => (r.way ? { way: [r.way[0], r.way.at(-1)] } : r)) },
  blind: { finds: /no route/, plan: (s, o) => each(own.plan(s, o), () => ({ none: true, why: "No route there" })) },
  dreams: { finds: /not there/, plan: (s, o) => each(own.plan(s, o), (r, i) => (r.way ? r : { way: [o.heroes[i].at, o.goal] })) },
  pile: { finds: /'s circle/, plan: (s, o) => { const out = own.plan(s, o), first = Object.values(out).find(r => r.way)?.way.at(-1); return each(out, r => (r.way && first ? { way: [...r.way, first] } : r)); } },
  long: { finds: /times the shortest/, plan: (s, o) => each(own.plan(s, o), r => (r.way ? { way: [...r.way, ...r.way.toReversed(), ...r.way] } : r)) },
  // A tenth of the way, back, and off again: a fifth longer. Beside the place he stands at. The body of a child: only the crack shows it.
  strays: { finds: /times the shortest/, plan: (s, o) => each(own.plan(s, o), r => (r.way ? { way: [...tenth(r.way), ...tenth(r.way).toReversed(), ...r.way] } : r)) },
  elsewhere: { finds: /does not begin/, plan: (s, o) => each(own.plan(s, o), r => (r.way ? { way: r.way.slice(r.way.length >> 1) } : r)) },
  thin: { finds: /through a gap/, plan: (s, o) => own.plan(s, { ...o, heroes: o.heroes.map(h => ({ ...h, room: 9 })) }) },
  short: { finds: /from the goal/, plan: (s, o) => each(own.plan(s, o), r => (r.way ? { way: r.way.slice(0, Math.max(1, r.way.length >> 1)) } : r)) },
  silent: { finds: /no answer/, plan: (s, o) => { const out = own.plan(s, o); delete out[o.heroes.at(-1).id]; return out; } },
  close: { finds: /nearer than/, plan: (s, o) => own.plan(s, { ...o, heroes: o.heroes.map(h => ({ ...h, room: 5 })) }) },
  // At the shut door: all on one point; in another hall beside it; not a step; to it, all the way back, and to it again.
  doorpile: { finds: /'s circle/, plan: (s, o) => { const out = own.plan(s, o); return each(out, (r, i, id) => (r.stopped ? own.plan(s, { ...o, heroes: [o.heroes[i]] })[id] : r)); } },
  beside: { finds: /from the shut door/, plan: (s, o) => each(own.plan(s, o), r => (r.stopped ? { way: beside(r.way) } : r)) },
  stays: { finds: /from the shut door/, plan: (s, o) => each(own.plan(s, o), r => (r.stopped ? { none: true, why: "a door" } : r)) },
  paces: { finds: /times the shortest/, plan: (s, o) => each(own.plan(s, o), r => (r.stopped ? { way: [...r.way, ...r.way.toReversed(), ...r.way] } : r)) },
  leaves: { gives: "crash", plan: () => process.exit(0) },
  crash: { gives: "crash", plan: () => { throw new Error("on purpose"); } },
  slow: { gives: "time", plan: () => { for (;;); } },
  hog: { gives: "memory", plan: () => { const all = []; for (;;) all.push(new Float64Array(4e6).fill(1)); } },
  heap: { gives: "memory", plan: () => { const all = []; for (;;) all.push({ a: all.length, b: [all.length] }); } },
};
export default { name: `broken: ${process.env.BROKEN}`, sheet: own.sheet, plan: (s, o) => FAULTS[process.env.BROKEN].plan(s, o) };
