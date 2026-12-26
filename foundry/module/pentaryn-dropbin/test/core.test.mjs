// Core characterisation (guide step 1.4). The pure halves of the ledger and the pile helpers, one table
// per function, run over fixtures/impls.mjs (oracle today; the core from step 2). The recorder tables
// run on the oracle's makeRecorder (today's recordAsGM with its store injected) under mocked timers.
import { IMPLS } from "./fixtures/impls.mjs";
import * as oracle from "./fixtures/legacy-dropbin.mjs";
import { restoreTarget } from "../ledger-core.mjs";
import { planEyesNeedView } from "../pile-core.mjs";
import { mock, test } from "node:test";
import assert from "node:assert/strict";

const same = (got, want, msg) => assert.equal(JSON.stringify(got), JSON.stringify(want), msg);

test("no Foundry globals are needed", () => {
  for (const g of ["game", "foundry", "CONFIG", "Hooks", "ui", "canvas", "PIXI"]) assert.equal(globalThis[g], undefined, g);
});

for (const [label, M] of IMPLS) {
  test(`${label}: makeEntry (items-journal-20)`, () => {
    const item = { name: "Sword", type: "weapon", system: { quantity: 2 } };
    const ctx = { actor: { id: "a", name: "Ann", uuid: "Actor.a" }, item, quantity: undefined, user: { id: "u", name: "U" }, scene: { id: "s", name: "S" }, now: 1000 };
    same(M.makeEntry("drop", ctx), {
      t: 1000, iso: "1970-01-01T00:00:01.000Z", reason: "drop", userId: "u", userName: "U", fromActorId: "a", fromActorName: "Ann",
      fromActorUuid: "Actor.a", itemName: "Sword", itemType: "weapon", quantity: 2, sceneId: "s", sceneName: "S", x: null, y: null,
      pileUuid: null, item,
    });
    const bare = M.makeEntry("delete", { ...ctx, actor: null, item: null, scene: null });
    same([bare.itemName, bare.itemType, bare.quantity, bare.fromActorId, bare.sceneId, bare.item], ["(unnamed)", null, 1, null, null, null]);
    assert.equal(M.makeEntry("drop", { ...ctx, quantity: 5 }).quantity, 5);
  });

  test(`${label}: dedupeKey`, () => {
    const x = { reason: "drop", itemName: "Sword", fromActorId: "a", quantity: 2 };
    const sourced = { ...x, item: { _id: "i1" }, pileUuid: "Scene.s.Token.p" };
    // declared (dropbin-EC-2): the core adds the item source's _id and the pileUuid; the oracle did not
    if (label === "oracle") {
      assert.equal(M.dedupeKey(x), "drop|Sword|a|2");
      assert.equal(M.dedupeKey(sourced), "drop|Sword|a|2");
    } else {
      assert.equal(M.dedupeKey(x), "drop|Sword|a|2||");
      assert.equal(M.dedupeKey(sourced), "drop|Sword|a|2|i1|Scene.s.Token.p");
    }
  });

  test(`${label}: normaliseDeltas, listLast, findEntry, searchLog`, () => {
    same(M.normaliseDeltas(undefined), []);
    same(M.normaliseDeltas({ item: 1 }), [{ item: 1 }]);
    const a = { a: 1 }, b = { b: 2 };
    same(M.normaliseDeltas([a, b]), [a, b]);
    const log = [{ n: 1, itemName: "Sword" }, { n: 2, itemName: "undefined thing" }, { n: 3, itemName: "Shield" }];
    same(M.listLast([{ n: 1 }, { n: 2 }, { n: 3 }], 2), [{ n: 3 }, { n: 2 }]);
    same(M.listLast(log).map(e => e.n), [3, 2, 1]);
    same(M.findEntry(log, "2"), log[1]);
    assert.equal(M.findEntry(log, 9), null);
    same(M.searchLog(log, "SH").map(e => e.n), [3]);
    // KNOWN: quirk of String(text) — search(undefined) matches item names containing "undefined"
    same(M.searchLog(log, undefined).map(e => e.n), [2]);
  });

  test(`${label}: shouldCaptureDelete truth table (items-journal-27 seam)`, () => {
    const actor = { documentName: "Actor", type: "character" };
    const base = { userId: "u", selfId: "u", actor, item: { system: { quantity: 1 } }, characterType: "character", isPile: () => false, options: {} };
    assert.equal(M.shouldCaptureDelete(base), true);
    assert.equal(M.shouldCaptureDelete({ ...base, userId: "v" }), false, "another user's delete");
    assert.equal(M.shouldCaptureDelete({ ...base, actor: { documentName: "Item", type: "character" } }), false, "not an Actor parent");
    assert.equal(M.shouldCaptureDelete({ ...base, actor: null }), false);
    assert.equal(M.shouldCaptureDelete({ ...base, actor: { documentName: "Actor", type: "npc" } }), false, "not a character");
    assert.equal(M.shouldCaptureDelete({ ...base, isPile: () => true }), false, "a pile");
  });

  test(`${label}: pileFlags / isPileFlagged (items-journal-23)`, () => {
    const shapes = [
      { flags: { "item-piles": { data: { enabled: true, type: "container" } } } },
      { flags: { "item-piles": { data: { enabled: false } } } },
      { flags: { "item-piles": {} } },
      { flags: {} },
    ];
    same(M.pileFlags(shapes[0]), { enabled: true, type: "container" });
    assert.equal(M.pileFlags({}), null);
    assert.equal(M.pileFlags(null), null);
    assert.equal(M.isPileFlagged(shapes[1]), false);
    assert.equal(M.isPileFlagged(shapes[0]), true);
    for (const s of shapes) {
      const doc = { ...s, getFlag(scope, key) { return this.flags[scope]?.[key]; } };
      assert.equal(M.pileFlags(doc) ?? undefined, doc.getFlag("item-piles", "data"));
    }
  });

  test(`${label}: pinnedEntryIds (items-journal-24)`, () => {
    const scenes = [{ notes: [{ entryId: "a" }, { entryId: null }, { entryId: "" }] }, { notes: [{ entryId: "b" }] }, { notes: [] }];
    same([...M.pinnedEntryIds(scenes)].sort(), ["a", "b"]);
    for (const id of ["a", "b", "c"]) assert.equal(M.pinnedEntryIds(scenes).has(id), oracle.isNotePinnedJournal(scenes, id), id);
    // documented difference: '' is "pinned" under the old predicate, never a directory row id
    assert.equal(oracle.isNotePinnedJournal(scenes, ""), true);
    assert.equal(M.pinnedEntryIds(scenes).has(""), false);
  });

  test(`${label}: needsRedraw (items-journal-30)`, () => {
    same([M.needsRedraw(undefined, 40), M.needsRedraw(40, 40), M.needsRedraw(40, 80)], [true, false, true]);
  });

  test(`${label}: planLockSounds / planEyesNeedView (items-journal-25)`, async () => {
    const doc = (id, flags, extra = {}) => ({ id, flags, getFlag(scope, key) { return this.flags[scope]?.[key]; }, ...extra });
    const ip = data => ({ "item-piles": { data } });
    const actors = [
      doc("a1", ip({ enabled: true, type: "container" }), { prototypeToken: { sight: { enabled: false } } }),
      doc("a2", ip({ enabled: true, type: "container", lockedSound: "x.wav" }), { prototypeToken: { sight: { enabled: false } } }),
      doc("a3", ip({ enabled: true, type: "pile" }), { prototypeToken: { sight: { enabled: true } } }),
      doc("a4", {}, { prototypeToken: { sight: { enabled: true } } }),
    ];
    const scenes = [{
      id: "s1",
      tokens: [doc("t1", ip({ enabled: true, type: "container" }), { sight: { enabled: true } }), doc("t2", {}, { sight: { enabled: true } })],
      notes: [{ id: "n1", global: true, entry: {} }, { id: "n2", global: true, entry: null }, { id: "n3", global: false, entry: {} }],
    }, { id: "s2", tokens: [], notes: [] }];
    same(await M.planLockSounds(actors, scenes, "sounds/lock.wav"), {
      actorUpdates: [{ _id: "a1", "flags.item-piles.data.lockedSound": "sounds/lock.wav", "prototypeToken.flags.item-piles.data.lockedSound": "sounds/lock.wav" }],
      embedded: [{ sceneId: "s1", type: "Token", updates: [{ _id: "t1", "flags.item-piles.data.lockedSound": "sounds/lock.wav" }] }],
    });
    same(await M.planEyesNeedView(actors, scenes), {
      actorUpdates: [{ _id: "a3", "prototypeToken.sight.enabled": false }],
      embedded: [
        { sceneId: "s1", type: "Token", updates: [{ _id: "t1", "sight.enabled": false }] },
        { sceneId: "s1", type: "Note", updates: [{ _id: "n1", global: false }] },
      ],
    });
  });
}

