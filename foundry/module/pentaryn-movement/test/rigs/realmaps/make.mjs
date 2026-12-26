#!/usr/bin/env node
/**
 * Works out the cases of the chosen maps (chosen.mjs) and writes cases.json: ids, squares and answers, no wall of
 * anybody's. Run it again when a map was changed (its print no longer fits) or a rule about bodies did.
 *   node make.mjs [KEY,KEY]     only these; the others stay as they are
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Answers } from "./answer.mjs";
import { CHOSEN } from "./chosen.mjs";
import { doorsOn, groundOf, measure, parts, widthOf } from "./measure.mjs";
import { plans } from "./sources.mjs";

const file = new URL("./cases.json", import.meta.url), only = process.argv[2]?.split(",") ?? Object.keys(CHOSEN);
let old = {};
try { old = JSON.parse(readFileSync(file, "utf8")).maps; } catch { /* the first time */ }

/** A repeatable choice out of a list. */
const spread = (list, n) => Array.from({ length: Math.min(n, list.length) }, (_, i) => list[Math.floor((i + 0.5) * list.length / Math.min(n, list.length))]);
const r2 = v => (v === Infinity ? null : +v.toFixed(2)), away = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function casesOf(key, plan) {
  const m = measure(plan, 8, CHOSEN[key].inside), w = widthOf(plan, "medium"), g8 = groundOf(plan, w, { all: 1, net: 8 }), all = parts(plan, g8), main = all.find(p => p.squares.some(s => String(s) === String(m.a)));
  // To choose places a coarser net will do on the biggest maps; the answers are worked out on the fine one.
  const full = new Answers(plan), net = plan.W * plan.H > 6000 ? 8 : full.net, free = net === full.net ? full : new Answers(plan, {}, "medium", net), good = main.squares.filter(s => free.stands(s)), secrets = plan.lines.filter(l => l.door === 2), asks = [];
  // The realistic ones keep to where a picture shows ground (chosen.mjs `off`), standing and walking.
  const off = CHOSEN[key].off ?? [], dry = ([x, y], half = 0.5) => !off.some(([l, t, r, b]) => x + half > l + 0.01 && x - half < r - 0.01 && y + half > t + 0.01 && y - half < b - 0.01);
  const clean = way => way.slice(1).every((p, i) => { const q = way[i], n = Math.ceil(away(p, q) * 8); return Array.from({ length: n + 1 }, (_, k) => dry([q[0] + (p[0] - q[0]) * k / n, q[1] + (p[1] - q[1]) * k / n], 0.02)).every(Boolean); });
  const ground = good.filter(p => dry(p));
  /** ... for somebody who is to walk to `goal` (or cannot get there anyway). */
  const toward = (goal, A = free) => p => { if (!dry(p)) return false; const way = A.way(p, goal); return !way || clean(way); };
  /** An ask with its answers. `doors`: what stands otherwise than "plain doors open, secret ones shut". */
  const ask = (id, kind, title, starts, goal, { size = "medium", doors = {}, then, crowd = false } = {}) => {
    const A = size === "medium" && !Object.keys(doors).length ? full : new Answers(plan, doors, size), heroes = starts.map((at, i) => { const reach = A.reach(at, goal); return { id: `${crowd ? "Mob" : size === "large" ? "Ogre" : "Hero"} ${i + 1}`, at, reach, far: A.far(at, goal).map(r2) }; });
    const near = heroes.some(h => h.reach !== "no") ? A.rests(goal, starts.length) : [], out = { id: `${key}.${id}`, kind, title, size, ...(Object.keys(doors).length ? { doors } : {}), goal, heroes, rest: near.length ? r2(near.at(-1).far) : null, free: near.length };
    if (kind === "real") for (const h of heroes) { const way = h.reach === "yes" && A.way(h.at, goal); if (!dry(h.at, size === "large" ? 1 : 0.5) || way && !clean(way)) console.log(`  ${out.id}: ${h.id} leaves the ground`); }
    const out2 = heroes.filter(h => h.reach !== "yes");
    if (out2.length) { const pinch = A.pinch(out2[0].at, goal); if (pinch) out.gap = pinch; }
    if (then) out.then = { ...then, ...(then.goal ? { far: [0, r2(Math.max(...starts.map(at => { const way = A.way(at, goal); return way ? Math.max(...spread(way, 24).map(p => A.low(p, then.goal)).filter(Number.isFinite)) : 0; })) + 1)] } : {}) };
    asks.push(out); return out;
  };
  const cluster = (at, n, A = free, where = () => true) => { const l = A.rests(at, 4 * n).filter(x => where(x.at) && A.low(x.at, at) < 2 * x.far + 2).slice(0, n); return l.length === n ? l.map(x => x.at) : null; };
  const out = free.ground().flood(m.a), low = s => free.ground().low(out, s);

  // The farthest two that a body surely gets between: from one to its farthest, and from there again.
  let [ca, cb] = [m.a, m.b];
  for (let n = 0; n < 3; n++) { const f = free.ground().flood(ca), d = s => { const v = free.ground().low(f, s); return v < Infinity ? v : -1; }; cb = good.reduce((x, y) => (d(y) > d(x) ? y : x), ca); if (n < 2) [ca, cb] = [cb, ca]; }

  /* realistic */
  // From an entrance through as many doors and corners as a walk of 15 to 60 squares can have.
  const starts = [ca, cb, ...spread(ground, 12)].filter(s => free.stands(s) && dry(s));
  let best = null;
  for (const s of starts) { const f = free.ground().flood(s); for (const t of spread(ground.filter(p => { const d = free.ground().low(f, p); return d >= 15 && d <= 60; }), 40)) { const way = free.ground().way(s, t, f); if (!way || !clean(way.way)) continue; const back = free.way(t, s); if (back && !clean(back)) continue; const doors = doorsOn(plan, way.way), score = doors.length * 6 + way.way.length + way.high / 8; if (!best || score > best.score) best = { s, t, score, doors, far: way.high }; } }
  if (best) {
    const n = Math.min(6, 4 + (key.length % 3)), from = cluster(best.s, n, free, toward(best.t));
    if (from) ask("party", "real", `a party of ${n} from the entrance, ${best.doors.length} doors on the way`, from, best.t);
    // Back the same way, from where they stood in the last room.
    // (In the last room: whoever stands there can walk to its middle, not only fall from it to another storey.)
    const fight = free.rests(best.t, 24).filter(x => toward(best.s)(x.at) && free.low(x.at, best.t) < 2 * x.far + 2).slice(0, 14), back = spread(fight, 5).map(x => x.at), stuck = back.some(p => free.low(p, best.s) === Infinity);
    if (back.length === 5) ask("retreat", "real", `five scattered about the last room run back to the entrance${stuck ? "; one-way walls keep some of them there" : ""}`, back, best.s);
    // A door on that way is shut and nothing leads round it; else the way round is the answer.
    let shut = null;
    for (const d of best.doors.toReversed()) { const A = new Answers(plan, { shut: [d.id] }); if (A.reach(best.s, best.t) === "no") { shut = d.id; break; } }
    const detour = id => { const way = new Answers(plan, { shut: [id] }).way(best.s, best.t); return way && clean(way); };
    const round = shut ?? best.doors.toReversed().find(d => detour(d.id))?.id;
    const front = round && [4, 3, 2, 1].reduce((l, n) => { const A = new Answers(plan, { shut: [round] }); return l ?? cluster(best.s, n, A, toward(best.t, A)); }, null);
    if (front) { const o = ask("shut", "real", shut ? "a shut door on the way, no other way" : "a shut door on the way, and a longer way round it", front, best.t, { doors: { shut: [round] } }); if (shut) { const d = plan.lines.find(l => l.id === shut).c; o.door = { id: shut, far: r2(Math.min(...[-0.6, 0.6].map(s => { const L = Math.hypot(d[2] - d[0], d[3] - d[1]), p = [(d[0] + d[2]) / 2 - s * (d[3] - d[1]) / L, (d[1] + d[3]) / 2 + s * (d[2] - d[0]) / L].map(v => Math.round(v * 16) / 16); return p[0] < 0 || p[1] < 0 ? Infinity : new Answers(plan, { shut: [shut] }).low(best.s, p); }))) }; } }
  }
  // The next room: close in the air, through a wall, a short walk.
  let next = null;
  for (const s of spread(ground, 40)) { const f = free.ground().flood(s); for (const t of ground) { const air = away(s, t), foot = free.ground().low(f, t); if (air >= 2 && air <= 7 && foot >= 7 && foot <= 25) { const score = foot / air; if ((!next || score > next.score) && clean(free.ground().way(s, t, f).way)) next = { s, t, score }; } } }
  if (next) { const from = cluster(next.s, 4, free, toward(next.t)); if (from) ask("next", "real", "a party of 4 to the room next door", from, next.t); }
  // A Large one: the longest walk of up to 45 squares it can have, and a place a Medium reaches and it does not.
  // (Where a square is 25 ft a Large one takes no more of it than a man.)
  const L = new Answers(plan, {}, "large", net), corners = (plan.dist > 5 ? [] : good).map(([x, y]) => [x + 0.5, y + 0.5]).filter(p => p[0] < plan.area[2] - 1 && p[1] < plan.area[3] - 1 && L.stands(p) && L.ground().room(p) >= 0.95);
  let big = null;
  for (const s of spread(corners.filter(p => dry(p, 1)), 24)) { const f = L.ground().flood(s), far = corners.filter(p => dry(p, 1)).map(t => ({ s, t, d: L.ground().low(f, t) })).filter(x => x.d <= 45 && x.d > (big?.d ?? 4)).sort((a, b) => b.d - a.d); big = (far.length > 60 ? [...far.slice(0, 20), ...spread(far, 40)] : far).sort((a, b) => b.d - a.d).find(x => clean(L.ground().way(s, x.t, f).way) && clean(L.way(s, x.t))) ?? big; }
  if (big) {
    ask("large", "real", "a Large monster, its body 4 ft wide", [big.s], big.t, { size: "large" });
    const f = L.ground("lax").flood(big.s), no = corners.filter(p => dry(p, 1) && !(L.ground("lax").low(f, p) < Infinity) && low([p[0] - 0.5, p[1] - 0.5]) < Infinity).sort((a, b) => away(a, big.s) - away(b, big.s))[0];
    if (no) ask("toobig", "real", "a Large monster to a room it does not fit into", [big.s], no, { size: "large" });
  }
  // A secret door nobody has found: what lies behind it has no route, or only a longer one. Told as a wall, never as a door.
  let hid = null;
  for (const d of secrets) {
    const [ax, ay, bx, by] = d.c, len = Math.hypot(bx - ax, by - ay), at = side => good.concat(...all.filter(p => p !== main).map(p => p.squares)).filter(p => free.stands(p) && dry(p) && ((p[0] - (ax + bx) / 2) * -(by - ay) + (p[1] - (ay + by) / 2) * (bx - ax)) * side > 0 && away(p, [(ax + bx) / 2, (ay + by) / 2]) < 3).sort((p, q) => away(p, [(ax + bx) / 2, (ay + by) / 2]) - away(q, [(ax + bx) / 2, (ay + by) / 2]));
    const found = new Answers(plan, { open: [d.id] });
    for (const [p, q] of [[at(1), at(-1)], [at(-1), at(1)]]) { const a = p.find(x => low(x) < Infinity), b = a && q.find(x => found.low(a, x) < 6); if (!b) continue; const foot = free.low(a, b, "lax"), score = foot === Infinity ? 1e6 : foot; if (len && (!hid || score > hid.score)) hid = { a, b, score, id: d.id, foot }; }
  }
  if (hid) { const from = cluster(hid.a, 4, free, dry) ?? cluster(hid.a, 1); const o = ask("secret", "real", hid.foot === Infinity ? "a secret door nobody has found, the only way" : "a secret door nobody has found; there is a longer way", from, hid.b); o.secret = hid.id; }


  /* unreal */
  if (free.stands(ca) && free.stands(cb)) ask("corners", "unreal", "from the farthest place to the farthest place", [ca], cb);
  // Every door shut that can be while one way is left between the two ends.
  const ids = plan.lines.filter(l => l.door === 1).map(l => l.id);
  if (ids.length > 1) {
    const [a, b] = best ? [best.s, best.t] : [m.a, m.b], shut = [];
    const holds = s => { const g = groundOf(plan, w - 1 / 15, { all: 1, net: 8, doors: Object.fromEntries(s.map(i => [i, 0])) }); return g.way(a, b); }, sure = s => { const g = groundOf(plan, w, { all: 1, net: 8, doors: Object.fromEntries(s.map(i => [i, 0])) }); return g.low(g.flood(a), b) < Infinity; };
    // First those on the way of the moment: each that can be shut sends the walk another way.
    for (let way = holds(shut); way;) { const d = doorsOn(plan, way.way).find(x => !shut.includes(x.id) && sure([...shut, x.id])); if (!d) break; shut.push(d.id); way = holds(shut); }
    for (const i of ids) if (!shut.includes(i) && sure([...shut, i])) shut.push(i);
    const from = cluster(a, 4, new Answers(plan, { shut }));
    if (from && shut.length) ask("doors", "unreal", `${shut.length} of ${ids.length} doors shut, one way left`, from, b, { doors: { shut } });
  }
  // Heroes all over the map: each as far from the others as can be, on foot; to the place that is in the middle.
  const spots = [], floods = [];
  let at = m.a;
  for (let n = 0; n < 8; n++) { spots.push(at); floods.push(free.ground().flood(at)); const far = p => Math.min(...floods.map(f => free.ground().low(f, p))); at = good.reduce((x, y) => { const d = far(y); return d < Infinity && d > x.d ? { d, y } : x; }, { d: 0, y: m.a }).y; }
  const mid = spread(good, 200).reduce((x, y) => { const d = Math.max(...floods.map(f => free.ground().low(f, y))); return d < x.d ? { d, y } : x; }, { d: Infinity, y: good[0] }).y;
  ask("scattered", "unreal", "eight heroes in eight parts of the map meet at one place", spots.filter(p => free.stands(p)), mid);
  const crowdAt = best ? [best.s, best.t] : [m.a, m.b], mob = [crowdAt[0], ...spread(good, 12)].filter(p => free.low(p, crowdAt[1]) < Infinity).map(p => cluster(p, 24)).find(Boolean);
  if (mob) ask("crowd", "unreal", "a crowd of 24", mob, crowdAt[1], { crowd: true });
  const from = cluster(crowdAt[0], 4);
  if (from) ask("again", "unreal", "halfway, a second order to somewhere else", from, crowdAt[1], { then: { share: 0.5, goal: spots.toSorted((a, b) => free.low(crowdAt[1], b) - free.low(crowdAt[1], a)).find(p => free.low(crowdAt[1], p) < Infinity && free.stands(p) && away(p, crowdAt[0]) > 2) ?? mid } });
  // Walls that stop nobody on this floor, for their height: a walk that they would stop, or send round.
  if (plan.above.length) {
    const held = new Answers({ ...plan, lines: [...plan.lines, ...plan.above] }), long = (A, s) => { const f = A.ground().flood(s); return t => A.ground().low(f, t); };
    let over = null;
    for (const s of spread(good.filter(p => held.stands(p)), 30)) { const here = long(full, s), there = long(held, s); for (const t of good) { const d = here(t), e = d >= 5 && d <= 40 && held.stands(t) ? there(t) : 0, score = e === Infinity ? 1e4 - d : e > d * 1.8 + 3 ? e / d : 0; if (score > (over?.score ?? 0)) over = { s, t, score }; } }
    const from = over && cluster(over.s, 4);
    if (from) ask("height", "unreal", over.score > 5e3 ? "a walk over walls that end below this floor; were they held to stop anybody, there would be none" : "a walk over walls that end below this floor; were they held to stop anybody, it would be far longer", from, over.t).above = true;
  }
  /* the gaps: what a line slips through and a body does not, and what honest readers differ on */
  for (const size of ["small", "medium", "large"]) {
    const A = size === "large" ? L : size === "medium" ? free : new Answers(plan, {}, size, net), s = size === "large" ? big?.s : [m.a, m.b, mid].find(p => A.stands(p));
    if (!s) continue;
    const f = Object.fromEntries(["sure", "lax", "line"].map(k => [k, A.ground(k).flood(s)])), can = (k, p) => A.ground(k).low(f[k], p) < Infinity, places = (size === "large" ? corners : all.flatMap(p => p.squares)).filter(p => A.stands(p) && !can("sure", p));
    const doubt = places.filter(p => can("lax", p)).sort((a, b) => A.ground("lax").low(f.lax, a) - A.ground("lax").low(f.lax, b))[0], slip = places.filter(p => !can("lax", p) && can("line", p)).sort((a, b) => A.ground("line").low(f.line, a) - A.ground("line").low(f.line, b))[0];
    if (doubt) ask(`doubt-${size}`, "gap", `a gap a hand narrower than a ${size} body needs: open or shut?`, [s], doubt, { size });
    if (slip && size === "medium") ask(`slip-${size}`, "gap", "walls that do not quite meet: a line passes, a body does not", [s], slip, { size });
  }
  return { ...Object.fromEntries(["source", "scene", "level", "why"].map(k => [k, CHOSEN[key][k]])), print: plan.print, about: { squares: `${plan.W} x ${plan.H}`, walls: m.walls, doors: m.doors, secret: m.secret, oneWay: m.oneWay, levels: m.levels, walk: +m.walk.toFixed(0), detour: +m.detour.ratio.toFixed(0), series: m.series, offGrid: +m.offGrid.toFixed(2), short: m.short, large: m.wide[0.8], reach: m.reach }, asks };
}

