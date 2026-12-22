// The validators (plan 2.2, 2.3, 2.6, 3.1): a row per refusal, and what a yes carries.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  KIT_REFUSALS, REFUSALS, checkClaim, checkGroup, checkLoot, checkPurse, checkShare, checkTell, checkUnshare,
} from "../stash-core.mjs";
import { CORRIDOR, IDS, cut, member, party, shared, token, wall } from "./fixtures/party.mjs";

const { bram, dell, mira, sol } = IDS;
const as = key => ({ sender: { id: IDS[`u${key}`], isGM: false } });
const GM = { sender: { id: IDS.gm, isGM: true } };
const codeOf = r => (r.ok ? "ok" : r.code);
const ROPE = { carrier: bram, item: "Rope000000000000" };
const PACK = { carrier: dell, item: "Backpack00000000" };
const edit = (key, fn, over = {}) => { const p = party(over); fn(p.members.find(m => m.id === IDS[key]), p); return p; };

test("claim: every refusal, and what a GM may do anyway", () => {
  const cloak = { carrier: dell, item: "CloakofEyes00000" };
  const table = [
    ["fine", party(), { actor: sol, ...ROPE }, as("Sol"), "ok"],
    ["pinning off", party({ enabled: false }), { actor: sol, ...ROPE }, as("Sol"), "PINNING_OFF"],
    ["not in the party", party(), { actor: "stranger", ...ROPE }, as("Sol"), "NOT_PINNED"],
    ["somebody else's character", party(), { actor: dell, ...ROPE }, as("Sol"), "NOT_OWNER"],
    ["half a rope", party(), { actor: sol, ...ROPE, quantity: 0.5 }, as("Sol"), "BAD_ARGS"],
    ["none of it", party(), { actor: sol, ...ROPE, quantity: 0 }, as("Sol"), "BAD_ARGS"],
    ["not there", party(), { actor: sol, carrier: bram, item: "nothing" }, as("Sol"), "NOT_SHARED"],
    ["an unpinned carrier", party(), { actor: sol, carrier: "gone", item: ROPE.item }, as("Sol"), "NOT_SHARED"],
    ["private", party(), { actor: sol, carrier: bram, item: "LoveLetter000000" }, as("Sol"), "NOT_SHARED"],
    ["shared, but never told", party(), { actor: sol, ...PACK }, as("Sol"), "NOT_SHARED"],
    ["already theirs", party(), { actor: bram, ...ROPE }, as("Bram"), "ALREADY_YOURS"],
    ["worn", party(), { actor: sol, ...cloak }, as("Sol"), "IN_USE"],
    ["more than there is", party(), { actor: sol, carrier: bram, item: "PotionofHealing0", quantity: 6 }, as("Sol"), "NOT_ENOUGH"],
    ["the claimant is in a fight", edit("sol", m => { m.inCombat = true; }), { actor: sol, ...ROPE }, as("Sol"), "IN_COMBAT"],
    ["the carrier is in a fight", edit("bram", m => { m.inCombat = true; }), { actor: sol, ...ROPE }, as("Sol"), "IN_COMBAT"],
    ["another group's fight", edit("mira", m => { m.inCombat = true; }), { actor: sol, ...ROPE }, as("Sol"), "ok"],
    ["a door shut", party({ walls: [...CORRIDOR, wall(4, 3, 5, 3, { door: 1 })] }), { actor: sol, ...ROPE }, as("Sol"), "OUT_OF_REACH"],
    ["a natural weapon with our flag", edit("bram", m => { m.items.push(cut("Claws", { type: "weapon", subtype: "natural", flag: shared([sol]) })); }), { actor: sol, carrier: bram, item: "Claws00000000000" }, as("Sol"), "NOT_STASHABLE"],
    ["GM: worn", party(), { actor: sol, ...cloak }, GM, "ok"],
    ["GM: never told", party(), { actor: sol, ...PACK }, GM, "ok"],
    ["GM: in a fight, out of reach", edit("sol", m => { m.inCombat = true; m.online = false; }), { actor: sol, ...ROPE }, GM, "ok"],
    ["GM: private stays private", party(), { actor: sol, carrier: bram, item: "LoveLetter000000" }, GM, "NOT_SHARED"],
    ["GM: onto somebody unpinned", party(), { actor: "mule", ...ROPE }, GM, "NOT_PINNED"],
  ];
  for (const [label, p, request, ctx, want] of table) assert.equal(codeOf(checkClaim(p, request, ctx)), want, label);
});

