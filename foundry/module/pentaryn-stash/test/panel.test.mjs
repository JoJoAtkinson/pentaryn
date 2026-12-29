// The window's render model (core/panel.mjs) from real views of the synthetic party: every row state,
// the load strip, the bar, the crossed-out eye, the groups, search, bags, the purse and History.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readJSON } from "./kit/harness.mjs";
import {
  HISTORY_KINDS, buildView, coinText, historyModel, innerState, listModel, loadModel, purseState, rowState, stripOrder, tellText,
} from "../stash-core.mjs";
import { CORRIDOR, IDS, LIST, NOW, cut, member, party, shared, token, wall } from "./fixtures/party.mjs";

const { bram, dell, mira, sol } = IDS;
const DOOR = [...CORRIDOR, wall(4, 3, 5, 3, { door: 1 })];   // shuts Dell off from Mira (and so Sol)

/** A view as the API gives it: the two sentence fields stubbed, group titles added. */
function see(key, cutNow = party(), asGM = false) {
  const sender = key && !asGM ? { id: IDS[`u${key[0].toUpperCase()}${key.slice(1)}`], isGM: false } : { id: IDS.gm, isGM: true };
  const v = buildView(cutNow, { viewer: key ? IDS[key] : null, sender, now: NOW, newDays: 9, list: LIST });
  return {
    ...v,
    groups: ["unidentified", "potions", "arms", "magic", "gear", "treasure"].map(id => ({ id, title: id.toUpperCase() })),
    rows: v.rows.map(r => ({ ...r, reachText: r.reach ? `away:${r.reach}` : null, claim: r.claim.ok ? r.claim : { ...r.claim, reason: `no:${r.claim.code}` } })),
    carriers: v.carriers.map(c => ({ ...c, reachText: c.reach ? `away:${c.reach}` : null })),
  };
}
const row = (v, name) => v.rows.find(r => r.name === name);
const flat = model => model.sections.flatMap(s => s.rows.map(r => `${s.id}/${r.name}`));

test("row states: yours, claimable, in use, out of reach, a fight, a GM", () => {
  const v = see("sol");
  assert.deepEqual([rowState(row(v, "Garnet"), v).take, rowState(row(v, "Garnet"), v).reason], [null, null], "your own: no button");
  assert.equal(rowState(row(v, "Potion of Healing"), v).take, "ok");
  assert.deepEqual(rowState(row(v, "Cloak of Eyes"), v), { out: false, blocked: true, reason: "no:IN_USE", why: "no:IN_USE", take: "off", over: 0 });

  const shut = see("bram", party({ walls: DOOR }));
  const far = rowState(row(shut, "Party Purse"), shut);
  assert.deepEqual([far.out, far.take, far.reason], [true, "off", "no:OUT_OF_REACH"], "the refusal's own sentence");
  const farInUse = { ...row(shut, "Party Purse"), claim: { ok: false, code: "IN_USE", reason: "no:IN_USE" } };
  assert.equal(rowState(farInUse, shut).reason, "away:NO_SIGHT", "out of reach says why, not who uses it");

  const fight = see("bram", party({ members: party().members.map(m => ({ ...m, inCombat: m.id === bram })) }));
  const held = rowState(row(fight, "Party Purse"), fight);
  assert.deepEqual([held.take, held.reason, held.why], ["off", null, "no:IN_COMBAT"], "your own fight: the line at the top says it, the button's tooltip too, the row does not repeat it");
  const theirs = see("bram", party({ members: party().members.map(m => ({ ...m, inCombat: m.id === mira })) }));
  assert.equal(rowState(row(theirs, "Party Purse"), theirs).reason, "no:IN_COMBAT", "somebody else's fight: on their rows");

  const gm = see(null);
  assert.ok(gm.rows.every(r => rowState(r, gm).take === null && rowState(r, gm).reason === null));
});

test("a claim past the limit is allowed and carries how far", () => {
  const v = see("mira");
  assert.ok(rowState(row(v, "Rope"), v).over > 0);
});

