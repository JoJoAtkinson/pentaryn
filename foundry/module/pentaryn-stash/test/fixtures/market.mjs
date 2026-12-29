/**
 * The party market's worked example, for every slice: four synthetic heroes with things and coins (HEROES), two shops
 * (SHOPS), what the shops say (LOTS), the finished Market in its variants, and the Deal of buying and undoing it.
 * `marketCut()` is the example as a PartyCut, `marketWorld()` as a world for the table; both come from the same raw data.
 *
 * Party gold 460, To sell 1,550: buying power 2,010. This buy 1,050: left 960. Bram is the next big item's.
 * The digests are made up: only that they are texts, and differ, counts.
 */
import { hashId, itemOf, markRows, byId } from "../../stash-core.mjs";
import { DAY, IDS, LIST, NOW, member, rawItem, shared } from "./party.mjs";

const { bram, dell, mira, sol } = IDS;
const KEYS = ["bram", "dell", "mira", "sol"];
export const ALL = Object.freeze([bram, dell, mira, sol]);
const GP = 100;
const pad = s => s.padEnd(16, "0");
const gp = value => ({ price: { value, denomination: "gp" } });

export const actorUuid = key => `Actor.${IDS[key] ?? key}`;
/** uuid of a thing by its carrier (hero key or shop id) and name. */
export const uuidOf = (key, name) => `${actorUuid(key)}.Item.${rawItem(name)._id}`;

/* ── the heroes ────────────────────────────────────────────────────────── */

const sell = (key, name, rank, over = {}) => ({ rank, by: IDS[key], at: NOW - DAY, of: uuidOf(key, name), ...over });
const wish = (rank, list, over) => ({ kind: "item", list, rank, last: { by: IDS.sol, what: list === "buy" ? "added" : "wished", at: NOW - DAY }, ...over });
const goods = (shop, name, type, quantity = 1) => ({ shop: `Actor.${shop}`, name, type, img: "icons/svg/item-bag.svg", quantity });
const purse = currency => rawItem("Party Purse", { type: "container", currency, flag: { ...shared(ALL), purse: true } });

export const CURIO = pad("curioshop"), SMITH = pad("smithshop");
/** Wish keys. */
export const W = Object.freeze({ cloak: pad("wishCloak"), bow: pad("wishBow"), potion: pad("wishPotion"), gold: pad("wishGold"), bag: pad("wishBag"), wand: pad("wishWand"), lamp: pad("wishLamp") });

