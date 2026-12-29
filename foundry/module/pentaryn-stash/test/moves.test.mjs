// The writes on the GM, through the module's own code: a server, tabs with their own copy of the world,
// and a virtual clock (fixtures/table.mjs). What moves, what is refused, who is told.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DAY, IDS, NOW, rawItem, shared, wall } from "./fixtures/party.mjs";
import { PILE_UUID, REQ, Table, itemUuid, play, sitDown, world } from "./fixtures/table.mjs";
import { LOOT_MODES, MODULE, REFUSALS, itemOf, planMarkers } from "../stash-core.mjs";
import { buildApiFor } from "../api.mjs";
import { partyCut } from "../party-adapter.mjs";
import { pileCut } from "../pile-cut.mjs";

await sitDown();
const { bram, dell, mira, sol, uBram, uDell, uMira, uSol, gm } = IDS;
const ALL = [bram, dell, mira, sol];
const potions = (n, flag, over = {}) => rawItem("Potion", { type: "consumable", subtype: "potion", quantity: n, weight: 0.5, flag, ...over });
const rope = (over = {}) => rawItem("Rope", { type: "consumable", subtype: "trinket", weight: 5, ...over });
const plate = () => rawItem("Plate", { type: "equipment", subtype: "heavy", weight: 65 });
const flagOf = item => item.flags[MODULE] ?? {};
const knowers = item => Object.keys(flagOf(item).knownBy ?? {}).sort();
const sorted = ids => [...ids].sort();

/** One GM tab and one request; the answer, and the table afterwards. */
async function one(w, path, sender, request, { before } = {}) {
  const table = new Table(world(w));
  const tab = table.open();
  before?.(tab, table);
  const [answer] = await play(table, () => tab.ask(path, sender, { requestId: REQ, ...request }));
  return { answer, table, tab };
}
const code = async (...args) => (await one(...args)).answer.code ?? "ok";

/* ── flags ─────────────────────────────────────────────────────────────── */

test("share: the flag, the date, everyone in reach, the freeze; a bag's contents are frozen without a flag", async () => {
  const items = { bram: [rawItem("Bag", { type: "container" }), rope({ container: rawItem("Bag")._id, ddb: { id: 7 } })] };
  const { answer, table } = await one({ items }, "share", uBram, { items: itemUuid("bram", "Bag") });
  assert.deepEqual(answer, { ok: true, shared: [itemUuid("bram", "Bag")], unchanged: [], refused: [], knownBy: ["Bram", "Dell", "Mira", "Sol"].map((name, i) => ({ id: ALL[i], name })) });
  const bag = table.item(bram, "Bag"), inside = table.item(bram, "Rope");
  assert.deepEqual([flagOf(bag).shared, flagOf(bag).since, knowers(bag)], [true, NOW, sorted(ALL)]);
  assert.deepEqual([bag.flags.ddbimporter, inside.flags.ddbimporter, inside.flags[MODULE]], [{ ignoreItemImport: true }, { id: 7, ignoreItemImport: true }, undefined]);
  assert.deepEqual(table.history.map(e => [e.id, e.kind, e.by, e.items, e.knownBy.length]), [[`${REQ}.0`, "shared", bram, [{ name: "Bag", quantity: 1 }], 4]]);
  assert.equal(table.world.messages.length, 0);
});

test("share: only those in connected line of sight learn of it; several at once, each with its own answer", async () => {
  const items = { bram: [rope(), rawItem("Cloak", { type: "equipment", equipped: true }), rawItem("Claws", { type: "weapon", subtype: "natural" }), potions(2, shared([bram]))] };
  const { answer, table } = await one({ items, walls: [wall(1, -9, 1, 9)] }, "share", uBram, { items: ["Rope", "Cloak", "Claws", "Potion"].map(n => itemUuid("bram", n)) });
  assert.deepEqual(knowers(table.item(bram, "Rope")), [bram]);
  assert.deepEqual([answer.shared.length, answer.unchanged.length, answer.refused.map(r => [r.code, r.reason])], [1, 1,
    [["TAKE_IT_OFF", "Take it off first: something equipped or attuned cannot be shared."], ["NOT_STASHABLE", "That cannot be shared."]]]);
});

test("unshare: the list goes, the date and the freeze stay; shared again it has its old date", async () => {
  const items = { bram: [rope({ flag: shared(ALL, NOW - 3 * DAY, { group: "arms", stamp: "old" }), ddb: { id: 7, ignoreItemImport: true } })] };
  const { answer, table, tab } = await one({ items }, "unshare", uBram, { items: [itemUuid("bram", "Rope")] });
  assert.deepEqual(answer.private, [itemUuid("bram", "Rope")]);
  assert.deepEqual(table.item(bram, "Rope").flags, { [MODULE]: { since: NOW - 3 * DAY, group: "arms", stamp: "old" }, ddbimporter: { id: 7, ignoreItemImport: true } });
  assert.deepEqual([table.history[0].kind, table.history[0].knownBy], ["private", sorted(ALL)]);
  await play(table, () => tab.ask("share", uBram, { requestId: "request000000002", items: itemUuid("bram", "Rope") }));
  assert.deepEqual([flagOf(table.item(bram, "Rope")).since, flagOf(table.item(bram, "Rope")).group], [NOW - 3 * DAY, "arms"]);
});

test("tell: everyone in reach learns all the presser knows; nobody else, nothing else; twice changes nothing", async () => {
  const items = { bram: [rope({ flag: shared([bram, dell]) })], dell: [potions(3, shared([dell, bram]))], sol: [rawItem("Gem", { flag: shared([sol]) })] };
  const walls = [wall(3, -9, 3, 9)];                                       // Sol stands apart
  const { answer, table, tab } = await one({ items, walls }, "tell", uBram, {});
  assert.deepEqual(answer, { ok: true, count: 2, who: [{ id: mira, name: "Mira" }] });
  assert.deepEqual([knowers(table.item(bram, "Rope")), knowers(table.item(dell, "Potion")), knowers(table.item(sol, "Gem"))], [sorted([bram, dell, mira]), sorted([bram, dell, mira]), [sol]]);
  assert.deepEqual(table.history.map(e => [e.kind, e.to, e.knownBy]), [["told", [mira], [bram, dell, mira]]]);
  const writes = table.writes.length;
  assert.deepEqual((await play(table, () => tab.ask("tell", uBram, { requestId: "request000000002" })))[0], { ok: true, count: 0, who: [] });
  assert.equal(table.writes.length, writes);
});

