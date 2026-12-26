/**
 * Pentaryn Movement — followers. FEATURE. One token follows another ("Follow me" on its own buttons): outside a fight it
 * comes along when its leader is dragged, moved by the keys, sent or teleported, and rests beside him; a macro's move brings nobody.
 * Moved alone it stays where it is put, until it is told to follow again. In a fight nobody follows; when that is over whoever still
 * does walks back. (A new kind of move must call `bring`, and `alone` for one moved without its leader.)
 *
 * Dropped on a hero, a hero or a pet follows him (`onto`, `join`: drag.mjs asks as the drag is let go); dragged off, it no longer does.
 *
 * The token's flag `leader` says whom: the actor of a token that is its actor's own, else the token's id; "" is nobody.
 * Without the flag a summoned creature that walks or flies follows whoever summoned it; what a spell only puts there has no speed.
 */
import { MODULE } from "../movement-core.mjs";
import { hudButton, say } from "../screen-adapter.mjs";
import { wrapMethod } from "../lib/patch.mjs";
import { setting } from "../settings.mjs";
import { NUDGE, clear } from "./rest.mjs";
import { fightOn, heldBy, heroOf, heroes, living } from "./who.mjs";

/** Steps by the keys come one after the other: who follows sets out so long after the last (ms). */
const SOON = 250;
const TIPS = { me: "PENTARYN_MOVEMENT.follow.me", these: "PENTARYN_MOVEMENT.follow.these", stop: "PENTARYN_MOVEMENT.follow.stop" };

let ctx = null, handle = null;
const steps = new Map();

const tag = doc => (doc.actorLink ? doc.actorId : doc.id);
const goes = actor => { const { walk, fly } = actor._source.system?.attributes?.movement?.speeds ?? {}; return parseFloat(walk) > 0 || parseFloat(fly) > 0; };

/** The token this one follows, on its map; null: none. `gone`: one just taken off it (a portal) counts as there. */
export function leaderOf(doc, gone = null) {
  const { leader } = doc.flags[MODULE] ?? {}, origin = doc.actor?.flags.dnd5e?.summon?.origin;
  if (leader === undefined ? !(origin && goes(doc.actor)) : !leader) return null;
  const others = [...doc.parent.tokens, ...(gone ? [gone] : [])].filter(t => t !== doc);
  const by = t => [t.id, t.actorLink && t.actorId, t.actor?.flags.dnd5e?.originalActor].filter(Boolean);
  if (leader !== undefined) return others.find(t => by(t).includes(leader)) ?? null;
  return others.find(t => t.actor && [t.actor.uuid, `Actor.${t.actor.flags.dnd5e?.originalActor}`].some(id => origin.startsWith(`${id}.`))) ?? null;
}
/** Whom this one follows, and whom that one does, and so on. */
function above(doc, gone) {
  const out = [];
  for (let d = leaderOf(doc, gone); d && d !== doc && !out.includes(d); d = leaderOf(d, gone)) out.push(d);
  return out;
}
/** Those who follow it, and those who follow them; hidden ones and those on another floor (than `level`, where he stood) do not come along. */
export const followersOf = (doc, { level = doc._source.level } = {}) => [...doc.parent.tokens].filter(t => t.actor && !t.hidden && t._source.level === level && above(t, doc.parent.tokens.has(doc.id) ? null : doc).includes(doc));

/** These follow `leader` from now on (null: nobody). */
export async function follow(docs, leader) {
  const list = docs.filter(d => d !== leader && d.isOwner && !(leader && above(leader).includes(d)));
  if (list.length) await list[0].parent.updateEmbeddedDocuments("Token", list.map(d => ({ _id: d.id, [`flags.${MODULE}.leader`]: leader ? tag(leader) : "" })));
  return list;
}
/** Whom is this one dropped on, its middle at p (px), to follow him: a hero its user sees; null: nobody. It is a hero or a pet itself: a player's, a summon, or one that was told to follow before. */
export function onto(doc, p) {
  if (!setting("assist") || fightOn(doc.parent) || heldBy(doc) === "dead" || !(doc.hasPlayerOwner || doc.flags[MODULE]?.leader !== undefined || doc.actor?.flags.dnd5e?.summon?.origin)) return null;
  const { size } = doc.parent.grid, far = t => { const c = t.object.center; return Math.hypot(c.x - p.x, c.y - p.y) / size; };
  const under = [...doc.parent.tokens].filter(t => t !== doc && t._source.level === doc._source.level && t.object?.visible && living(t) && far(t) < Math.max(t._source.width, doc._source.width) / 2);
  if (!under.length) return null;
  const party = heroes(doc.parent, doc._source.level).map(h => h.doc);
  return under.filter(t => (party.includes(t) || t.actor.type === "character" && t.hasPlayerOwner) && !above(t).includes(doc)).sort((a, b) => far(a) - far(b))[0] ?? null;
}
/** Dropped on `leader`, it follows him from now on, and its user is told. */
export function join(doc, leader) {
  if (leaderOf(doc) === leader) return;
  void follow([doc], leader).then(list => { if (list.length) ui.notifications.info(say("PENTARYN_MOVEMENT.follow.joined", { name: doc.name, leader: leader.name })); }, err => ctx?.log.warn("a link was not made", err));
}
/** Outside a fight a token was moved without its leader: it follows him no more; one whose leader is on another floor only comes after. `along`: who moved with it. */
export function alone(doc, along = []) {
  const leader = fightOn(doc.parent) ? null : leaderOf(doc);
  if (!leader || leader._source.level !== doc._source.level || above(doc).some(d => along.includes(d))) return;
  void follow([doc], null).then(() => ui.notifications.info(say("PENTARYN_MOVEMENT.follow.ended", { name: doc.name, leader: leader.name })), err => ctx?.log.warn("a link was not ended", err));
}

