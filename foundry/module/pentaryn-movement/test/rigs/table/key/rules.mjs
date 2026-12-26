/**
 * A run judged by the answer key (answer.mjs), for scenarios that carry a `key`: on top of judge.mjs's general rules.
 *   key-reach    the key finds a way to the destination and it is free: the one who leads (or walks alone) ends there
 *   key-length   walked further than the key's shortest way, by more than a tenth and a square
 *   key-refuse   a token ends where no way leads from its start, not even cutting corners
 *   key-door     only a shut door is in the way (not a locked one): nobody moves, and they are told
 *   key-none     no way and no spot within 3 squares (straight distance, as the use-doc snaps): nobody moves, and they are told
 *   key-snap     no way there: the token went somewhere further than 3 squares from the destination
 *   key-grid     rests off the grid on a map with every wall on a grid line (not asked of the new core: heroes rest loosely)
 *   key-gm       the GM refused a member of a plan although nothing had changed
 *   key-left     a member stays behind although a spot by the leader is free and it can walk there
 *   key-silent   a member stays away from the leader and is not named to who gave the order
 *   key-far      a member of a march ends far behind the nearest spots the leader left free
 * For the new core (`scenario.engine`): beyond a shut door the leader stands at one and nobody is told "No route"
 * (key-door), a click into rock (that he can know for rock) ends beside it within 2.5 squares, one on floor beyond a wall moves nobody (key-snap, key-none), a Large goes wherever one square is (4 ft), a drag's own ruler shows what is out of reach (nobody is told), and only
 * foes the giver sees are in the way.
 * Of a run something cut into (a door moved, a second order) only key-refuse is judged, with every door open.
 */
import { Key, overlaps } from "./answer.mjs";
import { AJAR, Grid, LOCKED, SHUT } from "./grid.mjs";

/** How much longer than the key's shortest a way may be: a tenth, and a square for the ends. */
const LONGER = 1.1, SLACK = 1.01, SNAP_OLD = 3, SNAP_CORE = 2.5;
/** A Large of the new core goes so many squares further for a place that fits it. */
const ROOMY = 4;

/** The squares walked by the moves of one token: a diagonal one, difficult ground two (sampled along each leg). */
function walked(grid, moves, G, size) {
  let sum = 0;
  for (const m of moves) for (let i = 1; i < m.route.length; i++) {
    const a = m.route[i - 1], b = m.route[i];
    if (b.jump) continue;
    const long = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / G, parts = Math.max(1, Math.ceil(long * 8));
    for (let k = 0; k < parts; k++) {
      const t = (k + 0.75) / parts, x = (a.x + (b.x - a.x) * t) / G, y = (a.y + (b.y - a.y) * t) / G, rough = off => { const [r, c] = [y - off, x - off].map(Math.floor); return grid.inside(r, c) && grid.rough[grid.i(r, c)]; };
      // (The middle of a big one says what he walks on: along the edge of hard ground half of him is over it.)
      sum += (long / parts) * (rough((size - 1) / 2) && rough(0) ? 2 : 1);
    }
  }
  return sum;
}

/** The map with its shut doors open ("shut": the locked stay), or all of them ("all"). */
function withDoors(grid, which) {
  const g = Grid.parse(grid.art());
  for (const d of g.doors()) if (which === "all" || d.code === SHUT) g.setLine(d.r, d.c, d.dr, d.dc, AJAR);
  return g;
}

