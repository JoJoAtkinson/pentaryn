// 0.4.0 [declared] (plan dead-creatures-2026-12 §3.3.6, D5): a body's Dead overlay (its effects container)
// and its loot eye fade to 20 % while the drawn centre of a visible, living token on the same level is
// inside the body's footprint, and come back when it leaves. Client-only; the per-frame path walks only
// the cached body list and makes no Item Piles query.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { GM, PLAYER, dropbinWorld } from "./fixtures/world.mjs";

mock.timers.enable({ apis: ["setTimeout"] });
const MOD = "pentaryn-dropbin";
const F = await dropbinWorld();
await import("../dropbin.mjs");
F.fire("init");
F.fire("ready");
const flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
await flush();
const { fade } = await import("../fade.mjs");
const { corpses } = game.pentaryn.dropbin;
const { FADE_ALPHA } = await import("../dropbin-core.mjs");

const scene = { id: "sceneFade0000001", name: "Fade" };
F.canvas.ready = true;
F.canvas.scene = scene;

const npc = (hp, statuses = [], extra = {}) => ({ type: "npc", name: "N", statuses: new Set(statuses), flags: {},
  system: { attributes: { hp: { value: hp, max: 10 } }, ...extra } });
const DEAD = () => npc(0, ["dead"]);
const LIVING = () => npc(10);

let seq = 0;
/** A Token placeable stand-in: document (x, y, level, size), mesh at its centre, an effects container. */
function token({ x = 0, y = 0, size = 100, level = "lvlGround000001", actor = LIVING(), visible = true, flags = {}, isPreview = false } = {}) {
  const doc = { id: `tokFade${String(++seq).padStart(9, "0")}`, name: `T${seq}`, x, y, level, flags, actor, parent: scene, isSecret: false,
    getSize: () => ({ width: size, height: size }) };
  const t = { document: doc, visible, isPreview, destroyed: false, effects: { alpha: 1, zIndex: 1 },
    mesh: { position: { x: x + size / 2, y: y + size / 2 } }, addChild(c) { c.parent = this; return c; } };
  doc.object = t;
  return t;
}
/** Move a token's document and its drawn centre, then fire the frame's refresh. */
function move(t, x, y) {
  const { width } = t.document.getSize();
  t.document.x = x; t.document.y = y;
  t.mesh.position.x = x + width / 2; t.mesh.position.y = y + width / 2;
  Hooks.callAll("refreshToken", t, { refreshPosition: true });
}
function scene0(...tokens) {
  F.canvas.tokens.placeables = tokens;
  Hooks.callAll("canvasReady", F.canvas);
}

test("a living token walking onto a body fades its overlay to 20 %, and off it restores it", () => {
  const body = token({ x: 200, y: 200, actor: DEAD() });
  const walker = token({ x: 0, y: 200 });
  scene0(body, walker);
  assert.equal(body.effects.alpha, 1);
  move(walker, 100, 200);
  assert.equal(body.effects.alpha, 1, "next square: no fade");
  move(walker, 160, 200);                                 // centre at 210: inside the body's 200..300
  assert.equal(body.effects.alpha, FADE_ALPHA, "the centre crossed onto the body");
  move(walker, 200, 200);
  assert.equal(body.effects.alpha, FADE_ALPHA);
  move(walker, 260, 200);                                 // centre at 310: off the right edge
  assert.equal(body.effects.alpha, 1, "stepped off");
});

test("the loot eye fades with the overlay, also when it is painted after the fade", async () => {
  const body = token({ x: 0, y: 0, actor: DEAD() });
  body.document.flags = { [MOD]: { corpse: true } };
  F.piles.add(body.document);
  const walker = token({ x: 0, y: 0 });
  scene0(body, walker);
  corpses.paintEye(body);
  await flush();
  corpses.paintEye(body);
  assert.equal(body.pdLootEye.visible, true);
  assert.equal(body.effects.alpha, FADE_ALPHA, "the stander was already on it at the rebuild");
  assert.equal(body.pdLootEye.alpha, FADE_ALPHA, "a repaint keeps the eye faded");
  move(walker, 300, 0);
  assert.equal(body.pdLootEye.alpha, 1);
  assert.equal(body.effects.alpha, 1);
  move(walker, 0, 0);
  assert.equal(body.pdLootEye.alpha, FADE_ALPHA, "the eye follows the fade on the frame itself");
});

test("only a visible, living creature on the same level fades a body", () => {
  const body = token({ x: 0, y: 0, actor: DEAD() });
  const other = token({ x: 0, y: 0, level: "lvlUpstairs0001" });
  const hidden = token({ x: 0, y: 0, visible: false });
  const corpse2 = token({ x: 0, y: 0, actor: npc(0) });                     // an unimportant NPC at 0: dead by the rule
  const chest = token({ x: 0, y: 0, flags: { "item-piles": { data: { enabled: true } } } });
  const preview = token({ x: 0, y: 0, isPreview: true });
  const noActor = token({ x: 0, y: 0, actor: null });
  scene0(body, other, hidden, corpse2, chest, preview, noActor);
  for (const t of [other, hidden, chest, preview, noActor]) Hooks.callAll("refreshToken", t, { refreshPosition: true, refreshVisibility: true });
  assert.equal(body.effects.alpha, 1, "another level, hidden, another body, a pile, a preview, no actor: no fade");
  assert.equal(corpse2.effects.alpha, 1);
  hidden.visible = true;                                                   // it comes into view where it stands
  Hooks.callAll("refreshToken", hidden, { refreshVisibility: true });
  assert.equal(body.effects.alpha, FADE_ALPHA);
  assert.equal(corpse2.effects.alpha, FADE_ALPHA, "two bodies on one square both fade");
  hidden.visible = false;
  Hooks.callAll("refreshToken", hidden, { refreshVisibility: true });
  assert.equal(body.effects.alpha, 1, "out of view again");
});

