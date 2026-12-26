/**
 * The answer key against what built the maps: needs no Foundry. Where the building fixes the answer (builds.mjs
 * `known`), the key, which knows nothing of the building, must say the same; and a map written as a picture reads back.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { seeded } from "../globals.mjs";
import { Key } from "./answer.mjs";
import { BUILDS } from "./builds.mjs";
import { Grid } from "./grid.mjs";

test("the key says what the building of each map says, 300 maps of each kind", () => {
  for (const [name, build] of Object.entries(BUILDS)) for (let n = 1; n <= 300; n++) {
    const rand = seeded(n * 7907), size = [10, 11, 16, 24, 40][n % 5], { grid, from, to, known } = build(rand, size, n % 7 ? size : size + 6), at = grid.i(...to), why = `${name} ${n}`;
    const strict = new Key(grid).walk(from)[at], loose = new Key(grid, { strict: false }).walk(from)[at];
    assert.ok(loose <= strict, `${why}: cutting corners is never longer`);
    if (known.reach !== undefined) assert.equal(Number.isFinite(strict), known.reach, `${why}: reached`);
    if (known.reach === false) assert.equal(loose, Infinity, `${why}: nor by cutting a corner`);
    if (known.reachDoors !== undefined) assert.equal(Number.isFinite(new Key(grid, { doors: "all" }).walk(from)[at]), known.reachDoors, `${why}: with the doors open`);
    if (known.steps !== undefined) assert.equal(strict, known.steps, `${why}: how far`);
    assert.deepEqual(Grid.parse(grid.art()).art(), grid.art(), `${why}: the picture reads back`);
  }
});

test("the key, by hand: corners, a one-way wall, difficult ground, a token of two squares", () => {
  const g = Grid.parse(["+-+-+-+", "|. . .|", "+     +", "|. # .|", "+     +", "|. . .|", "+-+-+-+"]);
  assert.equal(new Key(g).walk([0, 0])[g.i(2, 2)], 4, "by the book, round the pillar");
  assert.equal(new Key(g, { strict: false }).walk([0, 0])[g.i(2, 2)], 2 + 1, "Foundry lets a corner of it be cut");
  const way = Grid.parse(["+-+-+", "|.>.|", "+-+-+"]);
  assert.deepEqual([new Key(way).walk([0, 0])[1], new Key(way).walk([0, 1])[0]], [1, Infinity]);
  const mud = Grid.parse(["+-+-+-+", "|. ~ .|", "+-+-+-+"]);
  assert.equal(new Key(mud).walk([0, 0])[2], 3);
  const narrow = Grid.parse(["+-+-+-+-+-+", "|. . # . .|", "+         +", "|. . . . .|", "+         +", "|. . # . .|", "+-+-+-+-+-+"]);
  assert.equal(new Key(narrow).walk([0, 0])[narrow.i(0, 3)], 4, "one gap, and no corner of the rock cut into it or out");
  assert.equal(new Key(narrow, { size: 2 }).walk([0, 0])[narrow.i(0, 3)], Infinity, "no two squares wide of floor between the rocks");
  assert.equal(new Key(narrow, { bodies: [{ r: 1, c: 2, size: 1 }] }).walk([0, 0])[narrow.i(0, 3)], Infinity, "a foe in the one gap");
});
