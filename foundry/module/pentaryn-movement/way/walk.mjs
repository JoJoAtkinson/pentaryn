/**
 * Pentaryn Movement — walk: one hero's walk as Foundry has it. The one page that answers for him writes it, once; every
 * page draws it by the clock from the order itself. A walk is never taken up again: where it is cut, by a word of
 * somebody's, a region, a wall or a line that went, it is over. What Foundry needs beyond that is here and nowhere else,
 * each with a line that says what for.
 */
import { MODULE } from "../movement-core.mjs";
import { wrapMethod } from "../lib/patch.mjs";
import { now as clockNow } from "./clock.mjs";
import { at, between, endAt, inStep, lasts, leadIn, newer, whenAt } from "./order.mjs";
import { answererOf, slowest } from "./post.mjs";

/** How often to look who has come to a stop (ms). */
const LOOK = 250;
/** After its end a walk is known for this long (ms): what is late comes in, and the picture is held against the document. */
const LINGER = 2500;
/** Who turns back to where he was stopped, does it so many times as fast as he walks. */
const BACK = 4;
/** One write may take this long (ms): the server drops a move from where the token is no more, and says nothing. So long after its start a walk nobody wrote is given up. */
const PATIENCE = 5000;
/** A page that has painted nothing for so long (ms), a tab in the background, has him where he was then: he is drawn on from where he would be. */
const UNSEEN = 250;
/** Where a write is awaited he stands as long as this (ms): then the document is right, whatever it says. So long after he was stopped such a walk is given up. */
const HOLD = 2 * PATIENCE;

/**
 * token id → its walk, the newest: { id, order, by, boss, scene, token, start, way, times, speed, ghost, own, writer, landed, ended, ... }. `landed`: the document is at its end; `ended`: it was cut, there.
 * `since`: when it was asked for, or a later click ended it. `writer`: whose page writes it, chosen in `take`, passed on when he leaves (ends.mjs). `writing`: a write is queued or on
 * its way. `from`: where the document was as the way was sent; none: never sent. `stands`: stopped, and every page knows by now. `aside`: where he steps to then (stand.mjs).
 * The picture's, none until this page has drawn him: `shown(t)`: ms on his way at a clock time; `line` and `toward` (the first leg, to where the clock has him), [{ x, y, t }], `drawn`
 * (last painted) and `until` (the line's end) are clock ms; `back`: the way he came, for who was drawn too far, used up by the next `draw`.
 */
const book = new Map();
const queue = new Map();
/** token id → { walk, doors, x, y }: his last walk was a long way round these shut doors, and where it left him. */
const rounds = new Map();
/** token id → the last walks (ids) this page heard of for it. */
const heardOf = new Map();
/** While this page learns what it missed: a promise. */
let catching = null;
let ctx = null, timer = null, handle = null;

const docOf = w => game.scenes.get(w.scene)?.tokens.get(w.token) ?? null;
/** The user whose page writes this walk: chosen as it is taken (`chosen`) and as long as he is there, for whoever logs in meanwhile has never heard of it; else whoever answers for the token. Null: nobody, or the token is gone. */
export const writerOf = w => { const doc = docOf(w), is = game.users.get(w.writer); return doc && (is?.active ? is : answererOf(doc)); };
/** Whoever dragged him himself (`own`), if he is there, else as for any order. */
const chosen = (w, doc) => { const by = w.own && game.users.get(w.by); return by?.active && doc.testUserPermission(by, "OWNER") ? by : answererOf(doc); };
const whole = ({ x, y }) => ({ x: Math.round(x), y: Math.round(y) });
const since = (w, t = clockNow()) => t - w.start;
const same = (a, b) => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;

