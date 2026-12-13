// 0.4.3 [declared] (PR 9 review, finding 2; W2-D1): `users.activeGM.isSelf` is true in every tab of
// the active GM's account, so two tabs both created dnd5e's static-id Dead for one kill and the server
// refused one: a red error toast on the losing tab. A Web Locks runner lock (tabs-adapter.mjs) elects
// one tab per browser; the others wait in line and take over, with a sweep, when the runner closes.
// The "other tab" here is a second holder of the same lock in this process (Node has navigator.locks).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { dropbinWorld, makeActor } from "./fixtures/world.mjs";
import { StubCollection } from "./kit/foundry-stub.mjs";

mock.timers.enable({ apis: ["setTimeout"] });

const DEAD_ID = "dnd5edead0000000";
const F = await dropbinWorld();
globalThis.dnd5e = { settings: { autoApplyDowned: "npcs" } };
const creates = [];
globalThis.ActiveEffect = { implementation: {
  fromStatusEffect: async id => ({ id: DEAD_ID, statuses: new Set([id]), flags: {}, updateSource() {} }),
  create: async (effect, { parent }) => { creates.push(parent.name); parent.effects.set(effect.id, effect); parent.statuses.add("dead"); return effect; },
} };

const { lockName, claimTab, releaseTab, isRunnerTab, tabState } = await import("../tabs-adapter.mjs");

test("lockName: one lock per world and user", () => {
  assert.equal(lockName("w", "u"), "pentaryn-dropbin:runner:w:u");
  assert.notEqual(lockName("w", "u1"), lockName("w", "u2"));
});

test("claimTab without Web Locks (a plain-http origin): every tab runs, as before 0.4.3", () => {
  releaseTab();
  claimTab({ nav: {} });
  assert.equal(tabState(), "open");
  assert.equal(isRunnerTab(), true);
  releaseTab();
  assert.equal(tabState(), "none");
  assert.equal(isRunnerTab(), true, "never asked: as before");
});

const flush = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };

test("a second tab of the active GM waits in line and creates nothing; when the runner closes it takes over and sweeps", async () => {
  // the first tab already holds the runner lock
  let closeFirstTab;
  const held = new Promise(resolve => {
    navigator.locks.request(lockName(game.world.id, game.user.id), () => new Promise(r => { closeFirstTab = r; resolve(); }));
  });
  await held;

  // this tab loads: an NPC combatant in a fight nobody here views
  const gob = makeActor(F, { id: "actorTabs0000001", name: "Gob", type: "npc", flags: { "pentaryn-dropbin": { noLoot: true } },
    system: { traits: { important: false }, attributes: { hp: { value: 3, max: 10 } } } });
  Object.assign(gob, { statuses: new Set(), effects: new StubCollection() });
  const row = { id: "cT1", actorId: gob.id, tokenId: null, actor: gob };
  F.game.combats.set("combatTabs000001", { id: "combatTabs000001", combatants: new StubCollection([row]),
    getCombatantsByActor: a => (a?.id === gob.id ? [row] : []) });
  F.game.combat = null;

  await import("../dropbin.mjs");
  const quiet = async fn => { const k = { log: console.log, debug: console.debug }; console.log = console.debug = () => {}; try { await fn(); } finally { Object.assign(console, k); } };
  await quiet(async () => { F.fire("init"); await flush(); F.fire("ready"); await flush(); });
  assert.equal(tabState(), "waiting", "queued behind the first tab");
  assert.equal(isRunnerTab(), false);

  gob.system.attributes.hp.value = 0;
  Hooks.callAll("updateActor", gob, { system: { attributes: { hp: { value: 0 } } } }, {}, "player0000000001");
  mock.timers.tick(5000);
  await flush();
  assert.deepEqual(creates, [], "the runner tab writes it; a second create would be refused with a red toast");

  closeFirstTab();
  await flush();
  assert.equal(tabState(), "leader");
  mock.timers.tick(5000);
  await flush();
  assert.deepEqual(creates, ["Gob"], "the new runner's sweep marks what it missed, once");
  game.pentaryn.dropbin.uninstall?.();
});
