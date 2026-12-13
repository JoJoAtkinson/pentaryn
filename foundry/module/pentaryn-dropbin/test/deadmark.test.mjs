// 0.4.1 [declared] (plan dead-creatures-2026-12 §3.1, the residual gap): dnd5e writes Dead on a 0-HP
// unimportant NPC only on the hp-changing client, and only when that client views the combat, so a
// noLoot NPC, a summon or any NPC with Item Piles off killed from elsewhere kept its turn. The active
// GM adds dnd5e's own Dead (same id, same flags) 1 s later (0.4.2; 400 ms in 0.4.1) for a combatant of ANY
// combat, except for its own hp write on a combat it views, which dnd5e is certain to mark (0.4.2).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { GM, PLAYER, addScene, dropbinWorld, makeActor } from "./fixtures/world.mjs";
import { StubCollection } from "./kit/foundry-stub.mjs";
import { needsDeadMark, inAnyCombat, needsDeadClear } from "../dropbin-core.mjs";

mock.timers.enable({ apis: ["setTimeout"] });

const MOD = "pentaryn-dropbin";
const DEAD_ID = "dnd5edead0000000";
const F = await dropbinWorld();
globalThis.dnd5e = { settings: { autoApplyDowned: "npcs" } };

/* ActiveEffect as dnd5e uses it: fromStatusEffect builds the static-id effect, create(…, {keepId}) writes it. */
const creates = [];
let createImpl = null;
globalThis.ActiveEffect = { implementation: {
  fromStatusEffect: async id => ({
    id: DEAD_ID, _id: DEAD_ID, statuses: new Set([id]), flags: {},
    updateSource(u) { foundry.utils.mergeObject(this.flags, u.flags ?? {}); },
    getFlag(s, k) { return this.flags?.[s]?.[k]; },
  }),
  create: async (effect, options) => {
    creates.push({ on: options.parent.name, id: effect.id, flags: F.plain(effect.flags), keepId: options.keepId });
    if (createImpl) return createImpl(effect, options);
    options.parent.effects.set(effect.id, effect);
    options.parent.statuses.add("dead");
    return effect;
  },
} };

let seq = 0;
/** A noLoot NPC (dropbin's corpse sync never touches it) at `hp`/`max`, world actor or a token's synthetic one. */
function npc({ hp = 0, max = 10, type = "npc", important = false, name } = {}) {
  const n = String(++seq).padStart(4, "0");
  const actor = makeActor(F, { id: `actorNpc0000${n}`, name: name ?? `Npc ${n}`, type, flags: { [MOD]: { noLoot: true } },
    system: { traits: { important }, attributes: { hp: { value: hp, max } } } });
  Object.assign(actor, {
    statuses: new Set(),
    effects: new StubCollection(),
    deleteEmbeddedDocuments: async (kind, ids) => {
      F.calls.push({ op: "deleteEmbeddedDocuments", on: actor.name, kind, ids });
      for (const id of ids) actor.effects.delete(id);
      actor.statuses.delete("dead");
      return ids;
    },
  });
  return actor;
}

/** A Combat whose getCombatantsByActor matches as core's does (an unlinked synthetic actor by its token). */
function combat(id, actors = []) {
  const combatants = new StubCollection(actors.map((a, i) => ({ id: `${id}C${i}`, actorId: a.id, tokenId: a.token?.id ?? null, actor: a })));
  const c = {
    id, combatants,
    getCombatantsByActor(actor) {
      if (actor?.isToken) return combatants.filter(x => x.tokenId === actor.token.id);
      return combatants.filter(x => x.actorId === (actor?.id ?? actor));
    },
    add(actor) {
      const row = { id: `${id}C${combatants.size}`, actorId: actor.id, tokenId: actor.token?.id ?? null, actor };
      combatants.set(row.id, row);
      return row;
    },
  };
  F.game.combats.set(id, c);
  return c;
}

const flush = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };
const hpTo = (actor, value) => {
  actor.system.attributes.hp.value = value;
  Hooks.callAll("updateActor", actor, { system: { attributes: { hp: { value } } } }, {}, game.user.id);
};
const since = n => creates.slice(n);

// The viewed combat is another fight: dnd5e's Actor#inCombat would say no for every NPC below.
const elsewhere = combat("combatViewed0001", []);
F.game.combat = elsewhere;

// Set up before ready: a 0-HP NPC already a combatant (it died while no GM was connected).
const stale = npc({ name: "Stale" });
combat("combatStale00001", [stale]);

