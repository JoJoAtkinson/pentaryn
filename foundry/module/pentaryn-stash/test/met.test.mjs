// Who has met whom: the rule, what the active GM records (on the table's server, tabs and clock), and the faces.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CORRIDOR, IDS, NOW, cut, member, party, rawItem, shared, token, wall } from "./fixtures/party.mjs";
import { Table, play, sitDown, world } from "./fixtures/table.mjs";
import { HOOKS, MODULE, buildView, gmParty, historyFor, listModel, loadModel, metList, metToWrite, metWith, newPairs } from "../stash-core.mjs";
import { FIRST_LOOK_MS, install, makeRecorder, uninstall } from "../met.mjs";
import { placesCut } from "../party-adapter.mjs";
import { writing } from "../settings.mjs";

await sitDown();
const { bram, dell, mira, sol, far, gm, uSol, scene, other } = IDS;
const keyOf = id => Object.keys(IDS).find(k => IDS[k] === id);
const at = (key, x, y, met = [], over = {}) => member(key, { tokens: [token(x, y)], met, ...over });
const pairs = (members, walls = []) => newPairs(party({ members, walls })).map(p => p.map(keyOf).join("+")).sort();

/* ── the rule ──────────────────────────────────────────────────────────── */

test("the flag: only what is true counts, whatever else is in there", () => {
  assert.deepEqual([metList({ b: true, a: true, c: false, d: "yes" }), metList(undefined), metList("no")], [["a", "b"], [], []]);
});

test("new pairs: everybody connected, a chain too; nobody else", () => {
  const shut = [wall(-9, 2, 9, 2)], bd = [at("bram", 0, 0), at("dell", 3, 0)];
  const table = [
    ["two who see each other", bd, [], ["bram+dell"]],
    ["a wall between", [at("bram", 0, 0), at("dell", 0, 4)], shut, []],
    ["the door in it opens", [at("bram", 0, 0), at("dell", 0, 4)], [], ["bram+dell"]],
    ["on record on both", [at("bram", 0, 0, [dell]), at("dell", 3, 0, [bram])], [], []],
    ["on record on one side only: written again", [at("bram", 0, 0, [dell]), at("dell", 3, 0)], [], ["bram+dell"]],
    ["a player logged out", [bd[0], at("dell", 3, 0, [], { online: false })], [], []],
    ["another map", [bd[0], member("dell", { met: [], tokens: [token(3, 0, { scene: other })] })], [], []],
    ["another level", [bd[0], member("dell", { met: [], tokens: [token(3, 0, { level: "up" })] })], [], []],
    ["no token, two tokens", [bd[0], member("dell", { met: [] }), member("mira", { met: [], tokens: [token(1, 0), token(2, 0)] })], [], []],
    ["two groups on one map: each its own", [...bd, at("mira", 0, 4), at("sol", 3, 4)], shut, ["bram+dell", "mira+sol"]],
    ["one newcomer to a group", [at("bram", 0, 0, [dell]), at("dell", 3, 0, [bram]), at("mira", 1, 0)], [], ["bram+mira", "dell+mira"]],
  ];
  for (const [label, members, walls, want] of table) assert.deepEqual(pairs(members, walls), want, label);
  const chain = party().members.map(m => ({ ...m, met: [] }));
  assert.equal(pairs(chain, CORRIDOR).length, 6, "four in the corridor, neighbours only: all six pairs");
});

test("an acquainted party on the move: not one wall is read", () => {
  const all = [bram, dell, mira];
  const members = ["bram", "dell", "mira"].map((k, i) => at(k, i, 0, all.filter(id => id !== IDS[k])));
  members.push(member("far", { met: [], tokens: [token(0, 0, { scene: other })] }));
  const scenes = { [scene]: { get walls() { throw new Error("read"); } }, [other]: { get walls() { throw new Error("read"); } } };
  assert.deepEqual(newPairs({ members, scenes }), []);
});

