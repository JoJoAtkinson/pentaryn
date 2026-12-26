/**
 * The smallest scenario that still fails in the same way: tries the ones a step simpler (gen.mjs `smaller`, or for a
 * keyed one key/shrink.mjs, which cuts the map down too), a handful at once, keeps the first that does, and goes on
 * from there.
 */
import { smaller } from "./gen.mjs";
import { smallerKeyed } from "./key/shrink.mjs";
import { playAll, workersHere } from "./pool.mjs";

/** `result`: a failed run's. Resolves to { scenario, result, tried }. `most`: how many runs it may take. */
export async function shrink(result, { most = result.scenario.key ? 200 : 60, workers = workersHere(), moduleRoot, keep = false } = {}) {
  const rules = new Set(result.fails.map(f => f.rule)), same = r => !r.ok && r.fails.some(f => rules.has(f.rule));
  let best = result, tried = 0;
  for (let cut = true; cut && tried < most;) {
    cut = false;
    const next = best.scenario.key ? smallerKeyed(best.scenario) : smaller(best.scenario).values();
    for (;;) {
      const batch = [];
      for (let x; batch.length < Math.min(workers, most - tried) && !(x = next.next()).done;) batch.push(x.value);
      if (!batch.length) break;
      const results = await playAll(batch.map(scenario => ({ scenario, moduleRoot })), { workers, keep });
      tried += batch.length;
      const better = results.find(same);
      if (better) { best = better; cut = true; break; }
    }
  }
  return { scenario: JSON.parse(JSON.stringify(best.scenario)), result: best, tried };
}
