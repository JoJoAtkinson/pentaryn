// dropbin-M6 [declared]: the two lock vetoes (item-piles-preRenderInterface, item-piles-preRenderActorSheet)
// had identical bodies. They are now one refuseIfLocked(target), registered twice with the same labels in
// the same order (golden/hooks.json, golden/describe.json unchanged); a player is refused the same way by both.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PLAYER, GM, dropbinWorld, ip, makeActor } from "./fixtures/world.mjs";

const F = await dropbinWorld();
const chest = makeActor(F, { id: "actorChest000001", name: "Hidden Cache", type: "npc", flags: ip({ enabled: true, type: "container", locked: true }) });
const { install, uninstall } = await import("../itempiles.mjs");

test("the two lock vetoes are one handler, registered with the same labels in the same order (dropbin-M6)", async () => {
  const records = [];
  const readies = [];
  const reg = { on: (name, fn, opts = {}) => records.push({ name, fn, label: opts.label ?? name }) };
  install(reg, { log: null, onReady: (fn, label) => readies.push({ fn, label }) });
  try {
    await readies.find(r => r.label === "locks").fn();
    const locks = records.filter(r => r.label.startsWith("lock: "));
    assert.deepEqual(locks.map(r => [r.name, r.label]), [
      ["item-piles-preRenderInterface", "lock: interface"],
      ["item-piles-preRenderActorSheet", "lock: actor sheet"],
      ["item-piles-preRattleItemPile", "lock: rattle"],
    ]);
    const [iface, sheet] = locks;
    assert.equal(iface.fn, sheet.fn, "one refuseIfLocked handler serves both vetoes");
    assert.equal(iface.fn.name, "refuseIfLocked");

    F.become({ userId: PLAYER });
    try {
      assert.equal(iface.fn(chest), false, "a player is refused the locked chest");
      assert.equal(sheet.fn({ actor: chest }), false, "and its sheet");
    } finally { F.become({ userId: GM }); }
    assert.equal(iface.fn(chest), undefined, "the GM is not refused");
  } finally { uninstall(); }
});

test("an unlinked chest is locked when its token or its actor says so", async () => {
  const pile = locked => ip({ enabled: true, type: "container", locked });
  const unlinked = (id, onToken, onActor) => {
    const actor = makeActor(F, { id, name: "Chest", type: "npc", isToken: true, flags: pile(onActor) });
    actor.token = { documentName: "Token", actor, flags: pile(onToken), object: null };
    return actor;
  };
  const records = [], readies = [];
  install({ on: (name, fn) => records.push({ name, fn }) }, { log: null, onReady: (fn, label) => readies.push({ fn, label }) });
  try {
    await readies.find(r => r.label === "locks").fn();
    const vetoes = ["item-piles-preRenderInterface", "item-piles-preRenderActorSheet"].map(name => records.find(r => r.name === name).fn);
    for (const [label, actor, want] of [
      ["token only", unlinked("actorChest000002", true, false), false],
      ["actor only", unlinked("actorChest000003", false, true), false],
      ["neither", unlinked("actorChest000004", false, false), undefined],
    ]) for (const veto of vetoes) {
      F.become({ userId: PLAYER });
      try { assert.equal(veto(actor), want, `${label}: a player`); } finally { F.become({ userId: GM }); }
      assert.equal(veto(actor), undefined, `${label}: the GM`);
    }
  } finally { uninstall(); }
});
