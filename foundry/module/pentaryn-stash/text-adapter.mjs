/**
 * Pentaryn Stash — codes → the sentences players read (lang/en.json). ADAPTER: `_loc` only.
 */

import { GROUPS, GROUP_KEYS, REACH_KEYS, REFUSALS, coinText } from "./stash-core.mjs";
import { fail } from "./lib/errors.mjs";

/** "Duggar is out of sight." for a REACH code; null for none. */
export function reachText(code, name) {
  return REACH_KEYS[code] ? _loc(REACH_KEYS[code], { name }) : null;
}

/** The sentence of a refusal code, with its data filled in; the code itself when we have none. */
export function refusalText(code, data = {}) {
  if (code === "NOT_ENOUGH" && data.left === 1) return _loc("PENTARYN_STASH.NotEnough.one");
  if (code === "NOT_ENOUGH" && !data.left) return _loc("PENTARYN_STASH.NotEnough.none");
  if (data.unseen) return _loc("PENTARYN_STASH.Unseen");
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

/* ── chat lines: whispered, HTML, every name escaped ───────────────────── */

/** Every line sits in this box: on a card that holds it, styles/stash.css hides the long list of who it was whispered to. */
const card = html => `<div class="pentaryn-stash pst-chat">${html}</div>`;

const esc = text => foundry.utils.escapeHTML(String(text));
const amount = ({ name, quantity }) => (quantity > 1 ? _loc("PENTARYN_STASH.Chat.amount", { quantity, name: esc(name) }) : esc(name));
const overLine = ({ name, over }) => (over > 0 ? `<p><strong>${_loc("PENTARYN_STASH.Chat.over", { name: esc(name), over })}</strong></p>` : "");

/** A claim: who took what from whom (`byGM`: the GM moved it), and whether it is too much for them. */
export function claimLine({ name, quantity, from, to, over }, { byGM = false } = {}) {
  return card(`<p>${_loc(byGM ? "PENTARYN_STASH.Chat.claimGM" : "PENTARYN_STASH.Chat.claim", { to: esc(to.name), item: amount({ name, quantity }), from: esc(from.name) })}</p>${overLine({ name: to.name, over })}`);
}

const LOOT_TITLES = Object.freeze({ share: "PENTARYN_STASH.Chat.share", carry: "PENTARYN_STASH.Chat.carry", keep: "PENTARYN_STASH.Chat.keep" });

/** A loot button: one row for each who got something, then what stayed, then who carries too much. */
export function lootLine({ mode, name, pile, got, left }) {
  const row = (who, items, coins) => `<li><strong>${esc(who)}</strong>: ${[...items.map(amount), coinText(coins)].filter(Boolean).join(", ")}</li>`;
  return card(`<p>${_loc(LOOT_TITLES[mode], { name: esc(name), pile: esc(pile) })}</p><ul>${got.map(g => row(g.name, g.items, g.coins)).join("")}`
    + `${left.length ? row(_loc("PENTARYN_STASH.Chat.left"), left, {}) : ""}</ul>${got.map(overLine).join("")}`);
}

/** To the GM: somebody left the party with shared things on them. */
export function leftLine({ name, items }) {
  return card(`<p>${_loc("PENTARYN_STASH.Chat.unpinned", { name: esc(name), count: items.length })}</p><ul>${items.map(i => `<li>${amount(i)}</li>`).join("")}</ul>`);
}
