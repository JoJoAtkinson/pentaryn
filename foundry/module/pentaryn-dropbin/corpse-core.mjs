/**
 * Pentaryn Drop Bin — a corpse of ours: its flags, its fade and its eye
 * =====================================================================
 *
 * Which token is our corpse, which may never become one, and the geometry and alpha of what is drawn
 * on it (loot-core.mjs places the eye). Pure: no Foundry global. Import it through dropbin-core.mjs.
 */

import { MODULE } from "./loot-core.mjs";

/** One of our corpses: a token this module turned into a pile (never revert one we didn't make). */
export const isOurCorpse = doc => !!doc.flags?.[MODULE]?.corpse;

/** Opted out of looting: `noLoot` on the token or on its actor. */
export const hasNoLoot = tokenDoc => !!(tokenDoc.flags?.[MODULE]?.noLoot || tokenDoc.actor?.flags?.[MODULE]?.noLoot);

/**
 * A dnd5e summon (E3): any actor dnd5e's summoning stamped (`flags.dnd5e.summon`, written by the
 * summon activity; pentaryn-creatures stamps `.origin` on its linked copies). Never a corpse: riders removes
 * one held by a concentration when it falls (its setting on), any other stays, not lootable, for the GM.
 */
export const isSummoned = actor => {
  const stamp = actor?.flags?.dnd5e?.summon;
  return !!stamp && typeof stamp === "object";
};

/* ------------------------------------------------ the fade under the living (0.4.0, plan §3.3.6) */

/** The Token property that holds a corpse's drawn loot eye (corpse-eye-overlay.mjs paints it, fade.mjs fades it). */
export const EYE_KEY = "pdLootEye";

/** The alpha of a body's Dead overlay (its effects) and loot eye while a living token stands on it. */
export const FADE_ALPHA = 0.2;

/** Whether a body's footprint `{x, y, w, h}` holds the point; edges: left/top in, right/bottom out. */
export const footprintHolds = (r, px, py) => !!r && px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h;

/** The alpha for a body's overlay and eye: faded while anything living stands on it. */
export const fadeAlpha = faded => (faded ? FADE_ALPHA : 1);

/** The corpse eye's disc is redrawn only when its size changed. */
export const needsRedraw = (prev, size) => prev !== size;
