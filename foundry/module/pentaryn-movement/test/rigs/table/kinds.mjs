/**
 * The categories: every case, named or generated, belongs to exactly one. A named case says so itself (`kind` in
 * cases.mjs) or in NAMED here, or else is sorted by what happens in it (`kindOf`); a generated one, "doors:17", is of
 * the category it was asked of: number 17 of the scenarios with the dice turned towards doors (gen.mjs scenarioOf). And
 * "doors:h17" is number 17 of those on the hard maps, judged by the answer key too (key/asks.mjs, `hard` here).
 */
import { scenarioOf } from "./gen.mjs";
import { ask, outOfReach as beyond } from "./key/asks.mjs";
import { mapOf } from "./maps.mjs";

/** Nothing cuts in, the line is good, the page is quick: only the category's own trouble. */
const CALM = { latency: [20, 20, 60], jitter: [0, 10], slow: 0, events: [[0, 1]] };
const ONE = [[1, 3], [2, 1]], ORDERS = ["party", "api", "gmDrag", "drag"];
const WITH_DOORS = { stations: ["S02", "S07", "S13", "S15"] };

/** A place no token stands in and no route leads to: rock, or a room behind shut doors. */
function outOfReach({ s, kind, floor, hall, under }) {
  const inside = new Set([...floor, ...hall].map(String)), rows = floor.map(c => c[0]), cols = floor.map(c => c[1]);
  const [top, bottom, left, right] = [Math.min(...rows), Math.max(...rows), Math.min(...cols), Math.max(...cols)];
  for (let i = 0; i < 200; i++) { const p = [top + under(bottom - top + 1), left + under(right - left + 1)]; if (!inside.has(String(p))) return p; }
  return null;
}

/** One to three heroes grow to Large, now and then Huge, and stand where there is floor for them in the first room. */
function grow({ s, kind, hall, heroes, take, under, chance, pick }) {
  if (kind === "station") return;
  const { world } = s, G = mapOf(s.map).grid, taken = new Set(), floor = new Set(hall.map(String));
  const cells = ([i, j], n) => Array.from({ length: n * n }, (_, k) => String([i + Math.floor(k / n), j + (k % n)]));
  const at = name => world.at?.[name] ?? world.add?.find(t => t.name === name)?.at ?? (t => t && [Math.round(t.y / G), Math.round(t.x / G)])(mapOf(s.map).tokens.find(t => t.name === name));
  for (const n of [...heroes, ...Object.keys(world.at ?? {})]) taken.add(String(at(n)));
  for (const name of take(heroes, 1 + under(3))) {
    const size = chance(0.15) ? 3 : 2, free = hall.filter(c => cells(c, size).every(x => floor.has(x) && !taken.has(x)));
    if (!free.length) continue;
    const spot = pick(free);
    for (const x of cells(spot, size)) taken.add(x);
    world.at = { ...world.at, [name]: spot };
    world.change = { ...world.change, [name]: { ...world.change?.[name], size } };
  }
}

/** Beside or on somebody who stands there. */
const crowded = ({ s, kind, others, pick, under, chance }) => {
  if (kind === "station" || !others.length || chance(0.4)) return null;
  const who = pick(others), p = s.world.at?.[who] ?? s.world.add?.find(t => t.name === who)?.at;
  return p && [p[0] + under(3) - 1, p[1] + under(3) - 1];
};

/** The same of a hard map: one order on a good line, no second one, no door. */
const STILL = { latency: [20, 20, 80], jitter: [0, 0, 20], again: 0, door: 0 }, PARTY = [["party4", 3], ["party8", 2]];

/** key -> { title, want, hard }: the order is the report's. `hard`: what is asked on the hard maps, where they have something to say to it (`is`: when a map gives it). */
export const KINDS = {
  single: { title: "single drag", want: { ...CALM, order: ["single"] }, hard: { ...STILL, who: [["one", 1]] } },
  group: { title: "group drag", want: { ...CALM, order: ["gmDrag", "drag"] }, hard: { ...STILL, who: [...PARTY, ["crowd", 1]], menu: 0 } },
  party: { title: "party command", want: { ...CALM, order: ["party", "api"] }, hard: { ...STILL, who: PARTY, menu: 1 } },
  doors: { title: "doors", want: { ...CALM, ...WITH_DOORS, order: ORDERS, events: ONE, first: [["door", 1]] }, hard: { ...STILL, build: [["rooms", 1]], door: 1, is: s => s.steps.some(x => x.do === "door") } },
  stopping: { title: "stopping", want: { ...CALM, order: ORDERS, events: ONE, first: [["click", 1]] } },
  tight: { title: "tight places and resting", want: { ...CALM, kind: [["station", 3], ["dungeon", 4], ["vault", 1]], stations: ["S03", "S05", "S06", "S09", "S10", "S13", "S14"], maps: ["tunnel", "corridor2", "hard", "deadEnd"], order: ORDERS, place: crowded }, hard: { ...STILL, build: [["maze", 2], ["thinMaze", 1], ["spiral", 1], ["comb", 1], ["tunnel", 2]] } },
  large: { title: "large creatures", want: { ...CALM, stations: ["S02", "S05", "S13", "S16"], order: [...ORDERS, "single"], change: grow }, hard: { ...STILL, who: [["large", 1]], is: s => s.world.add[0].size === 2 } },
  changes: { title: "changes while a move is on its way", want: { ...CALM, order: ORDERS, events: ONE, first: [["again", 3], ["undo", 1], ["follow", 0.5]] }, hard: { ...STILL, who: PARTY, again: 1, is: s => s.steps.some(x => x.do === "api") } },
  line: { title: "slow line", want: { ...CALM, latency: [200, 300, 400], jitter: [30, 100, 150], order: ORDERS, events: [[0, 1], [1, 3], [2, 1]], first: [["offline", 2], ["click", 2], ["door", 1], ["again", 1]] }, hard: { latency: [200, 300], jitter: [20, 60, 100] } },
  page: { title: "slow or hidden page", want: { ...CALM, slow: 0.6, order: ORDERS, events: ONE, first: [["hide", 2], ["click", 1]] } },
  people: { title: "joining and leaving", want: { ...CALM, order: ORDERS, events: ONE, first: [["reload", 2], ["leave", 1], ["offline", 1]] } },
  fights: { title: "fights", want: { ...CALM, stations: ["S16", "S16:fight", "S11", "S01"], order: [...ORDERS, "single"], events: ONE, first: [["fight", 1]] } },
  maps: { title: "several maps", want: { ...CALM, order: ORDERS, events: ONE, first: [["view", 1]] } },
  unreachable: { title: "unreachable", want: { ...CALM, kind: [["vault", 1], ["dungeon", 1]], order: [...ORDERS, "single"], place: outOfReach }, hard: { ...STILL, dest: [["there", 2], ["any", 2], ["foe", 1], ["rock", 2]], is: beyond } },
};
export const KEYS = Object.keys(KINDS);
export const HARD = KEYS.filter(k => KINDS[k].hard);

