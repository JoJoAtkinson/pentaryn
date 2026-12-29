/**
 * Pentaryn Stash — UI: the questions of the party market (DialogV2), asked as ask-dialog.mjs asks its own: each resolves
 * to the answer, null (askBuy, askUndo: false) when it is dismissed; `onOpen(show)` once it is drawn. (Party market,
 * slice E; until then only the words are here.)
 */

/** Every word of the three questions. */
export const buyLabels = () => ({
  title: _loc("PENTARYN_STASH.Buy.Title"), sure: _loc("PENTARYN_STASH.Buy.Sure"), yes: _loc("PENTARYN_STASH.Buy.Yes"), no: _loc("PENTARYN_STASH.Buy.No"),
  youBuy: _loc("PENTARYN_STASH.Buy.YouBuy"), youSell: _loc("PENTARYN_STASH.Buy.YouSell"),
  buyRow: (thing, name) => _loc("PENTARYN_STASH.Buy.BuyRow", { thing, name }), sellRow: (thing, gold, name) => _loc("PENTARYN_STASH.Buy.SellRow", { thing, gold, name }),
  goldAfter: gold => _loc("PENTARYN_STASH.Buy.GoldAfter", { gold }),
  undoTitle: _loc("PENTARYN_STASH.Buy.UndoTitle"), undoSure: text => _loc("PENTARYN_STASH.Buy.UndoSure", { text }), undoYes: _loc("PENTARYN_STASH.Buy.UndoYes"), undoNo: _loc("PENTARYN_STASH.Buy.UndoNo"),
  goldTitle: _loc("PENTARYN_STASH.Buy.GoldTitle"), goldHow: _loc("PENTARYN_STASH.Buy.GoldHow"),
});

/** "Are you sure all party members agree?", with what is bought, what is sold and the gold afterwards. @returns {Promise<boolean>} */
export async function askBuy({ market, onOpen }) {
  throw new Error("UNSUPPORTED: askBuy is not built yet");
}

/** Take the last buy back? @param {{ last: import("./core/market-types.mjs").Market["last"], onOpen?: Function }} p @returns {Promise<boolean>} */
export async function askUndo({ last, onOpen }) {
  throw new Error("UNSUPPORTED: askUndo is not built yet");
}

/** How much gold to wish for: whole pieces, 1 or more. @returns {Promise<number|null>} */
export async function askGold({ onOpen }) {
  throw new Error("UNSUPPORTED: askGold is not built yet");
}