test("reach changes never move, add or remove a row, by kind or by carrier", () => {
  const before = see("bram"), after = see("bram", party({ walls: DOOR }));
  for (const by of ["kind", "carrier"]) assert.deepEqual(flat(listModel(after, { by })), flat(listModel(before, { by })), by);
});

test("six groups in the fixed order, empty ones left out; alphabetical inside", () => {
  const m = listModel(see("sol"), {});
  assert.deepEqual(m.sections.map(s => s.id), ["unidentified", "potions", "magic", "gear", "treasure"]);
  assert.deepEqual(m.sections.at(-1).rows.map(r => r.name), ["Garnet", "Party Purse"]);
  assert.equal(m.sections[0].rows[0].code, null, "the code is in the found name already");
});

test("by carrier: party order, each header with the load of those in reach (a GM: everybody's), an over one marked, a far one greyed", () => {
  const m = listModel(see("sol", party({ walls: DOOR })), { by: "carrier" });
  assert.deepEqual(m.sections.map(s => [s.title, s.drop, s.out, s.over]), [["Bram", bram, true, false], ["Dell", dell, true, false], ["Mira", mira, false, true], ["Sol", sol, false, false]]);
  assert.deepEqual(m.sections.map(s => s.load?.data.carried ?? null), [null, null, "130", "50"], "the strip does not tell Bram's pounds either");
  const mine = listModel(see("bram", party({ walls: DOOR })), { by: "carrier" });
  assert.deepEqual(mine.sections[0].load, { key: "PENTARYN_STASH.Window.Carrying", data: { carried: "141", limit: "270" } });
  assert.deepEqual(mine.sections.map(s => [s.title, s.load !== null, s.over]), [["Bram", true, false], ["Dell", true, false], ["Mira", false, false]], "nor that she is over");
  const all = listModel(see(null, party({ walls: DOOR })), { by: "carrier" });
  assert.deepEqual(all.sections.map(s => [s.load !== null, s.over]), [[true, false], [true, false], [true, true], [true, false]]);
});

test("search: across name, carrier and what is in a bag (which opens); nothing found is said by the counts", () => {
  const v = see("bram");
  assert.deepEqual(flat(listModel(v, { query: "heal" })), ["potions/Potion of Healing"]);
  const bed = listModel(v, { query: "bedroll" });
  assert.deepEqual(bed.sections.flatMap(s => s.rows).map(r => [r.name, r.expanded, r.contents.map(c => c.name)]), [["Backpack", true, ["Bedroll"]]]);
  assert.deepEqual([listModel(v, { query: "zzz" }).shown, listModel(v, { query: "zzz" }).total > 0], [0, true]);
});

test("a bag opens on request; what is inside claims by the bag's reach, the fight and its own use", () => {
  const v = see("bram");
  const closed = listModel(v, {}).sections.flatMap(s => s.rows).find(r => r.name === "Backpack");
  assert.deepEqual([closed.expandable, closed.expanded, closed.contents], [true, false, []]);
  const opened = listModel(v, { open: new Set([closed.uuid]) }).sections.flatMap(s => s.rows).find(r => r.name === "Backpack");
  assert.deepEqual(opened.contents.map(c => [c.name, c.take]), [["Bedroll", "ok"]]);

  const bag = row(v, "Backpack"), inner = bag.contents[0];
  for (const code of ["IN_USE", "IN_COMBAT"]) {
    const no = innerState({ ...inner, claim: { ok: false, code, reason: `says ${code}` } }, bag, v);
    assert.deepEqual([no.take, no.reason], ["off", `says ${code}`]);
  }
  assert.equal(innerState(inner, { ...bag, inReach: false, reachText: "away" }, v).take, "off");
  assert.equal(innerState(inner, { ...bag, mine: true }, v).take, null);
  assert.equal(innerState(inner, bag, { ...v, viewer: null }).take, null);
});

