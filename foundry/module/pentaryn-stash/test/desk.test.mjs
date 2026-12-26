// Exactly once (plan 5): every move cut off after each single write, two GM tabs at the same request,
// two requests at the same moment, another module in the way. The module's own code on the virtual
// table of fixtures/table.mjs; at the end every unit and every coin is in exactly one place.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, NOW, rawItem, shared } from "./fixtures/party.mjs";
import { PILE_UUID, REQ, Table, itemUuid, play, sitDown, world } from "./fixtures/table.mjs";
import { MODULE, seededRandom } from "../stash-core.mjs";
import { makeDesk } from "../desk-adapter.mjs";
import { withoutLost } from "../plan-hands.mjs";
import { recordHistory } from "../settings.mjs";

await sitDown();
const { bram, dell, mira, sol, uBram, uDell, uMira, uSol, gm } = IDS;
const ALL = [bram, dell, mira, sol];
const BOT = "bot0000000000000";
const potions = (n, flag) => rawItem("Potion", { type: "consumable", subtype: "potion", quantity: n, weight: 0.5, flag });
const rope = (over = {}) => rawItem("Rope", { type: "consumable", subtype: "trinket", weight: 5, ...over });
const bag = over => rawItem("Bag", { type: "container", currency: { gp: 3 }, ...over });
const purse = (gp, over = {}) => rawItem("Party Purse", { type: "container", currency: { gp }, flag: { ...shared(ALL), purse: true }, ...over });
const inBag = bag()._id;
const pile = [rawItem("Plate", { type: "equipment", subtype: "heavy", weight: 65 }), potions(5), bag(), rawItem("Gem", { subtype: "gem", quantity: 2, container: inBag })];
const loot = { pile, pileCoins: { gp: 10, sp: 3 }, items: { sol: [potions(1)], dell: [potions(2, shared(ALL))] }, pileFlags: { shareItemsEnabled: true } };
const ddb = { flags: { ddbimporter: { importId: "x" } } };

/** Every kind of move: what it starts from, who asks for what. */
const MOVES = {
  share: [{ items: { bram: [bag(), rope({ container: inBag })] } }, "share", uBram, { items: itemUuid("bram", "Bag") }],
  unshare: [{ items: { bram: [rope({ flag: shared(ALL) })] } }, "unshare", uBram, { items: itemUuid("bram", "Rope") }],
  tell: [{ items: { bram: [rope({ flag: shared([bram]) })], dell: [potions(2, shared([dell, bram]))] } }, "tell", uBram, {}],
  "Move to…": [{ items: { bram: [rope({ flag: shared(ALL) })] } }, "setGroup", uSol, { item: itemUuid("bram", "Rope"), group: "arms" }],
  "claim one": [{ items: { bram: [rope({ flag: shared(ALL) })] } }, "claim", uSol, { item: itemUuid("bram", "Rope") }],
  "claim some": [{ items: { bram: [potions(5, shared(ALL))], sol: [potions(1, shared(ALL))] } }, "claim", uSol, { item: itemUuid("bram", "Potion"), quantity: 2 }],
  "claim some of a D&D Beyond stack": [{ items: { mira: [potions(5, shared(ALL))].map(i => ({ ...i, flags: { ...i.flags, ddbimporter: { id: 3 } } })) }, actors: { mira: ddb } }, "claim", uSol, { item: itemUuid("mira", "Potion"), quantity: 3 }],
  "claim one of two stacks of a D&D Beyond row": [{ items: { mira: [potions(5, shared(ALL)), { ...potions(5), _id: "otherstack000000" }].map(i => ({ ...i, flags: { ...i.flags, ddbimporter: { id: 3 } } })) }, actors: { mira: ddb } }, "claim", uSol, { item: itemUuid("mira", "Potion") }],
  "claim a bag": [{ items: { mira: [bag({ flag: shared(ALL), ddb: { id: 1 } }), rope({ container: inBag, ddb: { id: 2 } })] }, actors: { mira: ddb } }, "claim", uSol, { item: itemUuid("mira", "Bag") }],
  "share the load": [loot, "loot", uSol, { pile: PILE_UUID, mode: "share" }],
  "carry, a new purse": [loot, "loot", uSol, { pile: PILE_UUID, mode: "carry" }],
  "carry, the old purse": [{ ...loot, items: { sol: [purse(1, { flag: { ...shared([sol]), purse: true } })] } }, "loot", uSol, { pile: PILE_UUID, mode: "carry" }],
  "keep, joining a stack": [loot, "loot", uSol, { pile: PILE_UUID, mode: "keep" }],
  "a new fund": [{ coins: { sol: { gp: 9 } } }, "purse.put", uSol, { coins: { gp: 4 } }],
  "into the fund": [{ coins: { sol: { gp: 9 } }, items: { dell: [purse(2)] } }, "purse.put", uSol, { coins: { gp: 4 }, purse: itemUuid("dell", "Party Purse") }],
  "out of the fund": [{ items: { dell: [purse(7)] } }, "purse.take", uSol, { coins: { gp: 4 }, purse: itemUuid("dell", "Party Purse") }],
};

