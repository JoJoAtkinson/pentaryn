// [declared] 0.10.0 (feedback I2i1Ba, RZN3MH, Bi4L9A; plan context/plans/aoe-buff-picker-2026-12.md).
// Bless cast with nothing targeted gave no prompt and went on nobody; Aid's max-HP bonus never
// landed. Now: a one-effect utility or heal buff cast at nobody opens "Who gets it?" on the caster's
// client (allies on the caster's scene, up to the scaled target count); the pick becomes the user's
// and the card's targets, and the applier (the active GM) puts the effect on them through the same
// Part D auto-apply. Aid's automatic healing roll waits for the pick. Aid at two levels keeps the
// stronger effect only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, advance, flush, MODULE, GM_ID, PLAYER_ID } from "./fixtures/world.mjs";
import { seams } from "./fixtures/seams.mjs";
import { buffPromptReason, pickLimit, strongerSpellVariant, levelLadderKey, BUFF_EXCLUDED } from "../core.mjs";

const OTHER_ID = "plUser0000000002";
const { F, W } = await boot({
  entry: true, settings: { [`${MODULE}.autoApplyTargets`]: true },
  users: [{ id: PLAYER_ID, name: "Sabriel's player", isGM: false }, { id: OTHER_ID, name: "Marwen's player", isGM: false }],
});
const S = await seams();
const ops = (...names) => F.calls.filter(c => names.includes(c.op));

/* ── the pure rules ──────────────────────────────────────────────────── */

test("buffPromptReason: a one-effect utility or heal buff for others, cast at nobody, asks", () => {
  const r = over => buffPromptReason({ activityType: "utility", affectsType: "creature", rangeUnits: "ft", templateType: null, effectCount: 1, identifier: "bless", targetCount: 0, ...over });
  assert.equal(r({}), "prompt", "Bless at nobody");
  assert.equal(r({ activityType: "heal", identifier: "aid" }), "prompt", "Aid (a heal activity)");
  for (const type of ["creature", "ally", "willing", "any"]) assert.equal(r({ affectsType: type }), "prompt", type);
  for (const type of ["self", "enemy", "space", null, ""]) assert.equal(r({ affectsType: type }), null, String(type));
  for (const type of ["save", "attack", "enchant", "damage", null]) assert.equal(r({ activityType: type }), null, String(type));
  assert.equal(r({ targetCount: 1 }), null, "something is targeted: today's rules");
  assert.equal(r({ effectCount: 0 }), null, "no effect");
  assert.equal(r({ effectCount: 2 }), null, "several effects are a choice (phase 1 leaves them)");
  assert.equal(r({ rangeUnits: "self" }), null, "Self range");
  assert.equal(r({ templateType: "sphere" }), null, "an area spell");
  for (const id of BUFF_EXCLUDED) assert.equal(r({ identifier: id }), null, id);
  assert.deepEqual([...BUFF_EXCLUDED].sort(), ["blindness-deafness", "hex", "hunters-mark", "power-word-stun"]);
  assert.equal(r({ affectsType: "willing", rangeUnits: "touch" }), "prompt", "a touch spell asks too");
  assert.equal(buffPromptReason(), null);
});

test("pickLimit: a positive count, else no limit", () => {
  assert.deepEqual([3, "4", 1.7, 0, -1, "", null, undefined, "x"].map(pickLimit), [3, 4, 1, null, null, null, null, null, null]);
});

