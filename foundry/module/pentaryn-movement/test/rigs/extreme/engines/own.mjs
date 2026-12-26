/**
 * The answer key standing in for the engine, to try the runner, and the pattern for the real one. An engine is:
 *
 *   sheet(map)                    whatever it prepares of a map { grid, width, height, walls: [{ c, door, ds }] } (pixels;
 *                                 door 1: a door, shut unless ds is 1). Timed apart from the rest
 *   plan(sheet, order)            order { heroes: [{ id, at, room }], goal }: from where to where, and half the narrowest gap
 *                                 the body fits, in pixels. Gives { [id]: { way: [[x, y], ...] } }, the last point being
 *                                 where he rests, clear of the others' circles where there is room, or { [id]: { none: true, why } }. Where a shut door
 *                                 is what is in the way he walks up to it: a way that ends before it, clear of the others too.
 *                                 None with a `why` that names the door only from one who stands there already
 *
 * Both may be async. One hero or eight, together or scattered: the same call.
 */
import { settled, sharing } from "../asks.mjs";
import { Key } from "../key.mjs";
import { off } from "../walls.mjs";

const shut = w => !w.door || w.ds !== 1;
export default {
  name: "own",
  sheet: map => ({ map, keys: new Map() }),
  plan(sheet, { heroes, goal }) {
    const { map, keys } = sheet, out = {}, room = heroes[0].room, taken = [];
    const key = doors => { const k = `${doors}${room}`; if (!keys.has(k)) keys.set(k, new Key(map.walls.filter(w => (doors ? !w.door : shut(w))).map(w => w.c), room, [map.width, map.height])); return keys.get(k); };
    const field = key(false).from(goal), closed = map.walls.filter(w => w.door && shut(w)), before = [];
    // To a point and on to the nearest free square by it, or straight to that where the string can be pulled tight.
    const settle = (h, to, more) => {
      const spot = (to.spots ??= settled(to, heroes.length)).find(s => !taken.some(p => sharing(p, s.at))) ?? settled(to, 1, taken)[0] ?? { at: [to.gx, to.gy] };
      taken.push(spot.at);
      const way = to.way(h.at), last = to.way(spot.at).reverse(), short = [...way.slice(0, -1), spot.at];
      out[h.id] = { way: key(false).index.clear(...short.at(-2), ...spot.at, room) ? short : [...way.slice(0, -1), ...last], ...more };
    };
    let through = null;
    for (const h of heroes) {
      if (field.at(h.at).far < Infinity) { settle(h, field); continue; }
      const way = closed.length ? (through ??= key(true).from(goal)).way(h.at) : null;
      if (!way) { out[h.id] = { none: true, why: "No route there" }; continue; }
      // Where the first of them has to stop, the others gather too, unless they come from the door's other side.
      let to = before.find(f => f.at(h.at).far < Infinity);
      if (!to) { const stop = way.findIndex((p, i) => i && closed.some(d => !clear(way[i - 1], p, d.c, room))); before.push(to = key(false).from(back(way[stop - 1], way[stop], closed, room))); }
      settle(h, to, { stopped: "door" });
    }
    return out;
  },
};
const clear = (a, b, c, room) => { for (let i = 0; i <= 20; i++) { const t = i / 20; if (off(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), ...c) < room * room) return false; } return true; };
function back(a, b, doors, room) {
  let last = a;
  for (let i = 0; i <= 50; i++) { const t = i / 50, p = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; if (doors.some(d => off(...p, ...d.c) < room * room)) break; last = p; }
  return last;
}
