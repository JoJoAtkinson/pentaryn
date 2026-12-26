#!/usr/bin/env node
/**
 * The contact sheet of the chosen maps and a picture of each, its walls with the party's way (green) and the farthest way
 * (blue), as the answers have them. Other people's maps: they go to <out> (default .tmp/pentaryn-movement/realmaps, git-ignored), nowhere else.
 *   node pictures.mjs [out folder] [KEY,KEY]
 */
import { mkdirSync } from "node:fs";
import { Answers } from "./answer.mjs";
import { MAPS, load } from "./asks.mjs";
import { OUT, contact, draw } from "./picture.mjs";

const out = process.argv[2] ?? OUT, small = [];
mkdirSync(out, { recursive: true });
for (const key of process.argv[3]?.split(",") ?? Object.keys(MAPS)) {
  const { plan, skip } = (await load([key]))[key];
  if (skip) { console.log(`${key}: ${skip}`); continue; }
  const A = new Answers(plan), way = id => { const a = MAPS[key].asks.find(x => x.id === `${key}.${id}`); return (a && A.way(a.heroes[0].at, a.goal)) ?? []; }, ways = [way("party"), way("corners")];
  const gaps = MAPS[key].asks.filter(a => a.gap?.at).map(a => [...a.gap.at, ...a.gap.at]), size = Math.max(plan.W, plan.H);
  draw(plan, { ways, gaps, scale: Math.max(7, Math.min(30, 1300 / size)), title: `${key}: ${plan.name}` }).write(`${out}/${key}.png`);
  small.push(draw(plan, { ways, scale: 330 / size, title: key }));
}
if (small.length > 1) contact(small, 6).write(`${out}/contact-sheet.png`);
console.log(`${small.length} pictures in ${out}`);
