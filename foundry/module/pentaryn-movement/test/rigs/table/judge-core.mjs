/**
 * What the new core is held to (context/plans/movement-core-2026-12.md, "What must hold in every case" and "Rules at the
 * table"), where that is not what 0.12 was held to: judge.mjs asks here for a run whose scenario says `engine: "core"`.
 * The number is the design's.
 *
 *   1 wall       nobody walks through a wall or door that was shut on the page that moves him. Others may see him pass a
 *                door that shut a moment ago (`ghost`, only told). A walker whose player is gone is the GM's page's to stop.
 *   2 share      at rest two circles (`circle` of a token's width: the setting, 70 % else) are in each other, and one of the two had room beside him, in sight and clear of
 *                everybody; without room, or with nobody there who could write him, it is only told, and so after an undo and with somebody the giver could not see. In a fight each has whole squares
 *   pushed       somebody steps aside further than PUSH squares, or again and again
 *   3 noway      "No route" was said, and there is a way with room to spare (reach.mjs; on a map of the key: key-reach)
 *     (4 is judge.mjs's `agree`, for every engine)
 *   5 writer     a page wrote a hero it does not answer for: his player's page does, or with him away the active GM's
 *                (a GM's converge is written by his own page)
 *     (6 is the cases without a GM, under all the other rules)
 *   7 silent     somebody who was called, or is a wolf, a cat who did not go or held fast, stays, and the giver was not told
 *   together     the members do not set off at once
 *   wentOn       somebody walks on after a click that ends his walk: the giver's or a GM's on anybody ends all, a player's own ends his hero's
 *   heldBack     a player's click on his own hero, who is not the giver, ended somebody else's walk too
 *   oldEnd       sent anew while he walks, he is drawn elsewhere than on his new way soon after it begins: on to the end of the older one
 *   leapt        a walk's write begins by putting him elsewhere than where he is seen
 *   goal         nothing ended his newest order, and he does not rest where it sent him: an older one won, or a walk that was over began again
 *   overspent    in a fight a hero was sent further than his speed (a drag is Foundry's own)
 *   offSquare    in a fight somebody who moved rests off the squares
 *   fightOn      somebody sent before a fight goes on after it has begun
 *   collision    Foundry's own wall test, asked on the page that sends a walk, finds a wall in its way
 */
import { hopOf } from "./engine.mjs";
import { away } from "./record.mjs";
import { surelyReaches } from "./reach.mjs";

const USERS = { bot: "Claude", bot2: "Claude", chief: "Chief", chief2: "Chief", helper: "Helper", a: "playerA", b: "playerB", c: "playerC", d: "playerD" };
/** The order in which Foundry makes one of them the active GM: by role, then by id. */
const GMS = ["Chief", "Claude", "Helper"];
const PUSH = 2, TOL_REST = 0.05, WENT_ON = 3, NEAR = 4, SLOW = 0.25;
/** A plan has "well under a second" from the click to the start. */
const START_MS = 1000;
/** A page stops what it moves itself as it hears of the door: a few frames. */
const FRAMES_MS = 100;
/** So long after its start (ms) a new way is walked, and he may be so far (squares) off it: he is turning; SPEED squares a second. */
const TURN_MS = 400, OLD_END = 1.5, SPEED = 6;
/** The card of a cat is gone after this long (ms). */
const CARD_MS = 30000;
/** Buttons that let a hero through walls, outside a fight. */
const ghost = run => run.steps.some(s => s.do === "tool" && s.name === "pentarynGhost" && s.on !== false) && !run.fought;
const isGM = key => key.length > 1;
export const named = (text, n) => new RegExp(`(^|[^\\w])${n}(?![\\w])`).test(text);

