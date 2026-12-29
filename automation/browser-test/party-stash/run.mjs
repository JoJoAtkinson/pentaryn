// Party stash suite: the runner. See README.md.
//   node run.mjs [all | L1,L4,L7a] [--list] [--runs 50] [--stop-bot] [--keep] [--force] [--guard <script>] [--browser-url http://…:9334] [--out <dir>]
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CASES } from "./case-kit.mjs";
import "./cases.mjs";
import "./cases-findings.mjs";
import "./cases-review.mjs";
import "./cases-follow.mjs";
import "./cases-market.mjs";
import { CELLAR, HERE, LAYOUT, KEYS, Gm, Player, WRITER, connectBrowser, docsOn, sleep, waitFor } from "./lib.mjs";

const argv = process.argv.slice(2);
const flag = name => argv.includes(`--${name}`);
const option = (name, fallback) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : fallback);
const valued = ["--runs", "--browser-url", "--out", "--bot", "--guard"];
const selection = argv.find((a, i) => !a.startsWith("--") && !valued.includes(argv[i - 1])) ?? "all";

if (flag("list")) {
  for (const c of CASES) console.log(`${c.id.padEnd(5)} ${c.online.join("")} ${c.title}`);
  console.log(`${CASES.length} cases`);
  process.exit(0);
}
const wanted = selection === "all" ? CASES.map(c => c.id) : selection.split(",");
const unknown = wanted.filter(id => !CASES.some(c => c.id === id));
if (unknown.length) { console.error(`unknown case(s): ${unknown.join(", ")} (see --list)`); process.exit(2); }

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const out = option("out", join(HERE, "out", stamp));
const shots = join(out, "shots");
mkdirSync(shots, { recursive: true });

const guard = option("guard", process.env.FOUNDRY_GUARD ?? null);

const options = {
  runs: Number(option("runs", 50)),
  stopBot: flag("stop-bot"),
  bot: option("bot", "Claude"),
  /** Restart the headless GM without waiting: until it is back nobody is GM. Resolves when the restart command is done. */
  restartBot: () => {
    const [cmd, ...args] = guard ? [guard, "bot", "stash"] : ["systemctl", "--user", "restart", "foundry-headless-gm"];
    console.log(`  headless GM: ${[cmd, ...args].join(" ")}`);
    return new Promise((done, no) => spawn(cmd, args, { stdio: "ignore" }).on("error", no).on("exit", code => (code ? no(new Error(`the bot restart ended with ${code}`)) : done())));
  },
};
// The server is shared: `<guard> epoch` prints something that changes with every restart of the server or the bot, `<guard> wait` returns when both are up.
// A case that a restart hit is thrown away and repeated: neither a pass nor a failure.
const epoch = () => (guard ? execFileSync(guard, ["epoch"]).toString().trim() : "");
const waitUp = () => { if (guard) execFileSync(guard, ["wait"], { stdio: "ignore", timeout: 480_000 }); };

const report = { startedAt: new Date().toISOString(), selection, options: { runs: options.runs, stopBot: options.stopBot }, cases: [] };
const save = () => {
  report.summary = report.cases.reduce((s, c) => ({ ...s, [c.status]: (s[c.status] ?? 0) + 1 }), { pass: 0, fail: 0, error: 0, skip: 0 });
  writeFileSync(join(out, "results.json"), JSON.stringify(report, null, 2));
};

const browser = await connectBrowser(option("browser-url"));
const gm = new Gm(browser);
const players = Object.fromEntries(KEYS.map(k => [k, new Player(browser, k)]));
let wasPaused = false;