await import("../dropbin.mjs");
const { DEADMARK_MS } = await import("../deadmark.mjs");
const quiet = async fn => {
  const keep = { log: console.log, debug: console.debug, warn: console.warn };
  console.log = console.debug = console.warn = () => {};
  try { return await fn(); } finally { Object.assign(console, keep); }
};
await quiet(async () => { F.fire("init"); F.fire("ready"); await flush(); });

/* ── the pure rules ───────────────────────────────────────────────────────── */

const on = { autoApply: "npcs", inCombat: true };
test("needsDeadMark: the case table", () => {
  const a = (o = {}) => ({ type: "npc", statuses: new Set(), system: { traits: { important: false }, attributes: { hp: { value: 0, max: 10 } } }, ...o });
  const rows = [
    ["unimportant NPC 0/10 in combat", a(), on, true],
    ["Important", a({ system: { traits: { important: true }, attributes: { hp: { value: 0, max: 10 } } } }), on, false],
    ["PC", a({ type: "character" }), on, false],
    ["hp.max 0", a({ system: { attributes: { hp: { value: 0, max: 0 } } } }), on, false],
    ["already Dead", a({ statuses: new Set(["dead"]) }), on, false],
    ["autoApply none", a(), { autoApply: "none", inCombat: true }, false],
    ["not in any combat", a(), { autoApply: "npcs", inCombat: false }, false],
    ["hp -3", a({ system: { attributes: { hp: { value: -3, max: 10 } } } }), on, true],
    ["hp NaN", a({ system: { attributes: { hp: { value: NaN, max: 10 } } } }), on, false],
    ["deadOnly still marks the unimportant", a(), { autoApply: "deadOnly", inCombat: true }, true],
    ["a configured defeated id", a({ statuses: new Set(["defeated"]) }), { ...on, defeated: "defeated" }, false],
    ["null", null, on, false],
  ];
  for (const [label, actor, opts, want] of rows) assert.strictEqual(needsDeadMark(actor, opts), want, label);
});

test("inAnyCombat: any combat, not the viewed one; an unlinked actor through its token; none", () => {
  const linked = { id: "actorA0000000001" };
  const synthetic = { id: "actorA0000000001", isToken: true, token: { id: "tokSyn0000000001" } };
  const mk = rows => ({ getCombatantsByActor: a => rows.filter(r => (a.isToken ? r.tokenId === a.token.id : r.actorId === a.id)) });
  const viewed = mk([]), other = mk([{ actorId: "actorA0000000001", tokenId: null }]);
  assert.equal(inAnyCombat(linked, new Map([["v", viewed], ["o", other]])), true, "only in the combat nobody views");
  assert.equal(inAnyCombat(synthetic, [mk([{ actorId: "actorA0000000001", tokenId: "tokSyn0000000001" }])]), true, "matched by token");
  assert.equal(inAnyCombat(synthetic, [other]), false, "another token of the same base actor is not this one");
  assert.equal(inAnyCombat(linked, new Map()), false, "no combats");
  assert.equal(inAnyCombat(linked, undefined), false);
});

test("needsDeadClear: only under 'none', healed, with dnd5e's autoDowned Dead", () => {
  const dead = autoDowned => ({ id: DEAD_ID, statuses: new Set(["dead"]), getFlag: (s, k) => (s === "dnd5e" && k === "autoDowned" ? autoDowned : undefined) });
  const a = (hp, eff) => ({ type: "npc", system: { attributes: { hp: { value: hp, max: 10 } } }, effects: [eff] });
  assert.equal(needsDeadClear(a(5, dead(true)), { autoApply: "none" }), true);
  assert.equal(needsDeadClear(a(5, dead(true)), { autoApply: "npcs" }), false, "dnd5e removes its own");
  assert.equal(needsDeadClear(a(5, dead(undefined)), { autoApply: "none" }), false, "a GM's Dead is not ours");
  assert.equal(needsDeadClear(a(0, dead(true)), { autoApply: "none" }), false, "still at 0");
  assert.equal(DEADMARK_MS, 1000, "after dnd5e's write from a remote client (two round trips) and the corpse sync's 150 ms");
});

/* ── the feature ──────────────────────────────────────────────────────────── */

test("ready sweep: a 0-HP combatant from before ready is marked", async () => {
  const n = creates.length;
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.deepEqual(since(n).map(c => c.on), ["Stale"]);
  assert.equal(stale.statuses.has("dead"), true);
});

