// The party stash's D&D Beyond clean-up (pentaryn-stash plan 4), end to end in node: the stash's REAL
// planMove leaves the markers, a stand-in for ddb-importer 7.5.9's sync puts D&D Beyond's inventory
// back, and the importer's correction pass runs against the stash's REAL markers.plan (built from its
// own api.mjs). The shared marker rows are read from the stash's fixture, so both sides test one shape.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { installFoundry } from "./kit/foundry-stub.mjs";
import { manifestOf, readJSON } from "./kit/harness.mjs";
import { liveActor } from "./fixtures/ddb.mjs";
import { planCorrections, stashRemovals } from "../ddb-core.mjs";
import { inventoryIds, itemOf, planMarkers, planMove } from "../../pentaryn-stash/stash-core.mjs";
import { itemCuts } from "../../pentaryn-stash/party-adapter.mjs";

mock.timers.enable({ apis: ["setTimeout"] });

const MODULE = "pentaryn-importer";
const STASH = "pentaryn-stash";
const HOOK = "ddb-importer.characterProcessDataComplete";
const ROOT = new URL("..", import.meta.url);
const manifest = manifestOf(ROOT);
const NOW = 1_790_000_000_000;

const F = await installFoundry({
  user: { isGM: true, active: true },
  modules: [{ id: MODULE, version: manifest.version, flags: manifest.flags }],
});

globalThis.fromUuid = async () => null;
game.packs = new Map();
const chat = [];
globalThis.getDocumentClass = name => (name === "ChatMessage" ? { create: async data => { chat.push(data); return data; } } : null);
const lines = [];
for (const k of ["log", "info", "warn", "error"]) console[k] = (...a) => lines.push([k, ...a.map(x => (x instanceof Error ? x.message : typeof x === "string" ? x : JSON.stringify(x)))]);

function seed(...list) {
  game.actors = Object.assign(new Map(list.map(a => [a.id, a])), {
    contents: list,
    get: id => list.find(a => a.id === id),
    getName: n => list.find(a => a.name === n),
    find: fn => list.find(fn),
    filter: fn => list.filter(fn),
    [Symbol.iterator]: () => list.values(),
  });
}
seed();

await import("../pentaryn-importer.mjs");
F.fire("init");
F.fire("ready");
const api = game.modules.get(MODULE).api;

const { buildApiFor } = await import("../../pentaryn-stash/api.mjs");
const stashApi = buildApiFor({ log: { info() {}, warn() {}, error() {}, debug() {}, traces: () => [] }, reg: { ids: () => [] },
  exposed: {}, contributions: [], setting: () => 0, uninstall() {} });
const stashModule = { id: STASH, active: true, api: stashApi };
game.modules.set(STASH, stashModule);

const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); await new Promise(r => setImmediate(r)); };
const reset = () => { lines.length = 0; chat.length = 0; };

/* ── a D&D Beyond character, what D&D Beyond lists for it, and a sync ─────────────────────────── */

/** One D&D Beyond inventory row. `bag`: the row id of the container it is in there. */
const row = (id, name, { type = "loot", quantity = 1, bag = null } = {}) => ({ id, definitionId: 1000 + id, name, type, quantity, bag });

let serial = 0;
/** The Item ddb-importer makes from a row: a new id, its D&D Beyond ids, none of our flags. */
const fresh = (r, ids) => ({
  _id: ids.get(r.id), name: r.name, type: r.type,
  system: { quantity: r.quantity, container: r.bag === null ? null : ids.get(r.bag) ?? null, weight: { value: 1, units: "lb" } },
  flags: { ddbimporter: { id: r.id, definitionId: 1000 + r.id } },
});
const newIds = rows => new Map(rows.map(r => [r.id, `it${String(++serial).padStart(14, "0")}`]));

/** A character as a first sync leaves it, plus `found`: things D&D Beyond never listed. */
function character(rows, { found = [], id = "marwenActor00001", name = "Marwen", importId = "imp0", stamp = null } = {}) {
  const ids = newIds(rows);
  const actor = liveActor({ id, name, ddb: true, importId, stamp, system: {}, items: [...rows.map(r => fresh(r, ids)), ...found] });
  return Object.assign(actor, { rows, rowIds: ids });
}

const frozen = item => item.flags?.ddbimporter?.ignoreItemImport === true;
const names = actor => [...actor.items.values()].map(i => `${i.name} x${i.system.quantity ?? 1}`).sort();
const byName = (actor, name) => [...actor.items.values()].find(i => i.name === name);
const markers = actor => Object.keys(actor.flags[STASH]?.markers ?? {}).sort();

