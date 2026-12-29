/**
 * Pentaryn Stash — codes → the sentences players read (lang/en.json). ADAPTER: `_loc` only.
 */

import { GROUPS, GROUP_KEYS, REACH_KEYS, REFUSALS, coinText, gpText } from "./stash-core.mjs";
import { fail } from "./lib/errors.mjs";

/** "Duggar is out of sight." for a REACH code; null for none. */
export function reachText(code, name) {
  return REACH_KEYS[code] ? _loc(REACH_KEYS[code], { name }) : null;
}

/** The sentence of a refusal code, with its data filled in; the code itself when we have none. */
export function refusalText(code, data = {}) {
  if (code === "NOT_ENOUGH" && data.left === 1) return _loc("PENTARYN_STASH.NotEnough.one");
  if (code === "NOT_ENOUGH" && !data.left) return _loc("PENTARYN_STASH.NotEnough.none");
  if (code === "NOT_IN_SHOP" && Number.isFinite(data.left)) return data.left ? _loc("PENTARYN_STASH.OnlyLeft", data) : _loc("PENTARYN_STASH.NoneLeft");
  if (code === "LIST_CHANGED" && data.list) return _loc("PENTARYN_STASH.ListChanged");
  if (code === "NOT_TICKED" && data.gm) return _loc("PENTARYN_STASH.NobodyTicked");
  if (code === "TIMEOUT" && ["buy", "undo"].includes(data.what)) return _loc("PENTARYN_STASH.BuySlow");
  if (code === "CANNOT_UNDO" && data.away) return _loc("PENTARYN_STASH.CannotUndo.away", { name: data.away });
  if (code === "CANNOT_UNDO" && data.item) return _loc("PENTARYN_STASH.CannotUndo.item", data);
  if (code === "CANNOT_UNDO" && data.name) return _loc("PENTARYN_STASH.CannotUndo.gold", data);
  if (code === "CANNOT_UNDO" && data.fund) return _loc("PENTARYN_STASH.CannotUndo.fund");
  if (code === "NOT_STASHABLE" && data.purse) return _loc("PENTARYN_STASH.NotForSale.purse");
  if (code === "NOT_STASHABLE" && data.sell) return _loc("PENTARYN_STASH.NotForSale.thing");
  if (code === "EMPTY_IT" && data.item) return _loc("PENTARYN_STASH.CannotUndo.bag", data);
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

/** A Market with the sentence of every `why` beside it. */
export function sayMarket(market) {
  const say = rows => rows.map(r => ({ ...r, reason: r.why ? refusalText(r.why, r.data) : null }));
  return { ...market, buy: say(market.buy), wishes: say(market.wishes), sell: say(market.sell) };
}

const byOf = note => (note.by === null ? _loc("PENTARYN_STASH.Market.GM") : note.names[note.by] ?? "");

/** "Talo bought 3 things and 100 gold": a Receipt (core/market-types.mjs) in a few words, plain text. */
export function boughtText(receipt) {
  const { length } = receipt.items, gp = receipt.gold.reduce((n, g) => n + g.gp, 0);
  const things = length === 1 ? _loc("PENTARYN_STASH.Deal.One") : length ? _loc("PENTARYN_STASH.Deal.Many", { count: length }) : "";
  const gold = gp ? _loc("PENTARYN_STASH.Deal.Gold", { gold: gpText(gp * 100) }) : "";
  return _loc("PENTARYN_STASH.Deal.Bought", { by: byOf(receipt), what: things && gold ? _loc("PENTARYN_STASH.Deal.Both", { things, gold }) : things || gold });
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

/** The receipt of a party buy: who bought, what each hero got, what was sold. */
export function receiptLine(receipt) {
  const row = (who, what) => `<li><strong>${esc(who)}</strong>: ${what.join(", ")}</li>`;
  const got = new Map();
  // three bags are three rows of the receipt, and one entry here
  for (const [to, rows] of Map.groupBy(receipt.items, i => i.to)) {
    got.set(to, [...Map.groupBy(rows, i => i.name)].map(([name, same]) => amount({ name, quantity: same.reduce((n, i) => n + i.quantity, 0) })));
  }
  for (const g of receipt.gold) got.set(g.to, [...(got.get(g.to) ?? []), _loc("PENTARYN_STASH.Deal.Gold", { gold: gpText(g.gp * 100) })]);
  const sold = receipt.sold.map(s => `${amount({ name: s.name, quantity: s.take })} (${esc(receipt.names[s.carrier] ?? "")})`);
  return card(`<p>${_loc("PENTARYN_STASH.Deal.Line", { by: esc(byOf(receipt)) })}</p><ul>${[...got].map(([id, what]) => row(receipt.names[id] ?? "", what)).join("")}`
    + `${sold.length ? row(_loc("PENTARYN_STASH.Deal.Sold"), sold) : ""}</ul>`);
}

/** An Undo. @param {import("./core/market-types.mjs").UndoNote} note */
export const undoneLine = note => card(`<p>${_loc("PENTARYN_STASH.Deal.Undone", { by: esc(byOf(note)) })}</p>`);

/** To the GM: the hero these were bought for is gone, and `name` has them. */
export const movedLine = (rows, name) => card(`<p>${_loc("PENTARYN_STASH.Deal.Moved", { items: rows.map(r => amount({ name: r.from.name, quantity: r.quantity })).join(", "), name: esc(name) })}</p>`);