/** By hero: raw items, own coins, actor flags. */
export const HEROES = {
  bram: {
    coins: { gp: 29, sp: 10 },
    wishes: {
      [W.potion]: wish(3, "buy", { ...goods(CURIO, "Potion of Healing", "consumable", 3) }),
      [W.gold]: wish(4, "buy", { kind: "gold", gp: 100, last: { by: bram, what: "added", at: NOW - DAY } }),
      [W.wand]: wish(2, "wish", { ...goods(CURIO, "Wand of the War Mage", "equipment"), last: { by: bram, what: "wished", at: NOW - DAY } }),
    },
    items: [
      rawItem("Longsword", { type: "weapon", subtype: "martialM", ...gp(50), flag: { ...shared(ALL), sell: sell("bram", "Longsword", 5) } }),
      rawItem("Scroll of Mending", { type: "consumable", subtype: "scroll", props: ["mgc"], rarities: ["common"] }),            // no price: 100 by rarity
      rawItem("Crystal Focus", { type: "equipment", subtype: "trinket", equipped: true, ...gp(110) }),
      rawItem("Silver Mirror", { ...gp(10), flag: { sell: sell("dell", "Silver Mirror", 1) } }),                                 // a copy: marked, but as Dell's. Not for sale
    ],
  },
  dell: {
    coins: { gp: 200 },
    wishes: {
      [W.bag]: wish(1, "wish", { ...goods(CURIO, "Bag of Holding", "container") }),
      [W.lamp]: wish(3, "wish", { ...goods(SMITH, "Lamp of Revealing", "equipment") }),                                          // not in that shop
    },
    items: [
      purse({ gp: 400 }),
      rawItem("Silver Ewer", { subtype: "art", ...gp(250), flag: { sell: sell("dell", "Silver Ewer", 1) } }),
      rawItem("Bronze Statuette", { subtype: "art", ...gp(500), flag: shared(ALL) }),                                            // shared, not for sale
      rawItem("Old Coffer", { type: "container", ...gp(5), flag: { sell: sell("dell", "Old Coffer", 6) } }),
      rawItem("Small Key", { container: rawItem("Old Coffer")._id }),
      rawItem("Plate Armor", { type: "equipment", subtype: "heavy", equipped: true, ...gp(900) }),
      rawItem("Potion of Climbing", { type: "consumable", subtype: "potion", props: ["mgc"], rarities: ["common"] }),            // no price: half of 100
      rawItem("Longbow", { type: "weapon", subtype: "martialR", ...gp(50) }),
    ],
  },
  mira: {
    coins: { gp: 100 },
    wishes: { [W.cloak]: wish(1, "buy", { ...goods(CURIO, "Cloak of Protection", "equipment") }) },
    items: [
      purse({ pp: 5, gp: 10 }),
      rawItem("Ruby", { subtype: "gem", ...gp(500), flag: { ...shared(ALL), sell: sell("mira", "Ruby", 4) } }),
      rawItem("Cloak of Eyes", { type: "equipment", subtype: "wondrous", props: ["mgc"], rarities: ["uncommon"], equipped: true, flag: { ...shared(ALL), sell: sell("mira", "Cloak of Eyes", 3) } }),   // worn: 400 by rarity
      rawItem("Ring of Secrets", { type: "equipment", subtype: "ring", identified: false, unidentified: { name: "Cold Iron Band" }, ...gp(2000), flag: { ...shared(ALL), sell: sell("mira", "Ring of Secrets", 7) } }),
      rawItem("Half Plate", { type: "equipment", subtype: "medium", equipped: true, ...gp(340) }),
    ],
  },
  sol: {
    coins: { gp: 120 },
    ddb: true,
    wishes: { [W.bow]: wish(2, "buy", { ...goods(SMITH, "Shortbow +1", "weapon") }) },
    items: [
      rawItem("Oil Painting", { subtype: "art", ...gp(750), ddb: { id: 7001, definitionId: 71 }, flag: { sell: sell("sol", "Oil Painting", 2) } }),
      rawItem("Shortsword", { type: "weapon", subtype: "martialM", equipped: true, ...gp(15) }),
      rawItem("Shield", { type: "equipment", subtype: "shield", equipped: true, ...gp(45) }),
      rawItem("Spyglass", { type: "tool", ...gp(549) }),
      ddbArrows(),
    ],
  },
};

/** Arrows as ddb-importer writes them: 20 single ones, each at the price of the bundle; only the weight is divided. */
export function ddbArrows(quantity = 20) {
  return rawItem("Arrows", { type: "consumable", subtype: "ammo", quantity, weight: 0.05, ...gp(1), ddb: { id: 7002, definitionId: 72 } });
}

const actorFlags = ({ wishes, ddb }) => ({ "pentaryn-stash": { wishes }, ...(ddb ? { ddbimporter: { dndbeyond: {} } } : {}) });

/** The example as a PartyCut; `over`: MemberCut fields by hero key. Nobody has a token, has met anybody or is online: the market does not ask. */
export function marketCut(over = {}) {
  return { enabled: true, scenes: {}, members: KEYS.map(key => {
    const { coins, items, wishes, ddb = false } = HEROES[key];
    return member(key, { coins: { ...coins }, items: items.map(i => itemOf(i, { sig: true, unnamed: "Unidentified item" })), ddb, online: false, list: LIST, tick: null, met: [], wishes: structuredClone(wishes), ...over[key] });
  }) };
}

/* ── the shops ─────────────────────────────────────────────────────────── */

const merchant = (_id, name, items, data = {}) => ({ _id, name, type: "npc", ownership: { default: 1 }, system: { currency: {} }, items,
  flags: { "item-piles": { data: { enabled: true, type: "merchant", infiniteQuantity: false, buyPriceModifier: 1, ...data } } } });
const piles = item => ({ flags: { "item-piles": { item } } });

