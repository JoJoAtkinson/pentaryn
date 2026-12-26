/**
 * Failures by what probably caused them: the same broken rule in the same words, the names and numbers left out, and
 * for an error the same place in the code. One that looks like an open bug of FOUND.md (known.mjs) is that bug's.
 */
import { createHash } from "node:crypto";

/** How much a player would notice of it, 1 to 5. */
const NOTICED = { moving: 5, wall: 5, agree: 5, uncalled: 5, error: 4, wentOn: 4, restOverlap: 3, lost: 3, expect: 3, case: 3, fallback: 2, late: 2, "key-refuse": 5, "key-grid": 4, "key-length": 2, "key-far": 2 };

/** The words of a complaint without who, where and when. */
export function plain(text) {
  const [first, ...rest] = text.split("\n"), at = rest.map(l => /at (?:async )?(\S+) .*?([\w-]+\.mjs):\d+/.exec(l)).filter(Boolean), own = at.find(m => !/^(foundry|dnd5e|vendor)\.mjs$/.test(m[2])) ?? at[0];
  const words = first.replace(/\b(Hero|MT|Guard|Villager|Monster|Mook|Orc|Ghoul|Skeleton) \d+/g, "N").replace(/^[\w -]{1,24}(?= (was|went|did|is|and|rest|set|moved|holds|draws)\b)/, "N").replace(/\bN and [\w -]+? rest\b/, "N and N rest")
    .replace(/(holds|draws) [\w -]+? at/, "$1 N at").replace(/\([-\d., ]+\)/g, "(..)").replace(/(the shut door|wall) \S+/, "$1").replace(/\b[a-d]\b|\b(bot|chief|helper)2?\b/g, "P").replace(/\b(?=\w*[A-Za-z])\w*\d{4,}\w*\b/g, "ID").replace(/-?\d+(\.\d+)?/g, "#");
  return words.slice(0, 160) + (own ? ` in ${own[1]} (${own[2]})` : "");
}

/** { id, rule, text } of a failed run: its worst complaint, or the open bug its case is `marked` with. `id` is short enough to type: wall-3f2a, found-1. */
export function causeOf({ fails, marked }) {
  const mine = fails.filter(f => !f.known), f = (mine.length ? mine : fails).toSorted((a, b) => (NOTICED[b.rule] ?? 3) - (NOTICED[a.rule] ?? 3))[0];
  // No mark covers an error.
  const known = (f.rule === "error" || f.rule === "fallback" ? null : marked) ?? (mine.length ? null : f.known);
  if (known) return { id: known.toLowerCase().replace(/\W+/g, "-"), rule: f.rule, text: `${known} (FOUND.md)`, known };
  const text = plain(f.text);
  return { id: `${f.rule}-${createHash("md5").update(f.rule + text).digest("hex").slice(0, 4)}`, rule: f.rule, text };
}

/** Everything a failed run complains of, each complaint by its own cause, the worst first: what the baseline holds of it. */
export function causesOf(r) {
  return [...new Set([causeOf(r).id, ...r.fails.map(f => causeOf({ fails: [f], marked: r.marked }).id)])];
}

/** The failures of a run in groups, the worst first (how many, times how much a player notices): [{ id, rule, text, names, kinds }]. */
export function grouped(failed) {
  const groups = new Map();
  for (const f of failed) {
    const c = causeOf(f.result), g = groups.get(c.id) ?? groups.set(c.id, { ...c, all: [] }).get(c.id);
    g.all.push(f);
  }
  const weight = g => g.all.length * (NOTICED[g.rule] ?? 3);
  return [...groups.values()].sort((a, b) => weight(b) - weight(a));
}
