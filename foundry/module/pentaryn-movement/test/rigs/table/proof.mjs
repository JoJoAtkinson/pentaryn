/**
 * The table's cases played against the search and the settling alone, without Foundry: every order of a scenario, each
 * from where all stand at first. Who is sent goes to the goal if the answer key (hard maps), or a plain walk from square
 * to square on the exact walls (every other map), says there is a way, and not where even its loose reading has none;
 * nobody's way meets a wall; and all of them rest round it where they can walk to.
 *
 *   node test/rigs/table/proof.mjs                 what the narrow ways and the mazes have to say: every tight case, JAIL, WARREN
 *   KINDS=tight,large COUNT=50 node ...     so many of each category; CASE=tight:17 one case, in full
 */
import { pathToFileURL } from "node:url";
import { bodyFor } from "../../../way/bodies.mjs";
import { cellAt, makeSheet, pricesFor } from "../../../way/sheet.mjs";
import { leave, now, wayFor, wayToDoor } from "../../../way/search.mjs";
import { clear, spread } from "../../../way/rest.mjs";
import { Key } from "./key/answer.mjs";
import { Grid } from "./key/grid.mjs";
import { HARD as KINDLY } from "./kinds.mjs";
import { CASES, generated, jobNamed, kindOfJob, nameOf, named, scenarioFor } from "./tiers.mjs";
import { ifHere } from "./vault.mjs";
import { worldOf } from "./worlds.mjs";
import { sheetInput } from "../../way/maps.mjs";

const side = (a, b, p) => (b[0] - a[0]) * (p.y - a[1]) - (b[1] - a[1]) * (p.x - a[0]);
/** Does the step p to q cross the wall c (one-way `dir`: only from its side)? To end on it counts, to start on it does not: core's rule. */
function crosses(p, q, [ax, ay, bx, by, dir]) {
  const a = [ax, ay], b = [bx, by], s = side(a, b, p), t = side(a, b, q), P = [p.x, p.y], Q = [q.x, q.y], u = side(P, Q, { x: ax, y: ay }), v = side(P, Q, { x: bx, y: by });
  if (!s || s * t > 0 || u * v > 0 || (!t && !u && !v)) return false;
  return !dir || dir !== (s > 0 ? 1 : 2);
}

/** The walls by square, so that a step asks few of them. */
function wallsOf({ walls, oneWay, width }) {
  const at = new Map(), all = [...walls, ...oneWay], bins = (x0, y0, x1, y1) => { const out = []; for (let i = Math.floor(Math.min(y0, y1)); i <= Math.floor(Math.max(y0, y1)); i++) for (let j = Math.floor(Math.min(x0, x1)); j <= Math.floor(Math.max(x0, x1)); j++) out.push(i * (width + 2) + j); return out; };
  all.forEach(c => { for (const b of bins(...c)) { if (!at.has(b)) at.set(b, []); at.get(b).push(c); } });
  return (p, q) => bins(p.x, p.y, q.x, q.y).some(b => at.get(b)?.some(c => crosses(p, q, c)));
}

/** Every square a point reaches by steps to the four beside it, its middle to theirs. */
function byHand(hit, foes, { width, height }, from) {
  const been = new Set([Math.floor(from.y) * width + Math.floor(from.x)]), queue = [{ x: Math.floor(from.x) + 0.5, y: Math.floor(from.y) + 0.5 }];
  for (const p of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const q = { x: p.x + dx, y: p.y + dy }, k = Math.floor(q.y) * width + Math.floor(q.x);
    if (q.x < 0 || q.y < 0 || q.x > width || q.y > height || been.has(k) || hit(p, q) || foes.some(f => q.x > f[0] && q.x < f[2] && q.y > f[1] && q.y < f[3])) continue;
    been.add(k); queue.push(q);
  }
  return p => been.has(Math.floor(p.y) * width + Math.floor(p.x));
}

