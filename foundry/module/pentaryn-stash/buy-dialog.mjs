/**
 * Pentaryn Stash — UI: the questions of the party market (DialogV2), asked as ask-dialog.mjs asks its own: each resolves
 * to the answer, null (askBuy, askUndo: false) when it is dismissed; `onOpen(show)` once it is drawn.
 */

import { gpText } from "./stash-core.mjs";
import { ask, esc, sure } from "./dialog-adapter.mjs";

/** Every word of the three questions. */
export const buyLabels = () => ({
  title: _loc("PENTARYN_STASH.Buy.Title"), sure: _loc("PENTARYN_STASH.Buy.Sure"), yes: _loc("PENTARYN_STASH.Buy.Yes"), no: _loc("PENTARYN_STASH.Buy.No"),
  youBuy: _loc("PENTARYN_STASH.Buy.YouBuy"), youSell: cut => (cut ? _loc("PENTARYN_STASH.Buy.YouSellCut", { cut }) : _loc("PENTARYN_STASH.Buy.YouSell")),
  buyRow: (thing, name) => _loc("PENTARYN_STASH.Buy.BuyRow", { thing, name }), sellRow: (thing, gold, name) => _loc("PENTARYN_STASH.Buy.SellRow", { thing, gold, name }),
  goldAfter: gold => _loc("PENTARYN_STASH.Buy.GoldAfter", { gold }),
  undoTitle: _loc("PENTARYN_STASH.Buy.UndoTitle"), undoSure: text => _loc("PENTARYN_STASH.Buy.UndoSure", { text }), undoYes: _loc("PENTARYN_STASH.Buy.UndoYes"), undoNo: _loc("PENTARYN_STASH.Buy.UndoNo"),
  goldTitle: _loc("PENTARYN_STASH.Buy.GoldTitle"), goldHow: _loc("PENTARYN_STASH.Buy.GoldHow"),
});

const thing = (name, count) => (count > 1 ? `${name} ${_loc("PENTARYN_STASH.Market.Quantity", { quantity: count })}` : name);
const list = (title, rows) => (rows.length ? `<h3>${esc(title)}</h3><ul>${rows.map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : "");

/** "Are you sure all party members agree?", with what is bought, what is sold and the gold afterwards. @returns {Promise<boolean>} */
export async function askBuy({ market, onOpen }) {
  const l = buyLabels(), nameOf = id => market.party.find(m => m.id === id)?.name ?? "";
  const what = r => (r.kind === "gold" ? _loc("PENTARYN_STASH.Market.Gold", { gold: gpText(r.cp) }) : thing(r.name, r.pieces));
  return sure({ title: l.title, yes: l.yes, no: l.no, onOpen, content: `<div class="pst-deal">${list(l.youBuy, market.buy.filter(r => r.state === "ok").map(r => l.buyRow(what(r), nameOf(r.wisher))))}
    ${list(l.youSell(market.cut), market.pay.sold.map(s => l.sellRow(thing(s.name, s.take), gpText(s.cp), nameOf(s.carrier))))}</div>
    <p>${esc(l.goldAfter(gpText(market.pay.goldAfter)))}</p><p class="pst-sure">${esc(l.sure)}</p>` });
}

/** Take the last buy back? @param {{ last: import("./core/market-types.mjs").Market["last"], onOpen?: Function }} p @returns {Promise<boolean>} */
export async function askUndo({ last, onOpen }) {
  const l = buyLabels();
  return sure({ title: l.undoTitle, yes: l.undoYes, no: l.undoNo, onOpen, content: `<p>${esc(l.undoSure(last.text))}</p>` });
}

/** How much gold to wish for: whole pieces, 1 or more; `now`: how much it is so far. @returns {Promise<number|null>} */
export async function askGold({ now = "", onOpen }) {
  const l = buyLabels();
  const out = await ask({ title: l.goldTitle, onOpen, value: form => Number(form.elements.n.value),
    content: `<label class="pst-field"><span>${esc(l.goldHow)}</span><input type="number" name="n" min="1" step="1" value="${esc(now)}" required autofocus></label>` });
  return Number.isInteger(out) && out >= 1 ? out : null;
}