test("the party purse: yours always, another's only in reach and out of a fight, never for the GM's look", () => {
  const v = see("bram");
  const purse = row(v, "Party Purse");
  assert.equal(purseState(purse, v), "ok");
  const state = (key, change, over = {}, gm = false) => {
    const w = party(over);
    w.members = w.members.map(m => ({ ...m, ...change(m) }));
    const seen = see(key, w, gm);
    return purseState(row(seen, "Party Purse"), seen);
  };
  const fights = id => m => ({ inCombat: m.id === id });
  assert.equal(state("bram", () => ({}), { walls: DOOR }), "off");
  assert.equal(state("bram", () => ({}), { walls: DOOR }, true), "off", "out of reach, for a GM looking as Bram too");
  assert.equal(state("bram", fights(bram)), "off");
  assert.equal(state("bram", fights(bram), {}, true), "ok", "a GM looking as Bram is held by no fight");
  assert.equal(state("mira", fights(mira)), "ok", "your own");
  const worn = m => ({ ...fights(mira)(m), items: m.items.map(i => (i.name === "Party Purse" ? { ...i, equipped: true } : i)) });
  assert.equal(state("bram", worn), "off", "equipped, and its carrier in a fight");
  assert.equal(purseState({ ...purse, purse: { ...purse.purse, ok: false } }, v), "off", "somebody else's character looked at");
  assert.equal(purseState(row(v, "Rope"), v), null);
  assert.equal(purseState(purse, { ...v, viewer: null }), null);
  assert.equal(coinText({ sp: 3, gp: 12, cp: 0 }), "12 gp, 3 sp");
  assert.equal(listModel(v, {}).sections.at(-1).rows.find(r => r.purse).purse.coins, "100 gp");
});

test("the load strip: bars capped at full, the party over people in reach, the fix named", () => {
  const m = loadModel(see("bram"));
  assert.deepEqual(m.far, []);
  assert.deepEqual(m.near.map(x => [x.name, x.state, x.width]), [["Bram", "ok", 52], ["Dell", "warn", 94], ["Mira", "over", 100], ["Sol", "ok", 33]]);
  assert.deepEqual(m.overs, [{ key: "PENTARYN_STASH.Window.Over", data: { name: "Mira", over: "10" } }]);
  assert.deepEqual(m.party.tip.data, { carried: "491", limit: "720" });
  const shut = loadModel(see("bram", party({ walls: DOOR })));
  assert.deepEqual([shut.near.map(x => x.name), shut.far.map(x => x.name)], [["Bram", "Dell"], ["Mira", "Sol"]]);
  assert.deepEqual(shut.far.map(x => [x.state, x.tip]), [["none", null], ["none", null]], "no red bar and no pounds of somebody out of reach");
  assert.deepEqual(shut.party.tip.data, { carried: "311", limit: "450" });
  assert.deepEqual(shut.overs, [], "Mira is behind the door: her weight is not this player's news");
  assert.equal(loadModel(see("mira", party({ walls: DOOR }))).overs.length, 1, "her own window says it");
  assert.equal(loadModel(see("bram", party({ enabled: false }))), null);
});

test("the strip's order: the reader, those in reach, then the rest; kept while the window is open", () => {
  const open = see("mira", party({ walls: DOOR }));
  const order = stripOrder(open);
  assert.deepEqual(order, { near: [mira, sol], far: [bram, dell] }, "the reader first, then by name");
  assert.deepEqual(stripOrder(see("mira"), order), order, "the door opens: nobody jumps");
  const all = loadModel(see("mira"), order);
  assert.deepEqual(all.far.map(x => [x.name, x.inReach, x.state]), [["Bram", true, "ok"], ["Dell", true, "warn"]], "but their bars are told");
  assert.deepEqual(stripOrder(see("mira", party({ members: party().members.filter(m => m.id !== dell) })), order), { near: [mira, sol], far: [bram] }, "unpinned: gone");
  const joined = party({ walls: DOOR, members: [...party().members, member("far", { name: "Aldo", tokens: [token(8, 0)] })] });
  const later = stripOrder(see("mira", joined), order);
  assert.deepEqual([later.near.slice(0, 2), later.far.slice(0, 2), later.near.length + later.far.length], [[mira, sol], [bram, dell], 5], "who joins goes to the end of a side");
  const noToken = see("bram", party({ members: party().members.map(m => (m.id === bram ? { ...m, tokens: [] } : m)) }));
  assert.equal(loadModel(noToken).near[0].tip.data.name, "Bram", "one's own load is told, wherever one's token is");
  assert.deepEqual(stripOrder(see(null)).far, [], "a GM has everybody");
});

