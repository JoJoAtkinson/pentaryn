// Glue: install the Foundry stub, load the entry exactly as Foundry would, fire the lifecycle,
// and pin EFFECTS (hooks registered, calls made, console text) — not return values.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundry } from "./kit/foundry-stub.mjs";
import { IDS, pinHeroes, world } from "./fixtures/world.mjs";
import { HOOKS, MODULE, NS } from "../stash-core.mjs";
import { SETTLE_MS } from "../watch.mjs";

const F = await installFoundry(world(MODULE));
pinHeroes();
/** Bram's token, and a wall on the map the party stands on. */
const token = { id: "t", actorId: IDS.bram, flags: {} };
const wall = { parent: { id: IDS.scene } };
const consoleLines = [];
for (const level of ["warn", "error"]) console[level] = (...args) => consoleLines.push([level, String(args[0])]);

await import("../stash.mjs");
F.fire("init");
F.fire("setup");
F.fire("ready");
const api = game.modules.get(MODULE).api;

/** Every `changed` event fired while `fn` runs and the timers are moved on by `ms`. */
function changes(t, fn, ms = SETTLE_MS) {
  const seen = [];
  const id = Hooks.on(HOOKS.changed.name, change => seen.push(change.kinds));
  fn();
  t.mock.timers.tick(ms);
  Hooks.off(HOOKS.changed.name, id);
  return seen;
}

test("foundry.utils is Foundry's own common/ code", () => {
  console.log(`# foundry ${F.foundryBuild ?? "unknown"} · utils from ${F.utilsSource}`);
  if (process.env.PENTARYN_TEST_SHIMS !== "1") {
    assert.equal(F.utilsSource, "foundry", "set FOUNDRY_APP_ROOT to the app's resources/app, or PENTARYN_TEST_SHIMS=1");
  }
});

test("published at ready: module.api is canonical, game.pentaryn alias, both ready hooks, a quiet console", () => {
  assert.ok(api, "module.api not set");
  assert.equal(game.pentaryn[NS], api);
  assert.equal(api.contract, `${MODULE}/api@1`);
  assert.ok(Object.isFrozen(api));
  const emitted = F.calls.filter(c => c.op === "Hooks.callAll").map(c => c.name);
  assert.ok(emitted.includes(`${MODULE}.ready`) && emitted.includes("pentaryn.ready"));
  assert.deepEqual(game.pentaryn.namespaces(), [NS]);
  assert.deepEqual(consoleLines, []);
});

test("a burst of changes is one event, naming its kinds; a steady walk does not hold it off", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const item = game.actors.get(IDS.bram).items[0];
  assert.deepEqual(changes(t, () => {
    F.fire("updateToken", token,{ x: 1 });
    F.fire("updateItem", item, {});
    F.fire("updateToken", token,{ x: 2 });
  }), [["items", "reach"]]);
  const walk = changes(t, () => {
    for (let i = 0; i < 10; i++) {
      F.fire("updateToken", token,{ x: i });
      t.mock.timers.tick(SETTLE_MS / 2);
    }
  });
  assert.ok(walk.length >= 4, `${walk.length} events during ten steps`);
});

test("doors, pins, logins and fights are changes; a world item is not", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const table = [["updateWall", [wall, { ds: 1 }], ["reach"]], ["updateUser", [{}, { _id: "x", role: 2 }], ["party"]], ["deleteUser", [{ id: "gone" }], ["party"]], ["userConnected", [{}, false], ["party"]], ["updateCombat", [{}, {}], ["combat"]], ["updateActor", [game.actors.get(IDS.sol), {}], ["load"]],
    ["deleteToken", [token], ["reach"]], ["deleteActor", [{ id: "gone" }], ["party"]],
    ["updateSetting", [{ key: "pentaryn-pins.pinning" }, {}], ["party"]], ["createSetting", [{ key: `${MODULE}.newDays` }], ["party"]], ["updateSetting", [{ key: `${MODULE}.history` }, {}], ["history"]]];
  for (const [hook, args, kinds] of table) assert.deepEqual(changes(t, () => F.fire(hook, ...args)), [kinds], hook);
  assert.deepEqual(changes(t, () => F.fire("createItem", { parent: null }, {})), []);
  assert.deepEqual(changes(t, () => F.fire("updateUser", {}, { _id: "x", _stats: {}, flags: { [MODULE]: { intents: {} } } })), [], "a move's own record is no news");
  assert.deepEqual(changes(t, () => F.fire("updateUser", {}, { _id: "x", _stats: {}, flags: { "pentaryn-resume": { view: { x: 1 } } } })), [], "nor is where somebody's map stands");
  assert.deepEqual(changes(t, () => F.fire("updateUser", {}, { _id: "x", flags: { "pentaryn-pins": { actor: "y" } } })), [["party"]]);
  assert.deepEqual(changes(t, () => F.fire("updateSetting", { key: "core.time" }, {})), [], "nor is anybody else's setting");
});