/** The world without the bookkeeping: who has what, with which flags and coins. */
const picture = table => JSON.stringify([table.world.actors.map(a => [a.name, a.system.currency, a.flags[MODULE]?.markers ?? {}, a.items]), table.pile?.own.items.length ?? "gone", table.pile?.own.system.currency ?? null]);
const story = table => [table.history.map(e => e.id), table.world.messages.map(m => m._id)];

/** The move with nothing in its way: what every other run must end like. */
async function smooth(name) {
  const [w, path, sender, request] = MOVES[name];
  const table = new Table(world(w)), tab = table.open();
  const before = table.count();
  const [answer] = await play(table, () => tab.ask(path, sender, { requestId: REQ, ...request }));
  assert.equal(answer.ok, true, name);
  assert.deepEqual(table.count(), before, name);
  return { answer, table, before, writes: table.writes.length, picture: picture(table), story: story(table) };
}

function settled(table, name) {
  assert.deepEqual(table.records.filter(r => r.state !== "done"), [], `${name}: a record left open`);
  for (const t of table.tabs) if (!t.dead) assert.deepEqual(t.world, table.world, `${name}: a tab sees another world`);
}

for (const name of Object.keys(MOVES)) {
  test(`${name}: cut off after each single write, finished or undone at the next login, then asked again: as if nothing had happened`, async () => {
    const want = await smooth(name);
    const [w, path, sender, request] = MOVES[name];
    const ends = { finished: 0, undone: 0 };
    for (let n = 1; n <= want.writes; n++) {
      const at = `${name}, cut after write ${n} of ${want.writes}`;
      const table = new Table(world(w)), first = table.open();
      table.cut(n);
      assert.deepEqual(await play(table, () => first.ask(path, sender, { requestId: REQ, ...request })), [null], at);
      const next = table.open();                                           // the reload: a new tab, a new socket id
      const [out] = await play(table, () => next.do(() => next.moves.resume()));
      assert.equal(out.ok, true, at);
      for (const how of ["finished", "undone"]) ends[how] += out[how].length;
      assert.deepEqual(table.count(), want.before, at);
      settled(table, at);
      const [answer] = await play(table, () => next.ask(path, sender, { requestId: REQ, ...request, at: NOW }));
      assert.deepEqual(answer, want.answer, at);
      assert.equal(picture(table), want.picture, at);
      assert.deepEqual(story(table), want.story, at);
      assert.deepEqual(table.shown, [], `${at}: no error on the GM's screen`);
      settled(table, at);
    }
    assert.ok(ends.undone >= 1 && ends.finished >= 1, `${name}: ${JSON.stringify(ends)}`);
  });
}

test("two tabs of the active GM get the same request: one writes, both give the same answer, whichever is quicker", async () => {
  for (const name of Object.keys(MOVES)) {
    const want = await smooth(name);
    const [w, path, sender, request] = MOVES[name];
    for (const [a, b] of [[20, 20], [5, 90], [90, 5]]) {
      const table = new Table(world(w)), tabs = [table.open({ latency: a }), table.open({ latency: b })];
      const answers = await play(table, ...tabs.map(t => () => t.ask(path, sender, { requestId: REQ, ...request })));
      const at = `${name}, ${a} and ${b} ms`;
      assert.deepEqual(answers, [want.answer, want.answer], at);
      assert.equal(picture(table), want.picture, at);
      assert.deepEqual(story(table), want.story, at);
      assert.equal(new Set(table.writes.filter(x => x.op.documentName !== "User").map(x => x.tab)).size, 1, `${at}: one tab writes`);
      assert.deepEqual(table.shown, [], `${at}: no error on the GM's screen`);
    }
  }
});

test("property: 400 times a slow second tab stakes when the first has already given and stands still: it finishes that move, never a second split", async () => {
  const rnd = seededRandom("the slow tab");
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const heap = [...pile, rawItem("Axe", { type: "weapon", weight: 4 })];
  let met = 0;
  for (let run = 0; run < 400; run++) {
    // the first row is the mildest case found by hand: 57 ms, 156 ms, 364 ms
    const [a, b, gap, stall] = run ? [int(2, 61), int(150, 300), int(0, 300), int(300, 2500)] : [57, 156, 0, 364];
    const name = ["share the load", "share the load", "claim a bag", "carry, a new purse"][run % 4];
    const [w, path, sender, request] = name === "share the load" ? [{ ...loot, pile: heap }, ...MOVES[name].slice(1)] : MOVES[name];
    const table = new Table(world(w)), tabs = [table.open({ latency: a }), table.open({ latency: b })];
    tabs[0].holdAfterGiving = stall;
    const before = table.count(), requestId = `run${String(run).padStart(5, "0")}abcdef`;
    const answers = await play(table, () => tabs[0].ask(path, sender, { requestId, ...request }), async () => {
      await new Promise(resolve => tabs[1].do(() => setTimeout(resolve, gap)));
      return tabs[1].ask(path, sender, { requestId, ...request });
    });
    const at = `run ${run}, ${name}: ${a} and ${b} ms, ${gap} ms apart, held up ${stall} ms`;
    assert.deepEqual(table.count(), before, at);
    settled(table, at);
    assert.equal(answers[0].ok, true, at);
    assert.deepEqual(answers[0], answers[1], at);
    assert.deepEqual([table.history.length, table.world.messages.length], [1, 1], at);
    if (new Set(table.writes.filter(x => x.op.documentName !== "User").map(x => x.tab)).size > 1) met++;
  }
  assert.ok(met > 20, `the second tab took over ${met} times, or this proves nothing`);
});

