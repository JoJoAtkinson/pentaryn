// Corpse ownership round trip (play-test PT3-1, fix/playtest-2026-10-11). A corpse gives players
// OBSERVER on the token's own actor delta so Item Piles can render the loot window; reviving it must
// give that back. The stub's token update merges like Foundry's recursive update (an empty object is a
// no-op, `null` replaces), which is what left a revived enemy's full sheet open to every player.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { GM, PLAYER, addScene, dropbinWorld, makeActor } from "./fixtures/world.mjs";
import { makeToken } from "./kit/foundry-stub.mjs";

mock.timers.enable({ apis: ["setTimeout"] });

const MOD = "pentaryn-dropbin";
const F = await dropbinWorld();
await import("../dropbin.mjs");
const { corpses, install } = await import("../corpses.mjs");
const { releaseOrphanBases } = await import("../corpse-actor-adapter.mjs");
const { OBSERVER, NONE, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;

/* ActiveEffect as addDead uses it (as deadmark.test.mjs): fromStatusEffect builds the static-id effect, create writes it. */
const DEAD_ID = "dnd5edead0000000";
const creates = [];
let createImpl = null;
globalThis.ActiveEffect = { implementation: {
  fromStatusEffect: async id => ({
    id: DEAD_ID, statuses: new Set([id]), flags: {},
    updateSource(u) { foundry.utils.mergeObject(this.flags, u.flags ?? {}); },
    getFlag(s, k) { return this.flags?.[s]?.[k]; },
  }),
  create: async (effect, options) => {
    creates.push({ on: options.parent.id, id: effect.id, flags: F.plain(effect.flags), keepId: options.keepId });
    if (createImpl) return createImpl(effect, options);
    options.parent.effects.push(effect);
    options.parent.statuses.add("dead");
    return effect;
  },
} };
const createsOn = actor => creates.filter(c => c.on === actor.id);
/** Actor#toggleStatusEffect: the status and the effect that carries it. */
const toggler = actor => async (id, { active } = {}) => {
  if (active) { actor.statuses.add(id); return; }
  actor.statuses.delete(id);
  actor.effects = actor.effects.filter(e => !e.statuses?.has(id));
};

let seq = 0;
/** An unlinked hostile goblin token at 0 HP on its own scene; `delta.ownership` as given. */
function goblin(deltaOwnership, flags = {}) {
  const n = String(++seq).padStart(4, "0");
  const actor = makeActor(F, { id: `actorGob0000${n}`, name: "Goblin", type: "npc", ownership: { default: NONE },
    system: { attributes: { hp: { value: 0, max: 7 } } } });
  const statuses = new Set();
  Object.assign(actor, {
    isToken: true,
    statuses,
    toggleStatusEffect: toggler(actor),
    updateEmbeddedDocuments: async () => [],
    deleteEmbeddedDocuments: async () => [],
  });
  const scene = addScene(F, { id: `sceneCorpse0${n}`, name: `Corpse ${n}`,
    tokens: [{ id: `tokGoblin000${n}`, name: "Goblin", disposition: -1, sight: { enabled: true },
      flags, delta: { ownership: deltaOwnership }, actor }] });
  const tok = scene.tokens.get(`tokGoblin000${n}`);
  Object.defineProperty(actor, "token", { value: tok, enumerable: false });
  return tok;
}
/** What a player gets on the token's actor: the delta map if set, else the base actor's (as ActorDelta#getUserLevel). */
const playerLevel = tok => {
  const own = tok.delta.ownership ?? tok.actor.ownership;
  return own[PLAYER] ?? own.default ?? NONE;
};

test("PT3-1: a corpse revived from the HUD gives back the base actor's ownership (no OBSERVER leak)", async () => {
  const tok = goblin(null);
  await corpses.toCorpse(tok);
  assert.deepEqual(tok.delta.ownership, { default: OBSERVER }, "players observe the body");
  assert.equal(tok.flags[MOD].corpse, true);
  await corpses.revive(tok);
  assert.equal(tok.flags[MOD].corpse, undefined, "no longer our corpse");
  assert.equal(tok.delta.ownership ?? null, null, "the delta inherits the base actor again");
  assert.equal(playerLevel(tok), NONE);
  assert.deepEqual(tok.flags[MOD], {}, "no dropbin flag left behind");
});

test("PT3-1: a delta map set before death (a creature shared with a player) comes back exactly", async () => {
  const tok = goblin({ default: NONE, [PLAYER]: OBSERVER });
  await corpses.toCorpse(tok);
  assert.deepEqual(tok.delta.ownership, { default: OBSERVER, [PLAYER]: OBSERVER });
  await corpses.fromCorpse(tok);
  assert.deepEqual(tok.delta.ownership, { default: NONE, [PLAYER]: OBSERVER });
});

test("PT3-1: a corpse made before the fix (no saved ownership) reverts to the base actor's", async () => {
  const tok = goblin({ default: OBSERVER }, { [MOD]: { corpse: true, sight: true } });
  await corpses.fromCorpse(tok);
  assert.equal(tok.delta.ownership ?? null, null);
  assert.equal(playerLevel(tok), NONE);
  assert.equal(tok.sight.enabled, true);
  assert.deepEqual(tok.flags[MOD], {});
});

test("PT3-1: a corpse that stopped being a pile and is re-piled keeps the pre-death map, not its own OBSERVER", async () => {
  // Item Piles' own Revert (or its pile toggle) leaves our corpse flag and the OBSERVER delta behind.
  // The next hp/effect update on the still-dead body re-runs toCorpse: saving the delta then would
  // save the corpse's {default: OBSERVER} as the "pre-death" map and a revival would leak it again.
  const tok = goblin({ default: OBSERVER }, { [MOD]: { corpse: true, sight: true, ownership: null } });
  tok.sight.enabled = false;
  await corpses.toCorpse(tok);
  assert.equal(tok.flags[MOD].ownership, null, "the saved pre-death map survives a re-pile");
  await corpses.fromCorpse(tok);
  assert.equal(tok.sight.enabled, true, "so does the saved sight");
  assert.equal(tok.delta.ownership ?? null, null);
  assert.equal(playerLevel(tok), NONE);
});

test("dropbin-EC-6: a pile that is already our corpse but lost its OBSERVER write (and sight) is repaired", async () => {
  // The corpse flags landed but the OBSERVER map (and sight off) did not: toCorpse returned at the
  // isPile check, so players never got the loot window. It now re-writes just those two fields.
  const shared = { default: NONE, [PLAYER]: OBSERVER };
  const tok = goblin({ ...shared }, { [MOD]: { corpse: true, sight: true, ownership: { ...shared } },
    "item-piles": { data: { enabled: true } } });
  const piles = F.calls.filter(c => c.op === "turnTokensIntoItemPiles").length;
  await corpses.toCorpse(tok);
  assert.equal(tok.delta.ownership.default, OBSERVER, "players observe the body again");
  assert.equal(tok.sight.enabled, false, "sight is off again");
  assert.deepEqual(tok.flags[MOD], { corpse: true, sight: true, ownership: shared }, "saved flags untouched");
  assert.equal(F.calls.filter(c => c.op === "turnTokensIntoItemPiles").length, piles, "no new pile call");
  await corpses.fromCorpse(tok);
  assert.deepEqual(tok.delta.ownership, shared, "a revival still puts the pre-death map back");
  assert.equal(tok.sight.enabled, true);
});

test("dropbin-EC-6: a healthy corpse pile is left alone (no write)", async () => {
  const tok = goblin({ default: OBSERVER }, { [MOD]: { corpse: true, sight: true, ownership: null },
    "item-piles": { data: { enabled: true } } });
  tok.sight.enabled = false;
  let writes = 0;
  const update = tok.update.bind(tok);
  tok.update = async (...a) => { writes++; return update(...a); };
  await corpses.toCorpse(tok);
  assert.equal(writes, 0);
});

/* ── PT3-1 live (wave 2): the server's copy of delta.ownership can differ from the clients' ──────── */

// Foundry 14.369 (seen live on fresh scenes): the server can drop a delta write it already broadcast,
// so every client shows the corpse's {default: OBSERVER} while the server holds the old value. A
// write equal to the SERVER's copy is then no change: nothing goes out and the clients keep OBSERVER.
// `serverSide` makes the stub's token behave like that; a ForcedDeletion always goes out.
function serverSide(tok, serverOwnership) {
  const server = { ownership: serverOwnership };
  const update = tok.update.bind(tok);
  tok.update = async (changes = {}, options = {}) => {
    const c = { ...changes };
    if ("delta.ownership" in c) {
      const v = c["delta.ownership"];
      if (foundry.data?.operators?.ForcedDeletion && v instanceof foundry.data.operators.ForcedDeletion) server.ownership = null;
      else if (JSON.stringify(v ?? null) === JSON.stringify(server.ownership ?? null)) delete c["delta.ownership"];
      else server.ownership = v;
    }
    if ("delta.-=ownership" in c) server.ownership = null;
    return update(c, options);
  };
  return server;
}

test("PT3-1 live: the server lost the corpse map (server null, clients OBSERVER): a revival still clears the clients", async () => {
  const tok = goblin(null);
  await corpses.toCorpse(tok);
  assert.deepEqual(tok.delta.ownership, { default: OBSERVER });
  serverSide(tok, null);                                   // the server never kept {default: OBSERVER}
  await corpses.revive(tok);
  assert.equal(tok.delta.ownership ?? null, null, "the clients' OBSERVER map is gone");
  assert.equal(playerLevel(tok), NONE, "the ZZ player no longer observes the revived NPC");
});

test("PT3-1 live: a saved per-token map the server still holds comes back on the clients too", async () => {
  const shared = { default: NONE, [PLAYER]: OBSERVER };
  const tok = goblin({ ...shared });
  await corpses.toCorpse(tok);
  assert.deepEqual(tok.delta.ownership, { default: OBSERVER, [PLAYER]: OBSERVER });
  const server = serverSide(tok, { ...shared });           // the corpse map was lost server-side
  await corpses.fromCorpse(tok);
  assert.deepEqual(tok.delta.ownership, shared, "the clients get the saved map, not OBSERVER");
  assert.deepEqual(server.ownership, shared, "and the server holds it");
});

// noLoot keeps a body from becoming a corpse; one that already is must still come back when it lives.
for (const where of ["token", "actor"]) {
  test(`DEAD5: a corpse marked noLoot on its ${where} afterwards is still revived`, async () => {
    const shared = { default: NONE, [PLAYER]: OBSERVER };
    const tok = goblin({ ...shared });
    const reverts = () => F.calls.filter(c => c.op === "revertTokensFromItemPiles").length;
    await corpses.toCorpse(tok);
    await (where === "token" ? tok : tok.actor).update({ [`flags.${MOD}.noLoot`]: true });
    const before = reverts();
    await corpses.sync(tok.actor);
    assert.equal(reverts() - before, 0, "still dead: stays a pile");
    assert.equal(tok.flags[MOD].corpse, true);
    await corpses.revive(tok);
    assert.equal(reverts() - before, 1);
    assert.equal(tok.flags[MOD].corpse, undefined);
    assert.deepEqual(tok.delta.ownership, shared);
    assert.equal(tok.sight.enabled, true);
  });
}

test("DEAD5: a corpse token whose world actor is gone is not handed to Item Piles", async () => {
  const [tok, orphan] = linkedNpc(undefined, 2);
  await corpses.sync(tok.actor);
  orphan.actorId = "actorDeleted0001";
  assert.equal(orphan.actor, null);
  const from = F.calls.length;
  await corpses.revive(tok);
  assert.deepEqual(F.calls.slice(from).filter(c => c.op === "revertTokensFromItemPiles").map(c => c.n), [1]);
});

test("BODY2: a revival cut before its last write keeps the saved map, and the next one puts it back", async () => {
  const shared = { default: NONE, [PLAYER]: OBSERVER };
  const tok = goblin({ ...shared });
  await corpses.toCorpse(tok);
  const update = tok.update;
  let ours = 0;                                              // Item Piles' revert is a token update too
  tok.update = async function (changes, options) {
    if ("delta.ownership" in changes && ++ours === 2) throw new Error("page gone");
    return update.call(this, changes, options);
  };
  await assert.rejects(corpses.fromCorpse(tok), /page gone/);
  tok.update = update;
  assert.equal(tok.flags[MOD].corpse, true, "still ours to finish");
  assert.deepEqual(tok.flags[MOD].ownership, shared);
  assert.equal(playerLevel(tok), NONE, "and no longer observed by everybody");
  await corpses.fromCorpse(tok);
  assert.deepEqual(tok.delta.ownership, shared);
  assert.equal(tok.sight.enabled, true);
  assert.deepEqual(tok.flags[MOD], {});
});

/* ── dropbin-EC-4: two syncs on one token never convert it in parallel ──────────────────────────── */

// HUD Revive runs its own sync while the 150 ms debounced sync (queued by Revive's own hp write) can
// fire mid-conversion. Both saw "our corpse", both reverted, and the second one's ForcedDeletion of
// delta.ownership landed after the first had put the saved map back: a creature shared with a
// player came back unshared. A second sync for a token in flight now waits and re-checks.
test("dropbin-EC-4: two concurrent syncs on a revived corpse revert it once and keep the saved map", async () => {
  const shared = { default: NONE, [PLAYER]: OBSERVER };
  const tok = goblin({ ...shared });
  await corpses.toCorpse(tok);
  tok.actor.system.attributes.hp.value = 3;               // healed: the body is alive again
  tok.actor.statuses.delete("dead");
  const before = F.calls.filter(c => c.op === "revertTokensFromItemPiles").length;
  await Promise.all([corpses.sync(tok.actor), corpses.sync(tok.actor)]);
  assert.equal(F.calls.filter(c => c.op === "revertTokensFromItemPiles").length - before, 1, "reverted once");
  assert.deepEqual(tok.delta.ownership, shared, "the saved map survives the second sync");
  assert.deepEqual(tok.flags[MOD], {});
});

test("dropbin-EC-4: HUD Revive cancels the debounced sync its own hp write queued", async () => {
  const tok = goblin(null);
  await corpses.toCorpse(tok);
  tok.actor.update = async changes => {                    // the hp write fires updateActor, as Foundry does
    const expanded = foundry.utils.expandObject(changes);
    foundry.utils.mergeObject(tok.actor, expanded);
    Hooks.callAll("updateActor", tok.actor, expanded, {}, game.user.id);
  };
  const reverts = () => F.calls.filter(c => c.op === "revertTokensFromItemPiles").length;
  const before = reverts();
  const p = corpses.revive(tok);
  // the debounced timer fires while Revive's own sync is still converting
  await Promise.resolve();
  mock.timers.tick(200);
  await p;
  mock.timers.tick(200);
  await new Promise(r => setImmediate(r));
  assert.equal(reverts() - before, 1, "one revert, not a second from the timer");
  assert.equal(tok.delta.ownership ?? null, null);
});

/* ── dropbin-R6: the legacy writers refuse bad input with one warning and never half-apply ──────── */

/** Run fn with console.warn captured; returns the warnings' first arguments. */
async function warnings(fn) {
  const seen = [];
  const keep = console.warn;
  console.warn = (...a) => seen.push(String(a[0]));
  try { await fn(); } finally { console.warn = keep; }
  return seen;
}

test("dropbin-R6: without Item Piles, toCorpse/fromCorpse/sync return early with one prefixed warning", async () => {
  const live = goblin(null);
  const dead = goblin({ default: OBSERVER }, { [MOD]: { corpse: true, sight: true, ownership: null } });
  const ip = F.game.itempiles;
  F.game.itempiles = undefined;
  const before = F.calls.length;
  try {
    for (const run of [() => corpses.toCorpse(live), () => corpses.fromCorpse(dead), () => corpses.sync(live.actor)]) {
      const seen = await warnings(run);
      assert.equal(seen.length, 1, JSON.stringify(seen));
      assert.match(seen[0], /^pentaryn-dropbin \| corpses\.\w+: Item Piles is not active/);
    }
  } finally {
    F.game.itempiles = ip;
  }
  assert.equal(F.calls.slice(before).filter(c => c.op === "update").length, 0, "nothing written");
  assert.equal(live.flags[MOD]?.corpse, undefined);
  assert.equal(dead.flags[MOD].corpse, true);
});

test("dropbin-R6: a wrong argument is one prefixed warning, not a raw TypeError", async () => {
  const tok = goblin(null);
  const cases = [
    [() => corpses.toCorpse(tok.actor), /corpses\.toCorpse: expected a TokenDocument, got Actor/],
    [() => corpses.toCorpse(undefined), /corpses\.toCorpse: expected a TokenDocument/],
    [() => corpses.fromCorpse(null), /corpses\.fromCorpse: expected a TokenDocument/],
    [() => corpses.sync(tok), /corpses\.sync: expected an Actor, got Token/],
    [() => corpses.sync(undefined), /corpses\.sync: expected an Actor/],
  ];
  for (const [run, re] of cases) {
    const seen = await warnings(run);
    assert.equal(seen.length, 1, JSON.stringify(seen));
    assert.match(seen[0], /^pentaryn-dropbin \| /);
    assert.match(seen[0], re);
  }
  assert.equal(tok.flags[MOD]?.corpse, undefined, "the token was not converted");
});

/* ── BODY1: the pile and our marks land in one write ─────────────────────────────────────────────── */

/** Run fn with Item Piles' turnTokensIntoItemPiles replaced; `turn` is the real stand-in. */
async function withTurn(impl, fn) {
  const api = F.game.itempiles.API, turn = api.turnTokensIntoItemPiles;
  api.turnTokensIntoItemPiles = (docs, opts) => impl(docs, opts, turn);
  try { return await fn(); } finally { api.turnTokensIntoItemPiles = turn; }
}
const pileOn = doc => !!doc.flags["item-piles"]?.data?.enabled;

test("BODY1: cut right after Item Piles' write, the token has the pile and our marks, and a revival undoes both", async () => {
  const tok = goblin(null);
  await withTurn(async (docs, opts, turn) => { await turn(docs, opts); throw new Error("page gone"); },
    () => assert.rejects(corpses.toCorpse(tok), /page gone/));
  assert.equal(pileOn(tok), true);
  assert.deepEqual(tok.flags[MOD], { corpse: true, sight: true, ownership: null });
  assert.deepEqual([tok.delta.ownership, tok.sight.enabled], [{ default: OBSERVER }, false], "players can open it");
  await corpses.revive(tok);
  assert.equal(pileOn(tok), false);
  assert.deepEqual([tok.flags[MOD], tok.delta.ownership ?? null, tok.sight.enabled], [{}, null, true]);
});

test("BODY1: a refused pile write leaves neither pile nor flags, and an unobserved base", async () => {
  const boom = new Error("server refused");
  const gob = goblin(null), [cpt] = linkedNpc();
  const before = structuredClone(cpt.actor.ownership);
  for (const tok of [gob, cpt]) {
    await withTurn(async () => { throw boom; }, () => assert.rejects(corpses.toCorpse(tok), err => err === boom));
    assert.equal(pileOn(tok), false);
    assert.equal(tok.flags[MOD], undefined);
    assert.equal(tok.sight.enabled, true);
    assert.equal(tok.actor.statuses.has("dead"), false);
  }
  assert.deepEqual(cpt.actor.ownership, before);
  assert.deepEqual(cpt.actor.flags[MOD], {});
});

test("BODY1: Item Piles answering false (a pre-turn listener said no) is a refusal: no flags, no Dead, one warning", async () => {
  const toks = linkedNpc(undefined, 2), actor = toks[0].actor;
  const before = structuredClone(actor.ownership);
  const seen = await withTurn(async () => false, () => warnings(() => corpses.sync(actor)));
  assert.equal(seen.length, 1, JSON.stringify(seen));
  assert.deepEqual(toks.map(t => t.flags[MOD]), [undefined, undefined]);
  assert.equal(actor.statuses.has("dead"), false);
  assert.deepEqual([actor.ownership, actor.flags[MOD]], [before, {}]);
});

for (const where of ["the base is observed", "Item Piles wrote the actor"]) {
  test(`BODY1: a linked conversion cut after ${where} is undone at the next ready`, async () => {
    const [tok] = linkedNpc(), actor = tok.actor;
    const before = structuredClone(actor.ownership);
    await withTurn(async (docs, opts) => {
      if (where !== "the base is observed") await actor.update({ "flags.item-piles.data": { ...opts.pileSettings, enabled: true } });
      return new Promise(() => {});                          // the page is gone
    }, async () => { corpses.toCorpse(tok); await flushAll(); });
    assert.equal(actor.ownership.default, OBSERVER, "observed before the pile");
    assert.equal(tok.flags[MOD], undefined);
    await releaseOrphanBases();
    assert.deepEqual(actor.ownership, before);
    assert.deepEqual(actor.flags[MOD], {});
    assert.equal(pileOn(actor), false);
  });
}

/* ── dropbin-EC-3: a linked NPC's corpse is looted through the loot window, never its sheet ─────── */

// Joe, 2026-10-12: "Just loot, they can't open the char sheet. They're dead, so they can't see their
// stats or bio." A linked token ignores delta.ownership, so a dead linked NPC became a pile players
// could not open (Item Piles needs OBSERVER). Players now observe the BASE actor while it is a corpse
// (its map saved and put back on revival), and no player opens a corpse's actor sheet by any route:
// Item Piles fires item-piles-preRenderActorSheet from every actor sheet render, the Ctrl bypass and
// `bypassItemPiles` included. The veto opens nothing itself: the loot window is Item Piles' own
// double-click, which keeps its `distance: 1` check.
let lseq = 0;
/** A linked NPC at 0 HP with `count` tokens on one scene; its base actor's ownership as given. */
function linkedNpc(ownership = { default: NONE, [GM]: OWNER }, count = 1) {
  const n = String(++lseq).padStart(4, "0");
  const actor = makeActor(F, { id: `actorLnk0000${n}`, name: "Captain Vey", type: "npc", ownership,
    system: { attributes: { hp: { value: 0, max: 30 } } } });
  const statuses = new Set();
  Object.assign(actor, {
    isToken: false,
    statuses,
    toggleStatusEffect: toggler(actor),
    updateEmbeddedDocuments: async () => [],
    deleteEmbeddedDocuments: async () => [],
  });
  const ids = Array.from({ length: count }, (_, i) => `tokLnk${i}00000${n}`);
  const scene = addScene(F, { id: `sceneLnk0000${n}`, name: `Linked ${n}`,
    tokens: ids.map(id => ({ id, name: "Captain Vey", actorId: actor.id, actorLink: true, disposition: -1,
      sight: { enabled: true }, delta: {} })) });
  const toks = ids.map(id => scene.tokens.get(id));
  // As Foundry 14: an unpersisted clone (a Token Config preview) is a dependent too, unless concreteOnly.
  actor.ephemeral = [];
  actor.getDependentTokens = ({ concreteOnly = false } = {}) =>
    [...toks, ...actor.ephemeral].filter(t => !concreteOnly || t.parent?.tokens.get(t.id) === t);
  return toks;
}
const player = () => F.game.users.get(PLAYER);
const sheetVeto = (...args) => {
  F.become({ userId: PLAYER });
  try { return Hooks.call("item-piles-preRenderActorSheet", ...args); } finally { F.become({ userId: GM }); }
};
const lootWindows = () => F.calls.filter(c => c.op === "renderItemPileInterface");
// As Item Piles 3.3.4's API: a plain function that throws synchronously on a target that is not a pile.
F.game.itempiles.API.renderItemPileInterface = (target, opts) => {
  if (!F.game.itempiles.API.isValidItemPile(target)) throw new Error("This target is not a valid item pile");
  F.calls.push({ op: "renderItemPileInterface", target, opts });
};

test("dropbin-EC-3: a dead linked NPC gives players OBSERVER on its base actor; a revival puts the saved map back", async () => {
  const [tok] = linkedNpc();
  const actor = tok.actor;
  const before = structuredClone(actor.ownership);
  assert.equal(actor.testUserPermission(player(), "OBSERVER"), false, "alive: players cannot observe it");
  await corpses.sync(actor);
  assert.equal(tok.flags[MOD].corpse, true, "the linked token is our corpse");
  assert.equal(actor.testUserPermission(player(), "OBSERVER"), true, "Item Piles can render the loot window for a player");
  assert.deepEqual(actor.flags[MOD].ownership, before, "the base actor's map is saved");
  assert.equal(tok.delta.ownership ?? null, null, "no delta map on a linked token: Foundry ignores it");
  await corpses.revive(tok);
  assert.equal(tok.flags[MOD].corpse, undefined);
  assert.deepEqual(actor.ownership, before, "the saved map comes back exactly");
  assert.equal(actor.testUserPermission(player(), "OBSERVER"), false);
  assert.deepEqual(actor.flags[MOD] ?? {}, {}, "no dropbin flag left on the actor");
});

// dropbin-EC-5 [declared]: sync asked getActiveTokens, which sees only the scene the GM is viewing, so a
// linked NPC killed while the GM looked at another scene stayed a creature there. It now walks every
// scene's tokens of the actor (getDependentTokens).
test("dropbin-EC-5: a dead linked NPC on a scene the GM is not viewing becomes a corpse, and revives there", async () => {
  const [tok] = linkedNpc();
  const actor = tok.actor;
  actor.getActiveTokens = () => [];           // the GM's canvas shows another scene
  await corpses.sync(actor);
  assert.equal(tok.flags[MOD]?.corpse, true, "converted on the unviewed scene");
  await corpses.revive(tok);
  assert.equal(tok.flags[MOD]?.corpse, undefined, "revived on the unviewed scene");
});

// Verifier repro: getDependentTokens() without concreteOnly also lists an unpersisted clone (a Token
// Config preview keeps its scene parent but is not in scene.tokens). It went into the same Item Piles
// batch, whose fromUuidSync of it is null and throws, so the real token never became a corpse.
test("dropbin-EC-5: an unpersisted clone of a linked NPC's token is skipped; only the real token converts", async () => {
  const [tok] = linkedNpc();
  const actor = tok.actor;
  const clone = makeToken({ id: "tokPreview000001", name: "Captain Vey", actorId: actor.id, actorLink: true,
    disposition: -1, sight: { enabled: true }, delta: {} }, tok.parent);
  actor.ephemeral.push(clone);
  assert.equal(tok.parent.tokens.get(clone.id), undefined, "the clone is not on the scene");
  const from = F.calls.length;
  await corpses.sync(actor);
  const piles = F.calls.slice(from).filter(c => c.op === "turnTokensIntoItemPiles");
  assert.deepEqual(piles.map(c => c.n), [1], "one Item Piles call, for the real token only");
  assert.equal(tok.flags[MOD]?.corpse, true, "the real token converted");
  assert.equal(clone.flags[MOD]?.corpse, undefined, "the clone was never touched");
  await corpses.revive(tok);
  assert.equal(tok.flags[MOD]?.corpse, undefined);
});

test("dropbin-EC-3: a second token of the same dead linked NPC keeps the first death's saved map", async () => {
  const shared = { default: NONE, [GM]: OWNER, [PLAYER]: OBSERVER };
  const [a, b] = linkedNpc({ ...shared }, 2);
  await corpses.sync(a.actor);
  assert.equal(a.flags[MOD].corpse && b.flags[MOD].corpse, true);
  assert.deepEqual(a.actor.flags[MOD].ownership, shared, "not the corpse's own OBSERVER map");
  await corpses.revive(a);
  assert.deepEqual(a.actor.ownership, shared);
  assert.equal(b.flags[MOD].corpse, undefined);
});

test("dropbin-EC-3: no player opens a corpse's actor sheet by any route, and the veto opens nothing itself", async () => {
  const [tok] = linkedNpc();
  const actor = tok.actor;
  const gob = goblin(null);
  assert.equal(sheetVeto(actor, true, {}), true, "alive: the sheet opens as usual");
  await corpses.sync(actor);
  await corpses.toCorpse(gob);
  const from = lootWindows().length;
  assert.equal(sheetVeto(actor, true, { bypassItemPiles: true }), false, "the bypass (Ctrl, the HUD option) is refused");
  assert.equal(sheetVeto(actor, { force: true }), false, "an ApplicationV2 open is refused");
  assert.equal(sheetVeto(gob.actor, true, {}), false, "an unlinked corpse's synthetic actor too");
  assert.equal(sheetVeto(actor, false, {}), false, "a non-forced render is refused");
  assert.deepEqual(lootWindows().slice(from), [], "no loot window from the veto");
  assert.equal(Hooks.call("item-piles-preRenderActorSheet", actor, true, { bypassItemPiles: true }), true,
    "the GM still opens it (HUD: Open character sheet)");
  await corpses.revive(tok);
  assert.equal(sheetVeto(actor, true, {}), true, "revived: a creature again");
});

// Verifier repro: the corpse flag is ours but the pile is off (the GM reverted it in Item Piles), so
// Item Piles' renderItemPileInterface throws synchronously. The guard called it before `return false`;
// the throw was swallowed by the hook runner and the full sheet opened on a double-click.
test("dropbin-EC-3: a corpse whose pile Item Piles reverted is still vetoed (linked and unlinked)", async () => {
  const [tok] = linkedNpc();
  const gob = goblin(null);
  await corpses.sync(tok.actor);
  await corpses.toCorpse(gob);
  await F.game.itempiles.API.revertTokensFromItemPiles([tok, gob]);
  assert.equal(F.game.itempiles.API.isValidItemPile(tok) || F.game.itempiles.API.isValidItemPile(gob), false, "neither is a pile now");
  for (const actor of [tok.actor, gob.actor]) {
    assert.equal(sheetVeto(actor, true, {}), false, `${actor.id}: a plain double-click opens no sheet`);
    assert.equal(sheetVeto(actor, true, { bypassItemPiles: true }), false, `${actor.id}: nor the Ctrl bypass`);
  }
});

// Verifier: the guard rendered the loot window directly on a forced open, skipping Item Piles'
// distance check (that lives in _itemPileClicked, which the Ctrl route skips), so a player could loot
// a body across the map.
test("dropbin-EC-3: a Ctrl-double-click on a far corpse pile opens no loot window", async () => {
  const gob = goblin(null, { "item-piles": { data: { enabled: true } } });
  gob.flags[MOD] = { corpse: true, sight: true, ownership: null };
  assert.equal(F.game.itempiles.API.isValidItemPile(gob), true, "a live corpse pile");
  const from = lootWindows().length;
  assert.equal(sheetVeto(gob.actor, true, {}), false);
  assert.equal(sheetVeto(gob.actor, true, { bypassItemPiles: true }), false);
  assert.equal(lootWindows().length, from, "no undistanced loot window");
});

// Verifier: deleting a linked corpse's token (clearing bodies off the map) is not a revival, so the
// base actor kept OBSERVER, our flags and the sheet veto on a possibly living NPC.
const flushAll = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const deleteToken = tok => { tok.parent.tokens.delete(tok.id); Hooks.callAll("deleteToken", tok, {}, GM); };

test("dropbin-EC-3: deleting the last corpse token of a linked NPC gives back its base actor's map", async () => {
  const shared = { default: NONE, [GM]: OWNER, [PLAYER]: OBSERVER };
  const [a, b] = linkedNpc({ ...shared }, 2);
  const actor = a.actor;
  await corpses.sync(actor);
  assert.equal(actor.ownership.default, OBSERVER);
  deleteToken(a);
  await flushAll();
  assert.equal(actor.ownership.default, OBSERVER, "another corpse token is still on the map");
  assert.equal(actor.flags[MOD].corpse, true);
  deleteToken(b);
  await flushAll();
  assert.deepEqual(actor.ownership, shared, "the saved map is back");
  assert.deepEqual(actor.flags[MOD] ?? {}, {}, "no dropbin flag left on the actor");
  assert.equal(sheetVeto(actor, true, {}), true, "no sheet veto on the living NPC");
});

// Wave 3 dropbin item 2 [declared]: Item Piles' turnTokensIntoItemPiles writes its pile flag on a LINKED
// token's base actor too, and Dead (our overlay) sits on that actor. Deleting the last corpse token gave
// back the ownership map but left both, so the actor's next token was born a pile dropbin does not manage
// (no corpse flag) and dead. The release now clears what dropbin set: the pile (enabled: false, as Item
// Piles' own revert writes) and Dead only when dropbin added it; a Dead the GM set before death stays.
test("wave-3 item 2: deleting a linked corpse's last token clears dropbin's pile flag and Dead on the base actor", async () => {
  const [a, b] = linkedNpc(undefined, 2);
  const actor = a.actor, api = F.game.itempiles.API;
  await corpses.sync(actor);
  assert.equal(api.isValidItemPile(actor), true, "Item Piles made the base actor a pile");
  assert.equal(actor.statuses.has("dead"), true, "dropbin's Dead overlay");
  deleteToken(a);
  await flushAll();
  assert.equal(api.isValidItemPile(actor), true, "another corpse token is still on the map");
  assert.equal(actor.statuses.has("dead"), true);
  deleteToken(b);
  await flushAll();
  assert.equal(api.isValidItemPile(actor), false, "the next token is not born a pile");
  assert.equal(actor.flags["item-piles"].data.type, "pile", "only enabled changes, as Item Piles' own revert");
  assert.equal(actor.statuses.has("dead"), false, "the Dead dropbin added is gone");
  assert.deepEqual(actor.flags[MOD] ?? {}, {}, "no dropbin flag left on the actor");
});

test("wave-3 item 2: a Dead the GM set before death stays on the base actor; the pile still goes", async () => {
  const [tok] = linkedNpc();
  const actor = tok.actor, api = F.game.itempiles.API;
  actor.statuses.add("dead");                 // the GM's own override: dead, not ours to take away
  await corpses.sync(actor);
  deleteToken(tok);
  await flushAll();
  assert.equal(api.isValidItemPile(actor), false);
  assert.equal(actor.statuses.has("dead"), true, "the GM's Dead is kept");
  assert.deepEqual(actor.flags[MOD] ?? {}, {});
});

test("wave-3 item 2: a Dead removal that fails leaves the actor our corpse, so the next release run finishes it", async () => {
  const [tok] = linkedNpc();
  const actor = tok.actor, api = F.game.itempiles.API, toggle = actor.toggleStatusEffect;
  await corpses.sync(actor);
  actor.toggleStatusEffect = async () => { throw new Error("socket gone"); };
  const warns = [], { warn, log } = console;
  Object.assign(console, { warn: (...a) => warns.push(a.map(String).join(" ")), log: () => {} });
  try {
    deleteToken(tok);
    await flushAll();
    assert.equal(actor.flags[MOD].corpse, true, "still ours: the release is retried, not lost");
    assert.equal(actor.statuses.has("dead"), true);
    actor.toggleStatusEffect = toggle;
    // the next release run (the ready sweep runs the same releaseBases; ready fires once per file here)
    Hooks.callAll("deleteToken", tok, {}, GM);
    await flushAll();
  } finally { Object.assign(console, { warn, log }); actor.toggleStatusEffect = toggle; }
  assert.equal(warns.filter(w => w.includes("corpse")).length, 1, "one warning, for the failed removal");
  assert.equal(actor.statuses.has("dead"), false, "the Dead dropbin added is gone on the retry");
  assert.equal(api.isValidItemPile(actor), false);
  assert.deepEqual(actor.flags[MOD] ?? {}, {});
});

test("wave-3 item 2: a revival leaves no dropbin flag on the base actor (Dead goes by the revival itself)", async () => {
  const [tok] = linkedNpc();
  await corpses.sync(tok.actor);
  await corpses.revive(tok);
  assert.deepEqual(tok.actor.flags[MOD] ?? {}, {});
});

test("dropbin-EC-3: deleting a linked corpse's scene gives back its base actor's map", async () => {
  const before = { default: NONE, [GM]: OWNER };
  const [tok] = linkedNpc({ ...before });
  const actor = tok.actor, scene = tok.parent;
  await corpses.sync(actor);
  F.game.scenes.delete(scene.id);
  Hooks.callAll("deleteScene", scene, {}, GM);
  await flushAll();
  assert.deepEqual(actor.ownership, before);
  assert.deepEqual(actor.flags[MOD] ?? {}, {});
});

test("dropbin-EC-3: a player's client never writes on a token delete", async () => {
  const [tok] = linkedNpc();
  const actor = tok.actor;
  await corpses.sync(actor);
  F.become({ userId: PLAYER });
  try { deleteToken(tok); await flushAll(); } finally { F.become({ userId: GM }); }
  assert.equal(actor.flags[MOD].corpse, true, "only the active GM gives the map back");
});

test("dropbin-EC-3: at ready, a linked corpse actor with no corpse token left gets its map back", async () => {
  const before = { default: NONE, [GM]: OWNER };
  const [tok] = linkedNpc({ ...before });
  const [kept] = linkedNpc();
  await corpses.sync(tok.actor);
  await corpses.sync(kept.actor);
  tok.parent.tokens.delete(tok.id);        // gone while no hook saw it
  // This file never fires init, so the ledger's ready read warns about its unregistered setting; the
  // rest of ready logs its usual lines. Kept off the test output; only a corpse warning matters here.
  const warns = [], { warn, log } = console;
  Object.assign(console, { warn: (...a) => warns.push(a.map(String).join(" ")), log: () => {} });
  try { F.fire("ready"); await flushAll(); } finally { Object.assign(console, { warn, log }); }
  assert.deepEqual(warns.filter(w => w.includes("corpse")), []);
  assert.deepEqual(tok.actor.ownership, before);
  assert.equal(kept.actor.flags[MOD].corpse, true, "a corpse still on the map keeps its OBSERVER");
});

/* ── BODY3: at ready the active GM settles the corpses it finds ───────────────────────────────────── */

/** corpses.mjs' own ready, then item-piles-ready (100 ms later at the table), as often as a test wants. */
async function reload() {
  const ready = [], pilesReady = [];
  install({ on() {}, once: (name, fn) => name === "item-piles-ready" && pilesReady.push(fn) }, { expose() {}, onReady: fn => ready.push(fn) });
  for (const fn of ready) fn();
  await flushAll();
  for (const fn of pilesReady) await fn();
}
const alive = tok => { tok.actor.system.attributes.hp.value = 5; tok.actor.statuses.delete("dead"); tok.actor.effects = []; };
const emptyWorld = () => { F.game.scenes.clear(); F.game.actors.clear(); };

test("BODY3: a body healed while no GM page was there is a creature again after the reload", async () => {
  emptyWorld();
  const shared = { default: NONE, [PLAYER]: OBSERVER };
  const healed = goblin({ ...shared }), cut = goblin({ ...shared }), [linked] = linkedNpc();
  const base = structuredClone(linked.actor.ownership);
  for (const tok of [healed, cut, linked]) { await corpses.toCorpse(tok); alive(tok); }
  await F.game.itempiles.API.revertTokensFromItemPiles([cut]);       // a revival cut after the pile went
  F.become({ userId: PLAYER });
  try { await reload(); } finally { F.become({ userId: GM }); }
  assert.deepEqual([healed, cut, linked].map(t => t.flags[MOD].corpse), [true, true, true], "only the active GM settles");
  await reload();
  for (const tok of [healed, cut, linked]) {
    assert.equal(pileOn(tok), false);
    assert.deepEqual(tok.flags[MOD], {});
    assert.equal(tok.sight.enabled, true);
  }
  assert.deepEqual([healed.delta.ownership, cut.delta.ownership, linked.actor.ownership], [shared, shared, base]);
});

test("BODY3: the dead stay as they are: a pile the GM switched off, a sleeper marked Dead, an NPC never ours", async () => {
  emptyWorld();
  const off = goblin(null), [offLinked] = linkedNpc(), sleeper = goblin(null), prepared = goblin(null);
  sleeper.actor.system.attributes.hp.value = 5;
  sleeper.actor.statuses.add("dead");
  sleeper.actor.effects.push({ id: "gmDead0000000001", statuses: new Set(["dead"]), flags: { core: { overlay: true } } });
  for (const tok of [off, offLinked, sleeper]) await corpses.toCorpse(tok);
  await F.game.itempiles.API.revertTokensFromItemPiles([off, offLinked]);
  const from = F.calls.length;
  await reload();
  assert.deepEqual(F.calls.slice(from).filter(c => /ItemPiles$|^update/.test(c.op)), [], "nothing written");
  assert.deepEqual([off, offLinked, sleeper, prepared].map(pileOn), [false, false, true, false]);
  assert.equal(sleeper.actor.statuses.has("dead"), true);
});

test("BODY3: a linked conversion cut before its pile is undone at ready, then done", async () => {
  emptyWorld();
  const [tok] = linkedNpc(), before = structuredClone(tok.actor.ownership);
  await withTurn(() => new Promise(() => {}), async () => { corpses.toCorpse(tok); await flushAll(); });
  await reload();
  assert.deepEqual([pileOn(tok), tok.flags[MOD].corpse], [true, true]);
  assert.deepEqual(tok.actor.flags[MOD].ownership, before, "the map from before the death, not our OBSERVER one");
});

/* ── BODY5: a revival Item Piles refuses is tried again ──────────────────────────────────────────── */

test("BODY5: a refused revival keeps our marks and the saved map; the next sync makes a creature of it", async () => {
  const shared = { default: NONE, [PLAYER]: OBSERVER };
  const gob = goblin({ ...shared }), [cpt] = linkedNpc(), api = F.game.itempiles.API, revert = api.revertTokensFromItemPiles;
  const base = structuredClone(cpt.actor.ownership);
  for (const tok of [gob, cpt]) {
    await corpses.toCorpse(tok);
    alive(tok);
    const marks = structuredClone(tok.flags[MOD]), map = structuredClone(tok.delta?.ownership);
    api.revertTokensFromItemPiles = async () => false;
    let seen;
    try { seen = await warnings(() => corpses.sync(tok.actor)); } finally { api.revertTokensFromItemPiles = revert; }
    assert.deepEqual([pileOn(tok), tok.flags[MOD], tok.delta?.ownership, tok.sight.enabled], [true, marks, map, false]);
    assert.equal(seen.length, 1, JSON.stringify(seen));
    await corpses.sync(tok.actor);
    assert.deepEqual([pileOn(tok), tok.flags[MOD], tok.sight.enabled], [false, {}, true]);
  }
  assert.deepEqual([gob.delta.ownership, cpt.actor.ownership], [shared, base]);
});

/* ── DB-AC-4: one Item Piles call per sync, Dead added once per actor ─────────────────────────── */

// A sync of a linked NPC with several tokens on the map made one turnTokensIntoItemPiles (or revert)
// call per token and toggled Dead on the shared base actor once per token. It now collects the tokens
// that need converting, makes one call for all of them, writes each token's flags, then makes Dead the
// overlay once per distinct actor. A single-token sync is unchanged (one call, n: 1).
test("DB-AC-4: a three-token linked NPC syncs with one Item Piles call each way and one Dead", async () => {
  const toks = linkedNpc(undefined, 3);
  const actor = toks[0].actor;
  const ops = op => F.calls.filter(c => c.op === op);
  const piles = ops("turnTokensIntoItemPiles").length;
  await corpses.sync(actor);
  assert.deepEqual(ops("turnTokensIntoItemPiles").slice(piles).map(c => c.n), [3], "one call for all three tokens");
  assert.equal(createsOn(actor).length, 1, "Dead added once on the shared actor");
  assert.ok(toks.every(t => t.flags[MOD].corpse === true), "every token is our corpse");
  assert.equal(toks.every(t => t.sight.enabled === false), true, "each token's sight is off");
  const reverts = ops("revertTokensFromItemPiles").length;
  await corpses.revive(toks[0]);
  assert.deepEqual(ops("revertTokensFromItemPiles").slice(reverts).map(c => c.n), [3], "one revert for all three tokens");
  assert.ok(toks.every(t => t.flags[MOD].corpse === undefined && t.sight.enabled === true), "every token is a creature again");
  assert.deepEqual(actor.flags[MOD] ?? {}, {}, "the base actor's map was put back once");
});

test("DB-AC-4: a single-token sync still makes one call with that token", async () => {
  const tok = goblin(null);
  const ops = op => F.calls.filter(c => c.op === op);
  const piles = ops("turnTokensIntoItemPiles").length;
  await corpses.sync(tok.actor);
  assert.deepEqual(ops("turnTokensIntoItemPiles").slice(piles).map(c => c.n), [1]);
  assert.equal(tok.flags[MOD].corpse, true);
});

test("dropbin-M5: isDead is always a boolean (manifest: returns boolean)", () => {
  const { isDead } = corpses;
  const hp = (value, max, statuses) => ({ type: "npc", system: { attributes: { hp: { value, max } } }, ...(statuses ? { statuses } : {}) });
  assert.strictEqual(isDead(null), false, "a missing actor is not dead");
  assert.strictEqual(isDead(undefined), false);
  assert.strictEqual(isDead({}), false, "no hp, no statuses");
  assert.strictEqual(isDead(hp(5, 10)), false, "alive, no statuses set");
  assert.strictEqual(isDead(hp(3, 7, new Set())), false);
  assert.strictEqual(isDead(hp(0, 0, new Set())), false, "hp.max 0 is not the corpse rule");
  assert.strictEqual(isDead(hp(0, 7)), true);
  assert.strictEqual(isDead(hp(5, 10, new Set(["dead"]))), true, "the dead status");
});

/* ── 0.4.0: the shared definition of dead (plan dead-creatures-2026-12 §3.1) ───────────────────── */

// TWIN: pentaryn-movement/movement-core.mjs isDeadActor, the same rule; "DEAD2" below compares them over
// this table and a grid (plan §3.4). needsDeadMark (0.4.1) is pinned here too.
const DEAD_CASES = [
  ["null", null, false],
  ["undefined", undefined, false],
  ["no hp, no statuses", {}, false],
  ["Dead status on a PC", { type: "character", statuses: new Set(["dead"]), system: { attributes: { hp: { value: 12, max: 30 } } } }, true],
  ["Dead status on an Important NPC at full HP", { type: "npc", statuses: new Set(["dead"]), system: { traits: { important: true }, attributes: { hp: { value: 40, max: 40 } } } }, true],
  ["Dead status, no system data", { statuses: new Set(["dead"]) }, true],
  ["unimportant NPC 0/67 (the Gargoyle)", { type: "npc", statuses: new Set(), system: { traits: { important: false }, attributes: { hp: { value: 0, max: 67 } } } }, true],
  ["unimportant NPC below 0", { type: "npc", system: { attributes: { hp: { value: -3, max: 7 } } } }, true],
  ["Important NPC at 0 HP (dying, not dead)", { type: "npc", statuses: new Set(["unconscious"]), system: { traits: { important: true }, attributes: { hp: { value: 0, max: 67 } } } }, false],
  ["Important NPC at 0 HP with Dead", { type: "npc", statuses: new Set(["unconscious", "dead"]), system: { traits: { important: true }, attributes: { hp: { value: 0, max: 67 } } } }, true],
  ["NPC with hp.max 0 (a crowd prop)", { type: "npc", statuses: new Set(), system: { attributes: { hp: { value: 0, max: 0 } } } }, false],
  ["NPC with hp.value null", { type: "npc", system: { attributes: { hp: { value: null, max: 7 } } } }, false],
  ["unimportant NPC alive", { type: "npc", system: { attributes: { hp: { value: 3, max: 7 } } } }, false],
  ["PC at 0 HP (dying)", { type: "character", statuses: new Set(["unconscious"]), system: { attributes: { hp: { value: 0, max: 30 } } } }, false],
  ["PC at 0 HP without Unconscious", { type: "character", statuses: new Set(), system: { attributes: { hp: { value: 0, max: 30 } } } }, false],
  ["vehicle at 0/50", { type: "vehicle", statuses: new Set(), system: { attributes: { hp: { value: 0, max: 50 } } } }, false],
  ["NPC without hp data", { type: "npc", statuses: new Set(), system: { attributes: {} } }, false],
  ["a pile container (type character) at 0/0", { type: "character", system: { attributes: { hp: { value: 0, max: 0 } } } }, false],
];

test("0.4.0 twin table: isDeadActor (dropbin-core) and corpses.isDead agree, case by case", async () => {
  const { isDeadActor } = await import("../dropbin-core.mjs");
  for (const [label, actor, want] of DEAD_CASES) {
    assert.strictEqual(isDeadActor(actor), want, `isDeadActor: ${label}`);
    assert.strictEqual(corpses.isDead(actor), want, `corpses.isDead: ${label}`);
  }
});

const MOVEMENT = new URL("../../pentaryn-movement/movement-core.mjs", import.meta.url);
test("DEAD2: dropbin's and movement's isDeadActor give the same answers", { skip: !existsSync(MOVEMENT) }, async () => {
  const { isDeadActor: ours } = await import("../dead-core.mjs");
  const { isDeadActor: theirs } = await import(MOVEMENT);
  for (const [label, actor] of DEAD_CASES) assert.strictEqual(ours(actor), theirs(actor), label);
  for (const type of ["npc", "character", "vehicle", "group", undefined])
    for (const statuses of [undefined, [], ["dead"], ["defeated"], ["unconscious"]])
      for (const important of [undefined, false, true])
        for (const value of [undefined, null, NaN, -3, 0, 1])
          for (const max of [undefined, null, 0, 7])
            for (const defeated of [undefined, null, "dead", "defeated"]) {
              const actor = { type, statuses: statuses && new Set(statuses), system: { traits: { important }, attributes: { hp: { value, max } } } };
              assert.strictEqual(ours(actor, defeated), theirs(actor, defeated), JSON.stringify({ type, statuses, important, value, max, defeated }));
            }
});

// 0.4.1 deadmark: needsDeadMark is isDeadActor's hp half (the Dead status is what it writes, so a
// carrier is never marked again). Same table, in combat with Auto-Apply Downed on.
test("0.4.1 twin check: needsDeadMark agrees with isDeadActor on the hp half of the table; never on a Dead carrier", async () => {
  const { isDeadActor, needsDeadMark } = await import("../dropbin-core.mjs");
  for (const [label, actor] of DEAD_CASES) {
    const carries = !!actor?.statuses?.has?.("dead");
    const want = carries ? false : isDeadActor(actor);
    assert.strictEqual(needsDeadMark(actor, { autoApply: "npcs", inCombat: true }), want, `needsDeadMark: ${label}`);
  }
});

test("0.4.1: a Dead that lands while the corpse's own add is in flight is promoted, not a failed corpse", async () => {
  const tok = goblin(null);
  const theirs = { id: "dnd5edead0000000", statuses: new Set(["dead"]), flags: { dnd5e: { autoDowned: true } } };
  const promoted = [];
  createImpl = async () => {
    tok.actor.effects.push(theirs);
    tok.actor.statuses.add("dead");
    throw new Error("The _id [dnd5edead0000000] already exists within the ActiveEffect collection");
  };
  tok.actor.updateEmbeddedDocuments = async (type, updates) => { promoted.push(...updates); return updates; };
  const warn = mock.method(console, "warn", () => {});
  const debug = mock.method(console, "debug", () => {});
  try {
    await corpses.toCorpse(tok);
    assert.equal(warn.mock.callCount(), 0, "no corpse failure");
  } finally {
    createImpl = null;
    warn.mock.restore();
    debug.mock.restore();
  }
  assert.equal(tok.flags[MOD]?.corpse, true);
  assert.deepEqual(promoted, [{ _id: "dnd5edead0000000", "flags.core.overlay": true }], "theirs becomes the overlay");
});

test("0.4.0: isDeadActor reads the configured defeated status id", async () => {
  const { isDeadActor } = await import("../dropbin-core.mjs");
  const a = { type: "character", statuses: new Set(["defeated"]), system: { attributes: { hp: { value: 5, max: 9 } } } };
  assert.equal(isDeadActor(a), false, "the default id is dead");
  assert.equal(isDeadActor(a, "defeated"), true);
  assert.equal(isDeadActor(a, null), false, "null falls back to dead");
});

test("0.4.0 [declared]: an Important NPC at 0 HP is dying, not a loot pile; with Dead it is a corpse", async () => {
  const tok = goblin(null);
  tok.actor.name = "Captain Vel";
  tok.actor.system.traits = { important: true };
  const piles = () => F.calls.filter(c => c.op === "turnTokensIntoItemPiles").length;
  const before = piles();
  await corpses.sync(tok.actor);
  assert.equal(piles(), before, "no Item Piles call for a dying Important NPC");
  assert.equal(tok.flags[MOD]?.corpse, undefined, "not our corpse");
  assert.equal(tok.actor.statuses.has("dead"), false, "dropbin adds no Dead to a dying NPC");
  assert.equal(game.pentaryn.dropbin.inspect(tok).dead, false, "inspect agrees");
  // three failed death saves: dnd5e's Auto-Apply Downed writes Dead; now it is a body
  tok.actor.statuses.add("dead");
  await corpses.sync(tok.actor);
  assert.equal(piles(), before + 1);
  assert.equal(tok.flags[MOD]?.corpse, true, "a corpse once Dead");
  // healed: Dead off and above 0, the revival is unchanged
  tok.actor.statuses.delete("dead");
  tok.actor.system.attributes.hp.value = 5;
  await corpses.sync(tok.actor);
  assert.equal(tok.flags[MOD]?.corpse, undefined, "revived");
});

test("0.4.0: unticking Important on a 0-HP NPC makes it dead by the rule, and the updateActor hook corpses it", async () => {
  const tok = goblin(null);
  tok.actor.system.traits = { important: true };
  await corpses.sync(tok.actor);
  assert.equal(tok.flags[MOD]?.corpse, undefined);
  // the GM unticks Important: no hp change, only the trait (as Foundry's updateActor diff carries it)
  tok.actor.system.traits.important = false;
  Hooks.callAll("updateActor", tok.actor, { system: { traits: { important: false } } }, {}, game.user.id);
  mock.timers.tick(200);
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.equal(tok.flags[MOD]?.corpse, true, "the hook queued the sync; no hp change needed");
  assert.equal(tok.actor.statuses.has("dead"), true, "Dead as the overlay, as for any corpse");
});

// GPU play-test 2026-12-13: healing a corpse whose Dead came from dnd5e's Auto-Apply Downed threw
// "ActiveEffect dnd5edead0000000 does not exist" — dropbin and dnd5e both deleted it. dnd5e removes
// its own (flags.dnd5e.autoDowned); dropbin clears only a Dead it did not get from dnd5e.
for (const autoDowned of [true, false]) {
  test(`0.4.0: healing a corpse ${autoDowned ? "leaves dnd5e's autoDowned Dead to dnd5e" : "clears a plain Dead itself"}`, async () => {
    const tok = goblin(null);
    await corpses.sync(tok.actor);
    assert.equal(tok.flags[MOD]?.corpse, true);
    const keep = globalThis.dnd5e;
    globalThis.dnd5e = { settings: { autoApplyDowned: "npcs" } };   // on: dnd5e does remove its own
    tok.actor.effects = [{ statuses: new Set(["dead"]), getFlag: (s, k) => (s === "dnd5e" && k === "autoDowned" ? autoDowned : undefined) }];
    const cleared = [];
    const toggle = tok.actor.toggleStatusEffect;
    tok.actor.toggleStatusEffect = async (id, o = {}) => { if (id === "dead" && o.active === false) cleared.push(id); return toggle(id, o); };
    tok.actor.system.attributes.hp.value = 5;
    Hooks.callAll("updateActor", tok.actor, { system: { attributes: { hp: { value: 5 } } } }, {}, game.user.id);
    assert.deepEqual(cleared, autoDowned ? [] : ["dead"]);
    globalThis.dnd5e = keep;
    mock.timers.tick(200);
    for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  });
}

/** Log each Dead taken off `actor` through toggleStatusEffect. */
function clearsOf(actor) {
  const cleared = [], toggle = actor.toggleStatusEffect;
  actor.toggleStatusEffect = async (id, o = {}) => { if (id === "dead" && o.active === false) cleared.push(id); return toggle(id, o); };
  return cleared;
}
/** An hp write from `from` to `to` as Foundry and dnd5e announce it, then its queued sync. */
async function hpWrite(actor, from, to) {
  actor.system.attributes.hp.value = to;
  Hooks.callAll("updateActor", actor, { system: { attributes: { hp: { value: to } } } }, { dnd5e: { hp: { value: from } } }, game.user.id);
  await new Promise(r => setImmediate(r));
  mock.timers.tick(200);
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
}
const gmsDead = () => ({ id: "gmDead0000000001", statuses: new Set(["dead"]), flags: { core: { overlay: true } }, getFlag: () => undefined });

test("DEAD4: damage to a body the GM marked Dead above 0 HP does not revive it; a heal does", async () => {
  const tok = goblin(null);
  tok.actor.system.attributes.hp.value = 12;
  tok.actor.effects.push(gmsDead());
  tok.actor.statuses.add("dead");
  await corpses.sync(tok.actor);
  assert.equal(tok.flags[MOD]?.corpse, true);
  const cleared = clearsOf(tok.actor);
  await hpWrite(tok.actor, 12, 4);
  assert.deepEqual(cleared, []);
  assert.equal(tok.flags[MOD]?.corpse, true, "still a corpse");
  await hpWrite(tok.actor, 4, 20);
  assert.deepEqual(cleared, ["dead"]);
  assert.equal(tok.flags[MOD]?.corpse, undefined, "a creature again");
});

test("DEAD4: an hp edit on the world actor leaves the Dead of its unlinked corpse at 0 HP", async () => {
  const tok = goblin(null);
  tok.actor.effects.push(gmsDead());
  tok.actor.statuses.add("dead");
  await corpses.sync(tok.actor);
  const base = makeActor(F, { id: "actorGobBase0001", name: "Goblin", type: "npc", system: { attributes: { hp: { value: 3, max: 7 } } } });
  base.getDependentTokens = () => [tok];
  const cleared = clearsOf(tok.actor);
  await hpWrite(base, 3, 7);
  assert.deepEqual(cleared, []);
  assert.equal(tok.flags[MOD]?.corpse, true);
});

test("DEAD4: healing a linked actor with two corpse tokens takes its Dead off once and revives both", async () => {
  const toks = linkedNpc(undefined, 2);
  const actor = toks[0].actor;
  actor.effects.push(gmsDead());
  actor.statuses.add("dead");
  await corpses.sync(actor);
  // the delete lands a round trip later, so the hook sees Dead for as long as it runs
  const cleared = [], toggle = actor.toggleStatusEffect;
  actor.toggleStatusEffect = async (id, o) => { cleared.push(id); await null; return toggle(id, o); };
  await hpWrite(actor, 0, 5);
  assert.deepEqual(cleared, ["dead"]);
  assert.deepEqual(toks.map(t => t.flags[MOD]?.corpse), [undefined, undefined]);
});

test("DEAD4: under Auto-Apply Downed 'none' dnd5e removes nothing, so a heal takes dropbin's own Dead off", async () => {
  const tok = goblin(null), keep = globalThis.dnd5e;
  globalThis.dnd5e = { settings: { autoApplyDowned: "none" } };
  try {
    await corpses.sync(tok.actor);
    const cleared = clearsOf(tok.actor);
    await hpWrite(tok.actor, 0, 5);
    assert.deepEqual(cleared, ["dead"]);
    assert.equal(tok.flags[MOD]?.corpse, undefined);
  } finally { globalThis.dnd5e = keep; }
});

/* ── 0.3.0: summons are never corpses (E3); corpse piles filter noLoot items (A2) ──────────────── */

// Review 2026-11-07, finding 3 / E3: the Elemental Spirit at 0 HP became a lootable corpse. Any actor
// dnd5e's summoning stamped (flags.dnd5e.summon) disappears at 0 HP in the 2024 rules, familiars
// included; riders removes the token, dropbin leaves it alone.
test("E3: a dnd5e summon at 0 HP is never turned into a corpse by the hp sync; a plain NPC beside it still is", async () => {
  const spirit = goblin(null);
  spirit.actor.name = "Elemental Spirit";
  spirit.actor.flags.dnd5e = { summon: { level: 4, mod: 5, origin: "Actor.talo000000000001.Item.summonElementa", activity: "act0000000000001", profile: "prof000000000001" } };
  const gob = goblin(null);
  const piles = () => F.calls.filter(c => c.op === "turnTokensIntoItemPiles").length;
  const before = piles();
  await corpses.sync(spirit.actor);
  assert.equal(piles(), before, "no Item Piles call for the summon");
  assert.equal(spirit.flags[MOD]?.corpse, undefined, "not our corpse");
  assert.equal(spirit.actor.statuses.has("dead"), false, "no Dead overlay either: the token is riders' to remove");
  await corpses.sync(gob.actor);
  assert.equal(gob.flags[MOD]?.corpse, true, "the ordinary goblin is still a corpse");
  // the inspect row says why
  const row = game.pentaryn.dropbin.inspect(spirit);
  assert.deepEqual([row.summoned, row.corpse, row.dead], [true, false, true]);
});

test("E3: a Find Familiar copy (pentaryn-creatures' origin-only stamp) is a summon too", async () => {
  const owl = goblin(null);
  owl.actor.flags.dnd5e = { summon: { origin: "Actor.caven00000000001.Item.findFamiliar0001" } };
  await corpses.sync(owl.actor);
  assert.equal(owl.flags[MOD]?.corpse, undefined);
});

// A2: the Dread Blade is a `weapon / martialM` (weight 0, price 0) on a Monster Manual copy, so the
// natural-weapon filter cannot hide it. The GM marks the item noLoot; every corpse pile now carries the
// world's item filters plus a row on that flag as its Item Piles overrideItemFilters, so the item stays
// on the actor and never shows in the loot window (Loot all and the eye's "empty" follow the same filter).
test("A2: toCorpse writes the pile's overrideItemFilters: the world's rows then the noLoot row", async () => {
  const tok = goblin(null);
  const from = F.calls.length;
  await corpses.toCorpse(tok);
  const [call] = F.calls.slice(from).filter(c => c.op === "turnTokensIntoItemPiles");
  assert.deepEqual(call.pileSettings.overrideItemFilters, [
    { path: "type", filters: "background,class,facility,feat,race,spell,subclass" },
    { path: "system.type.value", filters: "natural" },
    { path: "flags.pentaryn-dropbin.noLoot", filters: "true" },
  ]);
  assert.deepEqual([call.pileSettings.type, call.pileSettings.distance, call.pileSettings.deleteWhenEmpty], ["pile", 1, false], "the fixed settings are unchanged");
});

test("A2: without Item Piles' filter list (undefined) the pile still gets the noLoot row alone", async () => {
  const tok = goblin(null);
  const API = F.game.itempiles.API, keep = API.ITEM_FILTERS;
  API.ITEM_FILTERS = undefined;
  const from = F.calls.length;
  try { await corpses.toCorpse(tok); } finally { API.ITEM_FILTERS = keep; }
  const [call] = F.calls.slice(from).filter(c => c.op === "turnTokensIntoItemPiles");
  assert.deepEqual(call.pileSettings.overrideItemFilters, [{ path: "flags.pentaryn-dropbin.noLoot", filters: "true" }]);
});

/* ── 0.4.3 [declared] (PR 9 review, finding 4): the corpse sync waits for dnd5e's or deadmark's Dead ── */

// The corpse sync runs 150 ms after the hp change; on the GM's own kill while viewing the fight dnd5e
// creates its static-id Dead on the same client (after updateBloodied's round trip). Adding ours then
// raced it, and the refused create showed a red error toast. In combat with Auto-Apply Downed on, the
// sync now waits for theirs (deadmark's, 1 s, when dnd5e had no viewer) and adds its own only if none came.
// The wait is wall clock (0.4.4): `clock` is Date.now, and `step(ms)` moves it with the timers.
let clock = 0;
const step = ms => { clock += ms; mock.timers.tick(ms); };
async function inFight(fn) {
  const tok = goblin(null);
  const fight = { id: `combatCorpse${seq}`, getCombatantsByActor: a => (a?.isToken && a.token?.id === tok.id ? [{ tokenId: tok.id, token: tok }] : []) };
  F.game.combats.set(fight.id, fight);
  const keep = globalThis.dnd5e;
  globalThis.dnd5e = { settings: { autoApplyDowned: "npcs" } };
  const now = mock.method(Date, "now", () => clock);
  try { return await fn(tok, () => createsOn(tok.actor).length); } finally {
    now.mock.restore();
    globalThis.dnd5e = keep;
    F.game.combats.delete(fight.id);
  }
}
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };

test("0.4.3: in a fight, the corpse sync adds no Dead of its own while dnd5e's lands; theirs is the overlay", async () => {
  await inFight(async (tok, added) => {
    let done = false;
    const run = corpses.toCorpse(tok).then(() => { done = true; });
    await settle();
    for (let t = 0; t < 300; t += 100) { step(100); await settle(); }
    assert.equal(added(), 0, "no create while dnd5e's is on its way (it would be refused with a red toast)");
    tok.actor.effects.push({ id: "dnd5edead0000000", statuses: new Set(["dead"]), flags: { dnd5e: { autoDowned: true }, core: { overlay: true } } });
    tok.actor.statuses.add("dead");
    step(100);
    await settle();
    await run;
    assert.equal(done, true);
    assert.equal(added(), 0, "dnd5e's Dead is used, ours never created");
    assert.equal(tok.flags[MOD]?.corpse, true);
  });
});

test("0.4.3: in a fight, nobody's Dead after the wait: the corpse sync adds its own, once", async () => {
  await inFight(async (tok, added) => {
    const run = corpses.toCorpse(tok);
    await settle();
    for (let t = 0; t < 1900; t += 100) { step(100); await settle(); }
    assert.equal(added(), 0, "still waiting at 1.9 s");
    for (let t = 0; t < 300; t += 100) { step(100); await settle(); }
    await run;
    assert.equal(added(), 1);
  });
});