/** Who is there, by what was done at the table: `online(user, t)` true, false, or null while the others may not know yet. */
function presence(run, fuzz) {
  return (user, t) => {
    const mine = run.presence.filter(p => USERS[p.key] === user), at = when => { const on = new Map(); for (const p of mine) if (p.at <= when) on.set(p.key, p.on); return [...on.values()].some(Boolean); };
    return mine.some(p => Math.abs(p.at - t) <= fuzz) ? null : at(t);
  };
}

/**
 * Was this step past a wall the one in which a stop heard late (`late` ms at most) put him, however short? It ends where
 * the stop has him, and he was drawn passing there just before: who walks on through a wall to that place was not.
 */
function putBack({ moves, tracks = new Map() }, { at, name, route }, late) {
  const track = tracks.get(name) ?? [], k = track.findIndex(([t]) => t === at), [, x, y] = track[k] ?? [], is = (p, a, b = a) => away(p, { x: a[1], y: a[2] }, { x: b[1], y: b[2] }) < 3;
  const before = track.slice(0, Math.max(0, k)).filter(([t]) => t > at - late);
  return !route && moves.some(m => m.stop && m.name === name && Math.abs(m.at - at) <= late && is(m.route.at(-1), [at, x, y])) && before.some((b, i) => i && is({ x, y }, before[i - 1], b));
}

/** The complaints of rule 1, for the crossings one page recorded. */
export function crossings({ run, seats, fail, note, hop, online, doorName }) {
  const seen = new Set(), late = 4 * hop + 300;
  for (const s of seats) for (const r of s.seen) for (const c of r.crossings) {
    const move = r.moves.findLast(m => m.name === c.name && m.at <= c.at && !m.stop), by = c.by ?? move?.by, mover = online(by, c.at) !== false && seats.find(x => USERS[x.key] === by && !x.client.gone);
    const text = `${c.name} ${c.route ? "was sent" : "was drawn"} through ${c.door ? "the shut door" : "wall"} ${doorName(c.wall)} at ${c.at} ms${c.shutFor === null ? "" : `, shut for ${c.shutFor} ms`} (${s.key}'s page, moved by ${by ?? "nobody"})`;
    let rule = "wall", hard = true;
    if (ghost(run)) [rule, hard] = ["ghostly", false];
    else if (c.undo || (c.route && move?.undo)) [rule, hard] = ["undoStraight", false];
    // (So does a page whose line has just come back: it puts him, in one step, where he is by now.)
    else if (c.snap || putBack(r, c, late) || (c.leap && run.presence.some(p => p.key === s.key && p.on && p.at <= c.at && c.at - p.at <= late))) [rule, hard] = ["snap", false];
    else if (c.shutFor !== null) {
      if (c.shutFor <= FRAMES_MS) continue;
      const own = mover === s, eyes = mover && mover.client.canvas && !mover.client.realm.hidden && !mover.stale;
      // His own page says what it does; where that has no picture, or is gone, whoever sees him, a few round trips later.
      if (!own && (eyes || c.shutFor <= late || (c.route && mover))) [rule, hard] = ["ghost", false];
      else if (!own && !mover && !GMS.some(g => online(g, c.at))) [rule, hard] = ["ghost", false];
    }
    const key = `${rule} ${c.name} ${c.wall} ${!!c.route}`;
    if (!seen.has(key)) (hard ? fail : note)(rule, text, { door: c.door });
    seen.add(key);
  }
}

/** Is the other somebody whom the giver of the one's last order did not see as he gave it? They may rest on each other, and nothing is said. */
export const unseenBy = (orders, a, b) => [[a, b], [b, a]].some(([n, other]) => { const o = orders.findLast(x => x.members.includes(n)); return !!o?.sees && !o.members.includes(other) && !o.sees.includes(other); });

/** How far p is from the line p0-p1. */
const toLine = (p, [x0, y0, x1, y1]) => { const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.y - y0) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x - x0 - t * dx, p.y - y0 - t * dy); };

