// 0.9.0 (feedback eapRrg): Sabriel targeted Marwen, Bazgar (each owned by another player) and herself
// and cast Bless from her sheet: only "Concentrating: Bless" appeared, on her. dnd5e applies a card's
// effect only from the tray's Apply, which skips actors the clicker does not own. A one-effect utility
// spell now goes on every creature the card targeted (setting autoApplyTargets), written by the active
// GM's client; with no GM online the caster's client applies only to what it owns.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, advance, flush, lines, out, MODULE, GM_ID, PLAYER_ID } from "./fixtures/world.mjs";
import { root } from "./fixtures/dom.mjs";
import { seams } from "./fixtures/seams.mjs";
import { targetsApplyReason } from "../core.mjs";

const OTHER_ID = "plUser0000000002";
const { F, W } = await boot({
  entry: true, settings: { [`${MODULE}.autoApplyTargets`]: true },
  users: [{ id: PLAYER_ID, name: "Sabriel's player", isGM: false }, { id: OTHER_ID, name: "Marwen's player", isGM: false }],
});
const S = await seams();
const E = S.effects;
const ops = (...names) => F.calls.filter(c => names.includes(c.op));
const reset = () => { F.calls.length = 0; out.length = 0; };

/* ── the pure rule ───────────────────────────────────────────────────── */

test("targetsApplyReason over the card shapes", () => {
  const r = over => {
    const o = { casterUuid: "Actor.sab", targetUuids: ["Actor.mar", "Actor.baz", "Actor.sab"], affectsType: "creature", affectsCount: 3, activityType: "utility", effectCount: 1, ...over };
    return targetsApplyReason({ targetDispositions: (o.targetUuids ?? []).map(() => 1), ...o });
  };
  assert.equal(r({}), "targeted", "Bless: three targets including the caster, count 3");
  assert.equal(r({ targetUuids: ["Actor.mar", "Actor.baz"] }), "targeted", "two others");
  assert.equal(r({ targetUuids: ["Actor.mar", "Actor.mar", null] }), "targeted", "de-duplicated, blanks dropped");
  assert.equal(r({ targetUuids: ["Actor.sab"] }), null, "the caster alone is targeted-self's");
  assert.equal(r({ targetUuids: ["Actor.a", "Actor.b", "Actor.c", "Actor.d"] }), null, "4 targets for a 3-target spell: leftover targets");
  assert.equal(r({ targetUuids: ["Actor.a", "Actor.b", "Actor.c", "Actor.d"], affectsCount: 4 }), "targeted", "upcast one level: the scaled count, 4, allowed");
  assert.equal(r({ targetUuids: ["Actor.a", "Actor.b", "Actor.c", "Actor.d", "Actor.e"], affectsCount: 4, scaling: 1 }), null,
    "review PR 10: the scaled count already holds the upcast; `scaling` is not added again");
  assert.equal(r({ targetUuids: ["Actor.a", "Actor.b", "Actor.c", "Actor.d"], affectsCount: null }), "targeted", "no numeric count: no cap");
  assert.equal(r({ targetUuids: ["Actor.a", "Actor.b", "Actor.c", "Actor.d"], affectsCount: "" }), "targeted");
  assert.equal(r({ targetUuids: ["Actor.a", "Actor.b", "Actor.c", "Actor.d"], affectsCount: "3" }), null, "a numeric string counts");
  assert.equal(r({ effectCount: 2 }), null, "several effects are a choice (Guidance)");
  assert.equal(r({ effectCount: 0 }), null);
  for (const type of ["save", "attack", "enchant", null]) assert.equal(r({ activityType: type }), null, String(type));
  assert.equal(r({ activityType: "heal" }), "targeted", "[declared] 0.10.0 Bi4L9A: a heal activity's one level-matching effect (Aid)");
  for (const identifier of ["hex", "hunters-mark", "power-word-stun", "blindness-deafness"]) assert.equal(r({ identifier }), null, identifier);
  assert.equal(r({ identifier: "bless" }), "targeted");
  for (const type of ["self", "space", "enemy", null, undefined, ""]) assert.equal(r({ affectsType: type }), null, String(type));
  for (const type of ["creature", "ally", "willing", "any"]) assert.equal(r({ affectsType: type }), "targeted", String(type));
  assert.equal(r({ rangeUnits: "self" }), null, "a Self-range activity is its user's");
  for (const units of ["touch", "ft", null]) assert.equal(r({ rangeUnits: units }), "targeted", String(units));
  assert.equal(r({ affectsType: null, affectsCount: null, rangeUnits: "self", targetUuids: ["Actor.enemy"] }), null, "review PR 10: a potion with a stale enemy target");
  assert.equal(r({ targetUuids: [] }), null, "no targets");
  assert.equal(r({ casterUuid: null }), null);
  assert.equal(targetsApplyReason(), null);
});

