/**
 * Do the new core's rules (judge-core.mjs) notice? The puppet (puppet/puppet.mjs) does what a few of the core's cases
 * ask, and they pass; made to do one thing wrong, the rule for it complains. And the old engine is not asked at all.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dismiss } from "./copies.mjs";
import { playAll } from "./pool.mjs";
import { jobNamed, scenarioFor } from "./tiers.mjs";
import { moduleAt } from "./versions.mjs";

const PUPPET = fileURLToPath(new URL("puppet", import.meta.url));
/** The old engine, as it was tagged. */
const OLD = moduleAt("movement-0.12-old-engine");
/** The new core before an older order's rest could no longer go out after a newer order. */
const TWOWRITES = moduleAt("e283f5f5");
after(dismiss);

/** A case of the core's for the puppet, which has no menu: `wrong`: what it does wrong; `change`: what differs. */
function job(name, wrong = "", change = s => s) {
  const s = change(structuredClone(scenarioFor(jobNamed(name, "core"))));
  for (const x of s.steps) if (x.do === "go") x.api = true;
  if (wrong) s.world.settings = { "pentaryn-movement.break": wrong };
  return { scenario: s, moduleRoot: PUPPET, brief: true };
}
const tooFar = s => { s.steps.at(-1).to = [3, 20]; return s; };
const aslant = s => { s.steps[0].to = [1, 26]; return s; };
const noClick = s => { s.steps = s.steps.filter(x => x.do !== "click"); return s; };

test("a stand-in that keeps the rules passes: no GM at all, a GM who comes and goes, cats, two ends at once, clocks that are wrong, a region that reacts", async () => {
  const names = ["NOGM.1", "NOGM.3", "NOGM.4", "NOGM.5", "NOGMAWAY.1", "GMBACK.1", "GMBACK.2", "LEFT.2", "CAT.1", "TWOENDS.1", "TWOENDS.3", "CLOCK.6", "TRIAL.1", "TRIAL.2"];
  for (const [i, r] of (await playAll(names.map(n => job(n)), { workers: 3, keep: true })).entries()) assert.ok(r.ok, `${names[i]}\n${r.story}`);
});

test("each rule notices what it is there for", async () => {
  const BREAKS = [["wall", "NOGM.3"], ["share", "NOGM.1"], ["noway", "NOGM.1"], ["agree", "NOGM.1"], ["writer", "CLOCK.1"], ["silent", "NOGMAWAY.1"], ["together", "NOGM.1"], ["wentOn", "NOGM.4"], ["heldBack", "NOGM.5"], ["pushed", "NOGM.4"],
    ["fightOn", "TWOENDS.3", noClick], ["offSquare", "TWOENDS.3"], ["collision", "NOGM.1", aslant], ["overspent", "PLAYERFIGHT.1", tooFar]];
  const results = await playAll(BREAKS.map(([wrong, name, change]) => job(name, wrong, change)), { workers: 3, keep: true });
  for (const [i, r] of results.entries()) assert.ok(r.fails.some(f => f.rule === BREAKS[i][0]), `${BREAKS[i].slice(0, 2)}\n${r.story}`);
});

test("who rests where an older order sent him is noticed, with nothing else to tell it by", { skip: TWOWRITES ? false : "this checkout has no commit e283f5f5" }, async () => {
  const [s] = [scenarioFor(jobNamed("NEWESTCUT.1", "core"))].map(({ expect: _, ...rest }) => rest), [was, is] = await playAll([TWOWRITES, undefined].map(moduleRoot => ({ scenario: s, engine: "core", moduleRoot, brief: true })), { workers: 2, keep: true });
  assert.ok(was.fails.some(f => f.rule === "goal"), was.story);
  assert.ok(is.ok, is.story);
});

test("an engine that has none of it yet is not run, and neither passes nor fails", { skip: OLD ? false : "this checkout has no tag movement-0.12-old-engine" }, async () => {
  const [r] = await playAll([{ ...jobNamed("NOGM.1", "core"), moduleRoot: OLD, brief: true }], { workers: 1, keep: true });
  assert.deepEqual([r.ok, r.waiting, r.fails], [false, ["new core"], []]);
});