test("property: 600 times two different requests at almost the same moment, the first tab held up in the middle of one, the second slow: neither writes on what the other has not finished", async () => {
  const rnd = seededRandom("held up");
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const some = [() => ["claim", { item: itemUuid("bram", "Potion"), quantity: int(1, 3) }], () => ["claim", { item: itemUuid("bram", "Rope") }],
    () => ["loot", { pile: PILE_UUID, mode: ["share", "carry", "keep"][int(0, 2)] }], () => ["loot", { pile: PILE_UUID, mode: "share" }], () => ["purse.put", { coins: { gp: int(1, 5) } }]];
  for (let run = 0; run < 600; run++) {
    const w = { ...loot, coins: { sol: { gp: 9 } }, items: { bram: [potions(int(2, 6), shared(ALL)), rope({ flag: shared(ALL) })], sol: [potions(1, shared(ALL))] } };
    const table = new Table(world(w)), tabs = [table.open({ latency: int(2, 60) }), table.open({ latency: int(120, 300) })];
    tabs[0].holdAfterGiving = int(0, 2500);
    const before = table.count(), start = table.clock.now;
    // a player's request reaches both tabs, what a GM does by hand is only in their own
    const asks = [0, 1].map(n => {
      const [path, request] = some[int(0, some.length - 1)](), gap = int(0, 600);
      return { path, sender: [uBram, uDell, uMira, uSol][int(0, 3)], gap, in: run % 2 ? tabs : [tabs[int(0, 1)]], request: { requestId: `run${String(run).padStart(5, "0")}req${n}`, at: start + gap, ...request } };
    });
    await play(table, ...asks.flatMap(({ path, sender, request, gap, in: where }) => where.map(tab => async () => {
      await new Promise(resolve => tab.do(() => setTimeout(resolve, gap + tab.latency)));
      return tab.ask(path, sender, { ...request });
    })));
    const at = `run ${run}, ${tabs.map(t => t.latency)} ms: ${JSON.stringify(asks.map(a => [a.path, a.gap, a.in.length, a.request]))}`;
    assert.deepEqual(table.count(), before, at);
    settled(table, at);
  }
});

test("a page stands still right after its stake, or after storing a changed plan, while the other tab finishes and goes on: it writes nothing old over that", async () => {
  const [w, path, sender, request] = MOVES["into the fund"];
  for (const [write, replied, spends] of [[1, true, false], [2, false, true]]) {
    const table = new Table(world(w)), [slow, quick] = [table.open(), table.open()];
    slow.hold = { write, replied, ms: 7000 };
    const ask = (tab, requestId, coins, at) => async () => {
      await new Promise(resolve => tab.do(() => setTimeout(resolve, at)));
      return tab.ask(path, sender, { ...request, requestId, coins });
    };
    const spend = async () => {                                            // one coin spent while the stake stands: the plan changes
      await new Promise(resolve => quick.do(() => setTimeout(resolve, 100)));
      for (const x of [table.world, ...table.tabs.map(t => t.world)]) x.actors.find(a => a._id === sol).system.currency.gp = 8;
    };
    const calls = [ask(slow, REQ, { gp: 4 }, 0), ask(quick, "request000000002", { gp: 3 }, 1000), ...(spends ? [spend] : [])];
    const answers = await play(table, ...calls);
    assert.deepEqual(answers.slice(0, 2).map(a => a.ok), [true, true], `write ${write}`);
    assert.deepEqual([table.item(dell, "Party Purse").system.currency.gp, table.actor(sol).system.currency.gp], [9, spends ? 1 : 2], `held up after write ${write}`);
    settled(table, `write ${write}`);
  }
});

test("one of two tabs goes in the middle, after any write: the other finishes it and answers in time", async () => {
  for (const name of ["claim a bag", "share the load", "into the fund", "share"]) {
    const want = await smooth(name);
    const [w, path, sender, request] = MOVES[name];
    for (let n = 1; n <= want.writes + 1; n++) {
      const table = new Table(world(w)), tabs = [table.open(), table.open({ latency: 30 })];
      table.cut(n);
      const start = table.clock.now;
      const when = [];
      const answers = await play(table, ...tabs.map((t, i) => () => t.ask(path, sender, { requestId: REQ, ...request }).then(v => { when[i] = table.clock.now - start; return v; })));
      const at = `${name}, cut after ${n}`;
      const alive = tabs.findIndex(t => !t.dead);
      assert.deepEqual(answers[alive], want.answer, at);
      assert.ok(when[alive] < 10000, `${at}: ${when[alive]} ms`);
      assert.equal(picture(table), want.picture, at);
      assert.deepEqual(story(table), want.story, at);
      settled(table, at);
    }
  }
});

