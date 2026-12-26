/**
 * Pentaryn Movement — pages. FEATURE: an order between the pages: sent off to all of them in one message, heard on each, and
 * what is said back. A cat's card is asked for here, and here his giver waits for his answer. The socket and the clock open and close here.
 */
import { CARD_MS } from "../core/asking.mjs";
import { again as clockAgain, now as clockNow, start as startClock, stop as stopClock, trip } from "./clock.mjs";
import { endMine, endWalks, listen, onEnd } from "./ends.mjs";
import { lasts } from "./order.mjs";
import { followersOf, leaderOf } from "./link.mjs";
import { middle, planTo, share } from "./plan.mjs";
import { clear } from "./rest.mjs";
import { answererOf, close as closePost, lead, open as openPost, send as post } from "./post.mjs";
import { fightOn, heldBy, heroOf, modeOfUser } from "./who.mjs";
import { reasons, tell } from "./notices.mjs";
import { behind, forget, placeAt, relink, restOf, seen, send, take, walkOf, walks } from "./walk.mjs";

/** Somebody asked has not said a word after this long (ms), his card's time and the way there and back: his page is gone. */
const SILENT = CARD_MS + 3000;
/** An order heard so long after its start (ms) moves nobody. */
const STALE = 3000;

let ctx = null;
/** Orders of this page whose cats have not answered: order id → { tokens: Map of id to name, timer }. */
const asked = new Map();
/** Leader's id → the newest bring for him, while its ways are being worked out: { list, through }. */
const bringing = new Map();

export const speed = () => CONFIG.Token.movement.defaultSpeed;
/** Does he go through walls? Only the page that writes a walk may take it there. */
export const ghost = doc => !!answererOf(doc)?.isSelf && !!ctx.exposed.ghostFor?.(doc);

/** Who of these walkers sets out: he has a way to go, and since it was asked for (`since`) no newer order and no click has overtaken it. */
export const setOut = (walkers, since) => walkers.filter(w => lasts(w) > 0 && !(walkOf(w.doc)?.since > since));

/** Off they go: told to all pages. (Known here at once: the next click may come before the message is back.) */
export function launch(walkers, start, { id = foundry.utils.randomID(), order = id, ...more } = {}) {
  // (Whoever clicks last is the newest, also where the order before has a longer lead.)
  start = Math.max(start, ...walkers.map(w => (walkOf(w.doc)?.start ?? 0) + 1));
  const msg = { boss: null, ask: [], fight: false, ...more, id, order, scene: canvas.scene.id, start, speed: speed(), heroes: walkers.map(({ doc, way, times, ghost, round = [] }) => ({ token: doc.id, way, times, ghost: !!ghost, ...(round.length ? { round } : {}) })) };
  onGo(msg, game.user);
  post("go", msg);
}

/* ── moved by hand ── */

/** One token was dragged along `way` (its places, px) and let go: he walks it, by this page's own hand. Resolves to the order. */
export function dropped(doc, way, times, ghost, round) {
  const id = foundry.utils.randomID(), since = clockNow();
  launch([{ doc, way, times, ghost, round }], since + trip(), { id, since, how: "drag", own: true });
  return id;
}

/** Those who follow a token which has gone, or goes, somewhere come after it and rest beside it; who is there already stays. Who cannot is named, and goes on following. A newer one for the same leader takes the place of one still in the making, and those it was for. `through`: he was moved through walls; a GM then takes them through too, by his own hand, for no other page may. */
export async function bring(leader, { order, list = followersOf(leader), since = clockNow(), through = false } = {}) {
  const was = bringing.get(leader.id), old = was?.list ?? [], mine = { through: game.user.isGM && (through || !!was?.through), list: [...new Set([...list, ...old.filter(d => followersOf(leader).includes(d))])] };
  bringing.set(leader.id, mine);
  try { await sendAfter(leader, mine, { order, since }); } finally { if (bringing.get(leader.id) === mine) bringing.delete(leader.id); }
}
async function sendAfter(leader, mine, { order, since }) {
  const { scene } = canvas, { level } = leader._source, over = () => bringing.get(leader.id) !== mine, at = restOf(leader), goal = middle(leader, at), soon = clockNow() + lead(), G = scene?.grid.size;
  const there = d => { const p = middle(d, restOf(d)), wide = (d._source.width + leader._source.width) / 2, far = Math.hypot(p.x - goal.x, p.y - goal.y) / G; return clear({ x: p.x / G, y: p.y / G }, d._source, [{ x: goal.x / G, y: goal.y / G, width: leader._source.width }], share()) && far <= wide + 0.5 && !d.object?.checkCollision(goal, { origin: p, type: "move", mode: "any" }); };
  const come = mine.list.filter(d => d.parent === scene && d._source.level === level && heldBy(d) !== "dead" && answererOf(d) && !there(d));
  if (leader.parent !== scene || !come.length || game.paused || behind() || fightOn(scene)) return;
  const planned = await planTo(come.filter(d => !heldBy(d)).map(doc => ({ doc, from: placeAt(doc, soon), ghost: mine.through || ghost(doc) })), goal, { speed: speed(), over });
  if (!planned || over()) return;
  // (Meanwhile he went on, or was stopped.)
  const { walkers, stays } = planned, now = restOf(leader);
  if (now.x !== at.x || now.y !== at.y || leader._source.level !== level) return bring(leader, { order, list: mine.list, since, through: mine.through });
  tell(reasons([...come.filter(heldBy).map(doc => ({ doc, why: heldBy(doc) })), ...stays, ...walkers.filter(w => w.why === "door").map(({ doc }) => ({ doc, why: "shut" }))]));
  const going = setOut(walkers, since);
  if (going.length && canvas.scene === scene && !fightOn(scene)) launch(going, Math.max(soon, clockNow() + lead()), { order, since, how: "bring", own: mine.through });
}

