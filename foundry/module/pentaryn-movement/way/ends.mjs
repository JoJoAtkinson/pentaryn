/**
 * Pentaryn Movement — ends. FEATURE: everything that ends a walk under way: a press on the walker, the next turn, a pause, a player
 * who is gone; and for the other features `endWalks`. The end goes to all pages in one message, as the order did.
 */
import { now as clockNow } from "./clock.mjs";
import { lasts } from "./order.mjs";
import { send as post } from "./post.mjs";
import { reasons, tell } from "./notices.mjs";
import { end as endWalk, seen, walkOf, walks, writerOf } from "./walk.mjs";

/** Whose word is for the whole order: its giver's, or a GM's. */
const commands = (user, w) => user.isGM || [w.by, w.boss].includes(user.id);
/** Who may end this walk: they, and whoever plays the walker. */
const mayEnd = (user, w, doc) => commands(user, w) || !!doc?.testUserPermission(user, "OWNER");

/** These walks end, [{ w, u }], at a time (now, or a little later: at a door): each hero stops where he is then. Told to all pages; the picture here ends at once. (With his player and every GM gone nobody can write him: he walks to where the document has him.) */
export function endWalks(list, { clicked = null, why = null } = {}) {
  const heroes_ = list.filter(({ w }) => writerOf(w)).map(({ w, u }) => ({ token: w.token, walk: w.id, u }));
  if (!heroes_.length) return;
  onEnd({ heroes: heroes_, clicked, why }, game.user);
  post("end", { heroes: heroes_, clicked, why });
}
/** (The giver is told once, of all whom this message ends.) */
export function onEnd({ heroes: list, clicked, why }, by) {
  const over = [];
  for (const e of list ?? []) {
    const w = walkOf({ id: e.token }), doc = w && game.scenes.get(w.scene)?.tokens.get(e.token);
    if (!w || !Number.isFinite(e.u) || !mayEnd(by, w, doc) || !endWalk(e, e.token === clicked)) continue;
    // (A click ends what was asked for before it too, though it is still being worked out: pages.mjs setOut. A door, a region or a pause does not.)
    if (clicked) w.since = clockNow();
    if (why && w.by === game.user.id) over.push({ doc, why });
  }
  tell(reasons(over));
}

const underWay = w => seen(w) < lasts(w);
/** Who came to a stop so short a time (ms) before the press was still walking for the hand that aimed at him. */
const JUST = 300;

/** Somebody ends the walk of one token: the giver's or a GM's word is for the whole order, anybody else's for his own. False: it is not his to end. */
export function stop(doc) {
  const w = walkOf(doc), { user } = game;
  if (!w || !underWay(w) && !(clockNow() - w.until < JUST)) return false;
  if (!mayEnd(user, w, doc)) return false;
  const all = commands(user, w);
  endWalks(walks().filter(o => (all ? o.order === w.order : o === w) && underWay(o)).map(o => ({ w: o, u: seen(o) })), { clicked: doc.id });
  return true;
}

/** Of these walks those that are under way and this page's to write now: they end where they are. */
export const endMine = (list, why) => endWalks(list.filter(w => underWay(w) && writerOf(w)?.isSelf).map(w => ({ w, u: seen(w) })), { why });

/**
 * A press on a walker, taken before Foundry sees it: Foundry wants to have seen the pointer come, and he walks under a
 * hand at rest. Nor does a press meant for him shut the door whose icon he is passing; one on a token that stands on him is that token's.
 */
function onPointer(event) {
  if (event.button !== 0 || event.target?.id !== "board" || !canvas.ready || !canvas.tokens.active) return;
  const { events } = canvas.app.renderer, at = new PIXI.Point(), p = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
  events.mapPositionToPoint(at, event.clientX, event.clientY);
  let on = events.rootBoundary.hitTest(at.x, at.y);
  while (on && !on.document && !on.wall) on = on.parent;
  const under = ({ document: doc, position: o, w, h, visible }) => visible && walkOf(doc) && underWay(walkOf(doc)) && p.x >= o.x && p.y >= o.y && p.x < o.x + w && p.y < o.y + h;
  const token = on?.document?.documentName === "Token" ? on : canvas.tokens.placeables.find(under);
  if (token && stop(token.document) && on?.wall) event.stopImmediatePropagation();
}
/** (When the page is ready: pages.mjs.) */
export function listen() { globalThis.document?.addEventListener("pointerdown", onPointer, { capture: true }); }

/** Next Turn, in any encounter there: whoever still walks in a fight on its maps stops, on a square. */
function onFight(combat, changes) {
  if (!("turn" in changes || "round" in changes)) return;
  const maps = new Set([...combat.combatants].map(c => c.sceneId));
  endMine(walks().filter(w => w.fight && maps.has(w.scene)));
}

/** A walk ended short by itself (a region, a wall, a write that never landed): the giver is told. */
function onOver(w, doc, why) { if (w.by === game.user.id) tell(reasons([{ doc, why }])); }

export function install(reg, ctx) {
  ctx.expose({ walkStop: stop, walkOver: onOver, endWalks });
  reg.on("updateCombat", onFight, { label: "updateCombat: the next turn ends the walks in a fight" });
  reg.on("pauseGame", paused => { if (paused) endMine(walks(), "paused"); }, { label: "pauseGame: everybody stops where he is" });
  // (Whoever writes them now says so, another who plays him, or the GM; and writes them from now on, though he comes back.)
  reg.on("userConnected", (user, on) => {
    if (on) return;
    const list = walks().filter(w => w.writer === user.id);
    for (const w of list) w.writer = writerOf(w)?.id ?? null;
    endMine(list, "away");
  }, { label: "userConnected: a player is gone, his hero stops" });
}
export function uninstall() { globalThis.document?.removeEventListener("pointerdown", onPointer, { capture: true }); }
