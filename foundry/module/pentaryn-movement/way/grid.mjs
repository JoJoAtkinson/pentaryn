/**
 * Pentaryn Movement — grid. FEATURE. Outside a fight nobody is held to the grid: a drag, a step by the keys and a teleport
 * put a token where it is sent (an order's places are plan.mjs's). A new token, pasted or from the sidebar, is loose in a fight too. Who comes into an encounter, or rolls initiative in one,
 * slides onto a free square, on whatever map; from then on dragging is Foundry's own. When it is over nobody is moved.
 */
import { MODULE } from "../movement-core.mjs";
import { wrapMethod } from "../lib/patch.mjs";
import { setting } from "../settings.mjs";
import { slowest } from "./post.mjs";
import { dead, fighting, fightersOf, fightOn, loose, unheld } from "./who.mjs";
import { onWay, placeAt, seen, step, walkOf } from "./walk.mjs";

/** A step onto the grid is waited for no longer than this (ms). */
const PATIENCE = 2000;

let ctx = null, handles = [], working = false;
/** Who is to be put on a square: token → { free: is it to be as if he had not walked this turn, again: the second look }. */
const waiting = new Map();

/* ── not snapped ── */

function patch() {
  const Token = CONFIG.Token.objectClass.prototype, wrap = (target, name, label, make) => handles.push(wrapMethod(MODULE, { target, name, label, marker: `__pentarynMovementGrid${name}`, adjustments: "movement-no-grid" }, make));
  // Where the pointer is, and a point marked on the way.
  for (const name of ["_updateDragDestination", "_addDragWaypoint"]) wrap(Token, name, `Token#${name} (a drag outside a fight is not snapped)`, function (wrapped, point, options) {
    const docs = Object.values(this.mouseInteractionManager.interactionData.contexts).map(c => c.token.document);
    return wrapped(point, loose(this.document.parent, docs) ? { ...options, snap: false } : options);
  });
  wrap(Token, "_getShiftedPosition", "Token#_getShiftedPosition (a step by the keys keeps its place in the square)", function (wrapped, dx, dy, dz) {
    const to = wrapped(dx, dy, dz), { parent: scene, _source: { x, y } } = this.document, G = scene.grid.size;
    return (dx || dy) && loose(scene, [this.document]) ? { ...to, x: x + dx * G, y: y + dy * G } : to;
  });
  // A new token, pasted or from the sidebar, is in no encounter yet, also where a fight is on. (One cut out and put back in is the old one.)
  wrap(Token, "_pasteObject", "Token#_pasteObject (a pasted token is not snapped)", function (wrapped, offset, options = {}) {
    return wrapped(offset, unheld(canvas.scene) && !(options.cut && fighting(this.document)) ? { ...options, snap: false } : options);
  });
  wrap(CONFIG.Token.objectClass, "_getDropActorPosition", "Token._getDropActorPosition (a token from the sidebar is not snapped)", function (wrapped, token, point, options) {
    return wrapped(token, point, unheld(token.parent) ? { ...options, snap: false } : options);
  });
  // (Somewhere in a region means a free square of it.)
  wrap(CONFIG.Region?.documentClass?.prototype, "teleportTokens", "Region#teleportTokens (a teleport outside a fight is not snapped)", function (wrapped, tokens, options = {}) {
    tokens = [...tokens];
    return wrapped(tokens, ["center", "relative"].includes(options.placement) && loose(this.parent, tokens) ? { ...options, snap: false } : options);
  });
}

/** A step by the keys is a whole one or none: Foundry would bring a token off the grid right up to the wall. */
function cutShort(doc, { method, constrained, origin, destination }) {
  const far = Math.max(Math.abs(destination.x - origin.x), Math.abs(destination.y - origin.y));
  return method === "keyboard" && constrained && loose(doc.parent, [doc]) && far < doc.parent.grid.size - 2;
}

/* ── onto the grid ── */

const walking = doc => onWay(doc) && !walkOf(doc).fight;
function offSquare(doc) { const { x, y } = doc._source, to = doc.getSnappedPosition(doc._source); return Math.round(to.x) !== x || Math.round(to.y) !== y; }

