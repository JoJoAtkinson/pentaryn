/** One process of the pool (pool.mjs): plays the jobs it is sent, one after another, and answers with what is worth sending. */
import { createHash } from "node:crypto";
import { story } from "./picture.mjs";
import { Waiting, play } from "./play.mjs";
import { casesOf, kindOfJob, scenarioFor } from "./tiers.mjs";
import { NotHere } from "./vault.mjs";

/** Everything a run did, as one number: two runs with the same did the same, to the millisecond. */
const digestOf = r => createHash("md5").update(JSON.stringify([r.moves, r.end, r.tracks, r.toasts, r.fails, r.soft, r.facts.messages, r.facts.tableMs, r.facts.longestTaskMs])).digest("hex");

/**
 * Play one job: { ok, kind, fails, soft, facts, digest, orders, toasts, end, scenario, story }, with every move and
 * frame unless it is `brief`; a brief one that passes says only that it did. `ready`: at this
 * table (ready.mjs).
 */
export async function playJob(job, { ready } = {}) {
  const { case: id, run = 0, moduleRoot, engine } = job;
  let s, kind = kindOfJob(job, job.scenario);
  try {
    s = scenarioFor(job); kind = kindOfJob(job, s);
    const r = await play(s, { moduleRoot, ready });
    // A case's own complaint about a run that shows a known bug and nothing else is that bug's too.
    const known = r.fails.length && r.fails.every(f => f.known) ? r.fails[0].known : null;
    for (const text of casesOf(engine)[id]?.check?.(r, run) ?? []) { r.ok = false; r.fails.push({ rule: "case", text, known }); }
    const said = { ok: r.ok, kind, fails: r.fails, soft: r.soft, facts: r.facts, digest: digestOf(r) };
    if (job.brief && r.ok) return said;
    const { orders, toasts, start, end, why, moves, jumps, tracks, steps } = r;
    return { ...said, orders, toasts, end, scenario: s, story: story(r), ...(job.brief ? {} : { start, why, moves, jumps, tracks, steps }) };
  } catch (err) {
    // The module cannot do this yet (bind.mjs), or the map is not on this machine (vault.mjs): not run, and neither a pass nor a failure.
    if (err instanceof Waiting || err instanceof NotHere) return { ok: false, waiting: err.what, kind, fails: [], soft: [], facts: {}, scenario: s, story: `NOT RUN: ${err.message}` };
    const text = String(err?.stack ?? err);
    return { ok: false, kind, fails: [{ rule: "error", text }], soft: [], facts: {}, scenario: s, story: `FAILED\n  error: ${text}` };
  }
}

if (process.send) process.on("message", async job => process.send(await playJob(job)));