test("planEyesNeedView leaves the prototype sight of a linked NPC lying dead alone: revival would not give it back", () => {
  const pile = (id, flags) => ({ id, flags: { "item-piles": { data: { enabled: true, type: "pile" } }, ...flags }, prototypeToken: { sight: { enabled: true } } });
  same(planEyesNeedView([pile("a1", { "pentaryn-dropbin": { corpse: true } }), pile("a2")], []).actorUpdates,
    [{ _id: "a2", "prototypeToken.sight.enabled": false }]);
});

/* ── the recorder: today's recordAsGM over an async store (items-journal-18) ── */

mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
const flush = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};
/** Settle `promise` by ticking the mocked clock (the store resolves its writes on setTimeout 0). */
async function settle(promise) {
  let done = false;
  promise.then(() => { done = true; }, () => { done = true; });
  for (let i = 0; i < 50 && !done; i++) {
    mock.timers.tick(0);
    await flush();
  }
  return promise;
}
/** A world-setting stand-in: `set` lands on setTimeout 0. `copyOnGet` returns a fresh array per read. */
function store({ copyOnGet }) {
  let log = [], counter = 0;
  const later = fn => new Promise(r => setTimeout(() => { fn(); r(); }, 0));
  return {
    read: () => (copyOnGet ? [...log] : log),
    write: v => later(() => { log = copyOnGet ? [...v] : v; }),
    getCounter: () => counter,
    setCounter: n => later(() => { counter = n; }),
    get log() { return log; },
  };
}
const entry = (itemName, t = 0) => ({ t, reason: "drop", itemName, fromActorId: "a", fromActorName: "Ann", quantity: 1 });