test("round 2 (0.9.3): every target must be the caster or exactly on its side; neutral, secret and unknown refuse", () => {
  const r = over => targetsApplyReason({ casterUuid: "Actor.sab", targetUuids: ["Actor.gob"], affectsType: "willing", affectsCount: 1, activityType: "utility", effectCount: 1, rangeUnits: "touch", targetDispositions: [1], ...over });
  assert.equal(r({}), "targeted", "a friendly target, an unknown caster counts as friendly");
  assert.equal(r({ targetDispositions: [] }), null, "no dispositions known: refused (they must line up with the targets)");
  assert.equal(r({ casterDisposition: 1, targetDispositions: [-1] }), null, "Mage Armor at a stale goblin");
  assert.equal(r({ casterDisposition: null, targetDispositions: [-1] }), null);
  assert.equal(r({ targetUuids: ["Actor.a", "Actor.b"], affectsCount: 3, casterDisposition: 1, targetDispositions: [1, -1] }), null, "one hostile among allies");
  assert.equal(r({ casterDisposition: 1, targetDispositions: [0] }), null, "a neutral target is not on your side");
  assert.equal(r({ casterDisposition: 1, targetDispositions: [-2] }), null, "a secret target");
  assert.equal(r({ casterDisposition: 1, targetDispositions: [null] }), null, "an unknown target disposition");
  assert.equal(r({ affectsCount: "", casterDisposition: 1, targetDispositions: [0] }), null, "a blank count does not let a neutral in");
  assert.equal(r({ affectsCount: null, targetUuids: ["Actor.a", "Actor.b", "Actor.c"], casterDisposition: 1, targetDispositions: [1, 1, 0] }), null, "no cap, one neutral");
  assert.equal(r({ casterDisposition: -1, targetDispositions: [1] }), null, "a hostile caster buffing a PC");
  assert.equal(r({ casterDisposition: -1, targetDispositions: [-1] }), "targeted", "a hostile caster buffing its own side");
  assert.equal(r({ casterDisposition: 0, targetDispositions: [0] }), "targeted", "a neutral NPC caster buffing a neutral: its own side");
  assert.equal(r({ casterDisposition: 0, targetDispositions: [1] }), null, "a neutral caster buffing a friendly");
  assert.equal(r({ targetUuids: ["Actor.mar", "Actor.sab"], affectsCount: 3, casterDisposition: 1, targetDispositions: [1, null] }), "targeted", "the caster itself needs no disposition");
  assert.equal(r({ targetUuids: ["Actor.mar", "Actor.sab"], affectsCount: 3, casterDisposition: -1, targetDispositions: [-1, 1] }), "targeted", "the caster itself, whatever its prototype says");
});

/* ── the world ───────────────────────────────────────────────────────── */

