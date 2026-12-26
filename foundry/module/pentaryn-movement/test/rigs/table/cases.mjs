/**
 * The named cases: the live vault matrix V01-V26 (plan context/plans/movement-party-2026-12.md section 6.3, driver
 * automation/browser-test/movement-playground/vault/matrix.py) with the same places, people and expectations, and
 * whatever else is worth a name. `runs`: the scenarios (play.mjs), `check(report, i)`: what `expect` cannot say, as a
 * list of complaints. `found`: the run shows an open bug of FOUND.md, and is expected to fail. The general rules (judge.mjs) hold for every run. A new case is an entry here.
 */
import { readFileSync } from "node:fs";
import { onMap } from "./key/asks.mjs";

const fixture = name => JSON.parse(readFileSync(new URL(`../../../../../../automation/browser-test/movement-playground/vault/fixtures/${name}.json`, import.meta.url), "utf8"));
const NW = [11, 16], CARPET = [39, 12], NE = [16, 33], SOUTH = [40, 22];
const HEROES = [1, 2, 3, 4, 5, 6, 7, 8].map(n => `Hero ${n}`), MTS = Array.from({ length: 16 }, (_, i) => `MT ${i + 1}`), FOLLOWERS = HEROES.slice(1);
const but = (...out) => FOLLOWERS.filter(n => !out.includes(n));
const party = (to, more = {}) => ({ who: "a", do: "party", to, ...more });
const all = (names, places) => Object.fromEntries(names.map((n, i) => [n, places[i]]));

const ROOMS = `
  ###############
  #1.2...#......#
  #......#......#
  #3.4...+....x.#
  #......#......#
  ###############`;

const LANE = "\n###############\n#.............#\n###############", field = w => `\n${"#".repeat(w + 2)}${`\n#${".".repeat(w)}#`.repeat(5)}\n${"#".repeat(w + 2)}`, FIELD = field(14);
const LONG = `\n${"#".repeat(41)}\n#${".".repeat(30)}+${".".repeat(8)}#\n${"#".repeat(41)}`;
/** A hall, a way down at its end, another hall below: whoever stands in the second is out of sight in the first. */
const BEND = "\n##########\n#........#\n#######..#\n#........#\n#........#\n##########";
const hero = (n, at, more = {}) => ({ name: `Hero ${n}`, owner: "a", at, ...more }), npc = (name, at, more = {}) => ({ name, owner: null, type: "npc", disposition: -1, at, ...more });
const drag = (who, token, to, more = {}) => ({ who, do: "drag", token, to, ...more });

/** Squares walked by the first order of a token, a diagonal counting one (the 2024 rule). */
const walked = (r, name) => { const G = r.map.grid, route = r.moves.find(m => m.name === name)?.route ?? []; return route.slice(1).reduce((sum, p, i) => sum + Math.max(Math.abs(p.x - route[i].x), Math.abs(p.y - route[i].y)) / G, 0); };
const sq = (r, name) => [r.end[name].y / r.map.grid, r.end[name].x / r.map.grid];
const inCarpetRoom = (r, name) => { const [row, col] = sq(r, name); return col < 15 && row >= 37 && row <= 41; };
const inNorth = (r, name) => sq(r, name)[0] < 18;

const MAPS = JSON.parse(readFileSync(new URL("key/found.json", import.meta.url), "utf8"));

