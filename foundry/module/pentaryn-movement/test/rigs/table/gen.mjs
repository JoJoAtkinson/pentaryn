/**
 * A scenario out of a seed: a map (the vault with its doors anyhow, a station, a generated dungeon), some heroes and
 * bystanders, who is there, how good their lines are, one order (Move party here, a group or a single drag) and up to
 * three things that cut into it. Plain data for play.mjs, the same from the same seed; and `smaller`, the simpler
 * scenarios to try when one fails. `want` turns the dice towards one kind of trouble (kinds.mjs); without it a seed
 * gives what it always gave.
 */
import { MAPS, vault } from "./made.mjs";
import { seeded } from "./globals.mjs";
import { mapOf, stationIds } from "./maps.mjs";

const OWNERS = ["a", "a", "c", "c", "b", "b", "d", "d"];

export function scenarioOf(seed, want = {}) {
  const random = seeded(Math.imul(seed, 0x9E3779B1)), under = n => Math.floor(random() * n), pick = list => list[under(list.length)], chance = p => random() < p;
  const weighed = table => { let x = random() * table.reduce((s, [, w]) => s + w, 0); return table.find(([, w]) => (x -= w) < 0)[0]; };
  const take = (list, n) => { const pool = [...list], out = []; while (out.length < n && pool.length) out.push(...pool.splice(under(pool.length), 1)); return out; };

  const kind = weighed(want.kind ?? [["vault", 4], ["dungeon", 4], ["station", 3]]);
  const world = {}, s = { seed, map: null, world, seats: ["a"], latency: pick(want.latency ?? [20, 20, 60, 120, 200, 300]), jitter: pick(want.jitter ?? [0, 10, 30, 100]) };
  if (chance(want.slow ?? 0.2)) s.cpu = 0.4;
  let floor, hall, heroes, others = [], doors;
  if (kind === "vault") {
    const v = vault(random);
    s.map = "vault";
    world.doors = Object.fromEntries(v.doors.map(d => [d.id, d.open ? 1 : 0]));
    floor = v.rooms.B.map(c => [c.i, c.j]);
    hall = v.rooms.A.map(c => [c.i, c.j]);
    heroes = Array.from({ length: 1 + under(8) }, (_, i) => `Hero ${i + 1}`);
    world.heroes = heroes.length;
    if (chance(0.3)) { const from = take(floor.filter(([i, j]) => i % 2 && j % 2), heroes.length); world.at = Object.fromEntries(from.map((p, i) => [heroes[i], p])); }
    others = Array.from({ length: under(6) }, (_, i) => `MT ${i + 1}`);
    world.without = Array.from({ length: 16 - others.length }, (_, i) => `MT ${16 - i}`);
    const free = floor.filter(([i, j]) => !Object.values(world.at ?? {}).some(p => p[0] === i && p[1] === j));
    world.at = { ...world.at, ...Object.fromEntries(take(free, others.length).map((p, i) => [others[i], p])) };
    doors = v.doors.map(d => d.id);
  } else if (kind === "dungeon") {
    s.map = { sim: pick(want.maps ?? Object.keys(MAPS)), seed: under(1000) };
    const map = mapOf(s.map), { A, B } = map.rooms;
    const from = take(A, 1 + under(8)), there = take(B, under(5));
    heroes = from.map((_, i) => `Hero ${i + 1}`);
    others = there.map((_, i) => `Guard ${i + 1}`);
    world.add = [...from.map((at, i) => ({ name: heroes[i], owner: OWNERS[i], at })), ...there.map((at, i) => ({ name: others[i], owner: null, at, ...(chance(0.6) ? { disposition: -1, type: "npc" } : {}) }))];
    floor = Object.values(map.rooms).flat();
    hall = A;
    doors = Object.keys(map.doors);
  } else {
    const id = pick(want.stations ?? stationIds().filter(x => x !== "S04"));
    s.map = id;
    const map = mapOf(s.map);
    heroes = map.tokens.filter(t => t.owner && !t.hidden).map(t => t.name);
    others = map.tokens.filter(t => !t.owner).map(t => t.name);
    if (!heroes.length) heroes = others;                     // the crowd: the GM's
    floor = Object.keys(map.points);
    doors = Object.keys(map.doors);
    if (id === "S08") s.explored = "seen";
  }
  if (kind !== "station" && chance(0.1)) world.change = { [pick(heroes)]: pick([{ statuses: ["grappled"] }, { follow: "never" }, { hidden: true }, { statuses: ["dead"] }]) };

  want.change?.({ s, kind, floor, hall, heroes, pick, take, under, chance });
  const mine = kind === "station" ? mapOf(s.map).tokens.filter(t => t.owner === "a").map(t => t.name) : heroes.filter((_, i) => OWNERS[i] === "a");
  const alive = mine.length > 0, orders = Object.entries({ party: alive ? 5 : 0, api: alive ? 2 : 0, gmDrag: heroes.length > 1 ? 3 : 0, drag: alive ? 2 : 0, single: alive ? 2 : 0 }), wanted = orders.filter(([k]) => !want.order || want.order.includes(k));
  const order = weighed(wanted.some(([, w]) => w) ? wanted : orders);
  const place = () => (chance(0.08) && others.length && kind !== "station" ? pick([world.at?.[pick(others)], world.add?.find(t => t.name === pick(others))?.at].filter(Boolean)) ?? pick(floor) : pick(floor)), to = want.place?.({ s, kind, floor, hall, heroes, others, pick, under, chance }) ?? place();
  if (order === "gmDrag") { s.seats.push("helper"); const [lead, ...rest] = take(heroes, 2 + under(heroes.length - 1)); s.steps = [{ who: "helper", do: "drag", token: lead, with: rest, to }]; }
  else if (order === "party" || order === "api") s.steps = [{ who: "a", do: order, to }];
  else s.steps = [{ who: "a", do: "drag", token: mine[0], ...(order === "drag" && mine[1] ? { with: [mine[1]] } : {}), to, ...(chance(0.3) ? { settle: under(300) } : {}) }];

  for (const p of ["b", "c"]) if (chance(0.4)) s.seats.push(p);
  if (chance(0.12)) s.seats.push("chief");
  const owns = p => (kind === "station" ? mapOf(s.map).tokens.filter(t => t.owner === p).map(t => t.name) : heroes.filter((_, i) => OWNERS[i] === p)), who = s.seats.filter(p => p.length === 1), players = who.filter(p => owns(p).length);
  const events = {
    door: () => ({ who: chance(0.6) ? "bot" : pick(who), do: "door", door: pick(doors), open: chance(0.3) }),
    click: () => { const w = players.length ? pick(players) : "chief", token = pick(["a", "chief"].includes(w) ? heroes : owns(w)); return { who: w, do: "click", token, when: { walking: token, squares: 0.3 + 3 * random() } }; },
    again: () => ({ who: pick(players), do: "api", to: place() }),
    fight: () => ({ who: "bot", do: "fight" }),
    offline: () => ({ who: pick(who), do: "offline", ms: 200 + under(7000) }),
    reload: () => ({ who: pick(who), do: "reload" }),
    hide: () => ({ who: "a", do: "hide", ms: 1000 + under(8000) }),
    follow: () => ({ who: pick(who), do: "follow", on: false }),
    undo: () => ({ who: s.steps[0].who, do: "undo" }),
    leave: () => ({ who: pick(["bot", ...who]), do: "leave" }),
    view: () => ({ who: pick(who), do: "view", scene: chance(0.8) ? "elsewhere" : "table" }),
  };
  if (!players.length && !s.seats.includes("chief")) s.seats.push("chief");
  const n = weighed(want.events ?? [[0, 3], [1, 4], [2, 2], [3, 1]]), odds = { door: doors.length ? 5 : 0, click: 4, again: players.length ? 2 : 0, fight: 1, offline: 1, reload: 1, hide: 1, follow: 0.5, undo: kind === "station" ? 0 : 0.7 };
  for (let i = 0; i < n; i++) {
    // The first is of the wanted kind, the others whatever comes.
    const first = i || !want.first ? [] : want.first.filter(([k]) => odds[k] !== 0), what = weighed(first.length ? first : Object.entries(odds));
    const e = events[what]();
    s.steps.push(e.when ? e : { ...e, at: under(chance(0.6) ? 2500 : 8000) });
  }
  // Nobody but a GM sees a hidden token, let alone drags it.
  const hid = Object.keys(world.change ?? {}).find(n => world.change[n].hidden), first = s.steps[0];
  if (hid && first.who === "a" && first.do === "drag" && [first.token, ...(first.with ?? [])].includes(hid)) delete world.change;
  return s;
}

