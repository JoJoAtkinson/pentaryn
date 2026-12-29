// Every flow of plan section 2 from the press to the other players' screens, nothing faked in between:
// each player's own window over their own copy of the world, the real API, the relay to every tab of the
// active GM, the real moves, the server's broadcast back (fixtures/table.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { DAY, IDS, NOW, rawItem, shared, wall } from "./fixtures/party.mjs";
import { PILE_UUID, Table, itemUuid, play, sitDown, tabNow, world } from "./fixtures/table.mjs";
import { stubApps } from "./fixtures/window.mjs";
import { MODULE } from "../stash-core.mjs";
import { MANIFEST } from "../api-manifest.mjs";
import { buildApiFor } from "../api.mjs";
import { partyCut } from "../party-adapter.mjs";
import { pileCut } from "../pile-cut.mjs";
import { WRITER_G } from "../settings.mjs";
import { registerQueries } from "../lib/queries.mjs";

const F = await sitDown();
stubApps(F);
const { StashApp, DRAG_TYPE, configureStashApp } = await import("../stash-app.mjs");
const { CardApp } = await import("../card-app.mjs");
const { askCoins, askConfirm, askGroup, askQuantity } = await import("../ask-dialog.mjs");
const { toggleShare } = await import("../sheet.mjs");
registerQueries(MANIFEST, () => tabNow().api, { g: WRITER_G });
configureStashApp({ api: () => tabNow().api, log: { notify: (_level, text) => tabNow().toasts.push(text), warn: (...a) => assert.fail(a.join(" ")) },
  ask: { quantity: askQuantity, coins: askCoins, confirm: askConfirm, group: askGroup }, card: CardApp });

const { bram, dell, mira, sol, uBram, uDell, uMira, uSol, gm } = IDS;
const ALL = [bram, dell, mira, sol];
const rope = (over = {}) => rawItem("Rope", { type: "consumable", subtype: "trinket", weight: 5, ...over });
const potions = (quantity, flag) => rawItem("Potion", { type: "consumable", subtype: "potion", quantity, weight: 0.5, flag });

/** One browser tab with the module running and its window open. */
class Seat {
  constructor(table, user) {
    this.tab = table.open({ user });
    this.tab.toasts = [];
    this.tab.api = this.do(() => buildApiFor({ log: this.tab.log, reg: { ids: () => [] }, setting: key => game.settings.get(MODULE, key), contributions: [],
      exposed: { partyCut, pileCut, moves: this.tab.moves }, uninstall() {} }));
    this.app = this.do(() => new StashApp());
    this.tab.changed = () => this.do(() => this.app.refresh());
  }
  do(fn) { return this.tab.do(fn); }
  open() { return this.do(() => this.app.render({ force: true })); }
  row(name) { return this.app.$$(".pst-row").find(r => r.querySelector(".pst-name").text.startsWith(name)) ?? null; }
  /** "Rope: Bram" for every row, as it is drawn. */
  get rows() { return this.app.$$(".pst-row").map(r => `${r.querySelector(".pst-title").text}: ${r.querySelector(".pst-carrier").getAttribute("alt")}`); }
  press(name, action = "take") { return () => this.do(() => this.app.click(this.row(name).querySelector(`[data-action="${action}"]`))); }
  menu(name, label) { return () => this.do(() => this.app.menu.entries.find(e => e.label.endsWith(label)).onClick(null, this.row(name))); }
  /** Press the sheet's share icon on an item of the player's own. */
  sheet(actorId, item) { return () => this.do(() => toggleShare({ api: this.tab.api, log: { notify: (_l, text) => this.tab.toasts.push(text) } }, game.actors.get(actorId).items.get(rawItem(item)._id))); }
  get history() { return this.app.$$(".pst-history li span").map(s => s.text); }
}

/** A table with the headless GM's two tabs (the bridge's and a browser's) and these players, windows open. */
async function sit(w, ...users) {
  const table = new Table(world(w));
  const seats = [gm, gm, ...users].map(u => new Seat(table, u));
  await play(table, ...seats.map(s => () => s.open()));
  F.dialogs.length = 0;
  F.answers.length = 0;
  return { table, master: seats[0], other: seats[1], seats: seats.slice(2) };
}