test("0.4.3: not in any fight: the corpse sync adds Dead at once (nobody else will)", async () => {
  const tok = goblin(null);
  const keep = globalThis.dnd5e;
  globalThis.dnd5e = { settings: { autoApplyDowned: "npcs" } };
  try {
    await corpses.toCorpse(tok);
    assert.equal(tok.actor.statuses.has("dead"), true);
  } finally { globalThis.dnd5e = keep; }
});

// The corpse's own Dead carries dnd5e's mark: dnd5e removes it on a heal, also with no GM page listening.
test("DEAD3: the corpse sync's own Dead is dnd5e's: static id, autoDowned, overlay", async () => {
  const tok = goblin(null);
  await corpses.sync(tok.actor);
  assert.deepEqual(createsOn(tok.actor), [{ on: tok.actor.id, id: DEAD_ID, flags: { dnd5e: { autoDowned: true }, core: { overlay: true } }, keepId: true }]);
});

/* ── 0.4.4 [declared] (PR 9 review round 2) ──────────────────────────────── */

// Item 3: the wait for dnd5e's or deadmark's Dead is a 2 s wall-clock deadline. A background tab's
// timers are throttled (a 100 ms poll fires after ~1 s), so 0.4.3's 20-poll count waited ~20 s.
test("0.4.4: the wait for someone else's Dead ends on a 2 s wall-clock deadline, also with throttled timers", async () => {
  await inFight(async (tok, added) => {
    const run = corpses.toCorpse(tok);
    await settle();
    // Each 100 ms poll fires only after a full second of wall clock (a throttled background tab).
    for (let i = 0; i < 3; i++) { clock += 900; step(100); await settle(); }
    assert.equal(added(), 1, "gave up after 2 s of wall clock (3 throttled polls), not 20 polls");
    await run;
  });
});