/** Rule 2. `walls`: those that stand at the end, [x0, y0, x1, y1] in pixels; `regions`: [{ at: [row, col, rows, cols] }]: room beyond the edge of one is none, for he would be put back to where it ends his walk. */
export function sharing({ regions = [], names, start, end, G, hidden, moved, fought = false, fighters = new Set(names), circle = 0.7, walls = [], able = () => true, unseen = () => false, fail, note, at }) {
  const lines = walls.map(c => c.map(v => v / G)), mid = (t, size) => ({ x: t.x / G + size / 2, y: t.y / G + size / 2 }), shareOf = (a, b) => (fought && fighters.has(a) && fighters.has(b) ? 1 : circle);
  const into = (p, q, n, o) => ((start[n].size + start[o].size) / 2) * shareOf(n, o) - Math.hypot(p.x - q.x, p.y - q.y), depth = (list, a, b) => into(mid(list[a], start[a].size), mid(list[b], start[b].size), a, b);
  // Sure room: a place within a square and a quarter that is clear of all, and half a body's width of floor beside the straight way there.
  const room = n => { const size = start[n].size, p = mid(end[n], size), others = names.filter(o => o !== n && !hidden.has(o)), near = lines.filter(l => toLine(p, l) < 2 + size); return Array.from({ length: 240 }, (_, k) => ({ x: p.x + (1 + Math.floor(k / 24)) / 8 * Math.cos(k * Math.PI / 12), y: p.y + (1 + Math.floor(k / 24)) / 8 * Math.sin(k * Math.PI / 12) }))
    .some(q => regions.every(({ at: [row, col, h, w] }) => { const [is, to] = [p, q].map(m => m.x >= col && m.x <= col + w && m.y >= row && m.y <= row + h); return is === to; }) && others.every(o => into(q, mid(end[o], start[o].size), n, o) < 0) && [0, 0.25, 0.5, 0.75, 1].every(f => near.every(l => toLine({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f }, l) >= size / 2))); };
  for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) {
    if (hidden.has(a) || hidden.has(b) || (!moved(a) && !moved(b)) || depth(start, a, b) > TOL_REST || unseen(a, b)) continue;
    const d = depth(end, a, b);
    if (d > TOL_REST) (fought || [a, b].some(n => moved(n) && able(n) && room(n)) ? fail : note)("share", `${a} and ${b} rest ${d.toFixed(2)} square inside each other at ${at(end[a], G)}`, { pair: [a, b] });
  }
}

