/**
 * The questions put to the table: from a seed a map (builds.mjs) and a number of asks on it, each a whole scenario for
 * play.mjs as plain data, so that any one can be played alone, printed, cut smaller (shrink.mjs) and kept in a file.
 * `ask("17.4")` is the fourth ask on map 17, the same from the same id; `want` turns the dice towards one kind of trouble
 * (../kinds.mjs `hard`). The rules that judge one are rules.mjs.
 *
 * A scenario here: { key: { map, dest, who }, map: { art }, world: { add }, seats, latency, jitter, seed, steps }.
 */
import { seeded } from "../globals.mjs";
import { Key } from "./answer.mjs";
import { BUILDS } from "./builds.mjs";
import { AJAR, Grid, LOCKED, OPEN, SHUT } from "./grid.mjs";

/** Asks on one map (--key <maps>). */
export const ASKS = 12;
/** The longest way an ask sends anybody (squares): half a minute of walking. */
const WALK = 180;
/** Side lengths and how often each is drawn. A huge map costs some twenty times a small one. */
const SIZES = [[10, 3], [14, 3], [20, 4], [28, 3], [40, 2], [60, 1], [100, 0.3], [150, 0.15]];
const BUILD = [["rooms", 4], ["pillars", 3], ["maze", 2], ["thinMaze", 1], ["spiral", 1], ["comb", 1], ["hall", 2], ["tunnel", 2], ["island", 1], ["oneWay", 1], ["terrain", 2]];
/** Who goes where: see `ask`. */
const PEOPLE = [["one", 5], ["large", 1.5], ["party4", 3], ["party8", 2], ["crowd", 1]];
const DESTS = [["there", 6], ["any", 3], ["near", 1], ["foe", 1], ["rock", 0.6], ["crowded", 0.8]];
const OWNERS = ["a", "a", "c", "c", "b", "b", "d", "d"];

/** A map full of walls costs a table seconds a move: these stop growing here (nothing else does). */
const MOST = { thinMaze: 60, maze: 100 };

function dice(seed) {
  const rand = seeded(seed), under = n => Math.floor(rand() * n);
  return { rand, under, pick: list => list[under(list.length)], chance: p => rand() < p,
    weighed: table => { let x = rand() * table.reduce((s, [, w]) => s + w, 0); return table.find(([, w]) => (x -= w) < 0)[0]; },
    take: (list, n) => { const pool = [...list], out = []; while (out.length < n && pool.length) out.push(...pool.splice(under(pool.length), 1)); return out; } };
}

/** The map of a seed: { name, size, grid, from, to }. Now and then a few doors are hung in it. */
export function mapFor(seed, want = {}) {
  const d = dice(Math.imul(seed, 0x9E3779B1) ^ 0x6b657921), name = d.weighed(want.build ?? BUILD), size = Math.min(d.weighed(want.sizes ?? SIZES), (want.most ?? MOST)[name] ?? 150), H = size, W = d.chance(0.25) ? Math.max(10, Math.round(size * 0.7)) : size;
  const { grid, from, to } = BUILDS[name](d.rand, H, W);
  if (name !== "rooms" && d.chance(0.25)) {
    const lines = grid.squares().flatMap(([r, c]) => [[0, 1], [1, 0]].filter(([dr, dc]) => grid.floor(r + dr, c + dc) && grid.line(r, c, dr, dc) === OPEN).map(([dr, dc]) => [r, c, dr, dc]));
    for (const line of d.take(lines, 1 + d.under(3))) grid.setLine(...line, d.pick([AJAR, SHUT, LOCKED]));
  }
  return { name, size, grid, from, to };
}

/** The nearest `n` squares from `from` (as they are walked, corners cut or not) where a token of `size` can stand, one on nobody. */
export function cluster(grid, from, n, size = 1, taken = []) {
  const key = new Key(grid, { size, strict: false }), far = new Key(grid, { strict: false }).walk(from);
  const order = grid.squares().filter(([r, c]) => Number.isFinite(far[grid.i(r, c)])).toSorted((a, b) => far[grid.i(...a)] - far[grid.i(...b)]);
  const out = [], others = [...taken];
  for (const at of order) { if (out.length >= n) break; if (key.free(at, others)) { out.push(at); others.push({ r: at[0], c: at[1], size }); } }
  return out;
}