test("an Important NPC at 0 HP is a creature, not a body: it fades a body and is never faded", () => {
  const body = token({ x: 0, y: 0, actor: DEAD() });
  const dying = token({ x: 0, y: 0, actor: npc(0, ["unconscious"], { traits: { important: true } }) });
  scene0(body, dying);
  assert.deepEqual(fade.bodies(), [body]);
  assert.equal(body.effects.alpha, FADE_ALPHA);
  assert.equal(dying.effects.alpha, 1);
});

test("two standers: the body stays faded until the last one leaves; a destroyed stander leaves too", () => {
  const body = token({ x: 0, y: 0, size: 200, actor: DEAD() });             // a Large body
  const a = token({ x: 0, y: 0 }), b = token({ x: 100, y: 100 });
  scene0(body, a, b);
  assert.equal(body.effects.alpha, FADE_ALPHA);
  move(a, 400, 0);
  assert.equal(body.effects.alpha, FADE_ALPHA, "b still on it");
  b.destroyed = true;
  Hooks.callAll("destroyToken", b);
  assert.equal(body.effects.alpha, 1, "b deleted");
});

test("a body revived (or a living token killed) is picked up by the debounced rebuild", () => {
  const body = token({ x: 0, y: 0, actor: DEAD() });
  const walker = token({ x: 0, y: 0 });
  scene0(body, walker);
  assert.equal(body.effects.alpha, FADE_ALPHA);
  body.document.actor.statuses.delete("dead");
  body.document.actor.system.attributes.hp.value = 4;
  Hooks.callAll("updateToken", body.document, { delta: { system: { attributes: { hp: { value: 4 } } } } });
  mock.timers.tick(100);
  assert.deepEqual(fade.bodies(), [], "no body left");
  assert.equal(body.effects.alpha, 1, "a revived creature is drawn at full alpha");
  // the walker dies where it stands: now the revived one standing there fades it
  walker.document.actor.statuses.add("dead");
  Hooks.callAll("createActiveEffect", { parent: Object.setPrototypeOf({ isToken: true, token: walker.document }, Actor.prototype) });
  mock.timers.tick(100);
  assert.deepEqual(fade.bodies(), [walker]);
  assert.equal(walker.effects.alpha, FADE_ALPHA);
});

test("a status or token change with no token here schedules nothing (a player's client: no corpse sync either)", () => {
  const realSetTimeout = globalThis.setTimeout;
  let timers = 0;
  globalThis.setTimeout = (...a) => { timers++; return realSetTimeout(...a); };
  F.become({ userId: PLAYER });
  try {
    const elsewhere = Object.setPrototypeOf({ isToken: true, token: { parent: { id: "otherScene000001" } } }, Actor.prototype);
    Hooks.callAll("createActiveEffect", { parent: elsewhere });
    Hooks.callAll("updateToken", { parent: { id: "otherScene000001" } }, {});
  } finally {
    globalThis.setTimeout = realSetTimeout;
    F.become({ userId: GM });
  }
  assert.equal(timers, 0);
});

test("canvasTearDown forgets the scene's bodies; the next canvasReady rebuilds them", () => {
  const body = token({ x: 0, y: 0, actor: DEAD() });
  const walker = token({ x: 0, y: 0 });
  scene0(body, walker);
  Hooks.callAll("canvasTearDown", F.canvas);
  assert.deepEqual(fade.bodies(), []);
  scene0(body, walker);
  assert.equal(body.effects.alpha, FADE_ALPHA);
});

// perf (blueprint §5.5): refreshToken fires every frame a token animates. A walk across a field of 20
// bodies asks Item Piles nothing and repaints only the bodies the walker entered or left.
test("perf: a 20-body field, one walker: no Item Piles query per frame, a repaint only on enter/leave", () => {
  const bodies = Array.from({ length: 20 }, (_, i) => token({ x: (i % 5) * 100, y: Math.floor(i / 5) * 100 + 1000, actor: DEAD() }));
  const writes = new Map();
  for (const b of bodies) {
    let a = 1;
    writes.set(b, 0);
    Object.defineProperty(b.effects, "alpha", { get: () => a, set: v => { a = v; writes.set(b, writes.get(b) + 1); } });
  }
  const walker = token({ x: 0, y: 500 });
  scene0(...bodies, walker);
  for (const b of bodies) writes.set(b, 0);
  const api = game.itempiles.API;
  const real = { valid: api.isValidItemPile, empty: api.isItemPileEmpty };
  let asks = 0;
  api.isValidItemPile = d => { asks++; return real.valid(d); };
  api.isItemPileEmpty = d => { asks++; return real.empty(d); };
  try {
    for (let px = 0; px <= 440; px += 4) move(walker, px, 1000);       // along the first row: 111 frames over 5 bodies
  } finally {
    Object.assign(api, { isValidItemPile: real.valid, isItemPileEmpty: real.empty });
  }
  assert.equal(asks, 0, "no Item Piles query on the hot path");
  const touched = bodies.filter(b => writes.get(b) > 0);
  assert.deepEqual(touched, bodies.slice(0, 5), "only the row walked over is repainted");
  assert.deepEqual(touched.map(b => writes.get(b)), [2, 2, 2, 2, 1], "one write on enter, one on leave; the walker ends on the fifth");
  assert.equal(bodies[4].effects.alpha, FADE_ALPHA, "standing on the last one");
});
