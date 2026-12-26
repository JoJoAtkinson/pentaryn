/**
 * Pentaryn Movement — the one adapter of the sheet: walls, doors, foes, ground and regions of a token's level as Foundry
 * has them now, in squares of the map without its padding. Reads only, keeps nothing itself. Everything Foundry-shaped about
 * planning lives here.
 */
import { dead } from "../combat-adapter.mjs";
import { bodyFor } from "./bodies.mjs";
import { kind, knownAt, leaves, making, met, now, ready, shared } from "./sheet.mjs";

/** Does this region move whoever walks in to another place? (A hidden one is the GM's to know.) */
export const carries = region => (!region.hidden || game.user.isGM) && [...region.behaviors].some(b => !b.disabled && ["teleportToken", "changeLevel"].includes(b.type));

/** The edges ({ a, b, direction, object }) that stop this token's move, whatever side they are met from: core's own test, with what other modules put into it (Wall Height). */
function edgesFor(token, level = token.document.parent.levels.get(token.document._source.level), { source = { object: token }, elevation = token.document._source.elevation } = {}) {
  const { BOTH } = CONST.EDGE_DIRECTION_MODES, probe = new CONFIG.Canvas.polygonBackends.move();
  // (The test leaves out edges in line with its origin: a point far off every line.)
  probe.initialize({ x: -99991, y: -31337, elevation }, { type: "move", source, level, edgeDirectionMode: BOTH, boundaryShapes: [] });
  level.parent.initializeEdges();
  return [...level.edges.values()].filter(e => e.type === "wall" && probe._testEdgeInclusion(e, probe._edgeTypes));
}

/** The walls that stop this token, [x0, y0, x1, y1, dir] in pixels, where they stand now. (The headless GM's page has no map, so no test of core's: every wall of its floor counts.) */
export const wallsOf = doc => (doc.object ? edgesFor(doc.object).map(({ a, b, direction }) => [a.x, a.y, b.x, b.y, direction])
  : [...doc.parent.walls].filter(w => w.move && !(w.door && w.ds === CONST.WALL_DOOR_STATES.OPEN) && w.includedInLevel(doc._source.level)).map(w => [...w.c, w.dir]));

/** What a body is by its token; `ghost`: it goes through walls. */
export function bodyOf(doc, { ghost = false } = {}) {
  const { traits, details } = doc.actor?.system ?? {}, { width, height } = doc._source;
  return bodyFor({ size: traits?.size, width, height, shapeless: details?.type?.value === "ooze", ghost }, doc.parent.grid.distance);
}

/**
 * Read the ground for `docs`, tokens on one level who go together, as the asker at this page knows it: a foe he cannot
 * see, a hidden region and a secret door are never spoken of. `goal` (pixels): a region that moves whoever enters is
 * kept out of unless the goal, or who sets out, is in it. Null where the grid has no squares.
 * A player with token vision plans only over ground he has explored or can see (`known`: knownGround's answer); the GM over all.
 * { sheet, pace (what order.mjs timesFor asks of a sheet), opened(), ajar(), around(), doors, toSquares(p), toPixels(p, doc), bodies, knows(p), foe, dark, lay(which, bodies) (readMap), bare() (the same ground for who knows the whole map) }: `ajar` the sheet as he would hope for it,
 * the shut doors he sees open and the ground he does not know open floor; `opened` with those doors open on the ground he knows alone, null where that is one of the others; `around` with that ground open and the doors shut, null where he knows it all; `knows(p)`: does he know the ground there; `foe`: a foe, or ground
 * nobody may enter, is on the goal; `dark`: he does not know the goal. (Foundry knows no rock: behind a wall is behind a wall. Who
 * plays with token vision has never seen into it; who sees all is taken at his word.)
 */
export const readGround = (docs, { goal = null, ...options } = {}) => readMap(docs, options)?.at(goal) ?? null;

