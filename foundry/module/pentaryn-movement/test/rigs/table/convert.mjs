/**
 * The cases as the new core's rules have them (context/plans/movement-core-2026-12.md). The scenarios of cases.mjs,
 * history.mjs, gen.mjs and key/asks.mjs stay as they are, for the engine they were written for; asked for with `engine:
 * "core"` they come through here: `toCore` changes what people do at the table, for a named case and a generated one
 * alike, and CHANGED holds what a named case expects otherwise, each with the rule of the design that changed it. Nothing
 * else may differ. context/plans/movement-table/CONVERTED.md is this file told: `node convert.mjs` writes it, core.test.mjs holds it to that.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { mapOf } from "./maps.mjs";

/** Where it is told. */
export const CONVERTED = new URL("../../../../../../context/plans/movement-table/CONVERTED.md", import.meta.url);

const isPlayer = who => who?.length === 1;
const DRAG_ONLY = ["waypoints", "via", "ms", "settle", "shift", "flick", "exact"];
const without = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/** What people do: one dragged token stays a drag, as Foundry has it, and so does a player's hero with those who follow it; several of a GM's are Move selected here, in a fight one drag. Move party here is Follow me here. */
export function toCore(s) {
  if (s.engine === "core") return s;
  const { world = {}, found, ...rest } = structuredClone(s), owned = [...mapOf(s.map).tokens, ...(world.add ?? [])], heroOf = who => owned.find(t => t.owner === who)?.name;
  const steps = s.steps.map((x, i) => {
    if (x.do === "drag") return !x.with?.length ? x : mapOf(s.map).fight || s.steps.slice(0, i).some(y => y.do === "fight") ? without(x, ["with"]) : isPlayer(x.who) ? x : { ...without(x, DRAG_ONLY), do: "go", how: "follow" };
    if (x.do === "party" || x.do === "api") return { ...without(x, ["tokens"]), do: "go", how: mapOf(s.map).fight ? "here" : "follow", ...(x.do === "api" ? { api: true } : {}) };
    if (x.do === "follow") return { who: x.who, do: "mode", to: x.on ? "follow" : "never", ...(x.at !== undefined ? { at: x.at } : {}) };
    return x;
  });
  // The mode is the player's, not a token's: false was the lone wolf's.
  const follow = Object.fromEntries(Object.entries(world.follow ?? {}).map(([k, v]) => [k, v === false ? "never" : v === true ? "follow" : v])), change = {};
  for (const [n, c] of Object.entries(world.change ?? {})) { const { follow: mode, ...more } = c, owner = owned.find(t => t.name === n)?.owner; if (mode === "never" && owner) follow[owner] = "never"; if (Object.keys(more).length) change[n] = more; }
  return JSON.parse(JSON.stringify({ ...rest, engine: "core", world: { ...world, ...(Object.keys(follow).length ? { follow } : {}), ...(world.change ? { change } : {}) }, steps }));
}

/* ── what a named case expects otherwise ── */
const HEROES = [1, 2, 3, 4, 5, 6, 7, 8].map(n => `Hero ${n}`), sq = (r, n) => [r.end[n].y / r.map.grid, r.end[n].x / r.map.grid];
const mid = (r, n) => { const h = (r.start[n].size * r.map.grid) / 2; return { x: r.end[n].x + h, y: r.end[n].y + h }; };
/** Beside a shut door: not further than a square and a bit from its line. */
const atDoor = (r, n) => r.map.walls.some(w => { if (!w.door || w.ds === 1) return false; const p = mid(r, n), [x0, y0, x1, y1] = w.c, t = Math.max(0, Math.min(1, ((p.x - x0) * (x1 - x0) + (p.y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2 || 1))); return Math.hypot(p.x - x0 - t * (x1 - x0), p.y - y0 - t * (y1 - y0)) <= 1.3 * r.map.grid; });
const noNoRoute = { untold: { a: "No route" } }, walksUp = r => (atDoor(r, "Hero 1") ? [] : [`Hero 1 is not at the shut door, but at (${sq(r, "Hero 1")})`]);
/** He turned where he was, and went straight: the last way of `n` is no longer than it has to be, and is not his first. */
const turned = (r, names) => names.flatMap(n => { const list = r.moves.filter(m => m.name === n && !m.stop), way = list.at(-1)?.route ?? []; if (list.length < 2) return [`${n} was sent once: the case says nothing`];
  const long = way.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - way[i].x, p.y - way[i].y), 0) / 100, far = Math.hypot(way.at(-1).x - way[0].x, way.at(-1).y - way[0].y) / 100;
  return long > far * 1.1 + 1 ? [`${n} went ${long.toFixed(1)} squares to a place ${far.toFixed(1)} off`] : []; });