test("claim: the reason names who it is about", () => {
  const away = checkClaim(edit("bram", m => { m.online = false; }), { actor: sol, ...ROPE }, as("Sol"));
  assert.deepEqual(away.data, { name: "Bram", reach: "OFFLINE" });
  const me = checkClaim(edit("sol", m => { m.tokens = []; }), { actor: sol, ...ROPE }, as("Sol"));
  assert.deepEqual(me.data, { name: "Sol", reach: "NO_TOKEN" }, "it is your own token that is missing");
  const gone = { actor: sol, carrier: bram, item: "x" };
  assert.deepEqual(checkClaim(party(), gone, { ...as("Sol"), taken: { by: "Mira", knownBy: [sol] } }), { ok: false, code: "ALREADY_TAKEN", data: { name: "Mira" } });
  assert.equal(checkClaim(party(), gone, { ...as("Sol"), taken: { by: "Mira", knownBy: [mira] } }).code, "NOT_SHARED", "no hint of what they never knew");
});

test("claim: what a yes carries — part of a stack, a whole bag, one thing out of a bag, over the limit", () => {
  const potion = checkClaim(party(), { actor: sol, carrier: bram, item: "PotionofHealing0", quantity: 2 }, as("Sol"));
  assert.deepEqual(potion, { ok: true, item: "PotionofHealing0", contents: [], quantity: 2, whole: false, weight: 1, over: 0 });
  const bag = checkClaim(party(), { actor: bram, ...PACK }, as("Bram"));
  assert.deepEqual([bag.contents, bag.weight, bag.whole], [["Bedroll000000000"], 12, true]);
  const inner = checkClaim(party(), { actor: bram, carrier: dell, item: "Bedroll000000000" }, as("Bram"));
  assert.deepEqual([inner.ok, inner.item, inner.contents], [true, "Bedroll000000000", []]);
  const heavy = checkClaim(party(), { actor: mira, ...ROPE }, as("Mira"));
  assert.equal(heavy.over, 15, "130 of 120 already, five more pounds");
  const worn = edit("dell", m => { m.items.find(i => i.name === "Bedroll").equipped = true; });
  assert.equal(checkClaim(worn, { actor: bram, ...PACK }, as("Bram")).code, "IN_USE", "something in the bag is in use");
});

test("a bag of several cannot be split", () => {
  const p = edit("dell", m => { m.items[0].quantity = 2; });
  assert.equal(checkClaim(p, { actor: bram, ...PACK, quantity: 1 }, as("Bram")).code, "WHOLE_BAG");
});

test("share: only the carrier, only what is loose, a bag freezes its contents, twice is nothing new", () => {
  const p = party();
  const share = (cutNow, actor, item, ctx) => checkShare(cutNow, { actor, item }, ctx);
  assert.deepEqual(share(p, bram, "LoveLetter000000", as("Bram")), { ok: true, item: "LoveLetter000000", freeze: ["LoveLetter000000"], unchanged: false });
  assert.equal(share(p, bram, "LoveLetter000000", as("Sol")).code, "NOT_OWNER");
  assert.equal(share(p, sol, "LoveLetter000000", as("Sol")).code, "NOT_CARRIER");
  assert.deepEqual(share(p, dell, "Bedroll000000000", as("Dell")), { ok: true, item: "Bedroll000000000", freeze: [], unchanged: true }, "in a shared bag already");
  const fresh = edit("dell", m => { m.items.forEach(i => { i.flag = { ...i.flag, shared: false, knownBy: [] }; }); });
  assert.deepEqual(share(fresh, dell, PACK.item, as("Dell")).freeze, [PACK.item, "Bedroll000000000"]);
  assert.equal(share(fresh, dell, "CloakofEyes00000", as("Dell")).code, "TAKE_IT_OFF");
  const attuned = edit("bram", m => { m.items[2].attuned = true; });
  assert.equal(share(attuned, bram, "LoveLetter000000", as("Bram")).code, "TAKE_IT_OFF");
  const claws = edit("bram", m => { m.items.push(cut("Claws", { type: "weapon", subtype: "natural" })); });
  assert.equal(share(claws, bram, "Claws00000000000", as("Bram")).code, "NOT_STASHABLE");
  assert.equal(share(edit("bram", m => { m.inCombat = true; }), bram, "LoveLetter000000", as("Bram")).ok, true, "sharing in a fight is fine");
});

