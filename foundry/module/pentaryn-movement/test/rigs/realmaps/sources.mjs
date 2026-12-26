/**
 * Where the real maps come from: the walled scenes of the installed map modules and of the worlds, read at run time.
 * Nothing of theirs is in this repo: a case names a source, a scene id and a level, and what was measured of it.
 *
 * A source's database may be open in the running server, so it is copied to a private temporary folder and only the copy
 * is opened; the original is never opened, compacted or written.
 *
 *   sources()              { key: { kind, path, there } } of this machine
 *   readScenes(key, ids?)  every scene of a source (or those), as plain data with its walls, levels and regions
 *   planOf(scene, level)   the walls that stop a walker on one level, in squares, and what else a case needs to know
 *   realMap(spec)          the same as a map of the table (../table/maps.mjs form); reads in a process of its own, so it is sync
 *   readScene(spec)        a scene's walls as they lie, in the scene's order, with the level's fingerprint; sync too
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The app newest first, as the versions are named. */
const apps = () => { const dir = join(homedir(), "foundry/app"); return existsSync(dir) ? readdirSync(dir).toSorted((a, b) => b.localeCompare(a, "en", { numeric: true })).map(v => join(dir, v, "resources/app")) : []; };
const APP = [process.env.FOUNDRY_APP_ROOT, ...apps()].find(p => p && existsSync(join(p, "node_modules/classic-level")));
const DATA = [process.env.FOUNDRY_DATA_ROOT, join(homedir(), "foundry/data/Data"), join(homedir(), "Library/Application Support/FoundryVTT/Data")].find(p => p && existsSync(join(p, "modules")));

/** What a token's height adds to its elevation where nothing says otherwise: the Wall Height module's default. */
const TOKEN_HEIGHT = 6;

/** Every module pack of scenes and every world: "module/pack" or "world:name". */
export function sources() {
  const out = {};
  if (!DATA) return out;
  const json = path => { try { return JSON.parse(readFileSync(path, "utf8")); } catch { return {}; } };
  for (const dir of readdirSync(join(DATA, "modules"))) for (const p of json(join(DATA, "modules", dir, "module.json")).packs ?? [])
    if (["Scene", "Adventure"].includes(p.type)) { const path = join(DATA, "modules", dir, p.path.replace(/\.db$/, "")); out[`${dir}/${p.name}`] = { kind: p.type, path, there: existsSync(join(path, "CURRENT")) }; }
  for (const dir of readdirSync(join(DATA, "worlds"))) { const path = join(DATA, "worlds", dir, "data/scenes"); if (existsSync(join(path, "CURRENT"))) out[`world:${dir}`] = { kind: "Scene", path, there: true }; }
  return out;
}

/** Why a source cannot be read here, or null. */
export function missing(key) {
  if (!APP) return "Foundry's app is not installed here";
  if (!DATA) return "Foundry's user data is not here";
  const s = sources()[key];
  return !s ? `${key} is not installed` : !s.there ? `${key} has no database` : null;
}

