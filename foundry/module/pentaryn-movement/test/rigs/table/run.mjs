#!/usr/bin/env node
/**
 * The runner of pentaryn-movement's table (make foundry-movement-rig RIG=table ARGS="..."): real Foundry clients and server in memory,
 * (context/foundry/movement-table.md says how it works). A short part of the table runs in the module's own suite.
 *
 *   node run.mjs                               climbs: a glance, then wide, then everything; stops where something new fails
 *     --tier glance|wide|full                    that tier alone
 *     --category doors,stopping [--tier wide]    those categories: all their named cases and 150 generated scenarios each
 *     --cause wall-3f2a                          every case that failed for that cause when last played, or does on record
 *     --fresh                                    unseen seeds, with a tier or a category (says --from, which plays them again)
 *     --seeds 500 [--from 1]                     generated scenarios of the mixed kind (with --category: of that one)
 *     --seed 7 | doors:17 | doors:h17            one, told with its picture (h: on a hard map, judged by the answer key too)
 *     --case V09[,R4-1.2]                        named cases (cases.mjs, history.mjs); or a file: a scenario as JSON, as a failure writes it
 *     --history 1|R4-1,D-4                       bugs the module had, each in the version before its fix (it must show) and in the fix
 *     --key 100 [--from 1]                       so many hard maps, 12 asks on each            --ask 17.4   one of those asks
 *     --big 100 [--from 1]                       so many big maps (100 and 150 squares, full of walls), an ask on each; --seed big:17 one of those
 *     --perf 1|record|<case>                     the speed cases against the stored figures (key/perf.mjs); record writes them
 *     --module <folder>                          another version of the module (a path, or git:<commit>)
 *     --engine old|core                          whose rules: the old engine's (up to 0.12) or the new core's (from 0.13); without it by the
 *                                                module's version. What the module cannot do yet is "not run"
 *     --latency 300 --cpu 0.48                   for every run        --workers 4   --no-shrink   --json
 *     --baseline                                 put the results on record (test/rigs/table/baseline.json, baseline-core.json)
 *     --same 50                                  so many scenarios at a copied table and at one of their own: the same?
 *
 *   node run.mjs proof | time                  the cases against the path system alone, without Foundry; how long one ask takes
 *
 * Many cases end in one page (report.mjs): per category, then the failures by cause with the smallest
 * example. A few are told one by one with a picture, a failing generated one made as small as it goes. A case that is
 * on record as failing, is marked `found`, or fails only like an open bug (FOUND.md, known.mjs) is known. Exits 1 when
 * anything new fails.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { getPriority, loadavg, setPriority } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const TABLE = fileURLToPath(new URL("./", import.meta.url));
// The tools beside this file, by name: this is the one way in.
if (["proof", "time"].includes(process.argv[2])) process.exit(spawnSync(process.execPath, [join(TABLE, `${process.argv[2]}.mjs`), ...process.argv.slice(3)], { stdio: "inherit" }).status ?? 1);
const { whyNot } = await import(`${TABLE}app.mjs`);
if (whyNot()) { console.error(`The table cannot run: ${whyNot()}.`); process.exit(2); }
const [{ casesOf, TIERS, COUNT, jobNamed, jobsOf, kindOfJob, nameOf, generated, named }, { playAll, workersHere }, { dismiss }, { shrink }, { moduleAt }, { HARD, KEYS }, { causeOf, causesOf, grouped }, B, { again, causes, command, notRun, table }, { seeded }, { ENGINES, engineOf }]
  = await Promise.all(["tiers", "pool", "copies", "shrink", "versions", "kinds", "causes", "baseline", "report", "globals", "engine"].map(f => import(`${TABLE}${f}.mjs`)));

const text = { type: "string" }, flag = { type: "boolean" };
const { values: o } = parseArgs({ options: { tier: text, category: text, cause: text, fresh: flag, seeds: text, from: text, seed: text, case: text, history: text, key: text, ask: text, big: text, perf: text, module: text, engine: text, latency: text, cpu: text, workers: text, same: text, baseline: flag, "no-shrink": flag, json: flag } });
const stop = why => { console.error(why); process.exit(2); };
const moduleRoot = o.module ? (o.module.startsWith("git:") ? moduleAt(o.module.slice(4)) : resolve(o.module)) : undefined;
if (o.module && !existsSync(join(moduleRoot ?? "", "module.json"))) stop(`No module in ${o.module}.`);
const engine = o.engine ?? engineOf(moduleRoot ?? join(TABLE, "../../..")), CASES = casesOf(engine), mine = engine === "core" ? { engine } : {}, HERE = join(TABLE, "../../..");
if (!ENGINES.includes(engine)) stop(`No engine "${engine}": ${ENGINES.join(" or ")}.`);
const over = { ...(o.latency ? { latency: Number(o.latency) } : {}), ...(o.cpu ? { cpu: Number(o.cpu) } : {}) }, workers = o.workers ? Number(o.workers) : workersHere();
const kinds = o.category?.split(",") ?? KEYS, odd = kinds.filter(k => !KEYS.includes(k));
if (odd.length) stop(`No category "${odd.join(", ")}". Categories: ${KEYS.join(" ")}`);
if (o.tier && !(o.tier in COUNT)) stop(`No tier "${o.tier}". Tiers: ${TIERS.join(" ")}`);
const HOME = join(TABLE, "../../../../../../.tmp/pentaryn-movement/table"), LAST = join(HOME, "last.json"), extra = [o.engine && `--engine ${o.engine}`, o.module && `--module ${o.module}`, o.latency && `--latency ${o.latency}`, o.cpu && `--cpu ${o.cpu}`].filter(Boolean).map(x => ` ${x}`).join("");
mkdirSync(HOME, { recursive: true });
/** What each case failed of when it was last played here, for --cause: { "": { "doors:17": "wall-3f2a" }, " --module ...": ... }. */
const lasts = existsSync(LAST) ? JSON.parse(readFileSync(LAST, "utf8")) : {}, last = lasts[extra] ??= {};
const say = (...words) => { if (!o.json) console.log(...words); };
const make = (what = "") => command(`${what}${extra}`);