test("an effect on a character of the party or on a thing of theirs is a change of load; on a goblin it is not", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const hero = game.actors.get(IDS.bram), goblin = { documentName: "Actor", id: "goblin0000000000", flags: {} };
  for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
    const on = parent => changes(t, () => F.fire(hook, { documentName: "ActiveEffect", parent }, {}));
    assert.deepEqual([on(hero), on(hero.items[0]), on(goblin), on({ documentName: "Item", parent: goblin }), on({ documentName: "Item", parent: null })], [[["load"]], [["load"]], [], [], []], hook);
  }
});

test("what happens to anybody outside the party is no news: a goblin hit, a guard walking, a chest filled, a door on another map", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const goblin = { documentName: "Actor", id: "goblin0000000000", flags: {} };
  assert.deepEqual(changes(t, () => {
    F.fire("updateActor", goblin, { system: {} });
    F.fire("updateToken", { id: "g", actorId: goblin.id, flags: {} }, { x: 1 });
    F.fire("createItem", { parent: goblin }, {});
    F.fire("updateWall", { parent: { id: IDS.other } }, { ds: 1 });
  }), []);
  const bear = { id: "b", actorId: "bear000000000000", flags: { dnd5e: { originalActor: IDS.sol } } };
  assert.deepEqual(changes(t, () => { F.fire("updateActor", goblin, {}); F.fire("updateToken", bear, { x: 1 }); }), [["reach"]], "a wild-shaped hero is one of them");
});

test("a shop's goods and prices are a change of the market; a chest's are not", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const shop = { documentName: "Actor", id: "shop000000000000", flags: {} }, chest = { ...shop, id: "chest00000000000" };
  game.itempiles = { API: { isItemPileMerchant: actor => actor === shop } };
  assert.deepEqual(changes(t, () => { F.fire("createItem", { parent: shop }, {}); F.fire("deleteItem", { parent: shop }, {}); }), [["market"]], "a restock is one event");
  assert.deepEqual(changes(t, () => F.fire("updateActor", shop, {})), [["market"]]);
  assert.deepEqual(changes(t, () => F.fire("updateItem", { parent: chest }, {})), []);
  delete game.itempiles;
});

test("a buy marked as taken back, or its chat line deleted, is a change of the market; any other chat line is not", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const receipt = { flags: { [MODULE]: { buy: { v: 1, undone: true } } } };
  assert.deepEqual(changes(t, () => F.fire("updateChatMessage", receipt, {})), [["market"]]);
  assert.deepEqual(changes(t, () => F.fire("deleteChatMessage", receipt, {})), [["market"]]);
  assert.deepEqual(changes(t, () => { F.fire("updateChatMessage", { flags: {} }, {}); F.fire("deleteChatMessage", { flags: {} }, {}); }), []);
});

test("the module writes nothing by itself", () => {
  assert.deepEqual(F.calls.filter(c => ["update", "delete", "settings.set", "query", "socket.emit"].includes(c.op)), []);
});

test("describe() has the use-doc §5.1a key set every namespace shares (small and full alike)", () => {
  assert.deepEqual(Object.keys(api.describe()), [
    "module", "namespace", "version", "contract", "flagScope", "kit", "published",
    "methods", "queries", "settings", "events", "hooks", "patches", "flags", "errors",
  ]);
  assert.deepEqual(Object.keys(game.pentaryn.describe().namespaces), [NS]);
  assert.ok(Array.isArray(game.pentaryn.describe().namespaces[NS].methods));
});

test("the key is Alt+S, for everyone", () => {
  assert.deepEqual(F.calls.filter(c => c.op === "keybindings.register").map(c => c.id), [`${MODULE}.open`]);
  const { editable, restricted } = game.keybindings.actions.get(`${MODULE}.open`);
  assert.deepEqual([editable, restricted], [[{ key: "KeyS", modifiers: ["Alt"] }], false]);
});

// Keep this test LAST: it replaces the published API.
// A hot patch re-runs the WIRING only: the entry's static imports are the instances already loaded,
// so this proves re-registration and republish of the same code — never that edited code is picked up.
test("hot patch: uninstall(), re-import the entry, and the wiring runs again", async t => {
  const old = game.modules.get(MODULE).api;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  assert.deepEqual(changes(t, () => { F.fire("updateWall", wall, {}); old.uninstall(); }), [], "a waiting event dies with the module");
  assert.equal(F.listeners("updateActor"), 0);
  t.mock.timers.reset();
  const binds = F.calls.filter(c => c.op === "keybindings.register").length;
  consoleLines.length = 0;
  await import(`../stash.mjs?hot=${Date.now()}`);
  assert.deepEqual(consoleLines, [], "the re-run init must not throw (settings/keybindings already registered are skipped)");
  assert.equal(F.calls.filter(c => c.op === "keybindings.register").length, binds);
  const fresh = game.modules.get(MODULE).api;
  assert.notEqual(fresh, old);
  assert.equal(game.pentaryn[NS], fresh);
  assert.equal(F.listeners("updateActor"), 1);
});
