/** The table itself: it boots, core's own movement code works on it, the wire behaves, and a run repeats. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Recorder, drawn } from "./record.mjs";
import { Table } from "./table.mjs";
import { moduleAt } from "./versions.mjs";
import { noVault } from "./vault.mjs";
import { GM, HERO, PLAYER, ROOM, SCENE, centre, id, vaultWorld, world } from "./worlds.mjs";

/** A field with one wall down to y 700, and Bram at (200, 200). */
async function field(options) {
  const table = await Table.open({ world: world({ width: 2000, height: 1000, walls: [{ c: [1000, 0, 1000, 700] }], heroes: [{ name: "Bram", owner: PLAYER.a, x: 200, y: 200 }] }), ...options });
  const gm = await table.sit(GM, { name: "gm", canvas: false });
  const a = await table.sit(PLAYER.a, { name: "A" });
  return { table, gm, a, token: a.token(HERO(1)), doc: a.token(HERO(1)).document };
}

test("the module installs itself on a canvas-less GM and on a player, from its own entry and hooks, and nobody errs", async () => {
  const { table, gm, a } = await field();
  assert.equal(gm.g.canvas.ready, false);
  assert.equal(a.g.canvas.ready, true);
  for (const c of [gm, a]) {
    assert.equal(c.game.modules.get("pentaryn-movement").active, true);
    assert.equal(c.api.status().version, c.game.modules.get("pentaryn-movement").version);
  }
  assert.deepEqual({ ...a.api.status().patched }, { drag: true, keyboard: true });
  assert.deepEqual(table.errors, []);
  table.close();
});

test("core's and dnd5e's own movement: collision, constrain, checkpoints, pause, resume, stop, and the history of a fight", async () => {
  const { table, gm, a, token, doc } = await field();
  const at = () => [doc._source.x, doc._source.y];
  assert.equal(doc.constructor.name, "TokenDocument5e");
  assert.equal(token.checkCollision({ x: 1550, y: 250 }, { type: "move", mode: "any" }), true);
  assert.equal(token.checkCollision({ x: 650, y: 250 }, { type: "move", mode: "any" }), false);
  const [path, constrained] = token.constrainMovementPath(a.data([{ x: 200, y: 200 }, { x: 1500, y: 200 }]), {});
  assert.deepEqual([constrained, path.at(-1).x], [true, 949], "up to the wall");

  doc.move(a.data([{ x: 500, y: 200, checkpoint: true }, { x: 500, y: 600, checkpoint: true }, { x: 800, y: 600 }]));
  await table.run(400);
  assert.deepEqual([doc.movement.state, at()], ["pending", [500, 200]], "the document is at the first checkpoint");
  assert.ok(drawn(token).x > 260 && drawn(token).x < 540, "and it is drawn on its way");
  const resume = doc.pauseMovement();
  await table.run(3000);
  assert.deepEqual([doc.movement.state, at()], ["paused", [500, 200]]);
  resume();
  await table.run(400);
  assert.deepEqual([doc.movement.state, at()], ["pending", [500, 600]]);
  doc.stopMovement();
  await table.run(3000);
  assert.deepEqual([doc.movement.state, at()], ["stopped", [500, 600]]);

  gm.g.Combat.implementation.create(gm.data({ scene: SCENE, active: true })).then(async c => {
    await c.createEmbeddedDocuments("Combatant", gm.data([{ tokenId: HERO(1), sceneId: SCENE, actorId: id("actor", 1), initiative: 10 }]));
    await c.startCombat();
  });
  assert.ok(await table.until(() => doc.combatant?.parent.started, 5000), "the player's page hears of the fight");
  doc.move(a.data({ x: 800, y: 600 }));
  await table.run(3000);
  const history = (await table.server.source("Scene", SCENE)).tokens[0]._movementHistory;
  assert.deepEqual(history.map(h => [h.x, h.cost]), [[500, 0], [600, 5], [700, 5], [800, 5]], "kept by the server, 5 ft a square");
  assert.deepEqual(table.errors, []);
  table.close();
});

test("the wire: in order whatever the jitter; a player who drops out hears nothing meanwhile, and its own emits wait", async () => {
  const { table, gm, a, doc } = await field({ jitter: 80 });
  const heard = [];
  table.net.tap = m => { if (m.to === "A" && m.event === "modifyDocument") heard.push(m.args[0].result[0].name); };
  const rename = name => gm.game.scenes.get(SCENE).tokens.get(HERO(1)).update(gm.data({ name }));
  for (let i = 1; i <= 8; i++) { rename(`n${i}`); await table.run(10); }
  await table.run(1000);
  assert.deepEqual(heard.filter(Boolean), ["n1", "n2", "n3", "n4", "n5", "n6", "n7", "n8"]);
  a.offline();
  rename("lost");
  doc.update(a.data({ rotation: 90 }));
  await table.run(500);
  a.online();
  await table.run(500);
  const [server] = (await table.server.source("Scene", SCENE)).tokens;
  assert.deepEqual([server.name, server.rotation, doc.name], ["lost", 90, "n8"]);
  table.close();
});