test("active GM: a noLoot NPC to 0 in a combat nobody views gets exactly one dnd5e-shaped Dead after DEADMARK_MS", async () => {
  const gob = npc();
  combat("combatA000000001", [gob]);
  const n = creates.length;
  hpTo(gob, 0);
  mock.timers.tick(DEADMARK_MS - 1);
  await flush();
  assert.equal(since(n).length, 0, "nothing before DEADMARK_MS (dnd5e and the corpse sync go first)");
  mock.timers.tick(1);
  await flush();
  assert.deepEqual(since(n), [{ on: gob.name, id: DEAD_ID, flags: { dnd5e: { autoDowned: true }, core: { overlay: true } }, keepId: true }]);
  mock.timers.tick(2000);
  await flush();
  assert.equal(since(n).length, 1, "one create");
});

test("a non-GM client schedules nothing", async () => {
  const gob = npc();
  combat("combatB000000001", [gob]);
  const n = creates.length;
  F.become({ userId: PLAYER });
  try {
    hpTo(gob, 0);
    mock.timers.tick(DEADMARK_MS);
    await flush();
  } finally {
    F.become({ userId: GM });
  }
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.equal(since(n).length, 0);
});

test("Dead already there at 100 ms (dnd5e on the viewing client): no create", async () => {
  const gob = npc();
  combat("combatC000000001", [gob]);
  const n = creates.length;
  hpTo(gob, 0);
  mock.timers.tick(100);
  gob.effects.set(DEAD_ID, { id: DEAD_ID, statuses: new Set(["dead"]) });
  gob.statuses.add("dead");
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.equal(since(n).length, 0);
});

test("three hp updates inside 100 ms: one create", async () => {
  const gob = npc({ hp: 9 });
  combat("combatD000000001", [gob]);
  const n = creates.length;
  hpTo(gob, 4);
  mock.timers.tick(40);
  hpTo(gob, 1);
  mock.timers.tick(40);
  hpTo(gob, 0);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.equal(since(n).length, 1);
});

test("not a combatant anywhere: not marked; added to a combat at 0 HP (createCombatant): marked", async () => {
  const gob = npc({ hp: 5 });
  const n = creates.length;
  hpTo(gob, 0);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.equal(since(n).length, 0, "out of combat stays unmarked, as dnd5e");
  const fight = combat("combatE000000001", []);
  Hooks.callAll("createCombatant", fight.add(gob), {}, game.user.id);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.deepEqual(since(n).map(c => c.on), [gob.name]);
});

test("Important, a PC, a prop with hp.max 0: never marked; unticking Important on the 0-HP NPC marks it", async () => {
  const boss = npc({ important: true });
  const pc = npc({ type: "character" });
  const prop = npc({ max: 0 });
  combat("combatF000000001", [boss, pc, prop]);
  const n = creates.length;
  for (const a of [boss, pc, prop]) hpTo(a, 0);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.equal(since(n).length, 0);
  boss.system.traits.important = false;
  Hooks.callAll("updateActor", boss, { system: { traits: { important: false } } }, {}, game.user.id);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.deepEqual(since(n).map(c => c.on), [boss.name]);
});

test("an unlinked token's synthetic actor (its delta) is resolved by uuid and marked on itself", async () => {
  const gob = npc();
  gob.isToken = true;
  const scene = addScene(F, { id: "sceneDeadmark001", tokens: [{ id: "tokDeadmark00001", name: gob.name, actorId: gob.id, actorLink: false, actor: gob }] });
  const tok = scene.tokens.get("tokDeadmark00001");
  Object.defineProperty(gob, "token", { value: tok, enumerable: false });
  Object.defineProperty(gob, "parent", { value: tok, enumerable: false, writable: true });
  F.game.actors.delete(gob.id);                     // only the token's synthetic actor exists
  assert.equal(gob.uuid, `Scene.sceneDeadmark001.Token.tokDeadmark00001.Actor.${gob.id}`);
  combat("combatSyn0000001", [gob]);
  const n = creates.length;
  hpTo(gob, 0);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.deepEqual(since(n).map(c => c.on), [gob.name]);
  assert.equal(gob.statuses.has("dead"), true);
});

test("a linked actor in two combats gets one mark", async () => {
  const gob = npc();
  combat("combatG000000001", [gob]);
  combat("combatG000000002", [gob]);
  const n = creates.length;
  hpTo(gob, 0);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.equal(since(n).length, 1);
});

