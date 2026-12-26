/**
 * Bugs the module really had, seen in the game, in the live rounds on the browser or at Joe's hands-on, 0.4.0 to 0.12.0,
 * under the names the CHANGELOG and the plans know them by. Each is played in the version just before its fix, where it
 * must show for the reason it was reported for (`shows`, tried on the judge's "rule: text"), and in the fix, where that
 * must be gone: `run.mjs --history 1`. And each stays a named case for the module as it is
 * (--case R4-1), under all the judge's rules: that is what keeps it from coming back.
 *
 *   fix, before   the commit that fixed it, and the one to show it in (its parent)
 *   firstTry      a commit that was meant to fix it and did not hold live: it must still show there
 *   now           why the module of today is not judged by it: a rule Joe changed since, a feature that went
 *   over          why it can be shown no more: the map it needs is gone (its case is played all the same)
 *   found         it is back: the entry of context/plans/movement-table/FOUND.md
 *
 * `cpu: 0.03` where the old planner gave up after 300 ms of work: the page it was seen on had time to spare.
 */
import { CASES } from "./cases.mjs";
const HARD = { sim: "hard", seed: 1 };
const own = ["a", "a", "b", "b", "c", "c", "d", "d", "d", "a", "b", "c"];
/** Heroes 1, 2, ... at these squares, owned in pairs; or all by one. */
const at = (list, more = {}) => list.map((p, i) => ({ name: `Hero ${i + 1}`, owner: own[i], ...more, at: p }));
const names = n => Array.from({ length: n }, (_, i) => `Hero ${i + 1}`);
const drag = (who, token, rest, to, more = {}) => ({ who, do: "drag", token, ...(rest?.length ? { with: rest } : {}), to, ...more });
const all = (who, n, to, more) => drag(who, "Hero 1", names(n).slice(1), to, more);
const BACK = [[5, 7], [4, 7], [6, 7], [5, 6], [4, 6], [6, 6]];
const shut = (ms, more = {}) => ({ who: "bot", do: "door", door: "door", open: false, at: ms, ...more });
const click = (who, token, squares, more = {}) => ({ who, do: "click", token, when: { walking: token, squares, ...more } });
const sq = (r, n) => [r.end[n].y / r.map.grid, r.end[n].x / r.map.grid];
const stayed = (r, n) => r.end[n].x === r.start[n].x && r.end[n].y === r.start[n].y;
const offGrid = (r, n) => sq(r, n).some(v => Math.abs(v - Math.round(v)) > 0.02);
/** Does the token at its rest lie across this door's line (more than 15 px either side)? */
const acrossDoor = (r, n, door) => {
  const c = r.map.walls.find(w => w._id === r.map.doors[door]).c, { x, y } = r.end[n], s = r.start[n].size * r.map.grid;
  return c[0] === c[2] ? x < c[0] - 15 && x + s > c[0] + 15 && y < Math.max(c[1], c[3]) && y + s > Math.min(c[1], c[3])
    : y < c[1] - 15 && y + s > c[1] + 15 && x < Math.max(c[0], c[2]) && x + s > Math.min(c[0], c[2]);
};
const some = (list, say) => list.map(say).filter(Boolean);
const doorShut = r => r.map.walls.some(w => w.door && w._id === r.map.doors.door && w.ds !== 1);
/** How close (squares, centres) `n` was drawn to where `o` stands. */
const near = (r, n, o) => Math.min(Infinity, ...(r.tracks[n] ?? []).map(([, x, y]) => Math.hypot(x - r.end[o].x - r.map.grid / 2, y - r.end[o].y - r.map.grid / 2) / r.map.grid));

/** How close two walkers were drawn to each other at any moment. */
const apart = (r, a, b) => { const other = r.tracks[b] ?? []; let k = 0, least = Infinity; for (const [t, x, y] of r.tracks[a] ?? []) { while (other[k + 1]?.[0] <= t) k++; if (other[k]?.[0] <= t) least = Math.min(least, Math.hypot(x - other[k][1], y - other[k][2]) / r.map.grid); } return least; };

const FIELD = `
  ################
  #..............#
  #..............#
  #..............#
  #..............#
  #..............#
  #..............#
  ################`;
const LANE = `
  #############
  #1....#######
  #...........#
  #.....#####.#
  #############`;
/** A corner first (short links of a walk), then a long straight one to a door. */
const BEND = `
  ####################
  #1###########......#
  #.###########......#
  #........../.......#
  ####################`;
const NOTCH = "\n#######\n#1.#..#\n#.....#\n#..#..#\n#######";
const stairs = [[29, 5], [29, 7], [31, 7], [32, 5]].map((p, i) => ({ name: `Hero ${i + 5}`, owner: "a", at: p }));

