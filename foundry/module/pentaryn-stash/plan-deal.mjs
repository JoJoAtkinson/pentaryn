/**
 * Pentaryn Stash — the party buy and its Undo, on the active GM: a Deal (core/deal.mjs) as one batch, its first step a
 * receipt that can be made only once.
 *
 * moves.mjs calls each alone on the desk. `request.dryRun`: the same answer and nothing written. Nobody has to be
 * online, near, or have met.
 *
 * What came of a batch is never read off this page: of one the server refused, the page takes the steps that would have
 * been right for written (core 14.371, client-backend #handleModifyDocumentBatch). Fewer answers than steps: ask the server,
 * and load the page again. Nothing prevents a half-written buy; its receipt stays open and `settleDeals` finishes it.
 */

import { hashId, leftOf, listOf, no, planBuy, planUndo, yes } from "./stash-core.mjs";
import { audience, partyCut, pinnedIds } from "./party-adapter.mjs";
import { lastReceipt, openDeals, receiptAt } from "./market-adapter.mjs";
import { marketNow } from "./market-cut.mjs";
import { acting, doer, memberOf } from "./plan-parts.mjs";
import { movedLine, receiptLine, undoneLine } from "./text-adapter.mjs";
import { closeDeal, dealOperations, docAt, isOnServer, seenBy, send, whisper } from "./write-adapter.mjs";

const wrote = receipt => yes({ receipt });

/** Send a Deal at once, on the world it was planned from, and make sure of what came of it. */
async function write(deal, cut, desk) {
  const { id, flag } = deal.receipt, to = audience(cut, flag.party);
  const steps = dealOperations(deal, { whisper: to, content: deal.kind === "buy" ? receiptLine(flag) : undoneLine(flag) });
  let done = [];
  try {
    done = await send(steps, id, { noHook: true });
  } catch (err) {
    desk.log.warn(`${deal.kind} ${id}: not sent, or no answer`, err);     // something of it is gone on this page already
  }
  if (done.length === steps.length) {
    await settleDeals(desk);
    return wrote(id);
  }
  // loaded again, this page sees what the server has, and settles by that
  if (done[0]?.[0]?.id === id) desk.stop(`${deal.kind} ${id}: the server did not take all of it`);
  return await isOnServer(id) ? wrote(id) : no("LIST_CHANGED");
}

/**
 * Finish every buy and Undo whose receipt is still open: do what its tags say is missing, take away copies too many, and
 * close it. It goes by the receipt, not by who is ticked now. Run twice it changes nothing; closed, a receipt is never
 * looked at again. The desk runs it before everything it does. One that fails stays open for the next time.
 * @param {{ log: object, stop: (why: string) => void }} desk
 */
export async function settleDeals({ log, stop }) {
  for (const deal of openDeals()) {
    const { id, flag } = deal.receipt;
    try {
      const left = leftOf(deal, seenBy([...new Set([...pinnedIds() ?? [], ...flag.party])]));
      if (left) {
        const steps = dealOperations(left, null), done = await send(steps, id, { noHook: true });
        if (done.length < steps.length) return stop(`${deal.kind} ${id}: the server did not take all that was left`);
        const moved = left.items.filter(row => !deal.items.some(i => i.id === row.id && i.to === row.to));
        if (moved.length) await whisper(hashId("moved", id), { to: audience({ members: [] }, []), content: movedLine(moved, docAt(moved[0].to).name) });
        log.info(`${deal.kind}: finished what was left of it`, { ids: [id] });
      }
      await closeDeal(deal);
    } catch (err) {
      log.warn(`${deal.kind} ${id}: not finished yet`, err);
    }
  }
}

/** `{ requestId, digest, actor?, list? }` → `{ ok, receipt }`; list: the market a GM without a character looks at. @param {object} request @param {import("./plan-market.mjs").By} by */
export async function buy({ requestId, digest, actor, list, dryRun }, { sender, now }, desk) {
  const id = hashId("buy", requestId);
  if (game.messages.has(id)) return wrote(id);
  const cut = partyCut(), who = acting(cut, actor, sender);
  if (who === undefined) return no("BAD_ARGS", { what: "actor" });
  const { market, lots } = marketNow(cut, who, { list: list ?? listOf(cut, who) });
  if (market.digest !== digest || !market.pay.cost) return no("LIST_CHANGED");
  if (!market.pay.ok) return no("SHORT");
  const deal = planBuy({ market, lots, cut, rawOf: uuid => docAt(uuid).toObject(), requestId, by: doer(memberOf(cut, who), sender), now });
  return dryRun ? wrote(id) : write(deal, cut, desk);
}

/** `{ requestId, receipt }` → `{ ok, receipt }`: the message that says so. @param {object} request @param {import("./plan-market.mjs").By} by */
export async function undo({ receipt: ref, dryRun }, { sender, now }, desk) {
  const id = hashId("undo", ref);
  if (game.messages.has(id)) return wrote(id);
  const cut = partyCut(), receipt = receiptAt(ref);
  if (!receipt || receipt.flag.open || lastReceipt(receipt.flag.list)?.id !== ref) return no("LIST_CHANGED");
  const rows = receipt.flag.stock.map(s => docAt(s.uuid)).filter(Boolean);
  const deal = planUndo({ receipt, cut, shops: Object.fromEntries(rows.map(i => [i.uuid, i.toObject().system.quantity])), by: doer(memberOf(cut, acting(cut, null, sender)), sender), now });
  if (deal.ok === false) return deal;
  return dryRun ? wrote(id) : write(deal, cut, desk);
}
