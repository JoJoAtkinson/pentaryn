// The party and a pile read off the documents, without a canvas; and what the API answers with them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DAY, IDS, NOW, rawItem, shared, wall } from "./fixtures/party.mjs";
import { PILE_UUID, REQ, Table, itemUuid, play, sitDown, world } from "./fixtures/table.mjs";
import { LOOT_MODES, MODULE } from "../stash-core.mjs";
import { isMember, itemAt, partyCut } from "../party-adapter.mjs";
import { pileCut } from "../pile-cut.mjs";
import { buildApiFor } from "../api.mjs";

await sitDown();
const { bram, dell, mira, sol, uBram, uSol, gm, scene } = IDS;
const ALL = [bram, dell, mira, sol];
const rope = flag => rawItem("Rope", { type: "consumable", subtype: "trinket", weight: 5, flag });

/** The world after `change`, seen from one tab. */
function seat(w, change = () => {}, user = gm) {
  const data = world(w);
  change(data);
  const table = new Table(data);
  return { table, tab: table.open({ user }) };
}
const party = (w, change) => { const { tab } = seat(w, change); return tab.do(partyCut); };
const token = (data, id) => data.scenes[0].tokens.find(t => t.actorId === id);

test("the party: everybody pinned to a player, by name, with load, coins, owners, markers and items", () => {
  const cut = party({ items: { sol: [rope(shared(ALL))] }, coins: { sol: { gp: 100 } }, actors: { sol: { max: 90, flags: { ddbimporter: { importId: "x" }, [MODULE]: { markers: { 7: { id: "7", name: "Axe", type: "weapon" } } } } } } },
    data => { data.users[0].pin = "chestbase0000000"; data.users.find(u => u._id === uBram).active = false; });
  assert.deepEqual(cut.members.map(m => m.name), ["Bram", "Dell", "Mira", "Sol"], "the GM's own pin is nobody's character");
  const me = cut.members[3];
  assert.deepEqual([me.uuid, me.users, me.online, me.inCombat, me.ddb, me.markers.map(m => m.id), me.load, me.coins], [`Actor.${sol}`, [uSol], true, false, true, ["7"], { carried: 7, limit: 90 }, { gp: 100 }]);
  assert.ok(me.owners.includes(uSol) && me.owners.includes(gm) && !me.owners.includes(uBram));
  assert.deepEqual(me.items.map(i => [i.name, i.flag.shared, i.sig]), [["Rope", true, undefined]]);
  assert.deepEqual([cut.members[0].online, cut.enabled, Object.keys(cut.scenes)], [false, true, [scene]]);
});

test("two players on one character are one member; pinning off is nobody", () => {
  const cut = party({}, data => { data.users.find(u => u._id === uSol).pin = bram; data.actors[0].ownership[uSol] = 3; data.users.find(u => u._id === uBram).active = false; });
  assert.deepEqual([cut.members.length, cut.members[0].users, cut.members[0].online], [3, [uBram, uSol], true]);
  assert.deepEqual(party({ pinning: false }), { enabled: false, members: [], scenes: {} });
});

test("a helper pinned to a login nobody uses is there while a player who owns him too is; a GM does not count", () => {
  const away = own => party({}, data => { data.users.find(u => u._id === uBram).active = false; if (own) data.actors.find(a => a._id === bram).ownership[uSol] = 3; }).members.find(m => m.id === bram);
  assert.deepEqual([away(false).online, away(true).online, away(true).users], [false, true, [uBram]]);
});

test("a player who pins themself to somebody else's character makes nobody present: only an owner's pin counts", async () => {
  const change = data => {
    data.users.find(u => u._id === uBram).active = false;
    data.users.find(u => u._id === IDS.uMira).pin = bram;                    // written from their own console
  };
  const cut = party({}, change);
  assert.deepEqual(cut.members.map(m => [m.name, m.online, m.users.length]), [["Bram", false, 1], ["Dell", true, 1], ["Sol", true, 1]]);
  const { table, tab } = seat({ items: { bram: [rope(shared(ALL))] } }, change);
  const [no] = await play(table, () => tab.ask("claim", uSol, { requestId: REQ, item: itemUuid("bram", "Rope") }));
  assert.deepEqual([no.code, no.data.reach, table.writes.length], ["OUT_OF_REACH", "OFFLINE", 0]);
});