async function preflight() {
  try {
    await gm.open();
  } catch (err) {
    throw new Error(`cannot log in as "${LAYOUT.gm.name}" (${err.message}). First run setup.js once as the headless GM: paste it into mcp__foundry__eval-js, then run this again.`);
  }
  const state = await gm.ev(`return {
    world: game.world.id, core: game.version, system: game.system.version,
    modules: Object.fromEntries(["pentaryn-stash", "pentaryn-pins", "pentaryn-dropbin", "item-piles", "pentaryn-movement"].map(id => [id, game.modules.get(id)?.active ? game.modules.get(id).version : null])),
    online: game.users.filter(u => u.active).map(u => ({ name: u.name, gm: u.isGM })),
    pinning: game.settings.get("pentaryn-pins", "pinning"), paused: game.paused,
    renderer: (() => { const g = document.createElement("canvas").getContext("webgl2"); const e = g?.getExtension("WEBGL_debug_renderer_info"); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : null; })() };`);
  Object.assign(report, { world: state.world, core: state.core, system: state.system, modules: state.modules, renderer: state.renderer, load: readFileSync("/proc/loadavg", "utf8").trim() });
  for (const id of ["pentaryn-stash", "pentaryn-pins", "pentaryn-dropbin", "item-piles"]) if (!state.modules[id]) throw new Error(`module ${id} is not active in ${state.world}`);
  if (state.pinning !== true) throw new Error("pentaryn-pins pinning is off; the suite does not change that world setting");
  const real = state.online.filter(u => !u.name.startsWith("ZZ ") && u.name !== options.bot);
  if (real.length && !flag("force")) throw new Error(`real users are online: ${real.map(u => u.name).join(", ")}. Run when the table is empty, or pass --force.`);
  const setup = await gm.run("setup");
  if (!setup?.ok) throw new Error(`setup.js: ${setup?.error}`);
  wasPaused = state.paused;
  if (wasPaused) await gm.ev("await game.togglePause(false, { broadcast: true }); return true");
  const first = await gm.run("reset", {});
  if (!first?.ok) throw new Error(`reset.js: ${first?.error}`);
  const gmState = await gm.ev(`
    const writer = ${WRITER}, active = writer?.name ?? null;
    try {
      await writer.query("pentaryn-stash.tell", { actor: "Actor." + A, dryRun: true, requestId: foundry.utils.randomID(), at: Date.now() }, { timeout: 8000 });
      return { active, ok: true };
    } catch (err) { return { active, ok: false, error: String(err.message ?? err) }; }`, LAYOUT.users.A.hero);
  report.activeGM = gmState.active;
  if (!gmState.ok) throw new Error(`the active GM (${gmState.active}) does not answer pentaryn-stash: ${gmState.error}. Restart the headless GM after installing the module (make foundry-headless-restart).`);
}

/** Put the world into the case's start state and wait until every logged-in player's client has it. */
async function prepare(c) {
  const spec = c.spec();
  const fx = await gm.run("reset", spec);
  if (!fx?.ok) throw new Error(`reset.js: ${fx?.error}`);
  for (const k of c.online) {
    const p = players[k];
    if (!p.online) await p.open();
    const at = spec.heroes?.[k]?.at;
    const scene = Array.isArray(at) && !Array.isArray(at[0]) ? LAYOUT.scenes[at[0]].id : CELLAR;
    await p.closeWindows();
    await p.view(scene);
    const want = Object.fromEntries(KEYS.map(h => [LAYOUT.users[h].hero, fx.ids[h]]));
    await waitFor(() => p.ev(`return Object.entries(A.want).every(([id, ids]) => [...game.actors.get(id).items.keys()].sort().join() === ids) && canvas.ready && canvas.scene?.id === A.scene`, { want, scene }), `${p.label} to have the start state`, { timeout: 20_000 });
    await p.ev("canvas.tokens.releaseAll(); return true");
    await p.clearMarks();
  }
  await sleep(700);
  return fx;
}

/** One case, repeated while a restart of the shared server hits it. */
async function runCase(c) {
  for (let n = 1; ; n++) {
    waitUp();
    const before = epoch();
    const record = await attempt(c);
    const now = epoch();
    // L11 --stop-bot restarts the bot itself: only the server's part counts there
    const part = e => (c.id === "L11" && options.stopBot ? e.split("-")[0] : e);
    if (part(now) === part(before)) return;
    report.cases.splice(report.cases.indexOf(record), 1);
    (report.interrupted ??= []).push({ id: c.id, status: record.status });
    console.log(`== ${c.id} thrown away: the server or its GM bot was restarted meanwhile (${n})`);
    save();
    if (n === 5) throw new Error(`${c.id} was interrupted five times`);
    for (const p of Object.values(players)) await p.close();
    await gm.close();
  }
}

