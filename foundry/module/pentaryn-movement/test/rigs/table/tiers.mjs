/**
 * How much is played: a glance on every change, a category while working on it, a wide sample of all, and everything.
 * The numbers are fixed, so a tier plays the same cases every time, and each holds the one before it.
 *
 * A job is { case, run }, { kind, n } (`hard`: on a hard map), { seed }, { ask } or { big } (pool.mjs); its name ("V09.3",
 * "doors:17", "doors:h17", "seed 48", "ask 17.4") is what the baseline and the reports call it by. With `engine: "core"` (engine.mjs)
 * the same job is the case as the new core's rules have it (convert.mjs); the core's tiers hold cases of its own besides.
 */
import { CASES as NOW } from "./cases.mjs";
import { convertCases, toCore } from "./convert.mjs";
import { CORE_CASES } from "./core-cases.mjs";
import { scenarioOf } from "./gen.mjs";
import { HISTORY } from "./history.mjs";
import { ask, bigAsk } from "./key/asks.mjs";
import { HARD, KEYS, askIn, kindOf, kindOfCase, scenarioIn } from "./kinds.mjs";
import { PINNING } from "./worlds.mjs";

/** Every named case, and the bugs the module had, by their own names. */
export const CASES = { ...NOW, ...HISTORY };
let core = null;
/** The named cases an engine is held to. */
export const casesOf = engine => (engine === "core" ? core ??= { ...convertCases(CASES), ...CORE_CASES } : CASES);
/** Generated scenarios per category, and those of them on hard maps in the categories that have some. */
export const COUNT = { glance: 2, wide: 35, category: 150, full: 715 };
export const HARD_COUNT = { glance: 1, wide: 15, category: 60, full: 200 };
export const TIERS = ["glance", "wide", "full"];
/** The named cases of the glance: short ones, and one of each thing that broke before. */
const GLANCE = ["V03.1", "V05.4", "V07.1", "V09.1", "V12.1", "V15.1", "V16.1", "V18.1", "V19.1", "V20.1", "V24.1", "V25.1", "DOOR.1", "MARKS.2", "MOUTH.1", "TWICE.1"];
/** ... and of the core's own. */
const CORE_GLANCE = ["NOGM.1", "GMBACK.1", "CAT.1", "TWOENDS.1", "SIX.1", "GAP.1", "OFFWALL.1", "BELL.1", "TRIAL.1", "HEIGHT.1", "CLOCK.1", "DARKDOOR.1", "STOPCOST.1"];

/** What a job plays. */
export function scenarioFor({ case: id, run = 0, kind, n, hard, seed, ask: asked, big, scenario, engine, over = {} }) {
  const mine = casesOf(engine)[id]?.runs[run] ?? scenario, made = () => (big ? bigAsk(big) : kind ? (hard ? askIn : scenarioIn)(kind, n) : asked ? ask(asked) : scenarioOf(seed));
  return { ...(mine ?? (engine === "core" ? toCore(made()) : made())), ...over };
}
/** What its table has to be made ready with, when that is not the usual (Ready.make). */
export function kitOf({ case: id, run = 0, scenario, engine }) {
  const s = casesOf(engine)[id]?.runs[run] ?? scenario, others = s?.others ?? [], isCore = (s?.engine ?? engine) === "core";
  return others.length || isCore ? { others, settings: isCore ? PINNING : {} } : undefined;
}
export const nameOf = j => (j.case ? `${j.case}.${j.run + 1}` : j.kind ? `${j.kind}:${j.hard ? "h" : ""}${j.n}` : j.seed !== undefined ? `seed ${j.seed}` : j.ask ? `ask ${j.ask}` : j.big ? `big:${j.big}` : j.file ?? "a scenario");
export const kindOfJob = (j, scenario) => (j.case ? kindOfCase(j.case, casesOf(j.engine)[j.case]) : j.kind ?? (scenario ? kindOf(scenario) : null));

export const named = (ids, engine) => ids.flatMap(id => casesOf(engine)[id].runs.map((s, run) => ({ case: id, run, found: s.found ?? casesOf(engine)[id].found, ...withEngine(engine) })));
const withEngine = engine => (engine === "core" ? { engine } : {});
export const generated = (kinds, count, from = 1, hard = false) => Array.from({ length: count }, (_, i) => kinds.map(kind => ({ kind, n: from + i, ...(hard ? { hard } : {}) }))).flat();

/** The jobs of a tier, or of "category", for these categories. `from`: other numbers than the fixed ones (FRESH). `count`: another number of them. */
export function jobsOf(tier, { kinds = KEYS, from = 1, count = COUNT[tier], engine } = {}) {
  // (`now`: why the module of today is not held to it.)
  const all = casesOf(engine), cases = named(Object.keys(all).filter(id => !all[id].now), engine).filter(j => kinds.includes(kindOfJob(j)) && (tier !== "glance" || GLANCE.includes(nameOf(j)) || CORE_GLANCE.includes(nameOf(j))));
  const hard = Math.ceil(count * HARD_COUNT[tier] / COUNT[tier]);
  return [...(from === 1 ? cases : []), ...[...generated(kinds, count, from), ...generated(kinds.filter(k => HARD.includes(k)), hard, from, true)].map(j => ({ ...j, ...withEngine(engine) }))];
}

/** A job by its name. */
export function jobNamed(name, engine) {
  const job = jobOf(name, engine);
  return job && { ...job, ...withEngine(engine) };
}
function jobOf(name, engine) {
  const [, kind, hard, n] = /^([a-z]+):(h?)(\d+)$/.exec(name) ?? [], [, id, run] = /^(.+)\.(\d+)$/.exec(name) ?? [], seed = /^(?:seed )?(\d+)$/.exec(name)?.[1], asked = /^(?:ask )?(\d+\.\d+)$/.exec(name)?.[1];
  if (/^big:\d+$/.test(name)) return { big: Number(name.slice(4)) };
  if ((hard ? HARD : KEYS).includes(kind)) return { kind, n: Number(n), ...(hard ? { hard: true } : {}) };
  if (casesOf(engine)[id]?.runs[run - 1]) return named([id], engine)[run - 1];
  return seed ? { seed: Number(seed) } : asked ? { ask: asked } : null;
}
