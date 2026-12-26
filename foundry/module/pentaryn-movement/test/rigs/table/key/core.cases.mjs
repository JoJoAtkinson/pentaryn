/**
 * The key's lines against Foundry's own collision, on real walls: what the key's book reading (`strict`) lets a token
 * step, core must let it too; what core lets it step, the key's loose reading must. Both ways of every pair of
 * neighbouring squares, on maps with rock, walls on the lines, doors and one-way walls.
 * Needs the installed app.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { seeded } from "../globals.mjs";
import { fileURLToPath } from "node:url";
import { mapOf } from "../maps.mjs";
import { Table } from "../table.mjs";
import { GM, HERO, PLAYER, SCENE, world, worldOf } from "../worlds.mjs";
import { Key, STEPS } from "./answer.mjs";
import { AJAR, BACK, FORE, Grid, LOCKED, SHUT, WALL } from "./grid.mjs";

function scrap(rand) {
  const g = new Grid(12, 14);
  for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) {
    if (rand() < 0.12) g.fill(r, c, r, c);
    for (const line of [g.east, g.south]) if (rand() < 0.22) line[g.i(r, c)] = [WALL, WALL, WALL, FORE, BACK, AJAR, SHUT, LOCKED][Math.floor(rand() * 8)];
  }
  g.fill(0, 0, 0, 0, 0);
  return g;
}

test("core lets through what the key's book reading does, and nothing its loose reading does not", async () => {
  const counts = { steps: 0, between: 0 };
  for (let n = 1; n <= 6; n++) {
    const grid = scrap(seeded(n * 31)), map = grid.table(100);
    const table = await Table.open({ world: world({ grid: 100, width: map.width, height: map.height, walls: map.walls, heroes: [{ name: "Hero 1", owner: PLAYER.a, x: 0, y: 0 }] }) });
    const a = await table.sit(PLAYER.a, { name: "a" }), token = a.token(HERO(1));
    const strict = new Key(grid), loose = new Key(grid, { strict: false }), mid = (r, c) => ({ x: (c + 0.5) * 100, y: (r + 0.5) * 100 }), wrong = [];
    for (const [r, c] of grid.squares()) for (const [dr, dc] of STEPS) {
      if (!grid.floor(r + dr, c + dc)) continue;
      const hit = token.checkCollision(a.data(mid(r + dr, c + dc)), { origin: a.data(mid(r, c)), type: "move", mode: "any" }), book = strict.step(r, c, dr, dc), most = loose.step(r, c, dr, dc);
      counts.steps++; if (book !== most) counts.between++;
      if (book && hit) wrong.push(`(${r}, ${c}) to (${r + dr}, ${c + dc}): the key steps it, core does not`);
      if (!most && !hit) wrong.push(`(${r}, ${c}) to (${r + dr}, ${c + dc}): core lets it, no reading of the key does`);
    }
    table.close();
    assert.deepEqual(wrong.slice(0, 12), [], `map ${n}, ${wrong.length} steps:\n${grid.art().join("\n")}`);
  }
  console.log(`${counts.steps} steps compared, ${counts.between} where the two readings differ`);
});