/** Two shops as raw actors: endless stock, a full container, a thing without a price, a service, a price in things, arrows by the twenty. */
export const SHOPS = [
  merchant(CURIO, "Quill and Lantern", [
    rawItem("Potion of Healing", { type: "consumable", subtype: "potion", ...gp(50), ...piles({ infiniteQuantity: "yes" }) }),
    rawItem("Cloak of Protection", { type: "equipment", subtype: "wondrous", props: ["mgc"], rarities: ["uncommon"], ...gp(400) }),
    rawItem("Bag of Holding", { type: "container", props: ["mgc", "weightlessContents"], rarities: ["uncommon"], ...gp(400) }),
    rawItem("Wand of the War Mage", { type: "equipment", subtype: "wand", props: ["mgc"], rarities: ["rare"], ...gp(4000) }),
    rawItem("Explorer Pack", { type: "container", ...gp(10) }),
    rawItem("Torch", { type: "consumable", subtype: "trinket", quantity: 10, ...gp(1), container: rawItem("Explorer Pack")._id }),
    rawItem("Nameless Charm", { type: "loot" }),
    rawItem("Fortune Telling", { type: "loot", ...gp(5), ...piles({ isService: true }) }),
    rawItem("Dream Bottle", { type: "loot", ...gp(5), ...piles({ disableNormalCost: true, prices: [[{ type: "item", name: "A memory", quantity: 1 }]] }) }),
  ]),
  merchant(SMITH, "Anvil Yard", [
    rawItem("Shortbow +1", { type: "weapon", subtype: "simpleR", props: ["mgc"], rarities: ["uncommon"], ...gp(400) }),
    rawItem("Arrows", { type: "consumable", subtype: "ammo", quantity: 60, ...gp(1), flags: { "item-piles": { system: { quantityForPrice: 20 } } } }),
  ]),
];
/** Goods that say "Ask the GM for this one". */
export const ASK = Object.freeze(["Explorer Pack", "Nameless Charm", "Fortune Telling", "Dream Bottle"]);

const lot = (shop, name, cp, over = {}) => ({ state: "ok", item: uuidOf(shop, name), img: "icons/svg/item-bag.svg", cp, lot: 1, stock: 1, have: 1, pieceCp: cp, ...over });
/** lotOf(Anvil Yard, "Arrows", "consumable"): three lots of twenty, 1 gp a lot; one listed at 1 gp for the bundle, so 5 cp a piece is what was paid. */
export const ARROWS_LOT = lot(SMITH, "Arrows", 1 * GP, { lot: 20, stock: 3, have: 60, pieceCp: 5 });

const ref = (key, w) => `${IDS[key]}.${W[w]}`;
/** WishRow ids. */
export const ROW = Object.freeze({ cloak: ref("mira", "cloak"), bow: ref("sol", "bow"), potion: ref("bram", "potion"), gold: ref("bram", "gold"), bag: ref("dell", "bag"), wand: ref("bram", "wand"), lamp: ref("dell", "lamp") });

/** What the shops say of every item wished for. */
export const LOTS = Object.freeze({
  [ROW.cloak]: lot(CURIO, "Cloak of Protection", 400 * GP),
  [ROW.bow]: lot(SMITH, "Shortbow +1", 400 * GP),
  [ROW.potion]: lot(CURIO, "Potion of Healing", 50 * GP, { stock: null, have: null }),
  [ROW.bag]: lot(CURIO, "Bag of Holding", 400 * GP),
  [ROW.wand]: lot(CURIO, "Wand of the War Mage", 4000 * GP),
  [ROW.lamp]: { state: "out", item: null, img: "", cp: 0, lot: 1, stock: 0, have: 0, pieceCp: 0 },
});

/* ── the Market ────────────────────────────────────────────────────────── */

const stored = w => Object.entries(HEROES).flatMap(([key, h]) => Object.entries(h.wishes).map(([id, x]) => ({ key, id, x }))).find(r => r.id === W[w]);

function wishRow(w, cp, over = {}) {
  const { key, x } = stored(w), gold = x.kind === "gold", n = gold ? x.gp : x.quantity;
  return { id: ROW[w], wisher: IDS[key], kind: x.kind, list: x.list, shop: x.shop ?? null, type: x.type ?? null, name: x.name ?? "", img: x.img ?? "", quantity: n, pieces: n, cp,
    state: "ok", why: null, data: {}, rank: x.rank, last: x.last, fits: true, ...over };
}

function sellRow(key, name, cp, why = null, shown = name) {
  const raw = HEROES[key].items.find(i => i.name === name);
  return { uuid: uuidOf(key, name), id: raw._id, carrier: IDS[key], name: shown, img: raw.img, quantity: raw.system.quantity, cp, counts: why === null, why,
    data: { name: key[0].toUpperCase() + key.slice(1) }, rank: raw.flags["pentaryn-stash"].sell.rank };
}

const NAME = Object.fromEntries(KEYS.map(key => [IDS[key], key[0].toUpperCase() + key.slice(1)]));
const bar = (id, pct, next = false) => ({ id, name: NAME[id], img: "", pct, next });
const coins = (pp, g = 0, sp = 0, cp = 0) => ({ pp, gp: g, ep: 0, sp, cp });
const DELL_PURSE = uuidOf("dell", "Party Purse"), MIRA_PURSE = uuidOf("mira", "Party Purse");