test("Move to…: for everyone, by anyone who knows it; back to the guess; in a shared bag without a flag of its own", async () => {
  const items = { bram: [rope({ flag: shared([bram, sol]) }), rawItem("Bag", { type: "container", flag: shared(ALL) }), rawItem("Gem", { container: rawItem("Bag")._id })] };
  const { answer, table, tab } = await one({ items }, "setGroup", uSol, { item: itemUuid("bram", "Rope"), group: "treasure" });
  assert.deepEqual(answer, { ok: true, item: itemUuid("bram", "Rope"), group: "treasure" });
  assert.equal(flagOf(table.item(bram, "Rope")).group, "treasure");
  await play(table, () => tab.ask("setGroup", uSol, { requestId: "request000000002", item: itemUuid("bram", "Rope"), group: null }), () => tab.ask("setGroup", uSol, { requestId: "request000000003", item: itemUuid("bram", "Gem"), group: "gear" }));
  assert.equal(flagOf(table.item(bram, "Rope")).group, undefined);
  assert.deepEqual(flagOf(table.item(bram, "Gem")), { group: "gear" });
  assert.deepEqual(table.history, []);
  assert.equal(await code({ items }, "setGroup", uDell, { item: itemUuid("bram", "Rope"), group: "gear" }), "NOT_SHARED", "Dell was never told");
});

/* ── claims ────────────────────────────────────────────────────────────── */

test("claim: the whole thing, still shared, frozen, off the giver, a line to those who know", async () => {
  const items = { bram: [rope({ flag: shared([bram, sol], NOW - DAY) })] };
  const { answer, table } = await one({ items }, "claim", uSol, { item: itemUuid("bram", "Rope") });
  const got = table.item(sol, "Rope");
  assert.deepEqual(answer, { ok: true, item: `Actor.${sol}.Item.${got._id}`, name: "Rope", quantity: 1, from: { id: bram, name: "Bram" }, to: { id: sol, name: "Sol" }, over: 0 });
  assert.equal(table.actor(bram).items.length, 0);
  assert.deepEqual([flagOf(got).shared, flagOf(got).since, knowers(got), got.flags.ddbimporter], [true, NOW - DAY, sorted([bram, sol]), { ignoreItemImport: true }]);
  assert.deepEqual(table.history.map(e => [e.kind, e.by, e.from, e.to, e.items]), [["taken", sol, bram, [sol], [{ name: "Rope", quantity: 1 }]]]);
  const [line] = table.world.messages;
  assert.equal(line.content, '<div class="pentaryn-stash pst-chat"><p>Sol took Rope from Bram.</p></div>');
  assert.deepEqual(sorted(line.whisper), sorted([uBram, uSol, gm, "bot0000000000000"]), "Dell and Mira hear nothing");
});

test("claim: part of a stack joins the same stack; over the limit is allowed and said", async () => {
  const items = { bram: [potions(5, shared(ALL))], sol: [potions(1, shared(ALL)), rawItem("Anvil", { weight: 150 })] };
  const { answer, table } = await one({ items }, "claim", uSol, { item: itemUuid("bram", "Potion"), quantity: 2 });
  assert.deepEqual([answer.quantity, answer.item, answer.over], [2, itemUuid("sol", "Potion"), 1.5]);
  assert.deepEqual([table.item(bram, "Potion").system.quantity, table.item(sol, "Potion").system.quantity, table.actor(sol).items.length], [3, 3, 2]);
  assert.ok(table.item(bram, "Potion").flags.ddbimporter.ignoreItemImport, "the part left behind is frozen too");
  assert.match(table.world.messages[0].content, /Sol took 2 × Potion from Bram\..*Sol is 1\.5 lb over their limit\./);
});

test("claim: with dnd5e's currency weight off, a purse's coins put nobody over", async () => {
  const purse = rawItem("Party Purse", { type: "container", currency: { gp: 500 }, flag: { ...shared(ALL), purse: true } });
  const items = { bram: [purse], sol: [rawItem("Anvil", { weight: 145 })] };
  const over = async settings => (await one({ items, settings }, "claim", uSol, { item: itemUuid("bram", "Party Purse") })).answer.over;
  assert.deepEqual([await over({}), await over({ "dnd5e.currencyWeight": false })], [5, 0]);
});

test("claim: a bag with its contents and coins; D&D Beyond markers on the character it left, dropped when it comes back", async () => {
  const bag = rawItem("Bag", { type: "container", currency: { gp: 9 }, flag: shared(ALL), ddb: { id: 1, definitionId: 5 } });
  const items = { mira: [bag, rope({ container: bag._id, ddb: { id: 2 } })] };
  const { table, tab } = await one({ items, actors: { mira: { flags: { ddbimporter: { importId: "x" } } } } }, "claim", uSol, { item: itemUuid("mira", "Bag") });
  const got = table.item(sol, "Bag");
  assert.equal(table.item(sol, "Rope").system.container, got._id);
  assert.equal(got.system.currency.gp, 9);
  assert.deepEqual(Object.values(table.actor(mira).flags[MODULE].markers).map(m => [m.id, m.definitionId, m.name, m.type]), [["1", "5", "Bag", "container"], ["2", null, "Rope", "consumable"]]);
  assert.equal(table.writes.filter(w => w.op.action === "delete").length, 1, "bag and contents in one delete");
  await play(table, () => tab.ask("claim", uMira, { requestId: "request000000002", item: `Actor.${sol}.Item.${got._id}` }));
  assert.deepEqual([table.actor(mira).flags[MODULE].markers, table.actor(mira).items.length, table.actor(sol).items.length], [{}, 2, 0]);
});

test("D&D Beyond: part of a stack given, the rest drunk, a sync: its fresh stack is named; all of it back, the marker goes", async () => {
  const mine = potions(5, shared(ALL), { ddb: { id: 40, definitionId: 7 } });
  const table = new Table(world({ items: { mira: [mine] }, actors: { mira: { flags: { ddbimporter: { importId: "x" } } } } })), tab = table.open();
  const claim = (n, sender, item, quantity) => play(table, () => tab.ask("claim", sender, { requestId: `request00000000${n}`, item, quantity }));
  const markers = () => table.actor(mira).flags[MODULE]?.markers ?? {};
  const plan = (...items) => planMarkers(markers(), [...table.actor(mira).items, ...items].map(i => itemOf(i)), ["40"]);
  const fresh = { ...potions(5, null, { ddb: { id: 40, definitionId: 7 } }), _id: "fromthesync00000" };
  const [[got]] = [await claim(1, uSol, itemUuid("mira", "Potion"), 3)];
  assert.deepEqual([markers()["40"].away, markers()["40"].part, plan()], [3, true, { remove: [], clear: [] }]);
  for (const w of [table.world, tab.world]) w.actors.find(a => a._id === mira).items = [];                  // she drinks her two
  assert.deepEqual(plan(fresh), { remove: [{ item: fresh._id, marker: "40", name: "Potion" }], clear: [] });
  await claim(2, uMira, got.item, 1);
  assert.deepEqual([markers()["40"].away, markers()["40"].part, plan()], [2, true, { remove: [], clear: [] }], "one is home, two are out");
  await claim(3, uMira, got.item, 2);
  assert.deepEqual([markers(), table.item(mira, "Potion").system.quantity], [{}, 3]);
  await claim(4, uSol, itemUuid("mira", "Potion").replace(mine._id, table.item(mira, "Potion")._id), 3);
  assert.deepEqual([markers()["40"].away, "part" in markers()["40"]], [3, false], "all three, and none of the old marker's words");
});