async function attempt(c) {
  const record = { id: c.id, title: c.title, status: "pass", checks: [], notes: {}, screenshots: [], ms: 0 };
  report.cases.push(record);
  const started = Date.now();
  console.log(`\n== ${c.id} ${c.title}`);
  const extra = [];
  const shot = async (label, keys = c.online) => {
    for (const k of keys) {
      const file = await players[k]?.screenshot(join(shots, `${c.id}-${label}-${k}.png`));
      if (file) record.screenshots.push(file);
    }
  };
  let writer = null;
  const setWriter = name => gm.ev(`await game.settings.set("pentaryn-stash", "writer", A); return true`, name);
  const t = {
    options, gm, fx: null,
    p: k => players[k],
    client: kind => { const client = new Gm(browser, LAYOUT[kind]); extra.push(client); return client; },
    /** This login writes for the stash until the case ends. */
    writer: async name => { writer ??= await gm.ev(`return game.settings.get("pentaryn-stash", "writer")`); await setWriter(name); await sleep(300); },
    docs: () => docsOn(gm.online ? gm : players[c.online.find(k => players[k].online)]),
    reset: () => prepare(c),
    check: (ok, what, detail) => {
      record.checks.push(ok ? { ok: true, what } : { ok: false, what, detail: detail ?? null });
      if (!ok) { record.status = "fail"; console.log(`  FAIL ${what}`, JSON.stringify(detail ?? null).slice(0, 600)); }
    },
    get failed() { return record.checks.some(x => !x.ok); },
    note: (key, value) => { record.notes[key] = value; console.log(`  note ${key}: ${JSON.stringify(value)}`); },
    skip: why => { if (record.status === "pass") record.status = "skip"; record.notes.skipped = why; console.log(`  SKIP ${why}`); },
    shot,
    shotFile: label => { const file = join(shots, `${c.id}-${label}.png`); record.screenshots.push(file); return file; },
  };
  try {
    for (const [k, p] of Object.entries(players)) if (!c.online.includes(k) && p.online) await p.close();
    if (!gm.online) await gm.open();
    await gm.closeWindows();
    for (const p of Object.values(players)) p.logs.length = 0;
    t.fx = await prepare(c);
    let timer;
    await Promise.race([c.run(t), new Promise((_, no) => { timer = setTimeout(() => no(new Error("the case ran out of time")), c.timeoutMs ?? 300_000); })]).finally(() => clearTimeout(timer));
    await shot("end");
  } catch (err) {
    record.status = "error";
    record.error = String(err?.stack ?? err).slice(0, 2000);
    console.log(`  ERROR ${err?.message ?? err}`);
    await shot("error");
    for (const k of c.online) if (players[k].online) record.notes[`${k}Toasts`] = await players[k].toasts().catch(() => null);
    // a page in an unknown state is not reused
    for (const p of Object.values(players)) await p.close();
  } finally {
    for (const client of extra) await client.close();
    if (writer !== null) await (gm.online ? Promise.resolve() : gm.open()).then(() => setWriter(writer)).catch(err => console.log(`  the setting writer is not back at "${writer}": ${err.message}`));
    record.pageErrors = Object.fromEntries(c.online.filter(k => players[k].logs.length).map(k => [k, players[k].logs.slice(-10)]));
    record.ms = Date.now() - started;
    record.at = new Date(started).toISOString();
    // whose client carried the writes out: other jobs' GM pages come and go on the shared server
    record.activeGM = gm.online ? await gm.ev(`return ${WRITER}?.name ?? null`).catch(() => null) : null;
    console.log(`== ${c.id} ${record.status.toUpperCase()} (${record.checks.filter(x => x.ok).length}/${record.checks.length} checks, ${Math.round(record.ms / 1000)} s)`);
    save();
  }
  return record;
}

let exit = 1;
// Cut off (a timeout, Ctrl-C): close our own pages, so no test player stays connected. The documents stay for teardown.js.
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, async () => {
  await Promise.race([Promise.all([...Object.values(players), gm].map(p => p.close())), new Promise(r => setTimeout(r, 5000))]);
  process.exit(130);
});

try {
  waitUp();
  await preflight();
  for (const c of CASES.filter(c => wanted.includes(c.id))) await runCase(c);
  save();
  console.log(`\n${JSON.stringify(report.summary)}  results: ${join(out, "results.json")}`);
  exit = report.summary.fail || report.summary.error ? 1 : 0;
} catch (err) {
  report.fatal = String(err?.message ?? err);
  console.error(`suite stopped: ${report.fatal}`);
  save();
} finally {
  for (const p of Object.values(players)) await p.close();
  try {
    if (report.world) {
      if (!gm.online) await gm.open();
      if (wasPaused) await gm.ev("await game.togglePause(true, { broadcast: true }); return true");
      if (flag("keep")) console.log("--keep: the ZZ Stash documents stay; remove them with teardown.js");
      else {
        const gone = await gm.run("teardown", { keepUser: LAYOUT.gm.id });
        report.teardown = gone;
        save();
        console.log(`teardown: ${gone?.ok ? "done" : "INCOMPLETE " + JSON.stringify(gone?.left)}. The user "${LAYOUT.gm.name}" cannot delete itself: run teardown.js once through mcp__foundry__eval-js to remove it.`);
      }
    }
  } catch (err) {
    console.error(`teardown failed (${err.message}): run teardown.js through mcp__foundry__eval-js`);
  }
  await gm.close();
  browser.disconnect();   // the Chrome is shared: never closed
  process.exit(exit);
}
