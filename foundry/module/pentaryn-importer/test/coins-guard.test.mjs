// A D&D Beyond sync and the coins of a hero whose coins the party stash has written (coins-guard.mjs): what
// was put into the Party Purse does not come back, wished gold does not vanish. The importer's own hook runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundry, makeDoc } from "./kit/foundry-stub.mjs";
import { readJSON } from "./kit/harness.mjs";
import { COINS_HERE, install } from "../coins-guard.mjs";
import { hookRegistry } from "../lib/hooks.mjs";

await installFoundry({ user: { isGM: false } });
const reg = hookRegistry("pentaryn-importer");
install(reg);

const BEYOND = { pp: 0, gp: 100, ep: 0, sp: 5, cp: 0 };
const hero = () => makeDoc("Actor", { name: "Sol", system: { currency: { ...BEYOND }, details: { xp: 1 } }, flags: { ddbimporter: { importId: "imp0" } } });
/** ddb-importer 7.5.9's one actor update: the whole character, D&D Beyond's coins and a fresh import id. */
let serial = 0;
const sync = actor => actor.update({ name: "Sol", system: { currency: { ...BEYOND }, details: { xp: ++serial + 1 } }, flags: { ddbimporter: { importId: `imp${serial}` } } });
/** As the stash writes a hero's own coins (pentaryn-stash write-adapter.mjs coinChanges). */
const stash = (actor, gp) => actor.update({ "system.currency.gp": gp, [COINS_HERE]: true });
const gold = actor => actor.system.currency.gp;

test("put in, sync, sync again: the party has the gold once, and the rest of the import lands", async () => {
  const sol = hero();
  await stash(sol, 60);                                     // 40 gp went into the Party Purse
  for (let i = 0; i < 2; i++) {
    await sync(sol);
    assert.deepEqual([gold(sol) + 40, sol.system.currency.sp], [100, 5]);
    assert.deepEqual([sol.system.details.xp, sol.flags.ddbimporter.importId, sol.flags["pentaryn-stash"].coinsHere], [serial + 1, `imp${serial}`, true]);
  }
});

test("wished gold survives a sync; coins changed by hand afterwards still go through", async () => {
  const sol = hero();
  await stash(sol, 200);
  await sync(sol);
  assert.equal(gold(sol), 200);
  await sol.update({ "system.currency.gp": 150 });
  assert.equal(gold(sol), 150);
  await sol.update({ system: { currency: { gp: 140 } }, flags: { ddbimporter: { importId: `imp${serial}` } } });
  assert.equal(gold(sol), 140, "the import id it has already is no import");
});

test("a hero whose coins the stash never wrote gets D&D Beyond's, as before", async () => {
  const sol = hero();
  await sol.update({ "system.currency.gp": 7 });
  await sync(sol);
  assert.equal(gold(sol), 100);
});

test("the mark is the one the stash says it writes; uninstalled, no hook is left", () => {
  const golden = readJSON(new URL("../../pentaryn-stash/test/golden/describe.json", import.meta.url));
  assert.ok(golden.flags.writes.includes(COINS_HERE));
  reg.offAll();
  assert.deepEqual(reg.ids(), []);
});