// Every thread is used: whoever sits at this computer goes first.
if (getPriority() < 10) setPriority(10);

const { past } = await import(`${TABLE}past.mjs`);

/* ── playing ── */
// Another line or page speed is another case than the one on record.
const book = Object.keys(over).length ? { ...B.baseline(engine), covers: {}, cases: [], failing: {} } : B.baseline(engine), slow = new Set(book.slow);
const played = new Map(), stale = B.outdated(book, engine);
if (stale) console.error("The scenarios are not the ones on record (the generator has changed): what fails is compared by its cause only. Record anew with --baseline.");
let toldAt = Date.now();
/** How far it is: a line that keeps changing on a terminal, one a minute in a file. */
const line = s => {
  if (process.stderr.isTTY) process.stderr.write(`\r\x1b[K${s}`);
  else if (s && Date.now() - toldAt > 60000) { toldAt = Date.now(); process.stderr.write(`${s}\n`); }
};

/** Play what has not been played yet; resolves to all of these jobs as [{ name, kind, job, result, verdict }]. */
async function run(jobs, { brief = true, each = () => {} } = {}) {
  const todo = jobs.filter(j => !played.has(nameOf(j))), began = Date.now();
  let done = 0, bad = 0;
  await playAll(todo.map(j => ({ ...j, ...mine, over, moduleRoot, brief, slow: slow.has(nameOf(j)) })), { workers, keep: true, ended: r => {
    done++; if (!r.ok && !r.waiting) bad++;
    line(`${done}/${todo.length}  ${(done / ((Date.now() - began) / 1000)).toFixed(1)} a second${bad ? `, ${bad} failed` : ""} `);
  }, each: (result, job) => {
    if (!result.ok && !result.waiting) result.marked = job.found;
    const name = nameOf(job), marked = !!job.found, x = { name, job, result, kind: result.kind ?? kindOfJob(job, result.scenario), verdict: B.verdict(stale && !job.case ? { ...book, covers: {} } : book, name, result, { marked }) };
    played.set(name, x);
    each(x);
  } });
  line("");
  return jobs.map(j => played.get(nameOf(j)));
}

