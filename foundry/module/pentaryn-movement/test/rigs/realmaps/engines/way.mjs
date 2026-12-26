/**
 * The module's own new engine (way/), unmodified, behind the interface of ../../extreme/engines/own.mjs. WAY=<folder> says
 * which version; without it, the one of this checkout.
 */
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const dir = process.env.WAY ? resolve(process.env.WAY) : fileURLToPath(new URL("../../../../way", import.meta.url)), get = f => import(pathToFileURL(`${dir}/${f}.mjs`));
const { makeSheet } = await get("sheet"), { now, floodTo, wayFor, wayToDoor, leave, spread, middleOf } = { ...await get("rest"), ...await get("search") };
const SHARE = 0.7;
const sheetOf = (map, ajar) => { const G = map.grid, holds = map.walls.filter(w => !(w.door && w.ds === 1) && !(ajar && w.door === 1)), c = w => w.c.map(v => v / G);
  return makeSheet({ width: Math.ceil(map.width / G - 1e-6), height: Math.ceil(map.height / G - 1e-6), walls: holds.filter(w => !w.dir).map(c), oneWay: holds.filter(w => w.dir).map(w => [...c(w), w.dir]) }); };
/** As way/plan.mjs gathers a party (which needs Foundry): a flood from the goal, a place each round it, the way there; else up to the shut door. */
export default {
  name: "way",
  sheet: map => ({ map, sheet: sheetOf(map) }),
  plan(s, { heroes, goal }) {
    const { map, sheet } = s, G = map.grid, p = ([x, y]) => ({ x: x / G, y: y / G }), out = {}, rests = [];
    // (A Large one is clicked on the square that is to be his top left, as the module takes it.)
    const at = p(goal), half = ((heroes[0].squares ?? 1) - 1) / 2, click = { x: at.x - half, y: at.y - half };
    const body = { room: heroes[0].room / G, width: heroes[0].squares ?? 1, height: heroes[0].squares ?? 1 };
    let left = heroes.map(h => ({ h, id: h.id, body, from: p(h.at) }));
    const gather = (to, list, stopped) => {
      const others = [], movers = [], spot = leave(sheet, body, to)?.at(-1);
      if (!spot) return list;
      const field = now(floodTo(sheet, body, spot, list.map(m => m.from)));
      for (const m of list) { const start = leave(sheet, body, m.from)?.at(-1), cost = start ? field.cost(start) : Infinity; if (cost === Infinity) others.push(m); else movers.push({ ...m, to: spot, field, cost }); }
      const places = now(spread(sheet, movers.sort((a, b) => a.cost - b.cost || (a.id < b.id ? -1 : 1)), rests, { share: SHARE }));
      for (const m of movers) { const way = now(wayFor(sheet, body, m.from, places.get(m.id), { along: field })); if (!way) { others.push(m); continue; } rests.push(places.get(m.id)); out[m.id] = { way: way.map(q => [q.x * G, q.y * G]), ...(stopped ? { stopped } : {}) }; }
      return others;
    };
    left = gather(middleOf(body, { x: Math.floor(click.x) + 0.5, y: Math.floor(click.y) + 0.5 }), left);
    const doors = map.walls.filter(w => w.door === 1 && w.ds !== 1).map(w => ({ id: w.id, c: w.c.map(v => v / G) }));
    while (left.length) {
      const [one] = left, open = doors.length ? s.ajar ??= sheetOf(map, true) : sheet, spot = leave(open, body, click)?.at(-1);
      const upTo = spot && doors.length ? now(wayToDoor(sheet, open, doors, body, one.from, spot)) : null;
      if (upTo) left = gather(upTo.points.at(-1), left, "door");
      if (left.includes(one)) { out[one.id] = { none: true, why: "No route there" }; left = left.filter(m => m !== one); }
    }
    return out;
  },
};
