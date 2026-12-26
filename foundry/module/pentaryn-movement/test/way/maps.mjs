// The table's maps and the answer key's as sheets, without Foundry: walls in squares, doors as they stand (or all open).
import { makeSheet } from "../../way/sheet.mjs";
import { mapOf } from "../rigs/table/maps.mjs";

/** The map without its padding: `origin` is its corner on the table's own squares. `map`: what the table's maps.mjs gives (walls in pixels). `ajar`: every shut door that is not secret stands open. */
export function sheetInput(map, { ajar = false } = {}) {
  const G = map.grid, width = Math.ceil(map.width / G - 1e-6), height = Math.ceil(map.height / G - 1e-6), pad = v => Math.ceil(((map.padding ?? 0) * v) / G) * G, origin = [pad(map.width), pad(map.height)], walls = [], oneWay = [], doors = [];
  for (const w of map.walls) {
    if (w.move === 0) continue;
    const c = w.c.map((v, i) => (v - origin[i % 2]) / G);
    if (w.door === 1 && w.ds !== 1) doors.push({ id: w._id, c });
    if (w.door && w.ds === 1 || ajar && w.door === 1) continue;
    if (w.dir) oneWay.push([...c, w.dir]); else walls.push(c);
  }
  const [r, b] = [map.width / G, map.height / G];
  walls.push([0, 0, r, 0], [r, 0, r, b], [r, b, 0, b], [0, b, 0, 0]);
  return { width, height, walls, oneWay, doors, origin: { x: origin[0] / G, y: origin[1] / G } };
}
export const sheetOf = (map, more = {}) => makeSheet({ ...sheetInput(typeof map === "string" ? mapOf(map) : map, more), ...more });
export const rect = (x0, y0, x1, y1) => [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];
/** The way's length in squares. */
export const lengthOf = way => way.slice(1).reduce((s, p, k) => s + Math.hypot(p.x - way[k].x, p.y - way[k].y), 0);