test("the recorder sees a walk that is drawn exactly on a wall's line in one frame, and lets it out of a one-way wall its own way only", async () => {
  const core = [];
  for (const dir of [0, 1, 2]) {
    const table = await Table.open({ world: world({ width: 2000, height: 1000, walls: [{ c: [1000, 1000, 1000, 0], dir }], heroes: [{ name: "Bram", owner: PLAYER.a, x: 200, y: 200 }] }) });
    await table.sit(GM, { name: "gm", canvas: false });
    const a = await table.sit(PLAYER.a, { name: "A" }), seen = new Recorder(a), token = a.token(HERO(1)), through = Number(token.checkCollision({ x: 1550, y: 250 }, { type: "move", mode: "any" }));
    core.push(through);
    void token.document.move(a.data({ x: 1500, y: 200 }), a.data({ constrainOptions: { ignoreWalls: true } }));
    await table.run(6000);
    assert.ok(seen.tracks.get("Bram").some(([, x]) => x === 1000), "a frame on the very line");
    assert.equal(seen.crossings.filter(c => !c.route).length, through, `dir ${dir}`);
    assert.equal(seen.crossings.filter(c => c.route).length, through, `dir ${dir}, the way it was sent`);
    table.close();
  }
  assert.deepEqual(core, [1, 1, 0], "core's own answer");
});

test("the recorder takes a corner that lies between two frames as it was walked, not as the straight line between them cuts it", async () => {
  const table = await Table.open({ fps: 20, world: world({ width: 3000, height: 2000, walls: [[1347, 525, 1479, 618], [1479, 618, 1578, 746], [1578, 746, 1639, 891]].map(c => ({ c, dir: 2 })), heroes: [{ name: "Bram", owner: PLAYER.a, x: 1700, y: 1200 }] }) });
  await table.sit(GM, { name: "gm", canvas: false });
  const a = await table.sit(PLAYER.a, { name: "A" }), seen = new Recorder(a), { document: doc } = a.token(HERO(1));
  for (let i = 0; i < 12; i++) {
    void doc.move(a.data([{ x: 1591, y: 829 }, { x: 1521, y: 681 }, { x: 1416, y: 549 }].map(p => ({ ...p, snapped: false }))));
    await table.run(5000);
    void doc.move(a.data([{ x: 1700, y: 600 }, { x: 1700, y: 1200 + 7 * i }].map(p => ({ ...p, snapped: false }))));
    await table.run(5000);
  }
  assert.deepEqual([seen.moves.length, seen.crossings.length], [24, 0]);
  table.close();
});

test("a page that missed a move catches up when its line is back: it does not draw the next one through the wall", async () => {
  const table = await Table.open({ world: world({ width: 2000, height: 1000, walls: [{ c: [1000, 0, 1000, 700] }], heroes: [{ name: "Bram", owner: PLAYER.a, x: 200, y: 200 }] }) });
  await table.sit(GM, { name: "gm", canvas: false });
  const a = await table.sit(PLAYER.a, { name: "A" }), b = await table.sit(PLAYER.b, { name: "B" }), [mine, theirs] = [new Recorder(a), new Recorder(b)], { document: doc } = a.token(HERO(1));
  b.offline();
  void doc.move(a.data([{ x: 200, y: 800 }, { x: 1500, y: 800 }, { x: 1500, y: 200 }]));
  await table.run(1500);
  b.online();
  await table.run(8000);
  void doc.move(a.data({ x: 1700, y: 200 }));
  await table.run(5000);
  assert.deepEqual([mine.crossings.length, theirs.moves.length, theirs.crossings.length], [0, 1, 0]);
  table.close();
});

test("two tables from one seed do the same, to the millisecond", { skip: noVault() ?? false }, async () => {
  const play = async () => {
    const table = await Table.open({ world: vaultWorld({ heroes: 3, pins: true }), jitter: 30, seed: 7 });
    await table.sit(GM, { name: "gm", canvas: false });
    const a = await table.sit(PLAYER.a, { name: "A" }), seen = new Recorder(a);
    a.token(HERO(1)).control();
    void a.api.command(a.data({ how: "follow", ...centre(ROOM.nw) }));
    await table.run(12000);
    const out = JSON.stringify([seen.moves, await table.tokens(SCENE), table.net.sent]);
    table.close();
    return out;
  };
  const first = await play();
  assert.ok(JSON.parse(first)[0].length >= 1, "they set off");
  assert.equal(await play(), first);
});

/** The puppet's manifest has `socket: true` (judge.cases.mjs says what it is); here only its channel is used. */
const OLD = moduleAt("movement-0.12-old-engine"), PUPPET = fileURLToPath(new URL("puppet", import.meta.url)), CHANNEL = "module.pentaryn-movement";
const people = async options => {
  const { table, gm, a } = await field(options), b = await table.sit(PLAYER.b, { name: "B" }), c = await table.sit(PLAYER.c, { name: "C" }), heard = [];
  for (const [who, x] of Object.entries({ gm, a, b, c })) x.game.socket.on(CHANNEL, (data, sender) => heard.push([who, data?.n, sender]));
  return { table, gm, a, b, c, heard, send: (x, data, ...rest) => x.game.socket.emit(CHANNEL, x.data(data), ...rest.map(r => x.data(r))) };
};

