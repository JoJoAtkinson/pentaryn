// The published API: rows ↔ implementations, the describe/surface/queries goldens, the reads that
// work from flags alone, the reads over a party cut, and how a write travels to the GM and back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundry, makeDoc } from "./kit/foundry-stub.mjs";
import { maxDepth, normaliseDescribe, pinJSON } from "./kit/harness.mjs";
import { IDS, world } from "./fixtures/world.mjs";
import { member, party, rawItem } from "./fixtures/party.mjs";
import { MODULE, REFUSALS, checkShare, itemOf, markerList } from "../stash-core.mjs";
import { MANIFEST } from "../api-manifest.mjs";
import { KEYBINDINGS, SETTINGS } from "../settings.mjs";
import { buildApiFor } from "../api.mjs";
import { buildApi, surfaceOf } from "../lib/api.mjs";

const F = await installFoundry(world(MODULE));
const audit = [];
console.info = (line, fields) => audit.push([line, fields]);
await import("../stash.mjs");
F.fire("init");
F.fire("setup");
F.fire("ready");
const api = game.modules.get(MODULE).api;
const RELAYED = MANIFEST.rows.filter(r => r.relay).map(r => r.path);
const at = path => path.split(".").reduce((o, k) => o?.[k], api);
const code = async fn => { try { await fn(); return "ok"; } catch (e) { return e.code ?? e.message; } };

/** The API over these pieces instead of the features' own. */
function apiWith(exposed) {
  const ctx = { log: { info() {}, error() {}, traces: () => [] }, reg: { ids: () => [{ name: "x", label: "x" }] }, setting: () => 9, contributions: [], exposed, uninstall() {} };
  return buildApiFor(ctx);
}

test("every described method is a function on the API", () => {
  for (const { path } of api.describe().methods) assert.equal(typeof at(path), "function", path);
});

test("drift fails at build: a manifest row without an implementation", () => {
  assert.throws(() => buildApi(MANIFEST, {}), /has no implementation/);
});

test("describe() equals golden/describe.json (version, kit, published and patch routes excluded)", () => {
  pinJSON("describe", normaliseDescribe(api.describe()), import.meta.url);
});

test("surface equals golden/surface.json", () => {
  pinJSON("surface", surfaceOf(api), import.meta.url);
});

test("every relayed write is a query with a dry run and a coded refusal list; the payload is pinned", async () => {
  const rows = MANIFEST.rows.filter(r => r.writes && r.path !== "resume");
  assert.deepEqual(rows.map(r => r.path), RELAYED);
  assert.ok(rows.every(r => r.relay && r.query && r.dryRun));
  assert.deepEqual(Object.keys(CONFIG.queries).sort(), RELAYED.map(p => `${MODULE}.${p}`).sort());
  const claim = CONFIG.queries[`${MODULE}.claim`];
  pinJSON("queries", {
    claim: await claim({ requestId: "request000000001", item: "Actor.x.Item.y" }, { user: game.users.get(IDS.uSol) }),
    claimNoRequestId: await claim({ item: "Actor.x.Item.y" }, { user: game.users.get(IDS.uSol) }),
  }, import.meta.url);
});

test("inspect: plain JSON, depth ≤ 4; a player sees only what a character of theirs knows", async () => {
  const mira = api.inspect(IDS.mira);
  assert.ok(maxDepth(mira) <= 4);
  assert.deepEqual(JSON.parse(JSON.stringify(mira)), mira);
  assert.deepEqual(mira.shared.map(i => [i.name, i.group]), [["Odd Band", "unidentified"]]);
  assert.deepEqual(mira.markers, [{ id: "983", name: "Rope", type: "consumable" }]);
  assert.equal(mira.root, IDS.mira);
  const asSol = api.inspect(IDS.dell, { as: IDS.uSol }), asBram = api.inspect("Dell", { as: IDS.uBram });
  assert.deepEqual([asSol.shared.length, asSol.markers], [0, null]);
  assert.deepEqual(asBram.shared.map(i => i.name), ["Backpack"]);
  assert.equal(await code(() => api.inspect("Bra")), "NOT_FOUND");
  assert.equal(await code(() => api.inspect("Mira")), "AMBIGUOUS");
  assert.equal(await code(() => api.inspect(42)), "BAD_ARGS");
});

