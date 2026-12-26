// items-journal-28 (additive): list(n, {brief}), restoreResult (no toasts, coded reasons), inspect(ref),
// selftest. The legacy list/restore shapes stay pinned by glue.test.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { makeDoc, stubId } from "./kit/foundry-stub.mjs";
import { maxDepth } from "./kit/harness.mjs";
import { GM, PLAYER, addScene, dropbinWorld, ip, makeActor } from "./fixtures/world.mjs";

mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.UTC(2026, 9, 11, 12) });

const MOD = "pentaryn-dropbin";
const F = await dropbinWorld();
const ann = makeActor(F, { id: "actorAnn00000001", name: "Ann" },
  { items: [{ id: "itemSword0000001", name: "Sword", type: "weapon", system: { quantity: 1, description: { value: "long text" } } }] });
const gob = makeActor(F, { id: "actorGob00000001", name: "Goblin", type: "npc", system: { attributes: { hp: { value: 0, max: 7 } } } });
Object.assign(gob, { statuses: new Set() });
const scene = addScene(F, { id: "sceneOne00000001", name: "Crypt", tokens: [
  { id: "tokGob0000000001", name: "Goblin", actorId: gob.id, sight: { enabled: false },
    flags: { [MOD]: { corpse: true, sight: true, ownership: null }, ...ip({ enabled: true, type: "pile" }) } },
  { id: "tokGob0000000002", name: "Goblin Archer", actorId: gob.id, sight: { enabled: true }, flags: {} },
] });
canvas.scene = scene;

await import("../dropbin.mjs");
F.fire("init");
F.fire("socketlib.ready");
F.fire("ready");
const flush = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};
await flush();
const api = game.pentaryn.dropbin;
const quiet = async fn => {
  const keep = console.log;
  console.log = () => {};
  try { return await fn(); } finally { console.log = keep; }
};
await quiet(async () => {
  Hooks.callAll("item-piles-dropItem", { actor: ann }, scene.tokens.get("tokGob0000000001"), [{ item: ann.items.get("itemSword0000001"), quantity: -1 }], { x: 1, y: 2 });
  await flush();
});

test("list(n, {brief: true}): the nine keys in order, no item source; list(n) unchanged", () => {
  const [b] = api.list(1, { brief: true });
  assert.deepEqual(Object.keys(b), ["n", "iso", "reason", "itemName", "itemType", "quantity", "fromActorName", "sceneName", "pileUuid"]);
  assert.deepEqual([b.n, b.reason, b.itemName, b.quantity, b.fromActorName, b.sceneName], [1, "drop", "Sword", 1, "Ann", "Crypt"]);
  assert.equal(api.list(1)[0].item.system.description.value, "long text");
  assert.deepEqual(api.list(1, {}), api.list(1));
});

test("dropbin-R2: list(n, null) is list(n), not a destructuring TypeError", () => {
  assert.deepEqual(api.list(1, null), api.list(1));
});

test("restoreResult: coded refusals, no toasts; success returns the item and actor", async () => {
  const from = F.calls.length;
  F.become({ userId: PLAYER });
  assert.deepEqual(await api.restoreResult(1), { ok: false, reason: "not-gm" });
  F.become({ userId: GM });
  assert.deepEqual(await api.restoreResult(99), { ok: false, reason: "no-entry" });
  F.game.actors.delete(ann.id);
  assert.deepEqual(await api.restoreResult(1), { ok: false, reason: "no-actor" });
  F.game.actors.set(ann.id, ann);
  const ok = await api.restoreResult(1);
  assert.equal(ok.ok, true);
  assert.equal(ok.item.name, "Sword");
  assert.equal(ok.actor, ann);
  assert.deepEqual(F.calls.slice(from).filter(c => c.op === "notify"), [], "no toasts");
});

test("restore()'s no-actor refusal still toasts and returns that Notification", async () => {
  F.game.actors.delete(ann.id);
  const r = await api.restore(1);
  F.game.actors.set(ann.id, ann);
  assert.equal(r.message, "Drop bin: cannot find an actor to restore #1 onto.");
});

test("inspect(token): our corpse, its saved sight and ownership, Item Piles data; depth ≤ 4", () => {
  const out = api.inspect("tokGob0000000001");
  assert.deepEqual(out, {
    token: { documentName: "Token", id: "tokGob0000000001", uuid: out.token.uuid, name: "Goblin" },
    actor: { documentName: "Actor", id: gob.id, uuid: gob.uuid, name: "Goblin" },
    dead: true, summoned: false, corpse: true, noLoot: false, pile: { enabled: true, type: "pile" },
    saved: { sight: true, ownership: null },
  });
  assert.ok(maxDepth(out) <= 4);
  assert.equal(api.inspect("Goblin Archer").corpse, false);
});

