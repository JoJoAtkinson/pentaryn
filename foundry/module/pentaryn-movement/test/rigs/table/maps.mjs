/**
 * The maps people sit down at, each as { name, grid, width, height, padding, walls, doors, points, tokens }: walls and
 * token places in scene pixels, `doors` name -> wall id, `points` name -> pixel centre, squares written [row, column].
 *
 *   "vault"            the Flooded Dwarven Vaults as they are in the world installed here (vault.mjs: a bought map, not in
 *                      the repo), doors as they were; "vault:open" every door open. Tokens: the live matrix's eight
 *                      heroes and sixteen MTs
 *   "S07", "S13:noround"   a ZZ Playground station (../../fixtures/stations.json, narrow-stations.json), with a scenario
 *   a drawing          a small map in text, one character a square:
 *                        #  rock      .  floor      1-9  Hero 1-9 stands here      a-z  floor, a point of that name
 *                        +  a shut door   /  an open one   (across the passage, on the near edge of that square)
 *   { open: "..." }              a drawing without a wall at the edge of the map
 *   "extreme:jail:2"     an extreme maze (../extreme/README.md); no tokens of its own
 *   { sim: "tunnel", seed: 5 }   a generated dungeon (made.mjs MAPS); no tokens of its own
 *   { art: [...] }              a map of the answer key, as a picture (key/grid.mjs); no tokens of its own
 *   { real: { source, scene, level } }   an installed map, read at run time (../realmaps/sources.mjs); no tokens of its own
 */
import { readFileSync } from "node:fs";
import { MAPS } from "./made.mjs";
import { realMap } from "../realmaps/sources.mjs";
import { seeded } from "./globals.mjs";
import { Grid } from "./key/grid.mjs";
import { extremeMap } from "../extreme/scene.mjs";
import { vaultMap } from "./vault.mjs";

const stations = file => JSON.parse(readFileSync(new URL(`../../fixtures/${file}.json`, import.meta.url), "utf8")).stations;
let STATIONS = null;
/** Every station's id. */
export const stationIds = () => Object.keys(STATIONS ??= Object.fromEntries([...stations("stations"), ...stations("narrow-stations")].map(s => [s.id, s])));

export function mapOf(spec) {
  if (spec.real) return realMap(spec.real);
  if (spec.art) return Grid.parse(spec.art).table();
  if (spec.open) { const map = drawing(spec.open); return { ...map, walls: map.walls.filter(({ c: [x0, y0, x1, y1] }) => !(x0 === x1 && [0, map.width].includes(x0) || y0 === y1 && [0, map.height].includes(y0))) }; }
  if (spec.sim) return simMap(MAPS[spec.sim](seeded(spec.seed)));
  if (spec.includes("\n")) return drawing(spec);
  if (spec.startsWith("extreme:")) return extremeMap(spec);
  const [name, scenario] = spec.split(":");
  if (name === "vault") return vaultMap(scenario);
  if (stationIds().includes(name)) return station(STATIONS[name], scenario);
  throw new Error(`no map called "${spec}"`);
}

function station(st, scenario = "default") {
  const G = 100, sc = st.scenarios[scenario] ?? (() => { throw new Error(`${st.id} has no scenario "${scenario}"`); })();
  const here = w => !w.only || w.only.includes(scenario), px = v => Math.round(v * G), narrow = !!st.area;
  const lines = [...st.walls, ...(st.doors ?? []).map(d => ({ ...d, door: d.secret ? 2 : 1 }))].filter(here);
  const walls = lines.map((w, i) => ({ _id: `wall${String(i + 1).padStart(12, "0")}`, c: (w.c ?? [...w.a, ...w.b]).map(px), move: 20, dir: w.dir ?? 0, door: w.door ?? 0, ds: sc.doors?.[w.key] ?? w.ds ?? 0, key: w.key }));
  const [, , right, bottom] = st.area ?? [0, 0, 24, 24];
  return {
    name: `${st.id}:${scenario}`, grid: G, width: (right + 1) * G, height: (bottom + 1) * G, padding: 0,
    walls: walls.map(({ key, ...w }) => w),
    doors: Object.fromEntries(walls.filter(w => w.door && w.key).map(w => [w.key, w._id])),
    points: Object.fromEntries(Object.entries(st.points).map(([k, p]) => { const [x, y] = p.c ?? p; return [k, { x: px(x), y: px(y) }]; })),
    fight: !!sc.combat,
    tokens: st.tokens.filter(here).map(t => {
      const [x, y] = sc.tokens?.[t.name] ?? [t.x, t.y], half = narrow ? 0 : 0.5;     // the narrow file has corners, the other centres
      const hero = (t.role ?? "hero") !== "monster" && (t.disposition ?? 1) === 1;
      return { name: t.name.replace(`${st.id} `, ""), owner: t.owner?.toLowerCase() ?? (narrow && hero ? "a" : null), x: px(x - t.w * half), y: px(y - t.h * half), size: t.w,
        disposition: t.disposition ?? 1, type: hero ? "character" : "npc", hidden: !!t.hidden, walk: t.walk || 30 };
    }),
  };
}

