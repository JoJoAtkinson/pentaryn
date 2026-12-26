/**
 * Pictures of the mazes: `node draw.mjs [--maze jail,helix] [--difficulty 2] [--seed 1] [--wide 4000]
 * [--out <folder>]` (default .tmp/pentaryn-movement/extreme, which git ignores)
 * Three of each: the maze, its solution, and the scattered party's eight ways. Writes SVG; draw.py makes PNGs of them.
 * `--engine core`: the ways that engine finds instead of the key's (`...-solved-core`, `...-party-core`).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Answers, MEDIUM, asksOf } from "./asks.mjs";
import { play } from "./judge.mjs";
import { MAZES, make } from "./mazes.mjs";
import { engineFile } from "./run.mjs";
import { GRID, along, lengthOf } from "./walls.mjs";

const PAPER = "#f7f3ea", INK = "#23262f", SOFT = "#7a7568", START = "#1b9e4b", GOAL = "#d62728";
/** Eight colours that stay apart, on paper and side by side. */
export const HEROES = ["#e6194b", "#0072b2", "#2ca02c", "#ff7f0e", "#8e44ad", "#00a6a6", "#ff5fd2", "#7f5f00"];
const f = v => v.toFixed(1), path = way => "M" + way.map(p => `${f(p[0])} ${f(p[1])}`).join("L");
/** From the first steps to the last: blue, violet, red, orange. */
function tint(t) {
  const stops = [[0, 92, 230], [130, 40, 200], [220, 30, 90], [245, 130, 0]], x = Math.min(2.9999, t * 3), i = Math.floor(x), u = x - i;
  return `rgb(${stops[i].map((v, k) => Math.round(v + u * (stops[i + 1][k] - v))).join(",")})`;
}

/**
 * An engine's ways to one goal run close beside each other, not on the same points: as pieces of STRIPE pixels, where
 * several walk one way in turn from one of them and the next: [{ way, colour }].
 */
const STRIPE = 60, STEP = 10, BESIDE = 30, TOGETHER = 60;
function striped(ways) {
  const spots = ways.map(({ way }) => { const out = [], back = way.toReversed(); for (let i = 1; i < back.length; i++) { const [a, b] = [back[i - 1], back[i]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP)); for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); } return [...out, back.at(-1)]; });
  // From the goal outwards: which spot of an earlier hero's way each spot of a later one is beside, as far as they go together (-1: not yet, they rest a little apart).
  const beside = spots.map((mine, i) => spots.slice(0, i).map(his => {
    const at = [];
    for (let k = 0, j = -1; k < mine.length; k++) {
      let best = -1, least = BESIDE;
      for (let m = Math.max(0, j < 0 ? 0 : j - 12); m < Math.min(his.length, j < 0 ? TOGETHER : j + 25); m++) { const d = Math.hypot(his[m][0] - mine[k][0], his[m][1] - mine[k][1]); if (d < least) { least = d; best = m; } }
      if (best < 0 && (j >= 0 || k >= TOGETHER)) break;
      at.push(best);
      if (best >= 0) j = best;
    }
    return at;
  }));
  const users = spots.map(s => s.map(() => [])), host = spots.map((s, i) => s.map((_, k) => { const j = beside[i].findIndex(b => b[k] >= 0); return j < 0 ? [i, k] : [j, beside[i][j][k]]; })), out = [];
  host.forEach((l, i) => l.forEach(([j, m]) => { if (!users[j][m].includes(i)) users[j][m].push(i); }));
  spots.forEach((s, i) => {
    let piece = null;
    const end = () => { if (piece?.length > 1) out.push({ way: piece, colour: ways[i].colour }); piece = null; };
    s.forEach((p, k) => {
      const [j, m] = host[i][k], who = users[j][m], [was, n] = host[i][Math.max(0, k - 1)];
      // Where he joins the others his line runs on to theirs, and where he leaves them it begins at it.
      if (j !== was) { if (j === i) { end(); piece = [spots[was][n]]; } else { piece?.push(spots[j][m]); end(); } }
      if (who[Math.floor((m * STEP) / STRIPE) % who.length] === i) (piece ??= k ? [s[k - 1]] : []).push(p); else { piece?.push(p); end(); }
    });
    end();
  });
  return out;
}

