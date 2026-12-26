/**
 * Runs of the table spread over processes. Where a process can copy itself (copies.mjs) every case is played at a copy
 * of a table that is ready; elsewhere, and for `fresh`, a process loads a table for each case and is replaced after a
 * few: Node never frees a page that held ES modules (README, Limits). `job`: { case, run } a named case's run, { seed }
 * a generated scenario, { kind, n } one of a category (`hard`: on a map with a known answer), { ask } one ask of the key
 * or { scenario }; with `engine` (engine.mjs), `over` (scenario fields for all, e.g. { latency: 300 }) and `moduleRoot`.
 * A run that kills its process or takes longer than HUNG (a big map three times that) is a failure too.
 */
import { fork } from "node:child_process";
import { availableParallelism, freemem } from "node:os";
import { fileURLToPath } from "node:url";
import { canCopy, dismiss, playCopy, tableOf } from "./copies.mjs";
import { casesOf, kitOf, scenarioFor } from "./tiers.mjs";
import { ifHere } from "./vault.mjs";

const WORKER = fileURLToPath(new URL("worker.mjs", import.meta.url));
const TABLES = 5, HUNG = Number(process.env.TABLE_HUNG) || 240000;
/** So many jobs of one version of the module are worth making a ready table of it. */
const WORTH = 8;
/** Memory one run wants (bytes): a copy shares what was loaded, a table of its own does not. */
const ROOM = { copy: 450 * 2 ** 20, fresh: 900 * 2 ** 20 };
/** All but two of the machine's threads, as far as its free memory goes. TABLE_WORKERS says otherwise. */
export const workersHere = (fresh = !canCopy()) => Number(process.env.TABLE_WORKERS) || Math.max(1, Math.min(availableParallelism() - 2, Math.floor(freemem() / ROOM[fresh ? "fresh" : "copy"])));

/**
 * Play these jobs; `each(result, job)` hears of every one, in the jobs' order, `ended(result)` as
 * it ends. Resolves to the results in that order.
 * The longest are begun first, so that no worker sits idle at the end. `keep`: leave the ready tables up for the next call.
 */
export async function playAll(list, { fresh = !canCopy(), workers = workersHere(fresh), each = () => {}, ended = () => {}, keep = false } = {}) {
  const jobs = list.map(j => ({ ...j, kit: kitOf(j) }));
  const out = new Array(jobs.length), work = jobs.map(effort), order = jobs.map((_, i) => i).sort((a, b) => work[b] - work[a] || a - b);
  // A version of the module with a few jobs only is not worth a mother: its cases load tables of their own, afterwards.
  const many = Map.groupBy(jobs, tableOf), alone = i => fresh || (many.get(tableOf(jobs[i])).length < WORTH && many.size > 2);
  let told = 0;
  const done = (i, r) => { out[i] = r; ended(r, list[i]); while (told < jobs.length && out[told]) { each(out[told], jobs[told]); told++; } };
  const lanes = async (list, most, lane) => { let next = 0; await Promise.all(Array.from({ length: Math.min(most, list.length) }, () => lane(() => list[next++]))); };
  await lanes(order.filter(i => !alone(i)), workers, async take => {
    for (let i; (i = take()) !== undefined;) { const { result, died } = await playCopy(jobs[i], jobs[i].big ? 3 * HUNG : HUNG); done(i, result ?? broken(died, jobs[i])); }
  });
  await lanes(order.filter(alone), fresh ? workers : Math.min(workers, workersHere(true)), take => freshLane(take, jobs, done));
  if (!fresh && !keep) dismiss();
  return out;
}

/** About how much work a job is: pages with a canvas, times walkers, times how dear the map is; a generated one is not looked at (`slow`: known to be long). */
function effort({ case: id, run = 0, engine, scenario = casesOf(engine)[id]?.runs[run], slow }) {
  if (!scenario) return slow ? 100 : 30;
  if (scenario.key) return 1 + scenario.map.art.length;
  const { map, seats = ["a"], world = {} } = scenario, vault = typeof map === "string" && map.startsWith("vault");
  return (1 + seats.length) * (vault ? 4 + Math.min(world.heroes ?? 8, 8) + (world.at ? 2 : 0) : 4);
}

const broken = (text, job) => ({ ok: false, fails: [{ rule: "error", text }], soft: [], facts: {}, scenario: ifHere(() => scenarioFor(job)), story: `FAILED\n  error: ${text}` });

async function freshLane(take, jobs, done) {
  for (let i = take(); i !== undefined;) {
    const child = fork(WORKER, [], { execArgv: ["--experimental-vm-modules", "--no-warnings"], serialization: "advanced" });
    try {
      for (let n = 0; n < TABLES && i !== undefined && child.connected; n++, i = take()) done(i, await ask(child, jobs[i]));
    } finally { child.kill("SIGKILL"); }
  }
}

function ask(child, job) {
  return new Promise(resolve => {
    const end = r => { clearTimeout(timer); child.off("message", end); child.off("exit", died); resolve(r); };
    const died = code => end(broken(`the process died (${code})`, job));
    const timer = setTimeout(() => { child.kill("SIGKILL"); end(broken(`still not done after ${HUNG / 1000} s: something loops without end`, job)); }, HUNG);
    child.on("message", end); child.on("exit", died);
    child.send(job);
  });
}