test("another GM becomes the active one half-way: they finish it from the first one's record", async () => {
  const want = await smooth("claim a bag");
  const [w, path, sender, request] = MOVES["claim a bag"];
  for (let n = 1; n <= want.writes; n++) {
    const table = new Table(world(w)), first = table.open(), bot = table.open({ user: BOT });
    table.cut(n);
    await play(table, () => first.ask(path, sender, { requestId: REQ, ...request }));
    for (const x of [table.world, bot.world]) x.users.find(u => u._id === gm).active = false;
    const [answer] = await play(table, () => bot.ask(path, sender, { requestId: REQ, ...request, at: NOW }));
    assert.deepEqual(answer, want.answer, `cut after ${n}`);
    assert.equal(picture(table), want.picture, `cut after ${n}`);
    assert.deepEqual(story(table), want.story);
    settled(table, `cut after ${n}`);
  }
});

test("a move the server will not let finish holds up only its own characters, until the page is loaded again", async () => {
  const table = new Table(world({ items: { bram: [rope({ flag: shared(ALL) }), potions(3, shared(ALL))], mira: [rawItem("Axe", { type: "weapon", flag: shared(ALL) })] } })), tab = table.open();
  table.actor(bram).items = table.actor(bram).items.filter(i => i.name !== "Rope");    // gone on the server, still there on this page
  const ask = (t, n, sender, key, name) => play(table, () => t.ask("claim", sender, { requestId: `request00000000${n}`, item: itemUuid(key, name) })).then(([a]) => a);
  assert.ok((await ask(tab, 1, uSol, "bram", "Rope")).threw);
  assert.equal((await ask(tab, 2, uDell, "mira", "Axe")).ok, true);
  for (const n of [3, 4]) assert.equal((await ask(tab, n, uSol, "bram", "Potion")).code, "CONFLICT");
  assert.deepEqual(tab.do(() => tab.moves.open()), ["request000000001"], "it is named, not forgotten");
  assert.equal(tab.notices.filter(([level]) => level === "error").length, 1, "and logged once");
  assert.deepEqual([table.item(bram, "Potion").system.quantity, table.item(sol, "Potion")], [3, undefined]);
  tab.dead = true;
  const next = table.open();
  await play(table, () => next.do(() => next.moves.resume()));
  assert.deepEqual(next.do(() => next.moves.open()), []);
  assert.equal((await ask(next, 5, uSol, "bram", "Potion")).ok, true);
  assert.equal(table.item(sol, "Rope")?.system.quantity, 1);
});

test("another GM becomes the active one while a tab is finishing a move: its History line is there all the same, once", async () => {
  const [w, path, sender, request] = MOVES["claim one"];
  const table = new Table(world(w));
  table.world.users.find(u => u._id === gm).active = false;
  const bot = table.open({ user: BOT });
  bot.changed = () => {
    if (table.item(sol, "Rope")) for (const x of [table.world, bot.world]) x.users.find(u => u._id === gm).active = true;
  };
  const [answer] = await play(table, () => bot.ask(path, sender, { requestId: REQ, ...request }));
  const next = table.open();
  await play(table, () => next.do(() => next.moves.resume()), () => next.ask(path, sender, { requestId: REQ, ...request }));
  assert.deepEqual([answer.ok, table.history.length], [true, 1]);
});

test("the module's own History store takes a line from any GM's page, not only the active one's; from a player's none", async () => {
  const table = new Table(world({})), bot = table.open({ user: BOT }), player = table.open({ user: uSol });
  const line = id => [{ id, at: NOW, kind: "used", by: sol, from: sol, to: [], items: [], coins: {}, knownBy: [sol] }];
  assert.notEqual(bot.game.users.activeGM.id, BOT);
  await play(table, () => player.do(() => recordHistory(line("a"))), () => bot.do(() => recordHistory(line("b"))));
  assert.deepEqual(table.history.map(e => e.id), ["b"]);
});

test("a move left open is finished before the next one is planned, and a login leaves a busy tab alone", async () => {
  const table = new Table(world({ items: { bram: [potions(5, shared(ALL))] } })), first = table.open();
  table.cut(2);                                                            // the record and the copy
  await play(table, () => first.ask("claim", uSol, { requestId: REQ, item: itemUuid("bram", "Potion"), quantity: 2 }));
  const next = table.open();
  const [answer] = await play(table, () => next.ask("claim", uDell, { requestId: "request000000002", item: itemUuid("bram", "Potion"), quantity: 3 }));
  assert.equal(answer.quantity, 3);
  assert.deepEqual([bram, dell, sol].map(id => table.item(id, "Potion")?.system.quantity), [undefined, 3, 2]);
  const busy = new Table(world(loot)), a = busy.open(), b = busy.open();
  const [got, resumed] = await play(busy, () => a.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode: "share" }), async () => {
    await new Promise(resolve => b.do(() => setTimeout(resolve, 30)));     // the record is there, the writes are not
    return b.do(() => b.moves.resume());
  });
  assert.deepEqual([got.ok, resumed], [true, { ok: true, finished: [], undone: [] }]);
  settled(busy, "a busy tab");
});

