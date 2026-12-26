/** Copied tables (copies.mjs, ready.mjs): each plays what a table of its own plays, and nothing of one case is left for the next. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { canCopy, dismiss, playCopy } from "./copies.mjs";
import { playAll } from "./pool.mjs";
import { Ready } from "./ready.mjs";
import { play } from "./play.mjs";
import { kitOf, scenarioFor } from "./tiers.mjs";

const skip = canCopy() ? false : "this machine cannot copy a process (fork.mjs)";
after(dismiss);

/** A walk, a door, a fight, a reload, a hidden page, a slow line, settings of the world's own, another map. */
const JOBS = [{ case: "DOOR", run: 0, engine: "core" }, { case: "V20", run: 0, engine: "core" }, { kind: "people", n: 2, engine: "core" }, { kind: "page", n: 1, engine: "core" }, { kind: "line", n: 2, engine: "core" }, { case: "V26", run: 0, engine: "core" }, { kind: "maps", n: 1, engine: "core" }];

test("the same scenario at a copied table and at one of its own: moves, places, drawn ways, notices, messages, to the millisecond", { skip }, async () => {
  const [fresh, copied] = [await playAll(JOBS, { fresh: true, workers: 3 }), await playAll(JOBS, { workers: 3, keep: true })];
  for (const [i, j] of JOBS.entries()) { assert.ok(fresh[i].digest); assert.equal(copied[i].digest, fresh[i].digest, JSON.stringify(j)); }
});

test("a case played before and after others at copies of the same table is the same case", { skip }, async () => {
  const one = { case: "DOOR", run: 0, engine: "core" }, [first, , , last] = await playAll([one, JOBS[1], JOBS[2], one], { workers: 1, keep: true });
  assert.equal(first.digest, last.digest);
});

test("a copy that loops without end, or dies, is a failure of its case, and the next one plays", { skip }, async () => {
  assert.match((await playCopy({ case: "DOOR", run: 0, engine: "core" }, 50)).died, /still not done/);
  assert.ok((await playCopy({ case: "DOOR", run: 0, engine: "core" }, 60000)).result.ok);
});

test("a ready table hands out its pages, loads what it lacks, and is for one use", async () => {
  const job = { case: "DOOR", engine: "core" }, ready = await Ready.make({ ...kitOf(job), canvases: 1, warm: false }), scenario = scenarioFor(job);
  assert.ok((await play(scenario, { ready })).ok);
  assert.deepEqual(ready.onTheSpot, ["b"], "the bot and the first player had pages");
  await assert.rejects(play(scenario, { ready }), /has been played at/);
});
