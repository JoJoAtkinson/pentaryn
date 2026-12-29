/**
 * Pentaryn Movement — plan: the ways of everybody who goes, and who stays and why, worked out on the page of whoever asks.
 * The same for one hero and for the party, for an order and for its preview. Sends nothing, writes nothing.
 */
import { setting } from "../settings.mjs";
import { timesFor } from "./order.mjs";
import { carries, knownGround, readGround } from "./read.mjs";
import { floodTo, leave, lookFrom, middleOf, sides, sliced, wayFor, wayToDoor } from "./search.mjs";
import { FINE, kind, middle as middleAt, pricesFor } from "./sheet.mjs";
import { clear, spread, surround } from "./rest.mjs";
import { restOf, roundOf, walkOf } from "./walk.mjs";
import { dead, living } from "./who.mjs";

/** Whom an order would move less than this (squares) stands there already. */
const THERE = 1;
/** A click into the rock, or on a foe, ends beside it within this many squares (and a hair). */
const BESIDE = 2.51;
/** Whoever of a party at a shut door would move less than this (squares) is only given another place there. */
const SHUFFLE = 2.51;
/** The maps he would hope for (read.mjs readMap), in this order. */
const HOPES = ["opened", "ajar"];
/** A way as far as a shut door or the edge of what he knows is a long one from so many times the straight line to the goal on, and so many squares more. */
const TIMES = 2, MORE = 5;

export const pause = () => new Promise(ok => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); ok(); }; port2.postMessage(0); });
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const middle = (doc, p) => { const { x, y } = doc.getCenterPoint({ x: 0, y: 0 }); return { x: p.x + x, y: p.y + y }; };

/** Walls that stand for one may not for another who is higher up or taller: those who see the same go on one sheet, who goes through them on another, and who stands on a stair on his own: it is open to him alone. */
function alike(list) {
  const sets = new Map();
  for (const m of list) { const key = `${m.doc._source.elevation} ${m.doc.object?.losHeight} ${!!m.ghost} ${m.doc.disposition} ${[...m.doc.parent.regions].filter(r => carries(r) && m.doc.testInsideRegion(r, m.doc._source)).map(r => r.id)}`; sets.set(key, [...(sets.get(key) ?? []), m]); }
  return [...sets.values()];
}

/** Whom this page knows of: whom it sees, and those of the players whose order it heard. */
const known = t => game.user.isGM || !canvas.visibility?.tokenVision || t.object?.visible || t.hasPlayerOwner && walkOf(t);
/** Where they rest or will on whose places nobody is sent, but for these (`but`), in squares: the same people as in `minds`, of every side, as far as this page knows of them. */
export const resting = (doc, toSquares, but, whole = false) => [...doc.parent.tokens].filter(t => t._source.level === doc._source.level && !but.includes(t) && known(t) && (whole ? !t.hidden && !dead(t) : living(t) && t._source.elevation === doc._source.elevation))
  .map(t => ({ ...toSquares(middle(t, restOf(t))), width: t._source.width }));
/**
 * Does he keep clear of the other? In a fight (`whole`) of everybody; else of who lives at his height, of his side or of none, seen or not: the same
 * on every page. Moved (`see`: apart.mjs; eyes.mjs playersSee): of his side, and of whomever else this page sees. A GM's page sees more than the
 * players, and a step would tell them: for a hero it moves the first rule holds, and a monster keeps clear only of whom they see.
 */
export const minds = (doc, t, { whole = false, see = null } = {}) => !t.hidden && !dead(t) && (whole || living(t) && t._source.elevation === doc._source.elevation
  && (see && game.user.isGM && !doc.hasPlayerOwner ? see(doc, t) : t.disposition * doc.disposition >= (see && !game.user.isGM ? 1 : 0) || !!see && !game.user.isGM && known(t)));
/** Where others rest or will whom `doc` minds, but for these (`but`), in squares. */
export const near = (doc, but, options) => [...doc.parent.tokens].filter(t => t._source.level === doc._source.level && !but.includes(t) && minds(doc, t, options))
  .map(t => { const p = middle(t, restOf(t)), { size } = doc.parent.grid; return { x: p.x / size, y: p.y / size, width: t._source.width }; });
