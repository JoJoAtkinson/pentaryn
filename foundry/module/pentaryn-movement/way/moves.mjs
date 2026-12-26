/**
 * Pentaryn Movement — moves. FEATURE: somebody asks for a move (`command`) or sees it before (`plan`): whom it calls, and what
 * comes of it. Nobody waits for anybody: the plan and its start go to all pages in one message (pages.mjs), each page moves its own.
 */
import { setting } from "../settings.mjs";
import { now as clockNow } from "./clock.mjs";
import { lasts } from "./order.mjs";
import { alone, followersOf } from "./link.mjs";
import { ghost, launch, setOut, speed, waitFor } from "./pages.mjs";
import { planTo } from "./plan.mjs";
import { answererOf, lead, send as post } from "./post.mjs";
import { fightOn, floorOf, heldBy, heroOf, heroes } from "./who.mjs";
import { reasons, tell, text } from "./notices.mjs";
import { behind, placeAt } from "./walk.mjs";

const nobody = why => ({ ok: false, why, reason: text(why), walkers: [], stays: [], asks: [] });

/* ── asking ── */

/** Whom an order is for: { go: [{ doc, lead? }], ask: [doc], stays: [{ doc or name, why }], around? }, or { why }: nobody. */
function called({ how, x, y, token = null }) {
  const { scene } = canvas, user = game.user, chosen = canvas.tokens.controlled.map(t => t.document), one = token && scene.tokens.get(token);
  const own = chosen.find(d => d.isOwner && !d.hidden), fight = fightOn(scene), mine = heroOf(user, scene);
  if (setting("assist") === false) return { why: "off" };
  // In a fight players drag; only the GM's right-click moves anybody.
  if (fight && !user.isGM) return { why: "fight" };
  // The GM's own: whom he has selected just go (`token`: the creature they gather round, who stays).
  if (how === "converge") {
    const list = user.isGM ? [...new Set([...chosen, ...(fight ? [] : chosen.flatMap(followersOf))])].filter(d => d !== one) : [], held = list.filter(heldBy);
    return list.length ? { go: list.filter(d => !held.includes(d)).map(doc => ({ doc })), ask: [], stays: held.map(doc => ({ doc, why: heldBy(doc) })), around: one || null } : { why: "nobody" };
  }
  if (how === "here") {
    const doc = token ? one : own || mine;
    if (!doc || !doc.isOwner || doc.parent !== scene) return { why: "nobody" };
    const why = heldBy(doc), along = fight ? [] : followersOf(doc);
    return { go: why ? [] : [doc, ...along.filter(d => !heldBy(d))].map((d, i) => ({ doc: d, lead: !i })), ask: [], stays: [doc, ...along].filter(heldBy).map(d => ({ doc: d, why: heldBy(d) })) };
  }
  if (!["one", "follow", "ahead"].includes(how)) return { why: "nobody" };
  if (fight) return { why: "fight" };
  if (setting("partyMoves") === "off" || setting("partyMoves") === "gm" && !user.isGM) return { why: "off" };
  const all = heroes(scene), front = how === "follow" ? all.find(h => !h.doc.hidden && h.doc === (user.isGM ? own : mine)) : null;
  const go = [], ask = [], stays = how === "one" ? [] : leftOut(scene);
  if (how === "follow" && !user.isGM && !front) return { why: "nobody" };
  const stay = (list, why = null) => { for (const doc of list) stays.push({ doc, why: why ?? heldBy(doc) }); };
  for (const h of how === "one" ? all.filter(h => h.doc === one) : [front, ...all.filter(h => h !== front)].filter(Boolean)) {
    const why = heldBy(h.doc), self = h.user === user;
    if (how === "ahead" && self) continue;
    if (h !== front && h.mode === "never" && !self) { if (!h.doc.hidden) stay([h.doc], "wolf"); }
    else if (why || h.doc.hidden) {
      // Who follows him comes along without him.
      if (!h.doc.hidden) stay([h.doc], why);
      stay(h.company.filter(heldBy));
      if (h.mode === "follow" || self) go.push(...h.company.filter(d => !heldBy(d) && answererOf(d)).map(doc => ({ doc })));
    }
    else if (h !== front && h.mode === "ask" && !self) { if (h.user.active) ask.push(h.doc); else stay([h.doc], "away"); }
    // Without a GM nobody writes a hero whose player is not there.
    else if (!answererOf(h.doc)) stay([h.doc, ...h.company], "away");
    else { go.push({ doc: h.doc, lead: h === front }, ...h.company.filter(d => !heldBy(d)).map(doc => ({ doc }))); stay(h.company.filter(heldBy)); }
  }
  return go.length || ask.length || stays.length ? { go, ask, stays } : { why: "nobody" };
}

/** Who of the party is not here to be called: on another level of this map, or (his player at the table) on no token of it. */
function leftOut(scene) {
  const level = floorOf(scene), above = [...scene.levels].filter(l => l.id !== level).flatMap(l => heroes(scene, l.id).filter(h => h.user !== game.user && !h.doc.hidden)).map(h => ({ doc: h.doc, why: "level" }));
  const gone = [...game.users].filter(u => u.active && !u.isGM && u !== game.user && u.character && !heroOf(u, scene)).map(u => ({ name: u.character.name, why: "map" }));
  return [...above, ...gone];
}

