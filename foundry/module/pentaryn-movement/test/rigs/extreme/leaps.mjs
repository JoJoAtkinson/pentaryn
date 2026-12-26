#!/usr/bin/env node
/**
 * Does the picture jump when a door shuts before somebody who walks on a slow page? The smallest cases of what the mazes
 * showed 2026-12-24 (mended 2026-12-25; nothing to do with mazes): a hall with one turn, a door near its end.
 *
 *   node --experimental-vm-modules --no-warnings leaps.mjs
 *
 * `leap`: the most he was drawn moving in one frame beyond his pace (6 squares a second), in squares.
 */
import { play } from "../table/play.mjs";

const MAP = `
####################
#1.................#
#################..#
#..................#
#..#################
#............/.....#
####################`;
for (const cpu of [0.12, 5, 10, 30]) for (const squares of [14.9, 15.4, 15.9]) {
  const run = await play({ engine: "core", map: MAP, seats: ["a"], steps: [{ who: "a", do: "go", how: "here", to: [5, 17] }, { who: "a", do: "slow", cpu, when: { walking: "Hero 1", squares } }, { who: "bot", do: "door", door: "door", open: false, when: { walking: "Hero 1", squares, on: "a" }, at: 1 }] }, {});
  const t = run.pages.a["Hero 1"], leaps = t.map(([at, x, y], i) => (i ? { at: Math.round(at), beyond: (Math.hypot(x - t[i - 1][1], y - t[i - 1][2]) - (at - t[i - 1][0]) * 0.6) / 100, from: t[i - 1].slice(1).map(Math.round), to: [x, y].map(Math.round) } : { beyond: 0 }));
  const most = leaps.reduce((a, b) => (b.beyond > a.beyond ? b : a));
  console.log(`cpu ${cpu}, the door shut as he is ${squares} squares off: longest task ${run.facts.longestTaskMs} ms, leap ${most.beyond.toFixed(2)} squares, at ${most.at} ms from ${most.from} to ${most.to}; judged ${run.fails.map(f => f.text).join("; ") || "ok"}`);
}
