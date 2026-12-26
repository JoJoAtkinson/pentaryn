/**
 * Pentaryn Movement — who: which tokens an order calls, by the rules at the table. The heroes pinned to the players (and
 * whoever of dnd5e's primary party has no player), on the giver's map and level, each with those who follow it (link.mjs).
 * A player's hero is the token pinned to him, else that of his character. Here too: is a fight on, who is in one, and who is held to the grid (`loose`, which grid.mjs publishes).
 */
import { MODULE } from "../movement-core.mjs";
import { dead } from "../combat-adapter.mjs";
import { modeOf } from "../core/asking.mjs";
import { setting } from "../settings.mjs";
import { followersOf } from "./link.mjs";

/** Conditions of the 2024 rules under which nobody walks. */
const HELD = ["unconscious", "paralyzed", "petrified", "stunned", "grappled", "restrained"];

/** Sheep, cat or wolf. */
export const modeOfUser = user => modeOf(user?.flags?.[MODULE]?.follow);

const players = doc => [...game.users].filter(u => !u.isGM && doc.testUserPermission(u, "OWNER"));
/** The token of a player's hero on this scene: the pinned one, else his character's. */
export function heroOf(user, scene) {
  if (user.isGM) return null;
  const pinned = game.pentaryn?.pins?.pinnedToken?.(user)?.token;
  return (pinned && [...scene.tokens].find(t => t.uuid === pinned)) || [...scene.tokens].find(t => t.actorId && t.actorId === user.character?.id) || null;
}

/** The dead are in nobody's way, and nobody moves them. */
export { dead };
/** Item Piles' that are things; its merchants are people. */
const THINGS = ["pile", "container", "vault"];
/** Is it somebody the players know of, who stands there? No loot, no eye, no marker or area (an npc without hit points), nobody hidden, disguised (secret) or dead. */
export function living(doc) {
  const { actor } = doc, pile = doc.flags["item-piles"]?.data ?? actor?.flags["item-piles"]?.data;
  return !doc.hidden && doc.disposition !== CONST.TOKEN_DISPOSITIONS.SECRET && (actor?.type === "character" || actor?.type === "npc" && actor.system.attributes?.hp?.max > 0) && !(pile?.enabled && THINGS.includes(pile.type)) && !dead(doc);
}

/** Why this one cannot walk at all, as a key of the notices; null: he can. */
export function heldBy(doc) {
  if (dead(doc)) return "dead";
  if (doc.locked) return "locked";
  return HELD.some(s => doc.actor?.statuses?.has(s)) ? "held" : null;
}

/** The floor an order is about: that of the asker's own hero, else (a GM) the one in view. */
export const floorOf = scene => heroOf(game.user, scene)?._source.level ?? canvas.level?.id ?? scene.initialLevel?.id;
/** Who may be called on this level: [{ doc, user, mode, company }]; `user` null: nobody plays him, and he comes along. (`doc` may be hidden: whoever shows or names it asks first. Who follows him comes.) Of two players with one hero the first counts, and follow.mjs gmButton goes by the same. */
export function heroes(scene, level = floorOf(scene)) {
  const found = new Map(), here = doc => doc && doc._source.level === level && !found.has(doc.id);
  for (const user of game.users) { const doc = heroOf(user, scene); if (here(doc)) found.set(doc.id, { doc, user, mode: modeOfUser(user) }); }
  for (const { actor } of game.actors.party?.system.members ?? []) for (const doc of scene.tokens) if (actor && doc.actorId === actor.id && here(doc) && !players(doc).length) found.set(doc.id, { doc, user: null, mode: "follow" });
  return [...found.values()].map(h => ({ ...h, company: followersOf(h.doc).filter(t => !found.has(t.id)) }));
}

/** The tokens in this encounter, on whatever map they stand. */
export const fightersOf = combat => [...combat.combatants].map(c => game.scenes.get(c.sceneId)?.tokens.get(c.tokenId)).filter(Boolean);
/** Is there a fight on this scene? For walking and dragging; ghost has its own rule, and means to (movement-core.mjs combatSceneIds). */
export const fightOn = scene => [...game.combats].find(c => c.started && [...c.combatants].some(b => b.sceneId === scene.id)) ?? null;
/** Is this token in an encounter, begun or not? */
export const fighting = doc => [...game.combats].some(c => fightersOf(c).includes(doc));
/** Is a new token here off the grid? The help is on, and the map has squares. */
export const unheld = scene => !!setting("assist") && scene.grid.isSquare;
/** Are these tokens off the grid? The help is on, the map has squares, no fight is on there and none of them is in an encounter. */
export const loose = (scene, docs) => unheld(scene) && !fightOn(scene) && !docs.some(fighting);
