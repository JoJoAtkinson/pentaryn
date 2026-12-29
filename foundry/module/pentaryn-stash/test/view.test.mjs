// What the window shows (plan 2.4), from a party cut.
import { test } from "node:test";
import assert from "node:assert/strict";
import { REACH_KEYS, REFUSALS, buildView, searchRows } from "../stash-core.mjs";
import { CORRIDOR, IDS, LIST, NOW, cut, party, shared, wall } from "./fixtures/party.mjs";

const { bram, dell, mira, sol } = IDS;
const see = (key, cutNow = party()) => buildView(cutNow, { viewer: key ? IDS[key] : null, sender: { id: key ? IDS[`u${key[0].toUpperCase()}${key.slice(1)}`] : IDS.gm, isGM: !key }, now: NOW, newDays: 9, list: LIST });
const names = v => v.rows.map(r => r.name);

test("rows in the fixed order: group, then name; an unidentified thing first, under its found name", () => {
  const v = see("sol");
  assert.deepEqual(v.rows.map(r => [r.group, r.name]), [["unidentified", "Cold Iron Band (Q7)"], ["potions", "Potion of Healing"], ["magic", "Cloak of Eyes"], ["gear", "Rope"], ["treasure", "Garnet"], ["treasure", "Party Purse"]]);
  assert.equal(v.rows[0].code, "Q7");
  assert.doesNotMatch(JSON.stringify(v).replaceAll("RingofSecrets000", ""), /Secrets/);
});

test("nothing private and nothing untold is in there, in any form", () => {
  const text = JSON.stringify(see("sol"));
  assert.doesNotMatch(text, /Letter|Backpack|Bedroll/);
});

test("reach greys and never moves a row", () => {
  const before = see("bram"), after = see("bram", party({ walls: [...CORRIDOR, wall(4, 3, 5, 3, { door: 1 })] }));
  assert.deepEqual(names(after), names(before));
  const purse = v => v.rows.find(r => r.name === "Party Purse");
  assert.deepEqual([purse(before).inReach, purse(before).reach, purse(before).claim.ok], [true, null, true]);
  assert.deepEqual([purse(after).inReach, purse(after).reach, purse(after).claim], [false, "NO_SIGHT", { ok: false, code: "OUT_OF_REACH", data: { name: "Mira", reach: "NO_SIGHT" } }]);
});

test("a row: mine, in use, over, new, the bag's contents, who does not know", () => {
  const v = see("bram");
  const row = name => v.rows.find(r => r.name === name);
  assert.deepEqual([row("Rope").mine, row("Rope").claim.code, row("Rope").isNew], [true, "ALREADY_YOURS", true]);
  assert.equal(row("Potion of Healing").isNew, false, "twenty days old");
  assert.deepEqual([row("Cloak of Eyes").inUse, row("Cloak of Eyes").claim.code], [true, "IN_USE"]);
  assert.deepEqual([row("Backpack").weight, row("Backpack").contents.map(c => [c.name, c.parent])], [12, [["Bedroll", "Backpack00000000"]]]);
  assert.deepEqual(row("Backpack").contents[0].claim, { ok: true, code: null, over: 0 }, "a thing in a bag has its own");
  assert.deepEqual(row("Backpack").unknownTo, [mira, sol]);
  assert.deepEqual(row("Party Purse").purse, { coins: { gp: 100 }, ok: true });
  assert.deepEqual(v.bar, { count: 1, who: [{ id: mira, name: "Mira" }, { id: sol, name: "Sol" }] });
  assert.equal(see("mira").rows.find(r => r.name === "Rope").claim.over, 15);
});

test("a thing in a bag has its own group; an unidentified one tells only that", () => {
  const p = party();
  p.members[1].items.push(cut("Potion of Speed", { type: "consumable", subtype: "potion", container: "Backpack00000000" }),
    cut("Wand of Doom", { type: "equipment", subtype: "wand", identified: false, unidentified: { name: "Stick" }, container: "Backpack00000000" }));
  const { contents } = see("bram", p).rows.find(r => r.name === "Backpack");
  assert.deepEqual(contents.map(c => [c.name, c.group]), [["Bedroll", "gear"], ["Potion of Speed", "potions"], ["Stick", "unidentified"]]);
});