test("a module's own socket, relayed as Foundry's server does: to those named, the sender too if he is one; to all but him where none is named; with his id; in order on a line that jitters", async () => {
  const { table, a, b, heard, send } = await people({ moduleRoot: PUPPET, jitter: 80 });
  send(a, { type: "x", n: 1 }, { recipients: [PLAYER.a, PLAYER.b] });
  await table.run(400);
  assert.deepEqual(heard.splice(0).sort(), [["a", 1, PLAYER.a], ["b", 1, PLAYER.a]]);
  send(b, { type: "x", n: 2 });
  await table.run(400);
  assert.deepEqual(heard.splice(0).sort(), [["a", 2, PLAYER.b], ["c", 2, PLAYER.b], ["gm", 2, PLAYER.b]]);
  for (let n = 1; n <= 12; n++) { send(n % 2 ? a : b, { type: "x", n }, { recipients: [GM, PLAYER.a, PLAYER.b, PLAYER.c] }); await table.run(7); }
  await table.run(1000);
  const order = who => heard.filter(h => h[0] === who).map(h => h[1]);
  assert.equal(order("a").length, 12);
  for (const who of ["gm", "b", "c"]) assert.deepEqual(order(who), order("a"), `${who} hears them in the order a does`);
  assert.deepEqual(table.errors, []);
  table.close();
});

test("a module whose manifest does not ask for a socket has none", async () => {
  const { table, a, heard, send } = await people({ moduleRoot: OLD ?? undefined });
  if (a.game.modules.get("pentaryn-movement").socket) return table.close();
  send(a, { n: 1 }, { recipients: [PLAYER.a, PLAYER.b] });
  await table.run(400);
  assert.deepEqual(heard, []);
  table.close();
});

test("a person's own line, and a server time that is wrong by what it is said to be", async () => {
  const { table, a, b, c, heard, send } = await people({ moduleRoot: PUPPET, lines: { B: { latency: 300, jitter: 0 } }, timeOff: { A: 230, C: -230 } });
  const off = x => x.game.time.serverTime - table.clock.of(table.server.realm);
  assert.ok(Math.abs(Math.abs(off(a) - off(b)) - 230) < 25 && Math.abs(Math.abs(off(c) - off(b)) - 230) < 25 && Math.sign(off(a) - off(b)) !== Math.sign(off(c) - off(b)), `${off(a)}, ${off(b)}, ${off(c)}`);
  send(a, { n: 1 }, { recipients: [PLAYER.b, PLAYER.c] });
  await table.run(100);
  assert.deepEqual(heard.map(h => h[0]), ["c"]);
  await table.run(300);
  assert.deepEqual(heard.map(h => h[0]), ["c", "b"]);
  table.close();
});

test("a region that reacts cuts a way into several writes; who has left does not send the rest", async () => {
  for (const leaves of [false, true]) {
    const table = await Table.open({ world: world({ width: 2000, height: 1000, heroes: [{ name: "Bram", owner: PLAYER.a, x: 200, y: 200 }], regions: [{ name: "bell", at: [1, 8, 4, 1], react: "door" }] }) });
    const gm = await table.sit(GM, { name: "gm", canvas: false }), a = await table.sit(PLAYER.a, { name: "A" }), seen = new Recorder(gm, SCENE);
    void a.token(HERO(1)).document.move(a.data({ x: 1500, y: 200 }));
    assert.ok(await table.until(() => seen.moves.length === 1, 3000));
    if (leaves) { await table.run(200); await a.leave(); }
    await table.run(6000);
    const [token] = (await table.server.source("Scene", SCENE)).tokens;
    assert.equal(seen.moves.length > 1, !leaves);
    assert.ok(leaves ? token.x < 900 : token.x === 1500, `he is at ${token.x}`);
    table.close();
  }
});

test("Wall Height, as it is installed here: Foundry's own wall test lets by who is above a wall", async () => {
  const flags = { "wall-height": { bottom: 0, top: 5 } };
  for (const others of [[], ["wall-height"]]) {
    const table = await Table.open({ others, world: world({ width: 2000, height: 1000, walls: [{ c: [1000, 0, 1000, 1000], flags }], heroes: [{ name: "Low", owner: PLAYER.a, x: 200, y: 200 }, { name: "High", owner: PLAYER.a, x: 200, y: 400, fly: true }] }) });
    await table.sit(GM, { name: "gm", canvas: false });
    const a = await table.sit(PLAYER.a, { name: "A" }), hits = n => a.token(HERO(n)).checkCollision({ x: 1550, y: 50 + 200 * n }, { type: "move", mode: "any" });
    assert.deepEqual([hits(1), hits(2)], [true, !others.length], others.join() || "without it");
    table.close();
  }
});