/** Mira, a D&D Beyond character, with these things; what a correction run says of her markers now. */
function ddbTable(items) {
  const table = new Table(world({ items: { mira: items }, actors: { mira: { flags: { ddbimporter: { importId: "x" } } } } })), tab = table.open();
  let n = 0;
  return { table, claim: (sender, item, quantity) => play(table, () => tab.ask("claim", sender, { requestId: `request00000000${++n}`, item, quantity })).then(([a]) => a),
    marker: () => table.actor(mira).flags[MODULE]?.markers?.["40"], plan: (...more) => planMarkers(table.actor(mira).flags[MODULE]?.markers, [...table.actor(mira).items, ...more].map(i => itemOf(i)), ["40"]),
    set: fn => { for (const w of [table.world, tab.world]) fn(w.actors.find(a => a._id === mira)); } };
}
const listed = { id: 40, definitionId: 7 }, nothing = { remove: [], clear: [] };
const other = (n, ddb = listed) => ({ ...potions(n, null, { ddb }), _id: "otherstack000000" });
const synced = () => ({ ...potions(10, null, { ddb: listed }), _id: "fromthesync00000" });

test("D&D Beyond: one of two stacks of one row given whole: the other is frozen and never named; used up, the sync's copy is", async () => {
  for (const stays of [other(5), other(5, { ...listed, ignoreItemImport: true })]) {
    const t = ddbTable([potions(5, shared(ALL), { ddb: listed }), stays]);
    assert.equal((await t.claim(uSol, itemUuid("mira", "Potion"))).ok, true);
    assert.deepEqual(t.plan(), nothing);
    assert.deepEqual([t.marker().away, t.marker().part], [5, true]);
    assert.deepEqual(t.table.actor(mira).items.map(i => [i._id, i.system.quantity, i.flags.ddbimporter.ignoreItemImport]), [[stays._id, 5, true]]);
    t.set(a => { a.items = []; });
    assert.deepEqual(t.plan(synced()), { remove: [{ item: "fromthesync00000", marker: "40", name: "Potion" }], clear: [] });
  }
});

test("D&D Beyond: one of two stacks given whole, and the GM unfreezes the other: it is hers, not a sync's copy", async () => {
  const t = ddbTable([potions(5, shared(ALL), { ddb: listed }), other(5)]);
  await t.claim(uSol, itemUuid("mira", "Potion"));
  t.set(a => { a.items[0].flags.ddbimporter.ignoreItemImport = false; });
  assert.deepEqual([t.marker().away, t.plan()], [5, nothing]);
});

test("D&D Beyond: the other stack's freeze is vetoed: the claim is done all the same, and the marker waits", async () => {
  const w = { items: { mira: [potions(5, shared(ALL), { ddb: listed }), other(5)] }, actors: { mira: { flags: { ddbimporter: { importId: "x" } } } } };
  const { answer, table } = await one(w, "claim", uSol, { item: itemUuid("mira", "Potion") }, { before: tab => { tab.veto = op => op.action === "update" && op.parentUuid === `Actor.${mira}`; } });
  assert.equal(answer.ok, true);
  assert.deepEqual([table.count().things, table.actor(mira).items.length, table.actor(mira).flags[MODULE].markers["40"].part], [{ Potion: 10 }, 1, true]);
});

test("D&D Beyond: a bag with two stacks of one row: one marker, for all of them", async () => {
  const bag = rawItem("Bag", { type: "container", flag: shared(ALL) });
  const inside = i => ({ ...i, system: { ...i.system, container: bag._id } });
  const t = ddbTable([bag, inside(potions(5, null, { ddb: listed })), inside(other(2))]);
  const got = await t.claim(uSol, itemUuid("mira", "Bag"));
  assert.deepEqual([t.marker().away, "part" in t.marker(), t.plan(synced()).remove.length], [7, false, 1]);
  await t.claim(uMira, got.item);
  assert.equal(t.marker(), undefined, "all seven are home");
});

test("D&D Beyond: some of a stack given whole come back and the GM unfreezes them: they are hers, not a sync's copy", async () => {
  const t = ddbTable([potions(5, shared(ALL), { ddb: listed })]);
  const got = await t.claim(uSol, itemUuid("mira", "Potion"));
  await t.claim(uMira, got.item, 2);
  t.set(a => { a.items[0].flags.ddbimporter.ignoreItemImport = false; });
  assert.deepEqual([t.marker().away, t.plan()], [3, nothing]);
});

test("D&D Beyond: her own axe comes home while the sync's copy lies there: refused, nothing written; the copy removed, she has one", async () => {
  const axe = (ddb, over) => rawItem("Axe", { type: "weapon", ddb: { id: 7, ...ddb }, ...over }), copy = { ...axe(), _id: "fresh00000000000" }, his = { ignoreItemImport: true };
  const marker = { id: "7", definitionId: null, name: "Axe", type: "weapon", item: "gone", at: 1, away: 1 };
  const loot = mode => ["loot", { pile: PILE_UUID, mode }, { pile: [axe(his)] }];
  for (const [path, request, w] of [["claim", { item: itemUuid("sol", "Axe") }, { items: { sol: [axe(his, { flag: shared(ALL) })] } }], loot("keep"), loot("carry"), loot("share")]) {
    const { answer, table, tab } = await one({ ...w, items: { mira: [copy], ...w.items }, actors: { mira: { flags: { ddbimporter: { importId: "x" }, [MODULE]: { markers: { 7: marker } } } } } }, path, uMira, request);
    const plan = () => planMarkers(table.actor(mira).flags[MODULE].markers, table.actor(mira).items.map(i => itemOf(i)), ["7"]);
    const label = `${path} ${request.mode ?? ""}`;
    assert.deepEqual([answer.code, table.writes.length, plan().remove.map(r => r.item)], ["SYNC_COPY", 0, [copy._id]], label);
    for (const world of [table.world, tab.world]) world.actors.find(a => a._id === mira).items = [];
    const [again] = await play(table, () => tab.ask(path, uMira, { requestId: "request000000002", ...request }));
    assert.deepEqual([again.ok, table.count().things], [true, { Axe: 1 }], label);
  }
});