test("inspect(actor): its corpse tokens across scenes; a miss throws NOT_FOUND", () => {
  const out = api.inspect(gob);
  assert.deepEqual([out.actor.id, out.dead, out.noLoot, out.corpses.map(c => c.token.id)], [gob.id, true, false, ["tokGob0000000001"]]);
  assert.throws(() => api.inspect("Nobody At All"), /NOT_FOUND/);
});

test("selftest passes on a healthy load", () => {
  const out = api.selftest();
  assert.equal(out.ok, true, JSON.stringify(out.checks));
});

test("inspect(uuid): an Actor UUID gives the actor shape, a Token UUID the token shape; another type is BAD_ARGS", () => {
  const out = api.inspect(gob.uuid);
  assert.deepEqual([out.actor.id, out.dead, out.noLoot, out.corpses.map(c => c.token.id)], [gob.id, true, false, ["tokGob0000000001"]]);
  assert.deepEqual(api.inspect(gob.uuid), api.inspect(gob));
  const tok = scene.tokens.get("tokGob0000000001");
  assert.deepEqual(api.inspect(tok.uuid), api.inspect("tokGob0000000001"));
  assert.throws(() => api.inspect(scene.uuid), /BAD_ARGS/);
});

test("restoreResult: a vetoed create ([] from createEmbeddedDocuments) is not-created; restore() toasts an error", async () => {
  const keep = Object.getOwnPropertyDescriptor(ann, "createEmbeddedDocuments");
  ann.createEmbeddedDocuments = async () => [];
  try {
    assert.deepEqual(await api.restoreResult(1), { ok: false, reason: "not-created" });
    const from = F.calls.length;
    const r = await api.restore(1);
    assert.equal(r.message, "Drop bin: #1 was not restored; the item was not created (another module may have refused it).");
    assert.deepEqual(F.calls.slice(from).filter(c => c.op === "notify").map(c => c.level), ["error"]);
  } finally {
    if (keep) Object.defineProperty(ann, "createEmbeddedDocuments", keep);
    else delete ann.createEmbeddedDocuments;
  }
});

test("dropbin-R3: an explicit target that does not resolve is no-actor; a TokenDocument or a UUID resolves to its actor", async () => {
  const tok = scene.tokens.get("tokGob0000000001");
  for (const bad of ["nobody", "Actor.nope000000000001", "Scene.sceneOne00000001.Token.nope000000000001", scene.uuid, 7, {}]) {
    assert.deepEqual(await api.restoreResult(1, bad), { ok: false, reason: "no-actor" }, String(bad));
  }
  const from = F.calls.length;
  const r = await api.restore(1, "nobody");
  assert.equal(r.message, "Drop bin: cannot find an actor to restore #1 onto.");
  assert.equal(F.calls.slice(from).filter(c => c.op === "createEmbeddedDocuments").length, 0, "nothing created");
  for (const target of [tok, gob.uuid, tok.uuid, gob, gob.id, "Goblin"]) {
    const ok = await api.restoreResult(1, target);
    assert.equal(ok.ok, true, String(target?.uuid ?? target));
    assert.equal(ok.actor, gob, String(target?.uuid ?? target));
  }
  for (const none of [null, undefined]) assert.equal((await api.restoreResult(1, none)).actor, ann);
});

test("dropbin-R5: a throwing create or an entry with no item source is not-created (one prefixed warning), never a rejection", async () => {
  const warns = [];
  const keepWarn = console.warn;
  console.warn = (...a) => warns.push(a);
  const keep = Object.getOwnPropertyDescriptor(ann, "createEmbeddedDocuments");
  ann.createEmbeddedDocuments = async () => { throw new Error("server refused"); };
  try {
    assert.deepEqual(await api.restoreResult(1), { ok: false, reason: "not-created" });
    assert.equal(warns.length, 1, JSON.stringify(warns));
    assert.match(String(warns[0][0]), /^pentaryn-dropbin \| /);
    const r = await api.restore(1);
    assert.equal(r.message, "Drop bin: #1 was not restored; the item was not created (another module may have refused it).");
  } finally {
    console.warn = keepWarn;
    if (keep) Object.defineProperty(ann, "createEmbeddedDocuments", keep);
    else delete ann.createEmbeddedDocuments;
  }

  const entry = api.get(1);
  const item = entry.item;
  entry.item = null;
  const from = F.calls.length;
  try {
    assert.deepEqual(await api.restoreResult(1), { ok: false, reason: "not-created" });
    assert.equal(F.calls.slice(from).filter(c => c.op === "createEmbeddedDocuments").length, 0, "nothing created");
    const r = await api.restore(1);
    assert.equal(r.message, "Drop bin: #1 was not restored; the item was not created (another module may have refused it).");
  } finally {
    entry.item = item;
  }
  assert.equal((await api.restoreResult(1)).ok, true);
});