for (const copyOnGet of [true, false]) {
  const kind = copyOnGet ? "copy-on-get" : "by-reference";

  test(`recorder (${kind}): sequential appends number 1, 2, 3; a duplicate within 2000 ms returns the tail`, async () => {
    const s = store({ copyOnGet });
    const rec = oracle.makeRecorder(s);
    assert.equal(await settle(rec(entry("A", 0))), 1);
    assert.equal(await settle(rec(entry("B", 0))), 2);
    assert.equal(await settle(rec(entry("C", 0))), 3);
    assert.equal(await settle(rec(entry("C", 1999))), 3, "same key within 2000 ms: the tail's n");
    assert.equal(s.log.length, 3);
    assert.equal(await settle(rec(entry("C", 2001))), 4, "at +2001 ms: appended");
    assert.equal(s.log.length, 4);
  });

  // KNOWN: items-journal-18 — concurrent appends read the same counter and both get n = 1. Flipped by guide
  // step 8 [declared] (serialised ledger appends).
  test(`KNOWN items-journal-18 (${kind}): two concurrent appends both return n = 1`, async () => {
    const s = store({ copyOnGet });
    const rec = oracle.makeRecorder(s);
    const both = await settle(Promise.all([rec(entry("E1")), rec(entry("E2"))]));
    assert.deepEqual(both, [1, 1]);
    assert.equal(s.log.length, copyOnGet ? 1 : 2, copyOnGet ? "copy-on-get: the second write loses the first row" : "by-reference: both rows, both numbered 1");
  });
}

test("submit routing: GM records, a player with socketlib relays, neither warns and drops", async () => {
  const calls = [];
  const recordAsGM = e => { calls.push(["record", e.itemName]); return 7; };
  const sock = { executeAsGM: (name, e) => { calls.push(["executeAsGM", name, e.itemName]); return 8; } };
  const warn = (...a) => calls.push(["warn", a[0]]);
  assert.equal(oracle.makeSubmit({ isGM: () => true, socket: () => sock, recordAsGM, warn })(entry("A")), 7);
  assert.equal(oracle.makeSubmit({ isGM: () => false, socket: () => sock, recordAsGM, warn })(entry("B")), 8);
  assert.equal(oracle.makeSubmit({ isGM: () => false, socket: () => null, recordAsGM, warn })(entry("C")), null);
  assert.deepEqual(calls, [["record", "A"], ["executeAsGM", "record", "B"], ["warn", "pentaryn-dropbin | no socketlib and not a GM — entry dropped"]]);
});