/** Eight over the spiral stair, `legs` times back and forth. */
const stair = legs => ({ map: "S05", seats: ["a"], world: { add: stairs }, steps: Array.from({ length: legs }, (_, i) => all("a", 8, i % 2 ? "dropA" : "dropB", i ? { at: 9000 * i } : {})) });

/** Six in a fight through the door, and the GM's Next Turn while they walk. */
const nextTurn = squares => ({ map: HARD, cpu: 0.03, seats: ["helper", "a"], world: { add: at(BACK) }, steps: [{ who: "bot", do: "fight" }, all("helper", 6, [5, 18], { at: 500 }), { who: "bot", do: "turn", when: { on: "helper", walking: "Hero 1", squares } }] });
/** [name, squares written before it, squares written after it] */
const afterTurn = r => Object.keys(r.end).map(n => { const list = r.moves.filter(m => m.name === n), after = list.filter(m => m.at > r.steps[2].from).length; return [n, list.length - after, after]; });

export const HISTORY = {
  "D-1": { fix: "4ed14f27", title: "a group drop left to core puts two members on one spot", shows: /^restOverlap/,
    runs: [{ map: HARD, cpu: 0.9, seats: ["helper"], world: { add: at([[4, 6], [4, 7], [4, 8], [5, 6], [5, 7], [5, 8]]) }, steps: [all("helper", 6, [15, 5])] }] },
  "D-2": { fix: "0047afc5", title: "a click on a token walking under a hand that did not move stops nothing", shows: /^case: it walked on/,
    runs: [0.45, 0.15].map(within => ({ map: FIELD, seats: ["a"], world: { add: at([[3, 1]]) }, steps: [drag("a", "Hero 1", [], [3, 14]), { who: "a", do: "clickUnder", token: "Hero 1", to: [3, 8], within, cold: true }] })),
    check: r => (r.end["Hero 1"].x > 1200 ? ["it walked on to its end"] : []) },
  "D-4": { fix: "0047afc5", title: "a click-stop on a route with corners throws core's 'chain' error and leaves the token off its place", shows: /^(error: a: .*'chain'|agree: a)/,
    runs: [3.4, 5.3].map(squares => ({ map: HARD, seats: ["a", "b"], world: { add: at([[3, 8]]) }, steps: [drag("a", "Hero 1", [], [2, 16]), click("a", "Hero 1", squares)] })) },
  "D-9": { fix: "b463438d", title: "a started encounter that is not the active one: a player's ghost walks through a wall in the fight", shows: /^wall/,
    runs: [{ map: "\n#########\n#1..#...#\n#...#...#\n#########", seats: ["a"], steps: [{ who: "bot", do: "fight", active: false }, { who: "a", do: "tool", name: "pentarynGhost", at: 300 }, drag("a", "Hero 1", [], [1, 6], { at: 600 })] }] },
  "D-10": { fix: "026ae5fe", title: "a route through a door carries the same point twice", shows: /^case: twice/,
    runs: [[1, 4], [3, 4]].map(to => ({ map: NOTCH, seats: ["a"], steps: [drag("a", "Hero 1", [], to)] })),
    check: r => some(r.moves, m => (m.route.some((p, i) => i && p.x === m.route[i - 1].x && p.y === m.route[i - 1].y) ? `twice the same point on ${m.name}'s way` : null)) },
  "R2-1": { fix: "c3446cd0", title: "a block dragged into a wall, left to core: a boxed-in member rests on its neighbour", shows: /^restOverlap/, found: "FOUND 9",
    runs: [{ map: "\n##########\n#...123#..#\n#...456#..#\n#......#..#\n##########", seats: ["helper"], steps: [all("helper", 6, [1, 8], { waypoints: [[1, 9]] })] }] },
  "R2-5": { fix: "6711d700", title: "a door shut after a group's drop: a waiting member stops across the door's line", shows: /^case: across/,
    runs: [300, 900].map(ms => ({ map: HARD, cpu: 0.03, seats: ["helper", "a"], world: { add: at(BACK) }, steps: [all("helper", 6, [5, 18]), shut(ms)] })),
    check: r => some(Object.keys(r.end), n => (acrossDoor(r, n, "door") ? `across the door's line rests ${n}, at ${sq(r, n)}` : null)) },
  "R2-7": { fix: "e24a64a7", title: "a way whose only gap lies far outside the box of start and goal is not found", shows: /^expect: Hero 1 is at/,
    runs: [{ map: `\n${"#".repeat(20)}\n#..................#\n${`#........#.........#\n`.repeat(14)}${"#".repeat(20)}`, seats: ["a"], world: { add: at([[15, 4]]) }, steps: [drag("a", "Hero 1", [], [15, 14], { settle: 1500 })], expect: { exact: { "Hero 1": [15, 14] } } }] },
  "R2-9": { fix: "f6ff1745", title: "another page draws a click-stopped token off its place, and leaves it so", shows: /^agree: b draws/,
    runs: [3.4, 5.3].map(squares => ({ map: HARD, seats: ["a", "b"], world: { add: at([[3, 8]]) }, steps: [drag("a", "Hero 1", [], [2, 16]), click("a", "Hero 1", squares)] })) },
  "R3-1": { fix: "1b1d4898", title: "a reload mid group move loses the members still waiting", shows: /^case: left at its start/, now: "0.9.0 took the resume out on purpose: a reload leaves the members not yet sent where they stand",
    runs: [900].map(ms => ({ map: HARD, cpu: 0.03, seats: ["helper", "a"], world: { add: at(BACK) }, steps: [all("helper", 6, [5, 18]), { who: "helper", do: "reload", at: ms }] })),
    check: r => some(names(6), n => (stayed(r, n) ? `left at its start: ${n}` : null)) },
  "R3-2": { fix: "1b1d4898", title: "after a slow frame a click-stop does not reach the walk: the token walks on to its old end on the page and stays there", shows: /^agree: a draws/,
    runs: [[60, 600, 3.5], [180, 350, 5], [300, 350, 7]].map(([at, ms, squares]) => ({ map: BEND, seats: ["a", "b"], steps: [drag("a", "Hero 1", [], [3, 18]), { who: "a", do: "stall", ms, at }, click("a", "Hero 1", squares)] })) },
  "R3-4": { fix: "1b1d4898", title: "a click-stop in the moment the scene changes (the GM dims the light) puts the token at its destination", shows: /^case: put at/,
    runs: [74, 76, 78].map(ms => ({ map: HARD, seats: ["a", "b"], world: { add: at([[5, 5]]) }, steps: [drag("a", "Hero 1", [], [5, 18]), click("a", "Hero 1", 2.8), { who: "bot", do: "dim", when: { on: "a", walking: "Hero 1", squares: 2.8 }, at: ms }] })),
    check: r => (r.end["Hero 1"].x > 1500 ? ["put at its destination"] : []) },
  "R4-1": { fix: "481a064e", title: "a door shut while a group walks: the waiting members stop on one square before it", shows: /^restOverlap/,
    runs: [300, 900].map(ms => ({ map: HARD, cpu: 0.03, seats: ["helper", "a"], world: { add: at(BACK) }, steps: [all("helper", 6, [5, 18]), shut(ms)] })) },
  "R4-3": { fix: "61cf575b", title: "Next Turn while a group walks in a fight: the members that had not set off walk all the same", shows: /^case: set off/, now: "0.9.0: a fight's group drag walks one member at a time, and its queue ends at Next Turn",
    runs: [nextTurn(1.2)], check: r => some(afterTurn(r), ([n, before, after]) => (!before && after > 1 ? `set off after Next Turn: ${n}, ${after} squares` : null)) },
  "R7-2": { fix: "731385e7", title: "a stop in a fight misses the square that is on its way to the server: that member walks on to its end", shows: /^case: walked on/,
    runs: [nextTurn(2.3)], check: r => some(afterTurn(r), ([n, before, after]) => (before && after > 2 ? `walked on after Next Turn: ${n}, ${after} squares` : null)) },
  "R4-4": { fix: "54cfd930", title: "a page that watches somebody else's click-stop throws core's 'chain' error", shows: /^error: b: .*'chain'/,
    runs: [3.4, 5.3].map(squares => ({ map: HARD, seats: ["a", "b"], world: { add: at([[3, 8]]) }, steps: [drag("a", "Hero 1", [], [2, 16]), click("a", "Hero 1", squares)] })) },
  "R4-5": { fix: "a9eee522", title: "a click-stop in a doorway leaves the token inside the wall beside it", shows: /^case: in the wall/,
    runs: [1.4, 1.8].map(squares => ({ map: HARD, seats: ["a"], world: { add: at([[3, 9]]) }, steps: [drag("a", "Hero 1", [], [2, 16]), click("a", "Hero 1", squares)] })),
    check: r => { const [row, col] = sq(r, "Hero 1"); return col > 10.1 && col < 12.9 && Math.abs(row - 5) > 0.12 ? [`in the wall beside the corridor, at ${row}, ${col}`] : []; } },
  "R5-1": { fix: "26813889", title: "a door shut mid-walk in a fight: a member rests on another", shows: /^restOverlap/,
    runs: [1, 2, 3, 4].map(squares => ({ map: HARD, cpu: 0.03, seats: ["helper", "a"], world: { add: at(BACK) }, steps: [{ who: "bot", do: "fight" }, all("helper", 6, [5, 18], { at: 500 }), shut(0, { when: { on: "helper", walking: "Hero 1", squares } })] })) },
  "R5-2": { fix: "26813889", title: "a wave that comes due while the page is going, on a reload, is sent over a closing line and lost", shows: /^case: left at its start/, now: "0.9.0 took the resume out (R3-1)",
    runs: [560, 700].map(ms => ({ map: HARD, cpu: 0.03, seats: ["helper", "a"], world: { add: at(BACK) }, steps: [all("helper", 6, [5, 18]), { who: "helper", do: "reload", at: ms }] })),
    check: r => some(names(6), n => (stayed(r, n) ? `left at its start: ${n}` : null)) },
  "R5-3": { before: "26813889~1", fix: "9e76e64e", title: "a click on a moving token over a door's icon shuts the door", shows: /^case: the door/,
    runs: [0.25, 0.4].map(within => ({ map: HARD, seats: ["helper", "a"], world: { add: at([[5, 5]]) }, steps: [drag("helper", "Hero 1", [], [5, 18]), { who: "helper", do: "clickDoor", door: "door", token: "Hero 1", within }] })),
    check: r => (doorShut(r) ? ["the door was shut under the token"] : []) },
  "R5-4": { fix: "6279f6dd", title: "a straight drag walks into a scene link in its way", shows: /^expect: Hero 1/,
    runs: [{ map: FIELD, seats: ["a"], world: { add: at([[3, 2]]), regions: [{ name: "stairs", at: [3, 7, 1, 1], teleport: 2 }, { name: "below", at: [1, 1, 1, 1] }] }, steps: [drag("a", "Hero 1", [], [3, 13])], expect: { exact: { "Hero 1": [3, 13] } } }] },
  "R6-3": { fix: "5cc78b12", title: "a door shut after the drop is walked straight through", shows: /^case: past/, check: r => (r.end["Hero 1"].x >= 1100 ? ["past the shut door it rests"] : []),
    runs: [200, 500].map(ms => ({ map: HARD, seats: ["a", "b"], world: { add: at([[5, 5]]) }, steps: [drag("a", "Hero 1", [], [5, 18]), shut(ms)] })) },
  "R6-1": { fix: "5cc78b12", title: "a wall raised across a move under way is walked through", shows: /^case: past/, check: r => (r.end["Hero 1"].x >= 1200 ? ["past the new wall it rests"] : []),
    runs: [{ map: HARD, seats: ["a", "b"], world: { add: at([[5, 5]]) }, steps: [drag("a", "Hero 1", [], [5, 18]), { who: "bot", do: "wall", line: [4, 12, 7, 12], at: 400 }] }] },
  "R7-1": { fix: "731385e7", title: "a door shut mid-walk: every page draws the walker on through it, then back", shows: /^wall: .*drawn through the shut door/,
    runs: [200, 500, 650].map(ms => ({ map: HARD, seats: ["a", "b"], world: { add: at([[5, 5]]) }, steps: [drag("a", "Hero 1", [], [5, 18]), shut(ms)] })) },
  "R7-3": { fix: "731385e7", title: "a press on a door's icon right beside a moving token shuts the door", shows: /^case: the door/,
    runs: [0.6, 0.75, 0.85].map(within => ({ map: HARD, seats: ["helper", "a"], world: { add: at([[5, 5]]) }, steps: [drag("helper", "Hero 1", [], [5, 18]), { who: "helper", do: "clickDoor", door: "door", token: "Hero 1", within }] })),
    check: r => (doorShut(r) ? ["the door was shut beside the token"] : []) },
  "H1-01": { fix: "da091543", title: "on a page with a slow frame a door cut does not reach the walk: it runs on through the shut door", shows: /^wall: .*drawn through the shut door/,
    runs: [[60, 450, 200], [180, 350, 500], [300, 250, 200]].map(([at, ms, after]) => ({ map: BEND, seats: ["a", "b"], steps: [drag("a", "Hero 1", [], [3, 18]), { who: "a", do: "stall", ms, at }, shut(at + ms + after)] })) },
  "H1-04": { fix: "da091543", title: "a Large walks through a door one square wide", shows: /^case: through/,
    runs: [[4, 9]].map(to => ({ map: "\n#############\n#.....#.....#\n#.....#.....#\n#.....#.....#\n#...........#\n#.....#.....#\n#.....#.....#\n#############", seats: ["helper"], world: { add: [{ name: "Hero 1", owner: "a", size: 2, at: [3, 1] }] }, steps: [drag("helper", "Hero 1", [], to)] })),
    check: r => (r.end["Hero 1"].x >= 600 ? ["through a gap it does not fit"] : []) },
  "H3-01": { fix: "9d765a8c", title: "a group clicked to a stop in a fight rests two on one square", shows: /^restOverlap/,
    runs: [1.5].map(squares => ({ map: HARD, seats: ["helper", "a"], world: { add: at(BACK) }, steps: [{ who: "bot", do: "fight" }, all("helper", 6, [5, 18], { at: 500 }), click("helper", "Hero 1", squares)] })) },
  "H3-04": { fix: "9d765a8c", title: "a single drop let go before its search is done is lost", shows: /^(lost|expect)/,
    runs: [50, 450, 700].map(settle => ({ map: HARD, cpu: 0.5, seats: ["a"], world: { add: at([[2, 3]]) }, steps: [drag("a", "Hero 1", [], [23, 30], { ms: 20, settle })], expect: { exact: { "Hero 1": [23, 30] } } })) },
  "H3-05": { fix: "9d765a8c", title: "members whose wave is on its way when the group is clicked to a stop walk on", shows: /^(wentOn|case)/,
    runs: [800, 1100].map(ms => ({ map: HARD, latency: 105, seats: ["helper", "a"], world: { add: at(BACK) }, steps: [all("helper", 6, [5, 18]), { who: "helper", do: "click", token: "Hero 1", at: ms }] })),
    check: r => { const t = r.steps[1].until + 400, on = r.moves.filter(m => !m.stop && m.at > r.steps[1].until && m.at < t).map(m => m.name).filter(n => r.end[n].x > 1200); return on.length ? [`${on} walked on into the far room`] : []; } },
  "H3-13": { fix: "9d765a8c", title: "a quick flick lands where core's drag lagged, not where the pointer came up", shows: /^expect/,
    runs: [60, 120].map(ms => ({ map: FIELD, seats: ["a"], world: { add: at([[3, 1]]) }, steps: [drag("a", "Hero 1", [], [5, 12], { flick: true, ms })], expect: { exact: { "Hero 1": [5, 12] } } })) },
  "H4-01": { fix: "c69e7fe7", title: "the first group drag on a long way round is refused, its search only out of time: No route there", shows: /^case: refused: anchorNoRoute/,
    runs: [[13, 14], [8, 30]].map((to, i) => ({ map: HARD, cpu: i ? 0.4 : 0.3, seats: ["helper"], world: { add: at([[2, 3], [2, 4], [3, 3]]) }, steps: [all("helper", 3, to, { ms: 20, settle: 50 })] })),
    check: r => (stayed(r, "Hero 1") ? [`refused: ${r.why.helper}, told: ${r.toasts.helper}`] : []) },
  "HX1-04": { fix: "a68019eb", title: "in a fight a door shuts on a member crossing it: it walks on eight squares into the far room", shows: /^case: went on/,
    runs: [420, 480].map(ms => ({ map: HARD, cpu: 0.03, seats: ["helper", "a"], world: { add: at([[5, 7]], { walk: 120 }) }, steps: [{ who: "bot", do: "fight" }, all("helper", 1, [5, 18], { at: 500 }), shut(ms, { when: { on: "helper", walking: "Hero 1", squares: 0.2 } })] })),
    check: r => (doorShut(r) && r.end["Hero 1"].x >= 1300 ? [`went on to ${sq(r, "Hero 1")}`] : []) },
  "HX1-01": { fix: "a68019eb", title: "the GM drags a token whose eyes do not see round the corner: it walks through one that stands there", shows: /^case: through/,
    runs: [[[4, 13], [1, 14], 3]].map(([guard, to, n]) => ({ map: HARD, cpu: 0.03, explored: true, seats: ["helper"], world: { add: [...at(BACK.slice(0, n)), { name: "Guard", owner: null, disposition: -1, type: "npc", at: guard }] }, steps: [all("helper", n, to, { settle: 800 })] })),
    check: r => (near(r, "Hero 1", "Guard") < 0.5 ? [`through the guard, ${near(r, "Hero 1", "Guard").toFixed(2)} square from its middle`] : []) },
  "HX1-02": { fix: "a68019eb", title: "two players send their groups through a one-wide corridor against each other: the waves walk through each other", shows: /^case: through/, now: "Joe, 2026-11-24: two tokens that both move may brush",
    runs: [300, 600].map(ms => ({ map: HARD, cpu: 0.03, seats: ["a", "b"], world: { add: [...at([[5, 8], [4, 8], [6, 8]], { owner: "a" }), ...[[5, 15], [4, 15], [6, 15]].map((p, i) => ({ name: `Foe ${i + 1}`, owner: "b", at: p }))] },
      steps: [{ who: "a", do: "select", tokens: names(3) }, { who: "b", do: "select", tokens: ["Foe 1", "Foe 2", "Foe 3"], early: 0 }, all("a", 3, [5, 17], { at: 1500 }), { ...drag("b", "Foe 1", ["Foe 2", "Foe 3"], [5, 6]), at: 1500 + ms }] })),
    check: r => { const d = Math.min(...names(3).flatMap(a => [1, 2, 3].map(n => apart(r, a, `Foe ${n}`)))); return d < 0.6 ? [`through each other, ${d.toFixed(2)} square apart`] : []; } },
  "S1R1-04": { fix: "f984adb1", title: "a single drag in a fight walks through three standing heroes", shows: /^case: through/, now: "0.12: in a fight dnd5e's own rule holds, an ally's space is walked through",
    runs: [{ map: FIELD, seats: ["a"], world: { add: at([[3, 2], [3, 5], [3, 7], [3, 9]], { walk: 120 }) }, steps: [{ who: "bot", do: "fight" }, drag("a", "Hero 1", [], [3, 12], { at: 500 })] }],
    check: r => some(["Hero 2", "Hero 3", "Hero 4"], n => (near(r, "Hero 1", n) < 0.5 ? `through ${n}` : null)) },
  "S1R1-07": { fix: "f984adb1", title: "a Large in a group cut short at a door too narrow rests off the grid", shows: /^case: off the grid/,
    runs: [[2, 9]].map(to => ({ map: "\n#############\n#.....#.....#\n#.....#.....#\n#.....#.....#\n#...........#\n#.....#.....#\n#.....#.....#\n#############", seats: ["helper"], world: { add: [{ name: "Hero 1", owner: "a", at: [4, 4] }, { name: "Hero 2", owner: "a", size: 2, at: [3, 1] }] }, steps: [all("helper", 2, to)] })),
    check: r => (offGrid(r, "Hero 2") ? [`off the grid at ${sq(r, "Hero 2")}`] : []) },
  "AR1-01": { before: "4c1ced22~1", fix: "08178b94", firstTry: "4c1ced22", title: "a fight move goes on through a door shut mid-move once the GM looks at another scene (the first repair, 0.8.3, did not hold: AR2-01)", shows: /^(wall|case)/,
    runs: [900, 1200].map(ms => ({ map: HARD, seats: ["helper", "a"], world: { add: at([[5, 4]], { walk: 120 }) }, steps: [{ who: "bot", do: "fight" }, drag("helper", "Hero 1", [], [5, 18], { at: 500 }), { who: "helper", do: "view", scene: "elsewhere", when: { walking: "Hero 1", squares: 1.5 } }, shut(ms + 1500)] })),
    check: r => (r.end["Hero 1"].x >= 1100 ? [`it is past the shut door, charged ${r.spent["Hero 1"]} ft`] : []) },
  "AR1-03": { fix: "4c1ced22", title: "a macro's plain update is cut by the module on its way past a standing token", shows: /^(expect|case: cut)/, check: r => (r.moves.length > 1 ? [`cut: ${r.moves.length} moves for one update`] : []),
    runs: [{ map: FIELD, seats: ["helper"], world: { add: at([[3, 2], [3, 7]]) }, steps: [{ who: "helper", do: "put", token: "Hero 1", to: [3, 12], how: "update" }], expect: { exact: { "Hero 1": [3, 12] } } }] },
  "AR1-05": { fix: "4c1ced22", title: "Ctrl+Z after a group's drag takes back one wave only", shows: /^case: not back/,
    runs: [{ map: HARD, seats: ["helper", "a"], world: { add: at(BACK) }, steps: [all("helper", 6, [5, 18]), { who: "helper", do: "undo", at: 9000 }] }],
    check: r => some(names(6), n => (stayed(r, n) ? null : `not back: ${n}`)) },
  "AR1-06": { fix: "4c1ced22", title: "Ctrl+Z after a fight move takes back one square only", shows: /^case: not back/,
    runs: [{ map: FIELD, seats: ["a"], world: { add: at([[3, 2]], { walk: 60 }) }, steps: [{ who: "bot", do: "fight" }, drag("a", "Hero 1", [], [3, 8], { at: 500 }), { who: "a", do: "undo", at: 6000 }] }],
    check: r => (stayed(r, "Hero 1") ? [] : ["not back at its start"]) },
  "AR1-07": { fix: "4c1ced22", title: "a fight's walk goes through a token that came to stand in its way after the drop", shows: /^case: through/, now: "0.12: in a fight dnd5e's own rule holds, an ally's space is walked through",
    runs: [400, 800].map(ms => ({ map: HARD, cpu: 0.03, seats: ["helper", "a"], world: { add: [...at(BACK.slice(0, 3), { walk: 120 }), { name: "Friend", owner: null, at: [9, 20] }] }, steps: [{ who: "bot", do: "fight" }, all("helper", 3, [5, 20], { at: 500 }), { who: "bot", do: "put", token: "Friend", to: [5, 16], when: { on: "helper", walking: "Hero 1", squares: 0.1 }, at: ms }] })),
    check: r => some(names(3), n => (near(r, n, "Friend") < 0.4 ? `through the friend: ${n}` : null)) },
  "AR1-08": { fix: "4c1ced22", title: "a follower rests inside a member its owner stopped", shows: /^restOverlap/,
    runs: [3.5, 5].map(squares => ({ map: HARD, latency: 150, jitter: 40, cpu: 0.03, seats: ["helper", "a"], world: { add: at(BACK) }, steps: [all("helper", 6, [5, 18]), click("a", "Hero 2", squares)] })) },
  "AR1-09": { fix: "4c1ced22", title: "a mount dragged alone leaves its rider behind", shows: /^case: the rider/,
    runs: [{ map: FIELD, seats: ["a"], world: { add: [{ name: "Hero 1", owner: "a", size: 2, at: [3, 2] }, { name: "Hero 2", owner: "a", at: [3, 2] }] }, steps: [drag("a", "Hero 1", [], [3, 10], { riders: ["Hero 2"] })] }],
    check: r => (r.end["Hero 1"].x > 900 && r.end["Hero 2"].x < 900 ? ["the rider was left behind"] : []) },
  "AR1-12": { fix: "4c1ced22", title: "a flying token goes round the crowd on the ground", shows: /^case: round/,
    runs: [{ map: FIELD, seats: ["a"], world: { add: [{ name: "Hero 1", owner: "a", fly: true, at: [3, 2] }, ...[1, 2, 3, 4, 5].map(i => ({ name: `Guard ${i}`, owner: null, disposition: -1, type: "npc", at: [i, 7] }))] }, steps: [drag("a", "Hero 1", [], [3, 12])] }],
    check: r => (r.moves[0]?.route.some(p => Math.abs(p.y - 350) > 20) || r.end["Hero 1"].x !== 1200 ? ["round the crowd below"] : []) },
  "AR2-02": { fix: "08178b94", title: "a fight's group drag through a corridor rests two on one square", shows: /^restOverlap/,
    runs: [4, 6].map(n => ({ map: HARD, cpu: 0.05, seats: ["helper", "a"], world: { add: at(BACK.slice(0, n), { walk: 120 }) }, steps: [{ who: "bot", do: "fight" }, all("helper", n, [3, 15], { at: 500 })] })) },
  "AR2-08": { fix: "08178b94", title: "a player's click on their own token in the GM's group does not stop it", shows: /^wentOn|^case/,
    runs: [0.8].map(squares => ({ map: HARD, seats: ["helper", "a"], world: { add: at(BACK) }, steps: [all("helper", 6, [5, 18]), click("a", "Hero 1", squares)] })),
    check: r => (r.end["Hero 1"].x > 1300 ? ["it walked on"] : []) },
  "AR3-01": { fix: "e6c40779", title: "a row beside a door dragged through it: some stay where they stand, for no reason", shows: /^case: stayed/,
    runs: [[2, 9]].map(to => ({ map: "\n####################\n#..................#\n#..................#\n#..................#\n#########/##########\n#..................#\n#..................#\n####################", seats: ["helper"], world: { add: at([14, 13, 12, 11, 10, 9, 8, 7, 6].map(c => [5, c])) }, steps: [all("helper", 9, to)] })),
    check: r => { const s = names(9).filter(n => stayed(r, n)); return s.length ? [`stayed: ${s}`] : []; } },
  "AR3-03": { fix: "e6c40779", title: "a fight's group drag moves each member one square and stops", shows: /^case: only/, now: "0.9.0 replaced it: a fight's group walks one member at a time",
    runs: [{ map: FIELD, seats: ["helper"], world: { add: at([[3, 4], [3, 3], [3, 2], [3, 1]], { walk: 120 }) }, steps: [{ who: "bot", do: "fight" }, all("helper", 4, [3, 12], { at: 500 })] }],
    check: r => { const s = names(4).filter(n => r.end[n].x - r.start[n].x < 350); return s.length > 1 ? [`only a square or so: ${s}`] : []; } },
  "TUNNEL": { before: "ee93442b", fix: "403f2dd7", title: "four dropped 11 squares into a one-wide tunnel: no room, says the notice (Joe's hands-on)", shows: /^case: stayed/,
    runs: [{ map: "S03", seats: ["a"], steps: [all("a", 4, "dropIn11")] }], check: r => { const s = names(4).filter(n => stayed(r, n)); return s.length ? [`stayed: ${s}`] : []; } },
  "S05.a": { fix: "e0548c2d", title: "a quick single drop over the spiral stair does nothing, silently", shows: /^(lost|case)/,
    runs: [[0.12, 50], [0.6, 250]].map(([cpu, settle]) => ({ map: "S05", cpu, seats: ["a"], steps: [drag("a", "Hero 1", [], [45, 6], { ms: 20, settle })] })), check: r => (stayed(r, "Hero 1") ? ["it did not move"] : []) },
  "S06.a": { fix: "e0548c2d", title: "a group over a narrow way on a page slower than Node: No route there", shows: /^case: stayed/,
    runs: [0.5].map(cpu => ({ map: "S06", cpu, seats: ["a"], steps: [all("a", 2, "dropScurve", { flick: true, ms: 100 })] })), check: r => (stayed(r, "Hero 1") ? [`stayed: ${r.toasts.a}`] : []) },
  "S05.j3": { fix: "197aaf20", title: "a drop with the pointer on the stair's narrowest point: No route there", shows: /^case: stayed/,
    runs: [1, 4].map(n => ({ map: "S05", seats: ["a"], steps: [all("a", n, "dropMid", { settle: 1200 })] })), check: r => (stayed(r, "Hero 1") ? [`stayed: ${r.toasts.a}`] : []) },
  "S02.d": { fix: "197aaf20", title: "a swarm round a Large off a wall leaves touching squares empty", shows: /^case: only/, found: "FOUND 11",
    runs: [{ map: "S02", seats: ["helper"], steps: [drag("helper", "Monster 9", [1, 2, 3, 4, 5, 6, 7, 8, 10].map(i => `Monster ${i}`).concat(names(4)), "dropL")] }],
    check: r => { const t = r.end["Target L"], n = Object.keys(r.end).filter(k => k !== "Target L" && r.end[k].x >= t.x - 105 && r.end[k].x <= t.x + 205 && r.end[k].y >= t.y - 105 && r.end[k].y <= t.y + 205).length; return n < 12 ? [`only ${n} of 12 touch it`] : []; } },
  "S05.p": { fix: "f3ead5b0", title: "eight dragged back and forth over the stair: No route there, every time members stand in its mouth", shows: /^case: refused/,
    runs: [stair(3)], check: r => some(r.orders, (o, i) => (o.sent["Hero 1"] === undefined ? `refused, order ${i + 1}: ${r.toasts.a.at(-1)}` : null)) },
  "S05.q": { fix: "d2281fcf", title: "eight over the stair and back: some are left in the far room, unnamed", shows: /^case: left/,
    runs: [stair(2)],
    check: r => { const toB = r.orders.length % 2, s = names(8).filter(n => r.end[n].x < 900 && (toB ? r.end[n].y < 3400 : r.end[n].y > 4100)), t = String(r.toasts.a); return s.filter(n => !t.includes(n)).length ? [`left in the far room: ${s} (${t})`] : []; } },
  "S05.i": { fix: "85c67aad", title: "eight over the stair: the page stands still while it plans", shows: /^case: the page/,
    runs: [{ map: "S05", seats: ["a"], world: { add: stairs }, steps: [all("a", 8, "dropB")] }], check: r => (r.facts.longestTaskMs > 200 ? [`the page stood still for ${r.facts.longestTaskMs} ms`] : []) },
  "UsK0VE": { fix: "ad84ee9c", title: "a dead body in a one-wide corridor bars the way (a player's report)", shows: /^expect/,
    runs: [{ map: LANE, seats: ["a"], world: { add: [{ name: "Goblin", owner: null, type: "npc", disposition: -1, hp: 0, statuses: ["dead"], at: [2, 8] }] }, steps: [drag("a", "Hero 1", [], [3, 11])], expect: { exact: { "Hero 1": [3, 11] } } }] },
  "D0": { before: "59d707a0", fix: "e3f2d27a", title: "an ally standing in a corridor bars a single drag", shows: /^expect/,
    runs: [{ map: LANE, seats: ["a"], world: { add: [{ name: "Friend", owner: "b", at: [2, 8] }] }, steps: [drag("a", "Hero 1", [], [3, 11])], expect: { exact: { "Hero 1": [3, 11] } } }] },
  "VAULT": { before: "59d707a0", fix: "75b8ab96", over: "the bars in the vault's portcullises were part of it, and Joe deleted them in 2026-12", title: "from a tight square no route to the NE room of the vault", shows: /^expect/,
    runs: [[[35, 21], [16, 32]], [[47, 9], [16, 33]]].map(([from, to]) => ({ map: "vault:open", world: { at: { "Hero 1": from }, heroes: 1 }, seats: ["a"], steps: [drag("a", "Hero 1", [], to, { settle: 1500 })], expect: { exact: { "Hero 1": to } } })) },
  "D8": { before: "59d707a0", fix: "9482c684", title: "four and eight dragged into the carpet room: members left behind", shows: /^(expect|case|late)/, runs: CASES.V05.runs.slice(0, 2), check: CASES.V05.check },
  "S6-V04": { fix: "f3ab145c", title: "24 tokens: the last sets off more than 4 s after the click", shows: /^late/, runs: CASES.V04.runs.slice(0, 1), now: "it runs as V04" },
  "S6-V17": { fix: "59f91555", title: "a second Move party here is told 'took over' about the first, finished one", shows: /^expect: a was told/, runs: CASES.TWICE.runs, now: "it runs as TWICE" },
};