test("item: one sheet row, from its own flags and its bag's", () => {
  const item = (hero, id) => api.item(`Actor.${IDS[hero]}.Item.${id}`);
  const rope = item("bram", "Rope000000000000");
  assert.deepEqual([rope.shared, rope.inherited, rope.mine, rope.group, rope.canShare.ok, rope.canUnshare.ok, rope.knownBy.length], [true, false, true, "gear", true, true, 4]);
  const roll = item("dell", "Bedroll000000000");
  assert.deepEqual([roll.shared, roll.inherited, roll.canUnshare], [true, true, { ok: false, code: "IN_SHARED_BAG", reason: "It is in Backpack, which is shared. Take it out first." }]);
  assert.deepEqual(item("dell", "Cloak00000000000").canShare, { ok: false, code: "TAKE_IT_OFF", reason: "Take it off first: something equipped or attuned cannot be shared." });
  assert.equal(item("bram", "Claws00000000000").canShare.code, "NOT_STASHABLE");
  assert.equal(item("mira", "RingofSecrets000").name, "Odd Band");
  assert.equal(item("bram", "LoveLetter000000").isNew, false);
});

test("item: a sync's copy of a thing given away offers no Share", () => {
  const { stashable, shared, canShare } = api.item(`Actor.${IDS.mira}.Item.Rope000000000000`);
  assert.deepEqual([stashable, shared, canShare], [true, false, { ok: false, code: "SYNC_COPY", reason: "D&D Beyond put back a copy of something already given away. That copy will be removed in a moment." }]);
});

test("item: offers Share exactly when the GM would take it", () => {
  let asked = 0;
  for (const key of ["bram", "dell", "mira"]) {
    const actor = game.actors.get(IDS[key]), items = actor.items.map(i => itemOf(i));
    const cut = { enabled: true, members: [member(key, { items, markers: markerList(actor.flags[MODULE]?.markers) })], scenes: {} };
    for (const { id } of items) {
      const mine = api.item(`Actor.${IDS[key]}.Item.${id}`);
      if (!mine.stashable || mine.shared) continue;
      asked += 1;
      const gm = checkShare(cut, { actor: IDS[key], item: id }, { sender: { id: IDS.gm, isGM: true } });
      assert.equal(mine.canShare.code, gm.code ?? null, id);
    }
  }
  assert.equal(asked, 3);
});

test("item: a loose thing costs one cut, a bag and what is in one the whole inventory", () => {
  const actor = game.actors.get(IDS.dell), real = actor.items;
  const inBag = (name, container, over = {}) => makeDoc("Item", { id: name.padEnd(16, "0"), ...rawItem(name, { container, ...over }) }, { parent: actor });
  const docs = [...real, inBag("Pouch", "Backpack00000000", { type: "container" }), inBag("Gem", "Pouch00000000000")];
  let reads = 0;
  actor.items = new Proxy(docs, { get: (o, k) => { if (k === Symbol.iterator) reads += 1; return Reflect.get(o, k); } });
  try {
    const seen = name => { reads = 0; const r = api.item(docs.find(d => d.name === name)); return [r.shared, r.inherited, r.canShare.code, r.canUnshare.code, r.knownBy.length, reads]; };
    assert.deepEqual(seen("Cloak"), [false, false, "TAKE_IT_OFF", null, 0, 0]);
    assert.deepEqual(seen("Bedroll"), [true, true, null, "IN_SHARED_BAG", 2, 1]);
    assert.deepEqual(seen("Gem"), [true, true, null, "IN_SHARED_BAG", 2, 1], "a bag in a shared bag");
    assert.deepEqual(seen("Backpack"), [true, false, null, null, 2, 1]);
  } finally {
    actor.items = real;
  }
});

