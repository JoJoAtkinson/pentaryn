// The module's own plan (engines/core.mjs) on the smallest mazes and on what the big ones showed, and the runner that
// pushes an engine until something gives way. No Foundry.
import test from "node:test";
import assert from "node:assert/strict";
import { Answers, MEDIUM, asksOf } from "./asks.mjs";
import { FAULTS } from "./engines/broken.mjs";
import core from "./engines/core.mjs";
import { VIEWS, ask as asked } from "./explored.mjs";
import { judge, play } from "./judge.mjs";
import { MAZES, make } from "./mazes.mjs";
import { engineFile, level } from "./run.mjs";
import { GRID } from "./walls.mjs";

/** In full with run.mjs --self; with the module's suite without the biggest kind of maze. */
const FULL = !!process.env.RIG_SELF, names = Object.keys(MAZES), few = FULL ? names : names.filter(n => n !== "masterpiece");

for (const name of few) test(`${name}: the module's own plan is right for one, a party from one room, a scattered one, a second order, a door that shuts, the sealed twin and the crack`, async () => {
  const map = make(name, 1), answers = new Answers(map);
  for (const ask of asksOf(map, answers)) { const { wrong, key, ratio } = judge(map, answers, await play(core, map, ask, MEDIUM)); assert.deepEqual([wrong, key], [[], []], `${ask.id}, ${ratio}`); }
});

test("who has explored the right way alone goes it; who has not walks through no wall and over no ground he does not know", async () => {
  for (const name of names.filter(n => n !== "masterpiece")) for (const view of VIEWS) {
    const { said, how } = await asked(core, make(name, 1), view);
    if (view === "trail") assert.deepEqual([said, how], [[], "arrives"], name);
    else assert.ok(!said.some(s => /through|over|by a way|knows a way/.test(s)), `${name}, ${view}: ${said}`);
  }
});

/** One room, all of it seen and nothing beyond: its one way out is a gap in the east wall, and he clicks north of it. `n`: where the north wall is (px). */
const roomOf = n => ({ map: { grid: GRID, width: 2000, height: 1500, walls: [[500, n, 1100, n], [500, n, 500, 900], [500, 900, 1100, 900], [1100, n, 1100, 700], [1100, 800, 1100, 900]].map(c => ({ c, door: 0, ds: 0 })) }, known: (x, y) => x >= 500 && x <= 1100 && y >= n && y <= 900 });
test("toward ground he does not know he goes out by the gap, not up to a wall he has seen, wherever the grid's lines run", async () => {
  for (let n = 500; n <= 550; n += FULL ? 1 : 5) {
    const { map, known } = roomOf(n), { H } = await core.plan(map, { heroes: [{ id: "H", at: [650, 750], room: MEDIUM }], goal: [650, 250], known });
    assert.ok(H.way?.at(-1)[0] > 1040, `north wall at ${n}: ${JSON.stringify(H)}`);
  }
});

/** Two rooms and a hall 1.7 ft wide between them, all explored, the rock beside it not: the GM's plan goes through. */
const HALL = [[605, 1056, 631, 858], [631, 858, 879, 890], [853, 1089, 605, 1056], [879, 890, 869, 973], [864, 1006, 853, 1089], [869, 973, 1166, 1012], [1161, 1045, 864, 1006], [1166, 1012, 1177, 929], [1177, 929, 1425, 962], [1425, 962, 1399, 1160], [1399, 1160, 1151, 1128], [1151, 1128, 1161, 1045]];
const HALLS = [[[605, 1056], [631, 858], [879, 890], [853, 1089]], [[1177, 929], [1425, 962], [1399, 1160], [1151, 1128]], [[869, 973], [1166, 1012], [1161, 1045], [864, 1006]]];
test("who has explored a narrow hall goes through it as the GM does", async () => {
  const inside = (room, x, y) => room.every(([ax, ay], i) => { const [bx, by] = room[(i + 1) % 4]; return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= -1e-9; });
  const map = { grid: GRID, width: 2000, height: 2000, walls: HALL.map(c => ({ c, door: 0, ds: 0 })) }, order = { heroes: [{ id: "H", at: [718, 970], room: MEDIUM }], goal: [1312, 1048] };
  assert.ok(!(await core.plan(map, order)).H.stopped, "the GM");
  assert.equal((await core.plan(map, { ...order, known: (x, y) => HALLS.some(r => inside(r, x, y)) })).H.stopped, undefined);
});

test("the runner says what gave way: time, memory, a crash, an engine that ends the process", async () => {
  const engine = engineFile("broken");
  // Only the one that never ends has a second to do it in: on a busy machine the others take what they take.
  for (const fault of ["slow", "hog", "crash", "leaves"]) {
    process.env.BROKEN = fault;
    const l = await level({ name: "warren", difficulty: 1, asks: ["one"], engine, time: fault === "slow" ? 1 : 1800, memory: 400 });
    assert.equal(l.gave, FAULTS[fault].gives, `${fault}: ${JSON.stringify(l)}`); assert.equal(l.at, "one");
  }
  delete process.env.BROKEN;
});
