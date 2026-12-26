// What the active GM notices by itself, on the stub's hooks: somebody unpinned with shared things on
// them, and a shared thing used up. And that a GM who leaves mid-move is cleared up after.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundry } from "./kit/foundry-stub.mjs";
import { IDS, world } from "./fixtures/world.mjs";
import { MODULE } from "../stash-core.mjs";
import { SETTLE_MS } from "../notices.mjs";
import { install, uninstall } from "../moves.mjs";
import { recordHistory } from "../settings.mjs";

const F = await installFoundry(world(MODULE));
const pins = [["uBram", "bram"], ["uDell", "dell"], ["uMira", "mira"], ["uSol", "sol"]].map(([user, actor]) => ({ user: { id: IDS[user] }, actor: { id: IDS[actor] }, tokens: [] }));
game.modules.set("pentaryn-pins", { id: "pentaryn-pins", active: true, api: { settings: () => ({ pinning: true }), pins: () => pins, pinnedTokens: () => ({}) } });
const lines = [];
globalThis.ChatMessage = { implementation: { create: async data => { lines.push(data); game.messages.set(data._id, data); } } };

/** What the module listens to on the socket itself. */
const wire = new Map();
Object.assign(game.socket, { on: (name, fn) => wire.set(name, fn), off: (name, fn) => wire.get(name) === fn && wire.delete(name) });

await import("../stash.mjs");
F.fire("init");
F.fire("setup");
F.fire("ready");
const flush = () => new Promise(setImmediate);
const events = () => game.settings.get(MODULE, "history");
const hero = key => game.actors.get(IDS[key]);
const item = (key, name) => hero(key).items.find(i => i.name === name);
const pinsChanged = [{}, { flags: { "pentaryn-pins": { actor: "x" } } }];

/** Take pins away while `fn` runs, and wait for the notice. */
async function without(t, ids, fn = () => F.fire("updateUser", ...pinsChanged)) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const all = [...pins];
  pins.splice(0, pins.length, ...all.filter(p => !ids.includes(p.actor.id)));
  lines.length = 0;
  fn(() => pins.splice(0, pins.length, ...all));
  t.mock.timers.tick(SETTLE_MS + 600);
  await flush();
  pins.splice(0, pins.length, ...all);
  F.fire("updateUser", ...pinsChanged);
  t.mock.timers.tick(SETTLE_MS + 600);
  await flush();
  return lines.slice();
}

test("somebody unpinned with shared things on them: the GMs hear what leaves", async t => {
  const [line, ...more] = await without(t, [IDS.mira]);
  assert.equal(more.length, 0);
  assert.deepEqual(line.whisper, [IDS.gm]);
  assert.match(line.content, /Mira is no longer pinned to a player, so what they shared leaves the party stash with them \(1\)\..*<li>Odd Band<\/li>/);
  assert.doesNotMatch(line.content, /Secrets/, "never an unidentified thing's real name");
});

test("nothing shared on them, a pin that only moves to another player, another client: no notice", async t => {
  assert.deepEqual(await without(t, [IDS.sol]), []);
  assert.deepEqual(await without(t, [IDS.bram], back => { F.fire("updateUser", ...pinsChanged); back(); F.fire("updateUser", ...pinsChanged); }), []);
  F.become({ userId: IDS.uSol });
  assert.deepEqual(await without(t, [IDS.bram]), []);
  F.become({ userId: IDS.gm });
});

test("a shared thing used up is a History line for those who knew it; a move, a private thing or a drink is not", async () => {
  const rope = item("bram", "Rope");
  Object.assign(rope.system, { quantity: 1, uses: { autoDestroy: true } });     // dnd5e deletes the last one itself
  F.fire("deleteItem", rope, { [MODULE]: 1, pentarynStash: "request000000001" }, IDS.uBram);
  F.fire("deleteItem", item("bram", "Love Letter"), {}, IDS.uBram);
  F.fire("updateItem", rope, { system: { quantity: 3 } }, {}, IDS.uBram);
  await flush();
  assert.deepEqual(events(), []);
  F.fire("deleteItem", rope, {}, IDS.uBram);
  F.fire("deleteItem", rope, {}, IDS.uBram);                                // the other tab of the same GM
  F.fire("updateItem", item("mira", "Ring of Secrets"), { system: { quantity: 0 } }, {}, IDS.uMira);
  await flush();
  await flush();
  assert.deepEqual(events().map(e => [e.kind, e.by, e.items, e.knownBy.length]), [["used", IDS.bram, [{ name: "Rope", quantity: 1 }], 4], ["used", IDS.mira, [{ name: "Odd Band", quantity: 1 }], 4]]);
});