export function ask(id, want = {}) {
  const [seed, k = 1] = String(id).split(".").map(Number), map = mapFor(seed, want), d = dice(Math.imul(seed, 0x85EBCA6B) ^ Math.imul(k, 0x27D4EB2F));
  const { grid } = map, floor = grid.squares();
  // Every other ask goes the way the map was built for; the rest between squares of its own.
  let from = d.chance(0.6) ? map.from : d.pick(floor), to = d.chance(0.6) ? map.to : d.pick(floor);
  if (d.chance(0.5)) [from, to] = [to, from];
  // A walk of minutes proves nothing a shorter one does not, and costs its frames: at most WALK squares.
  const far = new Key(grid, { strict: false }).walk(from);
  const most = want.walk ?? WALK;
  if (far[grid.i(...to)] > most && Number.isFinite(far[grid.i(...to)])) to = d.pick(floor.filter(at => far[grid.i(...at)] <= most && far[grid.i(...at)] > most / 2));
  let who = d.weighed(want.who ?? PEOPLE);
  if (who === "crowd" && floor.length < 60) who = "party8";
  if (who === "large" && !cluster(grid, from, 1, 2).length) who = "one";
  const add = [], put = (name, at, more = {}) => add.push({ name, at, owner: null, ...more }), taken = () => add.map(t => ({ r: t.at[0], c: t.at[1], size: t.size ?? 1 }));
  const crowd = who === "crowd", names = [], foe = { disposition: -1, type: "npc" };
  if (who === "large") { put("Hero 1", cluster(grid, from, 1, 2)[0], { owner: "a", size: 2 }); names.push("Hero 1"); }
  const n = crowd ? 24 : who === "party4" ? 4 : who === "party8" ? 8 : who === "one" ? 1 : d.pick([1, 1, 4]);
  for (const at of cluster(grid, from, n - names.length, 1, taken())) {
    const i = names.length, name = crowd ? `Mob ${i + 1}` : `Hero ${i + 1}`;
    put(name, at, crowd ? foe : { owner: OWNERS[i] });
    names.push(name);
  }
  // Bystanders nobody moves: foes of the movers, so they stand in the way.
  const other = crowd ? { disposition: 1, type: "character" } : foe, free = () => floor.filter(at => new Key(grid).free(at, taken()));
  let bystanders = 0;
  const stand = at => put(`${crowd ? "Guard" : "Foe"} ${++bystanders}`, at, other);
  if (d.chance(0.45)) for (const at of d.take(free(), 1 + d.under(Math.max(1, Math.min(10, floor.length >> 5))))) stand(at);
  let dest = d.weighed(want.dest ?? DESTS);
  const key = new Key(grid, { strict: false });
  if (dest === "any") { const from0 = new Key(grid, { strict: false }).walk(add[0].at); to = d.pick(floor.filter(at => !(from0[grid.i(...at)] > most) || !Number.isFinite(from0[grid.i(...at)]))) ?? to; }
  if (dest === "near") { const close = [...key.near(add[0].at, 4)].filter(at => key.free(at)); to = close.length ? d.pick(close) : to; }
  if (dest === "rock") { const rocks = []; for (const at of key.near(to, 6)) if (!grid.floor(...at)) rocks.push(at); if (rocks.length) to = d.pick(rocks); else dest = "there"; }
  // A big map: nobody is sent beside a spot minutes away either, where he would go when this one cannot be had.
  if (want.walk) { const far0 = key.walk(add[0].at), long = at => [...key.near(at, 3)].some(x => far0[grid.i(...x)] > most && Number.isFinite(far0[grid.i(...x)])); if (long(to)) to = d.pick(floor.filter(at => far0[grid.i(...at)] <= most && !long(at)).concat([to])); }
  if (dest === "foe" && key.free(to, taken())) stand(to);
  if (dest === "crowded") for (const at of key.near(to, 2)) if (key.free(at, taken()) && d.chance(0.7)) stand(at);
  const party = who === "party4" || who === "party8", menu = party && d.chance(want.menu ?? 0.5);
  const s = { key: { id: `${seed}.${k}`, map: `${map.name} ${grid.H}x${grid.W}`, dest, who }, seed: seed * 101 + k, map: null, world: { add }, seats: ["a"],
    latency: d.pick(want.latency ?? [20, 20, 20, 80, 200]), jitter: d.pick(want.jitter ?? [0, 0, 0, 20, 60]), steps: [] };
  const [lead, ...rest] = names;
  if (menu) s.steps.push({ who: "a", do: "party", to });
  else if (party || crowd || (who === "large" && names.length > 1)) {
    s.seats.push("helper");
    s.steps.push({ who: "helper", do: "control", tokens: names }, { who: "helper", do: "drag", token: lead, with: rest, to, at: 100 });
  } else s.steps.push({ who: "a", do: "drag", token: lead, to });
  // Somebody else gives an order into it, or a door moves while they walk.
  if (party && d.chance(want.again ?? 0.1)) { s.seats.push("b"); s.steps.push({ who: "b", do: "api", to: d.pick(floor), early: 100 + d.under(900) }); }
  const doors = grid.doors();
  if (doors.length && d.chance(want.door ?? 0.15)) { const door = d.pick(doors); s.steps.push({ who: "bot", do: "door", door: door.name, open: door.code !== AJAR, at: 200 + d.under(2500) }); }
  s.map = { art: grid.art() };
  return s;
}

