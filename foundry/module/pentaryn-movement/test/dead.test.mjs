// The dead are walked over (plan context/plans/dead-creatures-2026-12.md): dnd5e's two occupancy hooks, the corpse rank on
// the mesh and the layer sort, the re-sort on a death or a revival. The entry is loaded as Foundry loads it and driven
// through its hooks.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { GM, PLAYER, movementWorld, token } from "./fixtures/world.mjs";
import { CORPSE_RANK, RAISE, meshSort } from "../movement-core.mjs";

mock.timers.enable({ apis: ["setTimeout"] });

const MOD = "pentaryn-movement";
const F = await movementWorld();
await import("../movement.mjs");
F.fire("init");
F.fire("setup");
F.fire("ready");
mock.timers.tick(0);

const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
async function settle() { for (let i = 0; i < 6; i++) { mock.timers.tick(60); await flush(); } }
const mark = () => F.calls.length;
const since = (from, op) => F.calls.slice(from).filter(c => !op || c.op === op);
const asPlayer = () => F.become({ userId: PLAYER });
const asGM = () => F.become({ userId: GM });

/** An actor as the rule reads it: an NPC (Important or not) at `hp` of `max`, its statuses. */
const npc = ({ hp = 0, max = 20, important = false, statuses = [], type = "npc" } = {}) => ({
  documentName: "Actor", type, statuses: new Set(statuses),
  system: { isCreature: true, traits: { important, size: "med" }, attributes: { hp: { value: hp, max } } },
});
/** A placeable with an actor (both on the token and its document, as Foundry's Token#actor reads the document's). */
function body(opts = {}, actor = npc(opts)) {
  const t = token({ id: opts.id ?? "body000000000001", owner: opts.owner ?? false, sort: opts.sort ?? 0, actor });
  t.actor = actor;
  t.visible = true;
  t.document.hidden = false;
  t.document.disposition = -1;
  t.flags = [];
  t.renderFlags = { set: f => t.flags.push(f) };
  return t;
}

test("dnd5e.determineOccupiedGridSpaceBlocking: the dead (status or the hp rule) leave dnd5e's found set; the living and a dying Important NPC stay", () => {
  const dead = body({ id: "deadA00000000001", statuses: ["dead"], hp: 20 });
  const zero = body({ id: "zero000000000001" });
  const alive = body({ id: "live000000000001", hp: 9 });
  const dying = body({ id: "dyin000000000001", important: true });
  const found = new Set([dead, zero, alive, dying]);
  F.fire("dnd5e.determineOccupiedGridSpaceBlocking", { i: 1, j: 1, k: 0 }, token({ id: "mover00000000001" }), { preview: false }, found);
  assert.deepEqual([...found].map(t => t.id), ["live000000000001", "dyin000000000001"]);
  F.fire("dnd5e.determineOccupiedGridSpaceBlocking", { i: 1, j: 1, k: 0 }, token({}), { preview: false }, []);   // gridless: an array, untouched
  assert.equal(F.hookErrors.length, 0);
});

test("dnd5e.determineOccupiedGridSpaceDifficult: a body is no difficult terrain either", () => {
  const found = new Set([body({ id: "dif1000000000001" }), body({ id: "dif2000000000001", hp: 3 })]);
  F.fire("dnd5e.determineOccupiedGridSpaceDifficult", { i: 0, j: 0, k: 0 }, token({}), { preview: false }, found);
  assert.deepEqual([...found].map(t => t.id), ["dif2000000000001"]);
});

test("CORPSE_RANK on the mesh: a dead token is drawn under every living one, even an owned (summon) one, on a player's screen", () => {
  asPlayer();
  const mine = body({ id: "mine000000000001", owner: true, sort: 4 });
  F.fire("refreshToken", mine, { refreshState: true });
  assert.equal(mine.mesh.sort, meshSort(4, CORPSE_RANK));
  assert.equal(mine.mesh.sort, 4 - RAISE, "an owned body is not lifted");
  const living = token({ id: "livn000000000001", owner: false, sort: 0 });
  F.fire("refreshToken", living, { refreshState: true });
  assert.ok(mine.mesh.sort < living.mesh.sort, "under a living token with a lower sort");
  asGM();
  const gmBody = body({ id: "gmbd000000000001", sort: 7 });
  F.fire("refreshToken", gmBody, { refreshState: true });
  assert.equal(gmBody.mesh.sort, 7 - RAISE, "on the GM's screen too");
  asPlayer();
});

test("the layer's click order: a living token over a body on its square takes the click, even with the body hovered or controlled", () => {
  const dead = { ...body({ id: "lyrD000000000001", sort: 9 }), name: "dead", zIndex: 2 };
  dead.document.elevation = 0;
  const alive = { name: "alive", document: { elevation: 0, sort: 0, isOwner: false }, zIndex: 0 };
  const layer = { objects: { sortDirty: false, children: [alive, dead] } };
  F.fire("drawTokenLayer", layer);
  layer.objects.sortChildren();
  assert.deepEqual(layer.objects.children.map(c => c.name), ["dead", "alive"], "last in the list takes the click");
});

test("a death or a revival re-ranks: updateActor (hit points, Important), a status effect created or deleted, an unlinked token's delta", () => {
  const t = body({ id: "rank000000000001" });
  const actor = t.actor;
  actor.getActiveTokens = () => [t];
  const sortDirty = () => { const v = canvas.tokens.objects.sortDirty; canvas.tokens.objects.sortDirty = false; return v; };
  sortDirty();
  F.fire("updateActor", actor, { system: { attributes: { hp: { value: 0 } } } }, {}, GM);
  assert.deepEqual(t.flags.at(-1), { refreshState: true });
  assert.equal(sortDirty(), true, "hit points");
  F.fire("updateActor", actor, { system: { traits: { important: true } } }, {}, GM);
  assert.equal(sortDirty(), true, "Important");
  t.flags.length = 0;
  F.fire("updateActor", actor, { name: "Renamed" }, {}, GM);
  assert.equal(t.flags.length, 0, "another change: nothing");
  assert.equal(sortDirty(), false);
  F.fire("createActiveEffect", { parent: actor, statuses: new Set(["dead"]) }, {}, GM);
  assert.equal(t.flags.length, 1);
  assert.equal(sortDirty(), true, "the Dead status set");
  F.fire("deleteActiveEffect", { parent: actor, statuses: new Set(["dead"]) }, {}, GM);
  assert.equal(t.flags.length, 2);
  assert.equal(sortDirty(), true, "and removed");
  F.fire("createActiveEffect", { parent: actor, statuses: new Set() }, {}, GM);
  F.fire("createActiveEffect", { parent: { documentName: "Item" }, statuses: new Set(["dead"]) }, {}, GM);
  assert.equal(t.flags.length, 2, "no status, or not on an actor: nothing");
  assert.equal(sortDirty(), false);
  // An unlinked token: its hit points or effects land on its delta, a Token update.
  t.document.object = t;
  F.fire("updateToken", t.document, { delta: { system: { attributes: { hp: { value: 0 } } } } }, {}, GM);
  assert.equal(t.flags.length, 3);
  assert.equal(sortDirty(), true, "an unlinked death");
  F.fire("updateToken", t.document, { delta: { effects: [] } }, {}, GM);
  assert.equal(t.flags.length, 4, "an unlinked status");
  assert.equal(F.hookErrors.length, 0);
});
