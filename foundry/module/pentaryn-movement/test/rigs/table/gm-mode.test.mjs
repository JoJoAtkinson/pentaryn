/**
 * A GM sets a player's Follow mode, on real Foundry clients and server in memory (context/foundry/movement-table.md):
 * the player's button shows it, he changes it back, Follow me here obeys it, and he need not be there.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { whyNot } from "./app.mjs";
import { Table } from "./table.mjs";
import { CHIEF, HERO, PLAYER, worldOf } from "./worlds.mjs";

const FIELD = `\n${"#".repeat(16)}${`\n#${".".repeat(14)}#`.repeat(5)}\n${"#".repeat(16)}`;
const hero = (n, owner, at) => ({ name: `Hero ${n}`, owner, at });

const TITLE = "a GM sets a player's Follow mode: his button, his last word, the next order, offline, nobody else's";

/** The rig's pages are vm modules, which node has only behind a flag: without it, this file again in a process with it. */
function again() {
  const { status, stdout, stderr } = spawnSync(process.execPath, ["--experimental-vm-modules", "--no-warnings", fileURLToPath(import.meta.url)], { encoding: "utf8", env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
  assert.equal(status, 0, stdout + stderr);
}

test(TITLE, { skip: whyNot() ?? false }, async () => {
  if (!vm.SourceTextModule) return again();
  const table = await Table.open(worldOf(FIELD, { pins: true, add: [hero(1, "a", [3, 3]), hero(2, "b", [2, 3]), hero(3, "c", [4, 3])] }));
  try {
    const gm = await table.sit(CHIEF, { name: "gm" }), a = await table.sit(PLAYER.a, { name: "a" }), b = await table.sit(PLAYER.b, { name: "b" });
    /** The button of that page's toolbar, built anew (the rig draws no HTML, so nothing does it by itself). */
    const button = async client => { await client.g.ui.controls.render(client.data({ reset: true })); return client.g.ui.controls.controls.tokens.tools.pentarynFollow.icon; };
    const stored = client => client.game.users.get(PLAYER.c).flags["pentaryn-movement"]?.follow;
    /** Table time passes while a page's call is answered. */
    const done = async call => { const settled = call.then(value => ({ value }), error => ({ error })); await table.run(500); const { value, error } = await settled; if (error) throw error; return value; };
    const set = (mode, user) => done(gm.api.setMode(mode, user));
    for (const [mode, icon] of [["never", "pm-icon pm-wolf"], ["ask", "pm-icon pm-cat"], ["follow", "pm-icon pm-sheep"]]) {
      await set(mode, PLAYER.b);
      assert.equal(await button(b), icon);
    }
    await set("never", PLAYER.b);
    await done(b.api.setMode("follow"));
    assert.equal(gm.game.users.get(PLAYER.b).flags["pentaryn-movement"].follow, "follow", "he changes it back");
    await assert.rejects(done(a.api.setMode("never", PLAYER.b)), /NOT_GM/);
    await set("never", PLAYER.b);
    await set("ask", PLAYER.c);                                  // c has not sat down
    assert.equal(stored(a), "ask");
    const c = await table.sit(PLAYER.c, { name: "c" });
    assert.equal(await button(c), "pm-icon pm-cat");
    const order = await done(a.api.plan(a.data({ how: "follow", x: 1250, y: 350 })));
    assert.deepEqual(JSON.parse(JSON.stringify([order.walkers.map(w => w.token), order.asks.map(x => x.token), order.stays.map(s => s.token)])), [[HERO(1)], [HERO(3)], [HERO(2)]]);
    assert.equal(table.errors.join("\n"), "");
  } finally { table.close(); }
});
