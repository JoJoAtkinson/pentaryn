/**
 * Pentaryn Movement — drag. FEATURE. Dragging is Foundry's own; this adds two things to it. One dragged token finds its
 * way round the walls, by the same search as every order, given to Foundry's ruler as points of its path; what is far or
 * barred on it stays Foundry's to say. The map is read when the token is picked up, once for the whole drag, or before: as
 * the pointer comes to it, and for his own or selected token while the page is idle. Let go, the way found is held against
 * the map as it is then, and where it is no longer open nobody moves. And outside a fight, let go, it walks that way as one
 * of our walks: a click stops it, a door that shuts ends it, and who follows it comes along.
 */
import { MODULE } from "../movement-core.mjs";
import { wrapMethod } from "../lib/patch.mjs";
import { setting } from "../settings.mjs";
import { text, tell } from "./notices.mjs";
import { alone, company, followersOf, join, onto } from "./link.mjs";
import { timesFor } from "./order.mjs";
import { middle, pause, planning, resting, share } from "./plan.mjs";
import { knownGround, readGround, readMap } from "./read.mjs";
import { clear } from "./rest.mjs";
import { leave, lookFrom, shared, sliced, wayFor } from "./search.mjs";
import { astray, behind, onWay } from "./walk.mjs";
import { fightOn, heroOf, loose } from "./who.mjs";

/** The way is looked for so long (ms) while Foundry waits; what takes longer goes on between the frames. */
const AT_ONCE = 4;

let ctx = null, handles = [];

/** Is this the one token that is dragged, and has its user the help? */
function helped(token) {
  const { _draggedToken: held } = canvas.tokens;
  return held === token && Object.keys(held.mouseInteractionManager.interactionData.contexts ?? {}).length === 1 && mayHelp();
}
const mayHelp = () => { const mode = setting("pathfinding"); return mode === "everyone" || mode === "gm" && game.user.isGM; };
/** Outside a fight our way goes round whom he sees; somebody he does not see is not told of by a way that ends before him. */
const goesRound = token => helped(token) && !fightOn(token.document.parent);
const flat = (a, b) => ["elevation", "width", "height", "level"].every(k => a[k] === undefined || b[k] === undefined || a[k] === b[k]);

/**
 * What belongs to one drag, by Foundry's own record of it, and is gone with that: { fight, of, read, map, last }. `fight`: was one on when it began. `map` (`read`: the job of it): the map as this page
 * knew it when the token was picked up, or was lifted, or grew, since (`of`). `last`: the last way looked for, { key (what he is, and its points), job, found: { way, short } }.
 */
const drags = new WeakMap();
const dragOf = token => { const { contexts } = token.mouseInteractionManager.interactionData; return drags.get(contexts) ?? drags.set(contexts, { fight: !!fightOn(token.document.parent) }).get(contexts); };
const kindOf = ({ _source: { level, elevation, width, height } }) => [level, elevation, width, height].join();
function* mapOf(doc) {
  const drag = dragOf(doc.object), of = kindOf(doc);
  if (drag.of !== of) Object.assign(drag, { of, map: null, read: shared(fresh(doc, early)) });
  return drag.map = yield* drag.read();
}
function* reading(doc) { const known = yield* knownGround(doc.parent); yield; return readMap([doc], { known, often: true }); }

/* ── before the drag ── */

