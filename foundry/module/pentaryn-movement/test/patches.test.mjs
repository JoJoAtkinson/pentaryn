// Patch records (guide S2, finding -17): every patch movement applies goes through the kit, names
// its adjustments row and keeps the `__pentarynMovement` marker; the layer sort keeps one record
// however many times the canvas is drawn.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { movementWorld } from "./fixtures/world.mjs";
import { patches } from "../lib/patch.mjs";

mock.timers.enable({ apis: ["setTimeout"] });

const F = await movementWorld();
await import("../movement.mjs");
F.fire("init");
F.fire("setup");

const ROWS = {
  "Token#_getDragConstrainOptions": ["movement-drag-constrain-ghost", "__pentarynMovement"],
  "TokenLayer#_prepareKeyboardMovementUpdates": ["movement-keyboard-constrain-ghost", "__pentarynMovement"],
  "Token#_onUpdate (a walk is drawn by the clock)": ["movement-walk-picture", "__pentarynMovementWalk"],
  "Token#_updateDragDestination (a drag outside a fight is not snapped)": ["movement-no-grid", "__pentarynMovementGrid_updateDragDestination"],
  "Token#_addDragWaypoint (a drag outside a fight is not snapped)": ["movement-no-grid", "__pentarynMovementGrid_addDragWaypoint"],
  "Token#_getShiftedPosition (a step by the keys keeps its place in the square)": ["movement-no-grid", "__pentarynMovementGrid_getShiftedPosition"],
  "Token#_pasteObject (a pasted token is not snapped)": ["movement-no-grid", "__pentarynMovementGrid_pasteObject"],
  "Token._getDropActorPosition (a token from the sidebar is not snapped)": ["movement-no-grid", "__pentarynMovementGrid_getDropActorPosition"],
  "Region#teleportTokens (a teleport outside a fight is not snapped)": ["movement-no-grid", "__pentarynMovementGridteleportTokens"],
  "Token#_canDragLeftStart (who follows is not dragged along)": ["movement-drag-linked", "__pentarynMovementLinked"],
  "Token#findMovementPath (one dragged token goes round the walls)": ["movement-drag-path", "__pentarynMovementPath"],
  "Token#_prepareDragLeftDropUpdates (a way that is no longer open is not walked)": ["movement-drag-path", "__pentarynMovementDrop"],
  "Token#_onClickRight": ["movement-right-click-keeps-selection", "__pentarynMovementKeeps"],
  "TokenLayer.objects#sortChildren": ["movement-layer-sort-owned", "__pentarynMovement"],
};

test("setup records the thirteen wraps, each with its adjustments row and the marker", () => {
  const mine = patches().filter(p => p.moduleId === "pentaryn-movement");
  assert.deepEqual(mine.map(p => [p.label, p.adjustments, p.marker, p.via]), Object.entries(ROWS).slice(0, 13).map(([label, row]) => [label, ...row, "direct"]));
});

test("a second setup does not wrap again (marker)", () => {
  const drag = CONFIG.Token.objectClass.prototype._getDragConstrainOptions;
  F.fire("setup");                                  // once-listener already consumed: nothing runs
  assert.equal(CONFIG.Token.objectClass.prototype._getDragConstrainOptions, drag);
  assert.equal(patches().length, 13);
});

test("the layer sort is recorded once per live container; a new draw drops the old record", () => {
  const a = { objects: { sortDirty: false, children: [] } };
  const b = { objects: { sortDirty: false, children: [] } };
  F.fire("drawTokenLayer", a);
  assert.equal(patches().length, 14);
  F.fire("drawTokenLayer", a);
  assert.equal(patches().length, 14, "same container: no second record");
  F.fire("drawTokenLayer", b);
  assert.equal(patches().length, 14, "new container: the old record is dropped");
  assert.equal(b.objects.sortChildren.__pentarynMovement, true);
  assert.equal(Object.hasOwn(a.objects, "sortChildren"), false, "the dead container is restored");
  for (const p of patches()) {
    assert.deepEqual([p.adjustments, p.marker], ROWS[p.label], p.label);
  }
});

test("a sort someone else put over ours is replaced on the next draw (as before)", () => {
  const c = { objects: { sortDirty: false, children: [] } };
  F.fire("drawTokenLayer", c);
  const other = () => "other";
  c.objects.sortChildren = other;
  F.fire("drawTokenLayer", c);
  assert.equal(c.objects.sortChildren.__pentarynMovement, true);
  assert.equal(patches().length, 14);
});