test("markers.plan: from the actor's flags; only a sync's own list clears", () => {
  const copy = { item: "Rope000000000000", marker: "983", name: "Rope" };
  assert.deepEqual(api.markers.plan(IDS.mira), { remove: [copy], clear: [] });
  assert.deepEqual(api.markers.plan(IDS.mira, { ddbCharacter: { source: { ddb: { character: { inventory: [{ id: 1 }] } } } } }), { remove: [copy], clear: [{ marker: "983", why: "gone" }] });
  assert.deepEqual(api.markers.plan(IDS.mira, { inventory: [983] }).clear, []);
  assert.deepEqual(api.markers.plan(IDS.bram), { remove: [], clear: [] });
});

test("with a party cut the reads answer, in sentences, for the caller's own character", () => {
  const live = apiWith({ partyCut: () => party(), pileCut: () => null });
  F.become({ userId: IDS.uBram });
  try {
    const v = live.view();
    assert.equal(v.viewer, IDS.bram);
    assert.deepEqual(v.groups.map(g => [g.title, g.count]), [["Unidentified", 1], ["Potions & scrolls", 1], ["Weapons & armor", 0], ["Magic items & wands", 1], ["Tools & gear", 2], ["Treasure", 1]]);
    assert.equal(v.rows.find(r => r.name === "Cloak of Eyes").claim.reason, "Dell is using it.");
    assert.equal(live.view({ actor: IDS.sol }).viewer, IDS.sol);
    assert.deepEqual(live.reach().inReach, [IDS.bram, IDS.dell, IDS.mira, IDS.sol]);
    assert.deepEqual(live.canLoot({ pile: "x" }).share, { ok: false, code: "NOT_A_PILE", reason: "There is nothing here to loot." });
    assert.deepEqual(live.history(), []);
    const off = apiWith({ partyCut: () => party({ members: party().members.map(m => ({ ...m, online: m.id === IDS.bram })) }) }).view();
    assert.equal(off.carriers[1].reachText, "Dell is not here today.");
    assert.equal(apiWith({ partyCut: () => party({ enabled: false }) }).view().message, "Pinning is switched off, so there is no party. Ask the GM to switch it on.");
  } finally {
    F.become({ userId: IDS.gm });
  }
  assert.equal(live.view().viewer, null, "a GM without a character looks at all of it");
});

test("a row's weight follows dnd5e's currency-weight setting", () => {
  const live = apiWith({ partyCut: () => party() });
  const purse = () => live.view().rows.find(r => r.name === "Party Purse").weight;
  assert.equal(purse(), 2);
  const { get } = game.settings;
  game.settings.get = (scope, key) => (`${scope}.${key}` === "dnd5e.currencyWeight" ? false : get.call(game.settings, scope, key));
  try { assert.equal(purse(), 0); } finally { game.settings.get = get; }
});

test("a write travels: documents as uuids, a request id and time made once, the sender core vouches for", async () => {
  const seen = [];
  const moves = { claim: async (request, by) => { seen.push([request, by]); return { ok: true, item: "Actor.a.Item.b" }; }, tell: async () => ({ ok: false, code: "OUT_OF_REACH", data: { name: "Bram", reach: "NO_SIGHT" } }),
    share: async () => { throw new Error("disk full"); } };
  const live = apiWith({ moves });
  const mine = { ...CONFIG.queries };
  for (const path of RELAYED) CONFIG.queries[`${MODULE}.${path}`] = async (d, ctx) => (path.split(".").reduce((o, k) => o[k], live))(d, ctx);
  F.become({ userId: IDS.uBram });
  try {
    const rope = game.actors.get(IDS.bram).items[0];
    assert.deepEqual(await live.claim({ item: rope, actor: game.actors.get(IDS.bram), quantity: 2 }), { ok: true, item: "Actor.a.Item.b" });
    const [request, by] = seen[0];
    assert.deepEqual([request.item, request.actor, request.quantity, request.dryRun], [rope.uuid, `Actor.${IDS.bram}`, 2, false]);
    assert.match(request.requestId, /^[A-Za-z0-9]{16}$/);
    assert.deepEqual(by.sender, { id: IDS.uBram, name: "Player Bram", isGM: false });
    assert.deepEqual([by.asked, Math.abs(by.now - Date.now()) < 5000], [by.now, true]);
    await live.claim({ item: rope, requestId: "request000000001" });
    assert.equal(seen[1][0].requestId, "request000000001", "a repeat keeps its id");
    assert.deepEqual(await live.tell({}), { ok: false, code: "OUT_OF_REACH", reason: "Bram is out of sight.", data: { name: "Bram", reach: "NO_SIGHT" } });
    const said = [];
    const { error } = console;
    console.error = (...a) => said.push(a);
    assert.deepEqual(await live.share({ items: [rope] }), { ok: false, code: "INTERNAL", reason: "disk full" });
    console.error = error;
    game.users.get(IDS.gm).active = false;
    assert.deepEqual(await live.claim({ item: rope }), { ok: false, code: "NO_GM", reason: "No GM connected.", data: { what: "claim" } });
  } finally {
    Object.assign(CONFIG.queries, mine);
    game.users.get(IDS.gm).active = true;
    F.become({ userId: IDS.gm });
  }
});

