/**
 * Pentaryn Movement — who lies on top on this screen, drawn and clicked: one's own tokens above the rest, the dead below; and the ghost's fade.
 *
 * GLUE for ghost.mjs, which installs it.
 */

import * as core from "./movement-core.mjs";
import { GHOST_ALPHA, MODULE } from "./movement-core.mjs";
import { dead } from "./combat-adapter.mjs";
import { context, ghostFor, log } from "./ghost-effect.mjs";
import { defineAccessor } from "./lib/patch.mjs";

function ownedRankOf(token) {
  return core.ownedRank({ isGM: game.user.isGM, enabled: context().ownedOnTop, isOwner: !!token?.document?.isOwner });
}

/** Draw a token's rank and fade anew. */
export function relift(token) {
  try { token?.renderFlags?.set?.({ refreshState: true }); } catch (err) { log?.debug?.("rank: refresh", err); }
  if (canvas?.tokens?.objects) canvas.tokens.objects.sortDirty = true;
}

/** An actor's tokens on the viewed scene (its ownership or our flag changed, or it died or came back: 0.11). */
export function reRank(actor) {
  let tokens = [];
  try { tokens = actor?.getActiveTokens?.() ?? []; } catch (err) { log?.debug?.("rank: active tokens", err); }
  for (const t of tokens) relift(t);
}

/** Is this the body of a dead creature? */
export const isDeadToken = token => dead(token?.document);

/** This client's rank for a token: a dead creature's under everything, an owned one above the rest. */
const rankOf = token => (isDeadToken(token) ? core.CORPSE_RANK : ownedRankOf(token));

/* -------------------------------------------- */
/*  Owned on top + ghost look (client only)     */
/* -------------------------------------------- */

/** The token layer's interaction order, with owned tokens lifted (what takes the click). */
function sortTokenObjects() {
  const children = this.children;
  for (let i = 0; i < children.length; i++) children[i]._lastSortedIndex = i;
  const key = new Map(children.map(c => [c, {
    elevation: c.document?.elevation ?? 0, rank: rankOf(c), sort: c.document?.sort ?? 0,
    zIndex: c.zIndex ?? 0, index: c._lastSortedIndex
  }]));
  children.sort((a, b) => core.compareTokens(key.get(a), key.get(b)));
  this.sortDirty = false;
}
sortTokenObjects.__pentarynMovement = true;

/**
 * The sort is an instance property on the layer's objects container (a new container per canvas
 * draw), recorded through the kit so describe().patches lists it. Only the live container keeps
 * the record: a new draw drops the previous one, so the patch list stays one entry long. A sort
 * someone else put over ours is replaced, as it always was.
 */
let sortPatch = null; // { objects, handle }
export function installLayerSort(layer = canvas?.tokens) {
  const objects = layer?.objects;
  if (!objects) return;
  if (sortPatch && (sortPatch.objects !== objects || !objects.sortChildren?.__pentarynMovement)) {
    sortPatch.handle.unwrap();
    sortPatch = null;
  }
  if (!objects.sortChildren?.__pentarynMovement) {
    const handle = defineAccessor(MODULE, objects, "sortChildren",
      { value: sortTokenObjects, writable: true, enumerable: true },
      { marker: "__pentarynMovement", adjustments: "movement-layer-sort-owned", label: "TokenLayer.objects#sortChildren" });
    sortPatch = { objects, handle };
  }
  objects.sortDirty = true;
}

/** After core's refresh: lift the mesh, and fade it while ghosting. */
export function onRefreshToken(token, flags) {
  const mesh = token?.mesh;
  if (!mesh || token._destroyed) return;
  mesh.sort = core.meshSort(token.document?.sort, rankOf(token));
  if ((flags?.refreshState || flags?.refreshMesh) && ghostFor(token)) {
    mesh.alpha = token.alpha * (token.document?.alpha ?? 1) * GHOST_ALPHA;
  }
}

/** Re-run core's state refresh on every token, then our hook applies on top. */
export function refreshTokens() {
  if (!canvas?.ready || !canvas.tokens) return;
  canvas.tokens.setAllRenderFlags({ refreshState: true, refreshMesh: true });
  if (canvas.tokens.objects) canvas.tokens.objects.sortDirty = true;
}

/** Undo the layer sort. */
export function dropLayerSort() {
  sortPatch?.handle?.unwrap();
  sortPatch = null;
}