/** What a finished sync hands over. */
const ddbCharacter = rows => ({ source: { ddb: { character: { inventory: rows.map(r => ({ id: r.id })), customItems: [] } } } });

/**
 * ddb-importer 7.5.9: it deletes every item it did not freeze and D&D Beyond knows, creates what D&D
 * Beyond lists except where a frozen item already has the id, gives the import a fresh id, then calls
 * the hook. `hook: false` = the sync ran where nobody heard it.
 */
async function sync(actor, rows = actor.rows, { hook = true } = {}) {
  actor.rows = rows;
  for (const i of [...actor.items.values()]) if (i.flags.ddbimporter?.id !== undefined && !frozen(i)) actor.items.delete(i.id);
  const kept = new Set([...actor.items.values()].filter(frozen).map(i => i.flags.ddbimporter?.id));
  const ids = newIds(rows);
  await actor.createEmbeddedDocuments("Item", rows.filter(r => !kept.has(r.id)).map(r => fresh(r, ids)), {});
  actor.flags.ddbimporter.importId = `imp${++serial}`;
  actor.writes.length = 0;
  reset();
  if (hook) {
    Hooks.callAll(HOOK, { actor, ddbCharacter: ddbCharacter(rows) });
    await flush();
  }
}

/**
 * The stash moves items off `from` with its real planner; the fake actors get what the Intent says:
 * the creates and raises on the receiver, markers, reduces and deletes on the giver, all frozen.
 */
function give(from, to, gives, { ddb = true, toDdb = true } = {}) {
  const cuts = a => itemCuts(a, { sig: true });
  const intent = planMove({
    requestId: `req${String(++serial).padStart(13, "0")}`, kind: "claim", by: "gm", now: NOW,
    from: { uuid: from.uuid, id: from.id, ddb, items: cuts(from) },
    to: { [to.id]: { uuid: to.uuid, items: cuts(to), markers: toDdb ? markers(to) : [] } },
    gives: gives.map(([name, quantity]) => {
      const item = byName(from, name);
      return { id: item.id, to: to.id, quantity: quantity ?? item.system.quantity };
    }),
    how: "shared", knownBy: [to.id],
  });
  const copy = (src, c) => ({ ...structuredClone({ _id: c.id, name: src.name, type: src.type, system: src._source.system, flags: src._source.flags }),
    _id: c.id });
  const creates = intent.create.map(c => {
    const data = copy(from.items.get(c.source), c);
    data.system.quantity = c.quantity;
    data.system.container = c.parent;
    data.flags = { ...data.flags, ddbimporter: { ...data.flags.ddbimporter, ignoreItemImport: true }, [STASH]: c.flag };
    return data;
  });
  for (const r of intent.raise) to.items.get(r.id)._source.system.quantity = r.quantity;
  to.createEmbeddedDocuments("Item", creates, {});
  for (const m of intent.mark) ((from.flags[STASH] ??= {}).markers ??= {})[m.marker.id] = m.marker;
  for (const m of intent.unmark) delete to.flags[STASH].markers[m.id];
  for (const r of intent.reduce) {
    if (r.quantity === 0) from.items.delete(r.id);
    else {
      const item = from.items.get(r.id);
      item._source.system.quantity = r.quantity;
      item._source.flags.ddbimporter = { ...item._source.flags.ddbimporter, ignoreItemImport: true };
    }
  }
  return intent;
}

// already corrected for its own import, so a sweep has nothing to do on him
const bazgar = (rows = []) => character(rows, { id: "bazgarActor00001", name: "Bazgar", stamp: { importId: "imp0", version: manifest.version } });
const stamped = a => a.flags[MODULE]?.ddbCorrections?.importId;
const deletes = actor => actor.writes.filter(w => w[0] === "items.delete");

/** The GM-ready sweep of the installed feature (the entry is its only other caller). */
async function sweep() {
  const feature = await import("../ddb-corrections.mjs");
  const { log } = await import("../documents-adapter.mjs");
  const ctx = { log };
  feature.install({ on: () => 0 }, ctx);
  return ctx.exposed.ddb.sweep();
}

/* ── given away, then synced ─────────────────────────────────────────────────────────────────── */

