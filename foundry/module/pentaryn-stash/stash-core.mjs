/**
 * Pentaryn Stash — PURE core: constants, the HOOKS table, and (from core/) the rules.
 *
 * No Foundry global at runtime, so every rule runs in node on plain fixtures. Glue files import
 * from here; nothing here imports glue. One topic per file in core/, this file is their barrel.
 */

export const MODULE = "pentaryn-stash";
export const SHORT = "stash";
export const NS = "stash";
export const VERSION = "0.4.0";                       // === module.json version (core.test pins it)
export const CONTRACT = "pentaryn-stash/api@1";   // bump the major on a published-shape change
export const I18N = "PENTARYN_STASH";
export const CSS = "pst-";
export const FLAG_SCOPE = MODULE;

/** Events this module emits. */
export const HOOKS = Object.freeze({
  changed: Object.freeze({ name: "pentaryn-stash.changed", pre: false, args: "({ kinds: (\"items\"|\"load\"|\"reach\"|\"party\"|\"combat\"|\"history\"|\"market\")[] })" }),
});

export { REACH, connected, placeProblem, reachOf, sightPoints } from "./core/reach.mjs";
export { metList, metToWrite, newPairs } from "./core/met.mjs";
export { gmList, listOf, listToJoin, metWith, party, partyOf, peopleFor } from "./core/party.mjs";
export { rayPasses, wallSegment, wallSegmentsOf } from "./core/sight.mjs";
export { hashId, isRequestId, newItemId, requestAge, seededRandom } from "./core/ids.mjs";
export {
  COINS_PER_LB, FLAG_KEYS, PHYSICAL, byId, chainOf, coinCount, coinsOf, contentsOf, inUse, isPurse, isShared, isStashable, itemOf,
  knownByMap, knownTo, rawFlag, sellOf, sharedBagOf, stashFlag, totalWeight,
} from "./core/item.mjs";
export { GROUPS, MOVE_GROUPS, groupFromName, groupOf, kindCounts, kindOf } from "./core/groups.mjs";
export { KIND_CAP, LIGHT_WEIGHT, draw, drawWeight, shareTheLoad } from "./core/split.mjs";
export {
  LOAD_WARN, isNew, loadOf, loadStrip, rowsFor, sinceOf, tellBar, withKnowers,
} from "./core/known.mjs";
export { GROUP_KEYS, KIT_REFUSALS, REACH_KEYS, REFUSALS, no, yes } from "./core/refusals.mjs";
export {
  LOOT_MODES, checkClaim, checkGroup, checkLoot, checkPurse, checkShare, checkTell, checkUnshare, mayUsePurse, shareRefusal,
} from "./core/claim.mjs";
export { canMerge, flagFor, markRows, planMove } from "./core/move.mjs";
export { COIN_CP, LISTS, WISH_ACTS, gpText, wishFor, wishParts, wishRef } from "./core/market-types.mjs";
export { gearCp, pieceCp } from "./core/worth.mjs";
export { cpOf, mint, planPay } from "./core/pay.mjs";
export { buildMarket, rankFor, ranksIn } from "./core/market.mjs";
export { leftOf, passOn, planBuy, planUndo } from "./core/deal.mjs";
export { decideIntent } from "./core/decide.mjs";
export { FREEZE, MOVE_OPTION, coinData, copyData, purseData, stackData } from "./core/move-data.mjs";
export { goesWhenEmpty, isEmptied, isNear, sharesAfter, squaresApart } from "./core/pile.mjs";
export {
  flagApplied, flagRecord, goesBefore, isGiving, isMove, lastTaker, lootedFrom, receiversOf, stillToDo, withoutReceivers,
} from "./core/settle.mjs";
export { inventoryIds, markerBack, markerFor, markerList, matchesMarker, planMarkers, syncCopies } from "./core/markers.mjs";
export { HISTORY_KINDS, HISTORY_MAX, addHistory, historyFor } from "./core/history.mjs";
export { buildView, compareRows, searchRows } from "./core/view.mjs";
export {
  DENOMS, HISTORY_ITEMS, coinText, eyeText, fmtWeight, historyModel, innerState, listModel, listNames, loadModel, purseState,
  rowState, stripOrder, tellText,
} from "./core/panel.mjs";