test("restore target resolution: an Actor, a TokenDocument, an id, name or UUID; only no target is the actor it left (dropbin-R3)", () => {
  const ann = { id: "a", name: "Ann" }, bo = { id: "b", name: "Bo" };
  const actors = { get: id => ({ a: ann, b: bo })[id] ?? undefined, getName: n => [ann, bo].find(x => x.name === n) };
  const isActor = x => x === ann || x === bo;
  const e = { fromActorId: "a" };
  assert.equal(oracle.restoreTarget(bo, e, { isActor, actors }), bo);
  assert.equal(oracle.restoreTarget("b", e, { isActor, actors }), bo);
  assert.equal(oracle.restoreTarget("Bo", e, { isActor, actors }), bo);
  assert.equal(oracle.restoreTarget(null, e, { isActor, actors }), ann);
  assert.equal(oracle.restoreTarget("nobody", e, { isActor, actors }), ann, "the oracle fell back (R3)");
  const tok = { documentName: "Token", actor: bo }, fromUuid = u => ({ "Actor.b": bo, "Scene.s.Token.t": tok })[u] ?? null;
  const core = (t, deps = {}) => restoreTarget(t, e, { isActor, actors, fromUuid, ...deps });
  assert.deepEqual([bo, "b", "Bo", tok, "Actor.b", "Scene.s.Token.t"].map(t => core(t)), [bo, bo, bo, bo, bo, bo]);
  for (const t of [null, undefined]) assert.equal(core(t), ann);
  for (const t of ["nobody", "Actor.zz", "Scene.s", 7, {}, { documentName: "Token", actor: null }]) assert.equal(core(t), null, String(t));
  assert.equal(core("Actor.b", { fromUuid: () => { throw new Error("bad uuid"); } }), null, "a throwing fromUuidSync is no target");
  assert.equal(core("Actor.b", { fromUuid: undefined }), null, "no fromUuid: a UUID does not resolve");
  assert.equal(restoreTarget(null, { fromActorId: "gone" }, { isActor, actors }), null);
});

test("dropbin-R4: with no target, the synthetic token actor the item left (by fromActorUuid) comes before the base actor", () => {
  const base = { id: "a", name: "Goblin" }, synth = { id: "a", name: "Goblin", isToken: true }, other = { id: "b", name: "Bo" };
  const actors = { get: id => ({ a: base, b: other })[id] ?? undefined, getName: () => undefined };
  const isActor = x => x === base || x === synth || x === other;
  const live = { "Scene.s.Token.t.Actor.a": synth, "Actor.a": base, "Scene.s.Token.u": { documentName: "Token", actor: synth } };
  const fromUuid = u => live[u] ?? null;
  const e = uuid => ({ fromActorId: "a", fromActorUuid: uuid });
  const r = (entry, deps = {}) => restoreTarget(null, entry, { isActor, actors, fromUuid, ...deps });
  assert.equal(r(e("Scene.s.Token.t.Actor.a")), synth, "the token still exists: its synthetic actor");
  assert.equal(r(e("Scene.s.Token.u")), synth, "a Token UUID resolves to its actor");
  assert.equal(r(e("Actor.a")), base, "a linked actor is the world actor");
  assert.equal(r(e("Scene.s.Token.gone.Actor.a")), base, "the token is gone: the base actor");
  assert.equal(r(e(null)), base, "an old entry with no uuid: the base actor");
  assert.equal(r(e("Scene.s.Token.t.Actor.a"), { fromUuid: () => { throw new Error("bad uuid"); } }), base, "a throwing fromUuidSync falls back");
  assert.equal(r(e("Scene.s.Token.t.Actor.a"), { fromUuid: () => ({ documentName: "Scene" }) }), base, "a non-actor falls back");
  assert.equal(r(e("Scene.s.Token.t.Actor.a"), { fromUuid: undefined }), base, "no fromUuid: the base actor");
  assert.equal(restoreTarget(undefined, e("Scene.s.Token.t.Actor.a"), { isActor, actors, fromUuid }), synth);
  assert.equal(restoreTarget(other, e("Scene.s.Token.t.Actor.a"), { isActor, actors, fromUuid }), other, "an explicit target still wins");
});

/* ── 0.3.0: noLoot items (A2), summons (E3), the natural-weapon filter check (A1) ────────────────── */

