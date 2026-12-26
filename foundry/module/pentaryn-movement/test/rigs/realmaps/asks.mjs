/**
 * The cases at run time: the asks of cases.json on the maps as they are in the installed modules and worlds now. In the
 * form of the extreme set (../extreme/asks.mjs), pixels, so that one engine and one runner can play both:
 *
 *   { id, kind, title, heroes: [{ id, at: [x, y], far: [least, most], reach }], goal: [x, y], then?, door?, secret?, gap? }
 *
 *   far     the shortest way's length lies between these two; Infinity where there is none
 *   reach   "yes", "no", or "unsure": a gap in the way that honest readers differ on (answer.mjs), its width in `gap`
 *   door    { id, far }: there is no way because this door is shut, and it is that far to it
 *   secret  a secret door nobody has found: a wall, and never to be hinted at
 *   above   the answer hangs on the walls that a body here passes under or over (map.above): with them it is another
 *   then    { share, goal }: a second order once everybody has walked that share of his way
 */
import { readFileSync } from "node:fs";
import { plans } from "./sources.mjs";

export const { maps: MAPS } = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8"));
const px = (p, G) => p.map(v => Math.round(v * G)), far = (f, G) => f.map(v => (v === null ? Infinity : v * G));

/** Every ask, or those named ("VAULT", "ICE.party", "real"). */
export const pick = names => Object.entries(MAPS).flatMap(([key, m]) => m.asks.filter(a => !names?.length || names.some(n => n === key || n === a.id || n === a.kind)).map(a => ({ key, ask: a })));

/** What stands on an ask's map: which doors are shut and which lines are walls to those who walk. */
export const stands = (plan, { doors = {} }) => { const shut = new Set(doors.shut), open = new Set(doors.open); return l => l.door === 1 ? shut.has(l.id) : l.door === 2 ? !open.has(l.id) : true; };

/** The maps of these keys, read now: { key: { plan } or { skip: why } }. A map that is missing or changed is skipped and says so. */
export async function load(keys) {
  const got = await plans(keys.map(k => MAPS[k]));
  return Object.fromEntries(keys.map((k, i) => [k, got[i].error ? { skip: got[i].error } : got[i].print !== MAPS[k].print ? { skip: `the map was changed since its answers were worked out (make.mjs ${k})` } : { plan: got[i] }]));
}

/** An ask with its map as an engine gets it: walls with their doors' states, a secret one as `door: 2`, one-way ones with `dir`; `above`: walls that hold nobody on this floor, [{ id, c, heights }], which an engine that takes a finished list of walls has no use for. */
export function view(plan, a) {
  const G = plan.grid, holds = stands(plan, a), [x0, y0, x1, y1] = plan.area, { W, H } = plan;
  // A picture that is shifted against the grid ends inside a square: what is beyond it is no map.
  const rim = [x0 > 1e-6 && [x0, 0, x0, H], y0 > 1e-6 && [0, y0, W, y0], x1 < W - 1e-6 && [x1, 0, x1, H], y1 < H - 1e-6 && [0, y1, W, y1]].filter(Boolean);
  const map = { grid: G, width: plan.W * G, height: plan.H * G, feet: plan.dist, walls: [...plan.lines.map(l => ({ id: l.id, c: px(l.c, G), door: l.door, ds: l.door && !holds(l) ? 1 : 0, dir: l.dir })), ...rim.map(c => ({ id: "rim", c: px(c, G), door: 0, ds: 0, dir: 0 }))], ...(plan.above.length ? { above: plan.above.map(l => ({ id: l.id, c: px(l.c, G), heights: l.heights })) } : {}) };
  const ask = { ...a, goal: px(a.goal, G), heroes: a.heroes.map(h => ({ ...h, at: px(h.at, G), far: far(h.far, G) })), ...(a.then ? { then: { ...a.then, goal: px(a.then.goal, G) } } : {}), ...(a.door ? { door: { ...a.door, far: a.door.far === null ? null : a.door.far * G } } : {}) };
  return { map, ask };
}
