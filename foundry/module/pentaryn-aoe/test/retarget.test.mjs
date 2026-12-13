// 0.9.0 (feedback uC5Rbf): dnd5e snapshots the roller's targets when the Attack Roll window opens and
// never looks again. Sabriel cast Guiding Bolt with Marwen and Bazgar targeted, swapped to Training
// Dummy 4 while the window was open, and the bolt still went at the allies. The targets current at the
// Roll click now win (dnd5e.postAttackRollConfiguration, the roller's client, before the roll is
// evaluated and before the attack card exists).
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, lines, out, MODULE } from "./fixtures/world.mjs";
import { retargetAttack } from "../core.mjs";
import { seams } from "./fixtures/seams.mjs";

const { F } = await boot({ entry: true });
const S = await seams();
const A = S.attacks;

const desc = (name, ac, n) => ({ actor: `Actor.act${n}`, ac, img: "x.webp", name, token: `Scene.s.Token.tok${n}` });
const marwen = desc("Marwen Ashcroft", 16, "Marwen");
const bazgar = desc("Bazgar of the Dakmar'nak", 18, "Bazgar");
const dummy = desc("Training Dummy 4", 10, "Dummy");
const covered = desc("Behind the Wall", null, "Cover");

/* ── the pure rule ───────────────────────────────────────────────────── */

test("retargetAttack: the same targets in another order → no change", () => {
  assert.deepEqual(retargetAttack({ stale: [marwen, bazgar], fresh: [bazgar, marwen], rollTargets: [undefined] }), { changed: false });
  assert.deepEqual(retargetAttack({ stale: [], fresh: [], rollTargets: [undefined] }), { changed: false });
  assert.deepEqual(retargetAttack({ stale: [dummy], fresh: [{ ...dummy, ac: 99 }], rollTargets: [10] }), { changed: false }, "keyed by token, not by AC");
});

test("retargetAttack: 2 → 1 sets the dummy's AC; 1 → 2 clears it", () => {
  const two = retargetAttack({ stale: [marwen, bazgar], fresh: [dummy], rollTargets: [undefined] });
  assert.deepEqual(two, { changed: true, targets: [dummy], rollTargets: [10], freshAC: 10, configTarget: 10 });
  assert.notEqual(two.targets[0], dummy, "copies, not the descriptors themselves");
  assert.deepEqual(retargetAttack({ stale: [dummy], fresh: [marwen, bazgar], rollTargets: [10], configTarget: 10 }),
    { changed: true, targets: [marwen, bazgar], rollTargets: [undefined], freshAC: undefined, configTarget: undefined });
});

test("round 2 (0.9.3): no target at the Roll click keeps dnd5e's snapshot", () => {
  assert.deepEqual(retargetAttack({ stale: [dummy], fresh: [], rollTargets: [10], configTarget: 10 }), { changed: false });
  assert.deepEqual(retargetAttack({ stale: [marwen, bazgar], fresh: [], rollTargets: [undefined] }), { changed: false });
});

test("retargetAttack: total cover keeps dnd5e's null AC, both ways", () => {
  assert.deepEqual(retargetAttack({ stale: [marwen], fresh: [covered], rollTargets: [16] }).rollTargets, [null]);
  assert.deepEqual(retargetAttack({ stale: [covered], fresh: [dummy], rollTargets: [null] }).rollTargets, [10]);
  assert.deepEqual(retargetAttack({ stale: [covered], fresh: [dummy], rollTargets: [undefined] }).rollTargets, [10], "null and undefined are one when the old AC was nullish");
});

test("retargetAttack: a roll target the caller set (not the snapshot's AC) is kept", () => {
  assert.deepEqual(retargetAttack({ stale: [marwen], fresh: [dummy], rollTargets: [15, 16] }).rollTargets, [15, 10]);
  assert.deepEqual(retargetAttack({ stale: [marwen, bazgar], fresh: [dummy], rollTargets: [12] }).rollTargets, [12]);
  assert.deepEqual(retargetAttack({ stale: [dummy], fresh: [marwen], rollTargets: [null] }).rollTargets, [null], "a null set on purpose against a known AC is kept");
});

test("review PR 10: configTarget follows the rolls' rule — the snapshot's AC follows, a caller-set value is kept", () => {
  assert.equal(retargetAttack({ stale: [marwen], fresh: [dummy], rollTargets: [16], configTarget: 16 }).configTarget, 10);
  assert.equal(retargetAttack({ stale: [marwen], fresh: [dummy], rollTargets: [15], configTarget: 15 }).configTarget, 15);
  assert.equal(retargetAttack({ stale: [marwen, bazgar], fresh: [dummy], rollTargets: [12], configTarget: 12 }).configTarget, 12);
  assert.equal(retargetAttack({ stale: [marwen, bazgar], fresh: [dummy], rollTargets: [undefined] }).configTarget, 10, "no AC before: the fresh one");
});

test("retargetAttack: garbage in → treated as empty lists", () => {
  assert.deepEqual(retargetAttack({ stale: null, fresh: undefined }), { changed: false });
  assert.deepEqual(retargetAttack(), { changed: false });
});

/* ── the hook ────────────────────────────────────────────────────────── */

/** A live token as game.user.targets holds it (the Token placeable). */
const placeable = d => ({ document: { uuid: d.token, name: d.name, texture: { src: d.img },
  actor: { uuid: d.actor, statuses: new Set(d.ac === null ? ["coverTotal"] : []), system: { attributes: { ac: { value: d.ac } } } } } });
