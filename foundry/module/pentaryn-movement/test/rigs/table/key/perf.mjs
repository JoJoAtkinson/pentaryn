/**
 * The speed cases (run.mjs --perf 1): the same drags on the same maps, what they cost, against the
 * stored figures (perf-baseline.json; --perf record writes them), with a warning where one got 30 % worse.
 * --perf 'vault, one;maze 40, one' some of them.
 *
 *   busy, block   the page's own clock: what the people's pages spent in all, and the most one did without a break.
 *                 Counted in clock reads (clock.mjs), so a repeat gives the same figure; work that reads no clock is free.
 *   real, real block   this machine's time in the pages' timers, messages and pointer events (frames left out: what
 *                 they cost here is mostly the table watching) from the hand going down until the last token set off,
 *                 and the longest of them: the least of TIMES runs, and still noisy on a busy machine.
 *
 * They compare one version of the module with another on one machine. They are no frame rate and no promise: what a
 * browser with a GPU does is measured in a browser.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { fileURLToPath } from "node:url";
import { seeded } from "../globals.mjs";
import { toCore } from "../convert.mjs";
import { playAll } from "../pool.mjs";
import { noVault } from "../vault.mjs";
import { cluster } from "./asks.mjs";
import { BUILDS } from "./builds.mjs";

export const BASELINE = fileURLToPath(new URL("perf-baseline.json", import.meta.url));
const TIMES = 3, WORSE = 1.3;
/** Figure, and by how much (ms) it must have grown besides, so that noise in a small one says nothing. */
const FIGURES = [["busyMs", "busy", 5], ["longestTaskMs", "block", 5], ["realWorkMs", "real", 40], ["realBlockMs", "real block", 20]];

/**
 * name: [builder, size, seed, who]; who: one, large, party8 (Move party here) or crowd24 (the GM's group drag).
 * `vault` is the real map. Change a case and record the baseline again.
 */
const CASES = {
  "open 24, one": ["hall", 24, 3, "one"],
  "open 150, one": ["hall", 150, 3, "one"],
  "maze 40, one": ["maze", 40, 5, "one"],
  "walls 100, one": ["rooms", 100, 21, "one"],
  "pillars 100, one": ["pillars", 100, 4, "one"],
  "shut in 100, one": ["island", 100, 8, "one"],
  "pillars 60, large": ["pillars", 60, 31, "large"],
  "rooms 40, party8": ["rooms", 40, 12, "party8"],
  "pillars 60, party8": ["pillars", 60, 4, "party8"],
  "tunnel 40, party8": ["tunnel", 40, 2, "party8"],
  "open 40, crowd24": ["hall", 40, 9, "crowd24"],
  "pillars 60, crowd24": ["pillars", 60, 17, "crowd24"],
  "vault, one": ["vault", 0, 0, "one"],
  "vault, party8": ["vault", 0, 0, "party8"],
};

export function perfScenario(name) {
  const [build, size, seed, who] = CASES[name], base = { seed: 1, latency: 20, meter: true, seats: ["a"] };
  if (build === "vault") return { ...base, map: "vault:open", world: {}, steps: [{ who: "a", do: who === "one" ? "drag" : "party", ...(who === "one" ? { token: "Hero 1" } : {}), to: [11, 16] }] };
  const { grid, from, to } = BUILDS[build](seeded(seed), size, size), large = who === "large", n = who === "party8" ? 8 : who === "crowd24" ? 24 : 1;
  const names = Array.from({ length: n }, (_, i) => (who === "crowd24" ? `Mob ${i + 1}` : `Hero ${i + 1}`));
  const at = large ? cluster(grid, from, 1, 2) : cluster(grid, from, n);
  const add = at.map((p, i) => ({ name: names[i], at: p, owner: who === "crowd24" ? null : ["a", "a", "c", "c", "b", "b", "d", "d"][i], ...(large ? { size: 2 } : {}) }));
  const steps = who === "party8" ? [{ who: "a", do: "party", to }]
    : who === "crowd24" ? [{ who: "helper", do: "control", tokens: names }, { who: "helper", do: "drag", token: names[0], with: names.slice(1), to, at: 100 }]
      : [{ who: "a", do: "drag", token: "Hero 1", to }];
  return { ...base, key: { id: name }, seats: who === "crowd24" ? ["a", "helper"] : ["a"], map: { art: grid.art() }, world: { add }, steps };
}

/** Run them one at a time, against the same figures for either engine. Resolves to how many got 30 % worse. */
export async function perf({ record = false, only = null, moduleRoot, engine, say = console.log } = {}) {
  const names = only ?? Object.keys(CASES), was = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, "utf8")) : { cases: {} }, now = {}, warnings = [], noisy = [];
  const same = was.host === hostname();
  say(`${"case".padEnd(22)}${FIGURES.map(f => f[1].padStart(12)).join("")}   (ms; before in brackets)`);
  for (const name of names) {
    if (CASES[name]?.[0] === "vault" && noVault()) { say(`${name.padEnd(22)}not run: ${noVault()}`); continue; }
    const runs = await playAll(Array.from({ length: TIMES }, () => ({ scenario: engine === "core" ? toCore(perfScenario(name)) : perfScenario(name), moduleRoot })), { workers: 1, fresh: true });
    const broken = runs.find(r => r.facts.busyMs === undefined);
    if (broken) { say(`${name.padEnd(22)}did not run: ${broken.fails[0]?.text.split("\n")[0]}`); warnings.push(`${name} did not run`); continue; }
    now[name] = Object.fromEntries(FIGURES.map(([k]) => [k, Math.min(...runs.map(r => r.facts[k]))]));
    const old = was.cases[name];
    say(`${name.padEnd(22)}${FIGURES.map(([k]) => `${now[name][k]}${old ? ` (${old[k]})` : ""}`.padStart(12)).join("")}${runs[0].ok ? "" : `   the run also fails: ${runs[0].fails.map(f => f.rule).join(", ")}`}`);
    for (const [k, label, floor] of FIGURES) if (old && (same || !k.startsWith("real")) && now[name][k] > old[k] * WORSE && now[name][k] - old[k] > floor) (k.startsWith("real") ? noisy : warnings).push(`${name}: ${label} ${old[k]} -> ${now[name][k]} ms (${Math.round((now[name][k] / Math.max(1, old[k]) - 1) * 100)} % worse)`);
  }
  if (record) {
    writeFileSync(BASELINE, `${JSON.stringify({ host: hostname(), cases: { ...was.cases, ...now } }, null, 1)}\n`);
    say(`\nwritten to ${BASELINE}`);
    return 0;
  }
  if (!same && Object.keys(was.cases).length) say(`\nThe baseline is from ${was.host}: the real times of this machine are not compared.`);
  if (warnings.length) say(`\nWARNING, 30 % or more worse than the baseline by the page's clock (it repeats exactly):\n${warnings.map(w => `  ${w}`).join("\n")}`);
  if (noisy.length) say(`\nWARNING, 30 % or more worse by this machine's clock (noisy: run it again on a quiet machine before believing it):\n${noisy.map(w => `  ${w}`).join("\n")}`);
  if (!warnings.length && !noisy.length) say(`\nNothing is 30 % worse than the baseline.`);
  return warnings.length + noisy.length;
}
