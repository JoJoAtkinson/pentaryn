/**
 * What is wrong with a run that was played (play.mjs)? The live matrix's judge (automation/browser-test/
 * movement-playground/vault/lib.py) and the simulator's hard rules, on what every page saw and what the server holds.
 * Hard, always:
 *   error        a page threw, or logged an error; a step could not be done
 *   fallback     the module gave up and let core move, or its breaker tripped
 *   wall         a token was drawn, or sent, through a wall or a door that this page has known shut for a while
 *   restOverlap  two tokens rest inside each other (circles, deeper than 0.05 square) that did not at the start
 *   moving       something still moves or waits at the end
 *   agree        a page shows or holds a token elsewhere than the server does
 *   uncalled     a token moved that nobody's order was for
 *   wentOn       a token went on after a click that should have stopped it (its owner's, a GM's, or the group's sender's)
 *   oldEnd       sent anew with the party while it still walked, a token walks to the end of its order before, and only then turns
 *   late         a member's first move came more than 4 s after the drop or click
 *   overspent    in a fight a member of a group's drag walked further than its speed (one dragged alone may: that is dnd5e's to say; and so may those sent before the fight)
 *   lost         a member of the last order neither moved nor was named in a notice to who gave it
 * Only told: `snap`, a leap past a wall to where a stop heard late put the token; `undoStraight`, core's undo draws the
 * way back in a straight line; `missed`, a page that lost moves with its line draws the next one straight. `late` and `lost` are judged on an order nothing cut into (a click, a door, a fight, a page gone, another order); of
 * one that was cut into, a member nobody named is reported in `soft`. And whatever the scenario's `expect` says.
 * A run of the new core (`engine: "core"`) is held to the rules of judge-core.mjs instead of `wall`, `restOverlap`, `late`,
 * `lost`, `wentOn` and `overspent` as they stand here; the others hold for both.
 */
import { hopOf } from "./engine.mjs";
import { answered, coreRules, crossings, presenceOf, sharing, unseenBy } from "./judge-core.mjs";
import { keyFails } from "./key/rules.mjs";
import { looksLike } from "./known.mjs";

const TOL_REST = 0.05, SENT_MS = 4000, WENT_ON = 3, NEAR = 4, OLD_END = 1.5, SPEED = 6;
/** On a page this slow (play.mjs `cpu`) the clock is a guess too far to fail anybody for being late. */
const SLOW = 0.25;
/** The click that dropped it is no stop: a page lets its own drop walk this long first (400 ms in the module, and the press). */
const OWN_DROP_MS = 520;
/** Steps that may rightly end or change an order under way. */
const CUTS = new Set(["click", "door", "fight", "offline", "reload", "leave", "undo", "party", "api", "drag", "follow", "hide", "view", "activate", "turn", "wall", "put", "stall", "dim", "hurt", "clickUnder", "clickDoor", "go", "mode", "arrow", "sit", "pause"]);

