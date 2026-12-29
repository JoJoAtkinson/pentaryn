/**
 * pentaryn-stash core — every way the stash says no, with the lang key of its sentence. PURE.
 *
 * Validators return `{ ok: false, code, data }`; text-adapter.mjs (`say`, `refusalText`) turns that into the
 * kit's `fail(code, reason, { data })`, the reason read from the key here with `data` filled in. It has sentences
 * of its own for NOT_ENOUGH with 1 or none left, for `data.unseen` (ALREADY_LOOTED, EMPTY), for OUT_OF_REACH, for
 * NOT_IN_SHOP with some `data.left`, for NOT_STASHABLE on the way to To sell (`data.purse`, `data.sell`), for EMPTY_IT with the bag's name (`data.item`) and for CANNOT_UNDO by what is
 * missing (`data.item`, `data.name`, `data.fund`) or not ticked (`data.away`), for LIST_CHANGED when only a list was being
 * edited (`data.list`), for NOT_TICKED when a GM looks (`data.gm`), and for the TIMEOUT of a buy or an Undo (`data.what`).
 */

export const REFUSALS = Object.freeze({
  PINNING_OFF: "PENTARYN_STASH.Refusal.PINNING_OFF",
  NOT_PINNED: "PENTARYN_STASH.Refusal.NOT_PINNED",
  NOT_OWNER: "PENTARYN_STASH.Refusal.NOT_OWNER",
  NOT_CARRIER: "PENTARYN_STASH.Refusal.NOT_CARRIER",
  NOT_SHARED: "PENTARYN_STASH.Refusal.NOT_SHARED",
  ALREADY_TAKEN: "PENTARYN_STASH.Refusal.ALREADY_TAKEN",
  ALREADY_YOURS: "PENTARYN_STASH.Refusal.ALREADY_YOURS",
  NOT_STASHABLE: "PENTARYN_STASH.Refusal.NOT_STASHABLE",
  IN_USE: "PENTARYN_STASH.Refusal.IN_USE",
  TAKE_IT_OFF: "PENTARYN_STASH.Refusal.TAKE_IT_OFF",
  SYNC_COPY: "PENTARYN_STASH.Refusal.SYNC_COPY",
  IN_SHARED_BAG: "PENTARYN_STASH.Refusal.IN_SHARED_BAG",
  OUT_OF_REACH: "PENTARYN_STASH.Refusal.OUT_OF_REACH",
  IN_COMBAT: "PENTARYN_STASH.Refusal.IN_COMBAT",
  NOT_ENOUGH: "PENTARYN_STASH.Refusal.NOT_ENOUGH",
  WHOLE_BAG: "PENTARYN_STASH.Refusal.WHOLE_BAG",
  BAD_GROUP: "PENTARYN_STASH.Refusal.BAD_GROUP",
  NOT_A_PILE: "PENTARYN_STASH.Refusal.NOT_A_PILE",
  PILE_LOCKED: "PENTARYN_STASH.Refusal.PILE_LOCKED",
  PILE_FAR: "PENTARYN_STASH.Refusal.PILE_FAR",
  NOT_LOOTABLE: "PENTARYN_STASH.Refusal.NOT_LOOTABLE",
  ALREADY_LOOTED: "PENTARYN_STASH.Refusal.ALREADY_LOOTED",
  EMPTY: "PENTARYN_STASH.Refusal.EMPTY",
  NO_COINS: "PENTARYN_STASH.Refusal.NO_COINS",
  NO_PURSE: "PENTARYN_STASH.Refusal.NO_PURSE",
  // the party market; the first four are also what a grey row says
  NO_PRICE: "PENTARYN_STASH.Refusal.NO_PRICE",
  EMPTY_IT: "PENTARYN_STASH.Refusal.EMPTY_IT",
  NOT_IN_SHOP: "PENTARYN_STASH.Refusal.NOT_IN_SHOP",
  ASK_GM: "PENTARYN_STASH.Refusal.ASK_GM",
  LIST_CHANGED: "PENTARYN_STASH.Refusal.LIST_CHANGED",
  SHORT: "PENTARYN_STASH.Refusal.SHORT",
  NOT_TICKED: "PENTARYN_STASH.Refusal.NOT_TICKED",
  MET_TWO: "PENTARYN_STASH.Refusal.MET_TWO",
  CANNOT_UNDO: "PENTARYN_STASH.Refusal.CANNOT_UNDO",
  // kit codes the stash says in its own words
  NO_GM: "PENTARYN_STASH.Refusal.NO_GM",
  TIMEOUT: "PENTARYN_STASH.Refusal.TIMEOUT",
  CONFLICT: "PENTARYN_STASH.Refusal.CONFLICT",
});

/** Kit codes (lib/errors.mjs CODES) used as they are, without a sentence of ours. */
export const KIT_REFUSALS = Object.freeze(["BAD_ARGS", "NOT_GM", "INTERNAL"]);

/** Why somebody is out of reach, as "{name} …" sentences. */
export const REACH_KEYS = Object.freeze({
  NOT_PINNED: "PENTARYN_STASH.Reach.NOT_PINNED",
  OFFLINE: "PENTARYN_STASH.Reach.OFFLINE",
  NO_TOKEN: "PENTARYN_STASH.Reach.NO_TOKEN",
  MANY_TOKENS: "PENTARYN_STASH.Reach.MANY_TOKENS",
  OTHER_MAP: "PENTARYN_STASH.Reach.OTHER_MAP",
  OTHER_LEVEL: "PENTARYN_STASH.Reach.OTHER_LEVEL",
  NO_SIGHT: "PENTARYN_STASH.Reach.NO_SIGHT",
});

/** Group titles, in GROUPS order. */
export const GROUP_KEYS = Object.freeze({
  unidentified: "PENTARYN_STASH.Group.unidentified",
  potions: "PENTARYN_STASH.Group.potions",
  arms: "PENTARYN_STASH.Group.arms",
  magic: "PENTARYN_STASH.Group.magic",
  gear: "PENTARYN_STASH.Group.gear",
  treasure: "PENTARYN_STASH.Group.treasure",
});

export const no = (code, data = {}) => ({ ok: false, code, data });
export const yes = (fields = {}) => ({ ok: true, ...fields });