test("claim: every refusal, and nothing written", async () => {
  const r = shared(ALL);
  const base = { items: { bram: [rope({ flag: r }), rawItem("Letter"), rawItem("Cloak", { type: "equipment", equipped: true, flag: r }), potions(2, r), rawItem("Secret", { flag: shared([bram]) }),
    rawItem("Bag", { type: "container", flag: r }), rawItem("Gem", { container: rawItem("Bag")._id })] } };
  const it = name => ({ item: itemUuid("bram", name) });
  const table = [
    ["PINNING_OFF", { ...base, pinning: false }, uSol, it("Rope")],
    ["NOT_PINNED", base, uSol, { ...it("Rope"), actor: "Actor.chestbase0000000" }],
    ["NOT_OWNER", base, uSol, { ...it("Rope"), actor: "Dell" }],
    ["NOT_SHARED", base, uSol, it("Letter")],
    ["NOT_SHARED", base, uSol, it("Secret")],
    ["NOT_SHARED", base, uSol, it("Nowhere")],
    ["ALREADY_YOURS", base, uBram, it("Rope")],
    ["IN_USE", base, uSol, it("Cloak")],
    ["IN_COMBAT", { ...base, combats: [{ started: true, actors: [sol] }] }, uSol, it("Rope")],
    ["IN_COMBAT", { ...base, combats: [{ started: true, actors: [bram] }] }, uSol, it("Rope")],
    ["OUT_OF_REACH", { ...base, walls: [wall(3, -9, 3, 9)] }, uSol, it("Rope")],
    ["NOT_ENOUGH", base, uSol, { ...it("Potion"), quantity: 3 }],
    ["WHOLE_BAG", { items: { bram: [{ ...base.items.bram[5], system: { ...base.items.bram[5].system, quantity: 2 } }, base.items.bram[6]] } }, uSol, { ...it("Bag"), quantity: 1 }],
    ["BAD_ARGS", base, uSol, { ...it("Potion"), quantity: 0.5 }],
    ["BAD_ARGS", base, uSol, { item: "Compendium.x.y.Item.z" }],
    ["BAD_ARGS", base, uSol, { item: { $ne: 1 } }],
    ["BAD_ARGS", base, uSol, { ...it("Rope"), actor: "nobody at all" }],
  ];
  for (const [want, w, sender, request] of table) {
    const { answer, table: t } = await one(w, "claim", sender, request);
    assert.equal(answer.code, want, JSON.stringify(request));
    assert.equal(t.writes.length, 0, want);
  }
  const fight = { ...base, combats: [{ started: true, actors: [dell] }, { started: false, actors: [sol, bram] }] };
  assert.equal(await code(fight, "claim", uSol, it("Rope")), "ok", "another group's fight, and one that has not begun");
});

test("the GM drags anything onto anybody: through walls, in a fight, in use; and needs an actor", async () => {
  const items = { bram: [rawItem("Cloak", { type: "equipment", equipped: true, attuned: true, flag: shared([bram]) })] };
  const w = { items, walls: [wall(3, -9, 3, 9)], combats: [{ started: true, actors: [bram, sol] }] };
  const { answer, table } = await one(w, "claim", gm, { item: itemUuid("bram", "Cloak"), actor: `Actor.${sol}` });
  assert.equal(answer.ok, true);
  const cloak = table.item(sol, "Cloak");
  assert.deepEqual([cloak.system.equipped, cloak.system.attuned, knowers(cloak)], [false, false, sorted([bram, sol])]);
  assert.equal(table.history[0].by, null, "nobody of the party did it");
  assert.equal(await code(w, "claim", gm, { item: itemUuid("bram", "Cloak") }), "NOT_PINNED");
});

test("a wild-shaped claimant is the real character, and reach is measured from the form's token", async () => {
  const w = world({ items: { bram: [rope({ flag: shared(ALL) })] } });
  const bear = "bear000000000000";
  w.actors.push({ _id: bear, name: "Bear", type: "npc", ownership: { [uSol]: 3 }, flags: { dnd5e: { originalActor: sol } }, system: { currency: {} }, items: [] });
  Object.assign(w.scenes[0].tokens.find(t => t.actorId === sol), { actorId: bear, flags: { dnd5e: { originalActor: sol } } });
  const table = new Table(w), tab = table.open();
  const [answer] = await play(table, () => tab.ask("claim", uSol, { requestId: REQ, item: itemUuid("bram", "Rope"), actor: `Actor.${bear}` }));
  assert.deepEqual(answer.to, { id: sol, name: "Sol" });
  assert.ok(table.item(sol, "Rope"));
});

test("an unidentified thing: its real name in no answer, line, History entry or record", async () => {
  const ring = rawItem("Ring of Wishes", { type: "equipment", identified: false, unidentified: { name: "Odd Band" }, flag: shared(ALL) });
  const { answer, table } = await one({ items: { bram: [ring] } }, "claim", uSol, { item: `Actor.${bram}.Item.${ring._id}` });
  assert.equal(answer.name, "Odd Band");
  const said = JSON.stringify([answer, table.history, table.world.messages, table.records]).replaceAll(ring._id, "");
  assert.doesNotMatch(said, /Wishes/);
  assert.equal(table.item(sol, "Ring of Wishes").system.identified, false);
});

/* ── loot ──────────────────────────────────────────────────────────────── */

const chest = { pile: [plate(), potions(5), rawItem("Gem", { subtype: "gem", quantity: 3 }), rawItem("Claws", { type: "weapon", subtype: "natural" })], pileCoins: { gp: 10, sp: 3 } };

test("Share the load: coins into the looter's Party Purse, heavy to the most room, nobody over, all of it shared", async () => {
  const w = { ...chest, coins: { sol: { gp: 1 } }, actors: { dell: { max: 300 }, mira: { max: 1 } } };
  const { answer, table } = await one(w, "loot", uSol, { pile: PILE_UUID, mode: "share" });
  assert.deepEqual([answer.ok, answer.mode, answer.emptied, answer.left], [true, "share", true, []]);
  assert.deepEqual(table.count(), { things: { Plate: 1, Potion: 5, Gem: 3 }, coins: 14 }, "the claws went with the chest");
  assert.deepEqual([bram, dell, mira, sol].map(id => table.actor(id).system.currency.gp ?? 0), [0, 0, 0, 1], "nobody's own coins change");
  assert.deepEqual([table.item(sol, "Party Purse").system.currency, flagOf(table.item(sol, "Party Purse")).purse], [{ gp: 10, sp: 3 }, true]);
  assert.ok(table.item(dell, "Plate"));
  assert.ok(answer.got.every(g => g.over === 0));
  for (const id of ALL) for (const i of table.actor(id).items) assert.deepEqual([flagOf(i).shared, flagOf(i).since, knowers(i), i.flags.ddbimporter.ignoreItemImport], [true, NOW, sorted(ALL), true], i.name);
  assert.equal(table.pile, undefined, "the emptied chest is gone");
  assert.deepEqual(table.history.map(e => [e.kind, e.by, e.from, e.coins]), [["looted", sol, "Old Chest", { gp: 10, sp: 3 }]]);
  assert.match(table.world.messages[0].content, /Sol shares out what was in Old Chest:.*<strong>Dell<\/strong>: Plate/);
  const again = await one(w, "loot", uSol, { pile: PILE_UUID, mode: "share" });
  assert.deepEqual(again.answer, answer, "the same request draws the same split");
  const own = rawItem("Party Purse", { type: "container", currency: { gp: 1 }, flag: { ...shared([sol]), purse: true } });
  const { table: same } = await one({ ...chest, items: { sol: [own] } }, "loot", uSol, { pile: PILE_UUID, mode: "share" });
  assert.deepEqual([same.item(sol, "Party Purse")._id, same.item(sol, "Party Purse").system.currency, same.count().coins], [own._id, { gp: 11, sp: 3 }, 14], "a purse that is there is used");
});