test("make private: the carrier only, a bag's contents too, not out of a shared bag", () => {
  const p = edit("dell", m => { m.items[1].flag = { ...m.items[1].flag, shared: true, knownBy: [bram] }; });
  assert.deepEqual(checkUnshare(p, { actor: dell, item: PACK.item }, as("Dell")), { ok: true, clear: [PACK.item, "Bedroll000000000"], unchanged: false });
  assert.deepEqual(checkUnshare(p, { actor: dell, item: "Bedroll000000000" }, as("Dell")), { ok: false, code: "IN_SHARED_BAG", data: { name: "Backpack" } });
  assert.equal(checkUnshare(p, { actor: dell, item: PACK.item }, as("Sol")).code, "NOT_OWNER");
  assert.equal(checkUnshare(p, { actor: sol, item: PACK.item }, as("Sol")).code, "NOT_CARRIER");
  assert.equal(checkUnshare(p, { actor: bram, item: "LoveLetter000000" }, as("Bram")).unchanged, true);
});

test("tell them: everything the presser knows, everyone in reach, nobody else", () => {
  const all = checkTell(party(), { actor: bram }, as("Bram"));
  assert.deepEqual(all, { ok: true, tell: [{ carrier: dell, item: PACK.item, add: [mira, sol] }], who: [mira, sol], count: 1 });
  const shut = party({ walls: [...CORRIDOR, wall(1, 4, 1, 5)] });
  assert.deepEqual(checkTell(shut, { actor: bram }, as("Bram")).tell, [{ carrier: dell, item: PACK.item, add: [mira] }]);
  assert.deepEqual(checkTell(party(), { actor: mira }, as("Mira")).tell, [{ carrier: sol, item: "Garnet0000000000", add: [bram, dell] }], "Mira cannot tell of a backpack she never heard of");
  assert.equal(checkTell(edit("dell", m => { m.online = false; }), { actor: bram }, as("Bram")).count, 0, "nobody in reach");
  assert.equal(checkTell(party(), { actor: bram }, as("Sol")).code, "NOT_OWNER");
});

test("move to…: a real group or none, by anyone who knows the item", () => {
  const go = (actor, group, ctx, at = ROPE) => codeOf(checkGroup(party(), { actor, ...at, group }, ctx));
  assert.equal(go(sol, "treasure", as("Sol")), "ok");
  assert.equal(go(sol, null, as("Sol")), "ok");
  assert.equal(go(sol, "unidentified", as("Sol")), "BAD_GROUP");
  assert.equal(go(sol, "gear", as("Sol"), PACK), "NOT_SHARED");
  assert.equal(go(sol, "gear", GM, PACK), "ok");
});

const PILE = { uuid: "Scene.x.Token.y", name: "Chest", isPile: true, locked: false, closed: false, near: true, coins: { gp: 10 }, items: [
  cut("Sack", { type: "container", weight: 0.5 }), cut("Ruby", { subtype: "gem", container: "Sack000000000000" }), cut("Helmet", { type: "equipment", subtype: "medium", weight: 4 })] };

