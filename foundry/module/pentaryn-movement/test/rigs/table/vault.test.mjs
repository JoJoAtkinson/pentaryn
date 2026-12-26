/** The bought vault is read from this machine and is nowhere in the repo; where it is not, whoever needs it is told so and nothing breaks. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mapOf } from "./maps.mjs";
import { DOOR_IDS, VAULT_DOORS, fit, noVault } from "./vault.mjs";

/** What `code` prints as JSON, in a process that looks for the vault in another world. */
const elsewhere = (code, world) => {
  const { stdout, stderr } = spawnSync(process.execPath, ["--input-type=module", "-e", `const T = ${JSON.stringify(new URL("./", import.meta.url).href)};\n${code}`], { encoding: "utf8", env: { ...process.env, VAULT_WORLD: world } });
  assert.ok(stdout, stderr);
  return JSON.parse(stdout);
};

test("where the vault is not installed: its people are known, its walls are not, and its cases are not run, neither passed nor failed", () => {
  const got = elsewhere(`
    const [{ mapOf }, { NotHere }, { playJob }, { baseline, outdated, verdict }] = await Promise.all(["maps", "vault", "worker", "baseline"].map(f => import(T + f + ".mjs")));
    const map = mapOf("vault"), r = await playJob({ case: "V05", run: 3, engine: "core" }), g = await playJob({ kind: "large", n: 1 });
    let threw; try { map.walls; } catch (err) { threw = err instanceof NotHere; }
    console.log(JSON.stringify({ people: map.tokens.length, threw, waiting: [r.waiting, g.waiting], fails: [r.fails, g.fails], kind: [r.kind, g.kind], verdict: verdict(baseline("core"), "V05.4", r), stale: outdated(baseline("core"), "core") }));`, "world:none");
  const why = got.waiting[0];
  assert.match(why.join(), /^the vault: .*not (installed )?here$|^the vault: world:none is not installed$/);
  assert.deepEqual(got, { people: 24, threw: true, waiting: [why, why], fails: [[], []], kind: ["group", "large"], verdict: "waiting", stale: false });
});

test("the vault as it is installed: its doors stand as the cases have them, whatever was opened since; every one open for vault:open", { skip: noVault() ?? false }, () => {
  const state = m => Object.fromEntries(mapOf(m).walls.filter(w => w.door).map(w => [w._id, w.ds])), as = state("vault"), open = state("vault:open");
  assert.deepEqual(Object.keys(as), DOOR_IDS, "in the scene's own order: the dice go by it");
  assert.deepEqual([as[VAULT_DOORS.carpet], as[VAULT_DOORS.neN], new Set(Object.values(as)).size, new Set(Object.values(open))], [0, 2, 3, new Set([1])]);
});

test("a vault whose walls were changed is not played on; a door opened since is shut again", () => {
  const got = { print: "a", walls: [{ _id: VAULT_DOORS.carpet, door: 1, ds: 1 }, { _id: "wall", door: 0 }] };
  assert.deepEqual([fit(got, "a").walls.map(w => w.ds), fit(got, "b").why, fit({ error: "gone" }, "a").why], [[0, 0], "the vault: its walls were changed since the cases were made", "the vault: gone"]);
});