export const walkOf = doc => book.get(doc?.id) ?? null;
export const walks = () => [...book.values()];
/** Is he on his way (or about to be)? */
export const onWay = doc => { const w = walkOf(doc); return !!w && since(w) < lasts(w); };
/** Where he is at a time, and where he will come to rest. */
export const placeAt = (doc, t = clockNow()) => { const w = walkOf(doc); return whole(w ? at(w, since(w, t)) : doc._source); };
/** Is he elsewhere than the document has him (at the end of his walk, or still at its beginning)? */
export const astray = doc => !same(placeAt(doc), doc._source);
/** (`aside`: he was stopped and steps aside to there, which every page knows before the write of it is in.) */
export const restOf = doc => { const w = walkOf(doc); return whole(w ? w.aside ?? w.way.at(-1) : doc._source); };

/** How far (ms) on his way he is drawn on this page; Infinity: he is not drawn here. */
const drawnAt = w => (docOf(w)?.object && !document.hidden ? w.shown?.(clockNow()) ?? 0 : Infinity);
/** Where this page has him now, as ms on his way (the picture may be behind the clock): there a word from here ends him. */
export const seen = w => Math.min(since(w), drawnAt(w));

/* ── a new walk, and an end ── */

/** How long he walks for a pixel (ms). */
const pace = (w, doc) => 1000 / (w.speed * doc.parent.grid.size);

/** Somebody's order for this token: the newest is the only one, and every page forgets the older. False: it is older. */
export function take(w) {
  const was = book.get(w.token), doc = docOf(w), drawn = was ? drawnAt(was) : 0;
  heardOf.set(w.token, [...(heardOf.get(w.token) ?? []), w.id].slice(-10));
  if (!doc || was && (was.id === w.id || !newer(w, was))) return false;
  Object.assign(w, { landed: false, ended: false, writer: chosen(w, doc)?.id ?? null });
  if (was && since(was) < lasts(was) + LINGER) {
    Object.assign(w, { toward: was.toward, line: was.line, drawn: was.drawn }, leadIn(w, was, Math.min(drawn < Infinity ? drawn : since(was), lasts(was)), pace(w, doc)));
    w.shown = () => w.began;
  }
  book.set(w.token, w);
  if (Array.isArray(w.round) && w.round.length) rounds.set(w.token, { walk: w.id, doors: w.round }); else rounds.delete(w.token);
  draw(w);
  timer ??= setInterval(() => { try { look(); } catch (err) { ctx?.log.error("walks", err); } }, LOOK);
  return true;
}

/** The walk ends `u` ms after its start; of several ends the soonest on his way counts, whichever a page hears first. */
export function end({ token, walk, u }, clicked = false) {
  const w = book.get(token), doc = w && docOf(w);
  if (!doc || w.id !== walk || !(u < lasts(w))) return false;
  const s = Math.min(w.shown?.(clockNow()) ?? w.times[0], lasts(w)), from = Math.max(u, w.times[0]);
  // Heard late he is drawn further on: back by the way he came.
  const back = s > from ? between(w, s, from) : null;
  Object.assign(w, endAt(w, u), { ended: true, stands: false, clicked, back, shown: () => Math.min(s, from) });
  w.way[w.way.length - 1] = whole(w.way.at(-1));
  // (As he has only just set off the document is there still, and his walk's write is on its way: that is no landing.)
  w.landed &&= same(doc._source, w.way.at(-1));
  draw(w);
  if (writerOf(w)?.isSelf) void write(w);
  return true;
}

/** Write those of these walks that are this page's: each by itself, or all `together` (one write, one Ctrl+Z). */
export function send(walks_, { together = false } = {}) {
  const mine = walks_.filter(w => writerOf(w)?.isSelf);
  if (together && mine.length) void write(...mine);
  else for (const w of mine) void write(w);
}

/** The shut doors his walk goes round, or went round as long as he stands where it left him (or a step aside from there). */
export function roundOf(doc) {
  const is = rounds.get(doc.id), { x, y } = doc._source, near = 1.5 * doc.parent.grid.size;
  return is && (walkOf(doc)?.id === is.walk || Math.hypot(is.x - x, is.y - y) < near) ? is.doors : [];
}
/** Out of the book; where he came to rest is kept for `roundOf`. */
function close(w) {
  book.delete(w.token);
  if (rounds.get(w.token)?.walk === w.id) Object.assign(rounds.get(w.token), w.way.at(-1));
}