test("Auto-Apply Downed 'none': nothing marked; a healed NPC's leftover autoDowned Dead is removed", async () => {
  globalThis.dnd5e.settings.autoApplyDowned = "none";
  try {
    const gob = npc();
    combat("combatH000000001", [gob]);
    const n = creates.length;
    hpTo(gob, 0);
    mock.timers.tick(DEADMARK_MS);
    await flush();
    assert.equal(since(n).length, 0, "the GM switched the automation off");
    gob.effects.set(DEAD_ID, { id: DEAD_ID, statuses: new Set(["dead"]), getFlag: (s, k) => (s === "dnd5e" && k === "autoDowned") || undefined });
    gob.statuses.add("dead");
    hpTo(gob, 6);
    mock.timers.tick(DEADMARK_MS);
    await flush();
    assert.deepEqual(F.calls.filter(c => c.op === "deleteEmbeddedDocuments" && c.on === gob.name).map(c => c.ids), [[DEAD_ID]]);
  } finally {
    globalThis.dnd5e.settings.autoApplyDowned = "npcs";
  }
});

test("under 'npcs' a heal is dnd5e's: deadmark deletes nothing", async () => {
  const gob = npc();
  combat("combatI000000001", [gob]);
  hpTo(gob, 0);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.equal(gob.statuses.has("dead"), true);
  hpTo(gob, 6);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.equal(F.calls.filter(c => c.op === "deleteEmbeddedDocuments" && c.on === gob.name).length, 0);
});

test("a create that loses the race ('already exists'): no throw, no warn, one debug line", async () => {
  const gob = npc();
  combat("combatJ000000001", [gob]);
  createImpl = async () => { throw new Error(`The _id [${DEAD_ID}] already exists within the ActiveEffect collection`); };
  const warn = mock.method(console, "warn", () => {});
  const debug = mock.method(console, "debug", () => {});
  try {
    hpTo(gob, 0);
    mock.timers.tick(DEADMARK_MS);
    await flush();
    assert.equal(warn.mock.callCount(), 0);
    assert.equal(debug.mock.calls.filter(c => String(c.arguments[0]).startsWith(`${MOD} | deadmark:`)).length, 1);
  } finally {
    createImpl = null;
    warn.mock.restore();
    debug.mock.restore();
  }
});

test("any other failure is one prefixed warning", async () => {
  const gob = npc();
  combat("combatK000000001", [gob]);
  createImpl = async () => { throw new Error("permission denied"); };
  const warn = mock.method(console, "warn", () => {});
  try {
    hpTo(gob, 0);
    mock.timers.tick(DEADMARK_MS);
    await flush();
    assert.equal(warn.mock.callCount(), 1);
    assert.match(String(warn.mock.calls[0].arguments[0]), /^pentaryn-dropbin \| deadmark: could not update Dead on /);
  } finally {
    createImpl = null;
    warn.mock.restore();
  }
});

test("the actor is gone when the timer fires (a summon riders removed): nothing", async () => {
  const gob = npc();
  combat("combatL000000001", [gob]);
  const n = creates.length;
  hpTo(gob, 0);
  mock.timers.tick(100);
  F.game.actors.delete(gob.id);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.equal(since(n).length, 0);
});

test("the GM's own hp write on an NPC in the combat it views is dnd5e's: no deadmark create (0.4.2)", async () => {
  const gob = npc();
  combat("combatN000000001", [gob]);
  gob.inCombat = true;                             // core's Actor#inCombat: a combatant of game.combat
  const n = creates.length;
  hpTo(gob, 0);                                    // userId === game.userId
  mock.timers.tick(DEADMARK_MS * 3);
  await flush();
  assert.equal(since(n).length, 0, "dnd5e's updateDowned writes it on this client; a second create would toast");
});

test("the GM's own hp write on an NPC in a combat it does not view: marked", async () => {
  const gob = npc();
  combat("combatN000000002", [gob]);
  gob.inCombat = false;
  const n = creates.length;
  hpTo(gob, 0);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.deepEqual(since(n).map(c => c.on), [gob.name]);
});

test("another user's hp write on an NPC in a combat this GM views: marked (dnd5e writes on their client, if at all)", async () => {
  const gob = npc();
  combat("combatN000000003", [gob]);
  gob.inCombat = true;
  const n = creates.length;
  gob.system.attributes.hp.value = 0;
  Hooks.callAll("updateActor", gob, { system: { attributes: { hp: { value: 0 } } } }, {}, PLAYER);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.deepEqual(since(n).map(c => c.on), [gob.name]);
});

