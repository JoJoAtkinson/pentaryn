#!/usr/bin/env node
/**
 * The mazes at the table, with the whole module, real Foundry pages and a player's own menu (scene.mjs):
 *
 *   node --experimental-vm-modules --no-warnings table.mjs --maze jail,helix --difficulty 1 [--seed 1] [--asks one,eight]
 *     --explored all|seen     with token vision: the whole map explored, or only what his hero has seen
 *     --out <file>            what each hero walked (draw.mjs --walked), as JSON lines
 *
 * Judged twice: by the table's rules, and what was written for each hero by the set's own judge, which asks the key.
 */
import { appendFileSync } from "node:fs";
import { play } from "../table/play.mjs";
import { Answers, NAMES, asksOf } from "./asks.mjs";
import { judge } from "./judge.mjs";
import { MAZES, make } from "./mazes.mjs";
import { scenario } from "./scene.mjs";

const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
const explored = arg("explored"), difficulty = +arg("difficulty", 1), seed = +arg("seed", 1);
let bad = 0;
for (const name of arg("maze", Object.keys(MAZES).join()).split(",")) for (const id of arg("asks", NAMES.join()).split(",")) {
  const map = make(name, difficulty, seed), answers = new Answers(map), [ask] = asksOf(map, answers, [id]), s = { ...scenario(`extreme:${name}:${difficulty}:${seed}`, id), ...(explored ? { explored: explored === "all" ? "all" : true } : {}) };
  if (explored === "seen") delete s.expect;
  const began = Date.now(), r = await play(s), wrong = r.fails.map(f => `${f.rule}: ${f.text}`), notes = r.soft.map(f => `${f.rule}: ${f.text}`), ways = {};
  for (const h of ask.heroes) { const way = r.moves.filter(m => m.name === h.id && !m.stop && !m.step).at(-1)?.route.map(p => [p.x, p.y]); ways[h.id] = way ? { way } : { none: true, why: "No route there" }; }
  // Of an order that something came into, or that knew half the maze, the table's rules say what there is to say.
  if (!ask.then && explored !== "seen") {
    const said = judge(map, answers, [{ state: { seal: !!ask.sealed, ...(ask.crack ? { crack: ask.crack } : {}) }, goal: ask.goal, from: Object.fromEntries(ask.heroes.map(h => [h.id, h.at])), out: ways }]);
    wrong.push(...said.wrong); notes.push(...said.notes, ...said.key.map(k => `the KEY: ${k}`));
  }
  if (arg("out")) appendFileSync(arg("out"), `${JSON.stringify({ name, difficulty, seed, ask: id, explored, goal: ask.goal, ways })}\n`);
  if (wrong.length) bad++;
  console.log(`${name.padEnd(12)}${String(difficulty).padStart(3)}  ${id.padEnd(10)}${(explored ?? "").padEnd(5)}${wrong.length ? "WRONG" : "ok   "}  walked ${(r.facts.tableMs / 1000).toFixed(0)} s, off after ${r.facts.firstMove} ms; ${((Date.now() - began) / 1000).toFixed(0)} s here, ${Math.round(process.memoryUsage().rss / 1048576)} MB${[...wrong.map(w => `\n     ${w}`), ...[...new Set(notes)].slice(0, 4).map(n => `\n     (${n})`)].join("")}`);
  if (explored === "seen" || wrong.length) for (const [k, l] of Object.entries(r.toasts)) if (l.length) console.log(`     ${k} was told ${l.join(" | ").slice(0, 300)}`);
}
process.exitCode = bad ? 1 : 0;