test("the bar and the eye: only people in reach, one name or several, nothing for a GM", () => {
  const alone = see("dell");
  const t = tellText(alone);
  assert.ok(t.data.count >= 1);
  assert.match(t.key, /Window\.Tell(One|Many)$/);
  const one = see("bram", party({ members: [
    member("bram", { tokens: [token(0, 0)], items: [cut("Rope", { flag: shared([bram]) })] }), member("dell", { tokens: [token(4, 0)] }),
  ] }));
  assert.deepEqual(tellText(one), { key: "PENTARYN_STASH.Window.TellOne", data: { who: "Dell", count: 1 } });
  const eye = listModel(one, {}).sections[0].rows[0].eye;
  assert.deepEqual(eye, { key: "PENTARYN_STASH.Window.UnknownOne", data: { who: "Dell" } });
  assert.equal(tellText(see(null)), null);
});

test("History lines: who did what, coins, the fund both ways, a long list cut short", () => {
  const names = { a: "Ann", b: "Bo", pile: "Old chest" };
  const nameOf = id => names[id] ?? id ?? "The GM";
  const line = (kind, over) => historyModel([{ id: kind, at: NOW, kind, by: "a", from: null, to: [], items: [{ name: "Rope", quantity: 1 }], coins: {}, ...over }], nameOf)[0];
  assert.deepEqual([line("taken", { from: "b", to: ["a"] }).key, line("taken", { from: "b", to: ["a"] }).data.to], ["PENTARYN_STASH.History.taken", "Ann"]);
  assert.deepEqual(line("looted", { from: "pile", to: ["a", "b"], coins: { gp: 5 } }).items, ["Rope", "5 gp"]);
  assert.equal(line("taken", { by: null, from: "b", to: ["a"] }).key, "PENTARYN_STASH.History.takenGM");
  assert.equal(line("gone", { from: "b" }).key, "PENTARYN_STASH.History.gone");
  assert.equal(line("fund", { by: null, to: ["a"], coins: { gp: 2 } }).key, "PENTARYN_STASH.History.fundTake", "a GM did it: still taken out");
  assert.equal(line("fund", { by: null, from: "a", coins: { gp: 2 } }).data.from, "Ann");
  assert.equal(line("shared", { by: null, from: "a" }).data.by, "The GM");
  assert.equal(line("fund", { from: "a", coins: { gp: 2 } }).key, "PENTARYN_STASH.History.fundPut");
  assert.equal(line("fund", { to: ["a"], coins: { gp: 2 } }).key, "PENTARYN_STASH.History.fundTake");
  const long = line("shared", { items: Array.from({ length: 8 }, (_x, i) => ({ name: `Thing ${i}`, quantity: i + 1 })) });
  assert.deepEqual([long.items.length, long.more, long.items[1]], [5, 3, "Thing 1 ×2"]);
  assert.deepEqual(historyModel([{ id: "x", kind: "nonsense" }], nameOf), []);
});

test("every kind of History event has a sentence, done by a player or by a GM", () => {
  const { History } = readJSON(new URL("../lang/en.json", import.meta.url)).PENTARYN_STASH;
  for (const kind of HISTORY_KINDS) {
    for (const e of [{ by: "a", from: "b", to: [] }, { by: null, from: null, to: ["a"] }]) {
      const [line] = historyModel([{ id: "x", at: NOW, kind, items: [], coins: { gp: 1 }, ...e }], id => id ?? "The GM");
      assert.ok(History[line?.key.split(".").at(-1)], kind);
    }
  }
});