import * as core from "../dropbin-core.mjs";

test("A2: isNoLootItem is the boolean item flag only (Item Piles compares === true)", () => {
  const M = "pentaryn-dropbin";
  assert.equal(core.isNoLootItem({ flags: { [M]: { noLoot: true } } }), true);
  assert.equal(core.isNoLootItem({ flags: { [M]: { noLoot: "true" } } }), false, "a string never matches the filter");
  assert.equal(core.isNoLootItem({ flags: { [M]: { noLoot: 1 } } }), false);
  assert.equal(core.isNoLootItem({ flags: { [M]: {} } }), false);
  assert.equal(core.isNoLootItem({ flags: {} }), false);
  assert.equal(core.isNoLootItem(null), false);
});

test("A2: corpseItemFilters = the world rows as they are + the noLoot row once; hasNoLootFilter finds it", () => {
  const world = [{ path: "type", filters: "spell,feat" }, { path: "system.type.value", filters: ["natural"] }];
  const out = core.corpseItemFilters(world);
  same(out, [{ path: "type", filters: "spell,feat" }, { path: "system.type.value", filters: ["natural"] }, { path: "flags.pentaryn-dropbin.noLoot", filters: "true" }]);
  assert.notEqual(out[1].filters, world[1].filters, "arrays are copied, not shared");
  assert.equal(core.hasNoLootFilter(out), true);
  assert.equal(core.hasNoLootFilter(world), false);
  assert.equal(core.hasNoLootFilter(false), false, "Item Piles' default overrideItemFilters");
  assert.equal(core.hasNoLootFilter(null), false);
  same(core.corpseItemFilters(out), out, "already carrying the row: unchanged, never doubled");
  same(core.corpseItemFilters(undefined), [{ path: "flags.pentaryn-dropbin.noLoot", filters: "true" }], "no Item Piles: the row alone");
  same(core.corpseItemFilters([null, { filters: "x" }, { path: "type", filters: "spell" }]), [{ path: "type", filters: "spell" }, { path: "flags.pentaryn-dropbin.noLoot", filters: "true" }], "malformed rows dropped");
  assert.equal(Object.isFrozen(core.NO_LOOT_FILTER), true);
});

test("E3: isSummoned is dnd5e's summon stamp on the actor (an object), nothing else", () => {
  assert.equal(core.isSummoned({ flags: { dnd5e: { summon: { level: 3, origin: "Actor.a.Item.b", activity: "x", profile: "p" } } } }), true, "the dnd5e summon activity's stamp");
  assert.equal(core.isSummoned({ flags: { dnd5e: { summon: { origin: "Actor.a.Item.b" } } } }), true, "pentaryn-creatures' linked copy");
  assert.equal(core.isSummoned({ flags: { dnd5e: { summon: {} } } }), true, "an empty stamp is still a stamp");
  assert.equal(core.isSummoned({ flags: { dnd5e: { summon: null } } }), false);
  assert.equal(core.isSummoned({ flags: { dnd5e: { summon: "yes" } } }), false, "not the stamp's shape");
  assert.equal(core.isSummoned({ flags: { dnd5e: { isPolymorphed: true } } }), false, "other dnd5e flags are not a summon");
  assert.equal(core.isSummoned({ flags: {} }), false);
  assert.equal(core.isSummoned(null), false);
});