test("still to write: both ways, only what is missing, nobody who is gone", () => {
  const have = [{ id: bram, met: [dell] }, { id: dell, met: [] }, { id: mira, met: [] }];
  assert.deepEqual(metToWrite([[bram, dell], [bram, mira], [mira, sol]], have), [{ id: bram, met: [mira] }, { id: dell, met: [bram] }, { id: mira, met: [bram] }]);
  assert.deepEqual(metToWrite([[bram, dell]], [{ id: bram, met: [dell] }, { id: dell, met: [bram] }]), []);
});

test("met: oneself, in reach now, on record on either side, or both know a shared thing", () => {
  const met = (members, now = {}) => [...metWith(members, bram, { inReach: [bram], rows: [], ...now })].sort();
  const five = [member("bram", { met: [dell] }), member("dell"), member("mira", { met: [bram] }), member("sol"), member("far")];
  assert.deepEqual(met(five), [bram, dell, mira].sort());
  assert.deepEqual(met(five, { inReach: [bram, sol] }), [bram, dell, mira, sol].sort());
  assert.deepEqual(met([member("bram"), member("sol")], { rows: [{ knownTo: [bram, sol] }] }), [bram, sol].sort());
});

/* ── the faces ─────────────────────────────────────────────────────────── */

const view = (members, viewer = bram, isGM = false) => buildView(party({ members, walls: [] }), { viewer, sender: { id: isGM ? gm : IDS.uBram, isGM }, now: NOW, newDays: 9 });
const faces = v => v.carriers.map(c => [c.name, c.inReach]);

test("the faces: never met, no word of them; in reach at once; met and parted, grey", () => {
  const away = [token(0, 0, { scene: other })];
  const strangers = [at("bram", 0, 0), member("far", { tokens: away, load: { carried: 200, limit: 100 } })];
  assert.deepEqual(faces(view(strangers)), [["Bram", true]]);
  assert.ok(!JSON.stringify(view(strangers)).includes(far), "not even an id");
  assert.deepEqual(faces(view([at("bram", 0, 0), at("far", 2, 0)])), [["Bram", true], ["Far", true]], "before the record lands");
  assert.deepEqual(faces(view([at("bram", 0, 0, [far]), member("far", { tokens: away })])), [["Bram", true], ["Far", false]]);
  assert.deepEqual(faces(view([at("bram", 0, 0, [far])])), [["Bram", true]], "unpinned: gone, met or not");
});

test("somebody whose shared thing I know keeps their face; so does somebody else who knows of it", () => {
  const away = [token(0, 0, { scene: other })];
  const v = view([at("bram", 0, 0), member("mira", { tokens: away, items: [cut("Rope", { flag: shared([bram, mira, sol]) })] }), member("sol", { tokens: away }), member("far", { tokens: away })]);
  assert.deepEqual(faces(v), [["Bram", true], ["Mira", false], ["Sol", false]]);
});

test("a GM looking as a character: the faces that one has met", () => {
  assert.deepEqual(faces(view([at("bram", 0, 0), member("far", { tokens: [token(0, 0, { scene: other })] })], bram, true)), [["Bram", true]]);
});

test("it changes no row, no claim and nobody told", () => {
  const bare = party(), strip = v => ({ ...v, carriers: null });
  const met = party({ members: bare.members.map(m => ({ ...m, met: [bram, dell, mira, sol].filter(id => id !== m.id) })) });
  for (const viewer of [bram, sol]) {
    const see = c => strip(buildView(c, { viewer, sender: { id: viewer === bram ? IDS.uBram : uSol, isGM: false }, now: NOW, newDays: 9 }));
    assert.deepEqual(see(met), see(bare));
  }
});

/* ── the GM's own window: the party that is playing ────────────────────── */

const [cave, inn] = [scene, other];
/** Two groups: Bram and Dell (met) in the cave, Mira and Sol (met) in the inn; Far has met nobody and stands nowhere. `on`: who is logged in. */
const groups = (on, change = {}) => [["bram", cave, [dell]], ["dell", cave, [bram]], ["mira", inn, [sol]], ["sol", inn, [mira]], ["far", null, []]]
  .map(([key, where, met], i) => member(key, { online: on.includes(key), met, tokens: where ? [token(i * 2, 0, { scene: where })] : [], ...change[key] }));