/** The pointer rests on a token so long (ms) before its map is read. */
const HOVER = 100;
/** So long (ms) it must be quiet before the map of the token he may drag next is read, while the page is idle. */
const QUIET = 1000;
/** The token whose map was last read before a drag: { key, learnt, walls, read (the job of its map) }. On a big map reading and laying it out takes most of a second: it is begun before anybody drags, and kept until it is another's turn. */
let early = null, timer = null, soon = null;
/** So often has Foundry said that this page has explored more, and so often has a wall here changed. */
let learnt = 0, walls = 0;
const onExplored = () => { learnt++; later(); }, onWall = wall => { if (wall.parent === canvas.scene) { walls++; later(); } };
const keyOf = doc => [doc.uuid, kindOf(doc), doc._source.x, doc._source.y, game.user.isGM, canvas.visibility.tokenVision].join();
/** The map `was` (as `early`) holds for this token, where it is still the one there is, else as it is now, with what he knew then and what he sees now: what he has explored only grows, and is asked again only where `seen` says there is more. (Foundry says so up to half a second after a door has shown him a room; where it keeps no exploration, never.) */
function* fresh(doc, was, seen = was?.learnt) {
  const map = was?.key === keyOf(doc) && was.learnt === seen ? yield* was.read() : null;
  if (!map) return yield* reading(doc);
  yield;
  const known = yield* knownGround(doc.parent, map.known), is = readMap([doc], { known, often: true });
  return known === map.known && is?.mark() === map.mark() ? map : is;
}
/** The map laid out, as it is and as he would hope for it, in the order a drag asks for them, and all of it looked over from where he stands. */
function* survey(doc, read) {
  const map = yield* read(), ground = map?.at(middle(doc, doc._source)), body = ground?.bodies.get(doc.id);
  if (!ground || body.throughWalls) return;
  const from = ground.toSquares(middle(doc, doc._source));
  for (const which of ["sheet", "opened", "ajar"]) { const sheet = yield* ground.lay(which, [body]); if (sheet && leave(sheet, body, from)?.length === 1) yield* lookFrom(sheet, body, from).job(); }
}
function prepare({ document: doc }, rest) {
  const mine = early = { key: keyOf(doc), learnt, walls, read: shared(fresh(doc, early, learnt)) };
  sliced(survey(doc, mine.read), { ms: AT_ONCE, steps: 1, rest, over: () => early !== mine || canvas.tokens._draggedToken }).catch(err => ctx?.log.warn("a map was not read early", err));
}
/** Would a drag of it by this user ask for our map? (Not where walls do not hold him: ghost, Unconstrained Movement.) */
const asks = token => !!token?.isOwner && token.document._source.level === canvas.level?.id && canvas.scene.grid.isSquare && mayHelp() && !token._getDragConstrainOptions().ignoreWalls;
function onHover(token, on) {
  clearTimeout(timer);
  if (canvas.tokens._draggedToken) return;
  if (on && asks(token)) timer = setTimeout(prepare, HOVER, token, pause); else later();
}
const idle = () => new Promise(ok => { if (globalThis.requestIdleCallback) requestIdleCallback(ok); else setTimeout(ok, 16); });
/** The one selected token, else his hero. */
const own = () => { const { controlled } = canvas.tokens; return controlled.length === 1 ? controlled[0] : heroOf(game.user, canvas.scene)?.object; };
/** The token under the pointer, else his own, is prepared once it is quiet. */
function later() {
  clearTimeout(soon);
  soon = setTimeout(() => {
    const token = canvas.ready && !canvas.tokens._draggedToken && [canvas.tokens.hover, own()].find(asks);
    if (!token) return;
    if (onWay(token.document)) later();
    else if (early?.key !== keyOf(token.document) || early.learnt !== learnt || early.walls !== walls) prepare(token, idle);
  }, QUIET);
}

/** Who was let go on a hero just now, and follows him: { doc, leader }. */
let joined = null;
/** The drag let go: { doc, short, map }. `short`: where and why its way ended before the place it was meant for, { x, y, why, round (plan.mjs) }, a place of the token's. `map`: as it was read then. */
let gone = null;

/** Where the pointer is over the token put at p, and on the map (a Large one put half off it): which side of a wall across it he means. */
function under(doc, p) {
  const c = middle(doc, p), { mousePosition: m, grid: { size }, dimensions: { sceneRect: r } } = canvas, near = (at, to, low, high) => Math.max(low, at - size / 2 + 1, Math.min(at + size / 2 - 1, high - 1, to));
  return { x: near(c.x, m.x, r.left, r.right), y: near(c.y, m.y, r.top, r.bottom) };
}

