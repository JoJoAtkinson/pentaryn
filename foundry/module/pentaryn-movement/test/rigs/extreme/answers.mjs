#!/usr/bin/env node
/** The answers on record: `node answers.mjs` prints them, `--write` puts them in answers.json. Lengths in squares, [least, most]. */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { Answers, MEDIUM, asksOf, told } from "./asks.mjs";
import { make } from "./mazes.mjs";
import { GRID, Index, lengthOf } from "./walls.mjs";

export const RECORD = { jail: [1, 2, 4, 8], warren: [1, 2, 4, 8], gathering: [1, 2, 4, 8], helix: [1, 2, 3, 4], gorge: [1, 2, 4, 8], masterpiece: [1, 2, 3] };
export const print = map => createHash("sha256").update(JSON.stringify([map.walls, map.start, map.goal, map.door, map.seal])).digest("hex").slice(0, 16);
const sq = v => (v === Infinity ? null : Math.round((100 * v) / GRID) / 100), place = p => p.map(sq);

/** The way the maze was built with, looked at piece by piece: is there room for the body all along it? No search in it. */
export function proof(map, room = MEDIUM) {
  const index = new Index(map.walls);
  return map.way.every((p, i) => !i || index.clear(...map.way[i - 1], ...p, room));
}

export function answersOf(name, difficulty, seed = 1) {
  const map = make(name, difficulty, seed), asks = asksOf(map);
  return { map, asks, record: { size: [map.width / GRID, map.height / GRID], walls: map.walls.length, print: print(map), built: { clear: proof(map), length: sq(lengthOf(map.way)) }, about: map.about, start: place(map.start), goal: place(map.goal),
    asks: Object.fromEntries(asks.map(a => [a.id, { heroes: a.heroes.map(h => ({ at: place(h.at), way: h.far[1] < Infinity, far: h.far.map(sq), ...(h.own ? { own: sq(h.own) } : {}) })), ...(a.then ? { then: { ...a.then, ...(a.then.goal ? { goal: place(a.then.goal) } : {}) } } : {}), ...(a.crack ? { crack: a.crack } : {}) }])) } };
}

if (process.argv[1]?.endsWith("answers.mjs")) {
  const all = {};
  for (const [name, list] of Object.entries(RECORD)) for (const d of list) {
    const { asks, record } = answersOf(name, d);
    (all[name] ??= {})[d] = record;
    console.log(`${name} ${d}: ${record.size.join(" x ")}, ${record.walls} walls, built way ${record.built.clear ? "clear" : "NOT CLEAR"}, ${record.built.length} squares\n${asks.map(a => `   ${a.id.padEnd(10)}${told(a)}${a.heroes[0].own ? `; own stretch ${a.heroes.map(h => Math.round(h.own / GRID)).join(", ")}` : ""}`).join("\n")}`);
  }
  if (process.argv.includes("--write")) writeFileSync(new URL("answers.json", import.meta.url), `${JSON.stringify(all, null, 1).replace(/\[\s+([^\[\]{}]*?)\s+\]/g, (m, x) => `[${x.replace(/\s+/g, " ")}]`)}\n`);
}
