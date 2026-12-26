#!/usr/bin/env node
/**
 * Plays the real maps with an engine:
 *   node run.mjs [--engine way] [--only VAULT,ICE.party,real] [--out result.json] [--pictures]
 *   node run.mjs --self                 the self-tests in full (about a minute); a short part runs with the module's suite
 *   node run.mjs play|make|pictures|rank ...   the tools beside this file (README.md); play: the whole module at the table
 * The pictures go to .tmp/pentaryn-movement/realmaps, which git ignores: they are other people's maps.
 * A map whose source is not installed here, or that was changed since, is skipped and named. Exit 1 when an answer is wrong.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MAPS, load, pick } from "./asks.mjs";
import { judge, play } from "./judge.mjs";
import { OUT, draw } from "./picture.mjs";

const ME = fileURLToPath(import.meta.url);
/** The set's other tools, by name: run.mjs is the one way in. */
const TOOLS = ["play", "make", "pictures", "rank"];
if (process.argv[1] === ME && TOOLS.includes(process.argv[2])) process.exit(spawnSync(process.execPath, ["--experimental-vm-modules", "--no-warnings", fileURLToPath(new URL(`${process.argv[2]}.mjs`, import.meta.url)), ...process.argv.slice(3)], { stdio: "inherit" }).status ?? 1);
if (process.argv[1] === ME && process.argv[2] === "--self") process.exit(spawnSync(process.execPath, ["--test", "--test-reporter=spec", fileURLToPath(new URL("self.test.mjs", import.meta.url))], { stdio: "inherit", env: { ...process.env, RIG_SELF: "1" } }).status ?? 1);

const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
const named = arg("engine", "way"), drawn = process.argv.includes("--pictures");
const engine = (await import(pathToFileURL(/^\w+$/.test(named) ? fileURLToPath(new URL(`engines/${named}.mjs`, import.meta.url)) : resolve(named)))).default;
const jobs = pick(arg("only")?.split(",")), out = [], skipped = {};
for (const key of new Set(jobs.map(j => j.key))) {
  const { plan, skip } = (await load([key]))[key];
  if (skip) { skipped[key] = skip; console.log(`${key.padEnd(10)} skipped: ${skip}`); continue; }
  const ways = [];
  for (const { ask } of jobs.filter(j => j.key === key)) {
    let r;
    try { const orders = await play(engine, plan, ask); r = { id: ask.id, ...judge(plan, ask, orders), sheetMs: Math.round(Math.max(...orders.map(o => o.sheetMs))), planMs: Math.round(Math.max(...orders.map(o => o.planMs))) }; ways.push({ ask, orders }); }
    catch (e) { r = { id: ask.id, wrong: [`the engine or the judge broke: ${e.stack.split("\n").slice(0, 3).join(" ")}`], ratio: 0, unsure: [] }; }
    out.push(r);
    console.log(`${r.wrong.length ? "WRONG" : "ok   "} ${r.id.padEnd(22)} sheet ${String(r.sheetMs ?? "").padStart(4)} ms, plan ${String(r.planMs ?? "").padStart(5)} ms${r.ratio ? `, ${r.ratio.toFixed(2)} x the shortest` : ""}${r.unsure.length ? `; unsure (${ask.gap?.feet} ft): ${r.unsure[0]}` : ""}${r.wrong.length ? `\n        ${r.wrong.slice(0, 3).join("\n        ")}${r.wrong.length > 3 ? `\n        and ${r.wrong.length - 3} more` : ""}` : ""}`);
  }
  if (drawn) {
    mkdirSync(OUT, { recursive: true });
    for (const { ask, orders } of ways) draw(plan, { ways: orders.flatMap(o => Object.values(o.out).map(r => (r.way ?? []).map(p => p.map(v => v / plan.grid)))), shut: new Set(ask.doors?.shut ?? []), marks: [{ at: ask.goal, text: "X" }], gaps: ask.gap?.at ? [[...ask.gap.at, ...ask.gap.at]] : [], scale: Math.max(6, Math.min(28, 1100 / Math.max(plan.W, plan.H))), title: `${ask.id}: ${ask.title}` }).write(`${OUT}/${ask.id}.png`);
  }
}
const bad = out.filter(r => r.wrong.length);
console.log(`\n${out.length} asks on ${new Set(out.map(r => r.id.split(".")[0])).size} maps with "${engine.name}": ${out.length - bad.length} right, ${bad.length} wrong${Object.keys(skipped).length ? `; ${Object.keys(skipped).length} maps skipped (${Object.keys(skipped).join(", ")})` : ""}`);
if (arg("out")) writeFileSync(arg("out"), JSON.stringify({ engine: engine.name, skipped, asks: out, maps: Object.keys(MAPS).length }, null, 1));
process.exitCode = bad.length ? 1 : 0;