/** Every scenario one step simpler than this one, the biggest cuts first. */
export function smaller(s) {
  const out = [], w = s.world ?? {}, put = change => out.push({ ...structuredClone(s), ...change }), world = change => put({ world: { ...structuredClone(w), ...change } });
  s.steps.forEach((_, i) => { if (i) put({ steps: s.steps.toSpliced(i, 1) }); });
  for (const p of s.seats) if (!s.steps.some(x => x.who === p)) put({ seats: s.seats.filter(x => x !== p) });
  const used = n => s.steps.some(x => x.token === n || x.with?.includes(n) || x.tokens?.includes(n));
  const lead = "Hero 1";
  if (w.add) for (const t of w.add) if (t.name !== lead && !used(t.name)) world({ add: w.add.filter(x => x !== t) });
  if (s.map === "vault") {
    if (w.heroes > 1 && !used(`Hero ${w.heroes}`)) world({ heroes: w.heroes - 1 });
    for (const n of Object.keys(w.at ?? {})) if (n.startsWith("MT") && !w.without.includes(n)) world({ without: [...w.without, n] });
    if (Object.keys(w.at ?? {}).some(n => n.startsWith("Hero"))) world({ at: Object.fromEntries(Object.entries(w.at).filter(([n]) => n.startsWith("MT"))) });
  }
  s.steps.forEach((x, i) => { if (x.with?.length > 1) for (const n of x.with) put({ steps: s.steps.with(i, { ...x, with: x.with.filter(y => y !== n) }) }); });
  if (w.change) world({ change: undefined });
  if (s.explored) put({ explored: undefined });
  if (s.jitter) put({ jitter: 0 });
  if (s.latency !== 20) put({ latency: 20 });
  if (s.cpu) put({ cpu: undefined });
  return out;
}