test("A1: naturalFilterCheck — the dnd5e ≥ 5 preset passes, the 2.x preset names its stale path and the fix, no row is a miss, no Item Piles is n/a", () => {
  const v5 = [{ path: "type", filters: "background,class,facility,feat,race,spell,subclass" }, { path: "system.type.value", filters: "natural" }];
  const v2 = [{ path: "type", filters: "spell,feat,class,subclass,background,race" }, { path: "system.weaponType", filters: "natural" }];
  same(core.naturalFilterCheck(v5), { ok: true, path: "system.type.value", fix: null });
  same(core.naturalFilterCheck([{ path: "system.type.value", filters: ["simpleM", "natural"] }]), { ok: true, path: "system.type.value", fix: null }, "array filters");
  same(core.naturalFilterCheck([{ path: "system.type.value", filters: " natural " }]), { ok: true, path: "system.type.value", fix: null }, "Item Piles trims");
  const stale = core.naturalFilterCheck(v2);
  assert.deepEqual([stale.ok, stale.path], [false, "system.weaponType"]);
  assert.equal(stale.fix, `game.settings.set("item-piles", "itemFilters", ${JSON.stringify(core.DND5E_ITEM_FILTERS)})`);
  assert.match(stale.fix, /"system\.type\.value","filters":"natural"/);
  assert.deepEqual(Object.entries(core.naturalFilterCheck([{ path: "type", filters: "spell" }])).map(([k, v]) => `${k}=${v}`).slice(0, 2), ["ok=false", "path=null"], "no natural row at all");
  same(core.naturalFilterCheck([]), { ok: false, path: null, fix: core.naturalFilterCheck(v2).fix });
  same(core.naturalFilterCheck(undefined), { ok: null, path: null, fix: null }, "Item Piles inactive: not applicable");
  same(core.naturalFilterCheck("nope"), { ok: null, path: null, fix: null });
  // both paths present (a world patched by hand): the dnd5e 6 one wins
  same(core.naturalFilterCheck([...v2, v5[1]]).ok, true);
});

test("LEDG3: shouldCaptureDelete keeps goods only: what has a quantity, not a spell, a feat or a class", () => {
  const base = { userId: "u", selfId: "u", actor: { documentName: "Actor", type: "character" }, characterType: "character", isPile: () => false, options: {} };
  const kept = item => core.shouldCaptureDelete({ ...base, item });
  assert.deepEqual([{ type: "weapon", system: { quantity: 1 } }, { type: "container", system: { quantity: 1 } }, { type: "consumable", system: { quantity: 0 } }].map(kept), [true, true, true]);
  assert.deepEqual([{ type: "spell", system: { level: 1 } }, { type: "feat", system: {} }, { type: "class" }].map(kept), [false, false, false]);
});

test("LEDG4: a character marked noLedger keeps no ledger; only a real true marks one", () => {
  const marked = noLedger => ({ documentName: "Actor", type: "character", flags: { "pentaryn-dropbin": { noLedger } } });
  const base = { userId: "u", selfId: "u", item: { system: { quantity: 1 } }, characterType: "character", isPile: () => false, options: {} };
  for (const v of ["true", 1, false, undefined]) {
    assert.equal(core.keepsLedger(marked(v)), true, String(v));
    assert.equal(core.shouldCaptureDelete({ ...base, actor: marked(v) }), true, String(v));
  }
  assert.equal(core.keepsLedger(marked(true)), false);
  assert.equal(core.shouldCaptureDelete({ ...base, actor: marked(true) }), false);
  assert.deepEqual([{ flags: {} }, {}, null].map(core.keepsLedger), [true, true, true]);
});

test("0.4.0: isDeadActor — the shared rule, bare (the full twin table is in corpses.test)", () => {
  const npc = (value, extra = {}) => ({ type: "npc", system: { attributes: { hp: { value, max: 67 } }, ...extra } });
  assert.equal(core.isDeadActor(npc(0)), true, "unimportant NPC at 0");
  assert.equal(core.isDeadActor(npc(0, { traits: { important: true } })), false, "Important NPC at 0 is dying");
  assert.equal(core.isDeadActor({ ...npc(0, { traits: { important: true } }), statuses: new Set(["dead"]) }), true, "with Dead it is dead");
  assert.equal(core.isDeadActor({ type: "character", statuses: new Set(), system: { attributes: { hp: { value: 0, max: 9 } } } }), false, "a PC at 0");
  assert.equal(core.isDeadActor(null), false);
});

test("0.4.0: footprintHolds — left/top edges in, right/bottom out; fadeAlpha", () => {
  const r = { x: 100, y: 200, w: 100, h: 100 };
  assert.equal(core.footprintHolds(r, 100, 200), true);
  assert.equal(core.footprintHolds(r, 150, 250), true);
  assert.equal(core.footprintHolds(r, 200, 250), false, "right edge belongs to the next square");
  assert.equal(core.footprintHolds(r, 150, 300), false, "bottom edge too");
  assert.equal(core.footprintHolds(r, 99.9, 250), false);
  assert.equal(core.footprintHolds(null, 150, 250), false);
  assert.deepEqual([core.fadeAlpha(true), core.fadeAlpha(false), core.FADE_ALPHA], [0.2, 1, 0.2]);
  assert.equal(core.EYE_KEY, "pdLootEye");
});