test("the sheet of a character only a stranger is pinned to is no member's", () => {
  const { tab } = seat({}, data => { data.users.find(u => u._id === uBram).pin = null; data.users.find(u => u._id === IDS.uMira).pin = bram; });
  assert.deepEqual(tab.do(() => [bram, mira, sol].map(id => isMember(game.actors.get(id)))), [false, false, true]);
});

test("tokens: where the source says, in pixels; none, two, and a level the scene no longer has", () => {
  const cut = party({}, data => {
    Object.assign(token(data, sol), { width: 2, height: 2, level: "torn down" });
    data.scenes[0].levels = ["ground"];
    data.scenes[0].tokens = data.scenes[0].tokens.filter(t => t.actorId !== dell);
    data.scenes.push({ _id: IDS.other, name: "Inn", grid: { size: 50, distance: 5 }, walls: [], tokens: [{ ...token(data, mira), _id: "second0000000000", x: 0 }] });
  });
  const of = id => cut.members.find(m => m.id === id).tokens;
  assert.deepEqual(of(sol), [{ sceneId: scene, level: "ground", x: 300, y: 100, w: 200, h: 200 }]);
  assert.deepEqual([of(dell).length, of(mira).map(t => [t.sceneId, t.w])], [0, [[scene, 100], [IDS.other, 50]]]);
});

test("in a fight: only in one that has started, and as the real character", () => {
  const fight = started => party({ combats: [{ started, actors: [bram, "bear000000000000"] }] }, data => data.actors.push({ _id: "bear000000000000", name: "Bear", type: "npc", flags: { dnd5e: { originalActor: sol } }, system: {}, items: [] }));
  assert.deepEqual(fight(true).members.filter(m => m.inCombat).map(m => m.name), ["Bram", "Sol"]);
  assert.deepEqual(fight(false).members.filter(m => m.inCombat), []);
});

test("in a fight: the character's own token or their form's, not an unlinked copy of them", () => {
  const fight = (actorId, tokenId, scene) => party({ combats: [{ started: true, actors: [{ actorId, token: tokenId, scene }] }] }, data => {
    data.scenes[0].tokens.push({ ...token(data, sol), _id: "bearform00000000", actorId: "bear000000000000", flags: { dnd5e: { originalActor: sol } } });
    data.scenes.push({ _id: IDS.other, name: "Hall of Statues", grid: { size: 100, distance: 5 }, walls: [], tokens: [{ ...token(data, bram), _id: "statue0000000000", actorLink: false }] });
  }).members.filter(m => m.inCombat).map(m => m.name);
  assert.deepEqual(fight(bram, "statue0000000000", IDS.other), []);
  assert.deepEqual(fight(bram, `t${bram}`.slice(0, 16)), ["Bram"]);
  assert.deepEqual(fight("bear000000000000", "bearform00000000"), ["Sol"]);
});

test("an item reference: on a character, in a token's actor, gone; nothing else", () => {
  const { tab } = seat({ items: { bram: [rope()] } });
  tab.do(() => {
    const at = { actor: bram, id: rope()._id };
    assert.deepEqual([itemAt(itemUuid("bram", "Rope")), itemAt(`Scene.${scene}.Token.x000000000000000.Actor.${bram}.Item.${at.id}`)], [at, at]);
    assert.deepEqual(itemAt(`Actor.${bram}.Item.gone000000000000`), { actor: bram, id: "gone000000000000" });
    for (const no of [`Actor.${bram}`, "Item.x", "", null, undefined, 5, {}, "Compendium.a.b.Item.c"]) assert.equal(itemAt(no), null, String(no));
  });
});

const chest = { pile: [rawItem("Plate", { type: "equipment", weight: 65 }), rawItem("Claws", { type: "weapon", subtype: "natural" }), rawItem("Scare", { type: "feat" })], pileCoins: { gp: 3 } };

test("a pile: by its token, its token's actor, or a linked world actor; what Item Piles lets them take", () => {
  const { tab } = seat(chest);
  const seen = tab.do(() => pileCut(PILE_UUID, sol));
  assert.deepEqual({ ...seen, items: seen.items.map(i => i.name) }, { isPile: true, locked: false, coins: { gp: 3 }, uuid: PILE_UUID, name: "Old Chest", actor: `${PILE_UUID}.Actor.chestbase0000000`,
    token: PILE_UUID, hidden: false, near: true, goes: true, items: ["Plate"], held: chest.pile.map(i => i._id) });
  assert.deepEqual(tab.do(() => pileCut(`${PILE_UUID}.Actor.chestbase0000000`, sol)), seen);
  const linked = seat({}, data => {
    const chestToken = data.scenes[0].tokens.at(-1), base = data.actors.at(-1);
    Object.assign(base, { items: [rope()], flags: { "item-piles": { data: { enabled: true } } } });
    Object.assign(chestToken, { own: null, actorLink: true });
  }).tab;
  assert.deepEqual(linked.do(() => { const p = pileCut("Actor.chestbase0000000", sol); return [p.token, p.near, p.items.length]; }), [PILE_UUID, true, 1]);
  assert.equal(linked.do(() => pileCut("Actor.chestbase0000000", "chestbase0000000")), null, "nobody loots himself");
  for (const no of [null, undefined, "", `Actor.${bram}`, "Scene.nope", 7, {}]) assert.equal(tab.do(() => pileCut(no, sol)), null, String(no));
});

