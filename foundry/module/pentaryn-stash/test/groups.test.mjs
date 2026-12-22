// The six groups and the kinds (plan 2.4, 2.3), against what the party really carried.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GROUPS, GROUP_KEYS, MOVE_GROUPS, groupFromName, groupOf, isStashable, kindCounts, kindOf } from "../stash-core.mjs";
import { CARRIED } from "./fixtures/carried.mjs";
import { cut } from "./fixtures/party.mjs";

const thing = c => ({ flag: {}, ...c, natural: c.group === "natural" });

test("the real inventory: every one of the 208 things lands in its group", () => {
  assert.equal(CARRIED.reduce((n, c) => n + c.times, 0), 208);
  for (const c of CARRIED) {
    if (c.group === "natural") assert.equal(isStashable(thing(c)), false, c.name);
    else assert.equal(groupOf(thing(c)).group, c.group, `${c.name} (${c.type}/${c.subtype})`);
  }
});

test("the real inventory: the plain things are the guesses, and `~` marks the ones no word explains", () => {
  for (const c of CARRIED.filter(x => x.group !== "natural")) {
    const { guessed } = groupOf(thing(c));
    assert.equal(guessed, c.identified && !c.magic && c.subtype === "" && ["loot", "equipment"].includes(c.type), c.name);
    if (c.plain) assert.equal(groupFromName(c.name), null, c.name);
    else if (c.type === "loot" && !c.subtype) assert.equal(groupFromName(c.name), c.group, c.name);
  }
});

test("type before name, a magic weapon stays with weapons, Move to… wins, unidentified beats everything", () => {
  const table = [
    [cut("Key of Swords", { type: "weapon", subtype: "martialM", props: ["mgc"] }), "arms"],
    [cut("Arrow", { type: "consumable", subtype: "ammo" }), "arms"],
    [cut("Basic Poison", { type: "consumable", subtype: "poison" }), "potions"],
    [cut("Wand", { type: "consumable", subtype: "wand" }), "magic"],
    [cut("Bag of Holding", { type: "container", props: ["mgc"] }), "gear"],
    [cut("Party Purse", { type: "container", flag: { purse: true } }), "treasure"],
    [cut("Silk", { subtype: "trade" }), "treasure"],
    [cut("Rope", { type: "consumable", subtype: "trinket", flag: { group: "treasure" } }), "treasure"],
    [cut("Rope", { type: "consumable", subtype: "trinket", flag: { group: "nonsense" } }), "gear"],
    [cut("Rope", { type: "consumable", subtype: "trinket", flag: { group: "unidentified" } }), "gear"],
    [cut("Flame Tongue", { type: "weapon", identified: false, unidentified: { name: "Old Sword" }, flag: { group: "magic" } }), "unidentified"],
    [cut("Old Sword", {}), "arms"],
    [cut("Vial of Poison", {}), "potions"],
    [cut("", {}), "gear"],
  ];
  for (const [item, want] of table) assert.equal(groupOf(item).group, want, item.name);
  assert.deepEqual(Object.keys(GROUP_KEYS), [...GROUPS]);
  assert.deepEqual([...MOVE_GROUPS], ["potions", "arms", "magic", "gear", "treasure"]);
});

test("kind: type and subtype, else the group; an unidentified thing gives nothing away", () => {
  const table = [
    [cut("a", { type: "consumable", subtype: "scroll" }), "scroll"],
    [cut("b", { type: "consumable", subtype: "wand" }), "wand"],
    [cut("c", { type: "equipment", subtype: "wand" }), "wand"],
    [cut("d", { type: "weapon", subtype: "simpleM", props: ["lgt"] }), "light weapon"],
    [cut("e", { type: "weapon", subtype: "simpleM", props: new Set(["fin"]) }), "weapon"],
    [cut("f", { subtype: "gem" }), "gem"],
    [cut("Old Key", {}), "group gear"],
    [cut("g", { type: "tool", subtype: "art" }), "tool"],
    [cut("h", { type: "consumable", subtype: "potion", identified: false }), "unidentified"],
  ];
  for (const [item, want] of table) assert.equal(kindOf(item), want, item.name);
});

test("kindCounts: pieces, private things too, natural weapons and empty stacks not", () => {
  assert.deepEqual(kindCounts([cut("a", { type: "consumable", subtype: "scroll", quantity: 3 }), cut("b", { type: "consumable", subtype: "scroll" }),
    cut("c", { type: "weapon", subtype: "natural" }), cut("d", { subtype: "gem", quantity: 0 })]), { scroll: 4 });
});