// Item 2: every tab of the active GM account runs the corpse sync. Before its own create each tab
// waits its own random 0-600 ms and re-reads: the second tab finds the first one's Dead and promotes
// it instead of creating a second (refused, red toast).
test("0.4.4: jitter then re-read: another tab's Dead landing during this tab's draw is promoted, not created again", async () => {
  const tok = goblin(null);
  const added = () => createsOn(tok.actor).length;
  const updates = [];
  tok.actor.updateEmbeddedDocuments = async (kind, rows) => { updates.push(...rows); return rows; };
  const keep = Math.random;
  Math.random = () => 0.5;                                     // this tab draws 300 ms
  try {
    const run = corpses.toCorpse(tok);
    await settle();
    mock.timers.tick(200);
    await settle();
    assert.equal(added(), 0, "still in this tab's draw");
    // The other tab (drew less) created Dead meanwhile; it arrives here as a flat icon.
    tok.actor.effects.push({ id: "dnd5edead0000000", statuses: new Set(["dead"]), flags: {} });
    tok.actor.statuses.add("dead");
    mock.timers.tick(100);
    await settle();
    await run;
    assert.equal(added(), 0, "no second create");
    assert.deepEqual(updates, [{ _id: "dnd5edead0000000", "flags.core.overlay": true }], "the other tab's Dead is the overlay");
  } finally { Math.random = keep; }
});

