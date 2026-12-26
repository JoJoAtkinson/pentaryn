#!/usr/bin/env node
/**
 * Pushes an engine up the extreme mazes until something gives way, and says what it was:
 *
 *   node run.mjs --engine own                              every maze from difficulty 1 up, until it fails
 *     --maze jail,helix   --from 1   --to 6   --seed 1   --asks one,eight,scattered
 *     --time 60           seconds an ask may take            --memory 4096   MB the engine's process may hold
 *     --grow 1.5          each level half as hard again as the last, to get to the limit sooner
 *     --keep              go on past a wrong answer (time and memory always end a maze)
 *     --out limits.json   everything measured
 *
 *   node run.mjs --self                                    the self-tests in full (about a minute); a short part runs with the module's suite
 *   node run.mjs draw|answers|explored|leaps|table ...     the tools beside this file (README.md); an engine: a file, or the name of one in engines/
 *
 * Exit 1 where an answer was wrong, or the engine or the key broke. That time or memory gave way is what is asked for.
 *
 * Each level is three processes of their own, so that nothing is measured but the engine: the key writes the asks, the
 * engine plays them (watched: its memory every 50 ms, its time an ask), the key judges what it wrote down. Time and memory
 * of the key are its own and given apart; where the KEY gives way first the page says so, that is no limit of the engine's.
 */
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Answers, MEDIUM, NAMES, asksOf } from "./asks.mjs";
import { judge, play } from "./judge.mjs";
import { MAZES, make } from "./mazes.mjs";
import { GRID } from "./walls.mjs";

const ME = fileURLToPath(import.meta.url), MB = 1048576;
/** The set's other tools, by name: run.mjs is the one way in. */
const TOOLS = ["draw", "answers", "explored", "leaps", "table"];
if (process.argv[1] === ME && TOOLS.includes(process.argv[2])) process.exit(spawnSync(process.execPath, ["--experimental-vm-modules", "--no-warnings", fileURLToPath(new URL(`${process.argv[2]}.mjs`, import.meta.url)), ...process.argv.slice(3)], { stdio: "inherit" }).status ?? 1);
if (process.argv[1] === ME && process.argv[2] === "--self") process.exit(spawnSync(process.execPath, ["--test", "--test-reporter=spec", ...["extreme", "plan"].map(f => fileURLToPath(new URL(`${f}.test.mjs`, import.meta.url)))], { stdio: "inherit", env: { ...process.env, RIG_SELF: "1" } }).status ?? 1);
/** An engine by its name in engines/, or a file. */
export const engineFile = v => (/^\w+$/.test(v) ? fileURLToPath(new URL(`engines/${v}.mjs`, import.meta.url)) : resolve(v));
// JSON has no Infinity.
const pack = v => JSON.stringify(v, (k, x) => (x === Infinity ? "far" : x)), unpack = text => JSON.parse(text, (k, x) => (x === "far" ? Infinity : x));
// A line caught half written is not a line yet.
const lines = file => { try { return readFileSync(file, "utf8").split("\n").filter(Boolean).flatMap(l => { try { return [unpack(l)]; } catch { return []; } }); } catch (e) { if (e.code === "ENOENT") return []; throw e; } };

const PARTS = {
  asks({ name, difficulty, seed, asks, dir }) {
    const map = make(name, difficulty, seed);
    writeFileSync(join(dir, "asks"), pack({ asks: asksOf(map, new Answers(map), asks), about: { ...map.about, width: map.width / GRID, height: map.height / GRID, walls: map.walls.length } }));
  },
  async play({ name, difficulty, seed, dir, engine }) {
    const map = make(name, difficulty, seed), { asks } = unpack(readFileSync(join(dir, "asks"), "utf8")), { default: it } = await import(engine), note = v => appendFileSync(join(dir, "times"), `${pack(v)}\n`);
    globalThis.gc?.();
    note({ ready: true, rss: process.memoryUsage().rss });
    // Which ask is on, in a file of its own: the watcher reads it twenty times a second.
    for (const ask of asks) {
      writeFileSync(join(dir, "now"), pack({ begin: ask.id, at: Date.now() })); const orders = await play(it, map, ask, MEDIUM), most = k => Math.round(Math.max(...orders.map(o => o[k])));
      // The ways of one ask can be a hundred megabytes: each in a file of its own.
      writeFileSync(join(dir, `ways-${ask.id}`), pack(orders)); note({ id: ask.id, sheetMs: most("sheetMs"), planMs: most("planMs") });
    }
    rmSync(join(dir, "now"), { force: true }); note({ done: true });
  },
  judge({ name, difficulty, seed, dir }) {
    const map = make(name, difficulty, seed), answers = new Answers(map);
    for (const { id } of lines(join(dir, "times"))) if (id) appendFileSync(join(dir, "judged"), `${pack({ id, ...judge(map, answers, unpack(readFileSync(join(dir, `ways-${id}`), "utf8"))) })}\n`);
  },
};

const scoped = spawnSync("systemd-run", ["--user", "--scope", "-q", "-p", "MemoryMax=64M", "true"], { stdio: "ignore" }).status === 0;