/** The walk is over, here and for good: something that is no order of ours moved him, or his own page would not have him go. */
export function forget(doc) {
  const w = walkOf(doc);
  if (!w) return;
  close(w);
  if ((since(w) < lasts(w) || !w.landed) && doc.object) doc.object.stopAnimation({ reset: false });
}

/* ── writing ── */

/** Writes of one token go one after the other, each with a time limit. Several walks here are of one order. */
function write(...walks_) {
  for (const w of walks_) w.writing = true;
  const next = Promise.all(walks_.map(w => queue.get(w.token))).then(() => Promise.race([Promise.resolve(catching).then(() => {
    const [ended, going] = [true, false].map(is => walks_.filter(w => book.get(w.token) === w && w.ended === is));
    return Promise.all([...ended.map(sendEnd), going.length ? sendWay(going) : null]);
  }), new Promise(ok => { setTimeout(ok, PATIENCE); })]))
    .catch(err => ctx?.log.warn("a walk was not written", err)).finally(() => { for (const w of walks_) w.writing = false; });
  for (const w of walks_) queue.set(w.token, next);
  return next;
}
/** The whole way of each, in one write. */
function sendWay(list) {
  const movement = Object.fromEntries(list.map(w => {
    const doc = docOf(w), { elevation } = doc._source, points = between(w, 0, lasts(w)).map(whole), beside = !same(points[0], doc._source);
    w.from = whole(doc._source);
    // (After an older walk the document is at that one's end: first to where he really is.)
    const waypoints = points.map((p, k) => ({ ...p, elevation, action: k ? doc.movementAction : "displace", snapped: false, explicit: k === points.length - 1, checkpoint: k === points.length - 1 })).slice(beside ? 0 : 1);
    // `ignoreTokens`: dnd5e's own rule against walking through creatures is not this order's.
    return [w.token, { waypoints, method: "api", constrainOptions: { ignoreTokens: true, ...(w.ghost && w.by === game.user.id ? { ignoreWalls: true } : {}) } }];
  }));
  return game.scenes.get(list[0].scene).updateEmbeddedDocuments("Token", list.map(w => ({ _id: w.token })), { [MODULE]: { walk: list[0].id }, movement });
}
/** Put somebody somewhere. `isUndo`: Foundry takes it as it is, without its wall test, regions or history, and an older walk's write is off. */
const put = (doc, points, { spent = walked(doc, points.at(-1)), ...options }) => doc.update({ _movementHistory: spent }, { isUndo: true, diff: false, ...options, movement: { [doc.id]: { waypoints: points, method: "undo" } } });
/** In a fight Foundry has noted the whole way of his last walk, with what it costs: of that as far as the point nearest to p, where he is put. */
function walked(doc, p) {
  const all = doc._source._movementHistory, last = all.findIndex(q => q.movementId === all.at(-1).movementId), far = all.map((q, k) => (k < last - 1 ? Infinity : Math.hypot(q.x - p.x, q.y - p.y)));
  return all.slice(0, far.indexOf(Math.min(...far)) + 1);
}
/** The place where he was stopped, at once; if it does not land, again (look). */
function sendEnd(w) {
  const doc = docOf(w);
  if (!w.landed) return put(doc, [{ ...w.way.at(-1), elevation: doc._source.elevation, action: "displace" }], { animate: false, [MODULE]: { end: true, walk: w.id, u: lasts(w) } });
}
/** He steps aside, to p (resolves as that is in): no walk of ours any more, Foundry draws it. `free`: a fight begins, and what he walked before it counts for nothing. */
export const step = (doc, p, { action = doc.movementAction, free = false } = {}) => put(doc, [{ ...whole(p), elevation: doc._source.elevation, action }], { ...(free ? { spent: [] } : {}), [MODULE]: { step: walkOf(doc)?.id ?? true } }).catch(err => ctx?.log.warn("a step aside was not written", err));

/* ── what a write tells ── */

