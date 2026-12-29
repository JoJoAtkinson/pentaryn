/**
 * Pentaryn Stash — the API manifest: THE CONTRACT. PURE DATA: node imports it without a Foundry
 * stub, describe() reports it, and buildApi() refuses to load when it and api.mjs drift apart.
 *
 * Who else relies on it: pentaryn-dropbin uses canLoot and loot, for its shops market, canWish, wish.add, wish.set,
 * sell.set and open, and its ledger skips a delete
 * whose options carry `pentarynStash`; pentaryn-importer uses markers.plan, and deletes the copies it
 * names and, in a sync's own run, the marker keys. It also reads `flags.pentaryn-stash.coinsHere`.
 *
 * Every relayed write runs on the active GM, takes `dryRun` (the same answer with `dryRun: true`), and carries `requestId` and `at` (game.time.serverTime),
 * filled in on the asking client: the same requestId gives the same answer and moves nothing twice.
 * Refusals: `{ ok: false, code, reason, data }`, reason ready to show (core/refusals.mjs lists the codes).
 */

import { CONTRACT, MODULE, NS, VERSION } from "./stash-core.mjs";

const ACTOR = "actor?: Actor|uuid|id|exact name (default: the caller's own pinned character)";
const RELAY = "requestId?: string, at?: number, dryRun?: boolean";
const FAIL = "{ ok: false, code, reason, data }";
const ITEM_FLAG = "flags.pentaryn-stash (Item)";
const FREEZE = "flags.ddbimporter.ignoreItemImport (Item)";
const HISTORY = "setting pentaryn-stash.history";
const INTENT = "flags.pentaryn-stash.intents (the GM's User)";
const CHAT = "a whispered ChatMessage";
const WISHES = "flags.pentaryn-stash.wishes (Actor)";
const COMMON = "PINNING_OFF, NOT_PINNED, NOT_OWNER, BAD_ARGS, NO_GM, TIMEOUT, CONFLICT, INTERNAL";

/** A write any player may ask for: relayed to the active GM, who checks everything again. */
const write = (path, type, returns, sideEffects, doc) => ({
  path, params: [{ name: "opts", type }], returns: `Promise<${returns} | ${FAIL}>`,
  gm: false, writes: true, query: true, relay: true, dryRun: true, since: "0.1.0", sideEffects, doc,
});

const read = (path, params, returns, throws, doc) => ({ path, params, returns, gm: false, writes: false, since: "0.1.0", throws, doc });
/** A row of the party market. None of them asks for sight, distance, a scene, having met, or a player online. */
const market = row => ({ ...row, since: "0.4.0" });
const MARKET_COMMON = "NOT_PINNED, BAD_ARGS, NO_GM, TIMEOUT, CONFLICT, INTERNAL";
const PARTY = "list: only for a GM without an actor, whose party to look at (a list of the Party tab). Left out: that of the selected token's hero, else the one looked at last, else the first with somebody logged in (core/party.mjs gmList)";
const LIST = "list?: string";
const OPTS = (type, doc) => [{ name: "opts", type, optional: true, ...(doc ? { doc } : {}) }];

