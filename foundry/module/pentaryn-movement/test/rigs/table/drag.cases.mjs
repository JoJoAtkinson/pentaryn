/**
 * One drag, one map: what changes while a token is in the hand, on real Foundry clients. The way is looked for on the map as it was
 * when the token was picked up; let go, that very way is held against the map as it is then. Needs the installed app:
 * node --experimental-vm-modules --test test/rigs/table/drag.cases.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Hand } from "./hand.mjs";
import { Table } from "./table.mjs";
import { CHIEF, GM, HERO, PLAYER, SCENE, world } from "./worlds.mjs";

const G = 100, D = "door000000000001", E = "door000000000002", X = 5, Y = 3;
const bar = (y0, y1, more = {}) => ({ c: [(X + 10) * G, (Y + y0) * G, (X + 10) * G, (Y + y1) * G], move: 20, sight: 20, ...more });
/** A hall of 20 x 12, a wall across it at x = 10 with an open door at row 4 (D) and one at row 10 (E). The hero stands in row 4, his goal is behind D. */
async function hall({ doors = [1, 1], others = [], size = 1, cpu, ...more } = {}) {
  const walls = [bar(0, 4 - (size > 1)), bar(4 - (size > 1), 5 + (size > 1), { _id: D, door: 1, ds: doors[0] }), bar(5 + (size > 1), 10 - (size > 1)), bar(10 - (size > 1), 11, { _id: E, door: 1, ds: doors[1] }), bar(11, 12)];
  const npc = ({ name, at: [c, r], ...rest }) => ({ name, owner: null, type: "npc", disposition: -1, x: (X + c) * G, y: (Y + r) * G, ...rest });
  const table = await Table.open({ world: world({ grid: G, width: 20 * G, height: 12 * G, padding: 0.25, walls, regions: [], ...more, heroes: [{ name: "Hero 1", owner: "a", x: (X + 6) * G, y: (Y + 4) * G, size }, ...others.map(npc)] }) });
  const bot = await table.sit(GM, { name: "bot", canvas: false }), a = await table.sit(PLAYER.a, { name: "a", cpu }), scene = bot.game.scenes.get(SCENE), token = a.token(HERO(1)), hand = new Hand(a);
  await table.run(500);
  const at = (c, r) => ({ x: (X + c) * G, y: (Y + r) * G }), mine = scene.tokens.get(HERO(1)), start = { x: mine._source.x, y: mine._source.y };
  // (The server answers in the table's time.)
  const change = async fn => { let done = false; const all = fn().then(() => { done = true; }); while (!done) await table.run(100); await all; await table.run(500); };
  return { change, table, bot, a, scene, token, hand, at, mine, door: (id, ds) => scene.walls.get(id).update(bot.data({ ds })), other: n => scene.tokens.get(HERO(n)),
    told: () => a.g.ui.notifications.active?.map?.(n => n.message) ?? [], start, still: () => mine._source.x === start.x && mine._source.y === start.y,
    /** Take him to `to`, `meanwhile`, and let go. */
    async drag(to, meanwhile = null) {
      const p = { x: token.center.x, y: token.center.y };
      await hand.drag(p, to, { drop: false });
      const line = [...token.mouseInteractionManager.interactionData.contexts[token.id].foundPath].map(({ x, y }) => ({ x, y }));
      if (meanwhile) await change(meanwhile);
      hand.up();
      await table.run(8000);
      return line;
    } };
}
const CHANGED = "That way is no longer open: nobody moved.";
/** Every notice this page gives, from now on. */
const listen = t => { const said = [], { notifications } = t.a.g.ui, was = notifications.notify; notifications.notify = function (text, ...more) { said.push(String(text)); return was.call(this, text, ...more); }; for (const level of ["info", "warn", "error"]) notifications[level] = (text, ...more) => notifications.notify(text, level, ...more); return said; };