/** Nobody is further on than `most` squares from where he was drawn when step `i` was done. */
const stoodStill = (r, names, i, most = 2) => names.flatMap(n => { const was = r.tracks[n]?.findLast(p => p[0] <= r.steps[i].until), p = mid(r, n), far = was ? Math.hypot(p.x - was[1], p.y - was[2]) / r.map.grid : 0; return far > most ? [`${n} went ${far.toFixed(1)} squares on`] : []; });

/** A drag in a fight is Foundry's own: what our walk does there is asked of Move here. */
const byMenu = steps => steps.map(x => (x.do === "drag" ? { ...without(x, [...DRAG_ONLY, "with"]), do: "go", how: "here" } : x));

/** The rules, in the design's words. */
const RULE = {
  drag: "One dragged token gets our way; several by the right-click request",
  beyond: "A click beyond a shut door he can see: walk up to it, not \"No route\"",
  gm: "Each player's page moves its own hero; the GM is not needed, his page moves only heroes with no player online",
  once: "Everybody starts at once",
  end: "A door shuts or a click stops: everyone stops first; then whoever overlaps is pushed apart, one round, short moves",
  own: "In a fight a drag is Foundry's own; the walk of ours there is Move here",
  native: "Players and GM drag natively",
  loose: "Heroes come to rest, or are stopped, loosely: on no square",
  line: "A dropped connection ends the walk; nothing goes on with it",
  fight: "A fight starts: all stop, each on a square of his own",
  click: "Anybody else's click stops his own hero only; the giver's or the GM's stops all",
  marks: "Several by the right-click request, which has no marked points",
  wolf: "Nobody stays behind without a reason told",
  pinned: "Who answers: heroes pinned, on this map and level",
  unseen: "Foes this asker cannot see do not bend or block the way",
  newest: "The newest order wins",
  body: "Body and combat space are two sizes: a Large fits through 4 ft",
  jam: "Dropped with the old engine: a door that will not shut beside a walker",
};

/**
 * id -> { rule, was, now, expect, check, revive }: `expect` in place of the old one (a function gets the run's number),
 * `check` in place of the old check (null: none); `runs`: what differs in the scenarios; `revive`: it was not asked of
 * 0.12, and the new rules ask it again.
 */