/** The tab goes after its n-th write; then `change` happens to the world, the next tab opens and resumes. */
async function cutThen(name, n, change) {
  const [w, path, sender, request] = MOVES[name];
  const table = new Table(world(w)), first = table.open(), before = table.count();
  table.cut(n);
  await play(table, () => first.ask(path, sender, { requestId: REQ, ...request }));
  change(table.world, () => table.count());
  const next = table.open();
  const [out] = await play(table, () => next.do(() => next.moves.resume()));
  settled(table, `${name}, cut after ${n}`);
  return { table, before, out };
}

test("cut off when the copy is there, the original deleted by hand: the D&D Beyond marker is still written", async () => {
  for (const [name, ids] of [["claim a bag", ["1", "2"]], ["claim some of a D&D Beyond stack", ["3"]]]) {
    const { table, out } = await cutThen(name, 2, w => { w.actors.find(a => a._id === mira).items = []; });
    assert.deepEqual(out.finished, [REQ], name);
    assert.deepEqual(Object.keys(table.actor(mira).flags[MODULE]?.markers ?? {}), ids, name);
  }
});

test("cut off after the whole first half, and what was received is used up or thrown away since: it was given, once", async () => {
  const sum = ({ things, coins }) => Object.values(things).reduce((n, v) => n + v, coins);
  const drop = (id, name) => w => { const a = w.actors.find(x => x._id === id); a.items = a.items.filter(i => i.name !== name); };
  for (const [name, change, over] of [
    ["claim one", drop(sol, "Rope")], ["claim some", drop(sol, "Potion")], ["carry, a new purse", drop(sol, "Party Purse")], ["into the fund", drop(dell, "Party Purse")],
    ...["Plate", "Bag", "Potion"].flatMap(thing => ALL.map(id => ["share the load", drop(id, thing), `${thing} of ${id}`])),
  ]) {
    const { table: whole } = await smooth(name);
    const half = whole.writes.filter(w => w.batch <= 2).length;           // the record, then all that is given
    let lost;
    const { table, before, out } = await cutThen(name, half, (w, count) => {
      const held = sum(count());
      change(w);
      lost = held - sum(count());
    });
    assert.deepEqual([out.finished, sum(table.count())], [[REQ], sum(before) - lost], `${name} ${over ?? ""}`);
  }
});

test("the connection drops for a moment after any write: the page waits for a reply for ever, so it is loaded again, and the move is there once", async () => {
  for (const name of Object.keys(MOVES)) {
    const { before, table: whole } = await smooth(name);
    const [w, path, sender, request] = MOVES[name];
    for (let n = 1; n <= whole.batches; n++) {
      const at = `${name}, write ${n} of ${whole.batches}`;
      const table = new Table(world(w)), tab = table.open();
      tab.blip = n;
      const answers = await play(table, () => tab.ask(path, sender, { requestId: REQ, ...request }), () => tab.ask("tell", uSol, { requestId: "request000000002" }));
      // no retry either: the page never heard of its own write, so the server would refuse it, "already exists",
      // and the receiver would be taken for one who can have nothing
      assert.deepEqual([answers, tab.moves.busy()], [[null, null], true], at);
      tab.dead = true;
      const next = table.open();
      await play(table, () => next.do(() => next.moves.resume()));
      assert.deepEqual(table.count(), before, at);
      settled(table, at);
      assert.equal(next.moves.busy(), false, at);
    }
  }
});

test("a pile with a thing nobody may take, cut off after each write: that thing is still in it", async () => {
  const w = { ...loot, pile: [...pile, rawItem("Idol", { flags: { "pentaryn-dropbin": { noLoot: true } } })] };
  let writes = 1;
  for (let n = 1; n <= writes; n++) {
    const table = new Table(world(w)), first = table.open(), before = table.count();
    table.cut(n);
    await play(table, () => first.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode: "share" }));
    if (first.dead) writes = n + 1;
    const next = table.open();
    await play(table, () => next.do(() => next.moves.resume()), () => next.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode: "share" }));
    assert.deepEqual([table.count(), table.pile?.own.items.map(i => i.name)], [before, ["Idol"]], `cut after ${n}`);
    settled(table, `cut after ${n}`);
  }
  assert.ok(writes > 5);
});

test("a request that waited longer than its player did is refused before it is planned, and leaves no record", async () => {
  const table = new Table(world({})), tab = table.open();
  let plans = 0;
  const desk = tab.do(() => makeDesk({ log: tab.log, seen: {}, give() {}, takeAway() {}, after() {} }));
  const ask = opts => () => tab.do(() => desk.ask({ id: REQ, by: uSol }, () => { plans++; return { answer: { ok: true } }; }, opts));
  const [late] = await play(table, ask({ asked: table.clock.now - 15000 }));
  assert.deepEqual([late.code, plans, table.writes.length], ["CONFLICT", 0, 0]);
  const [inTime, now] = await play(table, ask({ asked: table.clock.now - 1000 }), ask({}));
  assert.deepEqual([inTime.ok, now.ok, plans], [true, true, 2]);
});