for (const size of [1, 2]) test(`a door on the way shuts while he is dragged: nobody moves, one notice; the next drag goes round (${size} wide)`, async () => {
  const t = await hall({ size }), said = listen(t), to = t.at(14, 4.5);
  const line = await t.drag(to, () => t.door(D, 0));
  assert.ok(line.length >= 2, "there was a way");
  assert.ok(t.still(), JSON.stringify(t.mine._source));
  assert.deepEqual(said, [CHANGED]);
  const next = await t.drag(to);
  assert.ok(next.some(p => p.y > (Y + 8) * G), "round by the other door");
  assert.ok(t.mine._source.x > (X + 11) * G, `there: ${t.mine._source.x}`);
  assert.deepEqual(said, [CHANGED]);
  t.table.close();
});

test("a door off the way shuts, a wall is raised off it, or a foe steps off it: he goes", async () => {
  const t = await hall({ others: [{ name: "Foe", at: [8, 1] }] }), said = listen(t);
  await t.drag(t.at(14, 4.5), async () => { await t.door(E, 0); await t.scene.createEmbeddedDocuments("Wall", t.bot.data([{ c: [(X + 8) * G, (Y + 8) * G, (X + 9) * G, (Y + 8) * G], move: 20, sight: 20 }])); await t.other(2).update(t.bot.data({ x: (X + 8) * G, y: (Y + 9) * G })); });
  assert.ok(t.mine._source.x > (X + 11) * G);
  assert.deepEqual(said, []);
  t.table.close();
});

test("a nearer door opens: he goes the way that was drawn", async () => {
  const t = await hall({ doors: [0, 1] }), said = listen(t), low = [];
  const seen = await t.drag(t.at(14, 4.5), () => t.door(D, 1));
  low.push(...seen.filter(p => p.y > (Y + 8) * G));
  assert.ok(low.length, "drawn round by the far door");
  assert.ok(t.mine._source.x > (X + 11) * G);
  assert.deepEqual(said, []);
  t.table.close();
});

test("a wall is raised across his way: nobody moves", async () => {
  const t = await hall(), said = listen(t);
  await t.drag(t.at(14, 4.5), () => t.scene.createEmbeddedDocuments("Wall", t.bot.data([{ c: [(X + 12) * G, Y * G, (X + 12) * G, (Y + 12) * G], move: 20, sight: 20 }])));
  assert.ok(t.still());
  assert.deepEqual(said, [CHANGED]);
  t.table.close();
});

test("a foe steps onto his way: nobody moves; a hidden one does: he goes, and nothing is said", async () => {
  for (const hidden of [false, true]) {
    const t = await hall({ others: [{ name: "Foe", at: [12, 1], hidden }] }), said = listen(t);
    await t.drag(t.at(14, 4.5), () => t.other(2).update(t.bot.data({ x: (X + 10) * G, y: (Y + 4) * G })));
    assert.equal(t.still(), !hidden, `hidden ${hidden}: ${t.mine._source.x}`);
    assert.deepEqual(said, hidden ? [] : [CHANGED]);
    t.table.close();
  }
});

test("another moves him while he is in the hand: he goes from where he is then, by a way that is open", async () => {
  const t = await hall({ doors: [1, 0] }), said = listen(t);
  await t.drag(t.at(14, 4.5), () => t.mine.update(t.bot.data({ x: (X + 3) * G, y: (Y + 8) * G }), t.bot.data({ animate: false })));
  assert.ok(t.mine._source.x > (X + 11) * G, `${t.mine._source.x},${t.mine._source.y}`);
  assert.deepEqual(said, []);
  t.table.close();
});