/** Is one token in the other's circle, as they stand (or at these places)? A rider and his horse. */
export function onTop(a, b, p = a._source, q = b._source) {
  const { size } = a.parent.grid, [A, B] = [[a, p], [b, q]].map(([doc, at]) => { const c = doc.getCenterPoint({ x: 0, y: 0 }); return { x: (at.x + c.x) / size, y: (at.y + c.y) / size, width: doc._source.width }; });
  return a._source.level === b._source.level && !clear(A, A, [B], setting("restCircle") / 100, NUDGE);
}

/** Is this selection one token and those who follow it? Then the rest of it, else null. */
export function company(doc, docs = canvas.tokens.controlled.map(t => t.document)) {
  const others = docs.filter(d => d !== doc);
  if (others.length === docs.length || !others.length || fightOn(doc.parent) || !setting("assist")) return null;
  return docs.some(d => docs.every(o => o === d || above(o).includes(d))) ? others : null;
}

/** The button on a token's own controls: with others selected it is about them, else about this one and its player's hero. */
function button(app, element) {
  const doc = app.object?.document;
  if (!doc?.actor || !doc.isOwner || !setting("assist")) return;
  const others = canvas.tokens.controlled.map(t => t.document).filter(d => d !== doc && d.isOwner), hero = heroOf(game.user, doc.parent);
  const [list, leader] = others.length ? [others, doc] : [[doc], leaderOf(doc) ?? (hero === doc ? null : hero)];
  if (!leader) return;
  const on = list.every(d => leaderOf(d) === leader), key = TIPS[on ? "stop" : others.length ? "these" : "me"];
  hudButton(app, element, { css: "pm-follow-hud", active: on, icon: "fa-solid fa-paw", tip: say(key, { leader: leader.name }),
    click: async () => { await follow(list, on ? null : leader); if (!on) await ctx.exposed.bring(leader, { list }); } });
}

/** The page that calls back who follows this one: his player's, else a GM's who has the map open. */
const caller = doc => [...game.users].filter(u => u.active && u.viewedScene === doc.parent.id && doc.testUserPermission(u, "OWNER")).sort((a, b) => a.isGM - b.isGM || (a.id < b.id ? -1 : 1))[0];

export function install(reg, context) {
  ctx = context;
  const patch = () => {
    handle = wrapMethod(MODULE, { target: CONFIG.Token.objectClass.prototype, name: "_canDragLeftStart", label: "Token#_canDragLeftStart (who follows is not dragged along)", marker: "__pentarynMovementLinked", adjustments: "movement-drag-linked" },
      function (wrapped, user, event, options) {
        const held = event?.interactionData?.object;
        return wrapped(user, event, options) && !(options?.notify === false && held && held !== this && company(held.document) && !onTop(this.document, held.document));
      });
  };
  if (ctx.late) patch(); else reg.once("setup", patch, { guard: false, label: "setup: of a leader and his followers only the grabbed one is dragged" });
  reg.on("renderTokenHUD", button, { label: "renderTokenHUD: Follow me / Stop following" });
  // What Foundry moved itself: by the keys, or several dragged at once.
  reg.on("moveToken", (doc, { method, constrainOptions }, options, user) => {
    if (!user.isSelf || !["keyboard", "dragging"].includes(method) || !setting("assist")) return;
    const along = Object.keys(options._movement ?? {}).map(id => doc.parent.tokens.get(id));
    if (method !== "dragging" || !ctx.exposed.droppedOnto?.(doc)) alone(doc, along);
    clearTimeout(steps.get(doc.id));
    steps.set(doc.id, setTimeout(() => { steps.delete(doc.id); void ctx?.exposed.bring(doc, { list: followersOf(doc).filter(d => !along.includes(d)), through: !!constrainOptions?.ignoreWalls }); }, SOON));
  }, { label: "moveToken: who follows comes after" });
  reg.on("deleteCombat", combat => {
    const scene = canvas.scene;
    if (![...combat?.combatants ?? []].some(c => c.sceneId === scene?.id) || fightOn(scene) || !setting("assist")) return;
    for (const doc of scene.tokens) if (!leaderOf(doc) && caller(doc)?.isSelf) void ctx.exposed.bring(doc);
  }, { label: "deleteCombat: who still follows walks back to his leader" });
  ctx.expose({ leaderOf, followersOf, follow });
}
export function uninstall() { handle?.unwrap(); handle = null; for (const t of steps.values()) clearTimeout(t); steps.clear(); ctx = null; }