const pay = (left, over = {}) => ({
  ok: true, cost: 1050 * GP, short: 0,
  purses: [{ uuid: DELL_PURSE, was: { gp: 400 }, set: coins(left / 10) }, { uuid: MIRA_PURSE, was: { pp: 5, gp: 10 }, set: coins(0) }],
  newPurse: null,
  sold: [{ uuid: uuidOf("dell", "Silver Ewer"), carrier: dell, name: "Silver Ewer", take: 1, cp: 250 * GP }, { uuid: uuidOf("sol", "Oil Painting"), carrier: sol, name: "Oil Painting", take: 1, cp: 750 * GP }],
  goldAfter: left * GP, ...over,
});

/** The example as Bram sees it, as buildMarket answers. */
export const MARKET = {
  viewer: bram, list: LIST, party: ALL.map(id => ({ id, name: NAME[id], img: "" })),
  power: 2010 * GP, coins: 460 * GP, sellSum: 1550 * GP, cut: 0, left: 960 * GP, own: 30 * GP,
  buy: [wishRow("cloak", 400 * GP), wishRow("bow", 400 * GP), wishRow("potion", 150 * GP), wishRow("gold", 100 * GP)],
  wishes: [wishRow("bag", 400 * GP), wishRow("wand", 4000 * GP, { fits: false }), wishRow("lamp", 0, { state: "out", why: "NOT_IN_SHOP", fits: false })],
  sell: [
    sellRow("dell", "Silver Ewer", 250 * GP), sellRow("sol", "Oil Painting", 750 * GP), sellRow("mira", "Cloak of Eyes", 0, "IN_USE"), sellRow("mira", "Ruby", 500 * GP),
    sellRow("bram", "Longsword", 50 * GP), sellRow("dell", "Old Coffer", 5 * GP, "EMPTY_IT"), sellRow("mira", "Ring of Secrets", 0, "NO_PRICE", "Cold Iron Band"),
  ],
  share: { [bram]: 24, [mira]: 38, [sol]: 38 },
  gear: [bar(bram, 22, true), bar(sol, 61), bar(mira, 74), bar(dell, 100)],
  afterNext: bram, pay: pay(410), digest: "example", raise: null, last: null,
};
/** The same for a GM without a character. */
export const MARKET_GM = { ...MARKET, viewer: null, own: null, raise: { total: 2960 * GP, coins: 450 * GP, shared: 500 * GP } };
/** The same with a trade-in cut of 10 %. */
export const MARKET_CUT = { ...MARKET, cut: 10, power: 1855 * GP, left: 805 * GP, pay: pay(310), digest: "cut" };
/** The Wand moved into This buy, to its end: 3,040 short. */
export const MARKET_OVER = {
  ...MARKET, left: -3040 * GP, buy: [...MARKET.buy, wishRow("wand", 4000 * GP, { list: "buy", rank: 5, fits: false })], wishes: [{ ...MARKET.wishes[0], fits: false }, MARKET.wishes[2]],
  share: { [bram]: 84, [mira]: 8, [sol]: 8 }, afterNext: dell, digest: "over",
  pay: { ok: false, cost: 5050 * GP, short: 3040 * GP, purses: [], newPurse: null, sold: [], goldAfter: 460 * GP },
};
/** Nothing wished for, nothing to sell. */
export const MARKET_EMPTY = {
  ...MARKET, power: 460 * GP, left: 460 * GP, sellSum: 0, buy: [], wishes: [], sell: [], share: {}, afterNext: null, digest: "empty",
  pay: { ok: false, cost: 0, short: 0, purses: [], newPurse: null, sold: [], goldAfter: 460 * GP },
};

/* ── the Deal ──────────────────────────────────────────────────────────── */

export const BUY_REQUEST = "requestbuy000001";
const RECEIPT_ID = hashId("buy", BUY_REQUEST);
const boughtId = w => hashId("bought", BUY_REQUEST, ROW[w], 0);
const rawOfHero = (key, name) => HEROES[key].items.find(i => i.name === name);
const names = Object.fromEntries(ALL.map(id => [id, NAME[id]]));
const bought = w => `${actorUuid(stored(w).key)}.Item.${boughtId(w)}`;
const keptWish = w => ({ uuid: actorUuid(stored(w).key), id: W[w], wish: stored(w).x });
const BOUGHT = ["cloak", "bow", "potion", "gold"];