export const CASES = {
  V01: { title: "one token across the whole map, by a route within 10 % of the shortest",
    runs: [["vault", NW, 28], ["vault:open", NE, 25]].map(([map, to, best]) => ({ map, best, steps: [{ who: "a", do: "drag", token: "Hero 1", to }], expect: { exact: { "Hero 1": to } } })),
    check: r => { const w = walked(r, "Hero 1"); return w > r.scenario.best * 1.1 + 0.5 ? [`${w.toFixed(1)} squares, the shortest is ${r.scenario.best}`] : []; } },
  V02: { title: "one token out of 30 tight squares into the NE and carpet rooms",
    get runs() { return fixture("pre").tight30.map((from, i) => ({ map: "vault:open", world: { at: { "Hero 1": from } }, steps: [{ who: "a", do: "drag", token: "Hero 1", to: i % 2 ? CARPET : NE }], expect: { exact: { "Hero 1": i % 2 ? CARPET : NE } } })); } },
  V03: { title: "a party of eight across the whole map, a monster beside the leader stays (V13: the other players are not there)",
    runs: [{ map: "vault", world: { at: { "MT 1": [34, 19] } }, steps: [party(NW)], expect: { arrive: FOLLOWERS, stay: ["MT 1"], exact: { "Hero 1": NW } } }] },
  V04: { title: "24 tokens a GM selected, there and back",
    get runs() {
      const { hall16, nw24 } = fixture("blocks"), move = to => [{ who: "helper", do: "select", tokens: [...HEROES, ...MTS] }, { who: "helper", do: "party", to, at: 300 }], expect = { arrive: [...HEROES, ...MTS] };
      return [{ map: "vault", seats: ["helper"], world: { at: all(MTS, hall16) }, steps: move(NW), expect }, { map: "vault", seats: ["helper"], world: { at: all([...HEROES, ...MTS], nw24) }, steps: move([33, 21]), expect }];
    } },
  GM: { title: "the GM's Move party here with nobody selected, and with one hero: the party goes, the monsters he made stay",
    runs: [null, "Hero 1"].map(one => ({ map: "vault", seats: ["chief"], world: { at: { "MT 1": [34, 19], "MT 2": [32, 21] } }, steps: [...(one ? [{ who: "chief", do: "select", tokens: [one] }] : []), { who: "chief", do: "party", to: NW, at: 300 }], expect: { arrive: FOLLOWERS, stay: ["MT 1", "MT 2"] } })) },
  V05: { title: "four and eight into the carpet room and the NE room, by the GM's drag and by the menu",
    runs: [...[[4, CARPET], [8, CARPET], [8, NE]].map(([n, to]) => ({ map: "vault:open", seats: ["helper", "a"], steps: [{ who: "helper", do: "drag", token: "Hero 1", with: HEROES.slice(1, n), to }], expect: { arrive: HEROES.slice(1, n) } })),
      ...[CARPET, NE].map(to => ({ map: "vault:open", steps: [party(to)], expect: { arrive: FOLLOWERS } }))],
    check: r => (r.moves.filter(m => !m.stop).length < r.orders[0].members.length ? ["somebody was left"] : []) },
  V06: { title: "the long way round to (40, 22), the stair doors shut", runs: [{ map: "vault:open", world: { doors: { stairW: 0, stairE: 0 } }, steps: [party(SOUTH)], expect: { arrive: FOLLOWERS } }] },
  V07: { title: "a shut door is told, then opened and tried again",
    runs: [{ map: "vault:open", world: { doors: { carpet: 0 } }, steps: [party(CARPET), { who: "bot", do: "door", door: "carpet", open: true, at: 1500 }, party(CARPET, { at: 3000 })], expect: { arrive: HEROES, told: { a: "No route there: a door is shut" } } }],
    check: r => (r.moves.some(m => m.at < r.orders[1].at) ? ["somebody moved while the door was shut"] : []) },
  V08: { title: "locked doors are never crossed", runs: [{ map: "vault", steps: [party(NE)], expect: { none: true, told: { a: "No route there" } } }] },
  V09: { title: "a door shut mid-walk cuts everybody still outside, the GM's walkers too",
    runs: [2200, 1600, 800].map((at, i) => ({ map: "vault:open", steps: [party(CARPET), { who: "bot", do: "door", door: "carpet", open: false, at }] })),
    check: r => HEROES.filter(n => inCarpetRoom(r, n) && !(r.tracks[n] ?? []).some(([t, x]) => t <= r.steps[1].until + 200 && x < 2250)).map(n => `${n} is in the room, and had not passed the door when it shut`) },
  V10: { title: "a drop in rock, on a curved edge and at (40, 10) snaps within 3 squares or is refused",
    get runs() { return [[40, 10], ...fixture("pre").rocks].flatMap(to => ["vault", "vault:open"].map(map => ({ map, steps: [{ who: "a", do: "drag", token: "Hero 1", to }], to }))); },
    check: r => { const [row, col] = sq(r, "Hero 1"), [i, j] = r.scenario.to, off = Math.max(Math.abs(row - i), Math.abs(col - j)), stayed = row === 34 && col === 20;
      return stayed ? (/No route there/.test(r.toasts.a.join()) ? [] : ["did not move, and was not told"]) : off > 3.01 ? [`ended ${off.toFixed(1)} squares from the drop`] : []; } },
  V11: { title: "a crowded room: the farthest stay and are named",
    runs: [{ map: "vault:open", world: { at: { ...all(MTS, MTS.map((_, i) => [37 + Math.floor(i / 5), 10 + (i % 5)])), "MT 16": [40, 15] } }, steps: [party([40, 13])], expect: { arrive: FOLLOWERS, stay: MTS } }] },
  V12: { title: "a Large follower at a door too narrow for it stays and is named",
    runs: [{ map: "vault:open", world: { change: { "Hero 8": { size: 2 } }, at: { "Hero 8": [32, 25] } }, steps: [party(CARPET)], expect: { arrive: but("Hero 8"), stay: ["Hero 8"], named: ["Hero 8"] } }] },
  V14: { title: "a lone wolf's tokens stay, and are no news", runs: [{ map: "vault", seats: ["a", "c"], world: { follow: { c: false } }, steps: [party(NW)], expect: { arrive: but("Hero 3", "Hero 4"), stay: ["Hero 3", "Hero 4"], unnamed: ["Hero 3", "Hero 4"] } }] },
  V15: { title: "a player looking at another scene: their tokens here follow", runs: [{ map: "vault", seats: ["a", "b"], steps: [{ who: "b", do: "view", scene: "elsewhere" }, party(NW, { at: 500 })], expect: { arrive: FOLLOWERS } }] },
  V16: { title: "no GM there: the player's own tokens go, and a notice says so",
    runs: [{ map: "vault", steps: [{ who: "bot", do: "leave" }, party(NW, { at: 500 })], expect: { arrive: ["Hero 1", "Hero 2"], stay: HEROES.slice(2), told: { a: "No GM connected" } } }] },
  V17: { title: "the GM's own tab (hidden) and the bot, then two tabs of the GM: every member is written once",
    runs: [["a", "chief"], ["a", "chief", "chief2"]].map(seats => ({ map: "vault", seats, steps: [...seats.slice(1).map(who => ({ who, do: "hide", ms: 60000, early: 0 })), party(NW, { early: 500 })], expect: { arrive: FOLLOWERS } })),
    check: r => HEROES.filter(n => r.moves.filter(m => m.name === n && !m.stop).length !== 1).map(n => `${n} was written ${r.moves.filter(m => m.name === n).length} times`) },
  V18: { title: "two requests 200 ms apart: the newer wins and the older requester is told",
    runs: [{ map: "vault", seats: ["a", "c"], steps: [{ who: "c", do: "api", to: [13, 16] }, { who: "a", do: "api", to: NW, at: 200 }], expect: { told: { c: "took over" }, untold: { a: "took over" }, exact: { "Hero 1": NW } } }] },
  V19: { title: "a follower's click stops only that token, the requester's the whole group",
    runs: [["c", "Hero 3", 1], ["a", "Hero 5", 1], ["a", "Hero 5", 3], ["a", "Hero 5", 8]].map(([who, token, squares]) => ({ map: "vault", seats: ["a", "c"], steps: [party(NW), { who, do: "click", token, when: { walking: token, squares } }] })),
    check: (r, i) => { const there = HEROES.filter(n => inNorth(r, n)); return !r.steps[1].reached ? ["the walker was never clicked"] : i ? there.map(n => `${n} went on`) : there.length === 7 && !there.includes("Hero 3") ? [] : [`in the north: ${there}`]; } },
  V20: { title: "a fight starts half a second after the click: the unsent are named, the walkers finish; as the plan begins, before anybody left: nobody goes; the leader off already is not named",
    runs: [{ at: 500 }, { early: 320 }, { early: 340 }].map((when, i) => ({ map: "vault", steps: [party(NW), { who: "bot", do: "fight", tokens: HEROES, ...when }], expect: [{ arrive: HEROES }, { none: true }, { untold: { a: "stay where they stand: Hero 1" } }][i] })),
    check: (r, i) => (i === 2 && r.moves.length !== 1 ? [`${r.moves.length} moves: the case says nothing`] : []) },
  V21: { title: "the requester reloads mid-move: what the GM walks finishes", runs: [{ map: "vault", seats: ["a", "b"], steps: [party(NW), { who: "a", do: "reload", when: { walking: "Hero 7" } }] }],
    check: r => { const gm = r.moves.filter(m => m.by === "Claude"), last = new Map(gm.map(m => [m.name, m])); return !last.size ? ["the GM had written nobody yet"] : [...last.values()].filter(m => m.to.x !== r.end[m.name].x || m.to.y !== r.end[m.name].y).map(m => `${m.name} did not finish`); } },
  V22: { title: "hidden, dead and grappled members stay, the grappled one is named",
    runs: [{ map: "vault", world: { change: { "Hero 6": { hidden: true }, "Hero 7": { statuses: ["dead"] }, "Hero 8": { statuses: ["grappled"] } } }, steps: [party(NW)],
      expect: { arrive: but("Hero 6", "Hero 7", "Hero 8"), stay: ["Hero 6", "Hero 7", "Hero 8"], named: ["Hero 8"] } }] },
  V23: { title: "the pet of a player who is not there follows", runs: [{ map: "vault", world: { change: { "MT 2": { owner: "b" } }, at: { "MT 2": [32, 21] } }, steps: [party(NW)], expect: { arrive: [...FOLLOWERS, "MT 2"], stay: ["MT 1"] } }] },
  V24: { title: "the requester's tab goes behind another after the click: the rest is sent at once",
    runs: [{ when: { walking: "Hero 1" } }, { at: 250 }].map(when => ({ map: "vault", steps: [party(NW), { who: "a", do: "hide", ms: 20000, ...when }], expect: { arrive: FOLLOWERS } })), check: r => (r.orders[0].lastSent > 4000 ? [`the last was sent after ${r.orders[0].lastSent} ms`] : []) },
  V25: { title: "one token down a corridor two allies stand across: past them, or beside the one it is dropped on",
    runs: [[40, 22], [37, 22]].map(to => ({ map: "vault:open", world: { at: { "Hero 1": [33, 22], "MT 1": [37, 22], "MT 2": [37, 23], "Hero 3": [30, 30], "Hero 4": [30, 31] } }, steps: [{ who: "a", do: "drag", token: "Hero 1", to }], expect: { stay: ["MT 1", "MT 2"], ...(to[0] === 40 ? { exact: { "Hero 1": to } } : {}) } })),
    check: r => (r.moves.length ? [] : ["it did not move"]) },
  V26: { title: "an unowned hireling of dnd5e's primary party follows, a monster beside it does not (live: not possible, a world setting)",
    runs: [{ map: "vault", world: { party: ["MT 2"], at: { "MT 1": [34, 19], "MT 2": [32, 21] }, change: { "MT 1": { disposition: -1, type: "npc" }, "MT 2": { type: "npc" } } }, steps: [party(NW)], expect: { arrive: [...FOLLOWERS, "MT 2"], stay: ["MT 1"] } }] },

  /* ── small ones, on drawings ── */
  DOOR: { title: "a door between: told, opened by the player's own click, gone through, one stopped by its owner",
    runs: [{ map: ROOMS, seats: ["a", "b"], steps: [party("x"), { who: "a", do: "door", door: "door", open: true, at: 500 }, party("x", { at: 2000 }), { who: "b", do: "click", token: "Hero 3", when: { walking: "Hero 3", squares: 2 } }],
      expect: { arrive: ["Hero 1", "Hero 2", "Hero 4"], told: { a: "a door is shut" } } }],
    check: r => (r.end["Hero 3"].x >= 700 ? ["Hero 3 went on after its owner's click"] : []) },
  LOOK: { title: "a shut door is told to a player whose token vision is on, and nobody walks up to it",
    runs: [[ROOMS, {}, "x"], ["vault:open", { doors: { carpet: 0 } }, CARPET]].map(([map, world, to]) => ({ explored: "all", map, world, steps: [party(to)], expect: { none: true, told: { a: "a door is shut" } } })) },
  MARKS: { title: "one token by two marked waypoints, then undone",
    runs: [false, true].map(undo => ({ map: ROOMS, world: { doors: { door: 1 } }, steps: [{ who: "a", do: "drag", token: "Hero 1", waypoints: [[4, 2], [4, 5]], to: [1, 5] }, ...(undo ? [{ who: "a", do: "undo", at: 4000 }] : [])], expect: { exact: { "Hero 1": undo ? [1, 1] : [1, 5] } } })),
    check: r => (r.moves[0].route.some(p => p.y >= 440) ? [] : ["it did not go by the marks"]) },
  MOUTH: { title: "a Large leader dropped at a door too narrow for it, a Huge token beside: it rests clear of that one (alone, and with a follower)",
    runs: [null, ["Hero 2"]].map(group => ({ map: "S13", seats: ["helper"], steps: [{ who: "helper", do: "drag", token: "Large", ...(group ? { with: group } : {}), to: "dropMouth" }] })) },
  ALLY: { title: "a group's leader dropped in the rock beside a friend who stands there: nobody rests on him",
    runs: [{ map: FIELD, seats: ["helper"], world: { add: [hero(1, [1, 7]), hero(2, [1, 6]), npc("Guard", [5, 7], { disposition: 1 })] }, steps: [drag("helper", "Hero 1", [6, 7], { with: ["Hero 2"] })], expect: { arrive: ["Hero 2"], stay: ["Guard"] } }],
    check: r => (r.end["Hero 1"].y >= 400 ? [] : ["the leader did not come"]) },
  DARK: { title: "a foe round the corner whom the player cannot see: his token and his party go round him, nobody stops inside him or beyond him; in a fight a drag stops before him, on a square",
    runs: [...[drag("a", "Hero 1", [4, 2]), party([4, 2])].map((step, i) => ({ explored: "all", map: BEND, world: { add: [hero(1, [1, 3]), hero(2, [1, 2]), hero(3, [1, 1]), npc("Lurker", [3, 5])] }, steps: [step], expect: { exact: { "Hero 1": [4, 2] }, arrive: i ? ["Hero 2", "Hero 3"] : [], stay: ["Lurker"] } })),
      { explored: "all", map: BEND, lane: true, world: { add: [hero(1, [1, 5], { walk: 120 }), npc("Lurker", [4, 5]), npc("Lurker 2", [3, 5])] }, steps: [{ who: "bot", do: "fight" }, drag("a", "Hero 1", [4, 3], { at: 500 })], expect: { stay: ["Lurker", "Lurker 2"], told: { a: "Stopped short|in the way" } } },
      MAPS.dark, MAPS.darkParty],
    check: r => (r.scenario.lane && !(sq(r, "Hero 1")[1] > 5 && sq(r, "Hero 1").every(Number.isInteger)) ? [`he is at (${sq(r, "Hero 1")})`] : []) },
  DOUBLE: { title: "a second order while they walk, then the door behind them shuts: nobody is drawn back and forth through it",
    runs: [{ seed: 43366580, map: { sim: "corridor2", seed: 758 }, world: { add: [hero(1, [11, 1]), hero(2, [8, 5])] },
      steps: [{ who: "a", do: "api", to: [5, 22] }, { who: "bot", do: "door", door: "door", open: false, at: 2054 }, { who: "a", do: "api", to: [8, 2], at: 1283 }] }] },
  ANEW: { title: "a second order while they walk, in the open: each turns where he is drawn, on everybody's page, and goes there straight; the tokens the GM writes too",
    runs: ["party", "drag"].map(how => ({ map: field(20), seats: ["a", "b", "helper"], world: { add: [hero(1, [3, 3]), hero(2, [3, 2], { owner: "b" }), hero(3, [3, 1])] },
      steps: how === "party" ? [{ who: "a", do: "api", to: [1, 18] }, { who: "a", do: "api", to: [5, 2], at: 1010 }]
        : [drag("helper", "Hero 1", [1, 18], { with: ["Hero 2", "Hero 3"] }), { who: "helper", do: "api", to: [5, 2], at: 1010 }], expect: { arrive: ["Hero 1", "Hero 2", "Hero 3"] } })),
    check: r => HEROES.slice(0, 3).flatMap(n => { const { route } = r.moves.findLast(m => m.name === n), way = route.slice(route.findLastIndex(p => p.jump)), long = way.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - way[i].x, p.y - way[i].y), 0) / 100, far = Math.hypot(way.at(-1).x - way[0].x, way.at(-1).y - way[0].y) / 100;
      return route.some(p => p.jump) ? (long > far * 1.1 + 1 ? [`${n} went ${long.toFixed(1)} squares to a place ${far.toFixed(1)} off`] : []) : [`${n} was not walking any more: the case says nothing`]; }) },
  BACK: { title: "a player reloads, or looks at another scene and comes back, while his token is walked by the GM's group drag or his own order, and sends the party anew: it turns where it is drawn",
    runs: [[drag("helper", "Hero 1", [1, 28], { with: ["Hero 2", "Hero 3"] }), { who: "a", do: "reload", at: 800 }],
      [{ who: "a", do: "api", to: [1, 28] }, { who: "a", do: "view", scene: "elsewhere", at: 1500 }, { who: "a", do: "view", scene: "here", at: 2300 }]].map(steps => ({ map: field(30), seats: ["a", "helper", "b"], world: { add: [hero(1, [3, 3]), hero(2, [3, 2], { owner: "b" }), hero(3, [3, 1])] },
      steps: [...steps, { who: "a", do: "api", to: [5, 2], at: steps.length > 2 ? 3300 : 1300 }] })),
    check: r => { const m = r.moves.findLast(x => x.name === "Hero 1"); return m.route.some(p => p.jump) ? [] : ["it was not walking any more: the case says nothing"]; } },
  ABSENT: { title: "a door shuts on a walker while whoever sent him looks at another scene, has lost his line, has gone, or has reloaded: he is stopped all the same, the ones the GM walks too",
    runs: [[["a", "c"], { who: "a", do: "view", scene: "elsewhere", at: 337 }], [["a", "c"], { who: "a", do: "offline", ms: 4000, at: 337 }], [["a", "c"], { who: "a", do: "leave", at: 337 }], [["c", "a"], { who: "c", do: "reload", at: 1000 }]]
      .map(([seats, away], i) => (i < 3 ? { seed: 133367180, map: { sim: "tJunction", seed: 430 }, seats, world: { add: [hero(1, [5, 4])] }, steps: [{ who: "a", do: "api", to: [3, 16] }, away, { who: "bot", do: "door", door: "door", open: false, at: 1028 }] }
        : { map: LONG, seats, world: { doors: { door: 1 }, add: [hero(1, [1, 5], { owner: "c" }), hero(2, [1, 4])] }, steps: [{ who: "c", do: "api", to: [1, 38] }, away, { who: "bot", do: "door", door: "door", open: false, at: 4000 }] })),
    check: r => { const stops = r.moves.filter(m => m.stop); return stops.length ? [] : ["nobody was stopped: the case says nothing"]; } },
  ASTRAY: { title: "a move given out while the line was down goes as it comes back, across a door that shut meanwhile: he is stopped",
    runs: [{ map: { sim: "diagonal", seed: 171 }, latency: 300, seats: ["a", "c"], world: { add: [hero(1, [4, 5]), hero(2, [5, 6])] }, steps: [drag("a", "Hero 1", [13, 15], { with: ["Hero 2"] }), { who: "a", do: "offline", ms: 4500, at: 126 }, { who: "bot", do: "door", door: "door", open: false, at: 3500 }] }],
    check: r => (r.moves.some(m => m.stop) ? [] : ["nobody was stopped: the case says nothing"]) },
  AWAY: { title: "the party's sender looks at another scene, and the GM clicks one of the walkers: all stop, his own and the ones the GM's bot walks",
    runs: [{ map: field(30), seats: ["a", "helper"], world: { add: [hero(1, [3, 3]), hero(2, [3, 2], { owner: "b" }), hero(3, [3, 1], { owner: "c" })] }, steps: [{ who: "a", do: "api", to: [3, 28] }, { who: "a", do: "view", scene: "elsewhere", at: 900 }, { who: "helper", do: "click", token: "Hero 2", at: 1500 }] }],
    check: r => HEROES.slice(0, 3).flatMap(n => { const [a, b] = r.moves.find(m => m.name === n).route, { x, y } = r.end[n], row = a.y + ((b.y - a.y) * (x + 50 - a.x)) / (b.x - a.x);
      return x > 1800 ? [`${n} went on`] : Math.abs(y + 50 - row) > 5 ? [`${n} was stopped ${(Math.abs(y + 50 - row) / 100).toFixed(2)} squares beside its way`] : []; }) },
  RESTART: { title: "the GM's bot loads its page anew in the middle of an order: whom it walks can still be stopped, by a door and by a click; who was not sent yet stays, named; the next order works",
    runs: [[{ who: "bot", do: "reload", at: 1000 }, { who: "b", do: "door", door: "door", open: false, at: 3850 }], [{ who: "bot", do: "reload", at: 1000 }, { who: "a", do: "click", token: "Hero 1", at: 4000 }], [{ who: "bot", do: "reload", at: 60 }, { who: "a", do: "api", to: [1, 25], at: 9000 }]]
      .map((steps, i) => ({ map: LONG, seats: ["a", "b"], world: { doors: { door: 1 }, add: [hero(1, [1, 5]), hero(2, [1, 4], { owner: "b" }), hero(3, [1, 3], { owner: "b" })] }, steps: [{ who: "a", do: "api", to: [1, 38] }, ...steps], ...(i === 2 ? { expect: { arrive: ["Hero 1", "Hero 2", "Hero 3"] } } : {}) })),
    check: (r, i) => (i === 2 ? [] : HEROES.slice(0, 3).flatMap(n => (r.end[n].x > 3150 ? [`${n} went on`] : r.end[n].x < 1500 ? [`${n} had not gone far: the case says little`] : []))) },
  HUGE: { title: "a Huge follower who cannot come any nearer stays, and is named",
    runs: [{ found: "FOUND 29", map: "vault:open", world: { doors: { stairW: 0 }, heroes: 4, without: MTS, at: { "Hero 3": [31, 24], "Hero 4": [28, 22] }, change: { "Hero 3": { size: 2 }, "Hero 4": { size: 3 } } }, steps: [party([25, 28])] }] },
  BULK: { title: "a Large dropped beyond a shut door: it is told so, as a smaller one is",
    runs: [{ found: "FOUND 32", key: {}, map: { art: ["       ", " . . . ", "       ", " . . . ", "   +   ", " . . . ", "       ", " . . . ", "       "] }, seats: ["helper"], world: { add: [hero(1, [2, 1], { size: 2 })] }, steps: [drag("helper", "Hero 1", [0, 0])] }] },
  RESENT: { title: "the sender's line drops for two seconds while his party is on its way, and he sends it anew as it comes back: everybody sets off in time, and nobody who went is named as staying",
    runs: [{ found: "FOUND 33", map: "S01", latency: 400, steps: [party("dropFar"), { who: "a", do: "offline", ms: 1704, at: 2155 }, { who: "a", do: "api", to: "dropRound", at: 2786 }] }] },
  VEIL: { title: "foes the GM has hidden about the place the party is sent to: nobody is refused for one, and nothing says that they are there",
    runs: [{ map: FIELD, seats: ["a", "b"], world: { add: [hero(1, [3, 3]), hero(2, [3, 2], { owner: "b" }), ...[[2, 9], [3, 9], [4, 9], [2, 10], [3, 10], [4, 10], [2, 11], [4, 11], [2, 12], [3, 12], [4, 12], [3, 8]].map((at, i) => npc(`Veiled ${i + 1}`, at, { hidden: true }))] },
      steps: [party([3, 11])], expect: { exact: { "Hero 1": [3, 11] }, arrive: ["Hero 2"], untold: { a: "could not move|in the way|Veiled" } } }] },
  AGAIN: { title: "a second order on its way to the server as the leader is stopped, by a door or by a click: he walks to where it sends him",
    runs: [{ seed: 30003, map: { sim: "hard", seed: 87 }, latency: 300, jitter: 100, world: { add: [{ name: "Hero 1", owner: "a", at: [2, 5] }, { name: "Hero 5", owner: "b", at: [10, 7] }] },
      steps: [{ who: "a", do: "api", to: [1, 19] }, { who: "a", do: "door", door: "door", open: false, at: 628 }, { who: "a", do: "api", to: [5, 19], at: 1181 }] },
    { seed: 70195, map: { sim: "deadEnd", seed: 303 }, latency: 200, jitter: 100, world: { add: [{ name: "Hero 1", owner: "a", at: [4, 3] }] },
      steps: [{ who: "a", do: "drag", token: "Hero 1", to: [5, 6], settle: 229 }, { who: "a", do: "click", token: "Hero 1", when: { walking: "Hero 1", squares: 1.43 } }, { who: "a", do: "api", to: [2, 15], at: 792 }] }] },
  OVERTAKEN: { title: "a second party move reaches the GM just after he wrote a member for the first: a door that shuts in its way still stops that member",
    runs: [{ seed: 70167, map: { sim: "hall", seed: 655 }, seats: ["a", "b"], latency: 300, world: { add: [{ name: "Hero 1", owner: "a", at: [12, 10] }, { name: "Hero 2", owner: "a", at: [7, 13] }, { name: "Hero 3", owner: "c", at: [12, 7] }] },
      steps: [party([6, 30]), { who: "b", do: "door", door: "door", open: false, at: 5758 }, { who: "a", do: "api", to: [13, 24], at: 1700 }] }] },
  UNSEEN: { title: "a player whose own character is hidden sends the party and clicks a follower: the hidden one stops too",
    runs: [{ map: "vault", seats: ["a", "c"], world: { change: { "Hero 1": { hidden: true } } }, steps: [party(NW), { who: "a", do: "click", token: "Hero 2", when: { walking: "Hero 2", squares: 3 } }] }],
    check: r => HEROES.filter(n => inNorth(r, n)).map(n => `${n} went on`) },
  HELD: { title: "a click stops the party on a slow line and a slow page: nobody is drawn at the far end while the stop is on its way",
    runs: [{ map: "vault", latency: 300, cpu: 0.4, steps: [party(NW), { who: "a", do: "click", token: "Hero 5", when: { walking: "Hero 5", squares: 3 } }] }],
    check: r => { const far = r.jumps.filter(j => j.page === "a" && j.at > r.steps[1].until && j.far > 2); return far.length ? [`${far[0].name} leapt ${far[0].far.toFixed(0)} squares on a's page`] : []; } },
  RACE: { title: "on a slow line the party's sender clicks the leader and, a moment later, a follower's owner clicks that one: the follower rests where the click that reached the server first saw it",
    runs: [{ map: field(30), latency: 400, seats: ["a", "b"], world: { add: [hero(1, [3, 2]), hero(2, [3, 1], { owner: "b" })] },
      steps: [{ who: "a", do: "api", to: [3, 28] }, { who: "a", do: "click", token: "Hero 1", when: { walking: "Hero 2", squares: 0.3 } }, { who: "b", do: "click", token: "Hero 2", when: { walking: "Hero 2", squares: 4 } }] }],
    check: r => { const last = r.moves.findLast(m => m.name === "Hero 2"), col = sq(r, "Hero 2")[1]; return last.stop && last.by === "playerB" && col > 4.5 && col < 7 ? [] : [`${last.by}'s ${last.stop ? "stop" : "move"} was the last, Hero 2 is at column ${col.toFixed(1)}`]; } },
  LOST: { title: "the leader's move is lost with the requester's line: nobody is sent onto the square he still stands on",
    runs: [{ map: { sim: "hall", seed: 359 }, latency: 300, world: { add: [hero(1, [11, 12]), hero(3, [8, 9], { owner: "c" }), hero(5, [7, 1], { owner: "b" }), hero(6, [5, 3], { owner: "b" })] }, steps: [party([12, 13]), { who: "a", do: "offline", ms: 2291, at: 299 }] }] },
  BREAKS: { title: "a fight starts while the GM drags six: who waits for his turn to set off stays, and is named",
    runs: [40, 250].map(at => ({ map: { sim: "hard", seed: 1 }, seats: ["helper"], world: { add: [[5, 7], [4, 7], [6, 7], [5, 6], [4, 6], [6, 6]].map((p, i) => hero(i + 1, p)) },
      steps: [drag("helper", "Hero 1", [5, 18], { with: [2, 3, 4, 5, 6].map(n => `Hero ${n}`) }), { who: "bot", do: "fight", at }] })),
    check: r => { const on = r.steps[1].until, late = r.moves.filter(m => !m.stop && m.at > on + 100).map(m => m.name), still = HEROES.slice(0, 6).filter(n => !r.moves.some(m => m.name === n)), text = r.toasts.helper.join();
      return [...late.map(n => `${n} set off in the fight`), ...still.filter(n => !text.includes(n)).map(n => `${n} is not named`), ...(still.length ? [] : ["everybody was off already"])]; } },
  OUTSIDE: { title: "a fight starts while a token still walks a way written before it: a door that shuts on it, or a click, stops it where it is",
    runs: [{ who: "bot", do: "door", door: "door", open: false }, { who: "helper", do: "click", token: "Hero 1" }].map(cut => ({ map: { sim: "hard", seed: 1 }, seats: ["helper"], world: { add: [hero(1, [5, 7])] },
      steps: [drag("helper", "Hero 1", [5, 18]), { who: "bot", do: "fight", at: 60 }, { ...cut, when: { on: "helper", walking: "Hero 1", squares: 1.5 } }] })),
    check: r => (r.end["Hero 1"].x < 1250 ? [] : [`it went on to ${sq(r, "Hero 1")}`]) },
  TURN: { title: "Next Turn while a token walks in a fight: it stops at its next square",
    runs: [[20, 40], [20, 160], [100, 400]].map(([latency, at]) => ({ map: { sim: "hard", seed: 1 }, latency, seats: ["helper", "a"], world: { add: [{ name: "Hero 1", owner: "a", at: [5, 7], walk: 120 }] },
      steps: [{ who: "bot", do: "fight" }, { who: "helper", do: "drag", token: "Hero 1", to: [5, 18], at: 500 }, { who: "bot", do: "turn", when: { on: "helper", walking: "Hero 1", squares: 0.2 }, at }] })),
    check: r => { const n = r.moves.filter(m => m.at > r.steps[2].from).length; return n > 2 ? [`it walked ${n} more squares`] : []; } },

  /* ── found missing by breaking the module on purpose: nothing above noticed ── */
  PACK: { title: "a monster the GM drags goes through its own kind, as heroes go through theirs",
    runs: [{ map: LANE, seats: ["helper"], world: { add: [npc("Foe 1", [1, 1]), npc("Foe 2", [1, 5]), npc("Foe 3", [1, 7])] }, steps: [drag("helper", "Foe 1", [1, 11])], expect: { exact: { "Foe 1": [1, 11] }, stay: ["Foe 2", "Foe 3"] } }] },
  LURKER: { title: "a player's drop onto a token the GM has hidden goes there: nothing gives it away",
    runs: [{ map: FIELD, world: { add: [hero(1, [3, 2]), npc("Lurker", [3, 12], { disposition: 1, hidden: true })] }, steps: [drag("a", "Hero 1", [3, 12])], expect: { exact: { "Hero 1": [3, 12] } } }] },
  BODY: { title: "a click on a token walking over a body stops it there",
    runs: [2, 4].map(squares => ({ map: LANE, world: { add: [hero(1, [1, 1]), ...[4, 5, 6].map(col => npc(`Dead ${col}`, [1, col], { statuses: ["dead"] }))] }, steps: [drag("a", "Hero 1", [1, 12]), { who: "a", do: "click", token: "Hero 1", when: { walking: "Hero 1", squares } }] })),
    check: r => (r.moves.filter(m => m.stop).length === 1 ? [] : ["it was carried on after the stop"]) },
  CROWD: { title: "a click on a token walking through friends who stand close: it stops at the first free spot ahead, in one write",
    runs: [4.2, 5].map(squares => ({ map: LANE, world: { add: [hero(1, [1, 1]), ...[4, 5, 6, 7].map(col => npc(`Friend ${col}`, [1, col], { disposition: 1 }))] }, steps: [drag("a", "Hero 1", [1, 13]), { who: "a", do: "click", token: "Hero 1", when: { walking: "Hero 1", squares } }] })),
    check: r => { const n = r.moves.filter(m => m.stop).length, [, col] = sq(r, "Hero 1"); return n === 1 && col >= 8 && col < 8.2 ? [] : [`${n} stops, he rests at column ${col.toFixed(2)}`]; } },
  OVERTOOK: { title: "Ctrl+Z on a slow line as somebody else's stop of the group is on its way: everybody is drawn where the undo put them",
    runs: [{ map: FIELD, latency: 400, seats: ["helper", "c"], world: { add: [hero(1, [1, 1]), hero(2, [2, 1], { owner: "c" })] },
      steps: [drag("helper", "Hero 1", [1, 14], { with: ["Hero 2"] }), { who: "c", do: "click", token: "Hero 2", when: { walking: "Hero 2", squares: 2.4 } }, { who: "helper", do: "undo", at: 2337 }] }] },
  GONE: { title: "whoever sent a group has left: a click on one of them by the owner of all stops all",
    runs: [{ map: { sim: "hard", seed: 1 }, seats: ["helper", "a"], world: { add: [[5, 7], [4, 7], [6, 7], [5, 6], [4, 6], [6, 6]].map((p, i) => hero(i + 1, p)) },
      steps: [drag("helper", "Hero 1", [5, 18], { with: [2, 3, 4, 5, 6].map(n => `Hero ${n}`) }), { who: "helper", do: "leave", at: 1200 }, { who: "a", do: "click", token: "Hero 1", when: { walking: "Hero 1", squares: 7.5 } }] }],
    check: r => HEROES.slice(0, 6).filter(n => r.end[n].x > 1650).map(n => `${n} walked on to its end`) },
  FREE: { title: "a drag with Shift held rests where the pointer lets it go, off the grid, a quick one too",
    runs: [{}, { flick: true, ms: 20 }].map(quick => ({ map: FIELD, world: { add: [hero(1, [3, 2])] }, steps: [drag("a", "Hero 1", { x: 1137, y: 341 }, { exact: true, shift: true, ...quick })] })),
    check: r => (Math.hypot(r.end["Hero 1"].x - 1087, r.end["Hero 1"].y - 291) > 3 ? [`it rests at ${r.end["Hero 1"].x}, ${r.end["Hero 1"].y}`] : []) },
  RIDER: { title: "a mount dragged alone carries its rider, who keeps his place on it",
    runs: [{ map: FIELD, world: { add: [hero(1, [2, 2], { size: 2 }), hero(2, [3, 3])] }, steps: [drag("a", "Hero 1", [3, 9], { riders: ["Hero 2"] })] }],
    check: r => (r.end["Hero 1"].x > 600 && r.end["Hero 2"].x - r.end["Hero 1"].x === 100 && r.end["Hero 2"].y - r.end["Hero 1"].y === 100 ? [] : ["he does not sit where he sat"]) },
  SHIFTED: { title: "a wall the GM drags across a walker's way stops him before it",
    runs: [{ map: LANE, world: { add: [hero(1, [1, 1])] }, steps: [{ who: "bot", do: "wall", line: [1, 14, 2, 14], then: [1, 10, 2, 10], after: 1500 }, drag("a", "Hero 1", [1, 12], { early: 0 })] }],
    check: r => (r.end["Hero 1"].x > 900 ? ["he is past it"] : []) },
  VALVE: { title: "a party straight through a one-way wall the way it lets through, somebody else's token too",
    runs: [{ map: { art: ["                 ", " . . . .>. . . . ", "                 "] }, seats: ["a", "b"], world: { add: [hero(1, [0, 2]), hero(2, [0, 1], { owner: "b" })] }, steps: [party([0, 6])], expect: { arrive: ["Hero 1", "Hero 2"], exact: { "Hero 1": [0, 6] } } }],
    check: r => (r.end["Hero 2"].x > r.map.grid * 3.5 ? [] : ["Hero 2 did not come through"]) },
  LINK: { title: "a straight drag across a scene link goes round it",
    runs: [{ map: FIELD, world: { add: [hero(1, [3, 2])], regions: [{ name: 1, at: [3, 7, 1, 1], teleport: 2 }, { name: 2, at: [5, 14, 1, 1] }] }, steps: [drag("a", "Hero 1", [3, 12])], expect: { exact: { "Hero 1": [3, 12] } } }] },

  /* ── found by the answer key (key/), judged by its rules; key/found.json holds the maps the shrinker cut down ── */
  HUSH: { title: "one token beside a wall, dropped beyond a shut door: it is told so",
    runs: [{ key: {}, map: { art: ["+-+-+-+", "|. . .|", " - - + ", "|. . .|", "       ", "|. . .|", "+-+-+-+"] }, world: { add: [{ name: "Hero 1", owner: "a", at: [0, 0] }] }, steps: [{ who: "a", do: "drag", token: "Hero 1", to: [2, 0] }] }] },
  ONEWAY: { title: "Move party here through a one-way wall, the way it lets through",
    runs: [{ key: {}, map: { art: ["       ", " . .>. ", "       ", " . .|. ", "       ", " . .|. ", "       "] }, world: { add: [{ name: "Hero 1", owner: "a", at: [2, 0] }] }, steps: [party([1, 2])] }] },

  RELAY: { title: "Move party here on a slow line: a follower takes the square another is about to leave",
    runs: [{ ...MAPS.relay }] },
  SNAP: { title: "one token dropped where it cannot stand: the nearest spot it can walk to (difficult ground about; foes about)",
    runs: [MAPS.mud, MAPS.snap] },
  LARGE: { title: "a Large leader of a group dropped where its body overlaps a foe: beside it, as alone",
    runs: [MAPS.large] },
  FITS: { title: "a Large dropped beyond pillars: the way it is shown is one its body fits",
    runs: [MAPS.fits] },
  OFFGRID: { title: "a drop whose way squeezes between two foes: whatever it does, it rests on a square",
    runs: [MAPS.offgrid] },
  MAZE: { title: "two tokens dragged to a rock square in a big maze: the leader snaps, as alone",
    runs: [MAPS.maze] },
  SLICE: { title: "Move party here across a map full of walls: the plan is made in slices, no step holds the page",
    runs: [MAPS.slices],
    // The use-doc says 8 ms slices; 200 is far past a slow step.
    check: r => (r.facts.longestTaskMs > 200 ? [`one step held the page ${r.facts.longestTaskMs} ms`] : []) },

  // Joe's proof of the searches (plan, 2026-12-23): the way is found however long it is, and none is said to be none.
  JAIL: { kind: "single", title: "the jail cell: the goal beside the start behind a wall, the only way round the whole map and back",
    runs: [40, 100, 150].flatMap(size => [onMap("jail", size, size, "one", "open"), onMap("jail", size, size + 1, "party4", "open")]) },
  JAILED: { kind: "unreachable", title: "the jail cell with no way at all: said at once",
    runs: [40, 100, 150].map((size, i) => onMap("jail", size, size, i === 1 ? "party8" : "one", "none")) },
  WARDEN: { kind: "doors", title: "the jail cell with a shut door as the only way: said so",
    runs: [40, 100, 150].map((size, i) => onMap("jail", size, size, i === 1 ? "party4" : "one", "door")) },
  SLIT: { kind: "tight", title: "the jail cell with a slit in the wall, a hair over the width that counts as a way (0.3 squares), and a hair under: straight through; round the whole map",
    runs: [0.32, 0.28].map(gap => { const { key, ...s } = onMap("jail", 40, 40, "one", "slit"), { to } = s.steps[0], x = to[1] + 0.1, wall = (...line) => ({ who: "bot", do: "wall", line });
      // (Off the grid's lines and the squares' middle: there core's own ray decides, however narrow.)
      return { ...s, steps: [wall(0, x, 0.7 - gap / 2, x), wall(0.7 + gap / 2, x, 1, x), wall(1, to[1], 1, x), { ...s.steps[0], at: 500 }], expect: { arrive: ["Hero 1"] } }; }),
    check: (r, i) => { const far = walked(r, "Hero 1"); return (i ? far > 100 : far < 3) ? [] : [`it walked ${far.toFixed(1)} squares`]; } },
  WARREN: { kind: "party", title: "mazes and the like of 100 and 150 squares: one, 4, 8 and 24, with and without token vision",
    runs: [["maze", 100, "one"], ["maze", 150, "party4"], ["maze", 100, "party8", "all"], ["thinMaze", 100, "party8"], ["rooms", 150, "crowd"], ["rooms", 100, "party8", "all"], ["jail", 100, "crowd"], ["jail", 100, "one", "all"]]
      .map(([b, size, who, explored]) => ({ ...onMap(b, size, size + 7, who, b === "jail" ? "ajar" : undefined), ...(explored ? { explored } : {}) })) },

  TWICE: { title: "a second Move party here after the first is done is told nothing about the first",
    runs: [{ map: ROOMS, world: { doors: { door: 1 } }, steps: [party("x"), party([4, 1], { at: 8000 })], expect: { arrive: ["Hero 1", "Hero 2", "Hero 3", "Hero 4"], untold: { a: "took over" } } }] },
};
