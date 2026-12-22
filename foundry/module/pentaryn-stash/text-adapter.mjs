/**
 * Pentaryn Stash — codes → the sentences players read (lang/en.json). ADAPTER: `_loc` only.
 */

import { GROUPS, GROUP_KEYS, REACH_KEYS, REFUSALS } from "./stash-core.mjs";
import { fail } from "./lib/errors.mjs";

/** "Duggar is out of sight." for a REACH code; null for none. */
export function reachText(code, name) {
  return REACH_KEYS[code] ? _loc(REACH_KEYS[code], { name }) : null;
}

/** The sentence of a refusal code, with its data filled in; the code itself when we have none. */
export function refusalText(code, data = {}) {
  if (code === "OUT_OF_REACH") return reachText(data.reach, data.name) ?? _loc(REFUSALS.OUT_OF_REACH, data);
  return REFUSALS[code] ? _loc(REFUSALS[code], data) : [code, data.what].filter(Boolean).join(": ");
}

/** A core answer as the API's: `no(code, data)` becomes `fail(code, reason, { data })`; the rest as it is. */
export function say(answer) {
  return answer?.ok === false && !("reason" in answer) ? fail(answer.code, refusalText(answer.code, answer.data), { data: answer.data ?? {} }) : answer;
}

/** `{ id: title }` in the fixed order. */
export function groupTitles() {
  return Object.fromEntries(GROUPS.map(id => [id, _loc(GROUP_KEYS[id])]));
}
