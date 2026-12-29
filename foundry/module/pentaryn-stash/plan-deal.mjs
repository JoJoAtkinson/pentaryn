/**
 * Pentaryn Stash — the party buy and its Undo, on the active GM: a Deal (core/deal.mjs) as one batch the server writes
 * whole or not at all, its first step a receipt that can be made only once. (Party market, slice I; until then each
 * answers UNSUPPORTED.)
 *
 * moves.mjs calls each alone on the desk. `request.dryRun`: the same answer and nothing written. Nobody has to be
 * online, near, or have met.
 */

import { no } from "./stash-core.mjs";

/** `{ requestId, digest, actor? }` → `{ ok, receipt }`. @param {object} _request @param {import("./plan-market.mjs").By} _by */
export async function buy(_request, _by) {
  return no("UNSUPPORTED", { what: "buy" });
}

/** `{ requestId, receipt }` → `{ ok, receipt }`. @param {object} _request @param {import("./plan-market.mjs").By} _by */
export async function undo(_request, _by) {
  return no("UNSUPPORTED", { what: "undo" });
}