/** The same scenarios at copied tables and at tables of their own: names of those that differ. */
async function same(list) {
  const random = seeded(list.length), jobs = list.map(j => [random(), j]).sort((a, b) => a[0] - b[0]).map(x => x[1]);        // in no order
  const all = jobs.map(j => ({ ...j, ...mine, over, moduleRoot, brief: true })), fresh = await playAll(all, { fresh: true, workers: Math.min(workers, workersHere(true)) }), copied = await run(jobs);
  return jobs.map(nameOf).filter((_, i) => !fresh[i].waiting && (!fresh[i].digest || fresh[i].digest !== copied[i].result.digest));
}
/** The self-checks (table, copies, live-bugs, judge, way, drag and key/core.cases.mjs; test/way/oneway.test.mjs in full): { ok, text }. */
const checks = () => new Promise(done => {
  const child = spawn(process.execPath, ["--experimental-vm-modules", "--no-warnings", "--test-reporter=spec", "--test", ...["table", "copies", "live-bugs", "judge", "way", "drag", "key/core"].map(f => `${f}.cases.mjs`), "../../way/oneway.test.mjs"], { cwd: TABLE, env: { ...process.env, RIG_SELF: "1" } });
  let out = "";
  for (const s of [child.stdout, child.stderr]) s.on("data", d => { out += d; });
  child.on("close", code => done({ ok: !code, text: code ? out : out.split("\n").filter(l => /^[✔﹣]/.test(l)).join("\n") }));
});

/** Everything one page holds. Resolves to whether nothing new failed. */
async function page(title, list, began, notes = []) {
  const failed = list.filter(x => !x.result.ok && !x.result.waiting), waiting = list.filter(x => x.result.waiting), fresh = failed.filter(x => x.verdict === "new"), fixed = list.filter(x => x.verdict === "fixed"), small = new Map(), seconds = (Date.now() - began) / 1000;
  if (!o["no-shrink"] && fresh.length) for (const g of grouped(fresh).slice(0, 5)) {
    const x = g.all.find(y => !y.job.case && !y.job.big);                       // (a big map takes a minute a play)
    if (!x) continue;
    const s = await shrink(x.result, { workers, moduleRoot, most: 45, keep: true }), file = join(HOME, `${g.id}.json`);
    writeFileSync(file, JSON.stringify(s.scenario, null, 1));
    small.set(g.id, { scenario: s.scenario, file });
  }
  const soft = new Map();
  for (const x of list) for (const s of x.result.soft ?? []) soft.set(s.rule, (soft.get(s.rule) ?? 0) + 1);
  const by = [...new Set(fresh.map(x => x.kind))];
  const out = [`## ${title}: ${list.length} cases, ${failed.length} failed, ${fresh.length} of them new${waiting.length ? `, ${waiting.length} not run` : ""}`, "", table(list), "", ...notes,
    ...notRun(list).flatMap(l => [l, ""]),
    failed.length ? causes(list, { small, extra }) : "", ...(fixed.length ? [`Now passing: ${fixed.map(x => x.name).slice(0, 20).join(", ")}${fixed.length > 20 ? ` and ${fixed.length - 20} more` : ""}. Put on record with --baseline.`, ""] : []),
    ...(soft.size ? [`Soft: ${[...soft].map(([k, n]) => `${k} ${n}`).join(", ")}.`, ""] : []),
    ...(by.length ? [`Only what failed: \`${make(`--category ${by.join(",")}`)}\``] : []), `${seconds.toFixed(0)} s, ${(list.length / seconds).toFixed(1)} cases a second, ${workers} workers, load ${loadavg()[0].toFixed(0)}.`].filter((x, i, l) => x || l[i - 1]).join("\n");
  const file = join(HOME, "report.md");
  writeFileSync(file, `# The table\n\n${out}\n`);
  for (const x of list) if (!x.result.waiting) x.result.ok ? delete last[x.name] : last[x.name] = causesOf(x.result).join(" ");
  writeFileSync(LAST, JSON.stringify({ ...lasts, [extra]: last }));
  say(`\n${out}\nThis page: ${file}`);
  return !fresh.length;
}