test("dropbin-EC-9: inspect by a name several tokens share throws AMBIGUOUS (kept, documented); a sceneId, uuid or id picks one", async () => {
  const two = addScene(F, { id: "sceneTwo00000001", name: "Vault", tokens: [
    { id: "tokGob0000000003", name: "Goblin", actorId: gob.id, sight: { enabled: true }, flags: {} },
  ] });
  try {
    assert.throws(() => api.inspect("Goblin"), /AMBIGUOUS/);
    assert.equal(api.inspect("Goblin", { sceneId: scene.id }).token.id, "tokGob0000000001");
    assert.equal(api.inspect("Goblin", { sceneId: two.id }).token.id, "tokGob0000000003");
    assert.equal(api.inspect("tokGob0000000003").token.id, "tokGob0000000003");
    assert.equal(api.inspect(gob).actor.id, gob.id, "the actor itself is never ambiguous");
  } finally {
    F.game.scenes.delete(two.id);
  }
  const row = api.describe().methods.find(m => m.path === "inspect");
  assert.match(row.params[0].doc, /AMBIGUOUS/, "the ref doc names the AMBIGUOUS throw");
  assert.deepEqual(row.params.map(p => p.name), ["ref", "opts"], "M8: the opts {sceneId} param is declared");
  assert.equal(row.params[1].optional, true);
  const { readFileSync } = await import("node:fs");
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.match(readme, /several tokens of that name throw `AMBIGUOUS`/, "README documents the AMBIGUOUS throw");
});

/* ── LEDG6 [declared]: restore looks first, and keeps the item's id ─────────────────────────────── */

const T = Date.now();
/** Actors whose sheets hold what is created, as the server does it: the id kept on request only, one of a kind. */
const sheetActor = (id, items = []) => {
  const actor = makeActor(F, { id, name: id }, { items: items.map(i => ({ _id: i.id, type: "loot", _stats: { createdTime: 0 }, ...i, system: { quantity: 1, ...i.system } })) });
  actor.createEmbeddedDocuments = async (type, list, options) => (await null, list).map(d => {
    const newId = options?.keepId && d._id ? d._id : stubId("new");
    if (actor.items.has(newId)) throw new Error(`The _id [${newId}] already exists`);
    const item = makeDoc(type, { ...d, id: newId, _id: newId, _stats: { createdTime: Date.now() } }, { parent: actor, collection: actor.items });
    actor.items.set(newId, item);
    return item;
  });
  return actor;
};
/** Put these rows on the ledger (numbers from 1) with fresh actors; everything goes again after. */
async function withRows(rows, actors, fn) {
  const keep = game.settings.get(MOD, "log");
  const made = actors.map(([id, items]) => sheetActor(id, items));
  await game.settings.set(MOD, "log", rows.map((r, i) => ({ n: i + 1, t: T, reason: "delete", fromActorId: "bea", fromActorUuid: "Actor.bea", pileUuid: null,
    itemName: r.item.name, itemType: "loot", quantity: 1, ...r, item: { type: "loot", system: { quantity: 1 }, ...r.item } })));
  try {
    await fn(...made);
  } finally {
    for (const a of made) F.game.actors.delete(a.id);
    await game.settings.set(MOD, "log", keep);
  }
}
const lamp = { _id: "itemLamp00000001", name: "Lamp" };
const refusedAt = (r, actor, item) => {
  assert.deepEqual([r.ok, r.reason, r.where?.actor?.id, r.where?.item?.id], [false, "already-there", actor.id, item]);
};

test("LEDG6: the same number twice makes one item, under its old id; restore() says where it is", async () => {
  await withRows([{ item: lamp }], [["bea"]], async bea => {
    const made = await api.restoreResult(1);
    assert.deepEqual([made.ok, made.item.id, made.item.flags[MOD].restored], [true, lamp._id, 1]);
    refusedAt(await api.restoreResult(1), bea, lamp._id);
    const said = await api.restore(1);
    assert.deepEqual([said.level, said.message], ["error", "Drop bin: #1 was not restored. Lamp is already with bea."]);
    assert.equal(bea.items.size, 1);
    assert.equal(game.settings.get(MOD, "log")[0].item.flags, undefined, "the row itself is not touched");
  });
});