test("strongerSpellVariant: Aid at another level keeps the higher bonus; only plain adds to the same keys compare", () => {
  const add = v => [{ key: "system.attributes.hp.tempmax", type: "add", value: String(v) }];
  const lv = (n, extra = {}) => ({ id: `e${n}`, name: `Aid: Level ${n} Max HP Bonus`, spell: "aid", changes: add(5 * (n - 1)), ...extra });
  const inc = n => ({ name: `Aid: Level ${n} Max HP Bonus`, spell: "aid", changes: add(5 * (n - 1)) });
  assert.deepEqual(strongerSpellVariant(inc(3), [lv(2)]), { replace: ["e2"], refuse: false }, "level 3 over level 2: replace");
  assert.deepEqual(strongerSpellVariant(inc(2), [lv(3)]), { replace: [], refuse: true }, "level 2 over level 3: refused");
  assert.deepEqual(strongerSpellVariant(inc(3), [lv(4, { changes: add(10) })]), { replace: ["e4"], refuse: false }, "equal: the newer wins");
  assert.deepEqual(strongerSpellVariant(inc(3), [lv(2, { name: "Aid: Level 2 (other)" })]), { replace: [], refuse: false }, "not the same ladder");
  assert.deepEqual(strongerSpellVariant(inc(3), [lv(2, { disabled: true })]), { replace: [], refuse: false }, "a disabled one is ignored");
  assert.deepEqual(strongerSpellVariant(inc(3), [lv(2, { spell: "heroism" })]), { replace: [], refuse: false }, "another spell");
  assert.deepEqual(strongerSpellVariant(inc(3), [lv(3)]), { replace: [], refuse: false }, "the same name is sameSpellEffect's");
  assert.deepEqual(strongerSpellVariant(inc(3), [lv(2, { changes: [{ key: "system.attributes.hp.max", type: "add", value: "5" }] })]), { replace: [], refuse: false }, "other keys");
  assert.deepEqual(strongerSpellVariant(inc(3), [lv(2, { changes: [{ key: "system.attributes.hp.tempmax", type: "override", value: "5" }] })]), { replace: [], refuse: false }, "an override");
  assert.deepEqual(strongerSpellVariant({ ...inc(3), changes: [{ key: "system.attributes.hp.tempmax", type: "add", value: "5 * (@item.level - 1)" }] }, [lv(2)]), { replace: [], refuse: false }, "a formula");
  assert.deepEqual(strongerSpellVariant(inc(3), [lv(2, { changes: [{ key: "system.attributes.hp.tempmax", mode: 2, value: 5 }] })]), { replace: ["e2"], refuse: false }, "the numeric ADD mode");
  assert.deepEqual(strongerSpellVariant({ ...inc(3), spell: null }, [lv(2)]), { replace: [], refuse: false });
  assert.deepEqual(strongerSpellVariant(), { replace: [], refuse: false });
});

/* ── the world ───────────────────────────────────────────────────────── */

const scene = W.scene({ id: "PickScene0000001" });
F.canvas.scene = scene;
const targetsSet = [];
F.canvas.tokens.setTargets = (ids, opts) => { targetsSet.push({ ids: [...ids], mode: opts?.mode }); };
const actor = (id, name, owner, extra = {}) => W.actor({ id, name, type: "character", hasPlayerOwner: true, ownership: { default: 0, [owner]: 3 }, ...extra });
const sabriel = actor("actSabrielPick01", "Sabriel Vane", PLAYER_ID);
const marwen = actor("actMarwenPick001", "Marwen", OTHER_ID);
const bazgar = actor("actBazgarPick001", "Bazgar", OTHER_ID);
const talo = actor("actTaloPick00001", "Talo", OTHER_ID);
const goblin = W.actor({ id: "actGoblinPick001", name: "Goblin", type: "npc" });
const villager = W.actor({ id: "actVillagerPick1", name: "Villager", type: "npc" });
const tok = (id, name, a, disposition) => W.token(scene, { id, name, actorId: a.id, actorLink: true, disposition });
tok("tokSabrielPick01", "Sabriel", sabriel, 1);
tok("tokMarwenPick001", "Marwen Ashcroft", marwen, 1);
tok("tokBazgarPick001", "Bazgar", bazgar, 1);
tok("tokTaloPick00001", "Talo", talo, 1);
tok("tokGoblinPick001", "Goblin", goblin, -1);
tok("tokVillagerPick1", "Villager", villager, 0);