/** Fails as [{ rule, text, ... what known.mjs tells them apart by }]. `seen`: { start, end, moves, orders, told(who) } as judge.mjs has them. */
export function keyFails(scenario, map, { start, end, moves, orders, told }) {
  const grid = Grid.parse(scenario.map.art), G = map.grid, oneWay = /[<>^v]/.test(scenario.map.art.join("")), fails = [], about = {}, fail = (rule, text, more) => fails.push({ rule, text, ...about, ...more });
  const tokens = Object.entries(start).map(([name, s]) => {
    const add = scenario.world.add.find(t => t.name === name), e = end[name];
    return { name, size: s.size, side: add.disposition ?? 1, from: { r: s.y / G, c: s.x / G, size: s.size }, to: { r: e.y / G, c: e.x / G, size: s.size } };
  });
  // For known.mjs: how walled, how big.
  Object.assign(about, { walls: map.walls.length, squares: grid.H * grid.W });
  const byName = new Map(tokens.map(t => [t.name, t])), moved = t => t.from.r !== t.to.r || t.from.c !== t.to.c, sq = p => `(${+p.r.toFixed(2)}, ${+p.c.toFixed(2)})`, rc = p => [Math.round(p.r), Math.round(p.c)];
  const core = scenario.engine === "core", ORDER = ["drag", "party", "api", "go"], events = scenario.steps.some(s => s.do === "door") || scenario.steps.filter(s => ORDER.includes(s.do)).length > 1, order = orders[0];
  if (!order) return fails;
  const members = order.members.map(n => byName.get(n)), group = members.length > 1;
  const bodies = m => tokens.filter(t => t.side !== m.side && !members.includes(t) && (events ? orders : [order]).every(o => !o.sees || o.sees.includes(t.name))).map(t => t.from);
  const keys = new Map(), keyFor = (m, more = {}) => { const id = JSON.stringify([m.size, m.side, more]); return keys.get(id) ?? keys.set(id, new Key(grid, { size: m.size, bodies: bodies(m), ...more })).get(id); };
  const asIs = events ? { doors: "all" } : {}, loose = (m, more = asIs) => keyFor(m, { strict: false, ...more });

  /** The squares this one can come to at all, corners cut. A Large of the new core: from any of its squares through ways one wide to any of them. */
  const reachOf = (m, more = asIs) => {
    const whole = loose(m, more).walk(rc(m.from));
    if (!core || m.size < 2) return whole;
    const one = loose({ size: 1, side: m.side }, more), [r, c] = rc(m.from), parts = [...Array(m.size ** 2).keys()].map(k => [Math.floor(k / m.size), k % m.size]), ways = parts.filter(([i, j]) => grid.floor(r + i, c + j)).map(([i, j]) => one.walk([r + i, c + j]));
    return whole.map((d, k) => Math.min(d, ...parts.flatMap(([i, j]) => { const [y, x] = [Math.floor(k / grid.W) + i, (k % grid.W) + j]; return grid.floor(y, x) ? ways.map(w => w[grid.i(y, x)]) : []; })));
  };
  for (const m of tokens) {
    if (!moved(m)) continue;
    const reach = reachOf(m);
    // Off the grid: on the way somewhere (a door cut it), the square under its middle.
    const [r, c] = rc(m.to);
    if (!events && !core && (Math.abs(m.to.r - r) > 0.01 || Math.abs(m.to.c - c) > 0.01)) fail("key-grid", `${m.name} rests off the grid at ${sq(m.to)}`);
    if (grid.inside(r, c) && !Number.isFinite(reach[grid.i(r, c)])) fail("key-refuse", `${m.name} is at ${sq(m.to)}, where no way leads from ${sq(m.from)}`);
  }
  if (events) return fails;
  // Nothing changed under anybody's feet, so the GM has no business refusing what was planned for him.
  const refused = /\(refused:(\w+)\)/.exec(told(order.who));
  if (refused) fail("key-gm", `the GM refused a member of a plan nothing had cut into (${refused[1]}); told: ${told(order.who)}`, { code: refused[1] });

  const step = scenario.steps.find(s => ORDER.includes(s.do)), dest = step.to;
  // The one that leads: the token dragged; Move party here by a player: their character. In a GM's converge nobody does (the nearest goes first): whoever came nearest.
  const lead = (order.converge && members.toSorted((a, b) => Math.hypot(a.to.r - dest[0], a.to.c - dest[1]) - Math.hypot(b.to.r - dest[0], b.to.c - dest[1]))[0]) || (byName.get(step.token ?? "Hero 1") ?? members[0]), SNAP = core ? SNAP_CORE + (lead.size > 1 ? ROOMY : 0) : SNAP_OLD;
  // (The new core rests on a foe the giver cannot see as on free floor.)
  const resting = tokens.filter(t => !members.includes(t) && !(core && t.side !== lead.side && order.sees && !order.sees.includes(t.name))).map(t => t.from), strict = keyFor(lead), far = strict.walk(rc(lead.from)), at = grid.inside(...dest) ? grid.i(...dest) : -1;
  const destFree = strict.free(dest, resting), reached = at >= 0 && Number.isFinite(far[at]), mayReach = at >= 0 && Number.isFinite(reachOf(lead)[at]);
  const off = (p, [r, c]) => Math.hypot(p.r - r, p.c - c), what = told(order.who) || "nothing";
  const still = rule => { for (const m of members) if (moved(m)) fail(rule, `${m.name} moved to ${sq(m.to)}; told: ${what}`); };
  const longer = (m, from, to, best) => {
    const mine = moves.filter(x => x.name === m.name && !x.stop && x.at >= order.at - 1), rough = grid.rough.some(Boolean);
    // A way that is clear in a straight line is core's own, over difficult ground too: the module searches past walls.
    if (!core && rough && mine.every(x => x.route.length === 2)) return;
    const went = walked(grid, mine, G, m.size);
    if (went > best * LONGER + SLACK + (rough ? 1 : 0)) fail("key-length", `${m.name} walked ${went.toFixed(1)} squares from ${sq(from)} to ${sq(to)}; the shortest is ${best}`);
  };
  // A dropped-on token makes a swarm: the leader goes to a square that touches it.
  const target = group && step.do === "drag" && at >= 0 ? tokens.find(t => !members.includes(t) && overlaps(t.from, { r: dest[0], c: dest[1], size: 1 })) : null;

  // Converge on a creature: ring by ring round it (four at most), no wall between; who finds no room there is named. A
  // place that touches it, that nobody took and one of those left out can walk to, is a fault.
  const creature = core && order.converge && tokens.find(t => !members.includes(t) && overlaps(t.from, { r: dest[0], c: dest[1], size: 1 }));
  if (creature) {
    for (const m of members) if (moved(m) && Math.max(Math.abs(m.to.r - dest[0]), Math.abs(m.to.c - dest[1])) > 4 + m.size + creature.from.size) fail("key-snap", `${m.name} is at ${sq(m.to)}, not round ${creature.name}`);
    const bare = new Key(grid), touching = [...bare.near(dest, 1)].filter(p => bare.free(p, tokens.map(t => t.to)) && bare.step(...p, dest[0] - p[0], dest[1] - p[1])), left = creature.from.size === 1 && members.find(m => m.size === 1 && !moved(m) && off(m.from, dest) > 1.5 && touching.some(p => Number.isFinite(keyFor(m).walk(rc(m.from))[grid.i(...p)])));
    if (left) fail("key-left", `${left.name} stayed at ${sq(left.from)} though there is room by ${creature.name}; told: ${what}`);
    return fails;
  }

  if (destFree && reached) {
    // (The new core rests him where the pointer left him, to the pixel of the screen it was on.)
    if (off(lead.to, dest) > (core ? 0.1 : 0)) {
      // Somebody of the group could not go and stands there. Or a foe the giver had not seen does: he comes there, sees him, and steps clear of him (way/apart.mjs), two squares at most.
      const met = core && tokens.some(t => t.side !== lead.side && order.sees && !order.sees.includes(t.name) && overlaps(t.to, { r: dest[0], c: dest[1], size: lead.size }) && off(lead.to, [t.to.r, t.to.c]) > 0.6) && off(lead.to, dest) <= 2.05;
      if (!met && !members.some(m => m !== lead && overlaps(m.to, { r: dest[0], c: dest[1], size: lead.size }))) fail("key-reach", `${lead.name} should be on (${dest}), a way of ${far[at]} squares, and is at ${sq(lead.to)}; told: ${what}`, { wave: oneWay && /\(wave\)/.test(what) });
    } else longer(lead, lead.from, lead.to, far[at]);
  } else if (!(destFree && mayReach) && !target) {
    // Is it only a shut door? Tokens aside (as the use-doc's "the only thing in the way"; for the new core with the foes the
    // giver knows of: a door behind a foe who fills the passage is not all that is in the way), corners cut or not: no way
    // as the doors stand, and one with the shut ones open. A locked door is a wall.
    const through = doors => at >= 0 && Number.isFinite(new Key(doors ? withDoors(grid, doors) : grid, { size: core ? 1 : lead.size, strict: false, ...(core ? { bodies: bodies(lead) } : {}) }).walk(rc(lead.from))[at]);
    // The new core walks up to it, and the others settle by him: judged below like any other place.
    const upToDoor = () => {
      // (In a converge whoever goes first: any of them.)
      const near = (order.converge ? members : [lead]).some(m => grid.doors().filter(d => d.code === SHUT || d.code === LOCKED).some(d => Math.hypot(m.to.r + (m.size - d.dr) / 2 - d.r - 0.5, m.to.c + (m.size - d.dc) / 2 - d.c - 0.5) <= (m.size + 1) / 2 + 0.75));
      if (!near) fail("key-door", `only a shut door is in the way, and ${lead.name} is not at one but at ${sq(lead.to)}; told: ${what}`);
      if (/No route/.test(what)) fail("key-door", `only a shut door is in the way, and ${order.who} was told: ${what}`);
      return near && !moved(lead);
    };
    if (core && !through(null) && through("all")) { if (upToDoor()) return fails; }
    else if (lead.size > 1 && /Stopped short/.test(what)) { /* decision 8: it goes as far as it fits, and says so */ }
    else if (!through(null) && through("shut")) {
      still("key-door");
      if (!/a door is shut/.test(what)) fail("key-door", `only a shut door is in the way, and ${order.who} was told: ${what}`);
    } else if (!(/is in the way/.test(what) && through(null))) {
      // (A way that only a token bars is told by its name, and nothing snaps: movement.md.)
      // The new core goes beside only what the page knows to be no floor: a foe's square, and rock where the player sees by
      // his token and has never seen in (a GM, whose name here is a word, knows it all). Behind a wall it is "No route there", floor or (seen by a page that sees all) rock.
      const floor = core && (lead.size === 1 || !(through(null) || mayReach)) && (!scenario.explored || order.who.length > 1 || grid.floor(...dest)) && !bodies(lead).some(b => overlaps(b, { r: dest[0], c: dest[1], size: 1 }));
      const soft = loose(lead), softFar = reachOf(lead), beside = (key, reach) => (floor ? [] : [...key.near(dest, SNAP)].filter(p => Math.hypot(p[0] - dest[0], p[1] - dest[1]) <= SNAP && (key.free(p, resting) || core && lead.size > 1) && Number.isFinite(reach[grid.i(...p)]))), spots = beside(soft, softFar);
      const ajar = { doors: "all" }, opened = core ? beside(loose(lead, ajar), reachOf(lead, ajar)) : [], least = list => Math.min(...list.map(p => Math.hypot(p[0] - dest[0], p[1] - dest[1])));
      // (Rock or a foe whose nearest floor is beyond a shut door, a Large through a door one wide too: a click beyond that door. Not to a place further off that is on this side of the wall.)
      if (least(opened) < least(spots)) { if (upToDoor()) return fails; }
      else if (!spots.length) { still("key-none"); if (!(core && step.do === "drag") && !/No route there/.test(what)) fail("key-none", `${floor ? `no way leads to (${dest})` : `no spot within ${SNAP} of (${dest}) is reachable`}, and ${order.who} was told: ${what}`); }
      // (The new core's heroes rest loosely: the near end of the way may be taken, and he stands beside whoever is there.)
      else if (moved(lead) && off(lead.to, dest) > SNAP + (core ? 1 : 0.01)) fail("key-snap", `${lead.name} is at ${sq(lead.to)}, ${off(lead.to, dest).toFixed(1)} squares from the destination (${dest})`);
      else if (!moved(lead) && off(lead.from, dest) > SNAP && spots.some(p => Number.isFinite(far[grid.i(...p)]) && strict.free(p, resting))) fail("key-snap", `${lead.name} did not move although (${spots.find(p => Number.isFinite(far[grid.i(...p)]))}) is ${SNAP} or less from (${dest}) and reachable; told: ${what}`);
    }
  }
  if (!group) return fails;
  if (!moved(lead) && !(lead.to.r === dest[0] && lead.to.c === dest[1])) {
    // Its own square may be the nearest spot within reach of the drop: then the others still gather.
    if ((!destFree || !mayReach) && off(lead.from, dest) > SNAP) for (const m of members) if (moved(m)) fail("key-none", `${m.name} moved although the leader ${lead.name} had no way; told: ${what}`);
    return fails;
  }
  for (const m of members) if (m !== lead && moved(m)) {
    const k = keyFor(m), d = k.walk(rc(m.from))[grid.i(...rc(m.to))];
    if (Number.isFinite(d)) longer(m, m.from, m.to, d);
  }
  // By the leader: spots ranked by the walk from him, round walls and foes, in squares of one (a Large one's top left).
  // A group put down where it stands is put down: nobody has to gather.
  if (target || oneWay || (lead.from.r === dest[0] && lead.from.c === dest[1])) return fails;
  const n = members.length, standing = tokens.map(t => t.to);
  const byLead = keyFor({ size: 1, side: lead.side }).walk(rc(lead.to));
  for (const m of members) {
    if (m === lead) continue;
    const k = keyFor(m), mine = k.walk(rc(m.from)), near = [], back = p => byLead[grid.i(...rc(p))];
    for (let i = 0; i < mine.length; i++) {
      if (!Number.isFinite(mine[i]) || !Number.isFinite(byLead[i])) continue;
      const p = [Math.floor(i / grid.W), i % grid.W];
      if (k.free(p, standing.filter(o => o !== m.to))) near.push([byLead[i], p]);
    }
    near.sort((a, b) => a[0] - b[0]);
    if (!moved(m)) {
      if (!(back(m.from) <= n + 3) && !new RegExp(`(^|[^\\w])${m.name}(?![\\w])`).test(what)) fail("key-silent", `${m.name} stayed at ${sq(m.from)}, ${back(m.from)} squares from the leader, and ${order.who} was not told; told: ${what}`);
      // Staying is right for one who stands by the leader already.
      const close = near.filter(([d]) => d <= n + 2);
      if (close.length && !(back(m.from) <= n + 2)) fail("key-left", `${m.name} stayed at ${sq(m.from)} though (${close[0][1]}), ${close[0][0]} from the leader, is free and ${mine[grid.i(...close[0][1])]} squares from it; told: ${what}`);
    } else if (near.length && Number.isFinite(back(m.to))) {
      // Only those that are free now count, plus the ones the others took; ahead of the leader costs up to 4 more.
      const bound = near[Math.min(near.length - 1, 2)][0] + n + 5;
      if (back(m.to) > bound) fail("key-far", `${m.name} ended ${back(m.to)} squares from the leader (at ${sq(m.to)}); there was room at ${near[0][0]}`);
    }
  }
  return fails;
}