const scene = W.scene({ id: "BlessScene000001" });
const actor = (id, name, owner, disposition = 1) => {
  const a = W.actor({ id, name, type: "character", ownership: { default: 0, [owner]: 3 }, prototypeToken: { disposition } });
  W.register(a.uuid, a);
  return a;
};
const sabriel = actor("actSabriel000001", "Sabriel Vane", PLAYER_ID);
const marwen = actor("actMarwen0000001", "Marwen", OTHER_ID);
const bazgar = actor("actBazgar0000001", "Bazgar", OTHER_ID);
const talo = actor("actTalo000000001", "Talo", OTHER_ID);
const extra = [actor("actExtraA0000001", "Goblin A", GM_ID, -1), actor("actExtraB0000001", "Goblin B", GM_ID, -1)];
const bless = W.item({ id: "itemBless0000001", name: "Bless", system: { identifier: "bless" } }, sabriel);
const fx = (item, id, name) => {
  const e = W.effect(null, { id, name, type: "base" });
  Object.defineProperty(e, "parent", { value: item });
  W.register(e.uuid, e);
  return e;
};
const blessFx = fx(bless, "effBless00000001", "Bless");
const otherFx = fx(bless, "effBlessOther001", "Bless (other)");
const tg = (a, name) => ({ actor: a.uuid, name });
const BLESS_TARGETS = [tg(marwen, "Marwen Ashcroft"), tg(bazgar, "Bazgar of the Dakmar'nak"), tg(sabriel, "Sabriel")];

/**
 * A usage card. `count` is the affects count; "2 + @item.level" is evaluated as dnd5e prepares it:
 * the plain activity at the spell's base level 1, the scaled one (getAssociatedActivity({ scaled: true }))
 * at 1 + scaling, as dnd5e's scaledClone raises @item.level.
 */
function card({ targets = BLESS_TARGETS, effects = [blessFx], type = "utility", affects = "creature", count = 3, scaling = 0, range = "ft", timestamp = Date.now(), flags = {}, speaker = {} } = {}) {
  const at = level => ({ type, target: { affects: { type: affects, count: count === "2 + @item.level" ? 2 + level : count } }, range: { units: range } });
  const m = W.message({
    type: "usage", author: PLAYER_ID, timestamp, flags, speaker: { alias: "Sabriel", ...speaker },
    system: { effects: effects.map(e => e.uuid), targets, scaling, activity: { type }, getEffects: async () => [...effects] },
    actor: sabriel, item: bless, activity: at(1),
  });
  m.getAssociatedActivity = ({ scaled = false } = {}) => at(1 + (scaled ? scaling : 0));
  return m;
}
const clearCopies = () => { for (const a of [sabriel, marwen, bazgar, talo, ...extra]) for (const e of a.effects.contents) a.effects.delete(e.id); };
const blessed = a => a.effects.some(e => e._stats?.duplicateSource === blessFx.uuid);
/** selfApply through the GM's claim (its settle delay runs on the mocked clock). */
async function applied(m, opts) {
  const p = E.selfApply(m, opts);
  await advance(800);
  return p;
}
const TRAY = `<div class="chat-card">c</div><effect-application><ul></ul></effect-application>`;

/* ── the GM applies to everyone ──────────────────────────────────────── */

test("eapRrg: the active GM puts Bless on Marwen, Bazgar and Sabriel; the card records all three", async () => {
  clearCopies();
  reset();
  const m = card();
  F.fire("createChatMessage", m, {}, PLAYER_ID);
  await advance(800);
  await flush(8);
  assert.deepEqual(ops("_prepareEffectData").map(c => c.actor), [marwen.uuid, bazgar.uuid, sabriel.uuid], "dnd5e's tray data for each (dependentOn, origin)");
  assert.deepEqual([blessed(marwen), blessed(bazgar), blessed(sabriel)], [true, true, true]);
  const flag = m.flags[MODULE].effectsApplied;
  assert.deepEqual(flag, {
    auto: true, reason: "targeted", actor: sabriel.uuid, actors: [marwen.uuid, bazgar.uuid, sabriel.uuid],
    actorName: "Marwen Ashcroft, Bazgar of the Dakmar'nak, Sabriel", names: ["Bless"], ids: [blessFx.id],
  });
  assert.deepEqual(await E.pendingFor(m), [], "nothing waiting");
});

