// Party market tests: the runner. See README.md.
//   node run.mjs setup | reset [case] | teardown [--yes] | fingerprint [--save file] | list | check [--live] | A1 | A1,F2 | A | must | all
//   options: --baseline <file> --browser-url <url> --out <dir> --runs <n> --restart-cmd <command> --force --any-version
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as bot from "./bot.mjs";
import { differences, readBaseline } from "./fingerprint.mjs";
import { CASES, Kit } from "./kit.mjs";
import "./cases-lists.mjs";
import "./cases-trouble.mjs";
import "./cases-party.mjs";
import { GMS, PEOPLE, L } from "./layout.mjs";
import { Person, sleep } from "./people.mjs";
import { connectBrowser } from "../party-stash/lib.mjs";

const argv = process.argv.slice(2), VALUED = ["--baseline", "--browser-url", "--out", "--runs", "--restart-cmd", "--save", "--plans"];
const flag = name => argv.includes(`--${name}`), option = (name, other) => (flag(name) ? argv[argv.indexOf(`--${name}`) + 1] : other);
const [command = "list", second] = argv.filter((a, i) => !a.startsWith("--") && !VALUED.includes(argv[i - 1]));
CASES.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
const plans = option("plans", process.env.MARKET_PLANS ?? "/home/joe/code/pentaryn/context/plans/party-market-2026-12"), baselineFile = option("baseline", join(plans, "baseline.md"));

function list() {
  for (const c of CASES) console.log(`${c.id.padEnd(3)} ${c.must ? "MUST" : "    "} ${(c.needs ?? "").padEnd(4)} ${String(c.minutes).padStart(3)} min  ${c.title}`);
  console.log(`${CASES.length} cases, ${CASES.filter(c => c.must).length} must pass`);
}

/** R against the baseline; prints and answers the differences. */
function compared(was, is, when) {
  const diff = differences(was, is);
  console.log(diff.length ? `R ${when}: ${diff.length} DIFFERENCES\n  ${diff.join("\n  ")}` : `R ${when}: nothing real has changed`);
  return diff;
}

const COMMANDS = {
  list, "--list": list,
  async setup() { const r = await bot.setup(); console.log(r.ok ? `made: ${r.made.join(", ") || "nothing, all was there"}` : r.error); if (r.ok) Object.assign(r, await bot.reset()); console.log(r.ok ? `S0 in ${r.ms} ms` : r.error); return r.ok; },
  async reset() {
    const c = second && CASES.find(x => x.id === second), r = await bot.reset(c?.start ?? {});
    console.log(r.ok ? `${c ? `the start of ${c.id}` : "S0"} in ${r.ms} ms` : r.error);
    return r.ok;
  },
  async teardown() {
    const { found } = await bot.teardown(false);
    console.log("teardown removes:");
    for (const [what, which] of Object.entries(found)) if (which) console.log(`  ${what}: ${which}`);
    if (!Object.values(found).some(Boolean)) { console.log("  nothing"); return true; }
    if (!flag("yes")) { console.log("nothing is removed yet: run it again with --yes"); return true; }
    const r = await bot.teardown(true);
    console.log(r.ok ? "all of it is gone" : `NOT all gone: ${JSON.stringify([r.left, r.stay])}`);
    return r.ok;
  },
  async fingerprint() {
    const now = await bot.fingerprint(), file = option("save");
    if (file) { writeFileSync(file, `${JSON.stringify(now, null, 2)}\n`, { flag: flag("force") ? "w" : "wx" }); console.log(`saved as ${file}; from now on: --baseline ${file}`); return true; }
    return !compared(readBaseline(baselineFile), now, `against ${baselineFile}`).length;
  },
  async check() { return (await import("./check.mjs")).check({ plans, live: flag("live") }); },
};

/** The cases a word names: ids, groups, "must", "all". */
function chosen(words) {
  const ids = words.split(",").flatMap(w => { const hit = CASES.filter(c => w === "all" || (w === "must" && c.must) || c.id === w || c.group === w); if (!hit.length) throw new Error(`no such case or command: ${w} (see list)`); return hit; });
  return [...new Set(ids)];
}