const line = v => JSON.stringify(v), maps = { ...old };
/** One ask a line, so that a change can be read; written after every map. */
function save() {
  const text = Object.keys(CHOSEN).filter(k => maps[k]).map(k => { const { asks, ...m } = maps[k]; return `${line(k)}: { ${Object.entries(m).map(([a, b]) => `${line(a)}: ${line(b)}`).join(", ")}, "asks": [\n${asks.map(a => ` ${line(a)}`).join(",\n")}] }`; }).join(",\n");
  writeFileSync(file, `{ "note": "made by make.mjs; places are [column, row] in squares from the map's corner, far is [least, most] of the shortest way in squares, null: none", "maps": {\n${text}\n} }\n`);
}
const got = await plans(only.map(k => CHOSEN[k]));
for (const [i, key] of only.entries()) {
  if (got[i].error) { console.log(`${key}: ${got[i].error}`); continue; }
  const t = Date.now(); maps[key] = casesOf(key, got[i]); save();
  console.log(`${key.padEnd(10)} ${String(maps[key].asks.length).padStart(2)} asks, ${((Date.now() - t) / 1000).toFixed(0)} s: ${maps[key].asks.map(a => `${a.id.split(".")[1]} ${a.heroes.every(h => h.reach === "yes") ? a.heroes[0].far[1].toFixed(0) : a.heroes.map(h => h.reach[0]).join("") + (a.gap ? `(${a.gap.feet}ft)` : "")}`).join(", ")}`);
}