/** A fight begins, the hero in it. */
const fight = ({ bot, mine }) => async () => {
  const [c] = await bot.g.Combat.implementation.createDocuments(bot.data([{ scene: SCENE, active: true }]));
  await c.createEmbeddedDocuments("Combatant", bot.data([{ tokenId: HERO(1), sceneId: SCENE, actorId: mine.actorId, initiative: 10 }]));
  await c.startCombat();
};
for (const [cpu, what] of [[0.12, "a quick page, its way drawn"], [4, "a slow page"], [8, "a page so slow that no way is there yet"]]) test(`a fight begins while he is in the hand (${what}): let go nobody moves, one notice; the next drag is the fight's`, async () => {
  const t = await hall({ others: [{ name: "Foe", at: [18, 1] }] }), said = listen(t);
  t.a.realm.cpu = cpu;
  await t.drag(t.at(14.3, 4.7), fight(t));
  assert.ok(Math.abs(t.mine._source.x - t.start.x) < G / 2 + 1 && Math.abs(t.mine._source.y - t.start.y) < G / 2 + 1, JSON.stringify(t.mine._source));
  assert.equal(said.filter(m => m === "In a fight everybody moves for himself.").length, 1, said.join("|"));
  t.a.realm.cpu = 0.12;
  await t.drag(t.at(8.5, 4.5));
  assert.deepEqual([t.mine._source.x, t.mine._source.y], [(X + 8) * G, (Y + 4) * G]);
  t.table.close();
});

test("in a fight: a door on the way shuts: nobody moves, not even up to it", async () => {
  const t = await hall(), said = listen(t), { bot } = t;
  await t.change(async () => {
    const [c] = await bot.g.Combat.implementation.createDocuments(bot.data([{ scene: SCENE, active: true }]));
    await c.createEmbeddedDocuments("Combatant", bot.data([{ tokenId: HERO(1), sceneId: SCENE, actorId: t.mine.actorId, initiative: 10 }]));
    await c.startCombat();
  });
  await t.table.run(1500);
  Object.assign(t.start, { x: t.mine._source.x, y: t.mine._source.y });
  const line = await t.drag(t.at(12.5, 4.5), () => t.door(D, 0));
  assert.ok(line.length >= 2);
  assert.ok(t.still(), `${t.mine._source.x}`);
  assert.ok(said.includes(CHANGED), said.join("|"));
  t.table.close();
});

test("let go before the way is there: it is found then, and he goes", async () => {
  const t = await hall({ size: 2 }), p = { x: t.token.center.x, y: t.token.center.y };
  await t.hand.drag(p, t.at(14, 4.5), { ms: 20, flick: true });
  await t.table.run(8000);
  assert.ok(t.mine._source.x > (X + 11) * G, `${t.mine._source.x}`);
  t.table.close();
});

/** The pointer rests on him before he is picked up, long enough for his map to be read and looked over. */
const rest = async t => { t.hand.to({ x: t.token.center.x + 3, y: t.token.center.y }); await t.table.run(3000); assert.equal(t.a.g.canvas.tokens.hover, t.token, "the pointer is on him"); };
for (const size of [1, 2]) test(`his map is read as the pointer comes to him: he goes the same way as without; what has changed until he is picked up counts (${size} wide)`, async () => {
  const lines = [];
  for (const [doors, waits, meanwhile] of [[[1, 1], false], [[1, 1], true], [[0, 1], false], [[1, 1], true, t => t.door(D, 0)], [[0, 1], true, t => t.door(D, 1)], [[1, 1], true, t => t.mine.update(t.bot.data({ x: (X + 3) * G, y: (Y + 8) * G }), t.bot.data({ animate: false }))]]) {
    const t = await hall({ size, doors }), said = listen(t);
    if (waits) await rest(t);
    if (meanwhile) await t.change(() => meanwhile(t));
    lines.push(JSON.stringify(await t.drag(t.at(14, 4.5))));
    assert.ok(t.mine._source.x > (X + 11) * G, `${lines.length}: ${t.mine._source.x}`);
    assert.deepEqual(said, []);
    t.table.close();
  }
  const [cold, warm, round, shut, opened, moved] = lines;
  assert.equal(warm, cold);
  assert.notEqual(round, cold);
  assert.equal(shut, round, "a door shut meanwhile");
  assert.equal(opened, cold, "a door opened meanwhile");
  assert.equal(JSON.parse(moved)[0].x, (X + 3) * G, "from where he is by then");
});