export const CHANGED = {
  V07: { rule: RULE.beyond, was: "nobody moves while the door is shut; told \"No route there: a door is shut\"", now: "they walk up to the door at once, nobody is told \"No route\"; opened, the second order brings all in",
    expect: () => ({ arrive: HEROES, ...noNoRoute }), check: r => (r.moves.some(m => m.at < r.orders[1].at) ? [] : ["nobody walked up to the shut door"]) },
  V08: { rule: RULE.beyond, was: "nobody moves; told \"No route there\"", now: "they walk up to the locked door and stop before it (a locked door is a shut one he can see); no locked door is crossed (judge: wall)", expect: () => noNoRoute, check: walksUp },
  V10: { rule: RULE.beyond, was: "ends within 3 squares of the drop, or stays and is told", now: "the same; or he stands before a shut door, where only that was in the way; staying is told by Foundry's ruler, which marks the drop as out of reach ('Players and GM drag natively')",
    check: r => { const [row, col] = sq(r, "Hero 1"), [i, j] = r.scenario.to, off = Math.max(Math.abs(row - i), Math.abs(col - j)), stayed = row === 34 && col === 20;
      return !stayed && off > 3.01 && !atDoor(r, "Hero 1") ? [`ended ${off.toFixed(1)} squares from the drop`] : []; } },
  V12: { rule: RULE.body, was: "a Large follower stays outside a 5 ft door, named", now: "he comes in too, or is named", expect: () => ({ arrive: HEROES.slice(1) }) },
  V14: { rule: RULE.wolf, was: "a lone wolf stays, and is no news", now: "he stays, and the giver is told so", expect: () => ({ arrive: HEROES.slice(1).filter(n => !["Hero 3", "Hero 4"].includes(n)), stay: ["Hero 3", "Hero 4"], named: ["Hero 3"] }) },
  V16: { rule: RULE.gm, was: "the player's own tokens go; told \"No GM connected\"", now: "the same go, since nobody else's player is there; the three heroes without a player are named", expect: () => ({ arrive: ["Hero 1", "Hero 2"], stay: HEROES.slice(2), named: ["Hero 3", "Hero 5", "Hero 7"] }) },
  V18: { rule: RULE.newest, was: "the newer wins, and the older giver is told \"took over\"", now: "the newer wins; the design asks for no notice to the older giver", expect: () => ({ exact: { "Hero 1": [11, 16] } }) },
  V09: { rule: RULE.end, was: "whoever had not passed the door rests outside, on a whole square", now: "the same, by his middle: he stands before the door, on no square", check: r => HEROES.filter(n => { const p = mid(r, n); return p.x < 2250 && p.y >= 5550 && p.y <= 6300 && !(r.tracks[n] ?? []).some(([t, x]) => t <= r.steps[1].until + 200 && x < 2250); }).map(n => `${n} is in the room, and had not passed the door when it shut`) },
  V20: { rule: RULE.fight, was: "who walks finishes, who has not set off stays and is named", now: "all stop, on squares of their own (judge: fightOn, offSquare, share)", expect: () => ({}), check: null },
  V21: { rule: RULE.gm, was: "what the GM walks finishes when the giver reloads; the rest may stay", now: "everybody finishes: each walk is one write, made at the click", expect: () => ({ arrive: HEROES }), check: null },
  DOOR: { rule: RULE.beyond, was: "told \"a door is shut\", nobody moves; opened, they come in; Hero 3 is clicked 2 squares on", now: "they walk up to the door; opened, the second order brings them in; the click on Hero 3, 4.3 squares on (by the first order he comes 4 squares far), stops him alone, as before", steps: s => s.with(-1, { ...s.at(-1), when: { walking: "Hero 3", squares: 4.3 } }), expect: () => ({ arrive: ["Hero 1", "Hero 2", "Hero 4"], ...noNoRoute }) },
  LOOK: { rule: RULE.beyond, was: "told \"a door is shut\", nobody walks up to it", now: "they walk up to it", expect: () => noNoRoute, check: walksUp },
  TWICE: { rule: "Heroes spread loosely round the spot", was: "the second order leads to (4, 1), and nobody comes back to his start", now: "to (2, 4): round (4, 1) Hero 3 has his place nearest, which is where he started", steps: s => s.with(-1, { ...s.at(-1), to: [2, 4] }) },
  DARK: { rule: RULE.unseen, was: "goes round the foe he cannot see; in a fight stops before him, told \"in the way\"", now: "the unseen foe neither bends nor stops the way; in a fight, where a drag is Foundry's own, he is stopped before him and nothing is said", expect: i => (i === 2 ? { stay: ["Lurker", "Lurker 2"] } : undefined) },
  RIDER: { rule: "Riders go with their mount: a later stage", was: "the rider keeps his place on the mount", now: "he follows, and rests beside it", expect: () => ({ arrive: ["Hero 1", "Hero 2"] }), check: null },
  ANEW: { rule: RULE.newest, was: "turns where he is drawn, in the same write (a jump to where he is, then the way)", now: "the newer order ends the older walk where he is, then he goes there straight", check: r => turned(r, HEROES.slice(0, 3)) },
  BACK: { rule: RULE.newest, was: "turns where he is drawn, in the same write", now: "the newer order ends the older walk where he is, then he goes there straight", check: r => turned(r, ["Hero 1"]) },
  ASTRAY: { rule: RULE.gm, was: "the move goes out as the line comes back, across the door that shut, and is stopped", now: "whoever has not set off when the door shuts does not cross it (judge: wall)", check: null },
  AWAY: { rule: RULE.end, was: "all stop, exactly on their ways", now: "all stop where they are, then step out of each other", check: r => HEROES.slice(0, 3).filter(n => r.end[n].x > 1800).map(n => `${n} went on`) },
  UNSEEN: { rule: RULE.click, was: "the giver's click stops all, his own hidden hero too", now: "the same; the hidden hero counts on no page, so he may not have gone at all" },
  RACE: { rule: RULE.click, was: "the follower rests where the click that reached the server first saw him: his owner's", now: "the giver's click ends all, the owner's finds him stopped or ends him where he is: he rests short of his goal, the same on all pages",
    check: r => (sq(r, "Hero 2")[1] < 10 ? [] : [`Hero 2 is at column ${sq(r, "Hero 2")[1]}`]) },
  BREAKS: { rule: RULE.fight, was: "who waits for his turn stays and is named; who walks finishes", now: "all stop on squares of their own", check: null },
  TURN: { rule: RULE.own, steps: byMenu, was: "after Next Turn no more than two more squares are written", now: "after Next Turn he goes no further than two squares", check: r => stoodStill(r, ["Hero 1"], 2) },
  "R7-2": { rule: RULE.own, steps: byMenu, was: "after Next Turn nobody is written more than two squares", now: "after Next Turn nobody goes further than two squares", check: r => stoodStill(r, HEROES.slice(0, 6), 2) },
  CROWD: { rule: RULE.end, was: "stops at the first free spot ahead (column 8)", now: "stops where he is, in one write, and steps out of his friend, forward or back (judge: share, pushed)", check: r => { const n = r.moves.filter(m => m.stop).length, [, col] = sq(r, "Hero 1"); return n === 1 && col < 9 ? [] : [`${n} stops, he rests at column ${col.toFixed(2)}`]; } },
  GONE: { rule: RULE.line, was: "a click by the owner of all stops all, the giver gone", now: "a converge is written by the GM who gave it: he leaves and all stop there; the click finds nobody walking", check: r => HEROES.slice(0, 6).filter(n => r.end[n].x > 1650).map(n => `${n} walked on to its end`) },
  ALLY: { rule: "Floor or rock beyond a wall is \"No route there\" for whoever sees it", was: "the leader comes as near as he can", now: "nobody goes, the GM is told", expect: () => ({ none: true, told: { helper: "No route there" } }), check: null },
  SLIT: { rule: RULE.body, was: "a slit of 0.28 squares is too narrow", now: "one a hand narrower than a Medium needs (0.23)", steps: (list, i) => (i ? list.map(x => (x.do === "wall" ? { ...x, line: x.line.map(v => (v === 0.7 - 0.28 / 2 ? 0.585 : v === 0.7 + 0.28 / 2 ? 0.815 : v)) } : x)) : list) },
  "S02.d": { rule: RULE.loose, was: "12 touching the Large", now: "10: they rest loosely round it, not one to a square", check: r => { const t = r.end["Target L"], n = Object.keys(r.end).filter(k => k !== "Target L" && Math.abs(r.end[k].x - t.x - 50) <= 170 && Math.abs(r.end[k].y - t.y - 50) <= 170).length; return n < 10 ? [`only ${n} of 10 are by it`] : []; } },
  "R5-1": { rule: RULE.own, was: "the GM's drag of six", now: "Move here, as far as he may", steps: list => byMenu(list).map(x => (x.do === "go" ? { ...x, to: [5, 13] } : x)) },
  "HX1-04": { rule: RULE.own, was: "the GM's drag", now: "Move here", steps: byMenu },
  "AR1-01": { rule: RULE.own, was: "the GM's drag", now: "Move here", steps: byMenu },
  "R2-5": { rule: RULE.end, was: "nobody rests across the door's line", now: "each stops where he is, on his way, by his middle before the door or past it (judge: wall)", check: null },
  "S1R1-07": { rule: RULE.loose, was: "the Large rests on a square", now: "where there is room for it", check: null },
  "H3-13": { rule: RULE.native, was: "a flick lands where the pointer came up", now: "it lands where Foundry's own drag was by then, with the module off too", expect: () => ({}) },
  "R2-1": { rule: RULE.marks, was: "a block dragged by one marked point", now: "Move selected here, without it" },
  "H1-04": { rule: RULE.body, was: "a Large does not pass a door one square wide", now: "he does", expect: () => ({ exact: { "Hero 1": [4, 9] } }), check: null },
  "R4-5": { rule: RULE.end, was: "rests on a square, not in the wall beside the corridor", now: "stands where he was stopped, on his way, with room for his body beside him (judge: wall)", check: null },
  "R7-3": { rule: RULE.jam, was: "a press on a door's icon beside a walker leaves the door open", now: "the door shuts; he stops before it or is past it (judge: wall)", check: r => (r.map.walls.some(w => w.door && w.ds !== 1) ? [] : ["the door did not shut"]) },
  "R3-1": { rule: RULE.once, was: "not asked since 0.9.0: members not yet sent stay when the GM reloads", now: "nobody waits, so nobody is left when the GM reloads", revive: true },
  "R5-2": { rule: RULE.once, was: "not asked since 0.9.0, as R3-1", now: "nobody waits, so nobody is left when the GM reloads", revive: true },
};

