/**
 * Pentaryn Drop Bin — the pure barrel
 * ===================================
 *
 * The module's constants, and every pure rule by name, whichever file holds it: loot-core.mjs,
 * ledger-core.mjs, pile-core.mjs, dead-core.mjs, filter-core.mjs, corpse-core.mjs and the kit's
 * pinned-journal set. Feature files import from here; files that need only loot-core.mjs may import it
 * directly. No Foundry global is touched, so `node test/run.mjs` imports it bare.
 *
 * `MODULE` is defined once, in loot-core.mjs (the legacy suite imports it from there).
 */

import { MODULE, LOOTABLE_TYPES, LOOT_MODES, lootAllState, stashLootGate, showEye, eyePlacement } from "./loot-core.mjs";
import {
  DIR, FILE, DEDUPE_MS, MIRROR_DEBOUNCE_MS, ledgerKB, STASH_OPTION, dedupeKey, duplicateOfTail, appendEntry, isEntryShape, isPlausibleSender, makeEntry, normaliseDeltas, listLast, findEntry,
  briefOf, searchLog, keepsLedger, shouldCaptureDelete, restoreTarget, HANDED_MS, stillThere, pileScene, resolvePile, dropReplacesTail, foldKept, takeMoved, takeGift, rememberTransfer, TRANSFERS_KEPT,
} from "./ledger-core.mjs";
import { LOCK_SOUND, pileDocOf, pileFlags, isPileFlagged, lockedContainer, lockFloatToken, planLockSounds, planEyesNeedView } from "./pile-core.mjs";
import { isDeadActor, needsDeadMark, inAnyCombat, DEADMARK_MS, DEAD_JITTER_MS, deadJitter, dnd5eWritesDowned, autoDownedDeadIds, needsDeadClear } from "./dead-core.mjs";
import { isNoLootItem, NO_LOOT_FILTER, hasNoLootFilter, corpseItemFilters, NATURAL_WEAPON_PATH, DND5E_ITEM_FILTERS, naturalFilterCheck } from "./filter-core.mjs";
import { isOurCorpse, hasNoLoot, isSummoned, EYE_KEY, FADE_ALPHA, footprintHolds, fadeAlpha, needsRedraw } from "./corpse-core.mjs";
import { pinnedEntryIds } from "./lib/pins.mjs";

// Imported, then exported by name (not `export … from`), so the import-graph tools see every file.
export {
  MODULE, LOOTABLE_TYPES, LOOT_MODES, lootAllState, stashLootGate, showEye, eyePlacement,
  DIR, FILE, DEDUPE_MS, MIRROR_DEBOUNCE_MS, ledgerKB, STASH_OPTION, dedupeKey, duplicateOfTail, appendEntry, isEntryShape, isPlausibleSender, makeEntry, normaliseDeltas, listLast, findEntry,
  briefOf, searchLog, keepsLedger, shouldCaptureDelete, restoreTarget, HANDED_MS, stillThere, pileScene, resolvePile, dropReplacesTail, foldKept, takeMoved, takeGift, rememberTransfer, TRANSFERS_KEPT,
  LOCK_SOUND, pileDocOf, pileFlags, isPileFlagged, lockedContainer, lockFloatToken, planLockSounds, planEyesNeedView,
  isDeadActor, needsDeadMark, inAnyCombat, DEADMARK_MS, DEAD_JITTER_MS, deadJitter, dnd5eWritesDowned, autoDownedDeadIds, needsDeadClear,
  isNoLootItem, NO_LOOT_FILTER, hasNoLootFilter, corpseItemFilters, NATURAL_WEAPON_PATH, DND5E_ITEM_FILTERS, naturalFilterCheck,
  isOurCorpse, hasNoLoot, isSummoned, EYE_KEY, FADE_ALPHA, footprintHolds, fadeAlpha, needsRedraw,
};

export const SHORT = "dropbin";
export const NS = "dropbin";
export const VERSION = "0.7.0";                        // === module.json version (a test pins it)
export const CONTRACT = "pentaryn-dropbin/api@1";
export const I18N = "PENTARYN_DROPBIN";
export const CSS = "pd-";
/** Events this module emits: none. */
export const HOOKS = Object.freeze({});

/**
 * Every journal id pinned to a Note on any scene: the kit's null-safe rule (lib/pins.mjs, journal-EXT-9),
 * shared with journal. Re-exported for core.test's tables; itempiles.mjs imports the kit directly. The
 * core → lib edge is a test/graph-allow.json debt.
 */
export { pinnedEntryIds };

/** The active GM user's own client (every tab of that account, W2-D1). */
export const isActiveGMSelf = users => users?.activeGM?.isSelf === true;
