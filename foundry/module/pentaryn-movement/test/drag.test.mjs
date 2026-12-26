/** One dragged token and the ruler's steps (way/drag.mjs): what a step costs on a crowded map, and what letting go does. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { install, uninstall } from "../way/drag.mjs";

const M = "pentaryn-movement", G = 100;

/** A page with a hero, thirty others and the drag installed on it. `fire(hook, ...)`; `stub.stops(edge)`: core's word on a wall; `said`: what was logged. */
function page() {
  const read = { followers: 0, maps: 0 }, stub = { stops: () => true }, said = [], hooks = {};
  const scene = { id: "s", grid: { isSquare: true, size: G, distance: 5 }, dimensions: { sceneRect: { x: 0, y: 0, width: 1000, height: 1000, right: 1000, bottom: 1000 } }, walls: [], regions: [], initializeEdges() { read.maps++; } };
  const level = { parent: scene, edges: new Map() };
  scene.levels = new Map([["l", level]]);
  class Token {
    findMovementPath(points) { return { result: points, promise: Promise.resolve(points), cancel() {} }; }
    createTerrainMovementPath(points) { return points; }
    measureMovementPath() { return { cost: 5 }; }
    recalculatePlannedMovementPath() {}
    _prepareDragLeftDropUpdates() { return "written"; }
  }
  const token = (id, x, y, leader = "") => {
    const doc = { id, actorId: id, actorLink: false, parent: scene, disposition: 1, hidden: false, movementAction: "walk", _source: { x, y, width: 1, height: 1, elevation: 0, level: "l" }, actor: null,
      flags: { get [M]() { read.followers++; return { leader }; } },
      getCenterPoint: p => ({ x: p.x + G / 2, y: p.y + G / 2 }) };
    doc.actor = { flags: {}, statuses: new Set(), system: {}, effects: [] };
    doc.object = Object.assign(new Token(), { document: doc, mouseInteractionManager: { interactionData: { contexts: { one: {} } } } });
    return doc;
  };
  const hero = token("hero", 100, 100), others = Array.from({ length: 30 }, (_, i) => token(`t${i}`, 100 + (i % 8) * G, 500 + Math.floor(i / 8) * G));
  scene.tokens = new Map([hero, ...others].map(d => [d.id, d]));
  scene.tokens[Symbol.iterator] = function () { return this.values(); };
  const before = { game: globalThis.game, canvas: globalThis.canvas, CONFIG: globalThis.CONFIG, CONST: globalThis.CONST, Float32Array: globalThis.Float32Array };
  globalThis.game = { user: { isGM: true }, settings: { get: (_m, key) => ({ pathfinding: "everyone", assist: true })[key] }, combats: [], time: { serverTime: 0 }, paused: false, socket: { connected: true }, keyboard: { isModifierActive: () => false } };
  globalThis.canvas = { scene, dimensions: scene.dimensions, mousePosition: { x: 850, y: 150 }, tokens: { _draggedToken: hero.object, controlled: [] }, visibility: { tokenVision: false }, level: { id: "l" } };
  globalThis.CONFIG = { specialStatusEffects: { DEFEATED: "dead" }, Token: { objectClass: Token, movement: { defaultSpeed: 30 } }, Canvas: { polygonBackends: { move: class { initialize() {} _testEdgeInclusion(edge) { return stub.stops(edge); } } } } };
  globalThis.CONST = { EDGE_DIRECTION_MODES: { BOTH: 0 }, WALL_DOOR_TYPES: { DOOR: 1 }, WALL_DOOR_STATES: { OPEN: 1 }, TOKEN_DISPOSITIONS: { SECRET: -2 } };
  const walks = [];
  install({ on(name, fn) { hooks[name] = fn; }, once() {} }, { late: true, expose() {}, log: { warn(...what) { said.push(what); } }, exposed: { dropped(...given) { walks.push(given); return "order"; }, bring() {} } });
  return { hero, scene, level, stub, read, said, walks, fire: (name, ...what) => hooks[name](...what), ask: (...points) => hero.object.findMovementPath(points, {}).promise, end() { uninstall(); Object.assign(globalThis, before); } };
}

