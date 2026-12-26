/**
 * The table in the module's normal suite, a short part: the drawn cases and one party across the vault, in processes of
 * their own (pool.mjs), six seconds alone. Everything else is run.mjs. Where Foundry or dnd5e is not installed it is one
 * skipped test that says so; where the vault is not (vault.mjs), the case on it is named as not run.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { whyNot } from "./app.mjs";
import { casesOf } from "./tiers.mjs";
import { playAll } from "./pool.mjs";
import { command } from "./report.mjs";

/** [case, run]: a party through a door of the vault, and what the drawn maps show. */
const ENGINE = "core", CASES = casesOf(ENGINE);
const SHORT = [["V05", 3], ["DOOR", 0], ["MARKS", 1], ["TWICE", 0]];

test("the table, a short part: real Foundry clients and server in memory (context/foundry/movement-table.md)", { skip: whyNot() ?? false }, async t => {
  const jobs = SHORT.map(([id, run]) => ({ case: id, run, engine: ENGINE }));
  const results = await playAll(jobs, { workers: 3 });
  for (const [i, r] of results.entries()) {
    if (r.waiting) { t.diagnostic(`not run ${jobs[i].case}.${jobs[i].run + 1}: ${r.waiting.join()}`); continue; }
    t.diagnostic(`${r.ok ? "ok" : "FAILED"} ${jobs[i].case}.${jobs[i].run + 1}: ${CASES[jobs[i].case].title} (${r.facts.realMs} ms)`);
    assert.ok(r.ok, `${jobs[i].case}: ${r.story}\nagain: ${command(`--case ${jobs[i].case}`)}`);
  }
});