test("resume: a dry run names what it would do; only the active GM runs it", async () => {
  const table = new Table(world(MOVES["claim one"][0])), first = table.open();
  table.cut(1);
  await play(table, () => first.ask("claim", uSol, { requestId: REQ, item: itemUuid("bram", "Rope") }));
  const next = table.open(), bot = table.open({ user: BOT });
  const writes = table.writes.length;
  const [dry, refused] = await play(table, () => next.do(() => next.moves.resume({ dryRun: true })), () => bot.do(() => bot.moves.resume()));
  assert.deepEqual([dry, refused.code, table.writes.length], [{ ok: true, finished: [], undone: [REQ] }, "NOT_GM", writes]);
});

test("another module will not have a copy: that part stays in the pile, is named, and the desk is free again", async () => {
  const table = new Table(world(loot)), tab = table.open();
  tab.veto = op => op.documentName === "Item" && op.action === "create" && op.parentUuid === `Actor.${bram}`;
  const before = table.count();
  const [answer] = await play(table, () => tab.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode: "share" }));
  const want = await smooth("share the load");
  const his = want.answer.got.find(g => g.id === bram)?.items ?? [];
  assert.ok(his.length, "the split gives Bram something, or this proves nothing");
  assert.deepEqual([answer.ok, answer.left, answer.got.some(g => g.id === bram)], [true, his, false]);
  assert.deepEqual(table.count(), before);
  settled(table, "veto");
  const claim = new Table(world(MOVES["claim one"][0])), t = claim.open();
  t.veto = op => op.documentName === "Item";
  const [no] = await play(claim, () => t.ask("claim", uSol, { requestId: REQ, item: itemUuid("bram", "Rope") }));
  assert.deepEqual([no.code, claim.actor(bram).items.length, claim.records.length, claim.history.length], ["CONFLICT", 1, 0, 0]);
  const flag = new Table(world(MOVES.share[0])), f = flag.open();
  f.veto = op => op.documentName === "Item";
  assert.equal((await play(flag, () => f.ask("share", uBram, { requestId: REQ, items: itemUuid("bram", "Bag") })))[0].code, "CONFLICT");
});

test("a receiver can have nothing, coins neither: History names the coins the others got, the pile keeps the rest", async () => {
  const table = new Table(world(loot)), tab = table.open(), before = table.count();
  tab.veto = op => {
    if (op.documentName === "Actor") op.updates = op.updates.filter(u => u._id !== bram);      // the others' rows of the same write go through
    return (op.documentName === "Item" && op.parentUuid === `Actor.${bram}`) || op.updates?.length === 0;
  };
  const [answer] = await play(table, () => tab.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode: "share" }));
  const got = [dell, mira, sol].map(id => table.actor(id).system.currency), [event] = table.history;
  const sum = d => got.reduce((n, c) => n + c[d], 0);
  assert.deepEqual([answer.ok, answer.got.some(g => g.id === bram), event.to.includes(bram)], [true, false, false]);
  assert.deepEqual(event.coins, { gp: sum("gp"), sp: sum("sp") });
  const { gp, sp } = table.pile.own.system.currency;
  assert.deepEqual([gp > 0, gp + event.coins.gp, sp + (event.coins.sp ?? 0)], [true, 10, 3]);
  assert.deepEqual(table.count(), before);
  settled(table, "veto of all");
});

test("a loot's record without its lost receivers: only a purse gone leaves the things; nobody left, no History line", () => {
  const got = [{ id: sol, name: "Sol", items: [{ name: "Rope", quantity: 1 }], coins: { gp: 3 } }, { id: dell, name: "Dell", items: [], coins: { gp: 2 } }];
  const record = { kind: "loot", answer: { ok: true, got, left: [] }, events: [{ id: "x", to: [sol, dell], items: [], coins: { gp: 5 } }], chat: { content: "" } };
  const purse = id => `Actor.${id}.Item.purse00000000000`;
  const { answer, events, chat } = withoutLost(record, [purse(sol), purse(dell)]);
  assert.deepEqual([answer.got, answer.left, events, chat], [[{ ...got[0], coins: {} }], [], [{ id: "x", to: [sol], items: got[0].items, coins: {} }], null]);
  const none = withoutLost(record, [`Actor.${sol}`, `Actor.${dell}`]);
  assert.deepEqual([none.answer.got, none.answer.left, none.events], [[], got[0].items, []]);
});