/** `flags.pentaryn-stash.buy`: Bram pressed Buy all of this. */
export const RECEIPT = {
  v: 1, by: bram, at: NOW, party: [...ALL], list: LIST, names,
  items: MARKET.buy.filter(r => r.kind === "item").map(r => ({ to: r.wisher, uuid: bought({ [ROW.cloak]: "cloak", [ROW.bow]: "bow", [ROW.potion]: "potion" }[r.id]), name: r.name, img: r.img, quantity: r.pieces, cp: r.cp })),
  gold: [{ to: bram, gp: 100 }],
  fund: -50 * GP,
  sold: [{ carrier: dell, uuid: uuidOf("dell", "Silver Ewer"), name: "Silver Ewer", take: 1, data: rawOfHero("dell", "Silver Ewer") },
    { carrier: sol, uuid: uuidOf("sol", "Oil Painting"), name: "Oil Painting", take: 1, data: rawOfHero("sol", "Oil Painting") }],
  stock: [{ uuid: uuidOf(CURIO, "Cloak of Protection"), take: 1 }, { uuid: uuidOf(SMITH, "Shortbow +1"), take: 1 }],
  wishes: BOUGHT.map(keptWish),
};
export const LAST = { id: RECEIPT_ID, by: bram, at: NOW, text: "Bram bought 3 things and 100 gold" };

/** What the painting leaves behind on D&D Beyond's account. */
function paintingMark() {
  const intent = { mark: [], flags: [] }, from = marketCut().members.find(m => m.id === sol);
  markRows(intent, from, byId(from.items), new Map([[rawItem("Oil Painting")._id, 1]]), NOW);
  return intent.mark;
}

/** planBuy of MARKET. */
export const DEAL = {
  kind: "buy", receipt: { id: RECEIPT_ID, flag: RECEIPT },
  wishes: BOUGHT.map(w => ({ ...keptWish(w), wish: null })),
  stock: [{ uuid: uuidOf(CURIO, "Cloak of Protection"), quantity: 0, take: 1 }, { uuid: uuidOf(SMITH, "Shortbow +1"), quantity: 0, take: 1 }],
  sold: [{ uuid: uuidOf("dell", "Silver Ewer"), quantity: 0, take: 1 }, { uuid: uuidOf("sol", "Oil Painting"), quantity: 0, take: 1 }],
  mark: paintingMark(), freeze: [],
  coins: [{ uuid: DELL_PURSE, set: coins(41), add: 10 * GP }, { uuid: MIRA_PURSE, set: coins(0), add: -60 * GP }, { uuid: actorUuid("bram"), set: { gp: 129 }, add: 100 * GP }],
  newPurse: null, back: [],
  items: [["cloak", CURIO, "Cloak of Protection", 1], ["bow", SMITH, "Shortbow +1", 1], ["potion", CURIO, "Potion of Healing", 3]]
    .map(([w, shop, name, quantity]) => ({ to: actorUuid(stored(w).key), id: boughtId(w), from: SHOPS.find(s => s._id === shop).items.find(i => i.name === name), quantity, cp: null, flag: { tag: boughtId(w) } })),
};

const backRow = ({ carrier, uuid, take, data }) => {
  const to = `Actor.${carrier}`, id = hashId("back", RECEIPT_ID, uuid), { sell: mark, ...flag } = data.flags["pentaryn-stash"];
  return { to, id, from: data, quantity: take, cp: null, flag: { ...flag, tag: id, sell: { ...mark, of: `${to}.Item.${id}` } } };
};
/** planUndo of RECEIPT on the world right after DEAL: the start again, but for two new ids and the purses' coins (Dell's has all 460). */
export const UNDO = {
  kind: "undo", receipt: { id: hashId("undo", RECEIPT_ID), flag: { v: 1, of: RECEIPT_ID, by: bram, at: NOW, party: [...ALL], names } },
  wishes: BOUGHT.map(keptWish),
  stock: RECEIPT.stock.map(({ uuid, take }) => ({ uuid, quantity: take, take: -take })),
  sold: ["cloak", "bow", "potion"].map(w => ({ uuid: bought(w), quantity: 0, take: RECEIPT.items.find(i => i.uuid === bought(w)).quantity })),
  mark: [], freeze: [],
  coins: [{ uuid: DELL_PURSE, set: coins(46), add: 50 * GP }, { uuid: actorUuid("bram"), set: { gp: 29 }, add: -100 * GP }],
  newPurse: null, back: [],
  items: RECEIPT.sold.map(backRow),
};

/* ── the example on the table ──────────────────────────────────────────── */

/** For table.mjs `world()`; `over` replaces whole keys. */
export function marketWorld(over = {}) {
  const by = fn => Object.fromEntries(KEYS.map(key => [key, fn(HEROES[key])]));
  return { items: by(h => h.items), coins: by(h => h.coins), actors: by(h => ({ flags: actorFlags(h) })), shops: SHOPS, ...over };
}