/** A player who knows the whole hall, and how often his page asked Foundry whether he does. */
const knowing = async (more = {}) => { const t = await hall({ tokenVision: true, ...more }); t.asked = 0; t.a.explored = () => (t.asked++, true); return t; };
/** A quarter of a square is asked about once at least: so often for the hall. */
const WHOLE = 20 * 12 * 16;
test("a door opens or shuts between his map being read and the press: the line goes by it, and what he knows is not asked again", async () => {
  const t = await knowing({ doors: [0, 1] });
  await rest(t);
  assert.ok(t.asked >= WHOLE, `${t.asked}`);
  await t.change(() => t.door(D, 1));
  t.asked = 0;
  let asked = 0;
  const line = await t.drag(t.at(14, 4.5), async () => { asked = t.asked; });
  assert.ok(line.every(p => p.y < (Y + 6) * G), JSON.stringify(line));
  assert.ok(t.mine._source.x > (X + 11) * G);
  assert.ok(asked < WHOLE / 4, `${asked}`);
  t.table.close();
});

for (const [explored, what] of [["seen", "Foundry's word that he has explored more comes later"], [() => false, "the scene keeps no exploration"]]) test(`a door opens and shows him the room behind it, and he is dragged in at once: his line leads into it (${what})`, async () => {
  const t = await hall({ doors: [0, 0], tokenVision: true });
  t.a.explored = explored;
  await rest(t);
  let done = false;
  void t.door(D, 1).then(() => { done = true; });
  assert.ok(await t.table.until(() => done, 2000));
  await t.table.run(200);
  const line = await t.drag(t.at(14, 4.5));
  assert.ok(line.at(-1).x > (X + 13) * G, JSON.stringify(line));
  assert.ok(t.mine._source.x > (X + 11) * G, `${t.mine._source.x}`);
  t.table.close();
});

test("the pointer leaves him and comes back: his map is kept, and what he knows is asked again only where Foundry says it is more", async () => {
  const t = await knowing(), away = async () => { t.hand.to(t.at(2, 10)); await t.table.run(500); assert.notEqual(t.a.g.canvas.tokens.hover, t.token); t.asked = 0; };
  await rest(t);
  await away();
  await rest(t);
  assert.ok(t.asked < WHOLE / 4, `kept: ${t.asked}`);
  await away();
  t.a.do(g => g.canvas.fog.dispatchEvent(new g.Event("explored")));
  await rest(t);
  assert.ok(t.asked >= WHOLE, `more is known: ${t.asked}`);
  t.table.close();
});

/** What this page lays out (big arrays, as tiny squares are kept) and how its drags are answered, from now on. */
const watch = t => t.a.do(g => {
  const seen = { laid: 0, idle: 0, atOnce: [] }, F = g.Float32Array, { findMovementPath: find } = t.token, idle = g.requestIdleCallback;
  g.Float32Array = class extends F { constructor(...args) { super(...args); if (args[0] >= WHOLE * 16) seen.laid++; } };
  g.requestIdleCallback = fn => { seen.idle++; return idle(fn); };
  t.token.findMovementPath = function (...args) { const job = find.apply(this, args); if (args[0].length > 1) seen.atOnce.push(job.result !== undefined); return job; };
  return seen;
});
/** Pressed as the pointer comes to him, sooner than his map is read for that: where the line leads. */
const quick = async t => {
  const c = t.token.center;
  t.hand.to({ x: c.x, y: c.y }); await t.table.run(20); t.hand.down(); await t.table.run(20);
  await t.hand.glide(t.at(14, 4.5), 200); await t.table.run(1500);
  return JSON.stringify([...t.token.mouseInteractionManager.interactionData.contexts[t.token.id].foundPath].map(({ x, y }) => ({ x, y })));
};
test("left alone, the page has his map ready: the first drag lays out nothing and has its line at once; a door shut since counts", async () => {
  const lines = [];
  for (const shut of [false, true]) {
    const t = await knowing({ cpu: 0.5 });
    await t.table.run(5000);
    if (shut) await t.change(() => t.door(D, 0));
    const seen = watch(t);
    lines.push(await quick(t));
    if (!shut) assert.deepEqual([seen.laid, seen.atOnce[0]], [0, true]);
    t.hand.up(); await t.table.run(6000);
    assert.ok(t.mine._source.x > (X + 11) * G, `${t.mine._source.x}`);
    t.table.close();
  }
  assert.ok(JSON.parse(lines[0]).every(p => p.y < (Y + 6) * G), lines[0]);
  assert.ok(JSON.parse(lines[1]).some(p => p.y > (Y + 8) * G), lines[1]);
});