/** Foundry's points, with those between them that lead round the walls. Where no way leads there (or somebody rests there) it ends as Move here would, and Foundry's ruler shows the rest as out of reach. { way, short }; no way: Foundry's own. */
function* round(doc, points) {
  const map = yield* mapOf(doc), goal = middle(doc, points.at(-1)), ground = map?.at(goal), squares = !!fightOn(doc.parent), out = [points[0]];
  if (!ground) return { way: null };
  const { bodies, toSquares, toPixels } = ground, body = bodies.get(doc.id), sheet = yield* ground.lay("sheet", [body]), spot = p => toSquares(middle(doc, p)), add = (p, like) => out.push({ ...like, ...p, snapped: false, explicit: false, checkpoint: false });
  const free = loose(doc.parent, [doc]) && !game.keyboard.isModifierActive("SHIFT"), along = free ? followersOf(doc) : [], others = free ? resting(doc, toSquares, [doc, ...along]) : [];
  for (let k = 1; k < points.length; k++) {
    const to = spot(points[k]), near = leave(sheet, body, to)?.at(-1), full = k === points.length - 1 && !clear(to, doc._source, others, share());
    const way = near && !full && (yield* wayFor(sheet, body, spot(points[k - 1]), near, { squares }));
    if (!way) {
      const { walkers: [w] } = yield* planning([{ doc, from: points[k - 1], waypoint: k > 1 }], full && near ? middle(doc, points[k]) : under(doc, points[k]), { speed: CONFIG.Token.movement.defaultSpeed, whole: squares, but: along, map });
      for (const p of w?.way.slice(1) ?? []) add(p, points[k]);
      return { way: out, short: { ...out.at(-1), why: w ? w.why : "route", round: w?.round } };
    }
    for (const p of way.slice(1, near === to ? -1 : undefined)) add(toPixels(p, doc), points[k]);
    out.push(points[k]);
  }
  return { way: out };
}

/** Token#findMovementPath: the job Foundry's ruler asks for, { result, promise, cancel }. */
function findPath(wrapped, points, options) {
  const { constrainOptions = {} } = options, [first, ...rest] = points;
  // (Noted as any drag begins, also one we do not help: is a fight on?)
  if (canvas.tokens._draggedToken) dragOf(canvas.tokens._draggedToken);
  if (!helped(this)) return wrapped(points, options);
  if (constrainOptions.ignoreWalls || !rest.length || !rest.every(p => flat(first, p))) { dragOf(this).last = null; return wrapped(points, options); }
  const drag = dragOf(this), { document: doc } = this, key = [kindOf(doc), ...points.map(p => [p.x, p.y, p.elevation, p.action])].join(), from = performance.now();
  if (drag.last?.key !== key) drag.last = { key, job: shared(function* () { try { return yield* round(doc, points); } catch (err) { ctx?.log.warn("a dragged token's way was not found", err); return { way: null }; } }()) };
  const mine = drag.last, job = mine.job(), answer = found => { mine.found = found; return wrapped(found.way ?? points, options); };
  do { const { done, value } = job.next(); if (done) return answer(value); } while (hurry || performance.now() - from < AT_ONCE);
  let off = false;
  return { result: undefined, cancel: () => { off = true; }, promise: pause().then(() => sliced(job, { ms: AT_ONCE, steps: 1, rest: pause, over: () => off })).then(found => {
    if (!found) return undefined;
    // (Foundry shows what took longer than a frame half a second later; asked again, it has the answer at once.)
    if (drag.last === mine && helped(this)) this.recalculatePlannedMovementPath();
    return answer(found).promise;
  }) };
}

/** Is the token let go this moment? Then what its way still takes is done now: Foundry forgets a drag whose way it does not have. */
let hurry = false;
/** Token#_prepareDragLeftDropUpdates: what Foundry writes when a drag is let go; null: nobody moves. Let go on a hero, it follows him, also where it stands beside him already and goes nowhere. */
function drop(wrapped, event) {
  const { contexts, destination } = event.interactionData, { document: doc } = this;
  const leader = Object.keys(contexts).length === 1 && contexts[doc.id] && destination ? onto(doc, middle(doc, contexts[doc.id].destination ?? destination)) : null;
  joined = leader && { doc, leader };
  const updates = letDrop.call(this, wrapped, event);
  if (updates && leader) join(doc, leader); else joined = null;
  return updates;
}
function letDrop(wrapped, event) {
  const { contexts, destination } = event.interactionData, { document: doc } = this, context = contexts[doc.id], drag = dragOf(this);
  gone = null;
  // (A fight began meanwhile: this way asks nothing of the squares.)
  if (setting("assist") && !drag.fight && fightOn(doc.parent)) { tell(text("fight")); return null; }
  if (!helped(this)) return wrapped(event);
  if (context.searching || context.updating) {
    hurry = true;
    // (Foundry asks for no way while `updating` is set, nor for the destination it had last: NaN is none. `searching` stays true until a way is there.)
    context.updating = false; context.destination = { ...context.destination, x: NaN };
    try { this._updateDragDestination(destination, { snap: !event.shiftKey }); } finally { hurry = false; }
  }
  const { map, last } = drag, { way: ours, short } = last?.found ?? {}, way = context.foundPath;
  gone = { doc, short, map: ours && way.length > 1 ? readMap([doc], { known: null }) : null };
  if (ours && way.length > 1 && !gone.map?.open(map, way, middle(doc, context.destination))) { tell(text("changed")); return null; }
  return wrapped(event);
}

