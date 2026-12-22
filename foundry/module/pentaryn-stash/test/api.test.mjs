// The published API: rows ↔ implementations, the describe/surface/queries goldens, the reads that
// work from flags alone, the reads over a party cut, and how a write travels to the GM and back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundry } from "./kit/foundry-stub.mjs";
import { maxDepth, normaliseDescribe, pinJSON } from "./kit/harness.mjs";
import { IDS, world } from "./fixtures/world.mjs";
import { party } from "./fixtures/party.mjs";
import { MODULE, REFUSALS } from "../stash-core.mjs";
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

/** The API as it is once S2 and S3 have exposed their pieces. */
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

test("not built yet: reads throw it, writes return it, nobody else's error is hidden", async () => {
  const bare = apiWith({}), has = path => path.split(".").reduce((o, k) => o[k], bare);
  for (const path of ["view", "reach", "canLoot", "history"]) assert.equal(await code(() => has(path)()), "NOT_BUILT", path);
  for (const path of [...RELAYED, "open", "resume"]) {
    const out = await has(path)({ requestId: "request000000001" }, RELAYED.includes(path) ? { user: game.user } : undefined);
    assert.deepEqual([out.ok, out.code, out.reason], [false, "NOT_BUILT", "This part of the party stash is not built yet."], path);
  }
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
    assert.ok(Math.abs(by.now - Date.now()) < 5000);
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

test("selftest names exactly what is missing, and a live D&D Beyond sync", () => {
  const failing = out => out.checks.filter(c => !c.ok).map(c => c.label);
  assert.deepEqual(failing(api.selftest()), ["pentaryn-pins is there", "the window is built", "item-piles can be read"]);
  game.actors.get(IDS.mira).flags.ddbimporter.activeUpdate = true;
  const sync = api.selftest().checks.at(-1);
  assert.deepEqual([sync.ok, sync.detail], [false, "Mira"]);
  delete game.actors.get(IDS.mira).flags.ddbimporter.activeUpdate;
});