test("an item given away then synced: the copy goes, logged as a move, the marker stays", async () => {
  const marwen = character([row(1, "Rope"), row(2, "Lamp")]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  assert.deepEqual(markers(marwen), ["1"]);
  await sync(marwen);
  assert.deepEqual(names(marwen), ["Lamp x1"]);
  assert.deepEqual(names(friend), ["Rope x1"]);
  assert.equal(deletes(marwen).length, 1);
  assert.deepEqual(deletes(marwen)[0][2], { pentarynStash: true }, "dropbin's ledger skips a delete with this option");
  assert.deepEqual(markers(marwen), ["1"], "D&D Beyond still lists it, so the marker stays");
  assert.equal(stamped(marwen), marwen.flags.ddbimporter.importId);
  assert.equal(chat.length, 1);
  assert.match(chat[0].content, /<li>Rope: the sync.{1,8}s copy removed \(given away in the party stash\)<\/li>/);
  assert.doesNotMatch(chat[0].content, /marker/);
});

test("synced twice: the copy goes each time; a correction with nothing put back writes nothing", async () => {
  const marwen = character([row(1, "Rope"), row(2, "Lamp")]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  await sync(marwen);
  await sync(marwen);
  assert.deepEqual(names(marwen), ["Lamp x1"]);
  assert.deepEqual(markers(marwen), ["1"]);
  marwen.writes.length = 0;
  Hooks.callAll(HOOK, { actor: marwen, ddbCharacter: ddbCharacter(marwen.rows) });
  await flush();
  assert.deepEqual(marwen.writes, []);
});

test("a version bump between: the sweep clears no marker, and the next sync is cleaned up all the same", async () => {
  const marwen = character([row(1, "Rope")]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  await sync(marwen);
  marwen.flags[MODULE].ddbCorrections.version = "0.0.1";
  marwen.writes.length = 0;
  assert.equal((await sweep()).checked, 1);
  assert.deepEqual(markers(marwen), ["1"]);
  assert.deepEqual(marwen.writes.map(w => w[0]), ["actor.update"], "only the stamp");
  await sync(marwen);
  assert.deepEqual(names(marwen), []);
  assert.deepEqual(markers(marwen), ["1"]);
});

test("a sync nobody heard: the GM-ready sweep deletes the copy and keeps the marker", async () => {
  const marwen = character([row(1, "Rope")]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  await sync(marwen, marwen.rows, { hook: false });
  assert.deepEqual(names(marwen), ["Rope x1"]);
  assert.deepEqual(await sweep(), { checked: 1, corrected: ["Marwen"] });
  assert.deepEqual(names(marwen), []);
  assert.deepEqual(markers(marwen), ["1"]);
});

test("at GM login our ready runs before the stash publishes: the sweep still asks it", async () => {
  const marwen = character([row(1, "Rope")]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  await sync(marwen, marwen.rows, { hook: false });
  delete stashModule.api;
  const run = sweep();                 // importer's ready
  stashModule.api = stashApi;          // the stash's ready, later in the same Hooks.callAll
  await run;
  assert.deepEqual(names(marwen), []);
});

/* ── returned, removed on D&D Beyond ─────────────────────────────────────────────────────────── */

test("item returned by the stash: the move drops the marker itself and a sync keeps the one item", async () => {
  const marwen = character([row(1, "Rope")]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  await sync(marwen);
  give(friend, marwen, [["Rope"]], { ddb: false });
  assert.deepEqual(markers(marwen), []);
  await sync(marwen);
  assert.deepEqual(names(marwen), ["Rope x1"]);
  assert.deepEqual(deletes(marwen), []);
});

test("item returned by hand (marker still there): only the sync's own run drops the marker", async () => {
  const marwen = character([row(1, "Rope")]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  const back = friend.items.values().next().value;
  await marwen.createEmbeddedDocuments("Item", [{ _id: back.id, name: back.name, type: back.type,
    system: structuredClone(back._source.system), flags: structuredClone(back._source.flags) }], {});

  marwen.flags.ddbimporter.importId = "other";
  await sweep();
  assert.deepEqual(markers(marwen), ["1"], "the sweep");
  assert.equal((await api.ddbCorrections.apply(marwen)).ok, true);
  assert.deepEqual(markers(marwen), ["1"], "the API");
  await CONFIG.queries[`${MODULE}.ddbCorrections.apply`]({ ref: marwen.id }, { user: { id: "gm", isGM: true, name: "GM" } });
  assert.deepEqual(markers(marwen), ["1"], "the relay");

  await sync(marwen);
  assert.deepEqual(markers(marwen), []);
  assert.deepEqual(names(marwen), ["Rope x1"], "the frozen item that came back is kept, not doubled");
  assert.equal(chat.length, 0, "dropping a marker is not worth a chat line");
});

test("removed on D&D Beyond: the marker goes in the sync's own run, never in a sweep, the API or the dry run", async () => {
  const marwen = character([row(1, "Rope"), row(2, "Lamp")]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  marwen.rows = [row(2, "Lamp")];                       // taken off the character on D&D Beyond
  marwen.flags.ddbimporter.importId = "not the stamp's";
  await sweep();
  await api.ddbCorrections.apply(marwen);
  assert.deepEqual((await api.ddbCorrections.plan(marwen)).changes, []);
  assert.deepEqual(markers(marwen), ["1"]);
  await sync(marwen);
  assert.deepEqual(markers(marwen), []);
  assert.deepEqual(names(marwen), ["Lamp x1"]);
  assert.deepEqual(deletes(marwen), []);
  assert.equal(chat.length, 0);
});

/* ── a bag, a divided stack ──────────────────────────────────────────────────────────────────── */

test("a bag with contents: bag and contents go in one delete; what D&D Beyond added to it since stays", async () => {
  const rows = [row(10, "Backpack", { type: "container" }), row(11, "Torch", { bag: 10 }), row(12, "Chalk", { bag: 10 }), row(13, "Boots")];
  const marwen = character(rows);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Backpack"]]);
  assert.deepEqual(markers(marwen), ["10", "11", "12"]);
  await sync(marwen, [...rows, row(14, "New Map", { bag: 10 })]);
  assert.deepEqual(names(marwen), ["Boots x1", "New Map x1"]);
  assert.equal(byName(marwen, "New Map").system.container, null, "not left pointing at a bag that is gone");
  assert.equal(deletes(marwen).length, 1);
  assert.equal(deletes(marwen)[0][1].length, 3);
  assert.deepEqual(names(friend), ["Backpack x1", "Chalk x1", "Torch x1"]);
  assert.deepEqual(markers(marwen), ["10", "11", "12"]);
});

test("a divided stack: no marker, the frozen rest is not refilled; given whole it is cleaned up", async () => {
  const rows = [row(20, "Arrows", { type: "consumable", quantity: 20 })];
  const marwen = character(rows);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Arrows", 5]]);
  assert.deepEqual(markers(marwen), []);
  await sync(marwen);
  assert.deepEqual(names(marwen), ["Arrows x15"]);
  assert.deepEqual(names(friend), ["Arrows x5"]);
  assert.deepEqual(deletes(marwen), []);

  give(marwen, friend, [["Arrows", 15]]);
  assert.deepEqual(markers(marwen), ["20"]);
  await sync(marwen);
  assert.deepEqual(names(marwen), [], "D&D Beyond's full 20 are not put back");
  assert.deepEqual(markers(marwen), ["20"]);
});

/* ── what it must leave alone ────────────────────────────────────────────────────────────────── */

test("the receiver's own sync leaves what it was given alone, and deletes nothing", async () => {
  const marwen = character([row(1, "Rope")]);
  const friend = bazgar([row(30, "Shield", { type: "equipment" })]);
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  await sync(friend);
  assert.deepEqual(names(friend), ["Rope x1", "Shield x1"]);
  assert.deepEqual(deletes(friend), []);
});

test("the stash not there: nothing is removed and nothing fails", async () => {
  const marwen = character([row(1, "Rope")]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  game.modules.delete(STASH);
  try {
    await sync(marwen);
    assert.deepEqual(names(marwen), ["Rope x1"]);
    assert.deepEqual(markers(marwen), ["1"]);
    assert.equal(lines.filter(l => l[0] === "warn" || l[0] === "error").length, 0);
  } finally {
    game.modules.set(STASH, stashModule);
  }
});

test("a stash that throws: reported, the other corrections still run, no stamp so the sweep asks again", async () => {
  const marwen = character([row(1, "Rope"), row(40, "Fine Robes", { type: "consumable" })]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  stashModule.api = { markers: { plan: () => { throw new Error("boom"); } } };
  try {
    await sync(marwen);
    assert.equal(byName(marwen, "Fine Robes").type, "equipment");
    assert.deepEqual(names(marwen), ["Fine Robes x1", "Rope x1"]);
    assert.equal(stamped(marwen), undefined);
    assert.ok(lines.some(l => l[0] === "warn" && /party stash: boom/.test(l.slice(1).join(" "))), JSON.stringify(lines));
    marwen.writes.length = 0;
    const again = await api.ddbCorrections.apply(marwen);
    assert.equal(again.ok, false);
    assert.deepEqual(again.errors, ["party stash: boom"]);
    assert.deepEqual(marwen.writes, []);
    assert.match((await api.ddbCorrections.plan(marwen)).notes[0].note, /did not answer: boom/);
  } finally {
    stashModule.api = stashApi;
  }
  await sweep();
  assert.deepEqual(names(marwen), ["Fine Robes x1"]);
  assert.equal(stamped(marwen), marwen.flags.ddbimporter.importId);
});

test("a delete that fails keeps every marker, so the copy is still named next time", async () => {
  const marwen = character([row(1, "Rope"), row(2, "Lamp")]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"], ["Lamp"]]);
  const real = marwen.deleteEmbeddedDocuments;
  marwen.deleteEmbeddedDocuments = async () => { throw new Error("permission denied"); };
  await sync(marwen, [row(1, "Rope")]);              // the Lamp is gone from D&D Beyond: it would be cleared
  assert.deepEqual(markers(marwen), ["1", "2"]);
  assert.equal(stamped(marwen), undefined);
  marwen.deleteEmbeddedDocuments = real;
  await sync(marwen);
  assert.deepEqual(names(marwen), []);
  assert.deepEqual(markers(marwen), ["1"]);
});

test("the dry run names the copy and writes nothing", async () => {
  const marwen = character([row(1, "Rope")]);
  const friend = bazgar();
  seed(marwen, friend);
  give(marwen, friend, [["Rope"]]);
  await sync(marwen, marwen.rows, { hook: false });
  const out = await api.ddbCorrections.apply(marwen, { dryRun: true });
  assert.deepEqual(out.changes.map(c => [c.rule, c.op, c.stash]), [["stash-given-away", "deleteItem", true]]);
  assert.deepEqual(marwen.writes, []);
});

/* ── the rule, on the stash's own shared rows ────────────────────────────────────────────────── */

const shared = readJSON(new URL("../../pentaryn-stash/test/fixtures/markers.json", import.meta.url));

test("the stash's shared marker rows: the importer deletes exactly what they say and clears only in a sync", () => {
  for (const r of shared.rows) {
    const snap = { id: "a", name: "A", ddb: true, items: r.items.map(i => ({ ...i, system: {}, effects: [] })) };
    const cuts = snap.items.map(i => itemOf(i));
    snap.stash = planMarkers(shared.flag, cuts, r.inventory);
    const out = planCorrections(snap);
    assert.deepEqual(out.changes.filter(c => c.op === "deleteItem").map(c => c.itemId), r.remove, r.label);
    assert.deepEqual(out.changes.filter(c => c.op === "clearMarker").map(c => c.marker), r.clear.map(c => c[0]), r.label);
  }
  assert.ok(inventoryIds(ddbCharacter([row(1, "x")])).includes("1"), "the sync stand-in hands over what the stash reads");
});

test("an item about to go gets no other correction, and is no evidence for one; a frozen one is never removed", () => {
  const robe = { _id: "robe", name: "Fine Robes", type: "consumable", system: { type: { value: "trinket" } }, flags: {}, effects: [] };
  const bag = { _id: "bag", name: "Sack", type: "container", system: {}, flags: {}, effects: [] };
  const inner = { _id: "inner", name: "Travel Cloak", type: "consumable", system: { type: { value: "trinket" }, container: "bag" }, flags: {}, effects: [] };
  const kept = { _id: "kept", name: "Gem", type: "loot", system: { container: "bag" }, flags: { ddbimporter: { ignoreItemImport: true } }, effects: [] };
  const snap = { id: "a", name: "A", ddb: true, items: [robe, bag, inner, kept],
    stash: { remove: [{ item: "robe", name: "Fine Robes" }, { item: "bag", name: "Sack" }, { item: "kept", name: "Gem" }], clear: [] } };
  assert.deepEqual([...stashRemovals(snap).keys()], ["robe", "bag"]);
  const out = planCorrections(snap);
  assert.deepEqual(out.changes.map(c => [c.rule, c.op, c.itemId]), [
    ["stash-given-away", "deleteItem", "robe"],
    ["stash-given-away", "deleteItem", "bag"],
    ["stash-given-away", "updateItem", "inner"],
    ["stash-given-away", "updateItem", "kept"],
    ["apparel-as-equipment", "retype", "inner"],
  ]);
  assert.equal(out.changes.at(-1).data.system.container, null, "the retype does not put the old bag back");
  assert.deepEqual(out.frozen, ["Gem"]);
  assert.equal(robe.system.container, undefined);
  assert.equal(inner.system.container, "bag", "the snapshot is not mutated");
});