test("every answered write leaves one audit line with the sender", async () => {
  audit.length = 0;
  await api.claim({ requestId: "request000000009", item: "x" });
  await api.resume();
  assert.deepEqual(audit, [[`${MODULE} | claim`, { ids: ["request000000009"], by: IDS.gm, ok: false, code: "BAD_ARGS" }]]);
});

test("resume is the GM's; a refusal always has a sentence", async () => {
  F.become({ userId: IDS.uSol });
  assert.equal((await api.resume()).code, "NOT_GM");
  F.become({ userId: IDS.gm });
  assert.deepEqual([...new Set(Object.values(REFUSALS))].length, Object.keys(REFUSALS).length);
  for (const key of Object.values(REFUSALS)) assert.notEqual(_loc(key), key);
});

test("described settings are exactly the SETTINGS table; errors include ours", () => {
  assert.deepEqual(api.describe().settings.map(s => s.key), SETTINGS.map(r => r.key));
  assert.deepEqual(Object.keys(api.settings()), SETTINGS.map(r => r.key));
  assert.ok(api.describe().errors.includes("ALREADY_TAKEN") && api.describe().errors.includes("NOT_FOUND"));
});

test("the key opens the window", () => {
  const seen = [];
  const real = game.modules.get(MODULE).api;
  game.modules.get(MODULE).api = { open: o => seen.push(o) };
  assert.equal(KEYBINDINGS[0].onDown(), true);
  game.modules.get(MODULE).api = real;
  assert.equal(seen.length, 1);
});

test("selftest: a D&D Beyond character in the party, and nothing that removes what a sync puts back", () => {
  const { get } = game.settings, LABEL = "pentaryn-importer removes what a sync puts back";
  let on;
  game.settings.get = (scope, key) => {
    if (`${scope}.${key}` !== "pentaryn-importer.ddbCorrections") return get.call(game.settings, scope, key);
    if (on === undefined) throw new Error("not registered");
    return on;
  };
  const row = members => apiWith({ partyCut: () => party({ members }), checks: () => [] }).selftest().checks.find(c => c.label === LABEL).ok;
  try {
    for (const [now, want] of [[undefined, false], [false, false], [true, true]]) {
      on = now;
      assert.deepEqual([row([member("bram"), member("mira", { ddb: true })]), row([member("bram")])], [want, true], String(now));
    }
  } finally {
    game.settings.get = get;
  }
});

test("selftest names exactly what is missing, and a live D&D Beyond sync", () => {
  const failing = out => out.checks.filter(c => !c.ok).map(c => c.label);
  assert.deepEqual(failing(api.selftest()), ["pentaryn-pins is there", "item-piles can be read"]);
  game.actors.get(IDS.mira).flags.ddbimporter.activeUpdate = true;
  const sync = api.selftest().checks.at(-1);
  assert.deepEqual([sync.ok, sync.detail], [false, "Mira"]);
  delete game.actors.get(IDS.mira).flags.ddbimporter.activeUpdate;
});