/** One tier. Resolves to whether nothing new failed. */
async function tier(name, options) {
  const began = Date.now(), deep = name === "wide" || name === "full", jobs = jobsOf(name, { ...options, engine }), notes = [];
  say(`${name}: ${jobs.length} cases${options.from > 1 ? `, unseen (--fresh; again with --from ${options.from})` : ""}`);
  const list = await run(jobs);
  let ok = true;
  if (deep && !options.from) {
    const pick = [...generated(options.kinds, name === "full" ? 4 : 1, 3), ...generated(options.kinds.filter(k => HARD.includes(k)), 1, 3, true)], different = await same(pick);
    notes.push(different.length ? `**A copied table played ${different.length} of ${pick.length} otherwise than one of its own: ${different.join(", ")}.** Nothing else here can be trusted.` : `Copied tables and tables of their own: ${pick.length} of ${pick.length} the same to the millisecond.`, "");
    ok = !different.length;
  }
  if (deep && !options.from && !o.category && !o.module && !o.engine) { const c = await checks(); if (!c.ok) say(c.text); notes.push(`Self-checks: ${c.ok ? "passed" : "**FAILED**"}.`, ""); ok &&= c.ok; }
  if (name === "full" && !options.from && !o.category && !o.module && !o.engine) ok = await bugsItHad(undefined, notes) && ok;
  return (await page(name, list, began, notes)) && ok;
}

/** The bugs the module had, before their fixes and in them (past.mjs). Resolves to whether each is as it should be. */
async function bugsItHad(ids, notes) {
  const h = await past(ids, { workers, keep: true });
  if (!notes || h.wrong.length) say(h.text);
  notes ? notes.push(`${h.sum}.`, "") : say(`\n${h.sum}`);
  return !h.wrong.length;
}

/** A few, one by one. */
async function told(jobs) {
  const began = Date.now(), alone = jobs.length === 1, known = [], bad = [];
  const list = await run(jobs, { brief: false, each: ({ name, job, result: r, verdict }) => {
    if (alone) say(r.story);
    else if (job.case) say(`${r.ok ? "ok    " : r.waiting ? "waits " : verdict === "known" ? "known " : "FAILED"} ${name.padEnd(7)} ${CASES[job.case].title}${job.found ? ` [${job.found}${r.ok ? ": it no longer fails here" : ""}]` : !r.ok && verdict === "known" ? ` [${causeOf(r).id}]` : ""}`);
  } });
  for (const { name, job, result: r, verdict } of list) {
    if (r.ok || r.waiting) continue;
    (verdict === "known" ? known : bad).push(name);
    if (verdict === "known" && !alone) continue;
    if (!alone) say(`\n${name}  ${r.story}`);
    say(`  cause: ${causeOf(r).id}\n  again: ${make(again(name))}`);
    if (job.case || job.file || o["no-shrink"]) continue;
    const small = await shrink(r, { workers, moduleRoot, keep: true }), file = join(HOME, `${name.replace(/\W+/g, "-")}.json`);
    writeFileSync(file, JSON.stringify(small.scenario, null, 1));
    say(`\n  smaller (${small.tried} runs tried): ${JSON.stringify(small.scenario)}\n${small.result.story}\n  again: ${make(`--case ${file}`)}`);
  }
  const ms = list.map(x => x.result.facts?.realMs ?? 0).toSorted((a, b) => a - b), fixed = list.filter(x => x.verdict === "fixed").map(x => x.name), soft = new Map();
  for (const x of list) for (const s of x.result.soft ?? []) soft.set(s.rule, (soft.get(s.rule) ?? 0) + 1);
  say(`\n${list.length} runs, ${bad.length} failed${list.some(x => x.result.waiting) ? `, ${list.filter(x => x.result.waiting).length} not run` : ""}${known.length ? `, ${known.length} known: ${known.map(n => `${n} ${causeOf(played.get(n).result).id}`).join(", ")}` : ""}${fixed.length ? `, ${fixed.length} known to fail but passing: ${fixed.join(", ")}` : ""}; ${((Date.now() - began) / 1000).toFixed(0)} s, a run ${(ms[ms.length >> 1] / 1000).toFixed(1)} s in the middle${soft.size ? `\nto look at (soft): ${[...soft].map(([k, n]) => `${k} ${n}`).join(", ")}` : ""}`);
  return !bad.length;
}