export function svg(map, { ways = [], title, line, solo = false, loose = false, wide = 4000 }) {
  const { width: W, height: H } = map, room = Math.max(W, H), head = Math.max(room * 0.075, W * 0.06), pad = room * 0.02, ink = Math.max(5, Math.min(9, room / 1100)), pen = 13, out = [];
  const w = W + 2 * pad, h = H + 2 * pad + head;
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad - head} ${w} ${h}" width="${wide}" height="${Math.round((wide * h) / w)}"><rect x="${-pad}" y="${-pad - head}" width="${w}" height="${h}" fill="${PAPER}"/>`);
  out.push(`<text x="0" y="${-head * 0.52}" font-family="Georgia, DejaVu Serif, serif" font-size="${head * 0.5}" fill="${INK}">${title}</text>`);
  out.push(`<text x="0" y="${-head * 0.12}" font-family="Georgia, DejaVu Serif, serif" font-size="${Math.min(head * 0.25, (1.7 * W) / line.length)}" fill="${SOFT}">${line}</text>`);
  const put = (d, colour, more = "") => out.push(`<path d="${d}" fill="none" stroke="${colour}" stroke-width="${pen}" stroke-linejoin="round" ${more}/>`);
  if (solo) {
    const way = ways[0].way, long = lengthOf(way), parts = 160;
    let rest = way;
    for (let i = 0; i < parts; i++) {
      const { at, done } = along(rest, long / parts);
      put(path(done), tint(i / parts), `stroke-linecap="round"`);
      rest = [at, ...rest.slice(Math.max(1, done.length - 1))];
    }
  } else if (ways.length && loose) {
    for (const { way, colour } of striped(ways)) put(path(way), colour);
  } else if (ways.length) {
    // From the goal outwards, so that where several walk one way their colours take turns in the same rhythm.
    const back = ways.map(w => w.way.toReversed()), users = new Map(), key = p => `${f(p[0])},${f(p[1])}`;
    back.forEach((w, i) => w.forEach(p => { const k = key(p), l = users.get(k) ?? []; if (!l.includes(i)) l.push(i); users.set(k, l); }));
    const dash = 60;
    back.forEach((w, i) => {
      let from = 0, s = 0;
      const who = k => users.get(key(w[k])).join();
      for (let k = 1; k < w.length; k++) {
        // The stretch up to here is walked by those who pass its far end.
        if (k === w.length - 1 || who(k + 1) !== who(k)) {
          const all = users.get(key(w[k])), part = w.slice(from, k + 1), n = all.length, at = all.indexOf(i);
          put(path(part), ways[i].colour, n > 1 ? `stroke-dasharray="${dash} ${dash * (n - 1)}" stroke-dashoffset="${((s - at * dash) % (n * dash) + n * dash) % (n * dash)}"` : `stroke-linecap="round"`);
          for (let q = from + 1; q <= k; q++) s += Math.hypot(w[q][0] - w[q - 1][0], w[q][1] - w[q - 1][1]);
          from = k;
        }
      }
    });
  }
  out.push(`<path d="${map.walls.map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join("")}" fill="none" stroke="${INK}" stroke-width="${ink}" stroke-linecap="round"/>`);
  const dot = (p, colour, letter, r) => out.push(`<circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="${colour}" stroke="#fff" stroke-width="${r / 7}"/><text x="${p[0]}" y="${p[1] + r * 0.36}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="${r}" fill="#fff">${letter}</text>`);
  const big = Math.max(70, room / 90);
  if (ways.length && !solo) ways.forEach((w, i) => dot(w.way[0], w.colour, i + 1, big)); else dot(map.start, START, "S", big);
  dot(map.goal, ways.length && !solo ? INK : GOAL, "G", big);
  return out.join("\n") + "</svg>";
}

