/**
 * The movement core for the runner (engines/own.mjs says what an engine is): the module's own `planTo` with its own reading
 * of the ground (way/plan.mjs, way/read.mjs), unchanged. What they ask of Foundry is stood in for here and only here: the
 * level's edges, a token's place, who asks, and what he has explored. The wall test itself, vision and the walk are the
 * table's part (scene.mjs).
 *
 * `known(x, y)` (pixels) of the map or of an order: what the asker has explored; without it he is the GM, who knows all.
 */
import { planTo } from "../../../../way/plan.mjs";

globalThis.CONST ??= { EDGE_DIRECTION_MODES: { BOTH: 0 }, WALL_DOOR_TYPES: { DOOR: 1 }, WALL_DOOR_STATES: { OPEN: 1 } };
globalThis.CONFIG ??= { specialStatusEffects: { DEFEATED: "dead" }, Canvas: { polygonBackends: { move: class { initialize() {} _testEdgeInclusion() { return true; } } } } };

const stands = (h, scene, G) => {
  const doc = { id: h.id, name: h.id, parent: scene, hidden: false, disposition: 1, actor: null, _source: { x: Math.round(h.at[0] - G / 2), y: Math.round(h.at[1] - G / 2), elevation: 0, depth: 1, level: "level", width: 1, height: 1 }, getCenterPoint: ({ x, y }) => ({ x: x + G / 2, y: y + G / 2 }) };
  doc.object = { document: doc, losHeight: 5, visible: true };
  return doc;
};
const shut = w => !w.door || w.ds !== 1;

export default {
  name: "core",
  sheet: map => map,
  async plan(map, { heroes, goal, known = map.known }) {
    const G = map.grid, tokens = [], level = { edges: new Map(map.walls.filter(shut).map(({ c: [ax, ay, bx, by], door }, i) => [i, { type: "wall", a: { x: ax, y: ay }, b: { x: bx, y: by }, direction: 0, object: { id: `wall${i}`, door } }])), parent: { initializeEdges() {} } };
    const scene = { tokens, regions: [], levels: new Map([["level", level]]), grid: { size: G, distance: 5, isSquare: true }, dimensions: { sceneRect: { x: 0, y: 0, right: map.width, bottom: map.height } } };
    tokens.push(...heroes.map(h => stands(h, scene, G)));
    globalThis.game = { user: { isGM: !known }, settings: { get() { throw new Error("the default"); } } };
    globalThis.canvas = { scene, visibility: { tokenVision: !!known, testVisibility: () => false }, effects: { visionSources: [], lightSources: [] }, environment: { globalLightSource: {} }, fog: { isPointExplored: ({ x, y }) => !known || !!known(x, y) } };
    const { walkers, stays } = await planTo(tokens.map((doc, i) => ({ doc, from: doc._source, lead: !i })), { x: goal[0], y: goal[1] }, { speed: 6 }), out = {};
    for (const { doc, way, times, why } of walkers) {
      if (way.length !== times.length || times.some((t, k) => !(t >= (times[k - 1] ?? 0)))) throw new Error(`${doc.id}: ${way.length} places, ${times.length} times`);
      out[doc.id] = { way: way.map(p => [p.x + G / 2, p.y + G / 2]), ...(why ? { stopped: why } : {}) };
    }
    for (const { doc, why } of stays) out[doc.id] = { none: true, why: why === "route" ? "No route there" : why };
    return out;
  },
};