/** One process: { gave: null | "time" | "memory" | "crash", why, peak }. `late()`: is it over its time? */
function child(part, job, memory, late) {
  return new Promise(done => {
    const node = [process.execPath, `--max-old-space-size=${memory}`, "--expose-gc", ME, "--part", part, pack(job)];
    // The hard limit is the kernel's where there is one; the scope is the process itself, so its pid is the child's.
    const run = scoped ? ["systemd-run", "--user", "--scope", "-q", "-p", `MemoryMax=${memory + 512}M`, "-p", "MemorySwapMax=0", ...node] : node;
    const p = spawn(run[0], run.slice(1), { stdio: ["ignore", "inherit", "pipe"] });
    let peak = 0, gave = null, said = "";
    p.stderr.on("data", d => { said = (said + d).slice(-4000); });
    const watch = setInterval(() => {
      let rss = 0;
      try { rss = Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${p.pid}/status`, "utf8"))?.[1] ?? 0) / 1024; } catch { /* gone, or no /proc */ }
      peak = Math.max(peak, rss);
      if (!gave && rss > memory) gave = "memory"; else if (!gave && late()) gave = "time"; else return;
      p.kill("SIGKILL");
    }, 50);
    p.on("close", (code, signal) => {
      clearInterval(watch);
      if (!gave && (code || signal)) gave = /heap out of memory|Array buffer allocation failed|Invalid array length|Map maximum size|Set maximum size/.test(said) || signal === "SIGKILL" || code === 137 ? "memory" : "crash";
      done({ gave, peak, why: gave === "crash" ? (said.split("\n").find(l => /^\s*\w*Error\b/.test(l)) ?? said.trim().split("\n").at(-1)) : null });
    });
  });
}

/** One maze at one difficulty. */
export async function level({ name, difficulty, seed = 1, asks = NAMES, engine, time = 60, memory = 4096 }) {
  const dir = mkdtempSync(join(tmpdir(), "extreme-")), job = { name, difficulty, seed, asks, dir, engine: pathToFileURL(resolve(engine)).href }, out = { name, difficulty, seed, gave: null, asks: [] };
  const clock = limit => { const t = Date.now(); return () => Date.now() - t > limit * 1000; };
  try {
    const t0 = Date.now(), first = await child("asks", job, 5120, clock(1800));
    if (first.gave) return { ...out, gave: "key", why: `the key: ${first.gave} ${first.why ?? ""}` };
    const { about } = unpack(readFileSync(join(dir, "asks"), "utf8"));
    Object.assign(out, { about, keySeconds: (Date.now() - t0) / 1000 });
    // An ask's time runs from the line that says it began.
    const played = await child("play", job, memory, () => { const [l] = lines(join(dir, "now")); return !!l && Date.now() - l.at > time * 1000; });
    const did = lines(join(dir, "times")), [last] = lines(join(dir, "now"));
    out.peakMB = Math.round(played.peak); out.bareMB = Math.round((did[0]?.rss ?? 0) / MB);
    out.asks = did.filter(p => p.id);
    // It ended, and nothing went wrong, and it was not through: the engine's own process.exit.
    if (!played.gave && !did.some(l => l.done)) Object.assign(played, { gave: "crash", why: "the engine ended the process before it was through" });
    const { gave, why } = await child("judge", job, 5120, clock(1800)), judged = lines(join(dir, "judged"));
    for (const a of out.asks) Object.assign(a, judged.find(j => j.id === a.id) ?? { wrong: null });
    const bad = out.asks.find(a => a.wrong?.length), odd = out.asks.find(a => a.key?.length);
    if (played.gave) Object.assign(out, { gave: played.gave, at: last?.begin ?? null, why: played.why });
    else if (bad) Object.assign(out, { gave: "wrong", at: bad.id, why: bad.wrong[0] });
    else if (odd) Object.assign(out, { gave: "key", at: odd.id, why: odd.key[0] });
    // Silence is not success: every ask must have been played and judged.
    else if (gave || out.asks.length < asks.length || out.asks.some(a => !a.wrong)) Object.assign(out, { gave: "key", why: `the key's judge: ${gave ?? `${out.asks.filter(a => a.wrong).length} of ${asks.length} asks judged`} ${why ?? ""}` });
    return out;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

export function row(l) {
  const most = k => Math.max(0, ...l.asks.map(a => a[k] ?? 0)), notes = l.asks.flatMap(a => a.notes ?? []);
  return `${l.name.padEnd(12)}${String(l.difficulty).padStart(3)}  ${(l.about ? `${l.about.width} x ${l.about.height}` : "").padEnd(11)}${String(l.about?.walls ?? "").padStart(8)} walls  sheet ${String(most("sheetMs")).padStart(6)} ms  plan ${String(most("planMs")).padStart(7)} ms  ${String(l.peakMB ?? "").padStart(5)} MB  x${most("ratio").toFixed(2)}  ${l.gave ? `GAVE WAY: ${l.gave}${l.at ? ` at "${l.at}"` : ""}${l.why ? `, ${l.why}` : ""}` : "ok"}${notes.length ? `; ${notes.length} to note: ${notes[0]}` : ""}`;
}

async function main() {
  const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
  const all = [], to = +arg("to", Infinity), save = () => { if (arg("out")) writeFileSync(arg("out"), pack({ engine: arg("engine"), memory: +arg("memory", 4096), time: +arg("time", 60), levels: all })); };
  for (const name of arg("maze", Object.keys(MAZES).join()).split(",")) for (let d = +arg("from", 1); d <= to; d = Math.max(d + 1, Math.round(d * +arg("grow", 1)))) {
    const l = await level({ name, difficulty: d, seed: +arg("seed", 1), asks: arg("asks", NAMES.join()).split(","), engine: engineFile(arg("engine", "own")), time: +arg("time", 60), memory: +arg("memory", 4096) });
    all.push(l); save(); console.log(row(l));
    if (["wrong", "crash", "key"].includes(l.gave)) process.exitCode = 1;
    if (l.gave && !(l.gave === "wrong" && process.argv.includes("--keep"))) break;
  }
}

if (process.argv[1] === ME) {
  if (process.argv[2] === "--part") await PARTS[process.argv[3]](unpack(process.argv[4]));
  else await main();
}