/** Everything else. */
export function coreRules(ctx) {
  const { run, scenario, tokens, map, G, names, start, end, moved, seats, moves, by, orders, told, near, fail, note, at, online } = ctx, hop = hopOf(scenario), slow = (scenario.cpu ?? 0) > SLOW;
  const token = n => tokens.find(t => t.name === n), undone = run.steps.some(s => s.do === "undo"), taken = orders.filter(o => o.taken);
  // (An order that was refused is judged too: whether the reason is true, and told. A greyed entry was no order.)
  const given = orders.filter(o => !o.menu || o.menu.enabled);

  /* 5: every write by the page that answers for that hero */
  const all = new Map();
  for (const s of seats) for (const r of s.seen) for (const m of r.moves) all.set(`${m.name} ${m.by} ${m.to.x} ${m.to.y} ${m.stop} ${Math.round(m.at / 500)}`, m);
  const wrote = new Set();
  for (const m of [...all.values()].toSorted((a, b) => a.at - b.at)) {
    // (Who drags a token walks it by his own page.)
    // (Whoever makes a new token puts it clear of the others.)
    if (m.step && run.steps.some(s => s.do === "paste" && s.token === m.name && USERS[s.who] === m.by)) continue;
    if (m.undo || run.orders.some(o => o.held?.includes(m.name) && USERS[o.who] === m.by && m.at >= o.at) || m.route.some(p => p.jump) || run.orders.some(o => ["put", "arrow"].includes(o.kind) && o.members.includes(m.name) && m.at >= o.at)) continue;
    const mine = USERS[token(m.name).owner], here = mine ? online(mine, m.at) : false, gm = GMS.map(g => [g, online(g, m.at)]).filter(([, on]) => on !== false), first = gm.findIndex(([, on]) => on);
    const may = [...(here !== false ? [mine] : []), ...(here !== true || (run.fighters.has(m.name) && m.step) ? gm.slice(0, first < 0 ? undefined : first + 1).map(x => x[0]) : [])];
    // A GM's converge is written by his own page, every token of it, so that one Ctrl+Z takes it back.
    if (run.orders.some(o => o.converge && USERS[o.who] === m.by && o.members.includes(m.name) && m.at >= o.at)) continue;
    if (!may.includes(m.by) && !wrote.has(m.name)) { wrote.add(m.name); fail("writer", `${m.name} was written by ${m.by} at ${m.at} ms; ${may.join(" or ") || "nobody"} answers for him`); }
  }

  /* pushed */
  for (const [n, all] of by) for (const [i, m] of all.filter(m => m.step).entries()) {
    const far = Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y) / G, before = all.filter(x => x.step)[i - 1];
    if (!run.fought && far > PUSH * Math.max(1, start[n].size / 2) + 0.05) fail("pushed", `${n} steps ${far.toFixed(1)} squares aside at ${m.at} ms`);
    if (before && !all.some(x => x.walk && x.at > before.at && x.at <= m.at)) (run.fought ? note : fail)("pushed", `${n} steps aside again at ${m.at} ms`);
  }

  for (const o of orders) {
    // (A player has no line there in a fight: he drags.)
    if (o.menu && !o.menu.label && (isGM(o.who) || !run.fought || o.at < run.foughtAt)) fail("error", `${o.who}'s right-click menu ${o.menu.open ? `has no entry for "${o.how}"` : "did not open"}`);
    /* together */
    const firsts = Object.entries(o.sent).filter(([n]) => !o.cut || !run.steps.some(s => s.from > o.at && s.from < o.at + o.sent[n]));
    for (const [n, ms] of firsts) if (ms > START_MS + 4 * hop) (slow ? note : fail)("together", `${n} set off ${ms} ms after ${o.who}'s ${o.how ?? o.kind}`);
  }

  /* 7: whoever stays, and why */
  // (By when it was given: a step may begin before the one that is listed ahead of it.)
  const last = given.reduce((a, b) => (!a || b.at >= a.at || a.at === Infinity ? b : a), undefined), nobody = last && !Object.keys(last.sent).length, giver = last && run.seats.get(last.who), deaf = !giver || giver.client.gone || giver.reloaded || giver.stale;
  if (last && !deaf && !run.fought) {
    // (Sent up to a shut door: whoever already stands about where the first of them rests need not move.)
    const first = last.members[0], atDoor = n => /shut door is in the way/.test(told(last.who)) && near(n, { to: { x: end[first].x + (start[first].size * G) / 2, y: end[first].y + (start[first].size * G) / 2 } });
    const text = told(last.who), veiled = n => token(n).hidden, ended = run.steps.some(s => s.do === "click" && s.from >= last.at && s.from < last.at + START_MS + 4 * hop && (s.who === last.who || isGM(s.who)));
    // (What bars a drag its ruler shows, and who follows stays with him; that his dead familiar lies where it lay, nobody has to tell him.)
    if (!last.held || last.held.some(moved)) for (const n of last.members) if (!last.held?.includes(n) && !(last.held && token(n).statuses?.includes("dead")) && !(n in last.sent) && !veiled(n) && !named(text, n) && !moved(n)) (ended || near(n, last) || atDoor(n) || undone || (nobody && text) ? note : fail)("silent", `${n} did not move for ${last.who}'s ${last.how ?? last.kind}, and ${last.who} was not told why; told: ${text || "nothing"}`);
    const called = last.how === "one" ? n => n === run.steps.findLast(s => s.do === "go").token : !last.chosen && ["follow", "ahead"].includes(last.how) ? () => true : () => false, went = new Set(orders.filter(o => o.how === "card").flatMap(o => o.members));
    for (const t of tokens) {
      if ((nobody && text) || !start[t.name] || !t.owner || t.owner === last.who || t.up || t.hidden || t.statuses?.includes("dead") || run.heroOf(t.owner) !== t.name || !called(t.name) || last.members.includes(t.name) || went.has(t.name)) continue;
      const cat = (run.modes[t.owner] ?? "follow") === "ask", no = run.steps.some(s => s.do === "answer" && s.who === t.owner && !s.go), waiting = cat && !no && run.seats.has(t.owner) && run.finished - last.at < CARD_MS;
      if (!named(text, t.name) && !waiting) fail("silent", `${t.name} stays (${cat ? "asked, and did not go" : t.statuses?.length ? t.statuses.join() : "a lone wolf"}), and ${last.who} was not told; told: ${text || "nothing"}`);
    }
  }

  /* 3: no way, it says */
  if (last && !last.cut && !scenario.key && scenario.explored !== true) {
    const text = told(last.who), foes = m => names.filter(n => n !== m && !last.members.includes(n) && (token(n).disposition ?? 1) !== (token(m).disposition ?? 1) && !token(n).hidden && !token(n).statuses?.includes("dead")).map(n => ({ x: start[n].cx, y: start[n].cy, size: start[n].size }));
    if (/No route/.test(text)) for (const n of last.members.filter(n => !moved(n) && (last.members.length === 1 || nobody || named(text, n)))) {
      if (surelyReaches(map, { walls: run.walls, shut: run.shut, bodies: foes(n), from: { x: start[n].cx, y: start[n].cy }, to: last.to, size: start[n].size })) fail("noway", `${n} was told there is no route, and there is one with room to spare; told: ${text}`);
    }
  }

  /* clicks on walkers (one this page does not show, out of its hero's sight, nobody clicks) */
  const clicks = run.fought || undone ? [] : run.steps.filter(x => x.do === "click" && x.reached && x.clear && x.seen && x.walking).toSorted((x, y) => x.from - y.from), ends = new Set();
  for (const step of clicks) {
    const seat = run.seats.get(step.who), order = run.orders.findLast(o => o.at < step.from && o.members.includes(step.token)), boss = order && (order.who === step.who || isGM(step.who) || order.of?.who === step.who);
    if (!order || seat.reloaded || seat.stale || (token(step.token).hidden && !isGM(step.who)) || run.orders.some(o => o.at > step.from)) { for (const n of names) ends.add(n); continue; }
    const whole = order.of ?? order, list = boss ? [whole, ...run.orders.filter(o => o.of === whole)].flatMap(o => o.members) : token(step.token).owner === step.who ? [step.token] : [];
    for (const n of list) {
      const again = ends.has(n);
      ends.add(n);
      const track = seat.seen[0].tracks.get(n), was = track?.findLast(p => p[0] <= step.until);
      if (!was) continue;
      const went = Math.hypot(end[n].x + (start[n].size * G) / 2 - was[1], end[n].y + (start[n].size * G) / 2 - was[2]) / G;
      // (Of two clicks the one soonest on his way counts, on every page: he goes back to where the first saw him.)
      if (!again && went > WENT_ON) fail("wentOn", `${n} went ${went.toFixed(1)} squares on after ${step.who} clicked ${step.token} at ${step.until} ms`);
    }
  }
  // (So does a click of his own player's that hit him as another lay over him, or as he just stopped.)
  for (const s of run.steps) if (s.do === "click" && token(s.token)?.owner === s.who) ends.add(s.token);
  const others = new Set(["door", "wall", "put", "leave", "reload", "offline", "go", "drag", "answer"]);
  // (A giver's or a GM's click that found him stopped already is an end all the same.)
  const bossy = run.steps.some(s => s.do === "click" && (isGM(s.who) || run.orders.some(o => o.who === s.who)) && !clicks.some(c => c.who === s.who && c.token === s.token));
  if (clicks.length && !bossy && !run.steps.some((s, i) => i && others.has(s.do))) for (const o of taken) for (const n of o.members) {
    const plan = by.get(n)?.find(m => m.at >= o.at - 1 && !m.stop);
    if (!ends.has(n) && plan && Math.hypot(plan.route.at(-1).x - end[n].x - (start[n].size * G) / 2, plan.route.at(-1).y - end[n].y - (start[n].size * G) / 2) > 2 * G) fail("heldBack", `${n} was on his way to ${at({ x: plan.to.x, y: plan.to.y }, G)} and rests at ${at(end[n], G)}: only ${clicks.map(c => `${c.who} clicked ${c.token}`).join(", ")}`);
  }

  /* sent anew: soon on the new way (the later parts of a cut way are no new way, and one overtaken or ended by then is nobody's; a page that shows another map draws nobody) */
  if (!run.fought) for (const s of seats) if (!slow && !s.stale && !s.reloaded && !s.client.gone && s.client.canvas && !run.steps.some(x => x.do === "stall")) for (const r of s.seen) for (const go of r.goes) {
    const m = r.moves.find(x => x.walk === go.id && x.id === go.token && !x.stop && !x.undo), t = Math.max(go.start, m?.at) + TURN_MS;
    if (!m?.drawn || r.goes.some(g => g.token === go.token && g.start > go.start && g.start - START_MS <= t) || r.ends.some(e => e.token === go.token && e.walk === go.id && e.at - 2 * hop <= t) || r.moves.some(x => x.id === go.token && x.at > m.at && x.at <= t && x.walk !== go.id)) continue;
    const at_ = r.tracks.get(m.name)?.findLast(p => p[0] <= t), way = m.route.slice(m.route.findLastIndex(p => p.jump) + (m.route.some(p => p.jump) ? 0 : 1)), far = at_ ? Math.min(...way.map((p, i) => away({ x: at_[1], y: at_[2] }, way[Math.max(0, i - 1)], p))) / G : 0;
    if (far > OLD_END + (SPEED * 4 * hop) / 1000 * (m.by !== s.client.game.user.name)) fail("oldEnd", `${m.name}, sent anew at ${Math.round(go.start)} ms, is ${far.toFixed(1)} squares off his new way at ${Math.round(t)} ms (${s.key}'s page)`);
  }

  /* a walk that is given while he walks begins where he is by then: on a page that has seen it all he is drawn near there */
  if (!run.fought) for (const s of seats) if (!s.stale && !s.reloaded && !s.client.gone && s.client.canvas && !run.steps.some(x => x.do === "stall")) for (const m of s.seen.flatMap(r => r.moves)) {
    const put = m.walk && !m.stop && !m.undo && m.drawn && m.route.findLast(p => p.jump), far = put ? Math.hypot(m.drawn.x - put.x, m.drawn.y - put.y) / G : 0;
    if (far > OLD_END + (SPEED * (START_MS + 4 * hop)) / 1000) fail("leapt", `${m.name} is put ${far.toFixed(1)} squares away as a walk of his begins at ${m.at} ms (${s.key}'s page)`);
  }

  /* the newest order is the last word: with nothing after it that moves or ends him he rests at its end (a trap or a wall his giver had not heard of is told by name; with his player and every GM gone nobody can write him) */
  const goes = seats.flatMap(s => s.seen.flatMap(r => r.goes)), ends_ = new Set(seats.flatMap(s => s.seen.flatMap(r => r.ends)).map(e => `${e.token} ${e.walk}`));
  if (!run.fought && !undone) for (const n of names) {
    const go = goes.filter(g => g.token === start[n].id).reduce((a, b) => (!a || b.start > a.start || (b.start === a.start && b.id > a.id) ? b : a), null), sent = go && moves.filter(m => m.walk === go.id && m.name === n);
    if (!sent?.length || ends_.has(`${go.token} ${go.id}`) || by.get(n)?.some(m => m.at > sent[0].at && (m.stop || !m.walk)) || !GMS.some(g => online(g, run.finished)) && token(n).owner && !online(USERS[token(n).owner], run.finished)) continue;
    const far = Math.hypot(end[n].x - go.to.x, end[n].y - go.to.y) / G;
    if (far > TOL_REST) (named(seats.map(s => told(s.key)).join(" | "), n) ? note : fail)("goal", `${n} rests at ${at(end[n], G)}, ${far.toFixed(1)} squares from ${at(go.to, G)}, where his newest order sent him`);
  }

  /* Foundry's own wall test, on the ways as they were sent (record.mjs `hits`) */
  if (!ghost(run) && !undone) for (const s of seats) for (const m of s.seen.flatMap(r => r.moves)) if (m.hits?.length && !m.stop && !m.undo && !run.orders.some(o => o.kind === "put" && o.members.includes(m.name))) { fail("collision", `Foundry finds a wall in ${m.name}'s way at ${at(m.hits[0], G)}, sent at ${m.at} ms (${s.key}'s page)`); break; }

  /* fights */
  if (run.fought && !undone) for (const n of new Set(run.orders.filter(o => o.at < run.foughtAt).flatMap(o => o.members))) {
    // (A hidden page, or one that looks at another map, draws nobody: its picture is an old one.)
    const seat = seats.find(s => s.client.canvas && !s.reloaded && !s.stale && !s.client.gone && !run.steps.some(x => ["hide", "view"].includes(x.do) && x.who === s.key)), was = seat?.seen[0].tracks.get(n)?.findLast(p => p[0] <= run.foughtAt + 2 * hop + FRAMES_MS);
    if (!was || run.orders.some(o => o.at >= run.foughtAt && o.members.includes(n))) continue;
    const far = Math.hypot(end[n].x + (start[n].size * G) / 2 - was[1], end[n].y + (start[n].size * G) / 2 - was[2]) / G;
    // (He may have to go past everybody who rests nearer: in a passage one wide the last free square is behind them all.)
    const nearer = names.filter(o => o !== n && Math.hypot(end[o].x + (start[o].size * G) / 2 - was[1], end[o].y + (start[o].size * G) / 2 - was[2]) / G < far).length;
    if (far > Math.max(WENT_ON, nearer + 1)) fail("fightOn", `${n} went ${far.toFixed(1)} squares on after the fight began at ${Math.round(run.foughtAt)} ms`);
  }
  if (run.fought) for (const n of names) {
    if (!run.over && (run.fighters.has(n) || run.orders.some(o => o.at >= run.foughtAt && o.members.includes(n))) && moved(n) && by.get(n)?.some(m => m.at > run.foughtAt) && [end[n].x, end[n].y].some(v => Math.abs(v / G - Math.round(v / G)) > 0.02)) fail("offSquare", `${n} rests off the squares in a fight, at ${at(end[n], G)}`);
    // (How far a drag may go is Foundry's to say, and its ruler's to show; too far only warns of a converge.)
    const { walk = 30, fly } = token(n), mine = run.orders.filter(o => o.members.includes(n));
    if (!fly && run.spent[n] > walk && mine.length && mine.every(o => o.kind !== "drag" && !o.converge && o.at > run.foughtAt)) fail("overspent", `${n} walked ${run.spent[n]} ft of his ${walk}`);
  }
}

/** Is anybody there who can write a hero of this player's? */
export const answered = (online, owner, t) => [USERS[owner], ...GMS].some(u => u && online(u, t));
export const presenceOf = run => presence(run, 4 * hopOf(run.scenario) + 300);
