/**
 * An extreme maze at the table (../table/play.mjs): its map as ../table/maps.mjs makes them, and an ask as a scenario of the new core's
 * (extreme.cases.mjs plays them). `"extreme:jail:2"`, `"extreme:helix:4:7"` (difficulty 4, seed 7);
 * `"extreme:jail:2:1:sealed"` the twin without a way, `"...:crack"` the one with a crack in a wall: `scenario` names them so.
 */
import { Answers, asksOf, crackOf } from "./asks.mjs";
import { make } from "./mazes.mjs";
import { GRID, cracked } from "./walls.mjs";

const parse = spec => { const [, name, d = 1, seed = 1, twin] = spec.split(":"); return { map: make(name, +d, +seed), twin }; };

/** The one door stands open and is called "ahead". */
export function extremeMap(spec) {
  const { map, twin } = parse(spec), crack = twin === "crack" ? crackOf(map, new Answers(map)) : null, id = `door${"1".padStart(12, "0")}`, wall = c => ({ c, move: 20, sight: 20 }), at = ([x, y]) => ({ x, y });
  return { name: spec, grid: GRID, width: map.width, height: map.height, padding: 0, walls: [...cracked(map.walls, crack).map(wall), ...(twin === "sealed" ? [wall(map.seal)] : []), { ...wall(map.door), _id: id, door: 1, ds: 1 }],
    doors: { ahead: id }, regions: [], points: { start: at(map.start), goal: at(map.goal) }, tokens: [] };
}

/**
 * The ask `id` as a scenario: who stands where, the order, and what happens halfway (`early` ms, by the shortest way at
 * `speed` squares a second). Heroes 1 to 4 have a player each, of whom `seats` are there; the others are of the party and
 * nobody's, so the GM's page moves them. `far`: the longest walk (ms), for whoever has to wait for its end.
 */
export function scenario(spec, id, { speed = 6, seats = ["a", "b"] } = {}) {
  const { map } = parse(spec), [ask] = asksOf(map, new Answers(map), [id]), one = ask.heroes.length === 1, at = ([x, y]) => ({ x: Math.round(x), y: Math.round(y) });
  const walk = (1000 * Math.max(0, ...ask.heroes.map(h => h.far[1]).filter(Number.isFinite))) / GRID / speed, go = to => ({ who: "a", do: "go", how: one ? "here" : "follow", to: at(to) }), early = Math.round((ask.then?.share ?? 0) * walk);
  return { engine: "core", map: ask.sealed || ask.crack ? `extreme:${map.name}:${map.difficulty}:${map.seed}:${id}` : spec, seed: map.seed, seats: one ? ["a"] : seats, longest: Math.round(180000 + 3 * walk),
    world: { party: ask.heroes.slice(4).map(h => h.id), add: ask.heroes.map(({ id: name, at: [x, y] }, i) => ({ name, owner: "abcd"[i] ?? null, at: [y / GRID - 0.5, x / GRID - 0.5] })) },
    steps: [go(ask.goal), ...(ask.then?.goal ? [{ ...go(ask.then.goal), early }] : ask.then?.shut ? [{ who: "bot", do: "door", door: "ahead", open: false, early }] : [])],
    expect: ask.sealed ? { none: true, told: { a: "No route" } } : ask.then ? {} : { arrive: ask.heroes.map(h => h.id) } };
}