test("near: the looter's own token, its scene, its level, the pile's distance; no distance is no limit", () => {
  const near = (w, change) => seat({ ...chest, ...w }, change).tab.do(() => pileCut(PILE_UUID, sol).near);
  assert.equal(near({ pileY: -200 }), true);
  assert.equal(near({ pileY: -300 }), false);
  assert.equal(near({ pileY: -3000, pileFlags: { distance: null } }), true);
  assert.equal(near({}, data => { token(data, sol).level = "up"; }), false);
  assert.equal(near({}, data => { data.scenes[0].tokens = data.scenes[0].tokens.filter(t => t.actorId !== sol); }), false);
});

/** The API of one tab, on the module's own reads and moves. */
const apiOf = tab => tab.do(() => buildApiFor({ log: tab.log, reg: { ids: () => [] }, setting: key => game.settings.get(MODULE, key), contributions: [], exposed: { partyCut, pileCut, moves: tab.moves }, uninstall() {} }));

test("a player's own tab: the view, reach, and the three buttons, by the same checks the GM runs", async () => {
  const rows = [{}, { pileFlags: { locked: true } }, { pileY: -900 }, { hidden: true }, { combats: [{ started: true, actors: [sol] }] }, { pinning: false }, { pile: [], pileCoins: {} }];
  for (const w of rows) {
    const { table, tab } = seat({ ...chest, ...w }, () => {}, uSol);
    const buttons = tab.do(() => apiOf(tab).canLoot({ pile: PILE_UUID }));
    for (const mode of LOOT_MODES) {
      const t = new Table(table.world), gmTab = t.open();
      const [answer] = await play(t, () => gmTab.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode }));
      assert.deepEqual([buttons[mode].ok, buttons[mode].code], [answer.ok, answer.code ?? null], `${mode} ${JSON.stringify(w)}`);
    }
  }
  const { tab } = seat({ items: { bram: [rope(shared([bram, sol], NOW - DAY))], mira: [rawItem("Gem", { flag: shared([mira]) })] }, walls: [wall(3, -9, 3, 9)] }, () => {}, uSol);
  const v = tab.do(() => apiOf(tab).view());
  assert.deepEqual([v.viewer, v.rows.map(r => [r.name, r.inReach, r.reachText, r.claim.code])], [sol, [["Rope", false, "Bram is out of sight.", "OUT_OF_REACH"]]]);
  assert.deepEqual(tab.do(() => apiOf(tab).reach()).inReach, [sol]);
});

test("the three buttons for single items: the same code as the GM's answer", async () => {
  const marked = rawItem("Dread Blade", { type: "weapon", flags: { "pentaryn-dropbin": { noLoot: true } } }), spent = rawItem("Arrows", { type: "consumable", quantity: 0 });
  const { table, tab } = seat({ ...chest, pile: [...chest.pile, marked, spent] }, () => {}, uSol);
  const id = name => rawItem(name)._id;
  const rows = [[null, null], [[id("Plate")], null], [[id("Claws")], "NOT_LOOTABLE"], [[marked._id], "NOT_LOOTABLE"], [[spent._id], "NOT_LOOTABLE"], [[id("Nothing")], "ALREADY_LOOTED"],
    [[id("Plate"), id("Claws")], "NOT_LOOTABLE"], [[], "BAD_ARGS"]];
  for (const [items, want] of rows) {
    const buttons = tab.do(() => apiOf(tab).canLoot({ pile: PILE_UUID, items }));
    for (const mode of LOOT_MODES) {
      const t = new Table(table.world), gmTab = t.open();
      const [answer] = await play(t, () => gmTab.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode, items }));
      assert.deepEqual([buttons[mode].code, answer.code ?? null], [want, want], `${mode} ${items}`);
    }
  }
});