/* ── hearing ── */

const sound = h => Array.isArray(h.way) && Array.isArray(h.times) && h.way.length === h.times.length && h.way.length > 1 && [...h.times, ...h.way.flatMap(p => [p.x, p.y])].every(Number.isFinite);

function onGo({ heroes: list, ask, to, how, ...order }, by) {
  const scene = game.scenes.get(order.scene);
  // (One that lay in a dead line is no order any more.)
  if (!scene || clockNow() - order.start > STALE) return;
  const taken = [];
  for (const h of list) {
    const doc = scene.tokens.get(h.token);
    if (!doc || !sound(h)) continue;
    // His own page decides whether he goes. (Whoever follows somebody has said so: a wolf comes along with his leader.)
    if (!(["bring", "here"].includes(how) && leaderOf(doc)) && answererOf(doc)?.isSelf && by !== game.user && !by.isGM && !doc.testUserPermission(by, "OWNER") && modeOfUser(game.user.isGM ? null : game.user) === "never") { post("answer", { id: order.order, token: doc.id, why: "wolf" }); continue; }
    // A cat's Go.
    answered(order.order, doc.id);
    ctx.exposed.dropCard?.(doc.id);
    if (take({ ...order, by: by.id, token: doc.id, way: h.way, times: h.times, ghost: !!h.ghost, round: h.round })) taken.push(walkOf(doc));
  }
  // (One that a pause overtook ends as it is heard. It is the newest all the same: the older is over, on every page.)
  if (game.paused) return endMine(taken, "paused");
  // (So does one that crossed with the begin of a fight: the GM's page says so for all, whoever's own has not heard of the fight.)
  if (!order.fight && fightOn(scene)) return game.users.activeGM?.isSelf ? endWalks(taken.map(w => ({ w, u: seen(w) }))) : endMine(taken);
  send(taken, { together: !!order.own });
  ctx.exposed.walksTaken?.(taken);
  if (by !== game.user) for (const token of ask ?? []) if (heroOf(game.user, scene)?.id === token) void card({ order: order.id, by: by.id, how, token, ...to });
}

/** A cat is asked on his own page; his Go is an order of his own (moves.mjs `command`). */
async function card(order) {
  const { order: id, token, x, y } = order, answer = (await ctx.exposed.askCard?.(order)) ?? "gone";
  if (answer === "go") return void ctx.exposed.command({ how: "here", x, y, token }, order).catch(err => ctx?.log.warn("the card's Go failed", err));
  if (answer !== "newer") post("answer", { id, token, why: answer === "stay" ? "stay" : "silent" });
}

/** On the giver's page: one he asked has said something. False: nobody of that order is waited for. */
function answered(id, token) {
  const open = asked.get(id);
  if (open?.tokens.delete(token) && !open.tokens.size) { clearTimeout(open.timer); asked.delete(id); }
  return !!open;
}

/** On the giver's page: these cats are asked in this order, and he waits for their answers. */
export function waitFor(id, asks) {
  // (Asked anew, his older card is gone and nobody waits for it.)
  for (const old of [...asked.keys()]) for (const d of asks) answered(old, d.id);
  const tokens = new Map(asks.map(d => [d.id, d.name]));
  asked.set(id, { tokens, timer: setTimeout(() => { asked.delete(id); tell(reasons([...tokens.values()].map(name => ({ name, why: "silent" })))); }, SILENT) });
}

/** Why somebody's hero stays. "wolf" takes the walk back on every page; the notice is for the giver. */
function onAnswer({ id, token, why }, by) {
  const not = walkOf({ id: token });
  if (why === "wolf" && not?.order === id && !not.landed && answererOf(game.scenes.get(not.scene)?.tokens.get(token)) === by) forget(game.scenes.get(not.scene).tokens.get(token));
  const doc = canvas.scene?.tokens.get(token);
  if (!answered(id, token) && !walks().some(w => w.order === id && w.by === game.user.id)) return;
  if (doc && doc.testUserPermission(by, "OWNER")) tell(reasons([{ doc, why }]));
}

export function install(reg, context) {
  ctx = context;
  ctx.expose({ bring, dropped });
  const ready = () => {
    openPost({ go: onGo, end: onEnd, answer: onAnswer, back: () => void relink(clockAgain()).then(list => endMine(list)) });
    void startClock(() => post("line", { trip: trip() }));
    listen();
  };
  if (ctx.late) ready(); else reg.once("ready", ready, { label: "ready: the movement socket and clock" });
}
export function uninstall() {
  closePost(); stopClock();
  for (const { timer } of asked.values()) clearTimeout(timer);
  asked.clear(); bringing.clear(); ctx = null;
}