/** Every named case under the new rules. */
export function convertCases(cases) {
  return Object.fromEntries(Object.entries(cases).map(([id, c]) => {
    const x = CHANGED[id] ?? {}, runs = c.runs.map((s, i) => { const out = toCore(x.steps ? { ...s, steps: x.steps(s.steps, i) } : s), expect = x.expect?.(i) ?? out.expect; delete out.expect; return expect ? { ...out, expect } : out; });
    // (An open bug of the old engine is no excuse for the new one.)
    return [id, { kind: c.kind, title: c.title, now: x.revive ? undefined : c.now, check: x.check === null ? undefined : x.check ?? c.check, runs }];
  }));
}

/** CONVERTED.md. `cases`: the old ones. */
export function told(cases) {
  const did = s => new Set(s.steps.map(x => (x.do === "drag" ? (!x.with?.length ? null : isPlayer(x.who) ? "pets" : "group") : ["party", "api"].includes(x.do) ? "party" : null))), ids = Object.keys(cases).filter(id => !cases[id].now && !CHANGED[id]);
  const list = what => ids.filter(id => cases[id].runs.some(s => did(s).has(what))).join(", "), row = cells => `| ${cells.map(c => String(c).replace(/\|/g, "\\|")).join(" | ")} |`;
  return `# Cases a rule of the new core changes

**Read this when:** a case behaves differently for \`--engine core\` than for the old engine, or to check what was changed for 0.13. Written by \`node foundry/module/pentaryn-movement/test/rigs/table/convert.mjs\` from convert.mjs, which is what is played; do not edit it. The rules are those of \`context/plans/movement-core-2026-12.md\`. The old cases are not touched: the old engine is still scored on them.

## What people do

The expectation stays, only the hand changes.

| Old step | Rule | New step | Named cases |
|---|---|---|---|
${[row(["the GM drags several", RULE.drag, "Move selected here, to the same place; in a fight the grabbed one alone, for several are Foundry's own there", list("group")]),
    row(["a player drags his hero and others he owns", "The grabbed one is dragged, the others follow", "the same: the others are his hero's summons, and follow it", list("pets")]),
    row(["Move party here, by the menu or the API", "the menu's new names", "Follow me here", list("party")]),
    row(["the Follow button off; `follow: false`", "Follow has three modes", "lone wolf (`never`)", "V14, and generated ones"])].join("\n")}

## What a named case expects

| Case | Rule | Old expectation | New expectation |
|---|---|---|---|
${Object.entries(CHANGED).map(([id, x]) => row([id, x.rule, x.was, x.now])).join("\n")}

## What the generators and the judge expect

| Where | Rule | Old expectation | New expectation |
|---|---|---|---|
${JUDGED.map(row).join("\n")}

Not asked of either engine, and why, stands in history.mjs (\`now\`): ${Object.keys(cases).filter(id => cases[id].now && !CHANGED[id]?.revive).join(", ")}.
`;
}
const JUDGED = [
  ["gen.mjs, kinds.mjs: `gmDrag`", RULE.drag, "a GM's drag of several", "Move selected here"],
  ["gen.mjs: `party`, `api`, `again`", "the menu's new names", "Move party here", "Follow me here"],
  ["judge `late` → `together`", RULE.once, "the last of a group sets off within 4 s", "every member within 1 s and four times the line"],
  ["judge `lost` → `silent`", RULE.wolf, "a member who stays is named, unless something cut into the order or he is a lone wolf", "always, except when a click ended the order at its start or he stands there already; wolves and cats who stay are named too"],
  ["judge `wall`", "A door is shut for a walker when it is shut on the page that moves him", "a page that has known the door shut for four times the line draws nobody through it", "judged by the page that moves him, a few frames after it heard; elsewhere he may pass like a ghost (soft)"],
  ["judge `restOverlap` → `share`", "Token circles (smaller than the square) judge overlap; no room means they stay overlapped", "excused: a race between two people, a giver who left, an undo", "circles of 70 % of a token: a fault only where one of the two had room beside him, in sight; not after an undo, nor with somebody the giver could not see or who can be written by nobody; in a fight whole squares"],
  ["judge `wentOn`, new `heldBack`", RULE.click, "whoever owns or sent all of a group stops all of it", "the giver and a GM stop all; anybody else his own hero, and the others must go on"],
  ["judge `wentOn`, how far", RULE.end, "nobody rests more than 3 squares from where he was at the click", "the same, the step aside included; not asked of a second click on one who was ended already"],
  ["judge, new `pushed`", RULE.end, "—", "nobody steps aside further than 2 squares, or a second time"],
  ["key-grid", "No precise squares out of combat", "rests on whole squares", "asked in a fight only (judge: offSquare)"],
  ["key-snap, key-none", "A click into rock ends beside it within 2.5 squares, else \"No route there\"", "within 3 squares", "within 2.5"],
  ["judge `overspent`", "Dragging in a fight is Foundry's own", "a member of a group's drag does not pass its speed", "asked of Move here; how far a drag may go is the ruler's to show"],
  ["judge, new `fightOn`", RULE.fight, "whoever was sent before the fight finishes", "nobody goes on"],
  ["key-door", RULE.beyond, "nobody moves; told \"a door is shut\"", "the leader stands at a shut door; nobody is told \"No route\""],
  ["key-refuse, key-none for a Large", RULE.body, "goes only where two squares are free side by side", "goes wherever a square is, and rests there"],
  ["key, foes", RULE.unseen, "every foe blocks", "only one the giver's page shows"],
];

if (process.argv[1] === fileURLToPath(import.meta.url)) Promise.all([import("./cases.mjs"), import("./history.mjs")]).then(([a, b]) => writeFileSync(CONVERTED, told({ ...a.CASES, ...b.HISTORY })));