/**
 * A write came in. True: it is a walk's, and the picture has it from the order. Asked twice of each, by the token that draws it and by the hook for pages without one.
 * Its options[MODULE]: { walk } for a whole way, { end, walk, u } for the place he was stopped at, { step } for a step aside (the walk's id, or true: he had none).
 */
function heard(doc, options) {
  const m = options?._movement?.[doc.id], id = options?.[MODULE]?.walk, w = walkOf(doc);
  if (!m) return false;
  // (Another page has looked sooner, and one of them steps aside already: so all stand, and this page moves its own.)
  if (w?.ended && options[MODULE]?.step === w.id && !w.stands) allStood(w, true);
  if (!id) forget(doc);
  if (!id) return false;
  if (w?.id !== id) {
    // An older walk's write, late. Or one this page never heard of (the word went with its line): Foundry draws that, and whatever he was seen on is over.
    if (w && heardOf.get(doc.id).includes(id)) return true;
    forget(doc);
    return false;
  }
  // (The word of it was lost with a line.)
  if (options[MODULE].end && !w.ended) end({ token: doc.id, walk: id, u: options[MODULE].u });
  if (w.ended) {
    // Pages may cut a way a little apart: where the page that moves him put him, for the soonest end they know, he stands for all.
    if (options[MODULE].u <= lasts(w) + 1) {
      if (!same(doc._source, w.way.at(-1))) w.back = [at(w, w.shown?.(clockNow()) ?? w.times[0]), whole(doc._source)];
      Object.assign(w, { landed: true, way: [...w.way.slice(0, -1), whole(doc._source)] });
      draw(w);
    }
    return true;
  }
  if (w.landed) return true;
  // (At its end he is there, though the way came by that place before.)
  const u = same(doc._source, w.way.at(-1)) ? lasts(w) : whenAt(w, doc._source);
  if (u === null) { forget(doc); return false; }
  w.landed = true;
  // Foundry took him no further: a region that reacts, or a wall this page knew of. That is his walk's end; the rest is never sent.
  if (u < lasts(w) - 1) {
    const goal = w.way.at(-1);
    Object.assign(w, endAt(w, u), { ended: true });
    w.way[w.way.length - 1] = whole(doc._source);
    // (The stairs he was sent to stop him at their edge: he is there.)
    if (Math.hypot(goal.x - doc._source.x, goal.y - doc._source.y) > 1.5 * doc.parent.grid.size) ctx?.exposed.walkOver?.(w, doc, m.constrained ? "shut" : "region");
  }
  draw(w);
  return true;
}

/** Ctrl+Z takes back an order whole, whoever of it this page wrote: each to where his walk began, not to the end of an older one. */
function undoTo(doc, options, userId) {
  const w = walkOf(doc), history = globalThis.canvas?.tokens?.history, mine = userId === game.user.id && !options?.isUndo && w && options?.[MODULE]?.walk === w.id ? history?.findLast(e => e.type === "update" && e.data.some(d => d._id === doc.id)) : null, back = mine?.options.movement;
  if (!back?.[doc.id]) return;
  Object.assign(back[doc.id].waypoints[0], whole(at(w, 0)));
  const first = history.findLast(e => e !== mine && e.walks === w.order);
  if (!first || first.data.some(d => d._id === doc.id)) { mine.walks = w.order; return; }
  first.data.push(...mine.data);
  Object.assign(first.options.movement, back);
  history.splice(history.indexOf(mine), 1);
}

/** A token as the server has it (null: it is gone here): its place, height, size and level, for the server drops a move that begins from any other, and what it has walked in a fight. */
function correct(scene, { id, _source: is }) {
  const doc = scene.tokens.get(id);
  if (!doc) return null;
  // (The word that somebody's move was stopped is missed too.)
  if (!same(is, doc._source) || doc.movement.state === "pending" && !doc.movement.user.isSelf) doc._movement = null;
  const changed = doc.updateSource(Object.fromEntries([...doc.constructor.MOVEMENT_FIELDS, "_movementHistory"].map(k => [k, is[k]]))), { elevation, width, height, depth, level } = doc._source;
  // (Foundry draws him, and prepares the document, by its animations: they have to know it too. His place is relink's.)
  if (doc.object && Object.keys(changed).some(k => k !== "x" && k !== "y")) { void doc.object.animate({ elevation, width, height, depth, level }, { duration: 0 }); doc.object.renderFlags.set({ refresh: true }); }
  return doc;
}