/**
 * Number `n` of the big maps (--big <how many>, --seed big:17): 100 and 150 squares a side, full of walls, ways of up to 500
 * squares, for one token, a Large, 4, 8 and 24; every third with token vision on (60 or 100 squares then, for one or 4:
 * what core's sight costs over so many walls is minutes here). Not in the tiers: a map each.
 */
const BIG = { sizes: [[100, 3], [150, 2]], most: { thinMaze: 100 }, walk: 500, door: 0.2, again: 0, latency: [20, 20, 80], jitter: [0, 0, 20],
  build: [["maze", 4], ["thinMaze", 2], ["spiral", 1], ["comb", 1], ["rooms", 3], ["jail", 3], ["pillars", 2], ["tunnel", 1], ["island", 1], ["oneWay", 1]],
  who: [["one", 4], ["large", 1], ["party4", 3], ["party8", 2], ["crowd", 1]], dest: [["there", 6], ["any", 2], ["rock", 1], ["foe", 1]] };
const SEEN = { ...BIG, sizes: [[60, 1], [100, 1]], most: { thinMaze: 40, maze: 60 }, who: [["one", 3], ["party4", 2]] };
export const bigAsk = n => ({ ...ask(`${90000000 + n}.1`, n % 3 ? BIG : SEEN), ...(n % 3 ? {} : { explored: "all" }) });

/** One order on a map of `build`, from where it was built for to where it goes: `who` one, party4, party8 or crowd (the GM's drag). */
export function onMap(build, size, seed, who, how) {
  const { grid, from, to: end } = BUILDS[build](seeded(seed), size, size, how), far = new Key(grid, { strict: false }).walk(from), long = at => far[grid.i(...at)];
  // At most a minute and a half of walking.
  const to = long(end) <= 550 || !Number.isFinite(long(end)) ? end : grid.squares().reduce((a, b) => (long(b) <= 500 && long(b) > long(a) ? b : a), from), crowd = who === "crowd", n = { one: 1, party4: 4, party8: 8, crowd: 24 }[who];
  const names = Array.from({ length: n }, (_, i) => `${crowd ? "Mob" : "Hero"} ${i + 1}`), add = cluster(grid, from, n).map((at, i) => ({ name: names[i], at, owner: crowd ? null : OWNERS[i], ...(crowd ? { disposition: -1, type: "npc" } : {}) }));
  return { key: { id: `${build}-${how ?? ""}`, map: `${build} ${size}x${size}`, dest: "there", who }, seed, seats: crowd ? ["a", "helper"] : ["a"], map: { art: grid.art() }, world: { add },
    steps: crowd ? [{ who: "helper", do: "control", tokens: names }, { who: "helper", do: "drag", token: names[0], with: names.slice(1), to, at: 100 }]
      : [n > 1 ? { who: "a", do: "party", to } : { who: "a", do: "drag", token: names[0], to }] };
}

/** Nobody can stand where this ask sends its leader, or no way leads there: rock, somebody's square, a closed room. */
export function outOfReach({ world, map, steps }) {
  const grid = Grid.parse(map.art), { to } = steps.find(s => Array.isArray(s.to)), [lead] = world.add;
  if (!grid.floor(...to) || world.add.some(t => t !== lead && t.at[0] === to[0] && t.at[1] === to[1])) return true;
  return !Number.isFinite(new Key(grid, { size: lead.size, strict: false }).walk(lead.at)[grid.i(...to)]);
}
