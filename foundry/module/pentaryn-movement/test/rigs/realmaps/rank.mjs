#!/usr/bin/env node
/**
 * Reads every walled scene of every source and measures how hard it is to walk. Prints counts and the hardest by each
 * measure; the whole list goes to <out>/ranking.json (names and ids of bought maps: keep it out of the repo).
 *   node rank.mjs [out folder]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { measure } from "./measure.mjs";
import { OUT } from "./picture.mjs";
import { planOf, readScenes, sources } from "./sources.mjs";

const out = process.argv[2] ?? OUT, rows = new Map(), read = {};
mkdirSync(out, { recursive: true });
for (const [source, s] of Object.entries(sources())) {
  if (!s.there) { read[source] = "no database"; continue; }
  try {
    const scenes = await readScenes(source), walled = scenes.filter(x => x.walls.length);
    read[source] = { scenes: scenes.length, walled: walled.length, notSquare: walled.filter(x => x.scene.grid.type !== 1).length, lostWalls: scenes.reduce((n, x) => n + x.lost, 0) };
    for (const x of walled) for (const l of x.levels.length ? x.levels : [null]) {
      const plan = planOf(x, l?._id), was = rows.get(plan.print), id = { source, scene: x.id, level: plan.level, name: x.name, levelName: plan.levelName };
      if (was) { was.same.push(id); continue; }
      if (!plan.square || !plan.lines.length) continue;
      const t = Date.now(), m = measure(plan);
      rows.set(plan.print, { ...id, print: plan.print, W: plan.W, H: plan.H, grid: plan.grid, dist: plan.dist, seen: plan.seen, regions: x.regions.flatMap(r => r.behaviors.map(b => b.type)), ...m, ms: Date.now() - t, same: [] });
    }
  } catch (e) { read[source] = `not read: ${e.message}`; }
}
/** Each measure counts by its place among all maps, 0 to 1; the sum ranks. */
const BY = { walls: r => r.walls, walk: r => r.walk, turns: r => r.turns ?? 0, wind: r => r.wind ?? 0, detour: r => r.detour?.ratio ?? 0, narrow: r => (r.wide ? 1 - r.wide[0.8] : 0), tight: r => (r.wide ? 1 - r.wide[0.5] : 0), curves: r => r.short, offGrid: r => r.offGrid * Math.min(1, r.walls / 100), series: r => r.series ?? 0, leak: r => r.leak ?? 0, levels: r => r.levels, size: r => r.size, doors: r => r.doors };
const list = [...rows.values()];
for (const [k, f] of Object.entries(BY)) { const v = list.map(f).toSorted((a, b) => a - b); for (const r of list) (r.place ??= {})[k] = v.indexOf(f(r)) / v.length; }
for (const r of list) r.hard = Object.values(r.place).reduce((a, b) => a + b, 0) / Object.keys(BY).length;
list.sort((a, b) => b.hard - a.hard);
writeFileSync(`${out}/ranking.json`, JSON.stringify({ read, list }, null, 1));
console.log(JSON.stringify(read, null, 1), `\n${list.length} different sets of walls`);
const tell = r => `${r.hard.toFixed(2)} ${r.walls}w ${r.W}x${r.H} walk ${r.walk.toFixed(0)} turns ${(r.turns ?? 0).toFixed(1)}/${(r.wind ?? 0).toFixed(1)} detour ${(r.detour?.ratio ?? 0).toFixed(0)} L${r.wide?.[0.8]} .5:${r.wide?.[0.5]} series ${r.series} leak ${r.leak} doors ${r.doors}+${r.secret} 1way ${r.oneWay} lv ${r.levels} reach ${r.reach} | ${r.source.slice(0, 18)} ${r.scene} ${r.level.slice(0, 5)} ${r.name}`;
console.log("\nhardest over all"); for (const r of list.slice(0, 25)) console.log(tell(r));
for (const [k, f] of Object.entries(BY)) { console.log(`\nby ${k}`); for (const r of list.toSorted((a, b) => f(b) - f(a)).slice(0, 8)) console.log(tell(r)); }