test("whose stash a GM sees: the first rule that gives anybody", () => {
  const both = ["bram", "dell", "mira", "sol"], known = { items: [cut("Rope", { flag: shared([bram, far]) })] };
  const table = [
    ["one group plays, both there", ["bram", "dell"], cave, {}, ["bram", "dell"]],
    ["a player away: still there", ["bram"], cave, {}, ["bram", "dell"]],
    ["the GM looks at the other group's map: still those who play", ["bram"], inn, {}, ["bram", "dell"]],
    ["no canvas", ["bram"], null, {}, ["bram", "dell"]],
    ["both play: the one on this map", ["bram", "sol"], cave, {}, ["bram", "dell"]],
    ["both play: the one on that map", ["bram", "sol"], inn, {}, ["mira", "sol"]],
    ["both play, a map with neither, or none: both", ["bram", "sol"], "elsewhere0000000", {}, both],
    ["both play, no canvas: both", ["bram", "sol"], null, {}, both],
    ["both play on one map", ["bram", "sol"], cave, { mira: { tokens: [token(9, 9)] } }, both],
    ["both play, and they have met through somebody: one group", ["bram", "sol"], cave, { dell: { met: [bram, sol] } }, both],
    ["one hop: whom a friend's friend has met does not play", ["bram"], cave, { dell: { met: [bram, far] } }, ["bram", "dell"]],
    ["somebody who knows a shared thing of theirs", ["bram"], cave, { bram: known }, ["bram", "dell", "far"]],
    ["in reach now, before the record lands", ["bram", "far"], cave, { far: { tokens: [token(1, 0)] } }, ["bram", "dell", "far"]],
    ["alone, and has met nobody", ["far"], cave, {}, ["far"]],
    ["nobody plays: who stands on this map, and whom they have met", [], cave, {}, ["bram", "dell"]],
    ["the same on the other", [], inn, {}, ["mira", "sol"]],
    ["one of them only, the other is elsewhere", [], inn, { sol: { tokens: [] } }, ["mira", "sol"]],
    ["nobody plays, nobody on this map: everybody", [], "elsewhere0000000", {}, null],
    ["nobody plays, no canvas: everybody", [], null, {}, null],
  ];
  for (const [label, on, at, change, want] of table) {
    assert.deepEqual(gmParty(party({ members: groups(on, change), walls: [] }), at)?.map(keyOf) ?? null, want, label);
  }
  assert.equal(gmParty({ members: [], scenes: {} }, cave), null);
});

const own = { bram: { items: [cut("Rope", { weight: 5, flag: shared([bram]) })], load: { carried: 200, limit: 100 } }, dell: { items: [cut("Lamp", { flag: shared([dell]) })] }, sol: { items: [cut("Garnet", { flag: shared([sol]) })] } };
const gmView = (on, ids, over = {}) => buildView(party({ members: groups(on, own), walls: [] }), { viewer: null, sender: { id: gm, isGM: true }, now: NOW, newDays: 9, party: ids, ...over });

test("the GM's window is about that party only: faces, rows, load, search; everything of theirs, known to each other or not", () => {
  const v = gmView(["bram"], [bram, dell]);
  assert.deepEqual([v.party, faces(v), v.rows.map(r => r.name).sort()], [[bram, dell], [["Bram", true], ["Dell", false]], ["Lamp", "Rope"]]);
  assert.equal(v.load.carried, 250, "their packs, not everybody's");
  assert.doesNotMatch(JSON.stringify(v), new RegExp([mira, sol, far, "Garnet"].join("|")), "no word of the others");
  assert.equal(listModel(v, { query: "garnet" }).shown, 0);
  assert.equal(gmView(["bram"], null).rows.length, 3, "everybody");
  const strip = loadModel(v);
  assert.deepEqual([strip.near.map(m => [m.name, m.inReach, m.tip !== null]), strip.far, strip.overs.length], [[["Bram", true, true], ["Dell", false, true]], [], 1], "who is away is grey, in place, with their load");
  assert.equal(v.carriers[1].reach, "OFFLINE");
  assert.deepEqual(faces(gmView([], [bram, dell])), [["Bram", true], ["Dell", true]], "between games nobody is grey");
});

