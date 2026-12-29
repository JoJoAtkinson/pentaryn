// Party market tests: the standing check R. Compares a fingerprint with baseline.md, or with one saved as JSON (after the install: `run.mjs fingerprint --save <file>`).
import { readFileSync } from "node:fs";

/** baseline.md's table and lines, in the shape of bodies/fingerprint.js `base`. */
export function readBaseline(file) {
  const text = readFileSync(file, "utf8");
  if (file.endsWith(".json")) return JSON.parse(text);
  const heroes = {};
  for (const row of text.matchAll(/^\| ([^|]+) \| (\w{16}) \| (\d+) \| (\d+) \| ([\d/]+) \| (\w{12}) \| (\w{12}) \|$/gm)) {
    heroes[row[2]] = { name: row[1], items: +row[3], pieces: +row[4], coins: row[5], itemsHash: row[6], flagsHash: row[7] };
  }
  const number = s => Number(s.replace(/,/g, "")), need = (re, what) => re.exec(text) ?? (() => { throw new Error(`${file}: no ${what}`); })();
  const p = need(/Market piles: ([\d,]+), ([\d,]+) items, `(\w+)`/, "market piles"), s = need(/stock folders: ([\d,]+), ([\d,]+) items, `(\w+)`/, "stock folders");
  const log = need(/Lost-item log: ([\d,]+) lines, `(\w+)`/, "lost-item log"), w = need(/World: ([\d,]+) actors, ([\d,]+) items, ([\d,]+) scenes, ([\d,]+) users, ([\d,]+) messages/, "world");
  if (!Object.keys(heroes).length) throw new Error(`${file}: no heroes`);
  return { base: { heroes, piles: { n: number(p[1]), items: number(p[2]), hash: p[3] }, stock: { n: number(s[1]), items: number(s[2]), hash: s[3] }, log: { n: number(log[1]), hash: log[2] },
    world: { actors: number(w[1]), items: number(w[2]), scenes: number(w[3]), users: number(w[4]), messages: number(w[5]) } } };
}

/** Every difference as "path: was → is"; none: []. A baseline without `more` is compared in what it has. The heroes' names in baseline.md are short, so names are not compared. */
export function differences(was, is) {
  const out = [];
  const walk = (a, b, path) => {
    if (a && typeof a === "object") {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b ?? {})])) if (key !== "name") walk(a[key], b?.[key], [...path, key]);
    } else if (a !== b) out.push(`${path.join(" ")}: ${a ?? "nothing"} → ${b ?? "nothing"}`);
  };
  walk(was.base, is.base, []);
  if (was.more) walk(was.more, is.more, ["more"]);
  return out;
}