test("Share the load: what fits nobody stays, is named, and the pile with it", async () => {
  const full = Object.fromEntries(["bram", "dell", "mira", "sol"].map(k => [k, { max: 20 }]));
  const { answer, table } = await one({ pile: [plate(), potions(1)], actors: full }, "loot", uSol, { pile: PILE_UUID, mode: "share" });
  assert.deepEqual([answer.left, answer.emptied, table.pile.own.items.map(i => i.name)], [[{ name: "Plate", quantity: 1 }], false, ["Plate"]]);
  const none = await one({ pile: [plate()], actors: full }, "loot", uSol, { pile: PILE_UUID, mode: "share" });
  assert.deepEqual([none.answer, none.table.writes.length], [{ ok: true, mode: "share", got: [], left: [{ name: "Plate", quantity: 1 }], emptied: false }, 0]);
});

test("I'll carry it: everything to the looter, shared; coins into a new Party Purse, the next ones into the same", async () => {
  const { answer, table } = await one(chest, "loot", uSol, { pile: PILE_UUID, mode: "carry" });
  const purse = table.item(sol, "Party Purse");
  assert.deepEqual([purse.type, purse.system.currency, flagOf(purse).purse, flagOf(purse).shared, knowers(purse), purse.flags.ddbimporter.ignoreItemImport], ["container", { gp: 10, sp: 3 }, true, true, sorted(ALL), true]);
  assert.equal(table.actor(sol).system.currency.gp, 0);
  assert.deepEqual(answer.got, [{ id: sol, name: "Sol", items: [{ name: "Plate", quantity: 1 }, { name: "Potion", quantity: 5 }, { name: "Gem", quantity: 3 }], coins: { gp: 10, sp: 3 }, over: 0 }]);
  const own = rawItem("Party Purse", { type: "container", currency: { gp: 1 }, flag: { ...shared([sol]), purse: true } });
  const second = await one({ ...chest, items: { sol: [own] } }, "loot", uSol, { pile: PILE_UUID, mode: "carry" });
  const same = second.table.item(sol, "Party Purse");
  assert.deepEqual([same._id, same.system.currency, knowers(same)], [own._id, { gp: 11, sp: 3 }, sorted(ALL)], "those who saw the loot know where the coins went");
});

test("Keep it: private, coins in the own purse, the GM alone is told; also for a character that is not pinned", async () => {
  const { table } = await one(chest, "loot", uSol, { pile: PILE_UUID, mode: "keep" });
  const potion = table.item(sol, "Potion");
  assert.deepEqual(potion.flags[MODULE], { since: NOW });
  assert.equal(table.actor(sol).system.currency.gp, 10);
  assert.deepEqual([sorted(table.world.messages[0].whisper), table.history[0].knownBy], [sorted([gm, "bot0000000000000"]), [sol]]);
  const w = world(chest);
  w.users.find(u => u._id === uSol).pin = null;
  const t = new Table(w), tab = t.open();
  const ask = mode => play(t, () => tab.ask("loot", uSol, { requestId: `${mode}request0000`, pile: PILE_UUID, mode, actor: `Actor.${sol}` }));
  assert.equal((await ask("carry"))[0].code, "NOT_PINNED");
  assert.equal((await ask("keep"))[0].ok, true);
  assert.equal(t.item(sol, "Gem").system.quantity, 3);
});

test("Keep it by an unlinked token's own actor is refused: it would be on every such token there is", async () => {
  const w = world(chest);
  w.actors.push({ _id: "bandit0000000000", name: "Bandit", type: "npc", ownership: { [uSol]: 3 }, flags: {}, system: { currency: {} }, items: [] });
  for (const id of ["bandit1000000000", "bandit2000000000"]) {
    w.scenes[0].tokens.push({ ...w.scenes[0].tokens[3], _id: id, name: "Bandit", actorId: "bandit0000000000", actorLink: false, own: structuredClone(w.actors.at(-1)) });
  }
  const table = new Table(w), tab = table.open(), before = structuredClone(table.world.actors);
  const actor = `Scene.${IDS.scene}.Token.bandit1000000000.Actor.bandit0000000000`;
  for (const [n, sender] of [uSol, gm].entries()) {
    const [answer] = await play(table, () => tab.ask("loot", sender, { requestId: `request00000000${n}`, pile: PILE_UUID, mode: "keep", actor }));
    assert.equal(answer.code, "NOT_PINNED");
  }
  assert.deepEqual([table.writes.length, table.world.actors, table.pile.own.items.length], [0, before, chest.pile.length]);
});

test("one item of a pile: no coins, the pile stays; Item Piles' share records are kept", async () => {
  const potion = potions(5);
  const { answer, table } = await one({ ...chest, pileFlags: { shareItemsEnabled: true } }, "loot", uSol, { pile: PILE_UUID, mode: "keep", items: [potion._id] });
  assert.deepEqual([answer.emptied, table.pile.own.items.length, table.pile.own.system.currency.gp], [false, 3, 10]);
  assert.deepEqual(table.pile.own.flags["item-piles"].sharing.items, [{ _id: potion._id, name: "Potion", type: "consumable", system: { container: null }, actors: [{ uuid: `Actor.${sol}`, quantity: 5 }] }]);
  const coins = await one({ pile: [plate()], pileCoins: { gp: 9 }, actors: Object.fromEntries(["bram", "dell", "mira", "sol"].map(k => [k, { max: 20 }])) }, "loot", uSol, { pile: PILE_UUID, mode: "share" });
  assert.deepEqual(coins.table.pile.own.flags["item-piles"].sharing.attributes[0], { path: "system.currency.gp", actors: [{ uuid: `Actor.${sol}`, quantity: 9 }] });
});

test("an emptied pile goes only when Item Piles says so", async () => {
  const gone = async (pileFlags, settings) => (await one({ pile: [potions(1)], pileFlags, settings }, "loot", uSol, { pile: PILE_UUID, mode: "keep" })).table.pile === undefined;
  assert.deepEqual([await gone({}), await gone({ deleteWhenEmpty: false }), await gone({}, { "item-piles.deleteEmptyPiles": false }), await gone({ deleteWhenEmpty: true }, { "item-piles.deleteEmptyPiles": false })], [true, false, false, true]);
});