test("pressed while the page is still at it: the idle work stops, and the line is the same", async () => {
  const lines = [];
  for (const wait of [false, true]) {
    const t = await knowing({ cpu: 2 }), seen = watch(t);
    if (wait) assert.ok(await t.table.until(() => seen.laid === 1, 8000), "it is at it");
    const { idle } = seen;
    lines.push(await quick(t));
    assert.ok(seen.idle <= idle + 3, `${seen.idle - idle} more`);
    t.table.close();
  }
  assert.equal(lines[1], lines[0]);
});

test("nothing is read before a drag that asks nothing of us: the help off, or the GM's alone; walls that do not hold him", async () => {
  for (const mode of ["everyone", "off", "gm", "ghost"]) {
    const t = await knowing(mode === "ghost" ? {} : { settings: { "pentaryn-movement.pathfinding": mode } }), seen = watch(t);
    if (mode === "ghost") t.token._getDragConstrainOptions = () => ({ ignoreWalls: true });
    t.asked = 0;
    await t.table.run(4000);
    await rest(t);
    assert.equal(t.asked >= WHOLE && seen.laid > 0, mode === "everyone", `${mode}: ${t.asked}, ${seen.laid}`);
    if (mode !== "everyone") assert.ok(t.asked < WHOLE / 4 && !seen.laid, `${mode}: ${t.asked}, ${seen.laid}`);
    t.table.close();
  }
});

test("dragged through a shut door at which those who follow him stand: his line ends where it does without them", async () => {
  const ends = [];
  for (const n of [0, 2]) {
    const t = await hall({ doors: [0, 0], others: [[9, 4], [9, 5]].slice(0, n).map((at, i) => ({ name: `Pet ${i}`, at, disposition: 1 })) });
    for (let i = 0; i < n; i++) await t.change(() => t.other(2 + i).setFlag("pentaryn-movement", "leader", t.mine.actorId));
    ends.push((await t.drag(t.at(14, 4.5))).at(-1));
    t.table.close();
  }
  assert.deepEqual(ends[1], ends[0]);
});

/* ── dropped on a hero: he is followed; and a leader moved through a wall ── */

const L = t => t.other(2).flags["pentaryn-movement"]?.leader, near = (a, b) => Math.hypot(a._source.x - b._source.x, a._source.y - b._source.y) / G;
/** Page `who` takes this token by hand and drops it at `to`. */
const take = async (t, page, doc, to, ms = 8000) => {
  const hand = new Hand(page), token = page.token(doc.id);
  page.g.canvas.tokens.releaseAll();
  await hand.drag({ x: token.center.x, y: token.center.y }, to);
  await t.table.run(ms);
};
const PET = { name: "Pet", at: [2, 4], disposition: 1, owner: "a" }, middleOf = d => ({ x: d._source.x + 50, y: d._source.y + 50 });