const spell = (id, name, identifier) => W.item({ id, name, type: "spell", system: { identifier } }, sabriel);
const fxOf = (item, id, name, changes = []) => {
  const e = W.effect(null, { id, name, type: "base", system: { changes } });
  Object.defineProperty(e, "parent", { value: item });
  W.register(e.uuid, e);
  return e;
};
const bless = spell("itemBlessPick001", "Bless", "bless");
const blessFx = fxOf(bless, "effBlessPick0001", "Bless");
const aid = spell("itemAidPick00001", "Aid", "aid");
const tempmax = v => [{ key: "system.attributes.hp.tempmax", type: "add", value: String(v) }];
const aid2 = fxOf(aid, "effAidLevel20001", "Aid: Level 2 Max HP Bonus", tempmax(5));
const aid3 = fxOf(aid, "effAidLevel30001", "Aid: Level 3 Max HP Bonus", tempmax(10));
const mageArmor = spell("itemMageArmor001", "Mage Armor", "mage-armor");
const mageFx = fxOf(mageArmor, "effMageArmor0001", "Mage Armor");
const hex = spell("itemHexPick00001", "Hex", "hex");
const hexFx = fxOf(hex, "effHexPick000001", "Hex");

/** A use of `item`: the scaled activity dnd5e passes to postUseActivity, and its usage card. */
function cast(item, effect, { type = "utility", affects = "creature", count = 3, range = "ft", template = "", targets = [] } = {}) {
  const rolled = [];
  const activity = {
    id: "actPick000000001", type, item, actor: sabriel,
    target: { affects: { type: affects, count }, template: { type: template } }, range: { units: range },
    rollDamage: async (...args) => { rolled.push(F.plain(args)); return []; },
  };
  const message = W.message({
    type: "usage", author: PLAYER_ID, ownership: { default: 0, [PLAYER_ID]: 3 }, speaker: { alias: "Sabriel", scene: scene.id, token: "tokSabrielPick01" },
    system: { effects: [effect.uuid], targets: [...targets], activity: { type }, getEffects: async () => [effect] },
    actor: sabriel, item, activity,
  });
  return { activity, message, rolled };
}

/** The caster's client uses it: `pick` = the token ids ticked when OK is pressed; null closes the picker. */
async function use(c, { pick, usage = {}, targets = [] } = {}) {
  F.become({ userId: PLAYER_ID });
  game.user.targets = new Set(targets);
  F.dialog = pick === undefined ? undefined : (opts, inputs) => {
    if (pick === null) return null;
    for (const i of inputs) i.checked = pick.includes(i.value);
    return "ok";
  };
  try {
    F.fire("dnd5e.postUseActivity", c.activity, usage, { message: c.message });
    await flush(8);
  } finally {
    F.become({ userId: GM_ID });
    F.dialog = undefined;
    game.users.get(PLAYER_ID).targets = new Set();
  }
  return usage;
}

/** The active GM's client receives the picker's card update (its own hook fired on the player's client). */
async function gmSees(c) {
  F.fire("updateChatMessage", c.message, { system: { targets: c.message.system.targets }, flags: { [MODULE]: { picked: c.message.flags[MODULE].picked } } }, {}, PLAYER_ID);
  await advance(800);
  await flush(8);
}

const has = (a, fx) => a.effects.some(e => e._stats?.duplicateSource === fx.uuid);
const clear = () => { for (const a of [sabriel, marwen, bazgar, talo, goblin, villager]) for (const e of a.effects.contents) a.effects.delete(e.id); };