test("loot: every refusal, and nothing written", async () => {
  const ask = { pile: PILE_UUID, mode: "carry" };
  const noLoot = potions(2, null, { flags: { "pentaryn-dropbin": { noLoot: true } } });
  const rows = [
    ["PILE_LOCKED", { ...chest, pileFlags: { locked: true } }, ask],
    ["PILE_LOCKED", { ...chest, pileFlags: { closed: true, locked: true } }, ask],
    ["PILE_FAR", { ...chest, pileY: -300 }, ask],
    ["NOT_A_PILE", { ...chest, pileFlags: { type: "merchant" } }, ask],
    ["NOT_A_PILE", { ...chest, pileFlags: { enabled: false } }, ask],
    ["NOT_A_PILE", { ...chest, hidden: true }, ask],
    ["NOT_A_PILE", chest, { ...ask, pile: "Compendium.a.b.Actor.c" }],
    ["NOT_A_PILE", chest, { ...ask, pile: "Scene.nowhere" }],
    ["NOT_A_PILE", chest, { mode: "carry" }],
    ["NOT_A_PILE", { ...chest, coins: { sol: { gp: 5 } }, actors: { sol: { flags: { "item-piles": { data: { enabled: true, type: "pile" } } } } } }, { ...ask, pile: `Actor.${sol}` }],
    ["NOT_LOOTABLE", { pile: [plate(), noLoot] }, { ...ask, items: [noLoot._id] }],
    ["NOT_LOOTABLE", chest, { ...ask, items: [rawItem("Claws")._id] }],
    ["EMPTY", { pile: [] }, ask],
    ["IN_COMBAT", { ...chest, combats: [{ started: true, actors: [sol] }] }, { ...ask, mode: "share" }],
    ["NOT_OWNER", chest, { ...ask, actor: bram }],
    ["PINNING_OFF", { ...chest, pinning: false }, ask],
    ["BAD_ARGS", chest, { ...ask, mode: "steal" }],
    ["BAD_ARGS", chest, { ...ask, items: [] }],
  ];
  for (const [want, w, request] of rows) {
    const { answer, table } = await one(w, "loot", uSol, request);
    assert.equal(answer.code, want, JSON.stringify(request));
    assert.equal(table.writes.length, 0, want);
  }
  assert.equal(await code({ ...chest, combats: [{ started: true, actors: [sol] }] }, "loot", uSol, ask), "ok", "carrying it still works in a fight");
  for (const mode of ["share", "carry", "keep"]) assert.equal(await code({ ...chest, pileFlags: { closed: true } }, "loot", uSol, { ...ask, mode }), "ok", `${mode}: a closed lid that is not locked`);
  assert.equal(await code({ ...chest, pileFlags: { locked: true }, pileY: -900, hidden: true }, "loot", gm, { ...ask, actor: sol }), "ok", "the GM is held by none of it");
  const left = await one({ pile: [plate(), noLoot] }, "loot", uSol, ask);
  assert.deepEqual(left.table.pile?.own.items.map(i => i._id), [noLoot._id], "it stays, and the chest with it");
});

test("a chest locked on its token or on its own actor alone is locked: grey on the player's page, refused on the GM's", async () => {
  const lock = type => ({ "item-piles": { data: { enabled: true, type, locked: true } } });
  for (const [name, pileFlags, own, want] of [["token", { locked: true }, {}, "PILE_LOCKED"], ["actor", {}, lock("container"), "PILE_LOCKED"], ["neither", {}, {}, "ok"], ["a pile has no lock", {}, lock("pile"), "ok"]]) {
    for (const mode of LOOT_MODES) {
      const w = world({ ...chest, pileFlags });
      w.scenes[0].tokens.at(-1).own.flags = own;
      const table = new Table(w), tab = table.open(), player = table.open({ user: uSol });
      const api = player.do(() => buildApiFor({ exposed: { partyCut, pileCut }, contributions: [] }));
      const button = player.do(() => api.canLoot({ pile: PILE_UUID, actor: `Actor.${sol}` }))[mode];
      const [answer] = await play(table, () => tab.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode }));
      assert.deepEqual([button.code ?? "ok", answer.code ?? "ok"], [want, want], `${name}, ${mode}`);
    }
  }
});

test("an emptied pile with something still in it that nobody may take stays, whichever button", async () => {
  const kept = rawItem("Idol", { flags: { "pentaryn-dropbin": { noLoot: true } } });
  const left = ({ table }) => table.pile?.own.items.map(i => i.name);
  for (const mode of ["keep", "share"]) assert.deepEqual(left(await one({ pile: [potions(2), kept], pileFlags: { deleteWhenEmpty: true } }, "loot", uSol, { pile: PILE_UUID, mode })), ["Idol"], mode);
  const bag = rawItem("Bag", { type: "container" });
  assert.deepEqual(left(await one({ pile: [bag, { ...kept, system: { ...kept.system, container: bag._id } }] }, "loot", uSol, { pile: PILE_UUID, mode: "carry" })), ["Idol"], "in a bag that was taken");
  const claws = rawItem("Claws", { type: "weapon", subtype: "natural" }), used = { ...kept, system: { ...kept.system, quantity: 0 } };
  assert.equal(left(await one({ pile: [potions(2), claws, used, rawItem("Scare", { type: "feat" })] }, "loot", uSol, { pile: PILE_UUID, mode: "keep" })), undefined, "claws, a feat and an empty stack do not hold it");
});

test("a pile holding something the GM's page never heard of is not deleted, and the GM's page says so", async () => {
  const sword = rawItem("Sword", { type: "weapon" });
  const table = new Table(world({ pile: [sword], pileCoins: { gp: 3 } })), tab = table.open();
  tab.world.scenes[0].tokens.at(-1).own.items = [];
  const [answer] = await play(table, () => tab.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode: "carry" }));
  assert.deepEqual([answer.ok, answer.emptied, table.pile?.own.items.map(i => i.name)], [true, true, ["Sword"]]);
  assert.equal(tab.notices.filter(([level]) => level === "warn").length, 1);
});

test("something is put into the emptied pile while the server is asked what is in it: the pile stays", async () => {
  const run = async put => {
    const table = new Table(world({ pile: [plate()] })), tab = table.open(), other = table.open({ user: uDell, latency: 5 });
    const ask = tab.server.bind(tab);
    tab.server = op => {
      void other.do(() => put?.(fromUuidSync(PILE_UUID).actor, other));
      return ask(op);
    };
    const [answer] = await play(table, () => tab.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode: "keep" }));
    assert.deepEqual([answer.ok, tab.notices], [true, []]);
    return table;
  };
  const thing = await run((actor, other) => other.modify([{ action: "create", documentName: "Item", parent: actor, data: [rawItem("Heirloom")], keepId: true }]));
  assert.deepEqual([thing.pile?.own.items.map(i => i.name), thing.count().things], [["Heirloom"], { Plate: 1, Heirloom: 1 }]);
  const coins = await run(actor => actor.update({ "system.currency.gp": 50 }));
  assert.deepEqual([coins.pile?.own.system.currency.gp, coins.count().coins], [50, 50]);
  assert.equal((await run()).pile, undefined, "nothing put in: it goes");
});

test("two players take the last two things at once: the pile goes", async () => {
  const table = new Table(world({ pile: [plate(), rawItem("Opal")] })), tab = table.open();
  await play(table, ...[plate(), rawItem("Opal")].map((thing, n) => () => tab.ask("loot", [uSol, uDell][n], { requestId: `request00000000${n}`, pile: PILE_UUID, mode: "keep", items: [thing._id] })));
  assert.deepEqual([table.pile, table.count().things], [undefined, { Plate: 1, Opal: 1 }]);
});

