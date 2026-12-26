/**
 * Bugs the live rounds found on the GPU Chrome, now at the table: each must fail here in the version just before its
 * fix, for the reason it failed live, and pass in the fixed one. That is the proof that the table is a good stand-in
 * for the game. Run with the wide tier (run.mjs), or alone: node --experimental-vm-modules --test test/rigs/table/live-bugs.cases.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Hand } from "./hand.mjs";
import { Recorder, drawn } from "./record.mjs";
import { Table } from "./table.mjs";
import { moduleAt } from "./versions.mjs";
import { noVault } from "./vault.mjs";
import { DOOR, GM, HERO, PLAYER, ROOM, SCENE, centre, square, vaultWorld } from "./worlds.mjs";

/** The matrix keeps Hero 4 off (33, 20), a pocket no route leaves. */
const HOME4 = { 4: square(35, 20) };

/** Run `play` against the fix's parent and the fix: { before, after }. */
async function both(t, fix, play) {
  const roots = { before: moduleAt(`${fix}~1`), after: moduleAt(fix) };
  if (!roots.before || !roots.after) { t.skip(`commit ${fix} is not in this checkout`); return null; }
  return { before: await play(roots.before), after: await play(roots.after) };
}

/** The bot (no canvas) and Player A at the vault. */
async function atTheVault(moduleRoot, options) {
  const table = await Table.open({ world: vaultWorld({ at: HOME4, ...options }), moduleRoot });
  const gm = await table.sit(GM, { name: "gm", canvas: false });
  const a = await table.sit(PLAYER.a, { name: "A" });
  return { table, gm, a, seen: new Recorder(a) };
}

/** The vault as it was then: seven bars, little diamonds, down the middle of the carpet room's portcullis (Joe deleted them in 2026-12). */
function withBars(world) {
  const { walls } = world.Scene.find(s => s._id === SCENE), [x0, y0, x1, y1] = walls.find(w => w._id === DOOR.carpet).c;
  for (let n = 0; n < 7; n++) {
    const [x, y] = [x0 + ((x1 - x0) * (n + 0.5)) / 7, y0 + ((y1 - y0) * (n + 0.5)) / 7].map(Math.round);
    for (const [k, c] of [[x - 10, y, x, y + 10], [x, y - 10, x - 10, y], [x, y - 10, x + 10, y], [x + 10, y, x, y + 10]].entries()) walls.push({ ...walls[0], _id: `bar${n}${k}`.padEnd(16, "0"), c, door: 0, ds: 0 });
  }
  return world;
}

test("V02 (ea27ba4b): a drag over a tight drop square threw in core's path matching", { skip: noVault() ?? false }, async t => {
  const start = square(23, 34), end = ROOM.carpet;
  const out = await both(t, "ea27ba4b", async root => {
    const table = await Table.open({ world: withBars(vaultWorld({ heroes: 1, doors: "open", at: { 1: start } })), moduleRoot: root });
    const a = await table.sit(PLAYER.a, { name: "A" }), hand = new Hand(a);
    await hand.view(centre(start), centre(end));
    a.token(HERO(1)).control();
    await hand.drag(centre(start), centre({ x: 2100, y: 5700 }), { settle: 1500, drop: false });      // the tight square, long enough for its route
    await hand.glide(centre(end));
    await table.run(1500);
    hand.up();
    await table.run(20000);
    const { x, y } = (await table.tokens(SCENE))[HERO(1)];
    table.close();
    return { errors: table.errors, x, y };
  });
  if (!out) return;
  assert.ok(out.before.errors.length, "the old version throws");
  assert.match(out.before.errors[0], /Cannot read properties of undefined \(reading 'x'\)[\s\S]*arePositionsEqual[\s\S]*handleResult/);
  assert.deepEqual(out.after, { errors: [], ...end });
});

test("V19 (beff352e): the requester's click on a walker the GM moves for it stopped nothing", { skip: noVault() ?? false }, async t => {
  const out = await both(t, "beff352e", async root => {
    const { table, a, seen } = await atTheVault(root), hand = new Hand(a);
    a.token(HERO(1)).control();
    a.api.partyMove(centre(ROOM.nw));
    const five = a.token(HERO(5)), from = drawn(five);             // Player B's, walked by the GM
    assert.equal(five.isOwner, false);
    assert.ok(await table.until(() => Math.hypot(drawn(five).x - from.x, drawn(five).y - from.y) > 150, 10000), "it walks");
    await hand.clickToken(five);
    await table.run(20000);
    const end = (await table.tokens(SCENE))[HERO(5)];
    table.close();
    return { stops: seen.movesOf("Hero 5").filter(m => m.stop).length, arrived: end.y < 2700, errors: table.errors };
  });
  if (!out) return;
  assert.deepEqual(out.before, { stops: 0, arrived: true, errors: [] }, "the old version walks on to the room");
  assert.ok(out.after.stops >= 1);
  assert.equal(out.after.arrived, false);
  assert.deepEqual(out.after.errors, []);
});

test("V09 (ff8ab824): the canvas-less GM vetoed the stop at the door that cut the walk; the walkers kept their ends behind it", { skip: noVault() ?? false }, async t => {
  const out = await both(t, "ff8ab824", async root => {
    const { table, gm, a, seen } = await atTheVault(root, { doors: "open" });
    a.token(HERO(1)).control();
    a.api.partyMove(centre(ROOM.carpet));
    assert.ok(await table.until(() => seen.movesOf("Hero 5").length, 10000), "Hero 5 is on its way");
    await table.run(100);
    gm.game.scenes.get(SCENE).walls.get(DOOR.carpet).update(gm.data({ ds: 0 }));
    await table.run(20000);
    const ends = await table.tokens(SCENE);
    table.close();
    // Heroes 3 to 6: the GM's walkers that were on their way when the door shut.
    const inside = [3, 4, 5, 6].filter(n => ends[HERO(n)].x < 2250);
    const stopped = new Set(seen.moves.filter(m => m.stop && m.by === "Claude").map(m => m.name));
    return { inside, stopped: stopped.size, errors: table.errors, told: gm.toasts.map(n => n.text) };
  });
  if (!out) return;
  assert.deepEqual({ ...out.before, told: null }, { inside: [3, 4, 5, 6], stopped: 0, errors: [], told: null }, "the old version: every stop vetoed");
  assert.deepEqual(out.after.inside, []);
  assert.equal(out.after.stopped, 4);
  assert.deepEqual(out.after.errors, []);
});