test("the GM's History: what the party did, got, gave or knew of", () => {
  const e = (id, over) => ({ id, kind: "taken", by: null, from: null, to: [], knownBy: [], ...over });
  const log = [e("by", { by: bram }), e("from", { from: bram }), e("to", { to: [sol, bram] }), e("known", { by: sol, knownBy: [bram] }), e("else", { by: sol, from: "Old chest", knownBy: [mira] })];
  const ids = (viewer, who) => historyFor(log, viewer, 200, who).map(x => x.id);
  assert.deepEqual([ids(null, [bram, dell]), ids(null, null).length, ids(bram, null)], [["known", "to", "from", "by"], 5, ["known"]]);
});

/* ── the record ────────────────────────────────────────────────────────── */

const DOOR = wall(2, -9, 2, 9);   // Bram and Dell (columns 0, 1) from Mira and Sol (2, 3)
const metOf = table => Object.fromEntries(table.world.actors.filter(a => a.flags?.[MODULE]?.met).map(a => [keyOf(a._id), metList(a.flags[MODULE].met).map(keyOf)]));

/** GM tabs that look whenever their copy of the world changes, as `changed` makes them, and once to start. */
async function record(data, { users = [gm] } = {}) {
  const table = new Table(data);
  const tabs = users.map(user => table.open({ user }));
  for (const tab of tabs) {
    const recorder = tab.do(() => makeRecorder(tab.log));
    tab.changed = () => tab.do(() => recorder.look());
  }
  const look = () => play(table, ...tabs.map(tab => async () => tab.changed()));
  await look();
  return { table, tabs, look };
}
/** Move the world on, for the server and every tab. */
const change = ({ table, tabs }, fn) => { for (const w of [table.world, ...tabs.map(t => t.world)]) fn(w); };

test("a new pair is written once, on both; after that nothing, however much they move", async () => {
  const seat = await record(world({ walls: [DOOR] }));
  assert.deepEqual(metOf(seat.table), { bram: ["dell"], dell: ["bram"], mira: ["sol"], sol: ["mira"] });
  assert.equal(seat.table.writes.length, 1, "one batch");
  assert.equal(seat.table.writes[0].op.render, false, "no open sheet is drawn again for it");
  for (let x = 0; x < 5; x++) { change(seat, w => { w.scenes[0].tokens[0].y = 100 + x; }); await seat.look(); }
  assert.equal(seat.table.writes.length, 1);
  change(seat, w => { w.scenes[0].walls = []; });
  await seat.look();
  assert.deepEqual(metOf(seat.table), { bram: ["dell", "mira", "sol"], dell: ["bram", "mira", "sol"], mira: ["bram", "dell", "sol"], sol: ["bram", "dell", "mira"] });
  assert.equal(seat.table.writes.length, 2);
  change(seat, w => { w.scenes[0].walls = [DOOR]; });
  await seat.look();
  assert.equal(metOf(seat.table).bram.length, 3, "parted: it stays");
  assert.deepEqual([seat.table.writes.length, seat.table.shown, seat.tabs[0].notices], [2, [], []]);
});

test("two tabs of one GM: one of them writes", async () => {
  const seat = await record(world({}), { users: [gm, gm] });
  assert.equal(seat.table.writes.length, 1);
  assert.ok(Object.values(metOf(seat.table)).every(l => l.length === 3));
});

test("two tabs that write at once: the same map, no error, no end of writes", async () => {
  const seat = await record(world({}), { users: [gm] });
  const second = new Table(world({}));
  const tabs = [second.open({ socketId: "same" }), second.open({ socketId: "same" })];
  const recorders = tabs.map(tab => tab.do(() => makeRecorder(tab.log)));
  tabs.forEach((tab, i) => { tab.changed = () => tab.do(() => recorders[i].look()); });
  await play(second, ...tabs.map(tab => async () => tab.changed()));
  assert.deepEqual([metOf(second), second.writes.length, second.shown], [metOf(seat.table), 2, []]);
});

