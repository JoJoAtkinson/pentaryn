/**
 * The corpse's loot eye (UI role: imports core and adapters, never a feature)
 * ===========================================================================
 *
 * The eye texture, whether a token wants the eye, and painting it, on each client for itself.
 * corpses.mjs registers the hooks that call it; fade.mjs fades the sprite it adds (EYE_KEY).
 */

import { MODULE, showEye, eyePlacement, needsRedraw, isOurCorpse as ourCorpse, EYE_KEY, fadeAlpha } from "./dropbin-core.mjs";
import { api as itemPilesApi, isValidItemPile, isItemPileEmpty } from "./piles.mjs";
import { tokensOf } from "./corpse-actor-adapter.mjs";

const EYE = "modules/pentaryn-dropbin/assets/icon-eye.webp";     // the module's own asset, never one world's (dropbin-EXT-8)

/* -------------------------------------------- */
/*  The lootable eye: drawn, not a document      */
/* -------------------------------------------- */

/**
 * Foundry draws only one overlay per token (Token#_drawEffects keeps the last), so Dead and the
 * eye could not both be full size as effects. Dead keeps the overlay; the eye is a sprite each
 * client adds to the corpse's Token object (above its effect icons), shown while the body is
 * still a pile we made and still holds something. Emptied or revived, it hides on every client
 * by itself: there is no document to clean up. It lives on the Token, so it hides with the token
 * (vision, fog, GM-hidden) and goes away when the token is destroyed.
 */
// `failed` remembers a load that came back empty or rejected: no reload (and no warning) per paint
// until canvasReady clears it (dropbin-R8).
const eyeState = { tex: null, loading: null, failed: false };

function eyeTexture() {
  const tx = eyeState.tex;
  if (tx && !tx.destroyed && tx.baseTexture && !tx.baseTexture.destroyed) return tx;
  eyeState.tex = null;
  if (!eyeState.loading && !eyeState.failed) {
    const load = foundry.canvas?.loadTexture ?? globalThis.loadTexture;
    eyeState.loading = Promise.resolve(load?.(EYE))
      .then(tex => { eyeState.tex = tex ?? null; if (!tex) console.warn(`${MODULE} | eye texture missing: ${EYE}`); })
      .catch(err => console.warn(`${MODULE} | eye texture`, err))
      .finally(() => { eyeState.loading = null; eyeState.failed = !eyeState.tex; if (eyeState.tex) paintAllEyes(); });
  }
  return null;
}

/** canvasReady: forget a failed eye-texture load, then repaint (which tries the load once more). */
export function onCanvasReady() {
  eyeState.failed = false;
  paintAllEyes();
}

function wantsEye(doc) {
  try {
    if (!ourCorpse(doc) || doc.isSecret) return false;
    if (!itemPilesApi()) return false;
    const pile = isValidItemPile(doc);
    return showEye({ corpse: true, pile, empty: pile ? isItemPileEmpty(doc) : true });
  } catch (err) {
    console.warn(`${MODULE} | eye check failed for ${doc?.name}`, err);
    return false;
  }
}

/**
 * Paint (or hide) the eye. The document-change paths (drawToken, updateToken, the actor/item hooks,
 * canvasReady, the public API) re-ask wantsEye and cache the answer on the Token as `_pdWantsEye`;
 * refreshToken passes `cached` and reuses it, so a frame of animation makes no Item Piles query
 * (dropbin-perf-1). A token refreshed before any recompute asks once.
 */
export function paintEye(token, { cached = false } = {}) {
  try {
    const doc = token?.document;
    if (!doc || token.destroyed) return;
    let eye = token[EYE_KEY];
    if (eye && (eye.destroyed || eye.parent !== token)) eye = token[EYE_KEY] = null;
    if (!cached || typeof token._pdWantsEye !== "boolean") token._pdWantsEye = wantsEye(doc);
    if (!token._pdWantsEye) { if (eye) eye.visible = false; return; }
    const tex = eyeTexture();
    if (!tex) return; // paints when it loads
    if (!eye) {
      eye = new PIXI.Container();
      eye.eventMode = "none";
      eye.addChild(new PIXI.Graphics(), new PIXI.Sprite(tex));
      eye.children[1].anchor.set(0.5, 0.5);
      token[EYE_KEY] = token.addChild(eye);
    }
    const { width, height } = doc.getSize();
    const p = eyePlacement(width, height);
    const [disc, sprite] = eye.children;
    // hot: refreshToken repaints every frame a token animates; the disc is redrawn only when its size
    // changed (items-journal-30). Position, sprite size, zIndex and visibility are set every time.
    if (needsRedraw(eye._pdSize, p.size)) {
      disc.clear().beginFill(0x000000, 0.55).drawCircle(0, 0, p.size * 0.55).endFill();
      eye._pdSize = p.size;
    }
    sprite.width = sprite.height = p.size;
    eye.position.set(p.x, p.y);
    eye.zIndex = (token.effects?.zIndex ?? 0) + 1;
    eye.alpha = fadeAlpha(token._pdFaded === true);   // fade.mjs: a living token stands on the body
    eye.visible = true;
  } catch (err) {
    console.warn(`${MODULE} | eye paint failed`, err);
  }
}

export function paintAllEyes() {
  for (const token of canvas?.tokens?.placeables ?? []) paintEye(token);
}

export function paintEyesOf(actor) {
  if (!actor || !canvas?.ready) return;
  for (const doc of tokensOf(actor)) if (doc.parent === canvas.scene) paintEye(doc.object);
}