/** How much of a token's width its circle has. */
export const share = () => setting("restCircle") / 100;

/**
 * `list`: [{ doc, from (where he sets out, px; `waypoint`: a point of a drag), lead?, ghost? }], who leads first; `goal`: { x, y } px; `whole`: in a fight,
 * each on a whole square; `around`: a creature they stand round, from all sides, in place of the goal; `but`: who else is in nobody's way (he comes along after); `known`: the
 * ground this page knows, where that is worked out already; `map`: the whole map, where that is read already (read.mjs). A job in slices:
 * { walkers: [{ doc, ghost, way (px), times, why (door, dark or null), door, round (the shut doors he goes round: walk.mjs roundOf), lead, rest (his place, squares), unseen (from where the asker has never been) }],
 * stays: [{ doc, why (route, room or grid) }] }.
 */
export function* planning(list, goal, { speed, whole = false, around = null, but = [], known, map }) {
  const walkers = [], stays = [], rests = [];
  if (!map && known === undefined && list.length) known = yield* knownGround(list[0].doc.parent);
  for (const some of alike(list)) {
    const docs = some.map(m => m.doc), [{ doc: first, ghost }] = some, ground = map ? map.at(goal) : readGround(docs, { goal, ghost, known });
    if (!ground) { stays.push(...docs.map(doc => ({ doc, why: "grid" }))); continue; }
    const { bodies, toSquares, toPixels } = ground, taken = resting(first, toSquares, [...list.map(m => m.doc), ...but], whole);
    const sheet = yield* ground.lay("sheet", new Set(bodies.values()));
    // Who stands where the asker has never been knows the way he came: his way goes by the ground as it is, to a place the asker knows.
    let bare = null;
    const on = m => (m.waypoint || ground.knows(toSquares(middle(m.doc, m.from))) ? ground : bare ??= ground.bare());
    const people = some.map(m => ({ ...m, on: on(m), id: m.doc.id, body: bodies.get(m.doc.id), from: toSquares(middle(m.doc, m.from)) })), click = toSquares(goal), aim = body => (whole ? middleOf(body, { x: Math.floor(click.x) + 0.5, y: Math.floor(click.y) + 0.5 }) : click);
    for (const m of people) yield* m.on.lay("sheet", [m.body]);

    if (around) {
      const at = toSquares(restOf(around)), { width, height } = around._source;
      const places = surround(sheet, people, { x: at.x, y: at.y, width, height }, [...taken, ...rests], { whole });
      // (This is the GM's alone, who knows all ground. One flood back serves all of a size, and every place it met: whom it did not meet gets to none of those.)
      const floods = [];
      for (const m of people) {
        // `seen`: all he gets to from where he stands, asked where only a one-way wall can be what stops him.
        let points = null, place = null, seen = null;
        const is = kind(m.body);
        for (const p of places.get(m.id)) {
          if (!clear(p, m.body, rests, 1) || seen?.cost(p) === Infinity) continue;
          let along = null, start = null;
          if (!m.body.throughWalls) {
            along = floods.find(f => f.is === is && f.flood.cost(p) < Infinity)?.flood;
            if (!along) floods.push({ is, flood: along = yield* floodTo(sheet, m.body, p, people.filter(o => kind(o.body) === is).map(o => o.from), { squares: whole }) });
            start = leave(sheet, m.body, m.from, q => along.cost(q) < Infinity)?.at(-1);
            if (!start || along.cost(start) === Infinity) continue;
          }
          if ((points = yield* wayFor(sheet, m.body, m.from, p, { along, squares: whole }))) { place = p; break; }
          if (start && !seen) { const { flood, job } = lookFrom(sheet, m.body, start, false); yield* job(); seen = flood; }
        }
        if (!points) { stays.push({ doc: m.doc, why: places.get(m.id).length ? "route" : "room" }); continue; }
        rests.push({ ...place, width: m.body.width });
        walkers.push({ doc: m.doc, ghost: m.ghost, way: points.map(q => toPixels(q, m.doc)), times: timesFor(points, { speed, sheet }) });
      }
      continue;
    }

    /** Everybody of `left` who gets to `to(body)`, spread round it; returns the others. */
    const gather = function* (to, left, { why = null, door, round } = {}) {
      const others = [], movers = [];
      for (const same of Map.groupBy(left, m => `${kind(m.body)} ${m.on === ground}`).values()) {
        const [{ body, on: { sheet: his } }] = same;
        let still = same;
        for (const spot of body.throughWalls ? [to(body)] : sides(sheet, body, to(body))) {
          // (A ghost goes straight: no flood for him, and nothing to pay.)
          const field = body.throughWalls ? null : yield* floodTo(his, body, spot, still.map(m => m.from), { squares: whole }), not = [];
          for (const m of still) {
            const start = field && leave(his, body, m.from, p => field.cost(p) < Infinity)?.at(-1), cost = !field ? 0 : start ? field.cost(start) : Infinity;
            // (The flood back asks nothing of a one-way wall: the way there does.)
            if (cost === Infinity || his.one && !(yield* wayFor(his, body, m.from, spot, { along: field, squares: whole }))) not.push(m); else movers.push({ ...m, to: spot, field, cost: m.lead ? -1 : cost });
          }
          if (!(still = not).length) break;
        }
        others.push(...still);
      }
      const places = yield* spread(sheet, movers.sort((a, b) => a.cost - b.cost || (a.id < b.id ? -1 : 1)), [...taken, ...rests], { share: share(), whole });
      for (const m of movers) {
        const points = yield* wayFor(m.on.sheet, m.body, m.from, places.get(m.id), { along: m.field, squares: whole });
        if (!points) { others.push(m); continue; }
        const rest = places.get(m.id);
        rests.push(rest);
        walkers.push({ doc: m.doc, ghost: m.ghost, way: points.map(q => toPixels(q, m.doc)), times: timesFor(points, { speed, sheet }), why, door, lead: m.lead, rest, unseen: m.on !== ground,
          // (The doors he goes round: more than one, where the long way led to the next.)
          round: why || round ? [...new Set([...(m.waypoint ? [] : roundOf(m.doc)), ...(round ? [round] : [])])] : [] });
      }
      return others;
    };

    // (He whose place the asker does not know no more than the goal only comes where the first of the others stops.)
    const lost = m => m.on !== ground && !ground.knows(click);
    let left = [...yield* gather(aim, people.filter(m => !lost(m))), ...people.filter(lost)];
    // No way there: to the point he clicked, or the room next to it on its side of the walls; onto a
    // foe, or where he has never seen a floor, to the nearest place beside it. As if the shut doors they see stood open, and
    // where that is not enough as if what they do not know were floor, and of the way there as far as the first of those;
    // all who can come gather where the first of them stops. (One flood back from a spot answers for everybody left of that size: `tried`.)
    const tried = [];
    while (left.length) {
      const [one] = left, lay = which => one.on.lay(which, [one.body]);
      const upTo = function* (hoped, spot) {
        if (!spot) return null;
        const is = kind(one.body);
        let t = tried.find(t => t.hoped === hoped && t.is === is && t.spot.x === spot.x && t.spot.y === spot.y);
        if (!t && !one.body.throughWalls) tried.push(t = { hoped, is, spot, flood: yield* floodTo(hoped, one.body, spot, left.filter(m => m.on === one.on && kind(m.body) === is).map(m => m.from)) });
        return yield* wayToDoor(one.on.sheet, hoped, one.on.doors, one.body, one.from, spot, { along: t?.flood });
      };
      const length = way => way.slice(1).reduce((sum, p, k) => sum + far(way[k], p), 0), long = way => length(way) > TIMES * far(one.from, click) + MORE;
      let to = null;
      if (lost(one)) { const open = yield* lay("ajar"); to = yield* upTo(open, rests.length && leave(open, one.body, rests[0])?.at(-1)); }
      else {
        // The first of these maps that leads there, but where that is a long way: then the shortest of them. (Each is laid out only when it is reached; null: there is none.)
        const first = function* (maps, spotOn) {
          for (const which of maps) {
            const h = to && !long(to.points) ? null : yield* lay(which), other = h && (yield* upTo(h, yield* spotOn(h)));
            if (other && (!to || length(other.points) < length(to.points))) to = other;
          }
        };
        const byIt = h => beside(h, one, aim(one.body));
        // (A shut door on the ground he knows comes before any way over ground he does not. Beside a foe: last of all where he gets to as things are, which may be only the other side of a wall from it.)
        if (ground.foe) yield* first([...HOPES, "sheet"], byIt);
        else {
          yield* first(HOPES, function* (h) { return leave(h, one.body, click)?.at(-1); });
          if (ground.dark && !to) yield* first(["ajar"], byIt);
        }
      }
      if (to) left = yield* gather(() => to.points.at(-1), left, to);
      // Whoever stands at that shut door already asks a second time: he goes the long way there is by the doors that are open.
      // So does whoever is on such a way round this very door, or was stopped on it: he does not turn back.
      // (And with them whoever of a party at that door would only be given another place there.)
      const goes = w => far(toSquares(w.way[0]), toSquares(w.way.at(-1))), barred = to?.why === "door" && !lost(one) ? walkers.filter(w => w.why === "door" && people.some(m => m.doc === w.doc)) : [], asks = w => w.round.includes(w.door) || goes(w) < THERE;
      const at = barred.filter(w => asks(w) || goes(w) < SHUFFLE && barred.some(o => o.door === w.door && asks(o)));
      const [again] = people.filter(m => at.some(w => w.doc === m.doc));
      const openSheet = again ? yield* again.on.lay("around", [again.body]) : null, spot = openSheet && leave(openSheet, again.body, click)?.at(-1), detour = spot && (yield* wayToDoor(again.on.sheet, openSheet, [], again.body, again.from, spot));
      if (detour && (far(detour.points.at(-1), again.from) > THERE || goes(at[0]) >= THERE)) {
        for (const w of at) { walkers.splice(walkers.indexOf(w), 1); rests.splice(rests.indexOf(w.rest), 1); }
        const not = yield* gather(() => detour.points.at(-1), people.filter(m => at.some(w => w.doc === m.doc)), { why: detour.why, round: to.door });
        for (const w of at) if (not.some(m => m.doc === w.doc)) { walkers.push(w); rests.push(w.rest); }
      }
      if (left.includes(one)) { stays.push({ doc: one.doc, why: "route" }); left = left.filter(m => m !== one); }
    }
  }
  return { walkers, stays };
}

