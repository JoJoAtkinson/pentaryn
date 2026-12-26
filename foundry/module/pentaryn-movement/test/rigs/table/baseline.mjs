/**
 * What is expected of every case (baseline.json): the names of those that fail, each with its causes ("found-3 wall-aa58",
 * the worst first); all others up to `covers` pass. One that fails for a cause not on its record is a new failure.
 * The new core has a record of its own (baseline-core.json). A case the module cannot play yet is on none: "waiting".
 * A run is held against it: newly failing, newly passing, unchanged. Recorded with --baseline.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { causesOf } from "./causes.mjs";
import { toCore } from "./convert.mjs";
import { HARD, KEYS, askIn, scenarioIn } from "./kinds.mjs";
import { noVault } from "./vault.mjs";

const fileOf = engine => fileURLToPath(new URL(engine === "core" ? "baseline-core.json" : "baseline.json", import.meta.url));
const EMPTY = { version: null, scenarios: null, covers: {}, cases: [], failing: {}, slow: [] };
export const baseline = engine => (existsSync(fileOf(engine)) ? { ...EMPTY, ...JSON.parse(readFileSync(fileOf(engine), "utf8")) } : structuredClone(EMPTY));
/** Changes when the generator does: then "doors:17" is another scenario than the one on record. Null where the vault is missing, which some of them are on: nobody can tell. */
const scenarios = engine => noVault() ? null : createHash("md5").update(JSON.stringify([...KEYS.flatMap(k => [1, 2].map(n => scenarioIn(k, n))), ...HARD.flatMap(k => [1, 2].map(n => askIn(k, n)))].map(s => (engine === "core" ? toCore(s) : s)))).digest("hex");
export const outdated = (b, engine) => { const now = scenarios(engine); return !!b.scenarios && !!now && b.scenarios !== now; };

/** A generated case: "doors:17", "doors:h17". */
const SERIES = /^([a-z]+:h?)(\d+)$/;
/** Is this case on record? */
const covered = (b, name) => { const [, row, n] = SERIES.exec(name) ?? []; return n ? Number(n) <= (b.covers[row] ?? 0) : b.cases.includes(name); };

/** The causes on record of a case that fails. */
export const onRecord = (b, name) => b.failing[name]?.split(" ") ?? [];

/** "new" (fails and did not, or of something else than before), "known" (failed before, of this), "fixed" (did, and passes) or "ok". */
export function verdict(b, name, result, { marked = false } = {}) {
  if (result.waiting) return "waiting";
  const was = onRecord(b, name), on = covered(b, name);
  if (result.ok) return was.length || marked ? "fixed" : "ok";
  const now = causesOf(result), all = on ? null : new Set(Object.values(b.failing).flatMap(x => x.split(" ")));
  return now.every(id => (on ? was.includes(id) : id.startsWith("found-") || all.has(id)) || (marked && id.startsWith("found-"))) ? "known" : "new";
}

/** Put these results on record: [{ name, result }]. What was not played stays as it was. */
export function record(all, version, engine) {
  const list = all.filter(x => !x.result.waiting), FILE = fileOf(engine), old = baseline(engine), now = scenarios(engine) ?? old.scenarios, b = old.scenarios === now || !old.scenarios ? old : structuredClone(EMPTY), cases = new Set(b.cases);
  const played = new Map(list.map(x => [x.name, x.result]));
  for (const [name, r] of played) {
    delete b.failing[name];
    if (!r.ok) b.failing[name] = causesOf(r).join(" ");
    if (!SERIES.test(name)) cases.add(name);
  }
  for (const row of [...KEYS.map(k => `${k}:`), ...HARD.map(k => `${k}:h`)]) { let n = b.covers[row] ?? 0; while (played.has(`${row}${n + 1}`)) n++; b.covers[row] = n; }
  const ms = [...played].map(([name, r]) => [name, r.facts?.realMs ?? 0]).filter(([name]) => !(Number(SERIES.exec(name)?.[2]) > 150)), mid = ms.map(x => x[1]).sort((a, c) => a - c)[ms.length >> 1] ?? 0;
  const slow = new Set([...b.slow.filter(n => !played.has(n)), ...ms.filter(x => x[1] > 1.7 * mid).map(x => x[0])]);
  const sorted = names => names.sort((x, y) => x.localeCompare(y, "en", { numeric: true }));
  const out = { version, scenarios: now, covers: b.covers, cases: sorted([...cases]), failing: Object.fromEntries(sorted(Object.keys(b.failing)).map(n => [n, b.failing[n]])), slow: sorted([...slow]) };
  // A line for each that fails, so that a change of it reads well; the plain lists on one.
  writeFileSync(FILE, `{\n${Object.entries(out).map(([k, v]) => ` ${JSON.stringify(k)}: ${k === "failing" ? JSON.stringify(v, null, 2).replace(/\n}$/, "\n }") : JSON.stringify(v)}`).join(",\n")}\n}\n`);
  return FILE;
}