async function run(cases) {
  const out = option("out", join(bot.HERE, "out", new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)));
  mkdirSync(join(out, "shots"), { recursive: true });
  const options = { runs: flag("runs") ? Number(option("runs")) : undefined, restartCmd: option("restart-cmd") }, report = { startedAt: new Date().toISOString(), options, baseline: baselineFile, cases: [] };
  const baseline = readBaseline(baselineFile), first = await bot.fingerprint();
  if (compared(baseline, first, "before the run").length) throw new Error("the world is not what the baseline says. Explain every difference; then save a new one: run.mjs fingerprint --save <file>, and give it with --baseline");
  const was = { base: first.base, more: first.more };       // more than baseline.md holds: History, tokens, scenes (use-cases.md, question 20)
  report.versions = first.versions;
  const old = Object.entries({ "pentaryn-stash": "0.4.0", "pentaryn-dropbin": "0.7.0", "pentaryn-importer": "1.6.0" }).filter(([m, v]) => (first.versions[m] ?? "0").localeCompare(v, "en", { numeric: true }) < 0);
  if (old.length && !flag("any-version")) throw new Error(`the party market is not installed: ${old.map(([m, v]) => `${m} is ${first.versions[m]}, wants ${v}`).join("; ")}`);
  const online = await bot.onBot(`return game.users.filter(u => u.active && !u.name.startsWith("ZZ ") && u.name !== "Claude").map(u => u.name)`, {}, { purpose: "party market tests, read-only: who is online" });
  if (online.length && !flag("force")) throw new Error(`real people are online: ${online.join(", ")}. Run when the table is empty, or with --force; a cut case also needs the Gamemaster's page closed`);
  const setup = await bot.setup();
  if (!setup.ok) throw new Error(`setup: ${setup.error}`);

  const browser = await connectBrowser(option("browser-url", process.env.BROWSER_URL)), people = Object.fromEntries([...Object.keys(PEOPLE).filter(k => k !== "T"), ...Object.keys(GMS)].map(k => [k, new Person(browser, k)]));
  let stopped = null;
  const save = () => {
    writeFileSync(join(out, "results.json"), JSON.stringify(report, null, 2));
    const cell = s => String(s).replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 300);
    writeFileSync(join(out, "results.md"), [`# Party market tests, ${report.startedAt}`, "", `Versions: ${Object.entries(report.versions).map(([m, v]) => `${m} ${v}`).join(", ")}. Baseline: ${baselineFile}.`, "", "| Case | Must | Result | Checks | Seconds | What failed, or why it did not run |", "|---|---|---|---|---|---|",
      ...report.cases.map(c => `| ${c.id} ${cell(c.title)} | ${c.must ? "yes" : ""} | ${c.status} | ${c.checks.filter(x => x.ok).length} of ${c.checks.length} | ${Math.round(c.ms / 1000)} | ${cell(c.checks.filter(x => !x.ok).map(x => `${x.what}: ${JSON.stringify(x.got ?? "")}`).slice(0, 3).join("; ") || c.why || "")} |`), "", ...(stopped ? [`**Stopped:** ${stopped}`, ""] : []),
      "## Notes and console errors", "", ...report.cases.flatMap(c => [...(c.notes ?? []).map(([w, v]) => `- ${c.id}: ${w}: ${cell(JSON.stringify(v))}`), ...c.logs.map(l => `- ${c.id}, console: ${cell(l)}`)]), ""].join("\n"));
  };
  try {
    await people.gm.open();
    if (await people.gm.ev("return game.paused")) { report.paused = true; console.log("the game is paused; the tests leave that as it is"); }
    for (const c of cases) {
      const record = { id: c.id, title: c.title, must: c.must, status: "pass", checks: [], shots: [], notes: [], logs: [], ms: 0 }, began = Date.now(), k = new Kit(c, { people, options, out, record });
      report.cases.push(record);
      console.log(`== ${c.id} ${c.title}`);
      let timer;
      try {
        await Promise.race([(async () => {
          for (const [key, p] of Object.entries(people)) if (p.online && key !== "gm" && !c.online.includes(key)) await p.close();
          if (!people.gm.online) await people.gm.open();
          for (const p of Object.values(people)) p.logs.length = 0;
          await k.restart(c.start);
          await k.come(...c.online);
          await c.run(k);
          await k.still();
        })(), new Promise((_, no) => { timer = setTimeout(() => no(new Error(`longer than ${c.minutes * 2} minutes`)), c.minutes * 120_000); })]);
        if (!record.checks.length) throw new Error("the case checked nothing");
      } catch (err) {
        Object.assign(record, err.skip ? { status: "not run", why: err.message } : { status: "error", why: err.message });
        console.log(`    ${record.status}: ${err.message}`);
        await k.shot("stopped", [...k.here(), "gm"]).catch(() => {});
        if (/^longer than/.test(err.message)) for (const p of Object.values(people)) await p.close();      // its hands must not reach into the next case
      } finally {
        clearTimeout(timer);
      }
      record.logs = Object.values(people).flatMap(p => p.logs.map(l => `${p.label}: ${l}`));
      const ours = record.logs.filter(l => /pentaryn-(stash|dropbin|importer)/.test(l));
      if (ours.length) k.check(false, "no console error of our three modules", ours.slice(0, 5));
      if (record.status === "pass" && record.checks.some(x => !x.ok)) record.status = "FAIL";
      // R: also after a failed case, and it stops the run
      const settings = await bot.onBot(`const now = {}; for (const [key, value] of Object.entries(P.settings)) { if (!game.settings.settings.has("pentaryn-stash." + key)) continue; now[key] = game.settings.get("pentaryn-stash", key); if (now[key] !== value) await game.settings.set("pentaryn-stash", key, value); } return now;`, { settings: L.SETTINGS }, { purpose: "party market tests: the two market settings as the tests want them" }).catch(e => ({ error: e.message }));
      if (settings.error) k.check(false, "the headless GM answers after the case", settings.error);
      const diff = await bot.fingerprint().then(now => compared(was, now, `after ${c.id}`), err => [`the fingerprint could not be read: ${err.message}`]);
      if (diff.length) { k.check(false, "R: nothing real has changed", diff); record.status = "FAIL"; stopped = `after ${c.id} something real is different: ${diff.join("; ")}`; }
      record.ms = Date.now() - began;
      console.log(`   ${record.status}  ${record.checks.filter(x => x.ok).length} of ${record.checks.length} checks, ${Math.round(record.ms / 1000)} s`);
      save();
      if (stopped) break;
    }
  } finally {
    for (const p of Object.values(people)) await p.close();
    await browser.disconnect();
    await sleep(1000);
    const left = await bot.closeLogins().catch(err => [err.message]);
    if (left.length) console.log(`still there: ${left.join(", ")}`);
    const end = await bot.onBot(`const s = game.scenes.get(P.fire), was = s?.getFlag("world", "zzMarketWas") ?? {}; for (const [k, v] of Object.entries(was)) if (game.settings.settings.has("pentaryn-stash." + k) && game.settings.get("pentaryn-stash", k) !== v) await game.settings.set("pentaryn-stash", k, v); return was;`, { fire: L.MAPS.fire.id }, { purpose: "party market tests: the two market settings as they were before the run" }).catch(err => err.message);
    console.log(`market settings as before the run: ${JSON.stringify(end)}`);
    save();
  }
  const bad = report.cases.filter(c => c.status !== "pass"), count = s => report.cases.filter(c => c.status === s).length;
  console.log(`${count("pass")} passed, ${count("FAIL")} failed, ${count("error")} broke off, ${count("not run")} not run. ${join(out, "results.md")}`);
  if (stopped) console.log(`STOPPED: ${stopped}`);
  return !bad.length && !stopped;
}

try {
  const ok = COMMANDS[flag("list") ? "list" : command] ? await COMMANDS[flag("list") ? "list" : command]() : await run(chosen(command));
  process.exit(ok === false ? 1 : 0);
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