test("selfApply returns the actors; called twice it applies once", async () => {
  clearCopies();
  reset();
  const m = card();
  const r = await applied(m);
  assert.deepEqual(r, { reason: "targeted", actor: sabriel.uuid, actors: [marwen.uuid, bazgar.uuid, sabriel.uuid], effects: [blessFx.id] });
  assert.equal(await applied(m), null, "recorded: skipped");
  assert.equal(ops("_prepareEffectData").length, 3);
});

test("the caster among the targets twice, and a target whose actor is gone: each creature once", async () => {
  clearCopies();
  reset();
  const m = card({ targets: [tg(marwen, "Marwen Ashcroft"), tg(sabriel, "Sabriel"), tg(sabriel, "Sabriel"), { actor: "Actor.gone00000000001", name: "Gone" }] });
  const r = await applied(m);
  assert.deepEqual(r.actors, [marwen.uuid, sabriel.uuid]);
  assert.equal(m.flags[MODULE].effectsApplied.actorName, "Marwen Ashcroft, Sabriel");
});

test("one actor failing is warned; the others still get Bless and the tray stays lit", async () => {
  clearCopies();
  reset();
  const Base = F.elements.get("effect-application");
  F.elements.set("effect-application", class extends Base {
    async _prepareEffectData(e, a) {
      if (a === marwen) throw new Error("refused");
      return super._prepareEffectData(e, a);
    }
  });
  try {
    const m = card();
    const r = await applied(m);
    assert.deepEqual(r.actors, [bazgar.uuid, sabriel.uuid]);
    assert.deepEqual([blessed(marwen), blessed(bazgar), blessed(sabriel)], [false, true, true]);
    assert.deepEqual(lines(), [`warn: ${MODULE} | self-apply Bless → Marwen`]);
    assert.equal(m.flags[MODULE].effectsApplied.actorName, "Bazgar of the Dakmar'nak, Sabriel");
    assert.deepEqual(m.flags[MODULE].effectsApplied.ids, [], "not recorded as applied: Marwen still waits");
    assert.deepEqual(await E.pendingFor(m), [blessFx.id]);
  } finally { F.elements.set("effect-application", Base); }
});

test("too many targets for the slot, several effects, a save: nothing applied, the tray keeps them", async () => {
  clearCopies();
  reset();
  assert.equal(await applied(card({ targets: [...BLESS_TARGETS, ...extra.map(a => tg(a, a.name))] })), null, "5 targets at level 1");
  assert.equal(await applied(card({ effects: [blessFx, otherFx] })), null, "Guidance-like");
  assert.equal(await applied(card({ type: "save" })), null, "Bane");
  assert.equal(await applied(card({ type: "attack" })), null);
  assert.deepEqual(ops("_prepareEffectData"), []);
  const up = await applied(card({ targets: [...BLESS_TARGETS, tg(talo, "Talo")], count: "2 + @item.level", scaling: 1 }));
  assert.equal(up.actors.length, 4, "upcast at level 2: four targets");
});

test("review PR 10: Bless (2 + @item.level) at level 2, four allies and a stale fifth target: cap 4, nothing applied", async () => {
  clearCopies();
  reset();
  // A fifth creature with no known disposition (since 0.9.3 the side rule refuses it too; the cap answers first).
  const stranger = W.actor({ id: "actStranger00001", name: "Stranger", type: "npc", ownership: { default: 0 } });
  W.register(stranger.uuid, stranger);
  const m = card({ targets: [...BLESS_TARGETS, tg(talo, "Talo"), tg(stranger, "Stranger")], count: "2 + @item.level", scaling: 1 });
  assert.equal(await E.applyReason(m), null, "the scaled count (4) is the cap, the upcast is not added twice");
  assert.equal(await applied(m), null);
  assert.deepEqual(ops("_prepareEffectData"), []);
  assert.equal(blessed(stranger), false);
  assert.deepEqual(await E.pendingFor(m), [blessFx.id], "the tray keeps it");
});