test("dropped, given to somebody outside, deleted by the GM: no longer there, but not used up", async () => {
  const before = events().length, rope = item("bram", "Rope");
  const lines = [];
  for (const [n, system] of [{ quantity: 1, uses: { autoDestroy: false } }, { quantity: 4, uses: { autoDestroy: true } }].entries()) {
    F.fire("deleteItem", { ...rope, parent: rope.parent, id: `rope${n}00000000000`, system: { ...rope.system, ...system } }, {}, IDS.uBram);
    await flush();
    lines.push(events().at(-1));
  }
  assert.equal(events().length, before + 2);
  assert.deepEqual(lines.map(e => [e.kind, e.from, e.items[0].quantity]), [["gone", IDS.bram, 1], ["gone", IDS.bram, 4]]);
});

test("dragged from sheet to sheet: it is on somebody else now, not used up", async () => {
  const pack = item("dell", "Backpack"), before = events().length;
  hero("sol").items.push({ ...pack, id: "copy000000000000", _stats: { createdTime: Date.now() } });
  F.fire("deleteItem", pack, {}, IDS.uDell);
  await flush();
  assert.equal(events().length, before);
  hero("sol").items.pop();
  F.fire("deleteItem", pack, {}, IDS.uDell);
  await flush();
  assert.equal(events().length, before + 1);
});

test("used up or gone out of a shared bag: a line for those who know the bag; none out of a private bag, or for what went with its bag", async () => {
  const dell = hero("dell"), pack = item("dell", "Backpack"), all = dell.items;
  const inside = (id, system, extra = {}) => ({ ...item("dell", "Bedroll"), parent: dell, id, ...extra, system: { ...item("dell", "Bedroll").system, ...system } });
  const drink = { quantity: 1, uses: { autoDestroy: true } };
  /** The deleted item is out of the collection when the hook fires. */
  const heard = async (doc, { hook = "deleteItem", args = [{}], items = all.filter(i => i !== doc) } = {}) => {
    const before = events().length;
    dell.items = items;
    F.fire(hook, doc, ...args, IDS.uDell);
    dell.items = all;
    await flush();
    return events().slice(before).map(e => [e.kind, e.by, e.items, e.knownBy]);
  };
  const line = (kind, name = "Bedroll") => [[kind, IDS.dell, [{ name, quantity: 1 }], [IDS.bram, IDS.dell].sort()]];
  assert.deepEqual(await heard(item("dell", "Bedroll")), line("gone"));
  assert.deepEqual(await heard(inside("potion0000000000", drink, { name: "Potion", type: "consumable" })), line("used", "Potion"));
  assert.deepEqual(await heard(inside("empty00000000000", {}), { hook: "updateItem", args: [{ system: { quantity: 0 } }, {}] }), line("used"));
  assert.deepEqual(await heard(inside("withbag000000000", {}), { items: all.filter(i => i !== pack) }), [], "dnd5e deletes the contents after the bag");
  delete pack.flags[MODULE].shared;
  assert.deepEqual(await heard(inside("private000000000", {})), []);
  pack.flags[MODULE].shared = true;
});

test("the same item lost again after it was restored: a line of its own; two tabs of one GM: one", async () => {
  const rope = item("bram", "Rope"), before = events().length;
  for (const createdTime of [1000, 1000, 2000]) {
    F.fire("deleteItem", { ...rope, parent: rope.parent, id: "again00000000000", _stats: { createdTime } }, {}, IDS.uBram);
    await flush();
  }
  assert.equal(events().length, before + 2);
});

test("put into a shared bag of a D&D Beyond character: frozen, in one write for the burst; anybody else's, or a private bag: left alone", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const wrote = [];
  const dellActor = hero("dell");
  dellActor.updateEmbeddedDocuments = async (...args) => wrote.push(args);
  const roll = item("dell", "Bedroll");
  const put = async options => { F.fire("updateItem", roll, { system: { container: roll.system.container } }, options); F.fire("createItem", roll, options); t.mock.timers.tick(SETTLE_MS); await flush(); };
  await put({});
  assert.deepEqual(wrote, [], "not from D&D Beyond");
  dellActor.flags.ddbimporter = { importId: "x" };
  await put({ pentarynStash: "request000000001" });
  assert.deepEqual(wrote, [], "a move freezes by itself");
  await put({});
  assert.deepEqual(wrote, [["Item", [{ _id: roll.id, "flags.ddbimporter.ignoreItemImport": true }], { pentarynStash: true }]]);
  delete item("dell", "Backpack").flags[MODULE].shared;
  await put({});
  assert.equal(wrote.length, 1);
  item("dell", "Backpack").flags[MODULE].shared = true;
  delete dellActor.flags.ddbimporter;
});