test("a ruler step asks once who follows the dragged token, however many stand on the map; letting go lays out no sheet", async () => {
  const { hero, scene, read, walks, fire, end } = page(), plain = globalThis.Float32Array;
  try {
    const answer = await hero.object.findMovementPath([{ x: 100, y: 100 }, { x: 800, y: 100 }], {}).promise;
    assert.deepEqual(answer.at(-1), { x: 800, y: 100 });
    assert.ok(read.followers <= scene.tokens.size, `${read.followers} reads of who follows whom for ${scene.tokens.size} tokens`);
    // The map is laid out once in a drag, however many steps the pointer takes; the next drag lays it out anew.
    let laid = 0;
    globalThis.Float32Array = class extends plain { constructor(...args) { super(...args); laid++; } };
    const { interactionData } = hero.object.mouseInteractionManager, step = async x => (await hero.object.findMovementPath([{ x: 100, y: 100 }, { x, y: 130 }], {}).promise).at(-1);
    for (const x of [300, 420, 510, 640]) assert.deepEqual(await step(x), { x, y: 130 });
    assert.equal(laid, 0);
    interactionData.contexts = { one: {} };
    for (const x of [300, 420]) assert.deepEqual(await step(x), { x, y: 130 });
    assert.equal(laid, 1);
    globalThis.Float32Array = plain;
    // Let go: the way is known already, so the map is not laid out in tiny squares again (on a big one the page stood still for it).
    let sheets = 0;
    globalThis.Float32Array = class extends plain { constructor(...args) { super(...args); sheets++; } };
    const place = x => ({ x, y: 100, action: "walk" });
    assert.equal(fire("preMoveToken", hero, { method: "dragging", origin: place(100), passed: { waypoints: [place(800)] }, pending: { waypoints: [] }, constrainOptions: {} }, {}), false);
    assert.equal(walks[0][2].length, 2);
    assert.equal(sheets, 0);
  } finally { end(); }
});

test("the same places asked anew with another action: the way has that one", async () => {
  const { ask, end } = page();
  try {
    const to = action => [{ x: 100, y: 100, action }, { x: 640, y: 130, action }];
    assert.ok((await ask(...to("walk"))).every(p => p.action === "walk"));
    const way = await ask(...to("fly"));
    assert.ok(way.length > 1 && way.slice(1).every(p => p.action === "fly"), JSON.stringify(way));
  } finally { end(); }
});

test("an error as the way is looked for: Foundry's own path, each time it is asked, and one line in the log", async () => {
  const { ask, level, stub, said, end } = page(), points = [{ x: 100, y: 100 }, { x: 640, y: 130 }];
  try {
    level.edges.set("w", { type: "wall", a: { x: 300, y: 0 }, b: { x: 300, y: 50 }, direction: 0 });
    stub.stops = () => { throw new Error("no such edge"); };
    for (let n = 0; n < 2; n++) assert.deepEqual(await ask(...points), points);
    assert.equal(said.length, 1);
  } finally { end(); }
});

test("letting go reads the map once: for whether the way is still open, and for the walk", async () => {
  const { hero, read, walks, fire, ask, end } = page(), place = x => ({ x, y: 100, action: "walk" });
  try {
    const foundPath = await ask(place(100), place(800)), { interactionData } = hero.object.mouseInteractionManager;
    interactionData.contexts.hero = Object.assign(interactionData.contexts.one, { foundPath, destination: foundPath.at(-1) });
    delete interactionData.contexts.one;
    read.maps = 0;
    assert.equal(hero.object._prepareDragLeftDropUpdates({ interactionData }), "written");
    assert.equal(fire("preMoveToken", hero, { method: "dragging", origin: place(100), passed: { waypoints: [place(800)] }, pending: { waypoints: [] }, constrainOptions: {} }, {}), false);
    assert.equal(walks.length, 1);
    assert.equal(read.maps, 1);
  } finally { end(); }
});