test("the Party Purse is gone between plan and write, cut off after each write too: the things arrived and are named, the coins stay on the pile", async () => {
  const [w, path, sender, request] = MOVES["carry, the old purse"];
  let writes = 1;
  for (let n = 0; n <= writes; n++) {
    const table = new Table(world(w)), tab = table.open();
    if (n) table.cut(n);
    const at = (ms, change) => async () => {
      await new Promise(resolve => tab.do(() => setTimeout(resolve, ms)));
      for (const x of [table.world, tab.world]) change(x);
    };
    let [answer] = await play(table, () => tab.ask(path, sender, { requestId: REQ, ...request }), at(100, x => { x.scenes[0].tokens.at(-1).own.system.currency.gp = 9; }),   // the plan changes and is stored again
      at(315, x => { x.actors.find(a => a._id === sol).items = []; }));
    if (!n) writes = table.writes.length;
    if (tab.dead) {
      const next = table.open();
      await play(table, () => next.do(() => next.moves.resume()));
      [answer] = await play(table, () => next.ask(path, sender, { requestId: REQ, ...request }));
    }
    const run = `cut after ${n} of ${writes}`;
    settled(table, run);
    assert.deepEqual(table.count(), { things: { Plate: 1, Potion: 5, Bag: 1, Gem: 2 }, coins: 15 }, run);
    assert.equal(answer.ok, true, run);
    if (n) continue;
    assert.deepEqual([answer.got.map(g => [g.id, g.items.length, g.coins]), answer.left], [[[sol, 3, {}]], []]);
    assert.deepEqual([table.history[0].to, table.history[0].items.length, table.history[0].coins], [[sol], 3, {}]);
    assert.deepEqual([table.pile.own.system.currency.gp, table.pile.own.system.currency.sp], [9, 3]);
  }
});

test("a stack to join is gone before its part arrives, and the tab goes: that part stays in the pile", async () => {
  const [w, path, sender, request] = MOVES["share the load"];
  const run = async cut => {
    const table = new Table(world(w)), tab = table.open();
    if (cut) table.cut(cut);
    const at = (ms, change) => async () => {
      await new Promise(resolve => tab.do(() => setTimeout(resolve, ms)));
      for (const x of [table.world, tab.world]) change(x);
    };
    await play(table, () => tab.ask(path, sender, { requestId: REQ, ...request }), at(100, x => { x.scenes[0].tokens.at(-1).own.system.currency.gp = 9; }),   // the plan changes and is stored again
      at(315, x => { for (const a of x.actors) a.items = []; }));
    return table;
  };
  const whole = await run();
  assert.deepEqual(whole.writes.filter(x => x.batch <= 3).map(x => x.op.documentName).slice(0, 3), ["User", "User", "Item"], "stored twice, then given");
  const table = await run(whole.writes.filter(x => x.batch <= 3).length), next = table.open();
  await play(table, () => next.do(() => next.moves.resume()));
  settled(table, "resumed");
  assert.deepEqual(table.count(), whole.count());
  assert.equal(table.count().things.Potion, 5, "the heroes' own three were thrown away, nothing else");
});

test("another module will not have a copy, and the tab goes: what was vetoed still counts as never given", async () => {
  const refuse = tab => { tab.veto = op => op.documentName === "Item" && op.action === "create" && op.parentUuid === `Actor.${bram}`; };
  const run = async n => {
    const table = new Table(world(loot)), tab = table.open(), before = table.count();
    refuse(tab);
    table.cut(n);
    await play(table, () => tab.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode: "share" }));
    const noted = table.records.some(r => r.given), next = table.open();
    refuse(next);
    await play(table, () => next.do(() => next.moves.resume()));
    settled(table, `cut after ${n}`);
    return { table, before, noted };
  };
  const { writes } = (await run(Infinity)).table;
  const [note, back] = writes.flatMap((w, i) => (w.op.documentName === "User" && Object.keys(w.op.updates[0]).some(k => k.endsWith(".given")) ? [i + 1] : []));
  assert.equal(back, note + 1, "the note is taken back at once");
  for (let n = 1; n <= writes.length; n++) {
    const { table, before, noted } = await run(n);
    if (!noted) assert.deepEqual(table.count(), before, `cut after ${n}`);
    else assert.ok(n < back, `cut after ${n}: the note still stands`);
  }
});

test("another module would keep the original: once the copy is there, it is not asked", async () => {
  const table = new Table(world(MOVES["claim one"][0])), tab = table.open();
  tab.veto = op => op.action === "delete";
  await play(table, () => tab.ask("claim", uSol, { requestId: REQ, item: itemUuid("bram", "Rope") }));
  assert.deepEqual(table.count().things, { Rope: 1 });
});

test("every write of a move says so, for dropbin's ledger", async () => {
  for (const name of Object.keys(MOVES)) {
    const { table } = await smooth(name);
    for (const { op } of table.writes.filter(w => !["Setting", "ChatMessage"].includes(w.op.documentName))) assert.equal(op.pentarynStash, REQ, name);
  }
});

test("finished records go after ten minutes, not before", async () => {
  const table = new Table(world({ items: { bram: [rope({ flag: shared(ALL) }), potions(2, shared(ALL))] } })), tab = table.open();
  const ask = (n, group) => play(table, () => tab.ask("setGroup", uSol, { requestId: `request00000000${n}`, item: itemUuid("bram", "Rope"), group }));
  await ask(1, "arms");
  table.clock.now += 9 * 60000;
  await ask(2, "gear");
  assert.equal(table.records.length, 2);
  table.clock.now += 2 * 60000;
  await ask(3, "magic");
  assert.deepEqual(table.records.map(r => r.id.at(-1)), ["2", "3"]);
});