test("parted again before the write: they have met all the same", async () => {
  const table = new Table(world({})), tab = table.open();
  const recorder = tab.do(() => makeRecorder(tab.log));
  await play(table, () => tab.do(async () => { recorder.look(); change({ table, tabs: [tab] }, w => { w.scenes[0].walls = [DOOR]; }); recorder.look(); }));
  assert.equal(metOf(table).bram.length, 3);
});

test("the connection is lost during the write: it counts as under way (moves.mjs loads the page again), or no later meeting would ever be written", async () => {
  const table = new Table(world({})), tab = table.open(), recorder = tab.do(() => makeRecorder(tab.log));
  await play(table, () => tab.do(async () => recorder.look()));
  assert.equal(writing(), false, "the reply came");
  change({ table, tabs: [tab] }, w => { for (const a of w.actors) delete a.flags[MODULE]; });
  tab.blip = 2;
  await play(table, () => tab.do(async () => recorder.look()));
  assert.deepEqual([table.writes.length, writing()], [2, true]);
});

test("only the active GM's client: not a player's, not a second GM user's; the headless one when it is the only GM", async () => {
  assert.equal((await record(world({}), { users: [uSol, "bot0000000000000"] })).table.writes.length, 0);
  const alone = world({});
  alone.users.find(u => u._id === gm).active = false;
  const seat = await record(alone, { users: ["bot0000000000000"] });
  assert.equal(globalThis.canvas?.ready ?? false, false, "no canvas here");
  assert.equal(metOf(seat.table).sol.length, 3);
});

test("pinning off, somebody unpinned, a wild shape: nobody, not them, the real character", async () => {
  assert.equal((await record(world({ pinning: false }))).table.writes.length, 0);
  const data = world({});
  data.users.find(u => u.pin === dell).pin = null;
  data.actors.push({ _id: "bear000000000000", name: "Bear", type: "npc", flags: { dnd5e: { originalActor: sol } }, system: {}, items: [] });
  Object.assign(data.scenes[0].tokens.find(t => t.actorId === sol), { actorId: "bear000000000000", flags: { dnd5e: { originalActor: sol } } });
  assert.deepEqual(metOf((await record(data)).table), { bram: ["mira", "sol"], mira: ["bram", "sol"], sol: ["bram", "mira"] });
});

test("where the party stands is read without a single item", () => {
  const table = new Table(world({ items: { bram: [rawItem("Rope")] } })), tab = table.open();
  assert.deepEqual(tab.do(placesCut).members.map(m => Object.keys(m).sort()), Array(4).fill(["id", "met", "online", "tokens"]));
});

test("the feature: at login, and when reach or the party changes; not for items; nothing after uninstall", async () => {
  const table = new Table(world({ walls: [DOOR] })), tab = table.open();
  const hooks = {};
  const reg = { on: (name, fn) => { hooks[name] = fn; }, once: (name, fn) => { hooks[name] = fn; } };
  tab.do(() => install(reg, { log: tab.log }));
  const at0 = table.clock.now;
  await play(table, () => tab.do(async () => hooks.ready()));
  assert.ok(table.clock.now - at0 >= FIRST_LOOK_MS);
  assert.equal(table.writes.length, 1);
  change({ table, tabs: [tab] }, w => { w.scenes[0].walls = []; });
  const fire = (...kinds) => play(table, () => tab.do(async () => hooks[HOOKS.changed.name]({ kinds })));
  await fire("items", "load");
  assert.equal(table.writes.length, 1);
  await fire("reach");
  assert.equal(table.writes.length, 2);
  uninstall();
  change({ table, tabs: [tab] }, w => { for (const a of w.actors) delete a.flags[MODULE]; });
  await fire("reach", "party");
  assert.equal(table.writes.length, 2);
});
