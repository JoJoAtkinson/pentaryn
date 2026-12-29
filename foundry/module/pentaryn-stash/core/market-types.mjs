/**
 * pentaryn-stash core — the party market: the shapes every part of it hands to the next, and the few
 * words and sums they share. PURE.
 *
 * Money is whole copper (`cp`) everywhere, shown in gold by `gpText`. An id is a root actor id unless
 * it says uuid. Nothing in the market asks for sight, distance, a scene, having met, or a player being
 * online: no shape here carries any of it.
 *
 * How it hangs together:
 *   documents → party-adapter `partyCut` (PartyCut) + shop-adapter `lotOf` (Lot)
 *   → core/market.mjs `buildMarket` (Market), put together by market-cut.mjs `marketNow`
 *   → the window; and core/deal.mjs `planBuy` / `planUndo` (Deal) → plan-deal.mjs, one batch.
 */

/** The two lists on the Market tab: `buy` is This buy, `wish` everything else wished for. */
export const LISTS = Object.freeze(["wish", "buy"]);

/** What `last.what` of a wish may say. */
export const WISH_ACTS = Object.freeze(["wished", "added", "off", "sorted", "amount"]);

/** Copper to one of each coin. */
export const COIN_CP = Object.freeze({ pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 });

/**
 * @typedef {object} Wish  one wish as it is stored: `flags.pentaryn-stash.wishes.<wish id>` of the wisher's actor
 * @property {"item"|"gold"} kind
 * @property {"wish"|"buy"} list
 * @property {number} rank      order within its list, small first; rankFor
 * @property {{ by: string|null, what: "wished"|"added"|"off"|"sorted"|"amount", at: number }} last  who moved it last; by null: a GM
 * @property {string} [shop]    item: uuid of the shop's actor, as `item.parent.uuid` gives it
 * @property {string} [name]    item: with `type` how its goods are found again. A restock makes new ids, so no id is kept
 * @property {string} [type]    item: dnd5e item type
 * @property {string} [img]     item: shown while the shop does not have it
 * @property {number} [quantity]  item: how many LOTS, 1 or more (a lot is one piece, or the bundle the shop sells for one price)
 * @property {number} [gp]      gold: whole gold pieces, 1 or more
 */

/**
 * @typedef {object} Sell  `flags.pentaryn-stash.sell` of an item: it is in To sell. Counts only while `of` is the
 *   item's own uuid (core/item.mjs `sellOf`): a copy made by a drag or by Duplicate starts unmarked
 * @property {number} rank      the smallest is sold first
 * @property {string|null} by   who marked it; null: a GM
 * @property {number} at        ms
 * @property {string} of        the item's own uuid
 */

/**
 * @typedef {object} Lot  what a shop has of one wish now, at the price the shop window shows
 * @property {"ok"|"out"|"ask"} state  out: no such row, or no whole lot left; ask: "Ask the GM for this one"
 * @property {string|null} item  uuid of the shop's row; null: there is none
 * @property {string} img        "" without a row
 * @property {number} cp         price of ONE lot; 0 unless ok
 * @property {number} lot        pieces in one lot, mostly 1
 * @property {number|null} stock  whole lots left; null: endless
 * @property {number|null} have  pieces in the row, what a buy counts down from; null: endless, the row is not written
 * @property {number} pieceCp    listed worth of one piece (core/worth.mjs pieceCp of the shop's own item)
 */

/**
 * @typedef {object} SellRow  one thing in To sell, in the order it is sold
 * @property {string} uuid
 * @property {string} id        the item's id
 * @property {string} carrier   who carries it
 * @property {string} name  @property {string} img  @property {number} quantity
 * @property {number} cp        worth of ONE piece, before the trade-in cut
 * @property {boolean} counts   is it money now?
 * @property {"IN_USE"|"EMPTY_IT"|"NO_PRICE"|null} why  why not
 * @property {object} data      what the sentence of `why` needs (`name`: the carrier's)
 * @property {string|null} [reason]  that sentence; only on what the API answers (text-adapter.mjs sayMarket)
 * @property {number} rank
 */