test("dnd5eWritesHere: own hp write while in the viewed combat only", async () => {
  const { dnd5eWritesHere } = await import("../deadmark.mjs");
  const hp = { system: { attributes: { hp: { value: 0 } } } };
  const imp = { system: { traits: { important: false } } };
  assert.equal(dnd5eWritesHere({ inCombat: true }, hp, "me", "me"), true);
  assert.equal(dnd5eWritesHere({ inCombat: false }, hp, "me", "me"), false, "not viewing its combat");
  assert.equal(dnd5eWritesHere({ inCombat: true }, hp, "them", "me"), false, "another client's write");
  assert.equal(dnd5eWritesHere({ inCombat: true }, imp, "me", "me"), false, "an Important toggle: dnd5e does not run updateDowned");
  assert.equal(dnd5eWritesHere(null, hp, "me", "me"), false);
});

test("uninstall() cancels a pending mark", async () => {
  const { uninstall } = await import("../deadmark.mjs");
  const gob = npc();
  combat("combatM000000001", [gob]);
  const n = creates.length;
  hpTo(gob, 0);
  uninstall();
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.equal(since(n).length, 0);
});

/* ── 0.4.3 [declared] (PR 9 review) ─────────────────────────────────────── */

// Finding 1: under 'none' dnd5e's updateDowned returns at once, so the GM's own heal of an NPC in the
// combat its tab views is deadmark's to clear; 0.4.2 skipped it as "dnd5e's" and the Dead stayed.
test("Auto-Apply Downed 'none': the GM's own heal on an NPC in the combat it views clears the leftover autoDowned Dead", async () => {
  const { dnd5eWritesHere } = await import("../deadmark.mjs");
  const hp = { system: { attributes: { hp: { value: 6 } } } };
  assert.equal(dnd5eWritesHere({ inCombat: true }, hp, "me", "me", "none"), false, "dnd5e writes nothing under none");
  assert.equal(dnd5eWritesHere({ inCombat: true }, hp, "me", "me", "deadOnly"), true);
  globalThis.dnd5e.settings.autoApplyDowned = "none";
  try {
    const gob = npc();
    combat("combatP000000001", [gob]);
    gob.inCombat = true;                           // the combat this GM's tab views
    gob.effects.set(DEAD_ID, { id: DEAD_ID, statuses: new Set(["dead"]), getFlag: (s, k) => (s === "dnd5e" && k === "autoDowned") || undefined });
    gob.statuses.add("dead");
    hpTo(gob, 6);                                  // userId === game.userId
    mock.timers.tick(DEADMARK_MS);
    await flush();
    assert.deepEqual(F.calls.filter(c => c.op === "deleteEmbeddedDocuments" && c.on === gob.name).map(c => c.ids), [[DEAD_ID]]);
  } finally {
    globalThis.dnd5e.settings.autoApplyDowned = "npcs";
  }
});

// Finding 3: core's getCombatantsByActor matches a world actor by actorId, also through its UNLINKED
// tokens' combatants; a Dead put on the sidebar actor rides into every later token.
test("inAnyCombat: a world actor counts only through a linked (or tokenless) combatant, not its unlinked tokens'", () => {
  const base = { id: "actorBase0000001" };
  const synthetic = { id: "actorBase0000001", isToken: true, token: { id: "tokUnl0000000001" } };
  const mk = rows => ({ getCombatantsByActor: a => rows.filter(r => (a.isToken ? r.tokenId === a.token.id : r.actorId === a.id)) });
  const unlinked = { actorId: base.id, tokenId: "tokUnl0000000001", token: { actorLink: false } };
  assert.equal(inAnyCombat(base, [mk([unlinked])]), false, "only its unlinked tokens fight");
  assert.equal(inAnyCombat(synthetic, [mk([unlinked])]), true, "the token's own actor does");
  assert.equal(inAnyCombat(base, [mk([{ actorId: base.id, tokenId: "tokLnk0000000001", token: { actorLink: true } }])]), true, "linked");
  assert.equal(inAnyCombat(base, [mk([{ actorId: base.id, tokenId: null, token: null }])]), true, "tokenless combatant: core's Combatant#actor is the world actor");
  assert.equal(inAnyCombat(base, [mk([unlinked, { actorId: base.id, tokenId: "tokLnk0000000002", token: { actorLink: true } }])]), true);
});

