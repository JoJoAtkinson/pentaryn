// Exactly once (plan 5): every move cut off after each single write, two GM tabs at the same request,
// two requests at the same moment, another module in the way. The module's own code on the virtual
// table of fixtures/table.mjs; at the end every unit and every coin is in exactly one place.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDS, NOW, rawItem, shared } from "./fixtures/party.mjs";
import { PILE_UUID, REQ, Table, itemUuid, play, sitDown, world } from "./fixtures/table.mjs";
import { MODULE, seededRandom } from "../stash-core.mjs";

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
