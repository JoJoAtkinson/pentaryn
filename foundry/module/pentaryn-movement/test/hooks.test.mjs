// The hook manifest (guide S1): what movement registers, in order, pinned in golden/hooks.json. Also the
// setup path where none of the wrapped methods exists: the warn texts.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { pinJSON } from "./kit/harness.mjs";
import { movementWorld } from "./fixtures/world.mjs";

mock.timers.enable({ apis: ["setTimeout"] });

const F = await movementWorld({ patchable: false });
await import("../movement.mjs");
const atLoad = F.hooks.slice();

test("the hooks this module registers equal golden/hooks.json, in order", () => {
  pinJSON("hooks", atLoad, import.meta.url);
});

test("setup with none of the methods: a warning each; status().patched both false", () => {
  const warns = [];
  const saved = console.warn;
  console.warn = (...a) => warns.push(a.map(String).join(" "));
  try {
    F.fire("init");
    F.fire("setup");
  } finally {
    console.warn = saved;
  }
  assert.deepEqual(warns, [
    "pentaryn-movement | no Token#_getDragConstrainOptions; ghost drag disabled",
    "pentaryn-movement | no TokenLayer#_prepareKeyboardMovementUpdates; ghost arrow keys disabled",
    "pentaryn-movement | Token#_onUpdate (a walk is drawn by the clock) not found; not patched",
    "pentaryn-movement | Token#_updateDragDestination (a drag outside a fight is not snapped) not found; not patched",
    "pentaryn-movement | Token#_addDragWaypoint (a drag outside a fight is not snapped) not found; not patched",
    "pentaryn-movement | Token#_getShiftedPosition (a step by the keys keeps its place in the square) not found; not patched",
    "pentaryn-movement | Token#_pasteObject (a pasted token is not snapped) not found; not patched",
    "pentaryn-movement | Token._getDropActorPosition (a token from the sidebar is not snapped) not found; not patched",
    "pentaryn-movement | Region#teleportTokens (a teleport outside a fight is not snapped) not found; not patched",
    "pentaryn-movement | Token#_canDragLeftStart (who follows is not dragged along) not found; not patched",
    "pentaryn-movement | Token#findMovementPath (one dragged token goes round the walls) not found; not patched",
    "pentaryn-movement | Token#_prepareDragLeftDropUpdates (a way that is no longer open is not walked) not found; not patched",
    "pentaryn-movement | no Token#_onClickRight; a right-click on a token selects it, as ever",
  ]);
  F.fire("ready");
  mock.timers.tick(0);
  assert.deepEqual(game.pentaryn.movement.status().patched, { drag: false, keyboard: false });
});