/* ── 0.4.5 [declared] (PR 9 review round 3) ──────────────────────────────── */

// Finding 1: deadAsOverlay created its own Dead after the wait for someone else's and its jitter without
// asking whether the body was still dead. A creature healed (or HUD-revived) during that window kept
// dropbin's Dead: still a pile, turn skipped. Now it adds none, and the queued sync revives it.
test("0.4.5: healed during the wait for someone else's Dead: no Dead added, and the sync revives it", async () => {
  const keep = Math.random;
  Math.random = () => 0;                                       // no jitter: the wait alone
  try {
    await inFight(async (tok, added) => {
      const run = corpses.toCorpse(tok);
      await settle();
      for (let t = 0; t < 1000; t += 100) { step(100); await settle(); }
      tok.actor.system.attributes.hp.value = 5;                // healed mid-wait; nobody's Dead came
      for (let t = 0; t < 1200; t += 100) { step(100); await settle(); }
      await run;
      assert.equal(added(), 0, "no Dead on a living creature");
      assert.equal(tok.actor.statuses.has("dead"), false);
      await corpses.sync(tok.actor);                           // the hp change's queued sync
      assert.equal(tok.flags[MOD]?.corpse, undefined, "a creature again");
    });
  } finally { Math.random = keep; }
});

// The loot review's browser check (2026-12-26): Foundry 14.371 refuses a whole update of a linked token (its delta is
// null) that carries any `delta.` key, ForcedDeletion too, with a validation error in the console and no throw. A
// healed linked NPC lost its pile, but kept our marks and stayed without sight.
test("a linked NPC's revival writes no delta key: Foundry would refuse the whole update", async () => {
  const [tok] = linkedNpc();
  tok.sight.enabled = true;
  const update = tok.update.bind(tok);
  tok.update = async (c, options) => (Object.keys(c).some(k => k === "delta" || k.startsWith("delta.")) ? undefined : update(c, options));
  await corpses.toCorpse(tok);
  assert.equal(tok.flags[MOD].corpse, true);
  assert.equal(tok.sight.enabled, false);
  alive(tok);
  await corpses.fromCorpse(tok);
  assert.equal(tok.flags[MOD]?.corpse ?? null, null, "no longer our corpse");
  assert.equal(tok.sight.enabled, true, "its sight is back");
});