/**
 * @typedef {object} WishRow
 * @property {string} id        "<wisher>.<wish id>": the one name of a wish outside its flag, in `lots` and in every request
 * @property {string} wisher
 * @property {"item"|"gold"} kind  @property {"wish"|"buy"} list
 * @property {string|null} shop  @property {string|null} type   as stored; null for gold
 * @property {string} name  @property {string} img   "" for gold: the window words it
 * @property {number} quantity  lots; for gold the gold pieces
 * @property {number} pieces    quantity × lot, what "×20" shows; for gold the gold pieces
 * @property {number} cp        the whole row; 0 while it cannot be had
 * @property {"ok"|"out"|"ask"} state  out also when This buy holds more of these goods than the shop has: the lower rows of them
 * @property {"NOT_IN_SHOP"|"ASK_GM"|null} why
 * @property {object} data      `left`: pieces there are for this row, after the rows above it, when they are not enough ("Only 1 in the shop")
 * @property {string|null} [reason]  the sentence; only on what the API answers
 * @property {number} rank
 * @property {Wish["last"]} last
 * @property {boolean} fits     the money reaches this far: the sum from the top of This buy down to this row, itself counted, is within `power`
 */

/**
 * @typedef {object} Pay  how This buy would be paid
 * @property {boolean} ok       cost > 0 and it is all covered. When not: purses and sold are empty, goldAfter is what there is now
 * @property {number} cost
 * @property {number} short     missing copper, 0 when ok
 * @property {{ uuid: string, was: Record<string, number>, set: Record<string, number> }[]} purses
 *   Party Purses that change, fullest first. was: coins as cut; set: `mint`, every denomination named, so it is written as it stands
 * @property {{ carrier: string, cp: number }|null} newPurse  what is left over when nobody has a Party Purse
 * @property {{ uuid: string, carrier: string, name: string, take: number, cp: number }[]} sold
 *   in the order of To sell. take: whole pieces; cp: their worth before the cut
 * @property {number} goldAfter  copper in all Party Purses afterwards
 */

/**
 * @typedef {object} Market  everything the window shows; core/market.mjs buildMarket
 * @property {string|null} viewer  whose eyes; null: a GM without a character
 * @property {string} list     the list of the Party tab it is about (core/party.mjs)
 * @property {{ id: string, name: string, img: string }[]} party  whose market it is, by name, helpers too. Faces and names for every id here come from this
 * @property {number} power     Buying power: coins + floor(sellSum × (100 − cut) / 100)
 * @property {number} coins     Party gold: copper in all Party Purses
 * @property {number} sellSum   what To sell is worth, before the cut
 * @property {number} cut       percent
 * @property {number} left      power − pay.cost; below 0 when short
 * @property {number|null} own  the viewer's own coins; null without one
 * @property {WishRow[]} buy  @property {WishRow[]} wishes  @property {SellRow[]} sell   each in its order
 * @property {Record<string, number>} share  percent of this buy, plainly rounded, by wisher; only who has something in it that costs something
 * @property {{ id: string, name: string, img: string, pct: number, next: boolean }[]} gear  smallest first; helpers are not in it
 * @property {string|null} afterNext  who is next once this buy is bought; null while This buy is empty
 * @property {Pay} pay
 * @property {string} digest    the same text on every client of the party while a buy would do the same: made of the rows of
 *   This buy and of `pay`, never of what depends on who looks (viewer, own, raise, last)
 * @property {{ total: number, coins: number, shared: number }|null} raise  GM only: power + everybody's own coins + shared things not in To sell
 * @property {{ id: string, by: string|null, at: number, text: string }|null} last  the newest buy, while Undo is offered. buildMarket
 *   leaves it null, market-cut.mjs fills it in. id: of its chat message; text: "Talo bought 3 things and 100 gold"
 */