/**
 * The same for one goal after another: { at(goal): the ground as above, open(was, way, goal), mark(): all that makes one map differ from another but what he knows, slow, walls, oneWay, foes, traps, known }. All of it is read now, once, and laid out in
 * tiny squares when first asked for: a drag plans all its steps on one of these (drag.mjs). A ground's `lay(which, bodies)` makes its
 * "sheet", "ajar", "opened" or "around" with what they cost these bodies, in slices. `often`: many goals will be asked for.
 */
export function readMap(docs, { ghost = false, often = false, known = now(knownGround(docs[0].parent)) } = {}) {
  const [doc] = docs, scene = doc.parent, token = doc.object, level = scene.levels.get(doc._source.level), { grid } = scene;
  if (!grid.isSquare || !level || !token) return null;
  const { G, map, origin, width, height, eyes } = frame(scene);
  const sq = c => c.map((v, i) => (v - (i % 2 ? origin.y : origin.x)) / G), toSquares = p => ({ x: (p.x - origin.x) / G, y: (p.y - origin.y) / G });
  const bodies = new Map(docs.map(d => [d.id, bodyOf(d, { ghost })]));

  const walls = [], oneWay = [], doors = [], { DOOR } = CONST.WALL_DOOR_TYPES;
  for (const { a, b, direction, object } of edgesFor(token, level)) {
    const c = sq([a.x, a.y, b.x, b.y]), door = object?.door === DOOR && (!eyes || seen({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
    if (door) doors.push({ id: object.id, c, dir: direction }); else (direction ? oneWay : walls).push(direction ? [...c, direction] : c);
  }
  const [l, t, r, m] = sq([map.x, map.y, map.right, map.bottom]);
  walls.push([l, t, r, t], [r, t, r, m], [r, m, l, m], [l, m, l, t]);

  const box = d => { const { x, y, width: w, height: h } = d._source; return sq([x, y, x + w * G, y + h * G]); };
  const others = [...scene.tokens].filter(d => !docs.includes(d) && d._source.level === doc._source.level && !d.hidden && (!eyes || d.object?.visible));
  // (Who flies above a foe, or under one, does not meet it.)
  const top = d => d._source.elevation + (d._source.depth ?? 1) * grid.distance, meets = d => d._source.elevation < top(doc) && doc._source.elevation < top(d);
  const foes = others.filter(d => meets(d) && d.disposition * doc.disposition < 0 && Math.abs(d.disposition) === 1 && !dead(d)).map(box);
  const slow = groundFor(token, scene, others.map(box), { width, height, G, origin, foes });

  const inside = (d, region, p) => d.testInsideRegion(region, { x: d._source.x, y: d._source.y, ...p }), edges = [...level.edges.values()];
  // (Those that hide a part of a token from its middle: Foundry looks from there as nobody's eye, half the token's height up.)
  let hides = null;
  const solid = d => (hides ??= new Set(edgesFor(token, level, { source: undefined, elevation: d.getMovementOrigin(d._source).elevation }).filter(e => !e.direction)));
  const over = (d, goal) => { const { x, y } = d.getCenterPoint({ x: 0, y: 0 }); return { x: goal.x - x, y: goal.y - y }; };
  const traps = [...scene.regions].filter(carries).map(region => {
    const { left, top, right, bottom } = region.bounds, holds = insideAt(region, edges, solid, G * (1 + Math.max(...docs.map(d => Math.max(d._source.width, d._source.height)))));
    return { region, key: JSON.stringify([region.id, region._source.shapes, region._source.elevation]), box: sq([left, top, right, bottom]),
      holds: (x, y, body) => holds(docs.find(d => kind(bodies.get(d.id)) === kind(body)) ?? doc, { x: origin.x + (x - body.width / 2) * G, y: origin.y + (y - body.height / 2) * G }) };
  });

  const reach = Math.max(0.5, ...[...bodies.values()].map(b => Math.max(b.room, b.width / 2, b.height / 2))), dim = !!known?.includes(0);
  const make = (shut, guess = false) => shared(making({ width, height, px: G, foes, slow, reach, known, guess, walls: [...walls, ...shut.filter(d => !d.dir).map(d => d.c)], oneWay: [...oneWay, ...shut.filter(d => d.dir).map(d => [...d.c, d.dir])] }));
  // (Made when first asked for: a drag let go wants no more than how hard the ground is.)
  const sheets = { real: make(doors), ajar: make([], true), opened: make([]), around: make(doors, true) }, kept = new Map();
  let whole = null;
  const once = (key, job) => { if (!kept.has(key)) kept.set(key, shared(job())); return kept.get(key)(); };
  const names = { sheet: "real", ajar: doors.length || dim ? "ajar" : "real", opened: doors.length && dim ? "opened" : null, around: dim ? "around" : null };

  /** The traps he keeps out of on the way to a goal. */
  const barred = goal => traps.filter(({ region }) => !docs.some(d => inside(d, region) || goal && inside(d, region, over(d, goal))));
  const at = goal => {
    const aim = goal && toSquares(goal), shut = barred(goal);
    const lay = function* (which, list = []) {
      const name = names[which], key = `${name} ${shut.map(t => traps.indexOf(t))}`;
      if (!name) return null;
      const sheet = yield* once(key, function* () { return { ...yield* sheets[name](), traps: shut, prices: new Map(), looks: often ? new Map() : null }; });
      for (const body of list) yield* once(`${key} ${kind(body)}`, () => ready(sheet, body));
      return sheet;
    };
    return { lay, get sheet() { return now(lay("sheet")); }, ajar: () => now(lay("ajar")), opened: () => now(lay("opened")), around: () => now(lay("around")), pace: { slow, width }, doors, bodies, toSquares, knows: p => !known || knownAt(known, width, p.x, p.y),
      /** The same place for who knows the whole map. */
      bare: () => (whole ??= readMap(docs, { ghost, often, known: null })).at(goal),
      foe: !!goal && foes.some(([x0, y0, x1, y1]) => aim.x > x0 && aim.y > y0 && aim.x < x1 && aim.y < y1), dark: !!goal && eyes && !seen(goal),
      /** The top left (whole pixels) of a token whose middle is at p. */
      toPixels: (p, d) => { const c = d.getCenterPoint({ x: 0, y: 0 }); return { x: Math.round(origin.x + p.x * G - c.x), y: Math.round(origin.y + p.y * G - c.y) }; } };
  };
  /** Is this way (places of the token, px), found on the map `was`, still open to him on this one? What came since and is not on it matters nothing. */
  const open = (was, way, goal) => {
    const had = new Set([...was.walls, ...was.oneWay, ...was.foes, ...was.traps.map(t => t.key)].map(String)), fresh = list => list.filter(c => !had.has(String(c.key ?? c))), heard = list => fresh(list).filter(c => !was.known || met(was.known, width, height, c, reach));
    return leaves({ walls: heard(all.walls), oneWay: heard(all.oneWay), foes: fresh(foes), traps: fresh(barred(goal)), px: G }, bodies.get(doc.id), way.map(p => { const c = doc.getCenterPoint({ x: 0, y: 0 }); return toSquares({ x: p.x + c.x, y: p.y + c.y }); }));
  };
  const mark = () => JSON.stringify([...bodies.values(), all.walls, all.oneWay, foes, traps.map(t => t.key), slow && [...slow]]);
  const all = { at, open, mark, slow, walls: [...walls, ...doors.filter(d => !d.dir).map(d => d.c)], oneWay: [...oneWay, ...doors.filter(d => d.dir).map(d => [...d.c, d.dir])], foes, traps, known };
  return all;
}

/**
 * Would a token be in this region at p? Core's own test (testInsideRegion). Of a big token it leaves out the points a wall cuts off from
 * its middle, and works out for that all it sees from there: thousands of times by every stair, seconds. So first without, then each point
 * in the region by the line to it: open where no edge comes near, cut off where a wall (`solid`) plainly crosses. Only the rest is asked in full.
 */
function insideAt(region, edges, solid, far) {
  const near = edges.filter(({ a, b }) => meetsBox(a, b, region.bounds, far));
  return (d, p) => {
    const test = () => d.testInsideRegion(region, { x: d._source.x, y: d._source.y, ...p });
    if (d._source.width <= 1 && d._source.height <= 1) return test();
    let points = [], sure = true;
    d._constrainTestPoints = list => { points = list; };
    try { if (!test()) return false; } finally { delete d._constrainTestPoints; }
    if (!points.length) return true;                            // core did not say which points: that was its full answer
    const [m] = points;
    for (const q of points) {
      if (!region.polygonTree.testPoint(q, 0.75)) continue;
      const by = q === m ? [] : near.filter(e => meetsBox(e.a, e.b, { left: Math.min(m.x, q.x), top: Math.min(m.y, q.y), right: Math.max(m.x, q.x), bottom: Math.max(m.y, q.y) }, 2)).map(e => [e, crossing(m, q, e.a, e.b)]).filter(([, how]) => how);
      if (!by.length) return true;
      if (!by.some(([e, how]) => how > 0 && solid(d).has(e))) sure = false;
    }
    return !sure && test();
  };
}
/** Do the lines p, q and a, b cross? 0: they pass by, more than two pixels away; 1: plainly, as far from every end; -1: a hair decides. */
function crossing(p, q, a, b) {
  const aside = (o, u, v, w) => { const [dx, dy] = [u.x - o.x, u.y - o.y], L = Math.hypot(dx, dy) || 1, [s, t] = [v, w].map(k => ((k.x - o.x) * dy - (k.y - o.y) * dx) / L); return Math.min(s, t) > 2 || Math.max(s, t) < -2 ? 0 : Math.min(s, t) < -2 && Math.max(s, t) > 2 ? 1 : -1; };
  const one = aside(p, q, a, b), other = aside(a, b, p, q);
  return one && other ? Math.min(one, other) : 0;
}
/** May the line a, b come within `far` of a box? */
const meetsBox = (a, b, { left, top, right, bottom }, far) => Math.min(a.x, b.x) <= right + far && Math.max(a.x, b.x) >= left - far && Math.min(a.y, b.y) <= bottom + far && Math.max(a.y, b.y) >= top - far;

const seen = p => canvas.fog.isPointExplored?.(p) || canvas.visibility.testVisibility(p, { tolerance: 1 });

/** The scene's map in squares: how many, and where the first begins. `eyes`: this page knows only what its tokens have seen. */
function frame({ grid, dimensions: { sceneRect: map } }) {
  const G = grid.size, origin = { x: Math.floor(map.x / G) * G, y: Math.floor(map.y / G) * G };
  return { G, map, origin, width: Math.ceil((map.right - origin.x) / G - 0.01), height: Math.ceil((map.bottom - origin.y) / G - 0.01), eyes: !game.user.isGM && canvas.visibility.tokenVision };
}

const CORNERS = [[0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]];
/**
 * 1 for each quarter of a square this page has explored or sees now (row by row); null: it knows all. Where the ground he
 * knows ends the corners of the next quarter are asked too, 2, 4, 8 and 16 for each he knows: a wall he has seen may run
 * between there and its middle, and a narrow hall between two middles. A job in slices: on a big open map Foundry takes half a second to answer.
 * `had`: an answer of before. What he sees now is added to it, what he has explored is not asked again; nothing new: `had` itself.
 */
export function* knownGround(scene, had = null) {
  const { G, origin, width, height, eyes } = frame(scene);
  if (!eyes || !scene.grid.isSquare) return null;
  const w = width * 4, out = had?.slice() ?? new Uint8Array(w * height * 4), looking = [...canvas.effects.visionSources].filter(s => s.active && s.los), sights = looking.map(s => s.los);
  // (Foundry looks for walls before it asks whether there is light: on a dark map that is most of a second, for places where nobody sees anything. So whether there is light, or an eye that needs none, comes first.)
  const inDark = looking.map(({ x, y, object }) => { const { enabled, range = 0 } = object.document.detectionModes.basicSight ?? {}; return { x, y, far: enabled && range > 0 ? object.getLightRadius(range) + 1 : 0 }; });
  // (All that says what he sees, but for the ground itself. The same as then: there is nothing new to ask.)
  const { globalLightSource: sun, darknessLevel } = canvas.environment, sight = JSON.stringify([inDark, sun.active, darknessLevel, ...sights.map(s => s.points), ...[...canvas.effects.lightSources].filter(s => s.active).map(s => s.shape?.points)]);
  if (had?.sight === sight) return had;
  const lit = p => inDark.some(e => Math.hypot(p.x - e.x, p.y - e.y) <= e.far) || canvas.effects.testInsideLight({ ...p, elevation: canvas.level.elevation.base });
  let asked = 0;
  const knows = (i, dx, dy) => {
    asked++;
    const p = { x: origin.x + (((i % w) + dx) * G) / 4, y: origin.y + ((Math.floor(i / w) + dy) * G) / 4 };
    return !had && canvas.fog.isPointExplored(p) || sights.some(s => s.bounds.contains(p.x, p.y) && s.contains(p.x, p.y)) && lit(p) && canvas.visibility.testVisibility(p, { tolerance: 0 });
  };
  for (let i = 0; i < out.length; i++) { if (out[i] !== 1 && knows(i, 0.5, 0.5)) out[i] = 1; if (asked >= 1024) { asked = 0; yield; } }
  const middles = out.map(v => v === 1), beside = [1, -1].flatMap(x => [x, x + w, x - w]).concat(w, -w);
  for (let i = 0; i < out.length; i++) {
    if (!middles[i] && beside.some(o => middles[i + o])) CORNERS.forEach((c, k) => { if (knows(i, ...c)) out[i] |= 2 << k; });
    if (asked >= 1024) { asked = 0; yield; }
  }
  const same = had?.every((v, i) => v === out[i]);
  return Object.assign(same ? had : out, { sight });
}

/** Is there ground here that changes what a step costs? (Of a hidden region Foundry's measure says nothing.) */
function changesCost(region) {
  const plain = foundry.data.regionBehaviors.RegionBehaviorType.prototype._getTerrainEffects;
  return [...region.behaviors].some(b => !b.disabled && b.system?._getTerrainEffects !== plain);
}

/**
 * How many times the plain cost each square is, asked of Foundry's own measure where a region or a creature may change
 * it; null where all is plain. A square nobody may enter goes with the foes.
 */
function groundFor(token, scene, boxes, { width, height, G, origin, foes }) {
  const slow = new Uint8Array(width * height).fill(1), src = token.document._source, regions = [...scene.regions].filter(r => changesCost(r) && r.includedInLevel(src.level)).map(({ bounds: b }) => [b.left - origin.x, b.top - origin.y, b.right - origin.x, b.bottom - origin.y].map(v => v / G));
  const point = (i, j) => ({ x: origin.x + j * G, y: origin.y + i * G, elevation: src.elevation, width: 1, height: 1, depth: src.depth, shape: src.shape, level: src.level, action: token.document.movementAction });
  const asked = new Set();
  for (const [x0, y0, x1, y1] of [...regions, ...boxes]) {
    for (let i = Math.max(0, Math.floor(y0 + 1e-6)); i < Math.min(height, y1 - 1e-6); i++) for (let j = Math.max(0, Math.floor(x0 + 1e-6)); j < Math.min(width, x1 - 1e-6); j++) asked.add(i * width + j);
  }
  for (const k of asked) {
    const i = Math.floor(k / width), j = k % width, path = token.createTerrainMovementPath([point(i, j - 1), point(i, j)], { preview: true });
    const n = Math.round(token.measureMovementPath(path, { preview: true }).cost / scene.grid.distance);
    if (n > 1 && Number.isFinite(n)) slow[k] = n; else if (n === Infinity) foes.push([j, i, j + 1, i + 1]);
  }
  return slow.some(v => v > 1) ? slow : null;
}
