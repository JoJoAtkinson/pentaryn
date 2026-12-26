/**
 * Two engines, two sets of rules at the table: "old" (0.12 and before) and "core" (0.13: context/plans/
 * movement-core-2026-12.md). A module is judged by its own: the cases (tiers.mjs casesOf, convert.mjs), what of the judge
 * applies (`scenario.engine`), and a baseline of its own (baseline.mjs).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const ENGINES = ["old", "core"];
/** Which one a version of the module has, by its number. --engine says otherwise (a module on its way from one to the other). */
export function engineOf(moduleRoot) {
  const [major, minor] = JSON.parse(readFileSync(join(moduleRoot, "module.json"), "utf8")).version.split(".").map(Number);
  return major || minor >= 13 ? "core" : "old";
}

/** The slowest line of a scenario, one way (ms). */
export const hopOf = ({ latency = 20, jitter = 0, lines = {} }) => Math.max(latency + jitter, ...Object.values(lines).map(l => (l.latency ?? latency) + (l.jitter ?? jitter)));