/** The same, a slice between the frames. `over()` true: it is given up, and the answer is undefined. */
export const planTo = (list, goal, { over, ...options } = {}) => sliced(planning(list, goal, options), { rest: pause, over });

/** The nearest spot to a place that he can walk to, or null. */
export function* beside(sheet, { body, from }, to) {
  const start = leave(sheet, body, from)?.at(-1);
  if (!start) return null;
  const { flood, job } = lookFrom(sheet, body, start, !sheet.one), prices = pricesFor(sheet, body), R = BESIDE + 1, within = (v, n) => [Math.max(0, Math.floor((v - R) * FINE)), Math.min(n, Math.ceil((v + R) * FINE))];
  yield* job();
  const [x0, x1] = within(to.x, sheet.w), [y0, y1] = within(to.y, sheet.h);
  let best = null;
  // (Counted from the square he would rest on there.)
  for (let y = y0; y < y1; y++) for (let c = y * sheet.w + x0; c < y * sheet.w + x1; c++) {
    if (!prices[c]) continue;
    const p = middleAt(sheet, c), cost = flood.cost(p), d = far(middleOf(body, p), to) + far(middleOf(body, p), p) / 100;
    if (cost < Infinity && d <= BESIDE && (!best || d < best.d - 1e-6 || d < best.d + 1e-6 && cost < best.cost)) best = { ...p, d, cost };
  }
  return best;
}
