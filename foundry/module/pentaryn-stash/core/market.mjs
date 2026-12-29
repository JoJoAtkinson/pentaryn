/**
 * pentaryn-stash core — the party market as the window shows it: who is in it, the lists, the money line, Share and
 * the Gear value bars. PURE. (Party market, slice A; until then every call throws.)
 */

/**
 * Whose market it is: every pinned hero, but test heroes and real ones never mix. No sight, no distance, nobody has
 * to be online.
 * @param {import("./claim.mjs").PartyCut} cut
 * @param {string|null} viewer  the ones marked like this one; null (a GM without a character): the real ones
 * @returns {import("./claim.mjs").MemberCut[]}
 */
export function party(cut, viewer) {
  throw new Error("UNSUPPORTED: party is not built yet");
}

/**
 * @param {object} p
 * @param {import("./claim.mjs").PartyCut} p.cut
 * @param {string|null} p.viewer
 * @param {Record<string, import("./market-types.mjs").Lot>} p.lots  by WishRow id, for every item wish of the cut
 * @param {number} p.tradeInCut   percent
 * @param {string[]} p.helpers    names, in small letters: no bar, never next
 * @param {boolean} p.gm          tell `raise`
 * @returns {import("./market-types.mjs").Market}
 */
export function buildMarket({ cut, viewer, lots, tradeInCut, helpers, gm }) {
  throw new Error("UNSUPPORTED: buildMarket is not built yet");
}

/**
 * A rank between two neighbours, so that moving a row writes only that row.
 * @param {{ id: string, rank: number }[]} rows  the list in its order, without the row that moves
 * @param {string|null} before  the id it goes in front of; null, or one that is not there: the end
 * @returns {number}
 */
export function rankFor(rows, before) {
  throw new Error("UNSUPPORTED: rankFor is not built yet");
}