test("loot: every refusal, for each button", () => {
  const request = (mode, over = {}) => ({ actor: sol, mode, ...over });
  const fight = edit("sol", m => { m.inCombat = true; });
  const table = [
    ["fine", party(), request("share"), {}, "ok"],
    ["no such button", party(), request("steal"), {}, "BAD_ARGS"],
    ["nothing named", party(), request("keep", { items: [] }), {}, "BAD_ARGS"],
    ["no pile", party(), request("share"), { pile: null }, "NOT_A_PILE"],
    ["not a pile any more", party(), request("share"), { pile: { ...PILE, isPile: false } }, "NOT_A_PILE"],
    ["hidden by the GM", party(), request("carry"), { pile: { ...PILE, hidden: true } }, "NOT_A_PILE"],
    ["GM: hidden", party(), request("carry"), { pile: { ...PILE, hidden: true }, ...GM }, "ok"],
    ["locked", party(), request("carry"), { pile: { ...PILE, locked: true } }, "PILE_LOCKED"],
    ["closed", party(), request("carry"), { pile: { ...PILE, closed: true } }, "PILE_CLOSED"],
    ["too far", party(), request("keep"), { pile: { ...PILE, near: false } }, "PILE_FAR"],
    ["never loot this", party(), request("keep", { items: ["DreadBlade000000"] }), {}, "NOT_LOOTABLE"],
    ["never loot this, still in there", party(), request("keep", { items: ["DreadBlade000000"] }), { pile: { ...PILE, held: [...PILE.items.map(i => i.id), "DreadBlade000000"] } }, "NOT_LOOTABLE"],
    ["taken by somebody a moment before", party(), request("keep", { items: ["DreadBlade000000"] }), { pile: { ...PILE, held: PILE.items.map(i => i.id) } }, "ALREADY_LOOTED"],
    ["empty", party(), request("share"), { pile: { ...PILE, items: [], coins: {} } }, "EMPTY"],
    ["share in a fight", fight, request("share"), {}, "IN_COMBAT"],
    ["share, somebody connected is in a fight", edit("dell", m => { m.inCombat = true; }), request("share"), {}, "IN_COMBAT"],
    ["share, the one in the fight is out of reach", edit("bram", m => { m.inCombat = true; m.online = false; }), request("share"), {}, "ok"],
    ["carry, somebody connected is in a fight", edit("dell", m => { m.inCombat = true; }), request("carry"), {}, "ok"],
    ["carry in a fight", fight, request("carry"), {}, "ok"],
    ["keep in a fight", fight, request("keep"), {}, "ok"],
    ["share with pinning off", party({ enabled: false }), request("share"), {}, "PINNING_OFF"],
    ["keep with pinning off", party({ enabled: false }), request("keep"), {}, "ok"],
    ["for somebody else", party(), { actor: dell, mode: "keep" }, {}, "NOT_OWNER"],
    ["an unpinned character shares", party(), { actor: "hench", mode: "carry" }, { looter: { id: "hench", name: "Hench", owners: [IDS.uSol] } }, "NOT_PINNED"],
    ["an unpinned character keeps", party(), { actor: "hench", mode: "keep" }, { looter: { id: "hench", name: "Hench", owners: [IDS.uSol] } }, "ok"],
    ["GM: locked, far, in a fight", fight, request("share"), { pile: { ...PILE, locked: true, near: false }, ...GM }, "ok"],
    ["GM: a filtered item stays filtered", party(), request("share", { items: ["DreadBlade000000"] }), GM, "NOT_LOOTABLE"],
  ];
  for (const [label, p, req, ctx, want] of table) assert.equal(codeOf(checkLoot(p, req, { ...as("Sol"), pile: PILE, ...ctx })), want, label);
});

test("loot: an empty stack or a claw in the pile is passed over, not a reason to refuse the rest", () => {
  const items = [...PILE.items, cut("Arrows", { quantity: 0 }), cut("Claws", { type: "weapon", subtype: "natural" })];
  const go = over => checkLoot(party(), { actor: sol, mode: "carry", ...over }, { ...as("Sol"), pile: { ...PILE, items } });
  assert.deepEqual(go({}).items, ["Sack000000000000", "Helmet0000000000"]);
  assert.equal(go({ items: ["Arrows0000000000"] }).code, "NOT_LOOTABLE");
});