export const MANIFEST = Object.freeze({
  module: MODULE,
  namespace: NS,
  version: VERSION,
  contract: CONTRACT,
  flagScope: MODULE,
  rows: [
    /* ── reads ─────────────────────────────────────────────────────────── */
    read("view", OPTS(`{ ${ACTOR}, ${LIST} }`, PARTY),
      "{ code, message, viewer, list: string | null, people: [{ id, name, img, on, other, by, at }], self, inCombat, groups: [{ id, title, count }], rows: Row[], "
      + "carriers: [{ id, name, img, inReach, reach, reachText, load: Load, rows: number }], load: Load, bar: { count, who: [{ id, name }] } }",
      ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      "Everything the window shows, in its fixed order: group, then name; reach never moves a row. "
      + "code/message: PINNING_OFF, NOT_PINNED or NOT_TICKED (rows empty), else null. viewer: root actor id, null for a GM without a character; self: why the viewer itself has no reach "
      + "(a REACH code) or null. "
      + "Row = { uuid, id, name, img, code (two characters of an unidentified find), group, guessed (Move to… would help), quantity, weight (lb, whole stack with contents), "
      + "carrier: { id, name, img }, mine, inReach, reach, reachText, inUse, claim: { ok, code, reason?, over? } (over: lb past the limit if taken whole), "
      + "isNew, since, knownTo: ids, unknownTo: ids in reach who do not know it (the crossed-out eye), purse: { coins, ok (the viewer may put in and take out) } | null, container, "
      + "contents: [{ uuid, id, name, img, code, group, quantity, weight, parent, inUse, isNew, claim: as the row's }] }. "
      + "carriers: everybody in the party. list: the party it is about, null: none. people: the Party tab: whom the viewer has met, everybody in the party and who was unticked from it (not ticked oneself: only oneself; a GM without a character: everybody pinned); "
      + "on: ticked; other: in another party; by, at: the name of who changed the tick last (null: a GM) and when. "
      + "Load = { carried, limit, pct, state: ok|warn|over|none, over } in pounds; the top-level load is the party's, people in reach only. "
      + "bar: how many of these somebody in reach does not know, and who."),
    read("reach", OPTS(`{ ${ACTOR} }`), "{ from, code, inReach: ids, out: { [id]: code }, via: { [id]: id }, names: { [id]: name } }",
      ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS", "NOT_PINNED"],
      "Who is connected to a character by line of sight, and why the rest are not: NOT_PINNED, OFFLINE, NO_TOKEN, MANY_TOKENS, OTHER_MAP, OTHER_LEVEL, NO_SIGHT."),
    read("item", [{ name: "ref", kind: "item", type: "Item|uuid", doc: "an item on a character (Actor.<id>.Item.<id>)" }],
      "{ uuid, name, stashable, shared, inherited, mine, canShare: { ok, code, reason? }, canUnshare: { ok, code, reason? }, group, guessed, isNew, since, knownBy: ids, purse, frozen, selling }",
      ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      "One item's stash state from its own flags, cheap enough for a sheet row: shared (itself or by a bag it is in: inherited), and whether Share / Make private would be offered. "
      + "canShare and canUnshare judge the item alone, not who asks or whether its carrier is in the party. selling: it is in To sell."),
    read("canLoot", OPTS(`{ pile: Token|Actor|uuid, ${ACTOR}, items?: ids|null (null: the whole pile) }`),
      `{ share: { ok, code, reason? }, carry: { ok, code, reason? }, keep: { ok, code, reason? }, inReach: ids }`,
      ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      "The loot window's three buttons (share: Share the load; carry: I'll carry it; keep: Keep it) with the reason each is grey, by the same checks loot() runs; with items, for those things alone."),
    read("history", OPTS(`{ ${ACTOR}, limit?: number, ${LIST} }`, `limit: at most this many, default 200. ${PARTY}`),
      "[{ id, at, kind: shared|taken|looted|private|used|gone|told|fund, by, from, to: ids, items: [{ name, quantity }], coins, knownBy: ids }]",
      ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      "The History tab, newest first: only events about things the reader knew at the time, under the names players see. A GM without an actor reads all that concerns the party. by null: a GM did it. "
      + "fund: from set, coins put in; to set, coins taken out. used: used up; gone: off its carrier's sheet in some other way, and not by a move."),
    market(read("market", OPTS(`{ ${ACTOR}, ${LIST} }`, PARTY), "Market (core/market-types.mjs), each row that says why with its reason",
      ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS", "PINNING_OFF", "NOT_PINNED", "NOT_TICKED"],
      "The party market as the window shows it: buying power, This buy, Wishes, To sell, the bars and how the buy would be paid. Money in copper. The same for everybody in the party but `viewer` and `own`; "
      + "`raise` for a GM only.")),
    market(read("canWish", OPTS(`{ item: Item|uuid, ${ACTOR} }`), "{ ok, code, reason?, wish: WishRow id | null }",
      ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      "For the Wish button on a shop's row. wish: the actor's own wish for these goods, on either list; pressing again removes it (wish.set, quantity 0). Codes: NOT_IN_SHOP (not a shop's item), ASK_GM (no button, the reason instead), PINNING_OFF, NOT_PINNED, NOT_TICKED. Sold out is ok: a wish waits.")),
    read("inspect", [{ name: "ref", kind: "actor", type: "Actor|Token|uuid|id|exact name", doc: "never a substring" },
      { name: "opts", type: "{ sceneId?, base?, as? }", optional: true }],
      "{ actor, root, shared: [{ id, name, group, since, purse, knownBy: ids }], markers: [{ id, name, type }] | null, frozen: number }",
      ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      "Read-only stash state of one actor from its flags, plain JSON, depth ≤ 4. opts.as = a user ref answers with that user's view: only items a character of theirs carries or "
      + "knows, and markers (D&D Beyond items that left) only for an owner. shared lists the items that carry the flag themselves: a shared bag stands for what is in it."),
    read("markers.plan", [{ name: "ref", kind: "actor", type: "Actor|uuid|id|exact name" },
      { name: "opts", type: "{ ddbCharacter?: object, inventory?: string[] }", optional: true,
        doc: "only inside the sync's own hook: the ddbCharacter it hands over, or the ids it lists. Without either nothing is cleared as gone" }],
      "{ remove: [{ item: id, marker: ddbId, name }], clear: [{ marker: ddbId, why: gone|back }] }",
      ["NOT_FOUND", "AMBIGUOUS", "BAD_ARGS"],
      "For pentaryn-importer's correction pass: the copies a D&D Beyond sync put back of items that were given away, of a stack given in part once the rest is used up (delete them, with the option { pentarynStash: true }), and the "
      + "markers to drop (delete flags.pentaryn-stash.markers.<ddbId>, only in the sync's own run). Never names a frozen item. Run it after every sync and on every other correction run."),
    read("selftest", [], "{ ok, checks: [{ label, ok, detail }] }", undefined,
      "Live smoke checks after a sync: published, hooks, pentaryn-pins there, Item Piles readable, no move left half done, pentaryn-importer's D&D Beyond corrections on when somebody in the party needs them, D&D Beyond live sync off on every character."),

    /* ── the window ────────────────────────────────────────────────────── */
    { path: "open", params: OPTS(`{ ${ACTOR}, tab?: stash|sell|market|party|history, toggle?: boolean }`, "toggle: close it when it is open (the key does)"),
      returns: `Promise<{ ok: true, open: boolean } | ${FAIL}>`, gm: false, writes: false, since: "0.1.0",
      doc: "Open the party stash on this client." },

    /* ── writes, relayed to the active GM ──────────────────────────────── */
    write("share", `{ items: Item|uuid | (Item|uuid)[], ${RELAY} }`,
      "{ ok: true, shared: uuids, unchanged: uuids, refused: [{ item: uuid, code, reason }], knownBy: [{ id, name }] }",
      [ITEM_FLAG, FREEZE, HISTORY],
      `Share with party: everyone in reach of the carrier learns of it. ok when at least one is shared now. Refusals: TAKE_IT_OFF (equipped or attuned, itself or something in the bag), SYNC_COPY (a copy D&D Beyond put back of a thing given away, still to be removed), NOT_STASHABLE, NOT_CARRIER, ${COMMON}.`),
    write("unshare", `{ items: Item|uuid | (Item|uuid)[], ${RELAY} }`,
      "{ ok: true, private: uuids, unchanged: uuids, refused: [{ item: uuid, code, reason }] }",
      [ITEM_FLAG, HISTORY],
      `Make private: the carrier (or a GM) only. Clears who knows it, on a bag's contents too; the date and the freeze stay. Refusals: IN_SHARED_BAG (take it out of the bag first), NOT_CARRIER, ${COMMON}.`),
    write("tell", `{ ${ACTOR}, ${RELAY} }`, "{ ok: true, count, who: [{ id, name }] }",
      ["flags.pentaryn-stash.knownBy (Item)", HISTORY],
      `Tell them: everyone in reach learns of every item the actor knows. count 0 when they knew already. Refusals: ${COMMON}.`),
    write("claim", `{ item: Item|uuid, ${ACTOR}, quantity?: number (default: the whole stack), ${RELAY} }`,
      "{ ok: true, item: uuid of it now, name, quantity, from: { id, name }, to: { id, name }, over: number }",
      [ITEM_FLAG, FREEZE, "Item created on the receiver, reduced or deleted on the carrier", "flags.pentaryn-stash.markers (Actor)", INTENT, HISTORY, CHAT],
      "I'll carry it: move a shared item, or part of a stack, to the actor; it stays shared. over: pounds past their limit (allowed, warned). A GM may name any party member as actor "
      + "(dragging a row onto a carrier) and is not held by reach, combat or in use. "
      + `Refusals: ALREADY_TAKEN (data.name: who), NOT_SHARED, ALREADY_YOURS, IN_USE, IN_COMBAT, OUT_OF_REACH (data.reach), NOT_ENOUGH (data.left), WHOLE_BAG, NOT_STASHABLE, SYNC_COPY (as share, or such a copy of it lies on the actor; for a GM too), ${COMMON}.`),
    write("loot", `{ pile: Token|Actor|uuid, mode: share|carry|keep, ${ACTOR}, items?: ids|null (null: everything, coins too), ${RELAY} }`,
      "{ ok: true, mode, got: [{ id, name, items: [{ name, quantity }], coins, over }], left: [{ name, quantity }], emptied: boolean }",
      [ITEM_FLAG, FREEZE, "Item created on the receivers, reduced or deleted on the pile", "system.currency (Actor, Party Purse)", "Item Piles share data; an emptied pile that deletes itself", INTENT, HISTORY, CHAT],
      "A loot button. share: Share the load (coins in the actor's Party Purse, heavy to the most room, light leaning to its kind; left names what fits nobody). carry: all to the actor, shared, coins in "
      + "their Party Purse. keep: all to the actor, private, coins in their own purse; tells only the GM; works for any character of the caller's. "
      + `Refusals: NOT_A_PILE, PILE_LOCKED, PILE_FAR, NOT_LOOTABLE, ALREADY_LOOTED (one named item is not in the pile any more), EMPTY, both with data.unseen when the GM's client knows of nobody who took it (it may be behind), IN_COMBAT (share only: the looter or anybody it would go to), SYNC_COPY (on somebody it would go to lies a copy of it that D&D Beyond put back; for a GM too), ${COMMON}.`),
    write("setGroup", `{ item: Item|uuid, group: potions|arms|magic|gear|treasure|null (null: back to the guess), ${ACTOR}, ${RELAY} }`,
      "{ ok: true, item: uuid, group }", ["flags.pentaryn-stash.group (Item)"],
      `Move to…: the group an item shows in, for everyone. Anyone who knows the item may; a GM without a character passes the carrier as actor. Refusals: BAD_GROUP, NOT_SHARED, ${COMMON}.`),
    write("purse.put", `{ coins: { gp: 5 }, purse?: Item|uuid (default: the actor's own, made when missing), ${ACTOR}, ${RELAY} }`,
      "{ ok: true, purse: uuid, coins: what is in it now }",
      ["system.currency (Actor, Party Purse)", "Item created on the actor (a Party Purse, when they have none)", ITEM_FLAG, FREEZE, INTENT, HISTORY],
      `Put coins from the actor's purse into the party fund. Refusals: NO_COINS, NO_PURSE, IN_COMBAT, OUT_OF_REACH, ${COMMON}.`),
    write("purse.take", `{ coins: { gp: 5 }, purse?: Item|uuid (default: the actor's own), ${ACTOR}, ${RELAY} }`,
      "{ ok: true, purse: uuid, coins: what is in it now }",
      ["system.currency (Actor, Party Purse)", INTENT, HISTORY],
      `Take coins out of the party fund into the actor's purse. Refusals: NO_COINS, NO_PURSE, IN_COMBAT, OUT_OF_REACH, ${COMMON}.`),

    /* ── the party market, relayed to the active GM ────────────────────── */
    market(write("wish.add", `{ item: Item|uuid (a shop's) | gold: number (whole gp), quantity?: number (lots, default 1), ${ACTOR}, ${RELAY} }`, "{ ok: true, wish: WishRow id }",
      [WISHES], `Wish for a shop's goods, or for gold; it goes to the end of Wishes. Goods wished for already: that wish, unchanged. Refusals: NOT_TICKED, NOT_IN_SHOP, ASK_GM, ${MARKET_COMMON}.`)),
    market(write("wish.set", `{ wish: WishRow id, quantity?: number, gold?: number, list?: wish|buy, before?: WishRow id|null (null: the end), ${RELAY} }`, "{ ok: true, wish: WishRow id }",
      [WISHES], `Change a wish: how many, which list, its place. quantity or gold 0 removes it. A list without before: its end. Anybody may, for anybody's. A wish that is gone: ok when it was to go, else LIST_CHANGED. Refusals: LIST_CHANGED, ${MARKET_COMMON}.`)),
    market(write("sell.set", `{ item: Item|uuid, on?: boolean (default: true), before?: Item uuid|null (null: the end), ${RELAY} }`, "{ ok: true, item: uuid, on: boolean }",
      ["flags.pentaryn-stash.sell (Item)"],
      `Put a carried thing in To sell, move it there, or keep it (on: false). It stays with its carrier. Refusals: LIST_CHANGED (it is gone), NOT_STASHABLE, SYNC_COPY (as share), NOT_TICKED, ${MARKET_COMMON}.`)),
    market(write("buy", `{ digest: string (Market.digest the player agreed to), ${ACTOR}, list?: string (a GM without a character: Market.list), ${RELAY} }`, "{ ok: true, receipt: ChatMessage id }",
      [WISHES, "a shop's stock (Item)", "Item created on the wishers, reduced or deleted on who carried what is sold", "flags.pentaryn-stash.markers (Actor)", "system.currency (Actor, Party Purse)", "flags.pentaryn-stash.coinsHere (Actor)", CHAT],
      `Buy all of this: party gold first, then To sell from the top, everything to whoever wished for it. The receipt comes first and stays open until all of it is there; what is missing after a cut is done later by itself (settle). Refusals: LIST_CHANGED (look again), SHORT, ${MARKET_COMMON}.`)),
    market(write("undo", `{ receipt: ChatMessage id (Market.last.id), ${RELAY} }`, "{ ok: true, receipt: ChatMessage id }",
      [WISHES, "a shop's stock (Item)", "Item deleted on the wishers, created or added to on who sold it", "system.currency (Actor, Party Purse)", "flags.pentaryn-stash.coinsHere (Actor)", CHAT],
      `Take the newest buy back, whole or not at all; its wishes stand in This buy again. Refusals: CANNOT_UNDO (data.item, data.name or data.fund: what is missing; data.away: who is not ticked now), EMPTY_IT (data.item: the bought bag with things in it), LIST_CHANGED, ${MARKET_COMMON}.`)),

    market(write("settle", `{ ${RELAY} }`, "{ ok: true }",
      ["whatever an open buy or Undo still needs"], `Finish every buy and Undo that was cut off half-way. The GM's client does it before every write and at its start; the window asks for it when it opens on an open receipt. Refusals: BAD_ARGS, NO_GM, TIMEOUT, CONFLICT, INTERNAL.`)),
    market(write("party.set", `{ who: Actor|uuid|id|exact name, on?: boolean (default: true), ${LIST} (whose party: View.list; left out: the one they were unticked from, else that of the people they have met), ${RELAY} }`, "{ ok: true, who: id, on: boolean }",
      ["flags.pentaryn-stash.party (Actor)", "system.currency (Party Purse)", "Item created (a Party Purse, when nobody else in the party has one)"],
      `Tick or untick somebody on the Party tab; anybody may, for anybody. Ticked into another party they leave the old one. Party gold on somebody who leaves goes to the fullest other purse. Refusals: MET_TWO (has met two parties, and no list was given), ${MARKET_COMMON}.`)),

    /* ── GM ────────────────────────────────────────────────────────────── */
    { path: "resume", params: OPTS("{ dryRun?: boolean }"), gm: true, writes: true, dryRun: true, since: "0.1.0",
      returns: `Promise<{ ok: true, finished: ids, undone: ids } | ${FAIL}>`,
      sideEffects: ["whatever an unfinished move still needs", INTENT],
      doc: "Finish or undo moves a reload left half done. The active GM (nobody else may) runs it by itself at login, and when another GM's tab goes." },
  ],
  /**
   * Flag shapes, exactly:
   *
   *   Item.flags.pentaryn-stash = {
   *     shared: true,                     // absent or false: private
   *     since: 1790000000000,             // ms: looted or first shared, whichever is earlier; never reset, kept when private
   *     knownBy: { "<root actorId>": true },   // deleted when made private; the carrier always knows
   *     group: "gear",                    // only after Move to… (MOVE_GROUPS)
   *     purse: true,                      // only on a Party Purse
   *     stamp: "<request id>",            // the last move that wrote this quantity or these coins; on a shop's row, the last buy or Undo
   *     tag: "<id>",                      // made by a party buy or its Undo: the id it was made with, how settle finds it (core/deal.mjs leftOf)
   *     sell: { rank, by, at, of },       // in To sell (core/market-types.mjs Sell); only while `of` is the item's own uuid
   *   }
   *   Things in a shared bag carry no flag of their own: the bag's counts for them.
   *
   *   Actor.flags.pentaryn-stash = {
   *     stamp: "<request id>",            // the last move that wrote this actor's coins; on a pile, its share records too
   *     met: { "<root actorId>": true },  // who has been in reach once: whom the Party tab lists. On both; written by the active GM
   *     party: { list: "<id>"|null, by: "<root actorId>"|null, at: ms },   // the tick of the Party tab: on whose list, null: on none; who changed it last, null: a GM
   *                                       // was: "<id>", the list they were on when they were unticked; open: { id, coins, newPurse } while the party gold they pass on is on its way
   *     markers: { "<ddbId>": { id: "<ddbId>", definitionId: "<id>"|null, name, type, item: "<item id>", at: ms,
   *                             away: how many are with somebody else, part: true (only while, or after, the rest stayed here) } },
   *                                       // item: what stayed of the row, else the one that left, or the one its pieces came back as
   *     wishes: { "<wish id>": Wish },    // the party market: core/market-types.mjs Wish
   *     coinsHere: true,                  // a D&D Beyond hero whose own coins the stash has written: a sync leaves them alone
   *   }
   *
   *   ChatMessage.flags.pentaryn-stash = { buy: Receipt } or { undo: UndoNote }   // core/market-types.mjs; `open` in it while not all of it is written
   *   ddbId = String(item.flags.ddbimporter.id), the character's D&D Beyond inventory row. The
   *   importer deletes one with update({ "flags.pentaryn-stash.markers.<ddbId>": _del }).
   *
   *   User.flags.pentaryn-stash = {
   *     intents: { "<request id>": Intent },   // each GM user their own, core/move.mjs Intent; done ones kept ten minutes for repeats.
   *                                       // Read those of EVERY GM user: the active GM can change half-way
   *     layout: { by: "kind"|"carrier" },      // the window's switch, each user's own
   *   }
   *
   * Every create, update and delete of a move carries the operation option `pentarynStash: "<request id>"`.
   */
  flags: {
    writes: [
      "flags.pentaryn-stash.shared", "flags.pentaryn-stash.since", "flags.pentaryn-stash.knownBy", "flags.pentaryn-stash.group",
      "flags.pentaryn-stash.purse", "flags.pentaryn-stash.stamp", "flags.pentaryn-stash.tag", "flags.pentaryn-stash.party", "flags.pentaryn-stash.markers", "flags.pentaryn-stash.met", "flags.pentaryn-stash.intents",
      "flags.pentaryn-stash.layout", "flags.pentaryn-stash.sell", "flags.pentaryn-stash.wishes", "flags.pentaryn-stash.coinsHere",
      "flags.pentaryn-stash.buy", "flags.pentaryn-stash.undo", "flags.ddbimporter.ignoreItemImport", "flags.item-piles.sharing",
      "flags.item-piles.item.notForSale",
    ],
    reads: [
      "flags.ddbimporter.id", "flags.ddbimporter.definitionId", "flags.ddbimporter.action", "flags.ddbimporter.ignoreItemImport",
      "flags.ddbimporter.activeUpdate", "flags.world", "flags.dnd5e.originalActor", "flags.dnd5e.previousActorIds",
      "flags.item-piles.sharing", "flags.item-piles.item", "flags.item-piles.system.quantityForPrice", "flags.pentaryn-dropbin.noLoot", "flags.pentaryn-senses", "flags.pentaryn-attunement.bond",
      "flags.pentaryn-ties.mark", "flags.pentaryn-combat.pactWeapon",
      "api:pentaryn-pins.pins", "api:pentaryn-pins.settings",
    ],
  },
  unlisted: [],
});