const roll = target => ({ options: { target }, d20: { options: target ? { target } : {} } });
const subject = { type: "attack", uuid: "Actor.actSab.Item.gb.Activity.atk" };
const msgOf = targets => ({ data: { type: "attack", system: { targets: targets.map(t => ({ ...t })) } } });
const aim = (...list) => { game.user.targets = new Set(list.map(placeable)); };

test("uC5Rbf: allies targeted when the window opened, the dummy at Roll → the card, the roll and config follow the dummy", () => {
  out.length = 0;
  aim(dummy);
  const rolls = [roll(undefined)];
  const config = { subject, target: undefined };
  const message = msgOf([marwen, bazgar]);
  const ret = F.fire("dnd5e.postAttackRollConfiguration", rolls, config, {}, message);
  assert.notEqual(ret, false, "never a veto");
  assert.deepEqual(message.data.system.targets, [dummy]);
  assert.equal(rolls[0].options.target, 10);
  assert.equal(rolls[0].d20.options.target, 10, "the d20 carries the AC too, as configureModifiers would have set it");
  assert.equal(config.target, 10);
  assert.deepEqual(lines(), [`info: ${MODULE} | retarget`]);
  assert.deepEqual(out[0].args.at(-1), { from: ["Marwen Ashcroft", "Bazgar of the Dakmar'nak"], to: ["Training Dummy 4"] });
});

test("the handler itself returns undefined, and clears the single AC when the new targets are two", () => {
  aim(marwen, bazgar);
  const rolls = [roll(10)];
  const config = { subject, target: 10 };
  const message = msgOf([dummy]);
  assert.equal(A.onPostAttackRollConfiguration(rolls, config, {}, message), undefined);
  assert.deepEqual(message.data.system.targets.map(t => t.name), ["Marwen Ashcroft", "Bazgar of the Dakmar'nak"]);
  assert.deepEqual([rolls[0].options.target, "target" in rolls[0].d20.options, config.target], [undefined, false, undefined]);
});

test("review PR 10: a config.target the caller set (not the snapshot's AC) survives the retarget", () => {
  aim(dummy);
  const rolls = [roll(15)];
  const config = { subject, target: 15 };
  const message = msgOf([marwen]);
  A.onPostAttackRollConfiguration(rolls, config, {}, message);
  assert.deepEqual(message.data.system.targets, [dummy], "the card still follows the new target");
  assert.deepEqual([rolls[0].options.target, config.target], [15, 15], "the caller's 15 is kept on the roll and the config");
});

test("round 2 (0.9.3): targets cleared by the end of the turn while the window was open: the snapshot stays", () => {
  aim();
  const rolls = [roll(10)];
  const config = { subject, target: 10 };
  const message = msgOf([dummy]);
  A.onPostAttackRollConfiguration(rolls, config, {}, message);
  assert.deepEqual([message.data.system.targets, rolls[0].options.target, rolls[0].d20.options.target, config.target], [[dummy], 10, 10, 10]);
});

test("untouched: setting off, a cancelled window (no rolls), not an attack, keepTargets, no recorded targets, the same targets", async () => {
  aim(dummy);
  const cases = [
    ["rolls []", [], { subject }, msgOf([marwen])],
    ["no rolls", null, { subject }, msgOf([marwen])],
    ["a save", [roll(16)], { subject: { type: "save" }, target: 16 }, msgOf([marwen])],
    ["keepTargets", [roll(16)], { subject, target: 16, keepTargets: true }, msgOf([marwen])],
    ["no targets array", [roll(16)], { subject, target: 16 }, { data: { system: {} } }],
    ["same", [roll(10)], { subject, target: 10 }, msgOf([dummy])],
  ];
  for (const [label, rolls, config, message] of cases) {
    const before = JSON.stringify([rolls, config, message]);
    assert.equal(A.onPostAttackRollConfiguration(rolls, config, {}, message), undefined, label);
    assert.equal(JSON.stringify([rolls, config, message]), before, label);
  }
  await game.settings.set(MODULE, "retargetAttacks", false);
  try {
    const rolls = [roll(16)], config = { subject, target: 16 }, message = msgOf([marwen]);
    A.onPostAttackRollConfiguration(rolls, config, {}, message);
    assert.deepEqual([message.data.system.targets, rolls[0].options.target, config.target], [[marwen], 16, 16]);
  } finally { await game.settings.set(MODULE, "retargetAttacks", true); }
});

test("a throw inside is logged by the pass-through guard and never vetoes the roll", () => {
  out.length = 0;
  aim(dummy);
  const message = msgOf([marwen]);
  const config = { subject };
  Object.defineProperty(config, "target", { set() { throw new Error("frozen"); }, get() { return 16; } });
  const rolls = [roll(16)];
  const ret = F.fire("dnd5e.postAttackRollConfiguration", rolls, config, {}, message);
  assert.notEqual(ret, false);
  assert.ok(lines().some(l => l.includes("postAttackRollConfiguration(retarget)")), lines().join("\n"));
  // round 2 (0.9.3): atomic — the throw leaves the card and the rolls as dnd5e made them.
  assert.deepEqual(message.data.system.targets, [marwen], "the card keeps the snapshot");
  assert.deepEqual([rolls[0].options.target, rolls[0].d20.options.target], [16, 16], "the rolls keep the snapshot's AC");
});