test("review PR 10: Mage Armor with a goblin still targeted from the last fight: nothing applied, the tray lit; allies still get it", async () => {
  clearCopies();
  reset();
  const goblin = tg(extra[0], "Goblin A");
  const mageArmor = card({ targets: [goblin], affects: "willing", count: 1, range: "touch" });
  F.fire("createChatMessage", mageArmor, {}, PLAYER_ID);
  await advance(800);
  await flush(8);
  assert.equal(await E.applyReason(mageArmor), null);
  assert.equal(mageArmor.flags[MODULE]?.effectsApplied, undefined);
  assert.deepEqual(ops("_prepareEffectData"), [], "the goblin gets nothing");
  assert.deepEqual(await E.pendingFor(mageArmor), [blessFx.id]);
  const host = root(TRAY);
  F.fire("dnd5e.renderChatMessage", mageArmor, host);
  await flush(8);
  assert.equal(host.querySelector("effect-application").className, "pentaryn-aoe-unapplied", "the tray lights at once");
  assert.equal(await applied(card({ targets: [...BLESS_TARGETS.slice(0, 2), goblin] })), null, "one hostile among Bless's allies");
  const ok = await applied(card({ targets: [tg(marwen, "Marwen Ashcroft")], affects: "willing", count: 1, range: "touch" }));
  assert.deepEqual(ok.actors, [marwen.uuid], "a friendly target still gets it");
});

test("review PR 10: the caster's side comes from the speaker's token; a hostile caster buffs its own side, not a PC", async () => {
  clearCopies();
  reset();
  const sc = W.scene({ id: "DispScene0000001", tokens: [
    { id: "tokCaster0000001", name: "Cult Fanatic", actorId: sabriel.id, disposition: -1 },
    { id: "tokGoblin0000001", name: "Goblin A", actorId: extra[0].id, disposition: -1 },
  ] });
  const speaker = { scene: sc.id, token: "tokCaster0000001" };
  assert.equal(await applied(card({ targets: [tg(marwen, "Marwen Ashcroft")], speaker })), null, "a PC is the hostile caster's enemy");
  const own = await applied(card({ targets: [{ actor: extra[0].uuid, token: sc.tokens.get("tokGoblin0000001").uuid, name: "Goblin A" }], speaker }));
  assert.deepEqual(own.actors, [extra[0].uuid], "its own side gets it");
});

test("review PR 10: a target with no recorded or token name is \"a creature\" on the public line, never the actor's name", async () => {
  clearCopies();
  reset();
  const m = card({ targets: [{ actor: marwen.uuid }, tg(bazgar, "Bazgar")] });
  const r = await applied(m);
  assert.deepEqual(r.actors, [marwen.uuid, bazgar.uuid]);
  assert.equal(m.flags[MODULE].effectsApplied.actorName, "a creature, Bazgar");
});

test("autoApplyTargets off: only the self reasons fire", async () => {
  clearCopies();
  reset();
  await game.settings.set(MODULE, "autoApplyTargets", false);
  try {
    assert.equal(await applied(card()), null);
    const self = await applied(card({ targets: [tg(sabriel, "Sabriel")] }));
    assert.deepEqual(self, { reason: "targeted-self", actor: sabriel.uuid, effects: [blessFx.id] }, "no actors key on a self reason");
    assert.deepEqual(ops("_prepareEffectData").map(c => c.actor), [sabriel.uuid]);
    reset();
    F.fire("createChatMessage", card(), {}, PLAYER_ID);
    await advance(800);
    assert.deepEqual(ops("_prepareEffectData"), []);
  } finally { await game.settings.set(MODULE, "autoApplyTargets", true); }
});

