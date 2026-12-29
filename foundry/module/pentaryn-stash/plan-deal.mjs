/**
 * Pentaryn Stash — the party buy and its Undo, on the active GM: a Deal (core/deal.mjs) as one batch, its first step a
 * receipt that can be made only once.
 *
 * moves.mjs calls each alone on the desk. `request.dryRun`: the same answer and nothing written. Nobody has to be
 * online, near, or have met.
 *
 * What came of a batch is never read off this page: of one the server refused, the page takes the steps that would have
 * been right for written (core 14.371, client-backend #handleModifyDocumentBatch). Fewer answers than steps: ask the server.
 */

import { hashId, no, planBuy, planUndo, yes } from "./stash-core.mjs";
import { audience, partyCut } from "./party-adapter.mjs";
import { lastReceipt, receiptAt } from "./market-adapter.mjs";
import { marketNow } from "./market-cut.mjs";
import { acting, doer, memberOf } from "./plan-parts.mjs";
import { halfLine, receiptLine, undoneLine } from "./text-adapter.mjs";
import { dealOperations, docAt, isOnServer, send, whisper } from "./write-adapter.mjs";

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
  if (done.length === steps.length) return wrote(id);
  if (!await isOnServer(id)) {
    if (done.length) desk.stop(`${deal.kind} ${id}: the server refused it and nothing was written`);
    return no("LIST_CHANGED");
  }
  if (done[0]?.[0]?.id !== id) return wrote(id);                        // another tab of the GM did it
  // somebody deleted one of its things within the server's few milliseconds of writing: the steps before it stand
  await whisper(hashId("half", id), { to, content: halfLine() });
  return no("HALF_DONE");
}

/** `{ requestId, digest, actor? }` → `{ ok, receipt }`. @param {object} request @param {import("./plan-market.mjs").By} by */
export async function buy({ requestId, digest, actor, dryRun }, { sender, now }, desk) {
  const id = hashId("buy", requestId);
  if (game.messages.has(id)) return wrote(id);
  const cut = partyCut(), who = acting(cut, actor, sender);
  if (who === undefined) return no("BAD_ARGS", { what: "actor" });
  const { market, lots } = marketNow(cut, who);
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
  if (!receipt || lastReceipt(receipt.flag.party)?.id !== ref) return no("LIST_CHANGED");
  const rows = receipt.flag.stock.map(s => docAt(s.uuid)).filter(Boolean);
  const deal = planUndo({ receipt, cut, shops: Object.fromEntries(rows.map(i => [i.uuid, i.toObject().system.quantity])), by: doer(memberOf(cut, acting(cut, null, sender)), sender), now });
  if (deal.ok === false) return deal;
  return dryRun ? wrote(id) : write(deal, cut, desk);
}