/* ── the party fund ────────────────────────────────────────────────────── */

test("the fund: put makes a purse, or uses the one there; take gives it back; the coins stay the same", async () => {
  const { answer, table, tab } = await one({ coins: { sol: { gp: 20 } } }, "purse.put", uSol, { coins: { gp: 5 } });
  assert.deepEqual([answer.coins, answer.purse], [{ gp: 5 }, `Actor.${sol}.Item.${table.item(sol, "Party Purse")._id}`]);
  const [more] = await play(table, () => tab.ask("purse.put", uSol, { requestId: "request000000002", coins: { gp: 3 } }));
  assert.deepEqual([more.purse, more.coins], [answer.purse, { gp: 8 }]);
  const [out] = await play(table, () => tab.ask("purse.take", uDell, { requestId: "request000000003", purse: answer.purse, coins: { gp: 8 } }));
  assert.deepEqual([out.coins, table.actor(dell).system.currency.gp, table.actor(sol).system.currency.gp, table.count().coins], [{}, 8, 12, 20]);
  assert.deepEqual(table.history.map(e => [e.kind, e.by, e.from, e.to, e.coins]), [["fund", sol, sol, [], { gp: 5 }], ["fund", sol, sol, [], { gp: 3 }], ["fund", dell, null, [dell], { gp: 8 }]]);
});

test("the fund: a purse in a shared bag, known by the bag: the coins move, and who moved them reads it in History", async () => {
  const bag = rawItem("Sack", { type: "container", flag: shared([sol, dell]) });
  const purse = rawItem("Party Purse", { type: "container", container: bag._id, currency: { gp: 4 }, flag: { ...shared([sol]), purse: true } });
  const { answer, table } = await one({ items: { sol: [bag, purse] } }, "purse.take", uDell, { coins: { gp: 3 }, purse: `Actor.${sol}.Item.${purse._id}` });
  assert.deepEqual([answer.coins, table.actor(dell).system.currency.gp, table.count().coins], [{ gp: 1 }, 3, 4]);
  assert.deepEqual(table.history[0].knownBy, sorted([sol, dell]));
});

test("the fund: every refusal", async () => {
  const purse = rawItem("Party Purse", { type: "container", currency: { gp: 4 }, flag: { ...shared([sol, dell]), purse: true } });
  const w = { coins: { dell: { gp: 2 } }, items: { sol: [purse] } }, ref = `Actor.${sol}.Item.${purse._id}`;
  const rows = [
    ["NO_COINS", w, "purse.put", uDell, { coins: { gp: 3 }, purse: ref }],
    ["NO_COINS", w, "purse.take", uSol, { coins: { gp: 5 } }],
    ["NO_COINS", w, "purse.take", uSol, { coins: { doubloon: 1 } }],
    ["NO_PURSE", w, "purse.take", uDell, { coins: { gp: 1 } }],
    ["NO_PURSE", w, "purse.take", uMira, { coins: { gp: 1 }, purse: ref }],
    ["IN_COMBAT", { ...w, combats: [{ started: true, actors: [sol] }] }, "purse.take", uDell, { coins: { gp: 1 }, purse: ref }],
    ["OUT_OF_REACH", { ...w, walls: [wall(3, -9, 3, 9)] }, "purse.take", uDell, { coins: { gp: 1 }, purse: ref }],
    ["BAD_ARGS", w, "purse.take", uSol, { coins: { gp: -1 } }],
    ["BAD_ARGS", w, "purse.take", uSol, {}],
    ["BAD_ARGS", w, "purse.take", uSol, { coins: { gp: 1 }, purse: "x" }],
  ];
  for (const [want, world, path, sender, request] of rows) {
    const { answer, table } = await one(world, path, sender, request);
    assert.equal(answer.code, want, `${path} ${JSON.stringify(request)}`);
    assert.equal(table.writes.length, 0);
  }
});

/* ── the flag moves' refusals, dry runs, repeats ───────────────────────── */

test("share, unshare, tell and Move to…: every refusal", async () => {
  const items = { bram: [rope(), rawItem("Bag", { type: "container", flag: shared(ALL) }), rawItem("Gem", { container: rawItem("Bag")._id }), rawItem("Cloak", { type: "equipment", attuned: true })] };
  const it = name => ({ items: itemUuid("bram", name) });
  const rows = [
    ["NOT_OWNER", "share", uSol, it("Rope")], ["NOT_CARRIER", "share", uBram, it("Nothing")], ["TAKE_IT_OFF", "share", uBram, it("Cloak")], ["BAD_ARGS", "share", uBram, { items: [] }], ["BAD_ARGS", "share", uBram, {}],
    ["BAD_ARGS", "share", uBram, { items: [{ a: 1 }] }], ["NOT_PINNED", "share", gm, { items: "Actor.chestbase0000000.Item.Rope000000000000" }],
    ["NOT_OWNER", "unshare", uSol, it("Bag")], ["IN_SHARED_BAG", "unshare", uBram, it("Gem")],
    ["NOT_OWNER", "tell", uSol, { actor: "Bram" }], ["NOT_PINNED", "tell", gm, {}],
    ["BAD_GROUP", "setGroup", uBram, { item: itemUuid("bram", "Bag"), group: "junk" }], ["NOT_SHARED", "setGroup", uBram, { item: itemUuid("bram", "Rope"), group: "gear" }],
  ];
  for (const [want, path, sender, request] of rows) {
    const { answer, table } = await one({ items }, path, sender, request);
    assert.equal(answer.code, want, `${path} ${JSON.stringify(request)}`);
    assert.ok(want === "BAD_ARGS" || want in REFUSALS);
    assert.equal(table.writes.length, 0);
  }
});

test("a dry run answers as the move would and writes nothing", async () => {
  const w = { ...chest, items: { bram: [rope({ flag: shared(ALL) }), potions(1)] }, coins: { sol: { gp: 9 } } };
  const asks = [["share", uBram, { items: itemUuid("bram", "Potion") }], ["unshare", uBram, { items: itemUuid("bram", "Rope") }], ["claim", uSol, { item: itemUuid("bram", "Rope") }], ["loot", uSol, { pile: PILE_UUID, mode: "share" }],
    ["setGroup", uSol, { item: itemUuid("bram", "Rope"), group: "arms" }], ["purse.put", uSol, { coins: { gp: 1 } }], ["tell", uSol, {}]];
  for (const [path, sender, request] of asks) {
    const dry = await one(w, path, sender, { ...request, dryRun: true });
    assert.equal(dry.table.writes.length, 0, path);
    const { dryRun, ...answer } = dry.answer;
    assert.deepEqual([dryRun, answer], [true, (await one(w, path, sender, request)).answer], path);
  }
  assert.equal((await one(w, "claim", uSol, { item: itemUuid("bram", "Potion"), dryRun: true })).answer.code, "NOT_SHARED");
});