test("autoApplySelf off and autoApplyTargets on: the createChatMessage gate still runs the targeted apply", async () => {
  clearCopies();
  reset();
  await game.settings.set(MODULE, "autoApplySelf", false);
  try {
    const m = card();
    F.fire("createChatMessage", m, {}, PLAYER_ID);
    await advance(800);
    await flush(8);
    assert.equal(m.flags[MODULE]?.effectsApplied?.reason, "targeted");
    assert.equal(await applied(card({ targets: [tg(sabriel, "Sabriel")] })), null, "but not the self reason");
  } finally { await game.settings.set(MODULE, "autoApplySelf", true); }
});

test("review PR 10: a stale enemy target and a one-effect, no-affects-type, Self-range potion: the enemy gets nothing", async () => {
  clearCopies();
  reset();
  const goblin = tg(extra[0], "Goblin A");
  for (const range of ["self", "touch", "ft"]) {
    const m = card({ targets: [goblin], affects: null, count: null, range });
    F.fire("createChatMessage", m, {}, PLAYER_ID);
    await advance(800);
    await flush(8);
    assert.equal(await E.applyReason(m), null, range);
    assert.equal(m.flags[MODULE]?.effectsApplied, undefined, range);
  }
  const both = card({ targets: [goblin, tg(extra[1], "Goblin B")], affects: null, count: null, range: "self" });
  assert.equal(await applied(both), null, "every leftover target: still nothing");
  const selfCreature = card({ targets: [goblin], affects: "creature", count: 1, range: "self" });
  assert.equal(await applied(selfCreature), null, "Self range with an affects type: still the user's");
  assert.deepEqual(ops("_prepareEffectData"), [], "no write anywhere");
  assert.equal(blessed(extra[0]) || blessed(extra[1]), false);
});

test("round 2 (0.9.3): a neutral creature among Bless's allies, with or without a count: nothing applied, the tray keeps it", async () => {
  clearCopies();
  reset();
  const villager = W.actor({ id: "actVillager00001", name: "Villager", type: "npc", ownership: { default: 0 }, prototypeToken: { disposition: 0 } });
  W.register(villager.uuid, villager);
  for (const count of [3, "", null]) {
    const m = card({ targets: [tg(marwen, "Marwen Ashcroft"), tg(villager, "Villager")], count });
    assert.equal(await applied(m), null, `count ${JSON.stringify(count)}`);
  }
  assert.deepEqual(ops("_prepareEffectData"), [], "no write");
  assert.equal(blessed(villager) || blessed(marwen), false);
});

test("round 2 (0.9.3): the caster's own token on the target's scene beats its prototype, with no speaker token", async () => {
  clearCopies();
  reset();
  const sc = W.scene({ id: "DispScene0000002", tokens: [
    { id: "tokSabHostile001", name: "Sabriel (charmed)", actorId: sabriel.id, actorLink: true, disposition: -1 },
    { id: "tokMarwen0000002", name: "Marwen Ashcroft", actorId: marwen.id, actorLink: true, disposition: 1 },
  ] });
  const target = { actor: marwen.uuid, token: sc.tokens.get("tokMarwen0000002").uuid, name: "Marwen Ashcroft" };
  assert.equal(await applied(card({ targets: [target] })), null, "the caster's token on that scene is hostile: Marwen is not its side");
  assert.deepEqual(ops("_prepareEffectData"), []);
});

test("round 2 (0.9.3): a player-owned caster with no token on the scene is FRIENDLY before its prototype", async () => {
  clearCopies();
  reset();
  const pc = W.actor({ id: "actPcHostProto01", name: "Odd Prototype", type: "character", hasPlayerOwner: true, ownership: { default: 0, [PLAYER_ID]: 3 }, prototypeToken: { disposition: -1 } });
  W.register(pc.uuid, pc);
  const m = card({ targets: [tg(marwen, "Marwen Ashcroft")] });
  m.getAssociatedActor = () => pc;
  const r = await applied(m);
  assert.deepEqual(r?.actors, [marwen.uuid], "a PC buffs its party even with a hostile prototype token");
});