export function judge(run) {
  const { map, tokens, start, scenario, table } = run, core = scenario.engine === "core", line = hopOf(scenario), G = map.grid, fails = [], soft = [], expect = scenario.expect ?? {};
  const fail = (rule, text, more = {}) => { const f = { rule, text, ...more }; f.known = core ? null : looksLike(f); fails.push(f); }, note = (rule, text) => soft.push({ rule, text });
  const end = Object.fromEntries(Object.entries(run.end).map(([id, t]) => [t.name, { ...t, id }]));
  const seats = [...run.seats.values()], names = Object.keys(start);
  const moved = n => start[n].x !== end[n].x || start[n].y !== end[n].y;
  const watch = seats.find(s => s.key === "bot" && !s.reloaded && !s.client.gone) ?? seats.find(s => !s.reloaded && !s.stale && !s.client.gone) ?? seats[0];
  const moves = watch.seen.flatMap(r => r.moves), by = Map.groupBy(moves, m => m.name);
  const toasts = Object.fromEntries(seats.map(s => [s.key, table.clients.filter(c => c.name === s.key).flatMap(c => c.toasts).filter(t => t.at >= run.begun)]));
  // What someone who used the API was answered counts as told.
  const told = key => [...(toasts[key] ?? []).map(t => t.text), ...run.answers.filter(a => a.who === key).flatMap(a => [a.ok ? null : a.reason, ...(a.stayed ?? []).map(x => `${x.name}: ${x.reason}`)])].filter(Boolean).join(" | ");
  const names_ = (text, n) => new RegExp(`(^|[^\\w])${n}(?![\\w])`).test(text);

  for (const b of run.broken ?? []) fail("error", b);
  // (Wall Height reads canvas.tokens on a page without a canvas, the GM's bot: its own error, nothing of ours in it.)
  const foreign = e => scenario.others?.length && /\/modules\/(?!pentaryn)/.test(e) && !/pentaryn/.test(e);
  for (const e of table.errors) foreign(e) ? note("foreign", e.slice(0, 300)) : fail("error", e.slice(0, 700));
  for (const e of run.loading) note("loading", e.slice(0, 300));
  for (const s of seats) {
    if (s.client.gone) continue;
    const st = s.client.api.status(), f = st.telemetry?.fallbacks ?? {}, n = Object.entries(f).filter(([, v]) => v);
    if (n.length) fail("fallback", `${s.key}: ${JSON.stringify(f)}`);
    if (st.telemetry?.tripped || st.tripped) fail("fallback", `${s.key}: the breaker tripped`);
  }

  // A door that shuts under a walker: the page that hears of it needs a round trip or two to stop what the GM walks.
  const grace = 4 * line + 300, seen = new Set();
  const here = new Set(seats.filter(s => !s.client.gone && !s.reloaded).map(s => s.client.game.user.name));
  const online = core && presenceOf(run);
  if (core) crossings({ run, seats, fail, note, hop: line, online, doorName: id => doorName(map, id) });
  else for (const s of seats) for (const r of s.seen) for (const c of r.crossings) {
    if (c.shutFor !== null && c.shutFor <= grace) continue;
    // Whoever sent it can only know the doors his own page has heard of: a page at work hears late. His page's record judges what he sent.
    if (c.route && c.shutFor !== null) { const by = r.moves.find(m => m.name === c.name && m.at === c.at)?.by; if (by !== s.client.game.user.name && here.has(by)) continue; }
    // A page whose line dropped never heard of a move: core draws the next one straight from where it last had the token, with the drag help off too (table.cases.mjs).
    const missed = !c.route && s.stale && watch !== s && watch.seen.flatMap(w => w.moves).some(m => m.name === c.name && !m.stop && m.at < c.at && !r.moves.some(x => x.to.x === m.to.x && x.to.y === m.to.y && Math.abs(x.at - m.at) < grace + 5000));
    const key = `${c.name} ${c.wall} ${!!c.route} ${!!(c.snap || c.undo)}`;
    if (c.route && run.steps.some(x => x.do === "undo") && r.moves.some(m => m.undo && m.name === c.name && Math.abs(m.at - c.at) < 2)) continue;
    if (!seen.has(key)) (c.snap || c.undo || missed ? note : fail)(c.undo ? "undoStraight" : c.snap ? "snap" : missed ? "missed" : "wall", `${c.name} ${c.route ? "was sent" : "was drawn"} through ${c.door ? "the shut door" : "wall"} ${doorName(map, c.wall)} at ${c.at} ms${c.shutFor === null ? "" : `, shut for ${c.shutFor} ms`} (${s.key}'s page)`,
      { door: c.door });
    seen.add(key);
  }

  const mid = (t, size) => ({ x: t.x / G + size / 2, y: t.y / G + size / 2 }), hidden = new Set(tokens.filter(t => t.hidden || t.thing || t.disposition === -2 || t.statuses?.includes("dead") || (t.type === "npc" && t.hp === 0) || run.steps.some(s => s.do === "hurt" && s.token === t.name)).map(t => t.name));
  const depth = (list, a, b) => { const ra = start[a].size, rb = start[b].size, p = mid(list[a], ra), q = mid(list[b], rb); return (ra + rb) / 2 - Math.hypot(p.x - q.x, p.y - q.y); };
  const saidSo = Object.values(toasts).flat().map(t => t.text).filter(t => /Drag it clear/.test(t)).join(" ");
  // (At another height, or let go with Shift: they may.)
  const high = n => tokens.find(t => t.name === n).high ?? 0;
  if (core) sharing({ regions: scenario.world?.regions, names, start, end, G, hidden, moved, fought: run.fought && !run.over, fighters: run.fighters, circle: (scenario.world?.settings?.["pentaryn-movement.restCircle"] ?? 70) / 100, able: n => !run.steps.some(x => x.do === "undo") && answered(online, tokens.find(t => t.name === n).owner, run.finished), walls: run.walls.filter(w => w.move !== 0 && (!w.door || run.shut.includes(w._id))).map(w => w.c), unseen: (a, b) => unseenBy(run.orders, a, b) || high(a) !== high(b) || run.steps.some(s => (s.shift || s.stacks) && [a, b].includes(s.token)), fail, note, at });
  else for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) {
    if (hidden.has(a) || hidden.has(b) || (!moved(a) && !moved(b)) || depth(start, a, b) > TOL_REST) continue;
    const d = depth(end, a, b);
    // Two people sent them there before either could know of the other's: one was written while the other's order was planned.
    const hop = 2 * line + 60, [m, o] = [a, b].map(n => by.get(n)?.at(-1)).toSorted((x, y) => (x?.at ?? 0) - (y?.at ?? 0));
    const later = o && run.orders.findLast(x => x.at < o.at), first = later && moves.find(x => x.at >= later.at)?.at;
    const race = !!m && !!o && ((m.by !== o.by && o.at - m.at <= hop) || (new Set(run.orders.map(x => x.who)).size > 1 && m.at > later?.at - hop && m.at < first + hop));
    // Core's undo asks nobody whether the old place is still free. Whoever sent them was gone before the last was sent: the one in the way never left (movement.md, known limits).
    const gone = run.orders.some(x => x.members.includes(a) && x.members.includes(b) && (run.seats.get(x.who).reloaded || run.seats.get(x.who).client.gone));
    if (d > TOL_REST) (race || gone || run.steps.some(x => x.do === "undo") || names_(saidSo, a) || names_(saidSo, b) ? note : fail)("restOverlap", `${a} and ${b} rest ${d.toFixed(2)} square inside each other at ${at(end[a], G)}`, { pair: [a, b] });
  }

  if (run.fought && !core) for (const n of new Set(run.orders.filter(o => o.kind === "drag" && o.members.length > 1 && o.at > run.foughtAt).flatMap(o => o.members))) {
    const { walk = 30, fly } = tokens.find(t => t.name === n);
    if (!fly && run.spent[n] > walk && run.orders.every(o => (o.members.length > 1 && o.at > run.foughtAt) || !o.members.includes(n))) fail("overspent", `${n} walked ${run.spent[n]} ft of its ${walk} in ${run.orders[0].who}'s group drag`);
  }
  if (run.leftMoving.length) fail("moving", run.leftMoving.join(", "));
  for (const s of seats) {
    if (s.client.gone || s.stale) continue;
    const sceneDoc = s.client.game.scenes.get(watch.seen[0].scene), g = s.client.g;
    for (const n of names) {
      const d = sceneDoc.tokens.get(end[n].id)?._source;
      if (d?.x !== end[n].x || d?.y !== end[n].y) fail("agree", `${s.key} holds ${n} at ${d && at(d, G)}, the server at ${at(end[n], G)}`);
      const o = s.client.canvas && !s.client.realm.hidden && g.canvas.scene === sceneDoc && g.canvas.tokens.get(end[n].id);
      if (o && Math.hypot(o.position.x - end[n].x, o.position.y - end[n].y) > 1.5) fail("agree", `${s.key} draws ${n} at ${at(o.position, G)}, the server has it at ${at(end[n], G)}`);
    }
  }

  const called = new Set(run.orders.flatMap(o => o.members)), undone = run.steps.some(s => s.do === "undo");
  if (!undone) for (const n of names) if (moved(n) && !called.has(n) && !run.fighters.has(n)) fail("uncalled", `${n} went from ${at(start[n], G)} to ${at(end[n], G)}`);

  // An order nobody took ("Could not move: ...", or a greyed or missing entry) changes nothing for the one before it.
  const taken = run.orders.filter((o, i) => !o.refused && !(o.menu && !o.menu.enabled) && !(o.menu && (toasts[o.who] ?? []).some(t => t.at >= o.at && t.at < (run.orders[i + 1]?.at ?? Infinity) && /^Could not move:/.test(t.text))));
  const orders = run.orders.map(o => {
    const next = run.orders.find(x => x.at > o.at && taken.includes(x))?.at ?? Infinity, firsts = {};
    for (const n of o.members) { const m = by.get(n)?.find(m => m.at >= o.at - 1 && m.at < next && !m.stop && !m.step); if (m) firsts[n] = Math.round(m.at - o.at); }
    const cut = run.steps.some(s => CUTS.has(s.do) && s.from !== undefined && s.until > o.at + 1 && s.from < o.at + SENT_MS + 12000) || run.fought;
    return { who: o.who, kind: o.kind, ...(core ? { how: o.how, held: o.held, chosen: o.chosen, converge: o.converge, of: o.of && run.orders.indexOf(o.of), sees: o.sees } : {}), at: Math.round(o.at), menu: o.menu, to: o.to, members: o.members, taken: taken.includes(o), firstMove: Math.min(...Object.values(firsts)), lastSent: Math.max(0, ...Object.values(firsts)), sent: firsts, cut };
  });
  const near = (n, o) => Math.max(Math.abs(end[n].x + (start[n].size * G) / 2 - o.to.x), Math.abs(end[n].y + (start[n].size * G) / 2 - o.to.y)) <= NEAR * G;
  if (!core) for (const o of orders) {
    const refused = !Object.keys(o.sent).length, text = told(o.who);
    if (!o.cut) for (const [n, ms] of Object.entries(o.sent)) if (ms > SENT_MS + 2 * (scenario.latency ?? 20) + 100) ((scenario.cpu ?? 0) > SLOW ? note : fail)("late", `${n} set off ${ms} ms after ${o.who}'s ${o.kind}`, { walls: map.walls.length, squares: (map.width * map.height) / (G * G) });
    if (o !== orders.findLast(x => x.taken)) continue;
    // Where they were sent already: nobody has to go anywhere.
    if (refused && (orders.length > 1 || o.members.every(n => near(n, o)))) { note("lost", `${o.who}'s last ${o.kind} moved nobody`); continue; }
    if (refused) { if (!expect.none && !o.cut && !text) fail("lost", `${o.who}'s ${o.kind} moved nobody, and no notice says why`); continue; }
    for (const n of o.members) if (!(n in o.sent) && !names_(text, n) && !moved(n)) {
      // Its slot may be where it stands.
      // Near is not far enough a rule on a map of walls: the key says who was left (key/rules.mjs key-left, key-silent).
      (o.cut || scenario.key || near(n, o) ? note : fail)("lost", `${n} did not move for ${o.who}'s ${o.kind} and no notice names it`);
    }
  }

  // A click that may stop a token, or the group of whoever sent it: they end about where that page drew them.
  // One that had arrived as the button went down is a token at rest: a click selects it (movement.md: "click a moving token to stop it").
  for (const step of core || run.fought || undone ? [] : run.steps.filter(x => x.do === "click" && x.reached && x.clear && x.walking).toSorted((x, y) => x.from - y.from)) {
    const seat = run.seats.get(step.who), t = tokens.find(x => x.name === step.token), order = run.orders.findLast(o => o.at < step.from), mine = order?.members.includes(step.token) && run.orders.every(o => o.who === step.who);
    if (t.hidden && step.who.length === 1) continue;           // core shows a hidden token to no player, its owner either (Token#isVisible): there is nothing to click
    if (seat.reloaded || seat.stale) continue;                 // that page no longer knows whom it sent, or its stop was lost with the line
    if (!(mine || t.owner === step.who || step.who.length > 1) || run.orders.some(o => o.at > step.from)) continue;
    const hop = line;
    const last = n => seat.seen[0].moves.findLast(m => m.name === n && !m.stop && m.at <= step.until + 4 * hop + 100), self = seat.client.game.user.name;
    if (seat.seen[0].moves.some(m => m.name === step.token && m.stop && m.by !== self && m.at > (last(step.token)?.at ?? 0) && m.at <= step.until + 2 * hop)) continue;       // somebody else had stopped it
    if (last(step.token)?.by === self && step.until - last(step.token).at < OWN_DROP_MS) continue;
    // On a slow line two people stop one walker: the server takes the stop that gets there first, where its giver saw him, and refuses the other, whose origin is gone. A mate stopped so by a click of his own, given before this one's stop could be seen there (four ways for one the GM walks), is judged by that click's page.
    const others = n => n !== step.token && run.steps.some(x => { const s = run.seats.get(x.who); return x.do === "click" && x.token === n && x.who !== step.who && x.reached && x.clear && x.walking && !s.reloaded && !s.stale && (tokens.find(t => t.name === n).owner === x.who || x.who.length > 1) && x.from < step.until + 4 * hop
      && (m => m?.stop && m.by === s.client.game.user.name)(seat.seen[0].moves.findLast(m => m.name === n)); });
    for (const n of mine ? order.members : [step.token]) {
      if (others(n)) continue;
      if (mine && (!last(n) || last(n).at < order.at || ![self, "Claude", "Chief", "Helper"].includes(last(n).by))) continue;       // not walking for this order
      const track = seat.seen[0].tracks.get(n) ?? [], was = track.findLast(p => p[0] <= step.until) ?? [0, start[n].cx, start[n].cy], went = Math.hypot(end[n].x + (start[n].size * G) / 2 - was[1], end[n].y + (start[n].size * G) / 2 - was[2]) / G;
      // Of several orders one may still have been in the making at the click.
      if (went > WENT_ON) (run.orders.filter(o => o.at < step.from).length > 1 ? note : fail)("wentOn", `${n} went ${went.toFixed(1)} squares on after ${step.who} clicked ${step.token} at ${step.until} ms`);
    }
  }

  // An order for a party takes over from where its giver sees each walker, on everybody's page. (One dragged alone is core's own move, which draws the new way after the old one; a fight's squares follow one another so too.)
  if (!run.fought && !core) for (const [i, o] of run.orders.entries()) {
    if (o.kind !== "party" && !(o.kind === "drag" && o.members.length > 1)) continue;
    const until = run.orders[i + 1]?.at ?? Infinity;
    for (const s of seats) {
      // Another page draws a token that has arrived on the giver's still on its last steps: by the line, and by its own slowness.
      if (s.stale || s.reloaded || (s.key !== o.who && ((scenario.cpu ?? 0) > SLOW || run.steps.some(x => x.do === "stall")))) continue;
      const most = OLD_END + (s.key === o.who ? 0 : (SPEED * 4 * line) / 1000);
      for (const m of s.seen[0].moves) if (m.at >= o.at && m.at < until && o.members.includes(m.name) && !m.stop && !m.undo && m.drawn && !m.route.some(p => p.jump)) {
        const far = Math.hypot(m.drawn.x - m.route[0].x, m.drawn.y - m.route[0].y) / G;
        if (far > most) fail("oldEnd", `${m.name}, sent anew by ${o.who}'s ${o.kind} at ${m.at} ms, first walks on to the end of its order before, ${far.toFixed(1)} squares off (${s.key}'s page)`);
      }
    }
  }

  if (core) coreRules({ run, scenario, tokens, map, G, names, start, end, moved, seats, moves, by, orders, told, near, fail, note, at, online });
  if (scenario.key) for (const f of keyFails(scenario, map, { start, end, moves, orders: orders.filter(o => (core ? !o.menu || o.menu.enabled : o.taken)), told })) fail(f.rule, f.text, f);

  /* ── what this scenario says ── */
  const lastOf = n => by.get(n)?.at(-1)?.to, any = orders.map(o => told(o.who)).join(" | ");
  for (const n of expect.arrive ?? []) if (!names_(any, n) && !(moved(n) && lastOf(n)?.x === end[n].x && lastOf(n)?.y === end[n].y)) fail("expect", `${n} is neither on its spot nor named: at ${at(end[n], G)}, last sent to ${lastOf(n) ? at(lastOf(n), G) : "nowhere"}`);
  for (const [n, [row, col]] of Object.entries(expect.exact ?? {})) if (end[n].x !== col * G || end[n].y !== row * G) fail("expect", `${n} is at ${at(end[n], G)}, not (${row}, ${col})`);
  for (const n of expect.none ? names : expect.stay ?? []) if (moved(n)) fail("expect", `${n} moved to ${at(end[n], G)}`);
  for (const n of expect.named ?? []) if (!names_(any, n)) fail("expect", `no notice names ${n}`);
  for (const n of expect.unnamed ?? []) if (names_(any, n)) fail("expect", `a notice names ${n}`);
  for (const [key, re] of Object.entries(expect.told ?? {})) if (!new RegExp(re).test(told(key))) fail("expect", `${key} was not told "${re}" but: ${told(key) || "nothing"}`);
  for (const [key, re] of Object.entries(expect.untold ?? {})) if (new RegExp(re).test(told(key))) fail("expect", `${key} was told: ${told(key)}`);

  const page = seats.find(s => s.client.canvas && !s.client.gone), st = seats.map(s => (s.client.gone ? null : s.client.api.status())), last = st.map(s => s?.party?.last).find(Boolean);
  return {
    ok: !fails.length, fails, soft, orders, why: Object.fromEntries(seats.map((s, i) => [s.key, st[i]?.group?.last?.reason ?? null])), start, end, spent: run.spent, answers: run.answers,
    toasts: Object.fromEntries(Object.entries(toasts).map(([k, l]) => [k, l.map(t => `${Math.round(t.at)}: ${t.text}`)])),
    steps: run.steps.map(s => ({ who: s.who, do: s.do, from: s.from, until: s.until, reached: s.reached, had: s.had, rest: s.rest, joined: s.joined, drawn: s.drawn, top: s.top, differs: s.differs })),
    facts: { tableMs: Math.round(table.clock.now - run.begun), realMs: run.realMs, firstMove: orders[0]?.firstMove ?? null, lastSent: orders[0]?.lastSent ?? null, planBusyMs: last?.busyMs ?? null, planWallMs: last?.planWallMs ?? null, longestTaskMs: Math.round(Math.max(0, ...seats.map(s => s.client.realm.longestMs ?? 0))),
      messages: table.net.sent, moves: moves.length, jumps: Math.max(0, ...seats.flatMap(s => s.seen.map(r => r.jumps.length))) },
    moves, jumps: seats.flatMap(s => s.seen.flatMap(r => r.jumps.map(j => ({ page: s.key, ...j, far: Math.hypot(j.to.x - j.from.x, j.to.y - j.from.y) / G })))), tracks: page ? drawnOn(page) : {}, pages: Object.fromEntries(seats.map(s => [s.key, drawnOn(s)])), map: { ...map, walls: map.walls.map(w => (w.door ? { ...w, ds: run.shut.includes(w._id) ? 0 : 1 } : w)) }, scenario,
  };
}

/** Where one person's page drew everybody: name -> [[ms, x, y], ...]. */
const drawnOn = s => Object.assign({}, ...s.seen.map(r => Object.fromEntries(r.tracks)));
const at = (p, G) => { const f = v => +(v / G).toFixed(2); return `(${f(p.y)}, ${f(p.x)})`; };
const doorName = (map, id) => Object.keys(map.doors).find(k => map.doors[k] === id) ?? id;