test("share on the sheet: it is in the window of everybody in reach, and nowhere else; private again, it is gone", async () => {
  const { table, seats: [b, d, s] } = await sit({ items: { bram: [rope()] }, walls: [wall(3, -9, 3, 9)] }, uBram, uDell, uSol);
  assert.deepEqual([b.rows, d.rows, s.rows], [[], [], []]);
  await play(table, b.sheet(bram, "Rope"));
  assert.deepEqual([b.rows, d.rows, s.rows], [["Rope: Bram"], ["Rope: Bram"], []], "Sol is behind the wall");
  assert.deepEqual(b.tab.toasts, ["Shared. Dell and Mira can see it."]);
  assert.equal(b.row("Rope").querySelector(".pst-take"), null);
  assert.ok(d.row("Rope").querySelector(".pst-new"));
  await play(table, b.menu("Rope", "private"));
  assert.deepEqual([b.rows, d.rows], [[], []]);
  await play(table, b.sheet(bram, "Rope"), () => b.do(() => b.app.setTab("history")), () => s.do(() => s.app.setTab("history")));
  assert.deepEqual(b.history, ["Bram shared Rope.", "Bram made Rope private.", "Bram shared Rope."]);
  assert.deepEqual(s.history, []);
});

test("I'll carry it, pressed by two in the same instant: one has it, the other is told who; every window says so", async () => {
  const { table, seats: [b, d, s] } = await sit({ items: { bram: [rope({ flag: shared(ALL) })] } }, uBram, uDell, uSol);
  await play(table, d.press("Rope"), s.press("Rope"));
  assert.deepEqual(table.count().things, { Rope: 1 });
  const winner = table.actor(dell).items.length ? "Dell" : "Sol";
  const loser = winner === "Dell" ? s : d;
  for (const seat of [b, d, s]) assert.deepEqual(seat.rows, [`Rope: ${winner}`]);
  assert.deepEqual(loser.tab.toasts, [`${winner} already took it.`]);
  assert.equal(table.world.messages.length, 1, "one line, from two GM tabs");
});

test("part of a stack, over the limit: how many is asked, the warning is said, both stacks are listed", async () => {
  const { table, seats: [s] } = await sit({ items: { bram: [potions(5, shared([bram, sol]))], sol: [rawItem("Anvil", { weight: 150 })] } }, uSol);
  F.answers.push({ n: "2" });
  await play(table, s.press("Potion"));
  assert.match(F.dialogs[0].content, /How many of Potion\? \(1 to 5\)/);
  assert.deepEqual(s.rows, ["Potion ×3: Bram", "Potion ×2: Sol"]);
  assert.deepEqual(s.tab.toasts, ["Sol is now 1 lb over the carrying limit."]);
  assert.equal(s.app.$(".pst-overs").text, "Sol is 1 lb over");
});

test("one thing out of a shared bag: it leaves the bag, its button follows the same rules as a row's", async () => {
  const bag = rawItem("Bag", { type: "container", flag: shared(ALL) });
  const { table, seats: [s] } = await sit({ items: { bram: [bag, rope({ container: bag._id }), rawItem("Cloak", { type: "equipment", container: bag._id, equipped: true })] } }, uSol);
  await play(table, s.press("Bag", "expand"));
  const inner = name => s.app.$$(".pst-inner").find(r => r.querySelector(".pst-name").text === name);
  assert.equal(inner("Cloak").querySelector(".pst-reason").text, "Bram is using it.");
  assert.ok(inner("Cloak").querySelector(".pst-take").hasAttribute("disabled"));
  await play(table, () => s.do(() => s.app.click(inner("Rope").querySelector(".pst-take"))));
  assert.deepEqual(s.rows, ["Bag: Bram", "Rope: Sol"]);
  assert.equal(table.item(sol, "Rope").system.container, null);
});

test("Tell them: the bar goes from one screen and the row comes onto the other", async () => {
  const { table, seats: [b, s] } = await sit({ items: { bram: [rope({ flag: shared([bram, dell, mira]) })] } }, uBram, uSol);
  assert.deepEqual([b.app.$(".pst-tell-text").text, s.rows], ["Sol doesn't know about 1 of these", []]);
  F.answers.push(true);
  await play(table, () => b.do(() => b.app.click(b.app.$('[data-action="tell"]'))));
  assert.deepEqual([b.app.$(".pst-tell").text, s.rows, b.tab.toasts], ["", ["Rope: Bram"], ["Told Sol about 1 thing."]]);
});

test("Move to…: the row changes its group on every screen", async () => {
  const { table, seats: [b, s] } = await sit({ items: { bram: [rope({ flag: shared(ALL) })] } }, uBram, uSol);
  const groups = seat => seat.app.$$(".pst-head-title").map(h => h.text);
  assert.deepEqual(groups(b), ["Tools & gear"]);
  F.answers.push({ group: "treasure" });
  await play(table, s.menu("Rope", "move"));
  assert.deepEqual([groups(b), groups(s)], [["Treasure"], ["Treasure"]]);
});

