/**
 * Pure rules for the Loot all button and the corpse eye. No Foundry, no PIXI, no DOM:
 * `node test/run.mjs` exercises every branch.
 */

export const MODULE = "pentaryn-dropbin";

/** Pile types whose loot window is the plain Item Piles inventory (merchants and vaults are not). */
export const LOOTABLE_TYPES = new Set(["pile", "container"]);

/**
 * What the Loot all button should do for one open loot window.
 *
 *   pileData       Item Piles flag data for the pile (getActorFlagData, defaults merged)
 *   empty          the pile has nothing left Item Piles would show
 *   hasRecipient   a character of this user's to receive the loot was found
 *   isGM           the viewing user is a GM
 *   nativeTakeAll  Item Piles' own Take All button is already in the footer
 *
 * A closed lid hides nothing: anybody in reach opens it with a double-click, and Item Piles clears the flag
 * on a token only while a GM has its scene on the canvas.
 *
 * Returns { show, disabled, reason } where reason is a lang key suffix or "".
 */
export function lootAllState({ pileData, empty = false, hasRecipient = false, isGM = false, nativeTakeAll = false } = {}) {
  const hide = { show: false, disabled: true, reason: "" };
  if (!pileData?.enabled || !LOOTABLE_TYPES.has(pileData.type)) return hide;
  if (nativeTakeAll) return hide;                    // never two buttons that do the same thing
  if (pileData.type === "container" && pileData.locked) return hide;
  if (!hasRecipient) {
    // A GM with no character of their own has nobody to loot into: keep the footer clean.
    // A player without one sees the button greyed with the reason, so the fix is discoverable.
    return isGM ? hide : { show: true, disabled: true, reason: "noCharacter" };
  }
  if (empty) return { show: true, disabled: true, reason: "empty" };
  return { show: true, disabled: false, reason: "" };
}

/** The party stash's loot modes, in button order: Share the load, I'll carry it, Keep it. */
export const LOOT_MODES = Object.freeze(["share", "carry", "keep"]);

/**
 * Whether the party stash's three buttons stand in one open loot window (0.5.0, pentaryn-stash active).
 * Same rules as lootAllState, with three differences: "empty" is left to the stash's own answer; a player
 * looking at a chest that is locked under their eyes keeps the buttons, grey with the stash's reason, so
 * that Item Piles' own Take never stands in for them (a GM's go away); and Item Piles' own Take All does
 * not hide them, because the class they put on the window hides Take All.
 *
 * Returns { show, reason }: reason "noCharacter" greys all three without asking the stash.
 */
export function stashLootGate({ pileData, hasRecipient = false, isGM = false } = {}) {
  const hide = { show: false, reason: "" };
  if (!pileData?.enabled || !LOOTABLE_TYPES.has(pileData.type)) return hide;
  if (isGM && (!hasRecipient || (pileData.type === "container" && pileData.locked))) return hide;
  return { show: true, reason: hasRecipient ? "" : "noCharacter" };
}

/**
 * Whether a corpse token shows the "lootable" eye. All three must hold: it is a corpse we made,
 * Item Piles still treats it as a pile, and it still holds something. The caller leaves out secret tokens.
 */
export function showEye({ corpse = false, pile = false, empty = true } = {}) {
  return !!(corpse && pile && !empty);
}

/**
 * Where the eye sits on a token of `width` x `height` pixels (token-local coordinates, anchor
 * at the sprite's centre). The Dead skull is core's overlay: 60% of the short side, centred. The
 * eye is a 40% badge in the top-right corner, so both read at a glance and the eye sits on top.
 */
export function eyePlacement(width, height) {
  const w = Number(width) > 0 ? Number(width) : 0;
  const h = Number(height) > 0 ? Number(height) : 0;
  const size = Math.round(Math.min(w, h) * 0.4);
  return { size, x: w - size / 2, y: size / 2 };
}