test("a world actor at 0 HP whose unlinked tokens are combatants is not marked", async () => {
  const base = npc({ name: "Goblin base" });
  const fight = combat("combatQ000000001", []);
  fight.combatants.set("combatQ000000001C0", { id: "combatQ000000001C0", actorId: base.id, tokenId: "tokUnlQ000000001", token: { actorLink: false }, actor: null });
  const n = creates.length;
  hpTo(base, 0);
  mock.timers.tick(DEADMARK_MS);
  await flush();
  assert.equal(since(n).length, 0, "the sidebar actor is not the fighting goblin");
});

/* ── 0.4.4 [declared] (PR 9 review round 2) ──────────────────────────────── */

// Item 2: every tab of the active GM account runs deadmark (0.4.3's Web Locks election is gone).
// Before the create each tab waits its own random 0-600 ms and re-reads the actor: the later tab sees
// the first one's Dead and creates nothing (a second create of the static id is refused, red toast).
test("jitter then re-read: a second tab that sees the first tab's Dead after its draw creates nothing", async () => {
  const keep = Math.random;
  Math.random = () => 0.5;                         // this tab draws 300 ms
  try {
    const gob = npc();
    combat("combatR000000001", [gob]);
    const n = creates.length;
    Hooks.callAll("updateActor", gob, { system: { attributes: { hp: { value: 0 } } } }, {}, PLAYER);
    mock.timers.tick(DEADMARK_MS);
    await flush();
    assert.equal(since(n).length, 0, "still in this tab's draw");
    // The first tab's create lands here meanwhile.
    gob.effects.set(DEAD_ID, { id: DEAD_ID, statuses: new Set(["dead"]), getFlag: (s, k) => (s === "dnd5e" && k === "autoDowned") || undefined });
    gob.statuses.add("dead");
    mock.timers.tick(300);
    await flush();
    assert.equal(since(n).length, 0, "re-read found Dead: no second create");
  } finally { Math.random = keep; }
});

test("jitter then re-read: with nobody else's Dead, the tab creates after its draw", async () => {
  const keep = Math.random;
  Math.random = () => 0.999;                       // the longest draw, 599 ms
  try {
    const gob = npc();
    combat("combatR000000002", [gob]);
    const n = creates.length;
    Hooks.callAll("updateActor", gob, { system: { attributes: { hp: { value: 0 } } } }, {}, PLAYER);
    mock.timers.tick(DEADMARK_MS);
    await flush();
    mock.timers.tick(598);
    await flush();
    assert.equal(since(n).length, 0);
    mock.timers.tick(1);
    await flush();
    assert.deepEqual(since(n).map(c => c.on), [gob.name]);
  } finally { Math.random = keep; }
});

// Item 4: a world actor's combatant whose token cannot be found (deleted, its scene gone) but that
// carries a tokenId says nothing about which actor fought: it does not count. No tokenId at all does.
test("inAnyCombat: a world actor's combatant with a tokenId but no findable token does not count", () => {
  const base = { id: "actorBase0000002" };
  const mk = rows => ({ getCombatantsByActor: a => rows.filter(r => r.actorId === a.id) });
  assert.equal(inAnyCombat(base, [mk([{ actorId: base.id, tokenId: "tokGone000000001", token: null }])]), false, "token gone");
  assert.equal(inAnyCombat(base, [mk([{ actorId: base.id, tokenId: "tokGone000000002" }])]), false, "token undefined");
  assert.equal(inAnyCombat(base, [mk([{ actorId: base.id, tokenId: null, token: null }])]), true, "no tokenId: the world actor");
  assert.equal(inAnyCombat(base, [mk([{ actorId: base.id }])]), true, "no tokenId field");
});

/* ── 0.4.5 [declared] (PR 9 review round 3) ──────────────────────────────── */

// Finding 2: after the jitter deadmark re-read the actor but checked only for someone else's Dead. A
// creature healed during the draw got an autoDowned Dead that dnd5e never clears (no hp change follows).
test("jitter then re-read: an NPC healed during this tab's draw is not marked", async () => {
  const keep = Math.random;
  Math.random = () => 0.5;                         // this tab draws 300 ms
  try {
    const gob = npc();
    combat("combatS000000001", [gob]);
    const n = creates.length;
    Hooks.callAll("updateActor", gob, { system: { attributes: { hp: { value: 0 } } } }, {}, PLAYER);
    mock.timers.tick(DEADMARK_MS);
    await flush();
    gob.system.attributes.hp.value = 5;            // healed meanwhile (its own timer is still 1 s away)
    mock.timers.tick(300);
    await flush();
    assert.equal(since(n).length, 0, "the re-read actor no longer needs Dead");
  } finally { Math.random = keep; }
});