test("I2i1Ba: Bless at nobody asks \"Who gets it?\" — the caster's side only, up to 3; the pick targets and fills the card, and the GM blesses them", async () => {
  clear();
  F.calls.length = 0;
  targetsSet.length = 0;
  const c = cast(bless, blessFx);
  await use(c, { pick: ["tokMarwenPick001", "tokSabrielPick01"] });
  const [dialog] = ops("dialog");
  assert.equal(dialog?.title, "Who gets it?");
  assert.deepEqual(dialog.inputs.map(i => [i.value, i.checked]), [
    ["tokSabrielPick01", false], ["tokMarwenPick001", false], ["tokBazgarPick001", false], ["tokTaloPick00001", false],
  ], "allies only (no goblin, no neutral villager), nothing pre-ticked");
  assert.deepEqual(targetsSet, [{ ids: ["tokSabrielPick01", "tokMarwenPick001"], mode: "replace" }], "the user's targets (scene order)");
  assert.deepEqual(c.message.system.targets.map(t => [t.name, t.actor]), [["Sabriel", sabriel.uuid], ["Marwen Ashcroft", marwen.uuid]]);
  assert.deepEqual(c.message.flags[MODULE].picked.tokens, ["tokSabrielPick01", "tokMarwenPick001"]);
  assert.equal(has(marwen, blessFx), false, "the player's client writes nothing on Marwen (a GM is online)");
  await gmSees(c);
  assert.deepEqual([has(sabriel, blessFx), has(marwen, blessFx), has(bazgar, blessFx)], [true, true, false]);
  assert.deepEqual(c.message.flags[MODULE].effectsApplied.actors, [sabriel.uuid, marwen.uuid]);
  assert.equal(c.message.flags[MODULE].effectsApplied.reason, "targeted");
  assert.equal(c.rolled.length, 0, "a utility activity rolls nothing");
});

test("the picker caps at the scaled count (the others grey out; extra ticks are dropped); a blank count has no limit", async () => {
  clear();
  F.calls.length = 0;
  const c = cast(bless, blessFx, { count: 2 });
  await use(c, { pick: ["tokSabrielPick01", "tokMarwenPick001", "tokBazgarPick001"] });
  assert.equal(c.message.system.targets.length, 2);
  assert.match(String(c.message.flags[MODULE].picked.tokens), /tokSabrielPick01,tokMarwenPick001/);
  const blank = cast(bless, blessFx, { count: "" });
  await use(blank, { pick: ["tokSabrielPick01", "tokMarwenPick001", "tokBazgarPick001", "tokTaloPick00001"] });
  assert.equal(blank.message.system.targets.length, 4);
});

test("Skip, or closing the picker: nothing is written (today's behaviour)", async () => {
  for (const pick of [[], null]) {
    F.calls.length = 0;
    const c = cast(bless, blessFx);
    await use(c, { pick });
    assert.equal(ops("dialog").length, 1);
    assert.deepEqual(c.message.system.targets, []);
    assert.equal(c.message.flags[MODULE]?.picked, undefined);
    assert.deepEqual(ops("update").filter(u => u.uuid === c.message.uuid), []);
  }
});

test("no prompt: something targeted, Hex, an area, several effects, the setting off", async () => {
  F.calls.length = 0;
  const marwenTok = { document: scene.tokens.get("tokMarwenPick001") };
  await use(cast(bless, blessFx), { pick: [], targets: [marwenTok] });
  await use(cast(bless, blessFx, { targets: [{ actor: marwen.uuid, name: "Marwen" }] }), { pick: [] });
  await use(cast(hex, hexFx, { count: 1 }), { pick: [] });
  await use(cast(bless, blessFx, { template: "sphere" }), { pick: [] });
  const two = cast(bless, blessFx);
  two.message.system.effects = [blessFx.uuid, mageFx.uuid];
  await use(two, { pick: [] });
  await game.settings.set(MODULE, "pickBuffTargets", false);
  try {
    await use(cast(bless, blessFx), { pick: [] });
  } finally { await game.settings.set(MODULE, "pickBuffTargets", true); }
  assert.deepEqual(ops("dialog"), []);
});

test("a client that does not own the caster never asks", async () => {
  F.calls.length = 0;
  const c = cast(bless, blessFx);
  F.become({ userId: OTHER_ID });
  try {
    F.fire("dnd5e.postUseActivity", c.activity, {}, { message: c.message });
    await flush(8);
  } finally { F.become({ userId: GM_ID }); }
  assert.deepEqual(ops("dialog"), []);
});

/* ── Aid: a heal activity ────────────────────────────────────────────── */