test("property: 400 tables, two or three requests at once over two tabs, slow or fast, one cut off anywhere — each unit and coin in one place, both tabs of one mind", async () => {
  const rnd = seededRandom("the table");
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const players = [[uBram, "bram"], [uDell, "dell"], [uMira, "mira"], [uSol, "sol"]];
  const met = { cut: 0, taken: 0, short: 0, both: 0 };
  for (let run = 0; run < 400; run++) {
    const w = { ...loot, coins: { sol: { gp: 9 }, bram: { gp: 5 } }, items: { bram: [potions(int(2, 6), shared(ALL)), rope({ flag: shared(ALL) })], dell: [purse(int(3, 8)), bag({ flag: shared(ALL) }), rawItem("Gem", { container: inBag })], sol: [potions(1, shared(ALL))] } };
    const table = new Table(world(w)), tabs = [table.open({ latency: int(2, 100) }), table.open({ latency: int(2, 100) })];
    const before = table.count();
    const some = [
      () => ["claim", { item: itemUuid("bram", "Potion"), quantity: int(1, 3) }], () => ["claim", { item: itemUuid("bram", "Rope") }], () => ["claim", { item: itemUuid("dell", "Bag") }],
      () => ["loot", { pile: PILE_UUID, mode: ["share", "carry", "keep"][int(0, 2)] }], () => ["purse.take", { purse: itemUuid("dell", "Party Purse"), coins: { gp: int(1, 4) } }], () => ["purse.put", { coins: { gp: int(1, 5) } }], () => ["tell", {}],
    ];
    const asks = Array.from({ length: int(2, 3) }, (_, n) => {
      const [path, request] = some[int(0, some.length - 1)]();
      return { path, sender: players[int(0, 3)][0], request: { requestId: `run${String(run).padStart(4, "0")}request${n}`, ...request }, gap: int(0, 300) };
    });
    const cut = rnd() < 0.5;
    if (cut) table.cut(int(1, 25));
    // a request reaches both tabs, not at the same moment
    const calls = asks.flatMap(({ path, sender, request, gap }) => tabs.map(tab => async () => {
      await new Promise(resolve => tab.do(() => setTimeout(resolve, gap + tab.latency)));
      return tab.ask(path, sender, { ...request });
    }));
    const answers = await play(table, ...calls);
    const at = `run ${run}: ${JSON.stringify(asks)}`;
    if (tabs.some(t => t.dead)) {
      met.cut++;
      const next = table.open();
      await play(table, () => next.do(() => next.moves.resume()));
    }
    assert.deepEqual(table.count(), before, at);
    settled(table, at);
    for (let i = 0; i < answers.length; i += 2) {
      const [a, b] = answers.slice(i, i + 2);
      if (a && b) { met.both++; assert.deepEqual([a.ok, a.item ?? null], [b.ok, b.item ?? null], at); }
      if (a?.code === "ALREADY_TAKEN") met.taken++;
      if (a?.code === "NOT_ENOUGH") met.short++;
    }
    for (const a of table.world.actors) for (const i of a.items) if (i.system.container) assert.ok(a.items.some(b => b._id === i.system.container), `${at}: ${i.name} lost its bag`);
    assert.equal(new Set(table.history.map(e => e.id)).size, table.history.length, at);
  }
  for (const [what, times] of Object.entries(met)) assert.ok(times > 5, `never met: ${what} (${times})`);
});

test("property: 300 times two different requests, each in only one of the two tabs (the GM's own drag, and a player's), at almost the same moment", async () => {
  const rnd = seededRandom("two hands");
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  let clash = 0;
  for (let run = 0; run < 300; run++) {
    const table = new Table(world({ items: { bram: [potions(5, shared(ALL)), rope({ flag: shared(ALL) })] } })), tabs = [table.open({ latency: int(2, 100) }), table.open({ latency: int(2, 100) })];
    const before = table.count();
    const what = ["Potion", rnd() < 0.7 ? "Potion" : "Rope"], gap = int(0, 400);
    const [a, b] = await play(table, () => tabs[0].ask("claim", gm, { requestId: `a${run}request000`, item: itemUuid("bram", what[0]), actor: sol, quantity: 3 }), async () => {
      await new Promise(resolve => tabs[1].do(() => setTimeout(resolve, gap)));
      return tabs[1].ask("claim", uDell, { requestId: `b${run}request000`, item: itemUuid("bram", what[1]), quantity: what[1] === "Rope" ? 1 : 3 });
    });
    const at = `run ${run}, ${gap} ms apart, ${tabs.map(t => t.latency)}`;
    assert.deepEqual(table.count(), before, at);
    settled(table, at);
    if (what[1] === "Rope") assert.deepEqual([a.ok, b.ok], [true, true], at);
    else { clash++; assert.deepEqual([a.ok, b.ok].filter(Boolean).length, 1, at); assert.equal((a.ok ? b : a).code, "NOT_ENOUGH", at); }
    assert.deepEqual(table.shown, [], at);
  }
  assert.ok(clash > 100);
});