test("loot: a bag brings its contents; single items bring no coins; keep tells nobody", () => {
  const ctx = { ...as("Sol"), pile: PILE };
  const all = checkLoot(party(), { actor: sol, mode: "share" }, ctx);
  assert.deepEqual(all, { ok: true, items: ["Sack000000000000", "Helmet0000000000"], coins: { gp: 10 }, inReach: [bram, dell, mira, sol] });
  assert.deepEqual(checkLoot(party(), { actor: sol, mode: "carry", items: ["Ruby000000000000", "Ruby000000000000"] }, ctx), { ok: true, items: ["Ruby000000000000"], coins: {}, inReach: [bram, dell, mira, sol] });
  assert.deepEqual(checkLoot(party(), { actor: sol, mode: "keep" }, ctx).inReach, [sol]);
});

test("the party fund: enough coins, a purse you know and can reach; your own is made when missing", () => {
  const PURSE = { carrier: mira, purse: "PartyPurse000000" };
  const go = (way, request, ctx, p = party()) => checkPurse(p, request, way, ctx);
  assert.deepEqual(go("put", { actor: bram, ...PURSE, coins: { gp: 5 } }, as("Bram")), { ok: true, carrier: mira, purse: "PartyPurse000000", coins: { gp: 5 } });
  assert.deepEqual(go("put", { actor: bram, coins: { gp: 5 } }, as("Bram")), { ok: true, carrier: bram, purse: null, coins: { gp: 5 } });
  assert.equal(go("take", { actor: mira, coins: { gp: 100 } }, as("Mira")).purse, "PartyPurse000000", "your own, unnamed");
  const table = [
    ["take", { actor: bram, coins: { gp: 5 } }, as("Bram"), "NO_PURSE"],
    ["take", { actor: bram, ...PURSE, coins: { gp: 101 } }, as("Bram"), "NO_COINS"],
    ["put", { actor: bram, ...PURSE, coins: { gp: 21 } }, as("Bram"), "NO_COINS"],
    ["put", { actor: bram, ...PURSE, coins: {} }, as("Bram"), "BAD_ARGS"],
    ["put", { actor: bram, ...PURSE, coins: { gp: -5 } }, as("Bram"), "BAD_ARGS"],
    ["take", { actor: bram, ...PURSE, coins: { gp: 5 } }, as("Sol"), "NOT_OWNER"],
    ["take", { actor: bram, carrier: dell, purse: PACK.item, coins: { gp: 5 } }, as("Bram"), "NO_PURSE"],
  ];
  for (const [way, request, ctx, want] of table) assert.equal(codeOf(go(way, request, ctx)), want, JSON.stringify(request));
  assert.equal(go("take", { actor: bram, ...PURSE, coins: { gp: 5 } }, as("Bram"), edit("mira", m => { m.online = false; })).code, "OUT_OF_REACH");
  assert.equal(go("take", { actor: bram, ...PURSE, coins: { gp: 5 } }, as("Bram"), edit("mira", m => { m.inCombat = true; })).code, "IN_COMBAT");
  assert.equal(go("take", { actor: bram, ...PURSE, coins: { gp: 5 } }, as("Bram"), edit("mira", m => { m.items[1].flag.knownBy = [mira]; })).code, "NO_PURSE", "never told of it");
});

test("every code a validator can return has a sentence or is the kit's", () => {
  const src = readFileSync(new URL("../core/claim.mjs", import.meta.url), "utf8");
  const codes = [...src.matchAll(/\bno\("([A-Z_]+)"/g)].map(m => m[1]);
  assert.ok(codes.length > 20);
  for (const c of codes) assert.ok(c in REFUSALS || KIT_REFUSALS.includes(c), c);
});

test("another group, on another map, has heard of nothing", () => {
  const p = party({ members: [...party().members, member("far", { tokens: [token(0, 0, { scene: IDS.other })] })] });
  assert.equal(checkClaim(p, { actor: IDS.far, ...ROPE }, as("Far")).code, "NOT_SHARED");
});
