/**
 * Pentaryn Stash — the lists of the party market, on the active GM: a wish made, moved, changed or dropped, a thing put
 * in To sell or kept. (Party market, slice B; until then each answers UNSUPPORTED.)
 *
 * moves.mjs calls each alone on the desk. One edit writes one key with an absolute value; `request.dryRun`: the same
 * answer and nothing written. A request may come twice (two tabs of the GM): a wish whose id is there already is not
 * made again. No reach, sight, met or online condition, and none on who asks.
 *
 * @typedef {{ sender: { id: string, name: string, isGM: boolean }, now: number, asked: number }} By
 */

import { no } from "./stash-core.mjs";

/** `{ requestId, item | gold, quantity?, actor? }` → `{ ok, wish: WishRow id }`. @param {object} _request @param {By} _by */
export async function wishAdd(_request, _by) {
  return no("UNSUPPORTED", { what: "wish.add" });
}

/** `{ requestId, wish, quantity?, gold?, list?, before? }` → `{ ok, wish }`; quantity or gold 0 removes it. @param {object} _request @param {By} _by */
export async function wishSet(_request, _by) {
  return no("UNSUPPORTED", { what: "wish.set" });
}

/** `{ requestId, item, on?, before? }` → `{ ok, item, on }`. @param {object} _request @param {By} _by */
export async function sellSet(_request, _by) {
  return no("UNSUPPORTED", { what: "sell.set" });
}
