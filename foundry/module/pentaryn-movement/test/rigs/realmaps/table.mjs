/**
 * The same asks as scenarios of the table (../table/play.mjs) by the new core's rules, with real Foundry clients walking them:
 * `scenarioOf(plan, ask, how)`. Squares there are [row, column] of a token's top left.
 *
 * Heroes: up to four players, each with his hero pinned to him; the fifth to eighth are their summons and so follow. A
 * party is player a's "Follow me here", a single hero his "Move here". A Large one and a crowd are the GM's: he selects
 * them and converges.
 *
 * `how.fog`: "off" (no token vision: everything is known), "all" (token vision, all explored), "path" (only a corridor
 * along the shortest ways is explored: he has been there), "seen" (nothing but what they have seen themselves).
 */
import { MAPS } from "./asks.mjs";
import { Answers } from "./answer.mjs";

const OWNERS = ["a", "b", "c", "d"];
/** Squares either side of a way that count as explored where only the path is. */
const CORRIDOR = 2.5;

/** The corridor: round every hero's shortest way to the goal (and on to the second one), else round where he stands. */
export function corridorOf(plan, ask) {
  const A = new Answers(plan, ask.doors, ask.size), near = [];
  let open = null;
  for (const h of ask.heroes) {
    // (Before a shut door he has been along the way as it is with the door open; a secret one stays unknown.)
    const way = h.reach === "yes" ? A.way(h.at, ask.goal) : ask.door ? (open ??= new Answers(plan, {}, ask.size)).way(h.at, ask.goal) : null;
    near.push(way ?? [h.at, h.at]);
    const then = way && ask.then && A.way(way[Math.floor(way.length * ask.then.share)], ask.then.goal);
    if (then) near.push(then);
  }
  return { near, within: CORRIDOR };
}

export function scenarioOf(plan, ask, { seed = 1, fog = "off" } = {}) {
  const [key] = ask.id.split("."), { source, scene, level } = MAPS[key], half = ask.size === "large" ? 1 : 0.5, at = ([x, y]) => [y - half, x - half];
  const foes = ask.size === "large" || ask.id.endsWith(".crowd"), names = ask.heroes.map(h => h.id), [lead] = names, players = foes ? [] : OWNERS.slice(0, names.length);
  const add = ask.heroes.map((h, i) => ({ name: h.id, at: at(h.at), owner: foes ? null : OWNERS[i % 4], ...(foes ? { disposition: -1, type: "npc" } : {}), ...(ask.size === "large" ? { size: 2 } : {}) }));
  const order = to => (foes ? { who: "helper", do: "go", how: "converge", to: at(to) } : { who: "a", do: "go", how: names.length > 1 ? "follow" : "here", to: at(to) });
  // Every plain door open and every secret one shut, but for those the ask names.
  const doors = { all: 1, ...Object.fromEntries(plan.lines.filter(l => l.door === 2).map(l => [l.id, 0])), ...Object.fromEntries((ask.doors?.shut ?? []).map(id => [id, 0])), ...Object.fromEntries((ask.doors?.open ?? []).map(id => [id, 1])) };
  const steps = [...(foes ? [{ who: "helper", do: "control", tokens: names }] : []), { ...order(ask.goal), ...(foes ? { at: 100 } : {}) }];
  if (ask.then) steps.push({ ...order(ask.then.goal), when: { walking: lead, squares: Math.max(1, ask.heroes[0].far[0] * ask.then.share), ms: 120000 } });
  const all = r => ask.heroes.every(h => h.reach === r);
  return { engine: "core", map: { real: { source, scene, level } }, ...(plan.above.length ? { others: ["wall-height"] } : {}), world: { add, doors }, seats: foes ? ["helper"] : players, seed, steps,
    ...(fog === "off" ? {} : { explored: fog === "path" ? corridorOf(plan, ask) : fog }),
    // (Where there is no way he has been nowhere but round his own place: he is sent into the unknown, and goes as far as he knows.)
    expect: ask.then || fog === "seen" || (fog === "path" && (ask.secret || all("no"))) ? {} : all("no") && !ask.door ? { none: true, ...(ask.secret ? { untold: { a: "door|secret" } } : {}) } : {} };
}
