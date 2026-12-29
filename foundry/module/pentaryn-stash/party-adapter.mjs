/**
 * Pentaryn Stash — Foundry documents → the plain data core/ works on. ADAPTER.
 *
 * The only file that reads dnd5e's transform flags and asks pentaryn-pins' API. Read elsewhere:
 * ddb-importer's flags (core/item.mjs; write-adapter.mjs, which writes its freeze), pentaryn-pins' User
 * flag (notices.mjs, watch.mjs) and its setting's key (watch.mjs). Nothing here needs `canvas` or
 * `token.object`: the GM applying a move is usually the headless bot, on another scene or none.
 */

import { MODULE, PHYSICAL, coinsOf, itemOf, markerList, metList } from "./stash-core.mjs";
import { readFlag } from "./lib/flags.mjs";
import { apiOf } from "./lib/publish.mjs";
import { resolveRef } from "./lib/resolve.mjs";
import { rootActorId } from "./lib/root-actor.mjs";

const PINS = "pentaryn-pins";

/** An actor's root id: a wild-shaped or polymorphed form answers with the real character's. */
export function rootIdOf(actor) {
  if (!actor) return null;
  return rootActorId({ actorId: actor.id, actorOriginal: readFlag(actor, "dnd5e", "originalActor"),
    previousIds: readFlag(actor, "dnd5e", "previousActorIds") });
}

/** One Item as an ItemCut. `sig` (needed only to plan a move) reads the item's source data. */
export function cutOf(item, { sig = false } = {}) {
  return itemOf(sig ? item.toObject() : item, { sig, unnamed: _loc("PENTARYN_STASH.Unnamed") });
}

/** Everything an actor carries that could be handed over, bag contents included. */
export function itemCuts(actor, opts) {
  return [...(actor?.items ?? [])].filter(i => PHYSICAL.includes(i.type)).map(i => cutOf(i, opts));
}

/** Names of D&D Beyond characters whose live sync is on: the freeze does not stop it pushing (plan 4). */
export function dynamicSyncOn() {
  return [...(game.actors ?? [])].filter(a => readFlag(a, "ddbimporter", "activeUpdate") === true).map(a => a.name);
}

/** Whose token this is: the real character's while it is wild-shaped. Never `token.actor`, which builds one. */
export function rootOfToken(token) {
  const actor = game.actors.get(token.actorId);
  return rootActorId({ actorId: token.actorId, tokenOriginal: readFlag(token, "dnd5e", "originalActor"),
    actorOriginal: readFlag(actor, "dnd5e", "originalActor"), previousIds: readFlag(actor, "dnd5e", "previousActorIds") });
}

/** A level the scene still has, else the one core draws such a token on. */
function levelOf(scene, level) {
  if (typeof scene.levels?.has !== "function" || scene.levels.has(level)) return level ?? null;
  return scene.initialLevel?.id ?? null;
}

/**
 * Where a token stands, in pixels. From its source: on a client that draws the scene, `x` and `y` run
 * behind while the token walks.
 */
export function tokenCut(token) {
  const scene = token.parent;
  const { x, y, width, height, level } = { ...token, ...token._source };
  const size = token.getSize?.({ width, height }) ?? { width: width * (scene.grid?.size ?? 100), height: height * (scene.grid?.size ?? 100) };
  return { sceneId: scene.id, level: levelOf(scene, level), x, y, w: size.width, h: size.height };
}

/** The sender's or anybody's character by uuid, id or exact name; a form answers with the real one. null: no such actor. */
export function actorIdOf(ref) {
  try {
    return rootIdOf(resolveRef(ref, "actor", { base: true }));
  } catch {
    return null;
  }
}

/**
 * The character `id` that loot asked for by `ref` lands on. null for an unlinked token's own actor: on the world
 * actor, every such token would have it. A wild-shaped form is its real character all the same.
 */
export function looterOf(ref, id) {
  const actor = resolveRef(ref, "actor", { required: false });
  return actor?.isToken === true && rootIdOf(actor) === actor.id ? null : game.actors.get(id) ?? null;
}

/** `{ actor: root id, id }` of an item on a character, also when it is gone by now; null for anything else. */
export function itemAt(ref) {
  const uuid = typeof ref === "string" ? ref : ref?.uuid;
  const m = /(?:^|\.)Actor\.([A-Za-z0-9]{16})\.Item\.([A-Za-z0-9]{16})$/.exec(uuid ?? "");
  return m ? { actor: rootIdOf(game.actors.get(m[1])) ?? m[1], id: m[2] } : null;
}

/** A character ddb-importer brought in. */
export const isDdb = actor => readFlag(actor, "ddbimporter") !== undefined;

/** Root ids this character has met. */
const metOf = actor => metList(readFlag(actor, MODULE, "met"));

/** An actor as a MemberCut (core/claim.mjs), whoever it is; the party's own fields left empty. */
export function actorCut(actor) {
  const { value, max } = actor.system.attributes?.encumbrance ?? {}, tick = readFlag(actor, MODULE, "party");
  return {
    id: actor.id, uuid: actor.uuid, name: actor.name, img: actor.img ?? "",
    users: [], owners: [...game.users].filter(u => actor.testUserPermission(u, "OWNER")).map(u => u.id),
    online: false, inCombat: false, ddb: isDdb(actor), tokens: [],
    load: { carried: Number(value) || 0, limit: Number.isFinite(max) ? max : null },
    coins: coinsOf(actor.system.currency), items: itemCuts(actor),
    markers: markerList(readFlag(actor, MODULE, "markers")), met: metOf(actor),
    list: tick?.list ?? null, tick: tick ? { by: tick.by ?? null, at: tick.at ?? null, was: tick.was ?? null } : null, wishes: { ...readFlag(actor, MODULE, "wishes") },
  };
}