test("the same request again, also from another tab and after the world changed: the same answer, nothing moves", async () => {
  const { answer, table, tab } = await one({ items: { bram: [potions(5, shared(ALL))] } }, "claim", uSol, { item: itemUuid("bram", "Potion"), quantity: 2 });
  const writes = table.writes.length;
  const other = table.open();
  const again = await play(table, ...[tab, other].map(t => () => t.ask("claim", uSol, { requestId: REQ, item: itemUuid("bram", "Potion"), quantity: 2 })));
  assert.deepEqual([again, table.writes.length], [[answer, answer], writes]);
});

test("somebody else's request id gets no answer of theirs, and moves nothing", async () => {
  const { table, tab } = await one({ items: { bram: [rope({ flag: shared(ALL) }), potions(2, shared(ALL))] } }, "claim", uSol, { item: itemUuid("bram", "Rope") });
  const writes = table.writes.length;
  const [out] = await play(table, () => tab.ask("claim", uDell, { requestId: REQ, item: itemUuid("bram", "Potion") }));
  assert.deepEqual([out.code, table.writes.length], ["CONFLICT", writes]);
});

test("a second player for the same thing is told who has it; one who does not know it is not", async () => {
  const items = { bram: [rope({ flag: shared([bram, dell, sol]) })] };
  const table = new Table(world({ items })), tab = table.open();
  const ask = (sender, n) => () => tab.ask("claim", sender, { requestId: `request00000000${n}`, item: itemUuid("bram", "Rope") });
  const [first, second, third] = await play(table, ask(uSol, 1), ask(uDell, 2), ask(uMira, 3));
  assert.deepEqual([first.ok, second.code, second.data, third.code], [true, "ALREADY_TAKEN", { name: "Sol" }, "NOT_SHARED"]);
});

test("two players each want three of five: three, and a clear no", async () => {
  const table = new Table(world({ items: { bram: [potions(5, shared(ALL))] } })), tab = table.open();
  const ask = (sender, n) => () => tab.ask("claim", sender, { requestId: `request00000000${n}`, item: itemUuid("bram", "Potion"), quantity: 3 });
  const [a, b] = await play(table, ask(uSol, 1), ask(uDell, 2));
  assert.deepEqual([a.quantity, b.code, b.data], [3, "NOT_ENOUGH", { left: 2 }]);
  assert.deepEqual(table.count().things, { Potion: 5 });
});

/* ── crafted requests ──────────────────────────────────────────────────── */

test("a made-up pile, sent as an object, is no pile: nobody's own coins can be looted", async () => {
  const gold = { pp: 0, gp: 50, ep: 0, sp: 0, cp: 0 };
  const stand = { x: 0, y: 0, width: 1, height: 1, flags: {}, actorId: sol, parent: { id: IDS.scene, grid: { size: 100 } } };
  const dells = { documentName: "Actor", uuid: `Actor.${dell}`, id: dell, name: "x", items: [], flags: { "item-piles": { data: { enabled: true, type: "pile", distance: 0 } } }, system: { currency: gold }, _source: { system: { currency: gold } } };
  const pile = { documentName: "Token", uuid: "Scene.x.Token.y", name: "x", flags: {}, ...stand, actor: dells, parent: { ...stand.parent, tokens: [stand] } };
  const { answer, table } = await one({ coins: { dell: { gp: 50 } } }, "loot", uSol, { pile, mode: "keep", actor: sol });
  assert.deepEqual([answer.code, table.actor(dell).system.currency.gp, table.actor(sol).system.currency.gp], ["BAD_ARGS", 50, 0]);
  assert.equal(await code({}, "tell", uSol, { actor: { documentName: "Actor", id: sol } }), "BAD_ARGS", "nor an object for a character");
});

test("a request id used again when its record is gone, or with its copy made beforehand, moves nothing", async () => {
  const { table, tab } = await one({ items: { bram: [potions(6, shared(ALL))] } }, "claim", uSol, { item: itemUuid("bram", "Potion"), quantity: 2 });
  await play(table, () => tab.ask("claim", uDell, { requestId: "request000000002", item: itemUuid("bram", "Potion"), quantity: 1 }));
  table.clock.now += 11 * 60000;
  await play(table, () => tab.ask("tell", uSol, { requestId: "request000000003" }), () => tab.ask("setGroup", uSol, { requestId: "request000000004", item: itemUuid("bram", "Potion"), group: "gear" }));
  assert.ok(!table.records.some(r => r.id === REQ), "the first record is gone, or this proves nothing");
  const [again] = await play(table, () => tab.ask("claim", uSol, { requestId: REQ, item: itemUuid("bram", "Potion"), quantity: 2 }));
  assert.deepEqual([again.code, table.count().things], ["CONFLICT", { Potion: 6 }]);
});

test("a purse that is no container takes no coins: they would be gone", async () => {
  const fake = rawItem("Party Purse", { type: "loot", flag: { ...shared(ALL), purse: true } });
  const { answer, table } = await one({ coins: { dell: { gp: 9 } }, items: { sol: [fake] } }, "purse.put", uDell, { coins: { gp: 4 }, purse: itemUuid("sol", "Party Purse") });
  assert.deepEqual([answer.code, table.actor(dell).system.currency.gp], ["NO_PURSE", 9]);
  const own = await one({ ...chest, items: { sol: [fake] } }, "loot", uSol, { pile: PILE_UUID, mode: "carry" });
  assert.equal(own.table.actor(sol).items.find(i => i.type === "container").system.currency.gp, 10, "a real one is made");
});

test("not in the pile on the GM's side: \"already took that\" and \"empty\" only when a loot is on record, else that it does not see it", async () => {
  const table = new Table(world({ pile: [plate(), rawItem("Opal")], pileFlags: { deleteWhenEmpty: false } })), tab = table.open();
  const ask = (n, request) => () => tab.ask("loot", uSol, { requestId: `request00000010${n}`, pile: PILE_UUID, mode: "keep", ...request });
  const opal = rawItem("Opal")._id;
  // what a page that was loading when the pile was made has of it: the token, not its things
  const [behind, gone] = await play(table, ask(1, { items: ["neverseen0000000"] }), ask(2, { items: [opal, "neverseen0000000"] }));
  assert.deepEqual([behind.code, behind.data, gone.code, gone.data], ["ALREADY_LOOTED", { unseen: true }, "ALREADY_LOOTED", { unseen: true }]);
  const [took, late] = await play(table, ask(3, { items: [opal] }), ask(4, { items: [opal] }));
  assert.deepEqual([took.ok, late.code, late.data], [true, "ALREADY_LOOTED", {}]);
  const [rest, empty] = await play(table, ask(5), ask(6));
  assert.deepEqual([rest.ok, empty.code, empty.data], [true, "EMPTY", { name: "Old Chest" }]);
  const bare = new Table(world({ pile: [] })), other = bare.open();
  const [none] = await play(bare, () => other.ask("loot", uSol, { requestId: "request000000107", pile: PILE_UUID, mode: "carry" }));
  assert.deepEqual([none.code, none.data], ["EMPTY", { name: "Old Chest", unseen: true }]);
});