/** Named cases whose steps do not say it. */
const NAMED = {
  V01: "single", V02: "tight", V04: "group", V05: "group", V06: "party", V07: "doors", V08: "unreachable", V10: "unreachable", V11: "tight", V12: "large", V14: "party", V22: "party", V23: "party", V25: "tight", V26: "party",
  V18: "changes", MARKS: "single", MOUTH: "large", AGAIN: "changes", TWICE: "party", V17: "page", DOOR: "doors",
};

/** The category of a scenario by what happens in it: the rarest trouble names it. */
export function kindOf({ kind, map, world = {}, steps = [], latency = 20, jitter = 0, cpu = 0 }) {
  if (kind in KINDS) return kind;
  const has = (...what) => steps.some(s => what.includes(s.do)), [order] = steps.filter(s => ["party", "api", "drag"].includes(s.do));
  if (has("fight", "turn")) return "fights";
  if (has("reload", "leave", "sit") || steps.some(s => s.do === "offline" && s.ms >= 5000)) return "people";
  if (has("view", "activate")) return "maps";
  if (has("hide") || cpu > 0.25) return "page";
  if (latency >= 200 || jitter >= 100 || has("offline")) return "line";
  if (has("click", "clickUnder", "clickDoor")) return "stopping";
  if (has("door")) return "doors";
  if (has("undo", "follow", "put", "wall", "hurt", "dim") || steps.filter(s => ["party", "api", "drag"].includes(s.do)).length > 1) return "changes";
  if ([...Object.values(world.change ?? {}), ...(world.add ?? []).filter(t => t.owner)].some(c => c.size > 1)) return "large";
  if (steps.some(s => s.do === "select" && s.tokens.length > 1)) return "group";
  return !order ? "party" : order.do !== "drag" ? "party" : order.with?.length ? "group" : "single";
}
/** ... and of a named case. */
export const kindOfCase = (id, c) => c.kind ?? NAMED[id] ?? kindOf(c.runs[0]);

/** Who looks at another map has no hand on this one meanwhile: what they were to do here goes, and every other time they come back. */
function backAgain({ seed, steps }) {
  const { who, at } = steps.find(s => s.do === "view");
  return [...steps.filter((s, i) => !i || s.do === "view" || s.who !== who), ...(seed % 2 ? [{ who, do: "view", scene: "table", at: at + 3000 }] : [])];
}

/** Token vision on and the whole map explored, as in a real game: every fourth of each kind (the second, so that a glance has one). */
const seeing = (s, n) => (n % 4 === 2 && !s.explored ? { ...s, explored: "all" } : s);

/** Scenario number `n` of a category. Its seed leads to it and to nothing else. */
export function scenarioIn(key, n) {
  const { want } = KINDS[key], k = KEYS.indexOf(key) + 1;
  for (let turn = 0; ; turn++) {
    const s = scenarioOf(k * 1e7 + n * 20 + turn, want);
    // A map without a door, or nobody to give a second order: the next one.
    if (turn < 19 && ((key === "doors" && !s.steps.some(x => x.do === "door")) || (key === "changes" && s.steps.length < 2))) continue;
    if (key === "maps") s.steps = backAgain(s);
    return seeing({ ...s, kind: key }, n);
  }
}

/** Ask number `n` of a category on the hard maps: one map for each. */
export function askIn(key, n) {
  const { hard } = KINDS[key], k = KEYS.indexOf(key) + 1;
  for (let turn = 0; ; turn++) {
    const s = ask(`${k * 1e6 + n * 20 + turn}.1`, hard);
    if (turn === 19 || !hard.is || hard.is(s)) return seeing({ ...s, kind: key }, n);
  }
}