test("the party fund: put in and take out, the coins on both screens and in History", async () => {
  const purse = rawItem("Party Purse", { type: "container", currency: { gp: 10 }, flag: { ...shared(ALL), purse: true } });
  const { table, seats: [m, s] } = await sit({ items: { mira: [purse] }, coins: { sol: { gp: 7 } } }, uMira, uSol);
  F.answers.push({ gp: "5" });
  await play(table, s.press("Party Purse", "purseIn"));
  assert.match(m.row("Party Purse").querySelector(".pst-sub").text, /15 gp/);
  assert.equal(s.row("Party Purse").querySelector('[data-action="purseOut"]'), null, "gold comes out by a wish; the way itself stays for the GM");
  const take = () => s.do(() => s.app.purse(itemUuid("mira", "Party Purse"), "take"));
  F.answers.push({ gp: "12" });
  await play(table, take);
  assert.match(m.row("Party Purse").querySelector(".pst-sub").text, /3 gp/);
  F.answers.push({ gp: "4" });
  await play(table, take);
  assert.deepEqual(s.tab.toasts, ["There are not enough coins."]);
  assert.equal(table.count().coins, 17);
  await play(table, () => m.do(() => m.app.setTab("history")));
  assert.deepEqual(m.history, ["Sol took 12 gp from the party purse.", "Sol put 5 gp into the party purse."]);
});

test("the GM drags a row onto somebody, in a fight and through a wall: it moves, and History says a GM did what a GM did", async () => {
  const { table, master, seats: [b, s] } = await sit({ items: { bram: [rope({ flag: shared(ALL) })] }, combats: [{ started: true, actors: [bram] }], walls: [wall(3, -9, 3, 9)] }, uBram, uSol);
  assert.equal(s.row("Rope").querySelector(".pst-reason").text, "Bram is out of sight.");
  const dataTransfer = { getData: k => (k === DRAG_TYPE ? itemUuid("bram", "Rope") : "") };
  await play(table, () => master.do(() => master.app.$$(".pst-member").find(m => m.dataset.dropActor === sol).fire("drop", { dataTransfer })));
  for (const seat of [master, b, s]) assert.deepEqual(seat.rows, ["Rope: Sol"]);
  await play(table, () => master.do(() => master.tab.api.unshare({ items: table.actor(sol).items.map(i => `Actor.${sol}.Item.${i._id}`) })), () => b.do(() => b.app.setTab("history")));
  assert.deepEqual(b.history, ["The GM made Rope private.", "The GM moved Rope from Bram to Sol."]);
  assert.equal(table.world.messages[0].content, '<div class="pentaryn-stash pst-chat"><p>The GM moved Rope from Bram to Sol.</p></div>');
});

test("the three loot buttons, from the player's own tab: the pile, the windows and the chest itself", async () => {
  const pile = () => [rawItem("Plate", { type: "equipment", subtype: "heavy", weight: 65 }), potions(4)];
  for (const [mode, listed] of [["share", 6], ["carry", 3], ["keep", 0]]) {
    const { table, seats: [b, s] } = await sit({ pile: pile(), pileCoins: { gp: 9 } }, uBram, uSol);
    const may = s.do(() => s.tab.api.canLoot({ pile: PILE_UUID, actor: `Actor.${sol}` }));
    assert.deepEqual([may[mode].ok, may.inReach.length], [true, 4]);
    const [answer] = await play(table, () => s.do(() => s.tab.api.loot({ pile: PILE_UUID, mode, actor: `Actor.${sol}`, items: null })));
    assert.deepEqual([answer.ok, answer.left, answer.emptied, table.pile], [true, [], true, undefined], mode);
    assert.deepEqual([table.count().things, table.count().coins], [{ Plate: 1, Potion: 4 }, 9]);
    const count = seat => seat.app.$$(".pst-row").length;
    assert.equal(count(b), count(s));
    // at most a potion each, the plate, and the one Party Purse all the coins are in
    if (mode === "share") assert.ok(count(b) >= 3 && count(b) <= listed && s.rows.filter(r => r === "Party Purse: Sol").length === 1, s.rows.join());
    else assert.equal(count(b), listed, mode);
  }
});

test("no GM at the table: the window reads, a press says so, nothing hangs", async () => {
  const { table, seats: [s] } = await sit({ items: { bram: [rope({ flag: shared(ALL, NOW - DAY) })] } }, uSol);
  for (const u of [...table.world.users, ...s.tab.world.users]) if (u.role >= 3) u.active = false;
  await play(table, () => s.do(() => s.app.refresh()));
  assert.match(s.app.$(".pst-status").text, /No GM connected\./);
  await play(table, s.press("Rope"));
  assert.deepEqual([s.tab.toasts, s.rows, table.writes.length], [["No GM connected."], ["Rope: Bram"], 0]);
});