/** Who is in a fight that has started: token uuids, and the root id of a combatant without a token. A copy of a hero is not the hero. */
function fighters() {
  const out = new Set();
  for (const combat of game.combats ?? []) {
    if (!combat.started) continue;
    for (const c of combat.combatants) out.add(c.token ? c.token.uuid : rootIdOf(game.actors.get(c.actorId)));
  }
  return out;
}

const isOwningPlayer = (user, actor) => !!user && !user.isGM && actor?.testUserPermission(user, "OWNER") === true;

/**
 * Every character pinned to a player, with their users and token documents; null when pinning is off or absent. A
 * player may write their own User flags, the pin among them: only the pin of somebody who owns the character counts.
 */
function pinnedMembers() {
  const pins = apiOf(PINS);
  if (pins?.settings?.().pinning !== true) return null;
  const members = new Map();
  for (const { user, actor, tokens } of pins.pins()) {
    const player = game.users.get(user.id), doc = game.actors.get(actor?.id);
    if (!isOwningPlayer(player, doc)) continue;
    const m = members.get(doc.id) ?? { doc, users: [], online: false, tokens: tokens.map(t => game.scenes.get(t.scene)?.tokens.get(t.id)).filter(Boolean) };
    m.users.push(player.id);
    // (A helper pinned to a login nobody uses is there with whichever player has him in hand.)
    m.online ||= player.active === true || [...game.users].some(u => u.active && isOwningPlayer(u, doc));
    members.set(doc.id, m);
  }
  return [...members.values()];
}

const scenesOf = members => Object.fromEntries(members.flatMap(m => m.tokens.map(t => [t.parent.id, t.parent])));

/**
 * The party now (core/claim.mjs PartyCut), by name, so every client and every GM tab has the same order.
 * Pinning off or absent: nobody.
 */
export function partyCut() {
  const pinned = pinnedMembers();
  if (!pinned) return { enabled: false, members: [], scenes: {} };
  const fighting = fighters();
  const members = pinned.map(({ doc, users, online, tokens }) => ({ ...actorCut(doc), users, online,
    inCombat: fighting.has(doc.id) || tokens.some(t => fighting.has(t.uuid)), tokens: tokens.map(tokenCut) }));
  return { enabled: true, scenes: scenesOf(pinned), members: members.sort((a, b) => a.name.localeCompare(b.name, "en") || (a.id < b.id ? -1 : 1)) };
}

/** The scene this client looks at; null when it draws none. */
export const viewedScene = () => globalThis.canvas?.scene?.id ?? null;

/** The hero whose token a GM has selected, as a root actor id; null: none. */
export const selectedHero = cut => (globalThis.canvas?.tokens?.controlled ?? []).map(t => rootOfToken(t.document)).find(id => cut.members.some(m => m.id === id)) ?? null;

/** Root ids of who is on dnd5e's own party sheet, the one marked as the world's. */
export const sheetParty = () => [...(game.actors.party?.system?.members ?? [])].map(m => m.actor?.id).filter(Boolean);

/** Only where every pinned character stands and who has met whom: what core/met.mjs needs, without reading a single item. */
export function placesCut() {
  const pinned = pinnedMembers() ?? [];
  return { scenes: scenesOf(pinned), members: pinned.map(({ doc, online, tokens }) => ({ id: doc.id, online, met: metOf(doc), tokens: tokens.map(tokenCut) })) };
}

/**
 * Does this very actor carry for the party now: pinning on, pinned to a player who owns it, and no wild-shaped
 * form (its own things are the beast's)? Cheaper than partyCut, for a sheet.
 */
export function isMember(actor) {
  return rootIdOf(actor) === actor.id && (pinnedMembers() ?? []).some(m => m.doc.id === actor.id);
}

/**
 * Root ids of every character pinned to a player; null without pentaryn-pins. On purpose looser than the
 * party, without the ownership test and with pinning off too: only a pin taken away counts as leaving.
 */
export function pinnedIds() {
  const pins = apiOf(PINS);
  if (typeof pins?.pins !== "function") return null;
  return new Set(pins.pins().filter(p => p.actor && game.users.get(p.user.id)?.isGM !== true).map(p => p.actor.id));
}

/**
 * Does this change concern the party? `(kind, doc) => boolean` for one look at the pins: a token, actor, item
 * or effect of a pinned character (their form's too), a wall on a map one of them stands on. A goblin's hit points,
 * a guard walking by and a chest's contents do not. Looser than the party on purpose, as pinnedIds: a change
 * to somebody who has just lost their owner or whose pinning went off is still noticed.
 */
export function partyFilter() {
  const pins = apiOf(PINS)?.pins?.() ?? [];
  const ids = new Set(pins.map(p => p.actor?.id)), scenes = new Set(pins.flatMap(p => p.tokens.map(t => t.scene)));
  const about = {
    Item: doc => ids.has(rootIdOf(doc.parent)),
    Actor: doc => ids.has(rootIdOf(doc)),
    Effect: ({ parent }) => ids.has(rootIdOf(parent?.documentName === "Item" ? parent.parent : parent)),
    Token: doc => ids.has(rootOfToken(doc)),
    Wall: doc => scenes.has(doc.parent?.id),
  };
  return (type, doc) => about[type](doc);
}

/** An actor's items ready to plan a move with (`sig`): what is given, and what it may be joined to. */
export const signedItems = id => itemCuts(game.actors.get(id), { sig: true });

/** The users playing these characters, and every GM: who a chat line about them is whispered to. */
export function audience(cut, ids) {
  const players = cut.members.filter(m => ids.includes(m.id)).flatMap(m => m.users);
  return [...new Set([...players, ...[...game.users].filter(u => u.isGM).map(u => u.id)])];
}