test("a Party Purse in a shared bag keeps a row of its own, and nothing is listed twice", () => {
  const p = party(), mirasItems = p.members[2].items;
  const purse = mirasItems.find(i => i.name === "Party Purse");
  purse.container = "Sack000000000000";
  mirasItems.push(cut("Sack", { type: "container", weight: 1, flag: shared([bram, mira]) }), cut("Torch", { container: "Sack000000000000" }),
    cut("Receipt", { weight: 1, container: purse.id, flag: shared([bram]) }));
  const seenBy = own => {
    purse.flag.knownBy = own;
    const { rows } = see("bram", p);
    const row = name => rows.find(r => r.name === name);
    const uuids = rows.flatMap(r => [r.uuid, ...r.contents.map(c => c.uuid)]);
    assert.equal(new Set(uuids).size, uuids.length, "each thing once");
    assert.deepEqual([row("Party Purse").purse, row("Party Purse").contents.map(c => c.name), row("Party Purse").knownTo.sort()], [{ coins: { gp: 100 }, ok: true }, ["Receipt"], [bram, mira].sort()]);
    assert.deepEqual([row("Sack").contents.map(c => c.name), row("Sack").weight], [["Torch"], 4], "the bag still weighs it all");
  };
  seenBy([bram, mira]);
  seenBy([mira]);
  assert.ok(!names(see("sol", p)).includes("Party Purse"), "who knows neither sees nothing");
});

test("coins weigh what dnd5e's rule says, in a row, in a bag's contents and past the limit", () => {
  const p = party(), [bramCut, , miraCut] = p.members;
  bramCut.load = { carried: 270, limit: 270 };
  miraCut.items.push(cut("Sack", { type: "container", flag: shared([bram, mira]) }), cut("Pouch", { type: "container", currency: { gp: 50 }, container: "Sack000000000000" }));
  const at = coinsPerLb => {
    const { rows } = buildView(p, { viewer: bram, sender: { id: IDS.uBram, isGM: false }, now: NOW, newDays: 9, coinsPerLb });
    const [purse, sack] = ["Party Purse", "Sack"].map(n => rows.find(r => r.name === n));
    return [purse.weight, purse.claim.over, sack.weight, sack.contents[0].weight, sack.contents[0].claim.over];
  };
  assert.deepEqual([at(undefined), at(0)], [[2, 2, 1, 1, 1], [0, 0, 0, 0, 0]]);
});

test("the carriers and their loads; the party's is those in reach", () => {
  const v = see("bram", party({ walls: [...CORRIDOR, wall(4, 3, 5, 3, { door: 1 })] }));
  assert.deepEqual(v.carriers.map(c => [c.name, c.reach, c.load.state, c.rows]), [["Bram", null, "ok", 2], ["Dell", null, "warn", 2], ["Mira", "NO_SIGHT", "over", 2], ["Sol", "NO_SIGHT", "ok", 0]]);
  assert.equal(v.carriers[2].load.over, 10);
  assert.deepEqual([v.load.carried, v.load.limit], [311, 450]);
});

test("no party: a code instead of an empty stash", () => {
  assert.equal(see("bram", party({ enabled: false })).code, "PINNING_OFF");
  assert.equal(buildView(party(), { viewer: "", sender: { id: "x", isGM: false }, now: NOW, newDays: 9 }).code, "NOT_PINNED");
  assert.equal(see("bram", party({ members: party().members.map(m => (m.id === bram ? { ...m, tokens: [] } : m)) })).self, "NO_TOKEN");
});

test("a GM looking at all: every shared row, no claims, no bar", () => {
  const v = see(null);
  assert.equal(v.rows.length, 7);
  assert.ok(v.rows.every(r => r.inReach && r.claim.ok === false && r.claim.code === null));
  assert.equal(v.bar.count, 0);
});

test("an unpinned carrier's rows leave, and come back", () => {
  const all = party();
  assert.ok(!names(see("bram", { ...all, members: all.members.filter(m => m.id !== mira) })).includes("Party Purse"));
  assert.ok(names(see("bram", all)).includes("Party Purse"));
});

test("search: every word, in name, code, carrier, group title or a bag's contents", () => {
  const { rows } = see("bram");
  const find = text => searchRows(rows, text, { gear: "Tools & gear", treasure: "Treasure" }).map(r => r.name);
  assert.deepEqual(find(""), names({ rows }));
  assert.deepEqual(find("q7"), ["Cold Iron Band (Q7)"]);
  assert.deepEqual(find("bedroll"), ["Backpack"]);
  assert.deepEqual(find("mira treasure"), ["Party Purse"]);
  assert.deepEqual(find("dell rope"), []);
});

test("every code in the view has a sentence", () => {
  for (const key of ["bram", "dell", "mira", "sol"]) for (const r of see(key, party({ walls: [wall(-9, 2, 9, 2)] })).rows) {
    if (r.claim.code) assert.ok(r.claim.code in REFUSALS, r.claim.code);
    if (r.reach) assert.ok(r.reach in REACH_KEYS, r.reach);
  }
});

test("200 shared things: well under a frame's worth of the 300 ms budget", () => {
  const p = party();
  p.members[0].items = Array.from({ length: 200 }, (_, i) => ({ ...cut(`Thing ${i}`, { weight: 1, flag: shared([bram, dell, mira, sol]) }), id: `t${i}` }));
  const t0 = performance.now();
  assert.ok(see("dell", p).rows.length >= 200);
  assert.ok(performance.now() - t0 < 150);
});