test("Bi4L9A: Aid at nobody — dnd5e's healing roll waits for the pick, then rolls with the picked targets; the GM applies the level's bonus", async () => {
  clear();
  F.calls.length = 0;
  const c = cast(aid, aid2, { type: "heal" });
  const usage = await use(c, { pick: ["tokMarwenPick001", "tokBazgarPick001", "tokSabrielPick01"] });
  assert.equal(usage.subsequentActions, false, "dnd5e's own roll is held");
  assert.equal(c.rolled.length, 1, "rolled once, after the pick");
  const [config, dialog, message] = c.rolled[0];
  assert.deepEqual(dialog, {});
  assert.equal(message.data.system.origin, c.message.id, "threaded under the usage card");
  assert.deepEqual(message.data.system.targets.map(t => t.name), ["Sabriel", "Marwen Ashcroft", "Bazgar"]);
  assert.ok("event" in config);
  await gmSees(c);
  assert.deepEqual([has(sabriel, aid2), has(marwen, aid2), has(bazgar, aid2)], [true, true, true], "the max-HP bonus lands at cast, before the healing Apply");
});

test("Aid skipped: the held healing roll still rolls, with dnd5e's own targets (none given)", async () => {
  const c = cast(aid, aid2, { type: "heal" });
  const usage = await use(c, { pick: [] });
  assert.equal(usage.subsequentActions, false);
  assert.equal(c.rolled.length, 1);
  assert.deepEqual(c.rolled[0][2].data.system, { origin: c.message.id });
});

test("a caller that already turned subsequent actions off: nothing is held or rolled here", async () => {
  const c = cast(aid, aid2, { type: "heal" });
  await use(c, { pick: ["tokMarwenPick001"], usage: { subsequentActions: false } });
  assert.equal(c.rolled.length, 0);
  assert.equal(c.message.system.targets.length, 1);
});

test("[declared] a targeted Aid card (heal) is auto-applied like a one-effect buff; the 8-effect DDB card is not", async () => {
  clear();
  const c = cast(aid, aid2, { type: "heal", targets: [{ actor: marwen.uuid, name: "Marwen Ashcroft", token: scene.tokens.get("tokMarwenPick001").uuid }] });
  const p = S.effects.selfApply(c.message);
  await advance(800);
  const r = await p;
  assert.deepEqual(r?.actors, [marwen.uuid]);
  assert.equal(has(marwen, aid2), true);
  const ddb = cast(aid, aid2, { type: "heal", targets: [{ actor: bazgar.uuid, name: "Bazgar" }] });
  ddb.message.system.getEffects = async () => [aid2, aid3];
  ddb.message.system.effects = [aid2.uuid, aid3.uuid];
  const q = S.effects.selfApply(ddb.message);
  await advance(800);
  assert.equal(await q, null, "two level effects: a choice, left in the tray");
});

/* ── Aid twice: the stronger stays ───────────────────────────────────── */

test("Bi4L9A: Aid at level 3 replaces level 2; level 2 after level 3 is refused (no stacking across the level names)", async () => {
  clear();
  await game.settings.set(MODULE, "noSpellStacking", true);
  const copy = (fx, name) => W.effect(marwen, { name, _stats: { duplicateSource: fx.uuid }, origin: aid.uuid, system: { changes: tempmax(fx === aid2 ? 5 : 10) } });
  const incoming = fx => {
    const e = W.effect(null, { name: fx.name, _stats: { duplicateSource: fx.uuid }, system: { changes: fx.system.changes } });
    Object.defineProperty(e, "parent", { value: marwen });
    return e;
  };
  const two = copy(aid2, aid2.name);
  F.calls.length = 0;
  assert.notEqual(Hooks.call("preCreateActiveEffect", incoming(aid3), {}, {}, GM_ID), false, "level 3 is created");
  await flush();
  assert.deepEqual(ops("delete").map(c => c.uuid), [two.uuid], "level 2 replaced");
  clear();
  copy(aid3, aid3.name);
  F.calls.length = 0;
  assert.equal(Hooks.call("preCreateActiveEffect", incoming(aid2), {}, {}, GM_ID), false, "level 2 vetoed: the stronger stays");
  await flush();
  assert.deepEqual(ops("delete"), []);
});