/** A drag was let go. True: it is a walk of ours now. */
function letGo(doc, { origin, passed, pending, constrainOptions }) {
  const way = [origin, ...passed.waypoints, ...pending.waypoints].filter(p => !p.intermediate || p.explicit), end = way.at(-1), ghost = !!constrainOptions.ignoreWalls;
  if (way.length < 2 || !way.every(p => flat(origin, p)) || way.slice(1).some(p => p.action !== doc.movementAction)) return false;
  // An order took him from the hand meanwhile. Foundry's points lead from where the document has him: he is sent there from where he is.
  if (astray(doc)) { const { x, y } = canvas.mousePosition; void ctx.exposed.command({ how: "here", token: doc.id, x, y }); return true; }
  const { short, map } = gone?.doc === doc ? gone : {}, ground = map ? map.at(null) : readGround([doc], { known: null }), others = company(doc) ?? [];
  gone = null;
  if (!ground) return false;
  const cut = short && short.x === end.x && short.y === end.y ? short : null;
  const order = ctx.exposed.dropped(doc, way.map(({ x, y }) => ({ x, y })), timesFor(way.map(p => ground.toSquares(middle(doc, p))), { speed: CONFIG.Token.movement.defaultSpeed, sheet: ground.pace }), ghost, cut?.round);
  if (cut?.why) tell(text(cut.why));
  if (joined?.doc !== doc) alone(doc, others);
  void ctx.exposed.bring(doc, { order, list: [...new Set([...others, ...followersOf(doc)])], through: ghost });
  return true;
}

export function install(reg, context) {
  ctx = context;
  ctx.expose({ goesRound, droppedOnto: doc => joined?.doc === doc });
  const patch = () => {
    handles = [wrapMethod(MODULE, { target: CONFIG.Token.objectClass.prototype, name: "findMovementPath", label: "Token#findMovementPath (one dragged token goes round the walls)", marker: "__pentarynMovementPath", adjustments: "movement-drag-path" },
      function (wrapped, points, options) { return findPath.call(this, wrapped, points, options); }),
    wrapMethod(MODULE, { target: CONFIG.Token.objectClass.prototype, name: "_prepareDragLeftDropUpdates", label: "Token#_prepareDragLeftDropUpdates (a way that is no longer open is not walked)", marker: "__pentarynMovementDrop", adjustments: "movement-drag-path" },
      function (wrapped, event) { return drop.call(this, wrapped, event); })];
  };
  if (ctx.late) patch(); else reg.once("setup", patch, { guard: false, label: "setup: one dragged token finds its way round walls" });
  reg.on("hoverToken", onHover, { label: "hoverToken: the map of a token under the pointer is read before it is dragged" });
  const ready = () => { canvas.fog?.addEventListener("explored", onExplored); later(); };
  if (ctx.late && globalThis.canvas?.ready) ready();
  reg.on("canvasReady", ready, { label: "canvasReady: the map of his own token is read while the page is idle; Foundry says when it has explored more" });
  reg.on("canvasTearDown", () => { clearTimeout(timer); clearTimeout(soon); early = null; }, { label: "canvasTearDown: the map read early goes" });
  reg.on("controlToken", (_token, on) => { if (on) later(); }, { label: "controlToken: the map of the selected token is read while the page is idle" });
  reg.on("moveToken", doc => { if (canvas.ready && doc.object && doc.object === own()) later(); }, { label: "moveToken: the map of his own token is read anew from where it has gone" });
  for (const name of ["createWall", "updateWall", "deleteWall"]) reg.on(name, onWall, { label: `${name}: the map of his own token is read with the walls as they are now` });
  reg.on("preMoveToken", (doc, move, options) => {
    if (move.method !== "dragging" || Object.keys(options.movement ?? options._movement ?? {}).length > 1 || !setting("assist") || game.paused || behind() || canvas.scene !== doc.parent || !doc.parent.grid.isSquare || fightOn(doc.parent)) return;
    if (letGo(doc, move)) return false;
  }, { label: "preMoveToken: outside a fight a finished drag is a walk" });
}
export function uninstall() { for (const h of handles) h.unwrap(); clearTimeout(timer); clearTimeout(soon); globalThis.canvas?.fog?.removeEventListener("explored", onExplored); handles = []; ctx = gone = joined = early = null; }