/** In a fight: how many feet (the map's units) of this turn's walk this way leaves him; below 0 it is too far. */
function feetLeft(doc, way) {
  const { speeds } = doc.actor?.system.attributes?.movement ?? {}, speed = Number(speeds?.[doc.movementAction] ?? speeds?.walk);
  const cost = doc.measureMovementPath(way.map(p => ({ x: p.x, y: p.y, elevation: doc._source.elevation, action: doc.movementAction }))).cost;
  return speed - cost - (doc.movementHistory ?? []).reduce((sum, p) => sum + (p.cost ?? 0), 0);
}

/** The plan of an order as things are (`over()` true: nobody waits for it any more): { ok, reason, walkers, stays, asks, start }. Refused outright (`nobody`) it has `why`, the key of the notice, and no `start`. */
async function prepare({ how, x, y, token, over }) {
  if (!canvas.ready || !canvas.scene || !Number.isFinite(x) || !Number.isFinite(y)) return nobody("nobody");
  if (game.paused) return nobody("paused");
  if (!game.socket.connected || behind()) return nobody("line");
  if (!canvas.dimensions.sceneRect.contains(x, y)) return nobody("route");
  const who = called({ how, x, y, token });
  if (who.why) return nobody(who.why);
  const soon = clockNow() + lead(), whole = !!fightOn(canvas.scene);
  const planned = await planTo(who.go.map(m => ({ ...m, from: placeAt(m.doc, soon), ghost: ghost(m.doc) })), { x, y }, { speed: speed(), whole, around: who.around, over });
  if (!planned) return nobody("nobody");
  const { walkers, stays } = planned;
  // (A fight began meanwhile: this way asks nothing of his feet or the squares.)
  if (!whole && fightOn(canvas.scene)) return nobody("fight");
  const all = [...who.stays, ...stays], lost = !walkers.length && !who.ask.length;
  if (whole) for (const w of walkers) w.left = feetLeft(w.doc, w.way);
  return { ok: !lost, reason: lost ? (all.length && all.every(s => s.why === "route") ? text("route") : reasons(all)) : null, walkers, stays: all, asks: who.ask, start: Math.max(soon, clockNow() + lead()) };
}

const inUnits = way => Math.round((way.slice(1).reduce((sum, p, k) => sum + Math.hypot(p.x - way[k].x, p.y - way[k].y), 0) / canvas.grid.size) * canvas.grid.distance * 10) / 10;

/** What an order would do; nothing is sent. `way`: the middles of the token, in the map's pixels (its end alone, where he comes from ground the asker has never seen); `length` in the map's units. */
export async function plan(request) {
  const { ok, reason, walkers, stays, asks } = await prepare(request);
  return { ok, reason, asks: asks.map(d => ({ token: d.id, name: d.name })), stays: stays.map(({ doc, name = doc.name, why }) => ({ token: doc?.id ?? null, name, reason: reasons([{ name, why }]) })),
    walkers: walkers.map(({ doc, way, left, lead, why, unseen }) => ({ token: doc.id, name: doc.name, length: inUnits(way), ...(lead ? { lead } : {}), ...(why ? { why } : {}), ...(left === undefined ? {} : { left }), way: (unseen ? way.slice(-1) : way).map(p => { const c = doc.getCenterPoint({ x: 0, y: 0 }); return { x: p.x + c.x, y: p.y + c.y }; }) })) };
}

/** Why a cat whose Go this was gets nowhere, for the giver: held, no way, at a shut door already; "there": he stands where he was asked to, and nothing is said of it. Null: he goes. */
function staysPut(token, { why, walkers, stays }) {
  // (Less than a square is no way to anywhere.)
  const w = walkers.find(w => w.doc.id === token), cut = { door: "shut", dark: "route" }[w?.why];
  if (w) return cut && lasts(w) < 1000 / speed() ? cut : lasts(w) > 0 ? null : "there";
  return stays.find(s => s.doc?.id === token)?.why ?? (why === "paused" ? why : "route");
}

/** `how`: here (my own hero, `token` or the one I selected), follow (all behind me), ahead (all but me), one (`token` alone), converge (the GM's selected, round `token`). Resolves to { ok, id, going, stays, reason }. `of`: the order a cat's Go answers (pages.mjs `card`). */
export async function command(request, of = null) {
  const since = clockNow();
  const { ok, why, reason, walkers, stays, asks, start } = await prepare(request), id = foundry.utils.randomID();
  const going = setOut(walkers, since), out = { ok, id, reason, going: going.map(w => w.doc.name), stays: stays.map(s => ({ name: s.name ?? s.doc.name, why: s.why })) };
  const put = of && staysPut(of.token, { why, walkers, stays });
  if (put) post("answer", { id: of.order, token: of.token, why: put });
  if (!ok) { tell(reason, "warn"); return out; }
  const far = walkers.filter(w => w.left < 0).map(w => ({ doc: w.doc, why: "far" }));
  tell([...["door", "dark"].filter(why => walkers.some(w => w.why === why)).map(text), reasons([...stays, ...far])].filter(Boolean).join(" "), far.length ? "warn" : "info");
  if (asks.length) waitFor(id, asks);
  // (Who goes for somebody's order goes on following.)
  if (request.how === "converge" || request.how === "here" && !of) for (const { doc } of going) alone(doc, going.map(w => w.doc));
  if (going.length || asks.length) launch(going, start, { id, since, order: of?.order ?? id, boss: of?.by ?? null, how: request.how, to: { x: request.x, y: request.y }, ask: asks.map(d => d.id), fight: !!fightOn(canvas.scene), own: request.how === "converge" });
  return out;
}

export function install(reg, ctx) { ctx.expose({ command, plan }); }
export function uninstall() {}