/**
 * What this page has missed of the scene's walls, told to it as Foundry tells of a change: for whoever asks where one stands, and for whom it stops (doors.mjs).
 * Core's own handler of 'modifyDocument' is borrowed, by letting it activate its listeners on a socket that is none; the timeout lets core finish what it was told.
 */
async function tellWalls(scene, list) {
  let tell = null;
  CONFIG.DatabaseBackend._activateSocketListeners({ on: (event, hear) => { if (event === "modifyDocument") tell = hear; } });
  if (!tell) { ctx?.log.warn("the walls missed while the line was gone are not known: core no longer listens as it did"); return; }
  const said = (action, result) => { if (result.length) tell({ type: "Wall", action, operation: { parent: scene }, result, userId: null }); }, now = new Map(list.map(w => [w.id, w._source]));
  said("delete", [...scene.walls].filter(w => !now.has(w.id)).map(w => w.id));
  said("update", [...scene.walls].filter(w => now.has(w.id)).map(w => ({ ...foundry.utils.diffObject(w._source, now.get(w.id)), _id: w.id })).filter(d => Object.keys(d).length > 1));
  said("create", list.filter(w => !scene.walls.has(w.id)).map(w => w.toObject()));
  await new Promise(ok => { setTimeout(ok); });
}

/**
 * This page's line was gone a moment. Foundry catches up on nothing it missed, and the server drops every move from where
 * a token is no more: on the map this page shows, and only there, everybody is where the server has him, and so is every wall. Whose walk still stands there is given
 * back: its own heroes' end now, by a clock that has asked again (`clock`: a promise; the machine may have
 * slept). Until then (`behind`) nobody is sent from here, and what others order waits to be written.
 */
export const behind = () => !!catching;
export function relink(clock = null) {
  const was = new Set(walks()), scene = globalThis.canvas?.scene ?? game.scenes.active, { Token: { documentClass: Token }, Wall: { documentClass: Wall }, DatabaseBackend: from } = CONFIG;
  // (What was being written has no answer any more.)
  queue.clear();
  const mine = catching = (async () => {
    // (Corrected as they come in: what is written while the walls and the clock are still asked for is newer.)
    const [docs, walls] = await Promise.all([scene ? from.get(Token, { parent: scene }).then(list => list.map(is => correct(scene, is))) : [], scene ? from.get(Wall, { parent: scene }) : [], clock]);
    for (const doc of docs) {
      if (!doc || !scene.tokens.has(doc.id)) continue;
      const w = walkOf(doc), is = doc._source;
      // (Ordered since the line is back; or stopped by a word that went with it: that is written again.)
      if (w && (!was.has(w) || w.ended && !w.landed && writerOf(w)?.isSelf)) { w.writing &&= !was.has(w); continue; }
      if (w && same(is, w.way.at(-1))) { if (!w.landed) { w.landed = true; draw(w); } continue; }
      forget(doc);
      if (doc.object && !same(is, doc.object.position)) snap(doc);
    }
    if (scene) await tellWalls(scene, walls);
    return walks().filter(w => was.has(w) && onWay(docOf(w)) && writerOf(w)?.isSelf);
  })().finally(() => { if (catching === mine) catching = null; });
  return mine;
}

/* ── the picture ── */

/**
 * One animation of Foundry's in place of the one that moves him now. That one Foundry may have lost: of steps by the keys
 * that follow each other it forgets the running one, cannot end it, and lets it end whatever comes after it. So it is told to do nothing any more.
 */
function animate(token, { x, y }, options) {
  const name = token.movementAnimationName, was = token.animationContexts.get(name);
  void token.animate({ x, y }, { name, ...options });
  if (was) Object.assign(was, { to: {}, duration: Infinity });
}
const snap = (doc, to = doc._source) => animate(doc.object, to, { duration: 0 });