/** Play one scenario: { orders, walkers, wrong: [text], none: [text], ms }. */
export function proof(s) {
  const { map, tokens } = worldOf(s.map, s.world), G = map.grid, ds = w => s.world?.doors?.[Object.keys(map.doors).find(k => map.doors[k] === w._id)] ?? s.world?.doors?.all ?? w.ds;
  const walls = map.walls.map(w => (w.door ? { ...w, ds: ds(w) } : w)), input = sheetInput({ ...map, walls }), { origin, width, height } = input, hit = wallsOf(input);
  const out = { orders: 0, walkers: 0, wrong: [], none: [], ms: 0, map: `${width}x${height}` }, grid = s.map?.art ? Grid.parse(s.map.art) : null;
  const slow = new Uint8Array(width * height).fill(1);
  for (const r of map.regions ?? []) if (r.terrain > 1) { const [i, j, h, w] = r.at; for (let a = i; a < i + h; a++) for (let b = j; b < j + w; b++) { const y = a - origin.y, x = b - origin.x; if (x >= 0 && y >= 0 && x < width && y < height) slow[y * width + x] = r.terrain; } }
  const who = new Map(tokens.map(t => { const n = t.size ?? 1; return [t.name, { ...t, n, x: t.x / G - origin.x + n / 2, y: t.y / G - origin.y + n / 2, body: bodyFor({ width: n }) }]; }));
  const place = to => (typeof to === "string" ? { x: map.points[to].x / G, y: map.points[to].y / G } : Array.isArray(to) ? { x: to[1] + 0.5, y: to[0] + 0.5 } : { x: to.x / G, y: to.y / G });
  for (const step of s.steps) {
    if (!["party", "api", "drag"].includes(step.do) || !step.to) continue;
    const members = (step.do === "drag" ? [step.token, ...(step.with ?? [])] : step.tokens ?? tokens.filter(t => t.owner && !t.hidden).map(t => t.name)).map(n => who.get(n)).filter(Boolean);
    if (!members.length) continue;
    out.orders++;
    const [lead] = members, foesOf = lead.disposition ?? 1, names = new Set(members.map(m => m.name));
    const foes = tokens.filter(t => !names.has(t.name) && !t.hidden && t.hp !== 0 && !t.statuses?.includes("dead") && (t.disposition ?? 1) * foesOf < 0).map(t => who.get(t.name)).map(t => [t.x - t.n / 2, t.y - t.n / 2, t.x + t.n / 2, t.y + t.n / 2]);
    const t0 = performance.now(), reach = Math.max(...members.map(m => m.n / 2)), sheet = makeSheet({ ...input, foes, slow, reach }), raw = place(step.to), p = { x: raw.x - origin.x, y: raw.y - origin.y };
    const snapped = { x: Math.floor(p.x) + lead.n / 2, y: Math.floor(p.y) + lead.n / 2 }, room = q => q.x > 0 && q.y > 0 && q.x < width && q.y < height && pricesFor(sheet, lead.body)[cellAt(sheet, q)], goal = room(p) && !Array.isArray(step.to) || !room(snapped) ? p : snapped;
    const keys = grid && [true, false].map(strict => new Key(grid, { size: lead.n, strict, bodies: foes.map(f => ({ r: Math.round(f[1]), c: Math.round(f[0]), size: Math.round(f[2] - f[0]) })) }));
    const line = (m, q) => `${m.name} ${(m.x).toFixed(2)},${m.y.toFixed(2)} to ${q.x.toFixed(2)},${q.y.toFixed(2)}`, there = [];
    for (const m of members) {
      out.walkers++;
      const way = now(wayFor(sheet, m.body, m, goal)), at = q => [Math.floor(q.y - m.n / 2 + 0.5), Math.floor(q.x - m.n / 2 + 0.5)];
      let must, may = true;
      if (grid && m.n === lead.n) {
        const [strict, loose] = keys.map(k => (grid.floor(...at(goal)) ? k.walk(at(m))[grid.i(...at(goal))] : Infinity));
        must = Number.isFinite(strict); may = Number.isFinite(loose);
      } else must = m.n === 1 && byHand(hit, foes, input, m)(goal);
      if (must && !way && room(goal)) out.wrong.push(`no way found: ${line(m, goal)}`);
      if (!may && way) (m.n > 1 ? out.none : out.wrong).push(`${m.n > 1 ? "a Large squeezes where the key's cannot" : "a way where there is none"}: ${line(m, goal)}`);
      if (!way) {
        const door = now(wayToDoor(sheet, makeSheet({ ...sheetInput({ ...map, walls }, { ajar: true }), foes, slow, reach }), input.doors, m.body, m, goal));
        // No body has room at that very point: he settles beside it, by the walls round it.
        if (must && !room(goal)) there.push(m);
        out.none.push(`${line(m, goal)}: ${door ? `up to a ${door.why}` : room(goal) ? "no way" : "no room at the goal"}`);
      } else { there.push(m); if (way.some((q, k) => k && hit(way[k - 1], q))) out.wrong.push(`through a wall: ${line(m, goal)}`); }
    }
    // They come to rest round the goal, among whoever stands there already.
    const stand = tokens.filter(t => !names.has(t.name) && !t.hidden && t.hp !== 0).map(t => who.get(t.name)).map(t => ({ x: t.x, y: t.y, width: t.n, height: t.n }));
    const share = 0.7, rests = [...now(spread(sheet, there.map(m => ({ id: m.name, body: m.body, to: leave(sheet, m.body, goal)?.at(-1) ?? goal })), stand, { share }))];
    for (const [i, [name, r]] of rests.entries()) {
      if (!now(wayFor(sheet, who.get(name).body, who.get(name), r))) out.wrong.push(`${name} cannot walk to where he rests: ${r.x},${r.y}`);
      if (!clear(r, r, [...stand, ...rests.slice(0, i).map(([, o]) => o)], share)) out.none.push(`${name} rests on somebody`);
    }
    out.ms += performance.now() - t0;
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { CASE, KINDS = "tight", COUNT = 715, HARD = 200 } = process.env, kinds = KINDS.split(",");
  const jobs = CASE ? CASE.split(",").map(jobNamed) : [...named(Object.keys(CASES)).filter(j => kinds.includes(kindOfJob(j)) || /^(JAIL|WARDEN|SLIT|WARREN|V02|S05|S06|TUNNEL)/.test(j.case)), ...generated(kinds, +COUNT), ...generated(kinds.filter(k => KINDLY.includes(k)), +HARD, 1, true)];
  const sum = { cases: 0, orders: 0, walkers: 0, none: 0, wrong: 0 };
  for (const j of jobs) {
    const r = ifHere(() => proof(scenarioFor(j)));
    if (!r) { sum.notRun = (sum.notRun ?? 0) + 1; console.log(nameOf(j), "not run: the vault is not here"); continue; }
    sum.cases++; sum.orders += r.orders; sum.walkers += r.walkers; sum.none += r.none.length; sum.wrong += r.wrong.length;
    if (r.wrong.length || CASE || j.case && r.none.length) console.log(nameOf(j), r.map, `${Math.round(r.ms)} ms`, r.wrong.length ? `WRONG ${r.wrong.slice(0, 4).join("; ")}` : "", r.none.length ? `| ${r.none.slice(0, 3).join("; ")}` : "");
  }
  console.log(JSON.stringify(sum));
}
