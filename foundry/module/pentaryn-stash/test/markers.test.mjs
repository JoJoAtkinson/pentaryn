// D&D Beyond markers (plan 4): one fixture, shared with pentaryn-importer's side of the contract.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inventoryIds, itemOf, markerFor, markerList, planMarkers } from "../stash-core.mjs";
import { readJSON } from "./kit/harness.mjs";
import { NOW, cut } from "./fixtures/party.mjs";

const { flag, rows } = readJSON(new URL("./fixtures/markers.json", import.meta.url));

test("planMarkers: which copies go, which markers go, and when neither may", () => {
  for (const row of rows) {
    const out = planMarkers(flag, row.items.map(i => itemOf(i)), row.inventory);
    assert.deepEqual(out.remove.map(r => r.item), row.remove, row.label);
    assert.deepEqual(out.clear.map(c => [c.marker, c.why]), row.clear, row.label);
  }
});

test("the marker an item leaves is the flag's exact shape", () => {
  const rope = cut("Rope", { type: "consumable", ddb: { id: 983, definitionId: 12 } });
  assert.deepEqual(markerFor(rope, NOW), { ...flag["983"], item: rope.id });
  assert.equal(markerFor(cut("Found Gem", {}), NOW), null, "never on D&D Beyond");
  assert.equal(markerFor(cut("Fist", { type: "weapon", ddb: { id: 1, action: true } }), NOW), null);
  const secret = cut("Real Name", { type: "equipment", identified: false, unidentified: { name: "Odd Ring" }, ddb: { id: 4 } });
  assert.equal(markerFor(secret, NOW).name, "Odd Ring");
});

test("a malformed flag is skipped, not guessed at", () => {
  assert.deepEqual(markerList(undefined), []);
  assert.deepEqual(markerList({ 1: null, 2: { id: "3" }, 4: "x", 5: { id: 5 } }).map(m => m.id), ["5"]);
});

test("inventoryIds: rows and custom items of the sync's character, null when it is not there", () => {
  const sync = (inventory, customItems) => ({ source: { ddb: { character: { inventory, customItems } } } });
  assert.deepEqual(inventoryIds(sync([{ id: 1 }, { id: 2 }], [{ id: 77 }])), ["1", "2", "77"]);
  assert.deepEqual(inventoryIds(sync([], null)), []);
  for (const broken of [undefined, null, {}, sync(undefined, []), { source: { ddb: {} } }]) assert.equal(inventoryIds(broken), null);
});
