/**
 * Pentaryn Stash — a pile as plain data for the character who looks at it: found from whatever names
 * it, read through pile-adapter.mjs, and measured from the looter's token. Reads only.
 */

import { PHYSICAL, goesWhenEmpty, isNear } from "./stash-core.mjs";
import { emptyPilesGo } from "./settings.mjs";
import { cutOf, rootOfToken, tokenCut } from "./party-adapter.mjs";
import { readPile } from "./pile-adapter.mjs";
import { docAt } from "./write-adapter.mjs";

/** The token and actor behind a pile reference; a world actor answers with its first linked token, on a scene
 *  where the looter stands if there is one. */
function pileDocs(ref, rootId) {
  let doc = null;
  try {
    doc = typeof ref === "string" ? docAt(ref) : ref?.document ?? ref ?? null;
  } catch {
    return {};                                                 // a uuid into a compendium
  }
  if (doc?.documentName === "Token") return { token: doc, actor: doc.actor };
  if (doc?.documentName !== "Actor") return {};
  if (doc.token) return { token: doc.token, actor: doc };
  const scenes = [...game.scenes].filter(s => [...s.tokens].some(t => t.actorId === doc.id && t.actorLink));
  const scene = scenes.find(s => [...s.tokens].some(t => rootOfToken(t) === rootId)) ?? scenes[0];
  return { token: scene ? [...scene.tokens].find(t => t.actorId === doc.id && t.actorLink) : null, actor: doc };
}

/**
 * A pile as core/claim.mjs PileCut, for the character `rootId`; null when it is not a pile, or is that very
 * character: nobody loots himself. Also
 * `actor` and `token` (uuids), `hidden`, and `goes`: it deletes itself when it is empty,
 * and nothing is in it that may not be taken.
 */
export function pileCut(ref, rootId, { sig = false } = {}) {
  const { token, actor } = pileDocs(ref, rootId);
  const pile = readPile(actor);
  if (!pile || actor.uuid === `Actor.${rootId}`) return null;
  const { items, distance, deletes, keeps, ...state } = pile;
  const looters = token && rootId ? [...token.parent.tokens].filter(t => rootOfToken(t) === rootId).map(tokenCut) : [];
  return { ...state, uuid: (token ?? actor).uuid, name: token?.name ?? actor.name, actor: actor.uuid, token: token?.uuid ?? null, hidden: token?.hidden === true,
    near: !!token && isNear(tokenCut(token), looters, { distance, size: token.parent.grid?.size }),
    goes: goesWhenEmpty(deletes, emptyPilesGo()) && !keeps, items: items.map(i => cutOf(i, { sig })).filter(i => PHYSICAL.includes(i.type)) };
}
