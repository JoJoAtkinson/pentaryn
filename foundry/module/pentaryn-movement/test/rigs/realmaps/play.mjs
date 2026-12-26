#!/usr/bin/env node
/**
 * Plays the real maps at the table, with the whole module (table.mjs):
 *   node play.mjs [--engine core] [--only VAULT,ICE.party,real] [--fog off|all|path|seen] [--workers 4] [--out result.json] [--pictures]
 * The table's judge says what nobody may do (walls, silence, two in one). On top of it, here: who has a way and was
 * not told otherwise arrives by the goal ("off", "all", "path"), and before a shut door with no way round somebody
 * walks up to it. Exit 1 when something is wrong.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { dismiss } from "../table/copies.mjs";
import { playAll } from "../table/pool.mjs";
import { load, pick } from "./asks.mjs";
import { Answers } from "./answer.mjs";
import { gapOf } from "./solve.mjs";
import { scenarioOf } from "./table.mjs";
import { OUT, draw } from "./picture.mjs";

const text = { type: "string" };
const { values: o } = parseArgs({ options: { engine: text, only: text, fog: text, workers: text, out: text, pictures: { type: "boolean" }, module: text } });
if ((o.engine ?? "core") !== "core") { console.error("Only the new core is played here."); process.exit(2); }
const fog = o.fog ?? "off", jobs = pick(o.only?.split(",")), maps = await load([...new Set(jobs.map(j => j.key))]);
const run = jobs.filter(j => maps[j.key].plan).map(j => ({ ...j, plan: maps[j.key].plan }));
for (const [key, m] of Object.entries(maps)) if (m.skip) console.log(`${key.padEnd(10)} skipped: ${m.skip}`);

/** What the judge of the table does not ask: did they get there? */
function there(plan, ask, r) {
  const wrong = [], G = plan.grid, half = ask.size === "large" ? 1 : 0.5;
  if (!r.end) return wrong;
  const mid = n => [r.end[n].x / G + half, r.end[n].y / G + half], A = new Answers(plan, ask.doors, ask.size), goal = ask.then?.goal ?? ask.goal, told = Object.values(r.told ?? {}).join(" ");
  const room = A.rests(goal, ask.heroes.length).at(-1)?.far ?? 0, back = A.from(goal, "lax"), named = n => new RegExp(`(^|[^\\w])${n}(?![\\w])`).test(told);
  if (fog !== "seen") for (const h of ask.heroes) {
    if (h.reach !== "yes" || (ask.then && A.reach(h.at, goal) !== "yes")) continue;
    const left = A.ground("lax").low(back, mid(h.id));
    if (left > room + (half * 2) + 1.5) wrong.push(`there: ${h.id} rests ${left === Infinity ? "where the goal cannot be reached" : `${left.toFixed(1)} squares from the goal`}${named(h.id) ? " (named in a notice)" : ""}`);
  }
  if (ask.door && fog !== "seen") {
    const d = plan.lines.find(l => l.id === ask.door.id).c, near = Math.min(...ask.heroes.map(h => gapOf([...mid(h.id), ...mid(h.id)], d).d));
    if (ask.door.far !== null && near > half + 1.2) wrong.push(`door: nobody stands before the shut door, the nearest is ${near.toFixed(1)} squares off`);
  }
  return wrong;
}

const out = [], began = Date.now();
await playAll(run.map(j => ({ scenario: scenarioOf(j.plan, j.ask, { fog }), engine: "core", brief: false, file: j.ask.id, moduleRoot: o.module })), { workers: Number(o.workers ?? 4), keep: true, ended: (r, job) => {
  const j = run.find(x => x.ask.id === job.file);
  let extra = [];
  try { extra = there(j.plan, j.ask, r); } catch (e) { extra = [`the check broke: ${e.message}`]; }
  const wrong = [...(r.waiting ? [`not run: ${r.waiting.join()}`] : r.fails.map(f => `${f.rule}: ${f.text}`)), ...extra];
  out.push({ id: j.ask.id, wrong, facts: r.facts, soft: r.soft, orders: r.orders });
  console.log(`${wrong.length ? "WRONG" : "ok   "} ${j.ask.id.padEnd(22)} ${((r.facts?.realMs ?? 0) / 1000).toFixed(1).padStart(5)} s${wrong.length ? `\n        ${wrong.slice(0, 3).map(w => w.slice(0, 400)).join("\n        ")}${wrong.length > 3 ? `\n        and ${wrong.length - 3} more` : ""}` : ""}`);
  if (o.pictures && wrong.length && r.tracks) {
    mkdirSync(OUT, { recursive: true });
    const G = j.plan.grid, ways = Object.values(r.tracks).map(t => t.map(([, x, y]) => [x / G, y / G]));
    draw(j.plan, { ways, shut: new Set(j.ask.doors?.shut ?? []), marks: [{ at: j.ask.goal, text: "X" }, ...j.ask.heroes.map((h, i) => ({ at: h.at, text: String(i + 1) }))], scale: Math.max(6, Math.min(28, 1100 / Math.max(j.plan.W, j.plan.H))), title: `${j.ask.id} ${fog}: ${wrong[0].slice(0, 90)}` }).write(`${OUT}/table-${fog}-${j.ask.id}.png`);
  }
} });
dismiss();
const bad = out.filter(r => r.wrong.length);
console.log(`\n${out.length} asks at the table, fog ${fog}: ${out.length - bad.length} right, ${bad.length} wrong; ${((Date.now() - began) / 1000).toFixed(0)} s`);
if (o.out) writeFileSync(o.out, JSON.stringify({ fog, asks: out }, null, 1));
process.exit(bad.length ? 1 : 0);