test("a sync puts a copy of a thing given away into a shared bag: it is not frozen, or it would stay for good", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const wrote = [], mira = hero("mira"), all = mira.items;
  const made = (id, data) => ({ ...item("mira", "Rope"), parent: mira, id, ...data });
  const pack = made("sack000000000000", { name: "Sack", type: "container", flags: { [MODULE]: { shared: true, knownBy: {} } } });
  const inside = (id, ddb) => made(id, { system: { ...item("mira", "Rope").system, container: pack.id }, flags: { ddbimporter: ddb } });
  const copy = inside("fresh00000000000", { id: 983, definitionId: 12 }), other = inside("other00000000000", { id: 984 });
  mira.updateEmbeddedDocuments = async (_type, rows) => wrote.push(...rows.map(r => r._id));
  mira.items = [pack, copy, other];
  for (const doc of [copy, other]) F.fire("createItem", doc, {});
  t.mock.timers.tick(SETTLE_MS);
  await flush();
  mira.items = all;
  assert.deepEqual(wrote, [other.id]);
});

test("the connection is lost for a moment with no move on its way: nothing happens", () => {
  let reloads = 0;
  foundry.utils.debouncedReload = () => { reloads++; };
  wire.get("disconnect")();
  wire.get("connect")();
  assert.equal(reloads, 0);
});

test("a GM who leaves in the middle of a move: whoever is the active GM now looks for it", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const record = { v: 1, id: "request000000009", kind: "claim", by: "x", at: 0, from: `Actor.${IDS.bram}`, create: [{ to: `Actor.${IDS.sol}`, id: "new0000000000000", source: "Rope000000000000", parent: null, quantity: 1, flag: {} }], raise: [], reduce: [{ id: "Rope000000000000", was: 1, quantity: 0 }], coins: [], mark: [], unmark: [], tab: "gone", state: "open", result: null };
  for (const a of game.actors) Object.defineProperty(a.items, "get", { value: id => a.items.find(i => i.id === id), configurable: true });
  game.user.flags[MODULE] = { intents: { [record.id]: record } };
  F.fire("userConnected", { isGM: false }, false);
  F.fire("userConnected", { isGM: true }, true);
  await flush();
  t.mock.timers.tick(10000);
  await flush();
  assert.ok(game.user.flags[MODULE].intents[record.id], "a player leaving, or a GM coming, is nothing");
  F.fire("userConnected", { isGM: true }, false);
  // the connection is lost for a moment: with a move on its way the page is loaded again, else not
  let reloads = 0;
  foundry.utils.debouncedReload = () => { reloads++; };
  await flush();
  wire.get("disconnect")();
  for (let i = 0; i < 120; i++) { await flush(); t.mock.timers.tick(100); }
  await flush();
  assert.deepEqual(game.user.flags[MODULE].intents, {}, "nothing of it had arrived: dropped");
  assert.equal(reloads, 0, "not while there is nothing to load it from");
  wire.get("connect")();
  assert.equal(reloads, 1);
  game.pentaryn.stash.uninstall();
  assert.equal(wire.size, 0);
});

test("the connection is lost during a History line of its own: loaded again, or no later line would ever be written", async () => {
  const { set } = game.settings;
  let reloads = 0;
  foundry.utils.debouncedReload = () => { reloads++; };
  const blip = () => { wire.get("disconnect")(); wire.get("connect")(); };
  install({ on() {} }, { log: {}, expose() {} });
  try {
    const line = id => recordHistory([{ id, at: 1, kind: "used" }]);
    await line("a");
    game.settings.set = () => Promise.reject(new Error("refused"));
    await assert.rejects(line("b"));
    blip();
    assert.equal(reloads, 0, "one is written, one refused: nothing under way");
    game.settings.set = () => new Promise(() => {});
    void line("c");
    blip();
    assert.equal(reloads, 1);
  } finally {
    game.settings.set = set;
    uninstall();
  }
});