test("a pet dropped on a hero follows him and rests beside him, also from right beside him; dragged off it stays", async () => {
  for (const at of [[2, 4], [5, 4]]) {
    const t = await hall({ others: [{ ...PET, at }] }), said = listen(t);
    await take(t, t.a, t.other(2), middleOf(t.mine));
    assert.equal(L(t), t.mine.actorId, `${at}: ${said}`);
    assert.ok(said.some(s => /now follows/.test(s)), String(said));
    assert.ok(near(t.mine, t.other(2)) > 0.6 && near(t.mine, t.other(2)) < 2, `${near(t.mine, t.other(2))}`);
    await take(t, t.a, t.mine, t.at(14, 4.5));
    assert.ok(t.other(2)._source.x > (X + 10) * G, "it came along");
    said.length = 0;
    await take(t, t.a, t.other(2), t.at(16.5, 8.5));
    assert.equal(L(t), "");
    assert.ok(said.some(s => /no longer/.test(s)));
    t.table.close();
  }
});

test("a player drops his hero on another's: he follows, a wolf too, and his own page walks him", async () => {
  const t = await hall({ others: [{ name: "Hero 2", at: [2, 4], owner: "b", type: "character", disposition: 1 }] }), b = await t.table.sit(PLAYER.b, { name: "b" });
  await t.table.run(1000);
  await t.change(() => b.game.user.setFlag("pentaryn-movement", "follow", "never"));
  await take(t, b, t.other(2), middleOf(t.mine));
  assert.equal(L(t), t.mine.actorId);
  await take(t, t.a, t.mine, t.at(14, 4.5));
  assert.ok(near(t.mine, t.other(2)) < 2.5, `${near(t.mine, t.other(2))}`);
  t.table.close();
});

test("a monster the GM drops on a hero does not follow him, nor anybody in a fight, nor a hero dropped on a monster", async () => {
  const t = await hall({ others: [{ name: "Foe", at: [2, 4] }] }), gm = await t.table.sit(CHIEF, { name: "chief" });
  await t.table.run(1000);
  await take(t, gm, t.other(2), middleOf(t.mine));
  assert.equal(L(t), undefined);
  await take(t, t.a, t.mine, middleOf(t.other(2)));
  assert.equal(t.mine.flags["pentaryn-movement"]?.leader, undefined);
  t.table.close();
  const f = await hall({ others: [PET, { name: "Foe", at: [16, 8] }] });
  await f.change(() => f.bot.g.Combat.create(f.bot.data({ scene: SCENE, active: true })).then(async c => { await c.createEmbeddedDocuments("Combatant", f.bot.data([{ tokenId: HERO(1), sceneId: SCENE }, { tokenId: HERO(3), sceneId: SCENE }])); await c.startCombat(); }));
  await take(f, f.a, f.other(2), middleOf(f.mine));
  assert.equal(L(f), undefined, "in a fight");
  f.table.close();
});

test("the GM takes a leader through a wall: his pet and the hero who follows him go through it too, and rest on his side", async () => {
  const t = await hall({ doors: [0, 0], others: [{ ...PET, at: [5, 3] }, { name: "Hero 3", at: [5, 5], owner: "b", type: "character", disposition: 1 }] });
  await t.table.sit(PLAYER.b, { name: "b" });
  const gm = await t.table.sit(CHIEF, { name: "chief" });
  await t.table.run(1000);
  for (const n of [2, 3]) await t.change(() => t.other(n).setFlag("pentaryn-movement", "leader", t.mine.actorId));
  gm.g.canvas.tokens.placeables.forEach(p => { p._getDragConstrainOptions = () => ({ ignoreWalls: true, ignoreCost: true }); });
  await take(t, gm, t.mine, t.at(10.8, 7.5));
  for (const doc of [t.mine, t.other(2), t.other(3)]) assert.ok(middleOf(doc).x > (X + 10) * G, `${doc.name}: ${(middleOf(doc).x / G) - X}`);
  // Moved by hand as usual again, they find their way round as ever: the doors are shut, so nobody comes back.
  gm.g.canvas.tokens.placeables.forEach(p => { delete p._getDragConstrainOptions; });
  await take(t, gm, t.mine, t.at(14, 7.5));
  for (const n of [2, 3]) assert.ok(near(t.mine, t.other(n)) < 3, `${near(t.mine, t.other(n))}`);
  t.table.close();
});