test("LEDG6: restored on one sheet, handed on with a new id, asked for on another: refused by the mark", async () => {
  await withRows([{ item: lamp }], [["bea"], ["cid"], ["dov", [{ id: "itemOther0000001", name: "Lamp", flags: { [MOD]: { restored: 1 } } }]]], async (bea, cid, dov) => {
    refusedAt(await api.restoreResult(1, "cid"), dov, "itemOther0000001");
    assert.equal(cid.items.size, 0);
  });
});

test("LEDG6: what still lies in its pile is not restored, the pile given as a token or an actor", async () => {
  const hole = addScene(F, { id: "sceneHole0000001", tokens: [{ id: "tokPit0000000001", name: "Pit", actorId: "pit" }] });
  await withRows([{ reason: "drop", pileUuid: hole.tokens.get("tokPit0000000001").uuid, item: lamp }, { reason: "drop", pileUuid: "Actor.pit", item: lamp }], [["bea"], ["pit", [{ ...lamp, id: lamp._id }]]], async (bea, pit) => {
    refusedAt(await api.restoreResult(1), pit, lamp._id);
    refusedAt(await api.restoreResult(2), pit, lamp._id);
    assert.equal(bea.items.size, 0);
  });
  F.game.scenes.delete(hole.id);
});

test("LEDG6: handed to somebody else at that moment: refused; a like thing he had before: restored", async () => {
  for (const [createdTime, there] of [[T - 2000, true], [T - 86400000, false]]) {
    await withRows([{ item: lamp }], [["bea"], ["cid", [{ id: "itemOther0000001", name: "Lamp", _stats: { createdTime } }]]], async (bea, cid) => {
      const r = await api.restoreResult(1);
      if (there) refusedAt(r, cid, "itemOther0000001");
      else assert.equal(r.ok, true);
      assert.equal(bea.items.size, there ? 0 : 1);
    });
  }
});

test("LEDG6: a gift under its old id is found however long ago, and a delete that did not go through too", async () => {
  await withRows([{ item: lamp }], [["bea"], ["cid", [{ ...lamp, id: lamp._id, _stats: { createdTime: T + 86400000 } }]]], async (bea, cid) => refusedAt(await api.restoreResult(1), cid, lamp._id));
  await withRows([{ item: lamp }], [["bea", [{ ...lamp, id: lamp._id }]]], async bea => refusedAt(await api.restoreResult(1), bea, lamp._id));
});

test("LEDG6: part of a stack dropped, the rest on the sheet under that id: restored with a new one, once", async () => {
  await withRows([{ reason: "drop", pileUuid: "Scene.gone.Token.gone", item: lamp }], [["bea", [{ ...lamp, id: lamp._id, system: { quantity: 3 } }]]], async bea => {
    const r = await api.restoreResult(1);
    assert.equal(r.ok, true);
    assert.notEqual(r.item.id, lamp._id);
    refusedAt(await api.restoreResult(1), bea, r.item.id);
    assert.equal(bea.items.size, 2);
  });
});

test("LEDG6: a bag and what was in it belong together again, whichever comes first", async () => {
  const bag = { item: { _id: "itemBag000000001", name: "Bag", type: "container" } };
  const inside = { item: { _id: "itemRope00000001", name: "Rope", system: { quantity: 1, container: "itemBag000000001" } } };
  for (const order of [[1, 2], [2, 1]]) await withRows([bag, inside], [["bea"]], async bea => {
    for (const n of order) assert.equal((await api.restoreResult(n)).ok, true);
    assert.equal(bea.items.get("itemRope00000001").system.container, bea.items.getName("Bag").id);
  });
});

test("LEDG6: force makes a copy in every case, through restore() too", async () => {
  await withRows([{ item: lamp }], [["bea", [{ ...lamp, id: lamp._id }]]], async bea => {
    assert.equal((await api.restoreResult(1, null, { force: true })).ok, true);
    assert.equal((await api.restore(1, "bea", { force: true })).name, "Lamp");
    assert.equal(bea.items.size, 3);
  });
});

test("LEDG6: two GM pages restore the same row at once: the server refuses the second, one item", async () => {
  await withRows([{ item: lamp }], [["bea"]], async bea => {
    const keepWarn = console.warn;
    console.warn = () => {};
    try {
      // both looked before either was there
      const both = await Promise.all([api.restoreResult(1), api.restoreResult(1)]);
      assert.deepEqual(both.map(r => r.reason ?? "ok"), ["ok", "not-created"]);
    } finally {
      console.warn = keepWarn;
    }
    assert.equal(bea.items.size, 1);
  });
});
