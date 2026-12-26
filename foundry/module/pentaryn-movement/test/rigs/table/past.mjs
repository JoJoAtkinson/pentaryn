/** Does the table show the bugs the module had (history.mjs) where they were, and not where they were fixed? run.mjs --history 1 */
import { HISTORY } from "./history.mjs";
import { playAll } from "./pool.mjs";
import { moduleAt } from "./versions.mjs";

const labels = f => `${f.rule}: ${f.text}`, shorter = text => text.split("\n")[0].slice(0, 150);

/** Plays each before its fix and in it: { wrong, gone, text }, the ids that are not as they should be, and those whose commit this checkout does not have (no failure: it is said, as of those that can be shown no more). */
export async function past(ids = Object.keys(HISTORY), { workers, keep, each } = {}) {
  const over = ids.filter(id => HISTORY[id].over);
  ids = ids.filter(id => !HISTORY[id].over);
  const plays = [], gone = [], wrong = [], out = [];
  for (const id of ids) {
    const h = HISTORY[id], at = { before: h.before ?? `${h.fix}~1`, ...(h.firstTry ? { firstTry: h.firstTry } : {}), fix: h.fix }, roots = Object.entries(at).map(([v, rev]) => [v, moduleAt(rev)]);
    if (roots.some(([, root]) => !root)) gone.push(id);
    else for (const [version, root] of roots) h.runs.forEach((_, run) => plays.push({ case: id, run, version, moduleRoot: root }));
  }
  const results = await playAll(plays, { workers, keep, each });
  for (const id of ids.filter(x => !gone.includes(x))) {
    const h = HISTORY[id], of = v => results.filter((_, i) => plays[i].case === id && plays[i].version === v), hits = r => r.fails.map(labels).filter(t => h.shows.test(t));
    const missed = [...of("before"), ...of("firstTry")].filter(r => !hits(r).length), still = of("fix").filter(r => hits(r).length), ok = !missed.length && !still.length;
    if (!ok) wrong.push(id);
    out.push(`${ok ? "caught" : "WRONG "} ${id.padEnd(8)} ${h.title}\n         ${h.before ? h.before : `${h.fix}~1`}: ${shorter(of("before").flatMap(hits)[0] ?? "it does not show")}${still.length ? `\n         ${h.fix}, the fix: ${shorter(hits(still[0])[0])}` : ""}`);
    const other = [...new Set(of("fix").flatMap(r => r.fails.map(labels)).filter(t => !h.shows.test(t)).map(shorter))];
    if (other.length) out.push(`         in the fix, something else: ${other.slice(0, 2).join(" | ")}`);
  }
  const sum = `${ids.length} bugs the module had: ${ids.length - wrong.length - gone.length} show before their fix and not in it${wrong.length ? `, not so: ${wrong.join(", ")}` : ""}${gone.length ? `; not in this checkout: ${gone.join(", ")}` : ""} (${plays.length} runs)${over.map(id => `; ${id} can be shown no more: ${HISTORY[id].over}`).join("")}`;
  return { wrong, gone, sum, text: out.join("\n") };
}