test("the buttons for an unlinked token's own actor: grey, as the GM would answer; for an unpinned character with its own sheet, Keep it", () => {
  const { tab } = seat(chest, data => {
    data.users.find(u => u._id === uSol).pin = null;
    data.actors.push({ _id: "bandit0000000000", name: "Bandit", type: "npc", ownership: { [uSol]: 3 }, flags: {}, system: { currency: {} }, items: [] });
    data.scenes[0].tokens.push({ ...token(data, sol), _id: "bandit1000000000", actorId: "bandit0000000000", actorLink: false, own: structuredClone(data.actors.at(-1)) });
  }, uSol);
  const codes = actor => { const b = tab.do(() => apiOf(tab).canLoot({ pile: PILE_UUID, actor })); return LOOT_MODES.map(mode => b[mode].code); };
  assert.deepEqual(codes(`Scene.${scene}.Token.bandit1000000000.Actor.bandit0000000000`), ["NOT_PINNED", "NOT_PINNED", "NOT_PINNED"]);
  assert.deepEqual(codes(`Actor.${sol}`), ["NOT_PINNED", "NOT_PINNED", null]);
});

test("Keep it by a character not pinned, on whom a sync's copy of the thing lies: the button says what the GM would", async () => {
  const axe = ddb => rawItem("Axe", { type: "weapon", ddb: { id: 7, ...ddb } });
  const markers = { 7: { id: "7", definitionId: null, name: "Axe", type: "weapon", item: "gone", at: 1, away: 1 } };
  const w = { items: { sol: [axe()] }, actors: { sol: { flags: { ddbimporter: { importId: "x" }, [MODULE]: { markers } } } }, pile: [axe({ ignoreItemImport: true })] };
  const { table, tab } = seat(w, data => { data.users.find(u => u._id === uSol).pin = null; }, uSol);
  const button = tab.do(() => apiOf(tab).canLoot({ pile: PILE_UUID, actor: `Actor.${sol}` })).keep;
  const gmTab = table.open();
  const [answer] = await play(table, () => gmTab.ask("loot", uSol, { requestId: REQ, pile: PILE_UUID, mode: "keep", actor: `Actor.${sol}` }));
  assert.deepEqual([button.code, answer.code], ["SYNC_COPY", "SYNC_COPY"]);
});

test("on the GM, through the API: the sender core vouches for, sentences, and never a throw", async () => {
  const { table, tab } = seat({ items: { bram: [rope(shared(ALL))] } });
  const api = apiOf(tab);
  const ask = (user, request) => () => tab.do(() => api.claim({ requestId: REQ, at: NOW, item: itemUuid("bram", "Rope"), ...request }, { user: game.users.get(user) }));
  const [not] = await play(table, ask(uBram, { actor: "Sol" }));
  assert.deepEqual(not, { ok: false, code: "NOT_OWNER", reason: "Sol is not your character.", data: { name: "Sol" } });
  const [first, late] = await play(table, ask(uSol), ask(IDS.uDell, { requestId: "request000000002" }));
  assert.deepEqual([first.ok, first.to.name, late.reason], [true, "Sol", "Sol already took it."]);
});

test("a request held up while the GM's page loads, and the player presses again: only the second is carried out, under the time it was sent", async () => {
  const { table, tab } = seat({ coins: { sol: { gp: 200 } } });
  const api = apiOf(tab), sent = tab.game.time.serverTime;
  const ask = (n, at) => () => tab.do(() => api.purse.put({ requestId: `request00000000${n}`, at, coins: { gp: 50 } }, { user: game.users.get(uSol) }));
  table.clock.now += 15000;
  const [first, second] = await play(table, ask(1, sent), ask(2, sent + 14000));
  assert.deepEqual([first.code, second.ok, second.coins], ["CONFLICT", true, { gp: 50 }]);
  assert.deepEqual([table.actor(sol).system.currency.gp, table.count().coins], [150, 200]);
  assert.deepEqual(table.history.map(e => [e.id, e.at]), [["request000000002.0", NOW + 14000]]);
});

test("a pile the GM hides is there for the GM, and not for a player who asks for it", async () => {
  const { table, tab } = seat({ ...chest, hidden: true });
  const ask = (sender, n) => () => tab.ask("loot", sender, { requestId: `request00000000${n}`, pile: PILE_UUID, mode: "carry", actor: sol, dryRun: true });
  const [player, master] = await play(table, ask(uSol, 1), ask(gm, 2));
  assert.deepEqual([player.code, master.ok], ["NOT_A_PILE", true]);
});