export function pictures(map, { wide } = {}) {
  const answers = new Answers(map), { title } = MAZES[map.name], sq = v => Math.round(v / GRID).toLocaleString("en-US"), size = `${map.width / GRID} x ${map.height / GRID} squares, ${map.walls.length.toLocaleString("en-US")} walls`;
  const way = answers.way(map.start, map.goal), [eight] = asksOf(map, answers, ["scattered"]), feet = v => (Math.round(v / GRID) * 5).toLocaleString("en-US");
  const long = lengthOf(way), all = eight.heroes.map((h, i) => ({ way: answers.way(h.at, map.goal), colour: HEROES[i] }));
  return {
    maze: svg(map, { title, line: size, wide }),
    solved: svg(map, { title, line: `${size}. Shortest way: ${sq(long)} squares (${feet(long)} ft), ${sq(Math.hypot(map.start[0] - map.goal[0], map.start[1] - map.goal[1]))} squares as the crow flies`, ways: [{ way }], solo: true, wide }),
    party: svg(map, { title, line: `${size}. Eight heroes, eight ways, one goal: ${sq(all.reduce((s, w) => s + lengthOf(w.way), 0))} squares walked`, ways: all, wide }),
  };
}

/** The same two with the ways an engine finds, and how long it took over them. */
export async function found(map, engine, { wide } = {}) {
  const answers = new Answers(map), { title } = MAZES[map.name], sq = v => Math.round(v / GRID).toLocaleString("en-US"), size = `${map.width / GRID} x ${map.height / GRID} squares, ${map.walls.length.toLocaleString("en-US")} walls`, out = {};
  for (const [kind, id] of [["solved", "one"], ["party", "scattered"]]) {
    const [{ out: got, planMs, from }] = await play(engine, map, asksOf(map, answers, [id])[0], MEDIUM), ways = Object.keys(from).map((h, i) => ({ way: got[h].way, colour: HEROES[i] })), long = ways.map(w => lengthOf(w.way)), took = `found in ${planMs < 10000 ? `${Math.round(planMs).toLocaleString("en-US")} ms` : `${Math.round(planMs / 1000)} s`}`;
    const least = answers.far(map.start, map.goal)[1];
    out[`${kind}-${engine.name}`] = svg(map, { title, solo: id === "one", loose: true, wide, ways, line: id === "one" ? `${size}. The module's own way: ${sq(long[0])} squares (the shortest: ${sq(least)}), ${took}` : `${size}. Eight heroes, the module's own ways: ${sq(long.reduce((s, l) => s + l, 0))} squares walked, ${took}` });
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
  const out = arg("out", fileURLToPath(new URL("../../../../../../.tmp/pentaryn-movement/extreme", import.meta.url))), files = [];
  const engine = arg("engine") ? (await import(pathToFileURL(engineFile(arg("engine"))).href)).default : null;
  mkdirSync(out, { recursive: true });
  for (const name of arg("maze", Object.keys(MAZES).join()).split(",")) {
    const map = make(name, +arg("difficulty", 2), +arg("seed", 1));
    for (const [kind, text] of Object.entries(engine ? await found(map, engine, { wide: +arg("wide", 4000) }) : pictures(map, { wide: +arg("wide", 4000) }))) { const file = `${out}/${name}-${map.difficulty}-${kind}.svg`; writeFileSync(file, text); files.push(file); }
  }
  const { status } = spawnSync(process.env.PYTHON ?? "python3", [fileURLToPath(new URL("draw.py", import.meta.url)), ...files], { stdio: "inherit" });
  if (status) { console.error("The SVGs are there; for PNGs set PYTHON to one that has cairosvg."); process.exitCode = 1; }
}