/** Where the line a walk is drawn along has him at a time. */
function on(line, now) {
  const k = line.findIndex(p => p.t > now), b = line.at(k), a = line[k - 1];
  if (!a) return k ? b : line[0];
  const f = (now - a.t) / (b.t - a.t);
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

/** Draw him by the clock from where he is drawn now: [{ x, y, t }], one of Foundry's own animations held to its times. */
function draw(w) {
  const token = docOf(w)?.object, now = clockNow();
  if (!token || globalThis.canvas?.scene?.id !== w.scene) return;
  const u0 = w.shown?.(now) ?? w.times[0], { x, y } = now - w.drawn > UNSEEN ? on(w.line, now) : token.position, line = [{ x, y, t: now }], limit = w.landed || w.ended ? lasts(w) : 0;
  if (w.back) for (const p of w.back) { const a = line.at(-1); line.push({ x: p.x, y: p.y, t: a.t + (Math.hypot(p.x - a.x, p.y - a.y) * pace(w, token.document)) / BACK }); }
  // Still on the way back: he goes on with that.
  else line.push(...(w.toward ?? []).filter(p => p.t > now));
  w.back = null;
  w.toward = line.slice(1);
  // Until the write is in he stands where the walk begins.
  const from = line.at(-1).t, step = inStep(u0, from - w.start);
  // (Where he is in step again is a point of his line: his pace changes there.)
  const points = step.join > u0 && step.join < limit ? [...between(w, u0, step.join), ...between(w, step.join, limit).slice(1)] : between(w, u0, limit);
  for (const p of points) line.push({ x: p.x, y: p.y, t: w.start + step.when(p.u) });
  // Does a wall stand on the way back by now? He is put there: nobody is seen walking through a shut door. (The first leg only
  // takes the picture to where the clock has him: after a frame that came late it cuts a corner he walks round.)
  if (w.ended && blocked(token, line.slice(1))) { line.splice(1, line.length, { ...line.at(-1), t: now }); w.toward = []; }
  w.shown = t => (t < from ? u0 : Math.min(limit, step.at(t - w.start)));
  w.until = line.at(-1).t;
  // (Standing is part of it too: with no animation left Foundry draws him where the document is, at the end of the older walk or beyond the door.)
  if (!w.landed) line.push({ ...line.at(-1), t: line.at(-1).t + HOLD });
  if (w.landed || w.ended || w.times[0] < 0) play(token, w, line);
}

function blocked(token, points) {
  const c = token.document.getCenterPoint({ x: 0, y: 0 }), mid = p => ({ x: p.x + c.x, y: p.y + c.y });
  return points.some((p, k) => k > 0 && token.checkCollision(mid(p), { origin: mid(points[k - 1]), type: "move", mode: "any" }));
}

/** One animation of Foundry's for the whole line, each frame of it where the clock says: a frame that comes late does not make him late. */
function play(token, w, line) {
  const [{ t: from }] = line, goal = line.at(-1);
  Object.assign(w, { line, drawn: from });
  animate(token, goal, { duration: Math.max(0, goal.t - from), ontick: (_ms, leg, shown) => {
    const now = w.drawn = clockNow();
    leg.time = Math.max(0, now - from);
    if (line.some(p => p.t > now) && now >= from) Object.assign(shown, on(line, now));
  } });
}

/** Token#_onUpdate without its movement where that is a walk of ours: the picture has it from the order. */
function onUpdate(wrapped, changed, options, userId) {
  const doc = this.document, w = walkOf(doc);
  if (!heard(doc, options)) {
    // (A step aside begins where he stands, though a newer order had him on his way here.)
    if (w && options[MODULE]?.step) snap(doc, options._movement[doc.id].origin);
    return wrapped(changed, options, userId);
  }
  const { [doc.id]: _, ...others } = options._movement;
  wrapped(changed, { ...options, animate: undefined, _movement: others }, userId);
}

/* ── by the clock ── */

/** Do all of his order whom somebody stopped stand (`now`: they do)? Then they step out of each other, once. Whose token was deleted since is waited for no more. */
function allStood(w, now = false) {
  const all = walks().filter(o => o.order === w.order && o.scene === w.scene && o.ended), here = all.filter(docOf);
  if (!here.length || !now && !here.every(o => o.stands)) return;
  for (const o of all) o.stands = true;
  ctx?.exposed.allStand?.(here);
}

/** Every page: who has come to a stop, and whom to forget. */
function look() {
  for (const w of walks()) {
    const doc = docOf(w), u = since(w);
    if (!doc) { for (const kept of [book, rounds, heardOf]) kept.delete(w.token); if (w.ended && !w.stands) allStood(w); continue; }
    // (The server dropped it: another walk's write, or a step, had moved him since. It is written again, from there.)
    if (!w.landed && !w.writing && (w.ended || w.from && !same(w.from, doc._source)) && writerOf(w)?.isSelf) void write(w);
    // (A round trip later, so that all pages know of the same ends: a wall ends each on his own page.)
    if (w.ended && w.landed && u >= lasts(w) + slowest() && !w.stands) {
      w.stands = true;
      allStood(w);
    }
    if (w.landed ? Math.min(u - lasts(w), clockNow() - (w.until ?? 0)) < LINGER : u < (w.ended ? lasts(w) + HOLD : PATIENCE)) continue;
    // (They step out of each other together: the first waits for the last.)
    if (w.stands && walks().some(o => o.order === w.order && o.scene === w.scene && o.ended && !o.stands)) continue;
    if (!w.landed && !w.ended) ctx?.exposed.walkOver?.(w, doc, "lost");
    forget(doc);
    // (Whose end never came in is waited for no more.)
    if (w.ended && !w.stands) allStood(w);
    if (doc.object && globalThis.canvas?.scene?.id === w.scene && !same(doc.object.position, doc._source)) snap(doc);
  }
  if (!book.size) { clearInterval(timer); timer = null; }
}

function patch() {
  handle = wrapMethod(MODULE, { target: CONFIG.Token.objectClass.prototype, name: "_onUpdate", label: "Token#_onUpdate (a walk is drawn by the clock)", marker: "__pentarynMovementWalk", adjustments: "movement-walk-picture" },
    function (wrapped, ...args) { return onUpdate.call(this, wrapped, ...args); });
}

export function install(reg, context) {
  ctx = context;
  if (ctx.late) patch(); else reg.once("setup", patch, { guard: false, label: "setup: wrap Token#_onUpdate (a walk is drawn by the clock)" });
  reg.on("updateToken", (doc, _changes, options, userId) => {
    heard(doc, options);
    undoTo(doc, options, userId);
    // Foundry would send the rest of a cut way as soon as its own animation ends.
    if (options?.[MODULE]?.walk && options._movement?.[doc.id] && doc.movement.state === "pending" && doc.movement.user.isSelf) doc.stopMovement();
  }, { label: "updateToken: a walk's write is in; the rest of a cut way is not sent" });
  // (Nothing drawn before counts on a new canvas: he is where the clock has him, or at the beginning as long as his write is not in.)
  reg.on("canvasReady", () => { for (const w of walks()) draw(Object.assign(w, { shown: t => Math.min(since(w, t), w.landed || w.ended ? lasts(w) : 0), line: null, drawn: undefined, toward: [], back: null })); }, { label: "canvasReady: who is on his way is drawn there" });
  // A key that moves him would step from the end of the walk, where the document is already: it ends the walk instead.
  reg.on("preMoveToken", (doc, movement) => { if (movement.method !== "keyboard" || !onWay(doc)) return; ctx.exposed.walkStop?.(doc); return false; }, { label: "preMoveToken: a move by the keys ends the walk" });
}
export function uninstall() { clearInterval(timer); timer = null; handle?.unwrap(); handle = null; book.clear(); queue.clear(); rounds.clear(); heardOf.clear(); ctx = null; }