/* ── what to play ── */
const FEW = 60;
const { ASKS } = await import(`${TABLE}key/asks.mjs`), { perf } = await import(`${TABLE}key/perf.mjs`), { HISTORY } = await import(`${TABLE}history.mjs`);
const byName = names => names.map(n => jobNamed(n, engine) ?? stop(`No case "${n}".`));
let good = true;
if (o.same) {
  const each = Math.ceil(o.same / (kinds.length + HARD.length)), jobs = [...generated(kinds, each, Number(o.from ?? 1)), ...generated(HARD.filter(k => kinds.includes(k)), each, Number(o.from ?? 1), true)], different = await same(jobs);
  say(`${jobs.length} scenarios at a copied table and at one of their own: ${jobs.length - different.length} the same to the millisecond${different.length ? `; different: ${different.join(", ")}` : ""}`);
  good = !different.length;
} else if (o.history) {
  const ids = o.history === "1" ? undefined : o.history.split(","), odd = ids?.filter(id => !HISTORY[id]);
  if (odd?.length) stop(`No "${odd.join(", ")}" in history.mjs: ${Object.keys(HISTORY).join(" ")}`);
  good = await bugsItHad(ids);
} else if (o.perf) {
  // A warning, not a failure: a slower figure is for a person to weigh.
  await perf({ record: o.perf === "record", only: ["1", "record"].includes(o.perf) ? null : o.perf.split(";"), moduleRoot, engine, say });
} else if (o.key) {
  const jobs = Array.from({ length: o.key * ASKS }, (_, i) => ({ ask: `${Number(o.from ?? 1) + Math.floor(i / ASKS)}.${(i % ASKS) + 1}` })), began = Date.now();
  good = await page(`${o.key} hard maps`, await run(jobs), began);
} else if (o.big) {
  const jobs = Array.from({ length: Number(o.big) }, (_, i) => ({ big: Number(o.from ?? 1) + i })), began = Date.now();
  good = await page(`${o.big} big maps`, await run(jobs), began);
} else if (o.ask) good = await told(byName([`ask ${o.ask}`]));
else if (o.seed) good = await told(byName([o.seed]));
else if (o.case) good = await told(o.case.split(",").flatMap(id => (CASES[id] ? named([id], engine) : jobNamed(id, engine) ? [jobNamed(id, engine)] : existsSync(id) ? [{ scenario: JSON.parse(readFileSync(id, "utf8")), file: resolve(id) }] : stop(`No case and no file "${id}". Cases: ${Object.keys(CASES).join(" ")}`))));
else if (o.cause) {
  const names = new Set([last, book.failing].flatMap(l => Object.keys(l).filter(n => l[n].split(" ").includes(o.cause) && jobNamed(n, engine))));
  if (!names.size) stop(`Nothing failed for "${o.cause}", when it was last played or on record.`);
  const began = Date.now();
  good = await page(o.cause, await run(byName([...names])), began);
} else if (o.seeds && !o.category) {
  const jobs = Array.from({ length: Number(o.seeds) }, (_, i) => ({ seed: Number(o.from ?? 1) + i })), began = Date.now();
  good = jobs.length <= FEW ? await told(jobs) : await page(`${o.seeds} seeds`, await run(jobs), began);
} else {
  // Numbers nobody has played: far from the fixed ones, and said, so that they can be played again.
  const from = o.from ? Number(o.from) : o.fresh ? 10000 + Math.floor(Math.random() * 400000) : undefined, options = { kinds, from, count: o.seeds ? Number(o.seeds) : undefined };
  if (o.tier || o.category) good = await tier(o.tier ?? "category", options);
  else for (const t of TIERS) {
    good = await tier(t, options);
    if (!good) { say(`Stopped after the ${t} tier.`); break; }
  }
}
if (o.baseline) say(`On record: ${B.record([...played.values()], JSON.parse(readFileSync(join(moduleRoot ?? HERE, "module.json"), "utf8")).version, engine)}`);
if (o.json) console.log(JSON.stringify([...played.values()].map(({ name, kind, verdict, result }) => ({ name, kind, verdict, cause: result.ok || result.waiting ? undefined : causeOf(result).id, ...result }))));
dismiss();
process.exit(good ? 0 : 1);