/**
 * @typedef {object} Deal  a buy or an Undo as plain data. plan-deal.mjs makes one batch of it, in the order of the fields:
 *   what is taken stands before what is given. Every number is absolute; `take` and `add` beside it say by how much it changes, for `leftOf`
 * @property {"buy"|"undo"} kind
 * @property {{ id: string, flag: Receipt|UndoNote }} receipt  the first step: a chat message with that id, which the server
 *   refuses the second time. id: hashId("buy", requestId) or hashId("undo", id of the buy's receipt)
 * @property {{ uuid: string, id: string, wish: Wish|null }[]} wishes  uuid: the wisher's actor; id: the wish's key; null: remove it
 * @property {{ uuid: string, quantity: number, take: number }[]} stock  shop rows, pieces; 0 is written, never deleted; a container is marked not for sale
 * @property {{ uuid: string, quantity: number, take: number }[]} sold   buy: what is sold; undo: the bought things that go. 0: delete
 * @property {{ actor: string, marker: object, source: string }[]} mark  D&D Beyond markers, as an Intent has them (core/move.mjs markRows)
 * @property {{ actor: string, id: string, want: null, freeze: true }[]} freeze  what stays of a D&D Beyond row: the `flags` rows of the same markRows
 * @property {{ uuid: string, set: Record<string, number>, add: number }[]} coins  Party Purses first, then heroes' own; set: the denominations to
 *   write. A D&D Beyond hero's own coins need write-adapter.mjs `coinsHere` beside them
 * @property {{ to: string, id: string, coins: Record<string, number>, flag: object }|null} newPurse  a Party Purse to make (move-data.mjs purseData)
 * @property {{ uuid: string, quantity: number, take: number }[]} back  undo: stacks that get sold pieces back; a buy has none
 * @property {{ to: string, id: string, from: object, quantity: number, cp: number|null, flag: object }[]} items  last: new rows.
 *   to: actor uuid; id: hashId("bought", requestId, WishRow id, piece number) or hashId("back", receipt id, old uuid); from: the item's
 *   data; a bought container is one row of 1 for each piece; cp: the price to write on it, in copper, as pieceCp reads it, null: as
 *   it is; flag: the whole flags.pentaryn-stash. Written by copyData, without Item Piles' flags
 */

/**
 * @typedef {object} Receipt  `flags.pentaryn-stash.buy` of the chat message: all that Undo and Joe need
 * @property {1} v
 * @property {string|null} by   null: a GM  @property {number} at
 * @property {string[]} party   ids: whose market it was  @property {string} list  theirs on the Party tab
 * @property {Record<string, string>} names  every id in it → name
 * @property {{ to: string, uuid: string, name: string, img: string, quantity: number, cp: number }[]} items
 *   bought: uuid of the new row, pieces, what the whole row cost
 * @property {{ to: string, gp: number }[]} gold
 * @property {number} fund      copper the Party Purses changed by together; below 0: less
 * @property {{ carrier: string, uuid: string, name: string, take: number, data: object }[]} sold  data: item.toObject() before it was sold
 * @property {{ uuid: string, take: number }[]} stock  shop rows and pieces taken from them; endless ones are not listed
 * @property {{ uuid: string, id: string, wish: Wish }[]} wishes  as they stood
 * @property {true} [undone]  it has been taken back
 * @property {object} [open]   the Deal without its receipt, while not all of it may be written (an UndoNote has the same)
 */

/** @typedef {{ v: 1, of: string, by: string|null, at: number, party: string[], names: Record<string, string> }} UndoNote  `flags.pentaryn-stash.undo`; of: the receipt's id */

const GOLD = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

/** Copper as gold, without the unit: 201000 → "2,010", 5 → "0.05". */
export const gpText = cp => GOLD.format((Number(cp) || 0) / 100);

/** The "<wisher>.<wish id>" of a stored wish. */
export const wishRef = (wisher, id) => `${wisher}.${id}`;

/** Such a name taken apart: `{ wisher, id }`; null when it is none. */
export function wishParts(ref) {
  const m = /^([A-Za-z0-9]{16})\.([A-Za-z0-9]{16})$/.exec(typeof ref === "string" ? ref : "");
  return m ? { wisher: m[1], id: m[2] } : null;
}

/** The key of a character's wish for these very goods, or null: pressing Wish again takes that one back. */
export function wishFor(wishes, { shop, name, type }) {
  return Object.keys(wishes ?? {}).find(id => {
    const w = wishes[id];
    return w?.kind === "item" && w.shop === shop && w.name === name && w.type === type;
  }) ?? null;
}