/** The active GM's page puts each of these on the nearest free square he can walk to; without one he stays where he is. Who only walks where a fight begins stops. */
async function put() {
  if (working) return;
  working = true;
  try {
    // (All that are told of at once are placed together.)
    for (await null; waiting.size;) {
      const asked = new Map(waiting), wrote = [];
      waiting.clear();
      // (Whose walk has only just been sent off, by whatever page, is still where it begins, by the document: a step to there is no step. The walk's own
      // end waits for it. Until that is in the server takes no other step of his either: he stands, and comes onto a square as it is looked again.)
      // (Before the fight begins he may have been sent anew: the second look leaves that walk alone.)
      const cut = d => walking(d) && !(asked.get(d).again && !fightOn(d.parent));
      const ending = d => { const w = walkOf(d); return !!w?.ended && !w.landed; };
      const sent = [...asked.keys()].filter(d => d.parent?.tokens.has(d.id) && cut(d) && !walkOf(d).landed);
      ctx.exposed.endWalks(sent.map(d => ({ w: walkOf(d), u: seen(walkOf(d)) })));
      const docs = [...asked.keys()].filter(d => !ending(d)).filter(d => d.parent?.tokens.has(d.id) && d.parent.grid.isSquare && (cut(d) || !onWay(d) && fighting(d) && offSquare(d)));
      for (const some of Map.groupBy(docs, d => `${d.parent.id} ${d._source.level}`).values()) {
        // (The dead lie where they fell. Nobody makes way for one the players do not see; the big find room before the small.)
        const list = some.filter(d => fighting(d) && !dead(d)).sort((a, b) => a.hidden - b.hidden || b._source.width - a._source.width || (a.id < b.id ? -1 : 1));
        const steps = ctx.exposed.stepAside(list.map(doc => ({ doc, ...placeAt(doc) })), { whole: true, free: doc => asked.get(doc).free });
        // (Who has no square, or is on one already: his walk ends there all the same.)
        for (const doc of some) if (!steps.has(doc.id) && walking(doc)) steps.set(doc.id, step(doc, placeAt(doc), { action: "displace", free: asked.get(doc).free }));
        wrote.push(...steps.values());
      }
      await Promise.race([Promise.all(wrote), new Promise(ok => { setTimeout(ok, PATIENCE); })]);
    }
  } catch (err) { ctx?.log.error("onto the grid", err); } finally { working = false; }
}
function join(docs, { free = true } = {}) {
  if (!game.users.activeGM?.isSelf || !setting("assist") || !docs.length) return;
  const add = again => { for (const d of docs) { const was = waiting.get(d); waiting.set(d, { free: free || !!was?.free, again: again && (was?.again ?? true) }); } void put(); };
  add(false);
  // (Again when the walks are in that were on their way to the server.)
  setTimeout(() => { if (ctx) add(true); }, 1000 + 3 * slowest());
}

export function install(reg, context) {
  ctx = context;
  if (ctx.late) patch(); else reg.once("setup", patch, { guard: false, label: "setup: outside a fight nobody is snapped" });
  reg.on("preMoveToken", (doc, move) => { if (cutShort(doc, move)) return false; }, { label: "preMoveToken: a step by the keys that a wall cuts short is none" });
  const one = c => fightersOf({ combatants: [c] });
  reg.on("createCombat", combat => join(fightersOf(combat)), { label: "createCombat: who is in it goes onto the grid" });
  reg.on("createCombatant", c => join(one(c)), { label: "createCombatant: he goes onto the grid" });
  reg.on("updateCombatant", (c, changes) => { if (Number.isFinite(changes.initiative)) join(one(c), { free: false }); }, { label: "updateCombatant: who rolls initiative goes onto the grid" });
  // A fight begins: every walk on its maps ends too, whoever's.
  reg.on("updateCombat", (combat, changes) => {
    if (changes.round === 1 && !combat.previous?.round) join([...new Set([...fightersOf(combat), ...[...game.scenes].filter(s => fightOn(s) === combat).flatMap(s => [...s.tokens].filter(walking))])]);
  }, { label: "updateCombat: a fight begins, everybody stops, its fighters on the grid" });
  ctx.expose({ loose, ontoSquares: join });
}
export function uninstall() { for (const h of handles) h.unwrap(); handles = []; waiting.clear(); ctx = null; }