/** Straight walls round every rock square that touches floor, whole runs as one wall. */
export function rockWalls(rows, G) {
  const H = rows.length, W = Math.max(...rows.map(r => r.length)), rock = (i, j) => (rows[i]?.[j] ?? "#") === "#", out = [];
  const runs = (n, m, edge, wall) => {
    for (let k = 0; k <= n; k++) for (let s = 0, from = null; s <= m; s++) {
      const on = s < m && edge(k, s);
      if (on && from === null) from = s;
      if (!on && from !== null) { out.push({ c: wall(k, from, s).map(v => v * G) }); from = null; }
    }
  };
  runs(H, W, (i, j) => rock(i - 1, j) !== rock(i, j), (i, a, b) => [a, i, b, i]);
  runs(W, H, (j, i) => rock(i, j - 1) !== rock(i, j), (j, a, b) => [j, a, j, b]);
  return out;
}

function drawing(text) {
  const G = 100, rows = text.split("\n").map(r => r.trim()).filter(Boolean);
  const walls = rockWalls(rows, G), doors = {}, points = {}, tokens = [], rock = (i, j) => (rows[i]?.[j] ?? "#") === "#";
  const owners = ["a", "a", "b", "b", "c", "c", "d", "d", "d"];
  rows.forEach((row, i) => [...row].forEach((ch, j) => {
    if (ch === "+" || ch === "/") {
      const across = rock(i - 1, j) || rock(i + 1, j);                       // the passage runs left to right
      const n = Object.keys(doors).length + 1, _id = `door${String(n).padStart(12, "0")}`;
      walls.push({ _id, c: (across ? [j, i, j, i + 1] : [j, i, j + 1, i]).map(v => v * G), door: 1, ds: ch === "/" ? 1 : 0 });
      doors[n === 1 ? "door" : `door${n}`] = _id;
    } else if (/[1-9]/.test(ch)) tokens.push({ name: `Hero ${ch}`, owner: owners[ch - 1], x: j * G, y: i * G });
    else if (/[a-z]/.test(ch)) points[ch] = { x: (j + 0.5) * G, y: (i + 0.5) * G };
  }));
  tokens.sort((a, b) => a.name.localeCompare(b.name));
  return { name: "drawing", grid: G, width: Math.max(...rows.map(r => r.length)) * G, height: rows.length * G, padding: 0, walls, doors, points, tokens, rock: p => rock(Math.floor(p.y / G), Math.floor(p.x / G)) };
}

/** Rows of rock and floor with door lines, its rooms as lists of squares. */
function simMap(m) {
  const G = 100, walls = rockWalls(m.rows, G), doors = {};
  // Its doors run through square centres; here a token resting there would stand on the line, so they move to the edge.
  const off = d => (d.a.x === d.b.x ? [-0.5, 0] : d.a.y === d.b.y ? [0, -0.5] : [0.5, 0]);
  m.doors.forEach((d, i) => {
    const _id = `door${String(i + 1).padStart(12, "0")}`, [dx, dy] = off(d);
    walls.push({ _id, c: [d.a.x + dx, d.a.y + dy, d.b.x + dx, d.b.y + dy].map(v => Math.round(v * G)), door: 1, ds: 1 });
    doors[i ? `door${i + 1}` : "door"] = _id;
  });
  return { name: m.name, grid: G, width: m.rows[0].length * G, height: m.rows.length * G, padding: 0, walls, doors, points: {}, tokens: [], rooms: Object.fromEntries(Object.entries(m.rooms).map(([k, l]) => [k, l.map(c => [c.i, c.j])])) };
}