test("round 2 (0.9.3, perf): a save card or a several-effect card never builds the scaled activity", async () => {
  for (const m of [card({ type: "save" }), card({ effects: [blessFx, otherFx] })]) {
    const asked = [];
    const base = m.getAssociatedActivity;
    m.getAssociatedActivity = (o = {}) => { asked.push(!!o.scaled); return base(o); };
    assert.equal(await E.applyReason(m, null, { self: false, targets: true }), null);
    assert.equal(asked.includes(true), false);
  }
});

/* ── no GM online ────────────────────────────────────────────────────── */

test("no GM online: the caster's client applies only to Sabriel; Marwen and Bazgar keep the tray lit", async () => {
  clearCopies();
  reset();
  game.users.get(GM_ID).active = false;
  F.become({ userId: PLAYER_ID });
  try {
    assert.equal(E.isApplier(PLAYER_ID), true);
    const m = card();
    m.ownership = { default: 0, [PLAYER_ID]: 3 };   // core: the author may update their own message
    F.fire("createChatMessage", m, {}, PLAYER_ID);
    await advance(800);
    await flush(8);
    assert.deepEqual(ops("_prepareEffectData").map(c => c.actor), [sabriel.uuid], "only what this client owns");
    assert.deepEqual(lines().filter(l => l.startsWith("warn") || l.startsWith("error")), [], "never throws for the rest");
    const flag = m.flags[MODULE].effectsApplied;
    assert.deepEqual([flag.auto, flag.actors, flag.actorName, flag.ids], [true, [sabriel.uuid], "Sabriel", []]);
    assert.deepEqual(await E.pendingFor(m), [blessFx.id], "still pending for Marwen and Bazgar");
    const none = card({ targets: [tg(marwen, "Marwen Ashcroft"), tg(bazgar, "Bazgar")] });
    assert.equal(await applied(none), null, "nothing owned: nothing applied");
  } finally {
    F.become({ userId: GM_ID });
    game.users.get(GM_ID).active = true;
  }
});

/* ── the card ────────────────────────────────────────────────────────── */

test("the card names everyone it went on", () => {
  const m = card({ flags: { [MODULE]: { effectsApplied: { auto: true, reason: "targeted", actorName: "Marwen Ashcroft, Bazgar of the Dakmar'nak, Sabriel", names: ["Bless"] } } } });
  const host = root(TRAY);
  F.fire("dnd5e.renderChatMessage", m, host);
  const line = host.querySelector(".pentaryn-aoe-applied");
  // The apostrophe is escaped (foundry.utils.escapeHTML); the rest reads as the design's card line.
  assert.match(line.innerHTML, /Applied to Marwen Ashcroft, Bazgar of the Dakmar(&#x27;|&#39;|')nak, Sabriel: Bless$/);
});

test("a fresh three-target Bless card does not flash as unapplied (autoSoon); five targets light up at once", async () => {
  clearCopies();
  const fresh = card();
  const host = root(TRAY);
  F.fire("dnd5e.renderChatMessage", fresh, host);
  await flush(8);
  const tray = host.querySelector("effect-application");
  assert.equal(tray.className, "", "the GM's write is due");
  assert.ok(await E.applyReason(fresh), "applyReason answers for it");
  const five = card({ targets: [...BLESS_TARGETS, ...extra.map(a => tg(a, a.name))] });
  const h5 = root(TRAY);
  F.fire("dnd5e.renderChatMessage", five, h5);
  await flush(8);
  assert.equal(h5.querySelector("effect-application").className, "pentaryn-aoe-unapplied");
  assert.equal(await E.applyReason(five), null);
  await advance(16000);   // let the grace re-check of the first card run out before the next file
});