/* ── review round (0.10.0) ───────────────────────────────────────────── */

test("review 1: Mirror Image's Duplicate A/B/C (other names, +1 to the same flag) are not a level ladder: nothing replaced or refused", async () => {
  const dup = l => ({ name: `Mirror Image: Duplicate ${l}`, spell: "mirror-image", changes: [{ key: "flags.dnd5e.mirrorImage", type: "add", value: "1" }] });
  assert.deepEqual(strongerSpellVariant(dup("B"), [{ id: "a", ...dup("A") }]), { replace: [], refuse: false });
  assert.deepEqual(["Aid: Level 3 Max HP Bonus", "AID: level 9 max hp bonus", "Mirror Image: Duplicate A", null].map(levelLadderKey),
    ["aid: level # max hp bonus", "aid: level # max hp bonus", null, null]);
  // through the live hook: a second duplicate is created beside the first
  clear();
  await game.settings.set(MODULE, "noSpellStacking", true);
  const mirror = spell("itemMirrorImage1", "Mirror Image", "mirror-image");
  const flag = [{ key: "flags.dnd5e.mirrorImage", type: "add", value: "1" }];
  const dupA = fxOf(mirror, "effMirrorDupA001", "Mirror Image: Duplicate A", flag);
  const dupB = fxOf(mirror, "effMirrorDupB001", "Mirror Image: Duplicate B", flag);
  W.effect(sabriel, { name: dupA.name, _stats: { duplicateSource: dupA.uuid }, system: { changes: flag } });
  const incoming = W.effect(null, { name: dupB.name, _stats: { duplicateSource: dupB.uuid }, system: { changes: flag } });
  Object.defineProperty(incoming, "parent", { value: sabriel });
  F.calls.length = 0;
  assert.notEqual(Hooks.call("preCreateActiveEffect", incoming, {}, {}, GM_ID), false, "not vetoed");
  await flush();
  assert.deepEqual(ops("delete"), [], "Duplicate A stays");
});

test("review 2: a weaker Aid vetoed under a stronger one is not named on the card, and the tray is not left lit for it", async () => {
  clear();
  await game.settings.set(MODULE, "noSpellStacking", true);
  W.effect(marwen, { name: aid3.name, _stats: { duplicateSource: aid3.uuid }, origin: aid.uuid, system: { changes: tempmax(10) } });
  const create = ActiveEffect.implementation.create;
  // core: create fires the vetoable preCreateActiveEffect and resolves undefined when it is refused
  ActiveEffect.implementation.create = async (data, opts) => {
    const src = F.uuids.get(data._stats?.duplicateSource);
    const probe = W.effect(null, { ...data, system: { changes: src?.system?.changes ?? [] } });
    Object.defineProperty(probe, "parent", { value: opts.parent });
    if (Hooks.call("preCreateActiveEffect", probe, data, {}, GM_ID) === false) return undefined;
    return create(data, opts);
  };
  try {
    const c = cast(aid, aid2, { type: "heal", targets: [
      { actor: marwen.uuid, name: "Marwen Ashcroft", token: scene.tokens.get("tokMarwenPick001").uuid },
      { actor: bazgar.uuid, name: "Bazgar", token: scene.tokens.get("tokBazgarPick001").uuid },
    ] });
    const p = S.effects.selfApply(c.message);
    await advance(800);
    const r = await p;
    assert.deepEqual(r.actors, [bazgar.uuid], "only Bazgar got an effect");
    assert.deepEqual([has(marwen, aid2), has(marwen, aid3), has(bazgar, aid2)], [false, true, true]);
    const flag = c.message.flags[MODULE].effectsApplied;
    assert.equal(flag.actorName, "Bazgar", "the card does not say Marwen got it");
    assert.deepEqual(flag.ids, [aid2.id], "Marwen holds the stronger Aid: nothing waits");
    assert.deepEqual(await S.effects.pendingFor(c.message), []);
    // a create that returns nothing for any other reason is NOT counted: that tray stays lit
    clear();
    ActiveEffect.implementation.create = async () => undefined;
    const d = cast(aid, aid2, { type: "heal", targets: [{ actor: bazgar.uuid, name: "Bazgar", token: scene.tokens.get("tokBazgarPick001").uuid }] });
    const q = S.effects.selfApply(d.message);
    await advance(800);
    assert.equal(await q, null);
    assert.deepEqual(await S.effects.pendingFor(d.message), [aid2.id]);
  } finally { ActiveEffect.implementation.create = create; }
});