/** The scenes of a source: { id, name, scene, walls, levels, regions, lost }. `lost`: walls the scene lists and the database lacks. */
export async function readScenes(key, ids = null) {
  const why = missing(key);
  if (why) throw new Error(why);
  // The running server may write while its database is copied, and such a copy does not open: another one does.
  for (let turn = 1; ; turn++) try { return await readOnce(key, ids); } catch (err) { if (turn === 3) throw err; }
}
async function readOnce(key, ids) {
  const { kind, path } = sources()[key], { ClassicLevel } = createRequire(join(APP, "package.json"))("classic-level");
  const dir = mkdtempSync(join(process.env.REALMAPS_TMP ?? tmpdir(), "realmaps-"));
  try {
    cpSync(path, dir, { recursive: true, filter: f => !f.endsWith("/LOCK") });
    const db = new ClassicLevel(dir, { valueEncoding: "json", createIfMissing: false });
    try {
      const all = async (start, end) => { const out = []; for await (const [k, v] of db.iterator({ gte: start, lt: end })) out.push([k, v]); return out; };
      if (kind === "Adventure") return (await all("!adventures!", "!adventures\"")).flatMap(([, a]) => (a.scenes ?? []).map(s => ({ id: s._id, name: s.name, scene: s, walls: s.walls ?? [], levels: s.levels ?? [], regions: s.regions ?? [], lights: s.lights ?? [], lost: 0 }))).filter(s => !ids || ids.includes(s.id));
      const out = [];
      for (const [, scene] of ids ? (await Promise.all(ids.map(id => db.get(`!scenes!${id}`).then(v => [id, v], () => null)))).filter(x => x?.[1]) : await all("!scenes!", "!scenes\"")) {
        const kids = async what => (await all(`!scenes.${what}!${scene._id}.`, `!scenes.${what}!${scene._id}/`)).map(([, v]) => v), listed = new Set((scene.walls ?? []).map(w => w._id ?? w));
        const walls = (await kids("walls")).filter(w => listed.has(w._id)), behaviors = await kids("regions.behaviors");
        const regions = (await kids("regions")).map(r => ({ ...r, behaviors: (r.behaviors ?? []).map(b => behaviors.find(x => x._id === b) ?? b) }));
        out.push({ id: scene._id, name: scene.name, scene, walls, levels: await kids("levels"), lights: await kids("lights"), regions, lost: listed.size - walls.length });
      }
      return out;
    } finally { await db.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/**
 * One level of a scene as a walker meets it. Squares are counted from the whole square that holds the scene's top left
 * corner (`origin`, canvas pixels), so a grid that is shifted against the picture stays where Foundry has it.
 *
 *   lines   [{ id, c: [x1, y1, x2, y2] in squares, door: 0 | 1 | 2, ds, dir }] every wall that stops a move on this level
 *   above   the walls of this level that hold nobody on its floor, for their height (over his head, or a floor below)
 *   lights  where the map's lamps are: people are where the light is, not in the rock (measure.mjs `parts`)
 *   print   a fingerprint of the lines without the doors' states: another one means the map was changed since
 */
export function planOf({ id, name, scene, walls, levels, lights = [] }, levelId = null) {
  const G = scene.grid.size, dist = scene.grid.distance || 5, square = scene.grid.type === 1;
  // As Foundry works it out (BaseGrid#calculateDimensions, Scene#getDimensions).
  const left = Math.ceil((scene.padding ?? 0) * scene.width / G) * G - (scene.shiftX ?? 0), top = Math.ceil((scene.padding ?? 0) * scene.height / G) * G - (scene.shiftY ?? 0);
  const origin = { x: Math.floor(left / G) * G, y: Math.floor(top / G) * G };
  const level = levels.find(l => l._id === levelId) ?? levels.find(l => l._id === scene.initialLevel) ?? levels[0] ?? null;
  const floor = Number.isFinite(level?.elevation?.bottom) ? level.elevation.bottom : 0, height = scene.flags?.["wall-height"]?.advancedVision ?? true;
  const seen = { walls: walls.length, free: 0, otherLevel: 0, otherHeight: 0, height: 0, dots: 0 }, lines = [], above = [];
  for (const w of walls) {
    const { top: hi, bottom: lo } = w.flags?.["wall-height"] ?? {};
    if (hi != null || lo != null) seen.height++;
    if (!w.move) { seen.free++; continue; }
    if (level && w.levels?.length && !w.levels.includes(level._id)) { seen.otherLevel++; continue; }
    // The Wall Height module's own test: the wall holds who stands within it from foot to head.
    const passed = height && !(floor >= (lo ?? -Infinity) && floor + TOKEN_HEIGHT <= (hi ?? Infinity));
    if (passed) seen.otherHeight++;
    const c = w.c.map((v, i) => (v - (i % 2 ? origin.y : origin.x)) / G);
    if (c[0] === c[2] && c[1] === c[3]) { seen.dots++; continue; }
    // Heights are counted from the level's floor.
    (passed ? above : lines).push({ id: w._id, c, door: w.door ?? 0, ds: w.ds ?? 0, dir: w.dir ?? 0, ...(height && (lo != null || hi != null) ? { heights: [lo ?? null, hi ?? null].map(v => (v === null ? null : v - floor)) } : {}) });
  }
  for (const l of [lines, above]) l.sort((a, b) => (a.id < b.id ? -1 : 1));
  const area = [(left - origin.x) / G, (top - origin.y) / G, (left - origin.x + scene.width) / G, (top - origin.y + scene.height) / G];
  const print = createHash("sha256").update(JSON.stringify([area, dist, lines.map(l => [l.id, l.c.map(v => +v.toFixed(4)), l.door, l.dir]), ...(above.length ? [above.map(l => [l.id, l.c.map(v => +v.toFixed(4)), l.heights])] : [])])).digest("hex").slice(0, 12);
  const lamps = lights.filter(l => !level || !l.levels?.length || l.levels.includes(level._id)).map(l => [(l.x - origin.x) / G, (l.y - origin.y) / G]);
  return { id, name, level: level?._id ?? null, levelName: level?.name ?? null, levels: levels.length, grid: G, dist, units: scene.grid.units, square, origin, area, W: Math.ceil(area[2] - 1e-6), H: Math.ceil(area[3] - 1e-6), lines, above, lights: lamps, seen, print };
}

/** A plan as a map of the table: one level, padding cut off, square (0, 0) at the corner, its floor at 0 ft; walls keep their heights, and those that hold nobody here are in it too, for the Wall Height module to see to. `doors`: name -> wall id, here the ids themselves. */
export function tableMap(plan) {
  const G = plan.grid, px = v => Math.round(v * G), [x0, y0, x1, y1] = plan.area, { W, H } = plan;
  // (A picture shifted against the grid ends inside a square: the table's map is whole squares, so walls stand at its end.)
  const rim = [x0 > 1e-6 && [x0, 0, x0, H], y0 > 1e-6 && [0, y0, W, y0], x1 < W - 1e-6 && [x1, 0, x1, H], y1 < H - 1e-6 && [0, y1, W, y1]].filter(Boolean).map((c, i) => ({ _id: `rim${String(i + 1).padStart(13, "0")}`, c: c.map(px), move: 20, dir: 0, door: 0, ds: 0 }));
  return { name: `${plan.id}/${plan.level}`, grid: G, width: plan.W * G, height: plan.H * G, padding: 0, points: {}, tokens: [],
    walls: [...rim, ...[...plan.lines, ...plan.above].map(l => ({ _id: l.id, c: l.c.map(px), move: 20, dir: l.dir, door: l.door, ds: l.ds, ...(l.heights ? { flags: { "wall-height": { bottom: l.heights[0], top: l.heights[1] } } } : {}) }))], doors: Object.fromEntries(plan.lines.filter(l => l.door).map(l => [l.id, l.id])) };
}

/** Plans by { source, scene, level }, read together: a source's database is copied once. A scene that is gone is { error }. */
export async function plans(specs) {
  const out = new Array(specs.length);
  for (const source of new Set(specs.map(s => s.source))) {
    const mine = specs.map((s, i) => [s, i]).filter(([s]) => s.source === source);
    let scenes = [], error = missing(source);
    if (!error) try { scenes = await readScenes(source, [...new Set(mine.map(([s]) => s.scene))]); } catch (e) { error = `${source} cannot be read: ${e.message}`; }
    for (const [s, i] of mine) { const found = scenes.find(x => x.id === s.scene); out[i] = found ? planOf(found, s.level) : { error: error ?? `${source} no longer has scene ${s.scene}` }; }
  }
  return out;
}

/** A plan, or with `whole` readScene's answer, from a process of its own. */
const ask = ({ source, scene, level }, whole = false) => JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), JSON.stringify([source, scene, level, whole])], { encoding: "utf8", maxBuffer: 1 << 28 }));
/** { walls: [{ _id, c, move, dir, door }], print } of `{ source, scene, level }`, or { error }: not installed, or no such scene. */
export const readScene = spec => { const why = missing(spec.source); return why ? { error: why } : ask(spec, true); };
async function sceneNow(spec) {
  let found;
  try { [found] = await readScenes(spec.source, [spec.scene]); } catch (e) { return { error: `${spec.source} cannot be read: ${e.message}` }; }
  if (!found) return { error: `${spec.source} no longer has scene ${spec.scene}` };
  const by = new Map(found.walls.map(w => [w._id, w]));
  return { print: planOf(found, spec.level).print, walls: found.scene.walls.map(w => by.get(w._id ?? w)).filter(Boolean).map(({ _id, c, move, dir = 0, door = 0 }) => ({ _id, c, move, dir, door })) };
}

const read = new Map();
/** One map for the table, now: `{ source, scene, level }`. Throws where the source is missing; ask `missing` first. */
export function realMap(spec) {
  const key = JSON.stringify([spec.source, spec.scene, spec.level]);
  if (!read.has(key)) read.set(key, ask(spec));
  const plan = read.get(key);
  if (plan.error) throw new Error(plan.error);
  return tableMap(plan);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [source, scene, level, whole] = JSON.parse(process.argv[2]), spec = { source, scene, level };
  process.stdout.write(JSON.stringify(whole ? await sceneNow(spec) : (await plans([spec]))[0]));
}