test("review 3: the picker's own retarget does not fill an older untargeted healing card of the caster (late targets)", async () => {
  F.canvas.tokens.setTargets = (ids, opts) => {
    targetsSet.push({ ids: [...ids], mode: opts?.mode });
    game.user.targets = new Set(ids.map(id => ({ document: scene.tokens.get(id), id })));
    for (const id of ids) Hooks.callAll("targetToken", game.user, scene.tokens.get(id), true);
  };
  const old = () => W.message({ type: "healing", author: PLAYER_ID, ownership: { default: 0, [PLAYER_ID]: 3 }, system: { targets: [] } });
  const lateWrites = m => ops("update").filter(u => u.uuid === m.uuid && JSON.stringify(u.changes).includes("lateTargets"));
  F.become({ userId: PLAYER_ID });
  try {
    // control: the same retarget made by hand does fill it (the fixture reaches followTargets)
    const control = old();
    F.calls.length = 0;
    F.canvas.tokens.setTargets(["tokMarwenPick001"], { mode: "replace" });
    await advance(400);
    assert.equal(lateWrites(control).length, 1, "control: a hand retarget follows");
    control.flags[MODULE] = { ...(control.flags[MODULE] ?? {}), applied: true };
    game.user.targets = new Set();

    const card = old();
    const c = cast(bless, blessFx);
    F.calls.length = 0;
    F.dialog = (opts, inputs) => { for (const i of inputs) i.checked = ["tokMarwenPick001", "tokBazgarPick001"].includes(i.value); return "ok"; };
    F.fire("dnd5e.postUseActivity", c.activity, {}, { message: c.message });
    await advance(400);
    assert.equal(c.message.system.targets.length, 2, "the usage card got the pick");
    assert.deepEqual(lateWrites(card), [], "the older healing card is left untargeted");
    assert.deepEqual(card.system.targets, []);
  } finally {
    F.dialog = undefined;
    F.become({ userId: GM_ID });
    game.users.get(PLAYER_ID).targets = new Set();
    F.canvas.tokens.setTargets = (ids, opts) => { targetsSet.push({ ids: [...ids], mode: opts?.mode }); };
  }
});

test("review 4: the card update throws — the held Aid roll still gets target descriptors, never TokenDocuments", async () => {
  const c = cast(aid, aid2, { type: "heal" });
  c.message.update = async () => { throw new Error("refused"); };
  await use(c, { pick: ["tokMarwenPick001"] });
  assert.equal(c.rolled.length, 1);
  const targets = c.rolled[0][2].data.system.targets;
  assert.deepEqual(targets.map(t => [typeof t.token, typeof t.actor, t.name]), [["string", "string", "Marwen Ashcroft"]]);
  assert.equal(targets[0].token, scene.tokens.get("tokMarwenPick001").uuid);
  assert.ok(F.out.some(o => o.level === "warn" && o.text.includes("Who gets it?")), "the failure is warned");
});

test("0.10.2: a touch spell cast at nobody asks with the caster ticked", async () => {
  F.calls.length = 0;
  const c = cast(mageArmor, mageFx, { affects: "willing", count: 1, range: "touch" });
  c.message.speaker = { ...c.message.speaker, scene: scene.id, token: [...scene.tokens].find(t => t.actor === c.activity.actor)?.id ?? c.message.speaker?.token };
  let ticked = null;
  F.dialog = (opts, inputs) => { ticked = opts.content; return "skip"; };
  try {
    F.fire("dnd5e.postUseActivity", c.activity, {}, { message: c.message });
    await advance(400);
    assert.match(ticked, / checked> /);
  } finally { F.dialog = undefined; }
});
