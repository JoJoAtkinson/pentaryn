// Party market tests: who and what there is (use-cases.md section 1, start state "S0"). Plain data, no Foundry: the bodies get it as `P.L`,
// the cases count against it, and check.mjs works out every case's sums from it with the module's own rules.

/** A document id: 16 letters and digits, "zzMkt" in front, so that everything the tests made can be found again. */
export const idOf = (text, head = "zzMkt") => {
  const id = (head + text.replace(/[^A-Za-z0-9]/g, "")).padEnd(16, "0");
  if (id.length !== 16) throw new Error(`id too long: ${id}`);
  return id;
};
/** An item's id from a short code of its own. */
const item = (code, name, k, price, more = {}) => ({ id: idOf(`I${code}`), name, k, price, q: 1, ...more });

const person = (login, hero, more) => ({ login: `ZZ ${login}`, user: idOf(`U${login}`), hero: idOf(`H${hero}`), name: `ZZ ${hero}`, token: idOf(`T${hero}`), ...more });

export const LONG = "Gauntlets of the Ever-Burning Forge Master of the Seventh Hall, Slightly Dented";
const uncommon = { magic: true, rarity: "uncommon" };
const purse = (code, coins) => item(code, "Party Purse", "purse", 0, { coins, shared: true });

/** The heroes with what they carry in S0. `rank`: the place in To sell. Prices in gold for one piece; `worn` counts in the Gear value. */
export const PEOPLE = {
  B: person("PlayerA", "Brannoc", { login: "ZZ Player A", party: 1, str: 15, gp: 40, room: 5, items: [
    item("Sword", "Spare Longsword", "sword", 50, { rank: 4 }), item("Plate", "Plate Armor", "heavy", 1500, { worn: true }), item("Great", "Greatsword", "sword", 50, { worn: true }),
    item("PotionB", "Potion of Healing", "potion", 50, { q: 9 }), item("Anvil", "Anvil", "junk", 0, { q: 2 })] }),
  I: person("PlayerB", "Ilse", { login: "ZZ Player B", party: 1, str: 12, gp: 900, ddb: true, items: [
    item("Painting", "Oil Painting", "junk", 750, { rank: 2 }), item("Longbow", "Longbow +1", "bow", 0, { worn: true, ...uncommon }), item("Arrows", "Arrows", "arrows", 1, { q: 20 }),
    item("StuddedI", "Studded Leather", "light", 45, { worn: true }), item("PotionI", "Potion of Healing", "potion", 50), item("Hook", "Grappling Hook", "junk", 2, { q: 2 })] }),
  O: person("PlayerC", "Odo", { login: "ZZ Player C", party: 1, str: 16, gp: 150, items: [
    purse("PurseO", { pp: 3, gp: 340, sp: 95, cp: 50 }), item("Ewer", "Silver Ewer", "junk", 250, { rank: 1, shared: true }), item("Breast", "Breastplate", "medium", 400, { worn: true }),
    item("Mace", "Mace", "mace", 5, { worn: true }), item("Shield", "Shield", "shield", 10, { worn: true }), item("Symbol", "Holy Symbol", "junk", 5),
    item("Restore", "Scroll of Restoration", "scroll", 180), item("Statuette", "Bronze Statuette", "junk", 500, { shared: true })] }),
  W: person("PlayerD", "Wren", { login: "ZZ Player D", party: 1, str: 12, gp: 10, items: [
    purse("PurseW", { gp: 120 }), item("Garnet", "Garnet", "gem", 50, { q: 10, rank: 3 }), item("Elven", "Cloak of Elvenkind", "cloak", 0, { worn: true, ...uncommon }),
    item("StuddedW", "Studded Leather", "light", 45, { worn: true }), item("Rapier", "Rapier", "sword", 15, { worn: true }), item("Lute", "Fine Lute", "junk", 340)] }),
  T: person("Helper", "Tobbin", { login: "ZZ Helper login", party: 1, str: 8, gp: 0, items: [] }),
  // the second group and the loose hero: on their lists only when a case says `second: true`
  K: person("PlayerE", "Kestrel", { login: "ZZ Player E", party: 2, str: 14, gp: 20, items: [purse("PurseK", { gp: 300 }), item("BreastK", "Breastplate", "medium", 400, { worn: true })] }),
  M: person("PlayerF", "Mort", { login: "ZZ Player F", party: 2, str: 14, gp: 30, items: [item("Mask", "Jade Mask", "junk", 200, { rank: 1 }), item("Half", "Half Plate", "medium", 750, { worn: true })] }),
  L: person("PlayerG", "Loner", { login: "ZZ Player G", party: null, str: 14, gp: 5, items: [purse("PurseL", { gp: 90 }), item("Chain", "Chain Mail", "heavy", 75, { worn: true })] }),
};
export const ONE = ["B", "I", "O", "W"];
export const LISTS = { 1: idOf("ListOne"), 2: idOf("ListTwo") };

/** gm never writes for the players while the headless GM is there. gm0 sorts before that one, so it is core's active GM: the page that sleeps in F9, and, named in the setting `writer`, the page that is cut. */
export const GMS = { gm: { user: idOf("GMaster"), login: "ZZ GM" }, gm0: { user: idOf("GMaster", "00zzMkt"), login: "ZZ GM0" } };

export const MAPS = {
  fire: { id: idOf("Campfire"), name: "zz_campfire", from: "HFngiA0AvL5OC5oT" },
  f1: { id: idOf("Market1"), name: "zz_market", from: "jHHHJQf8Iotiod2O" },
  f2: { id: idOf("Market2"), name: "zz_market, middle floor", from: "LdGn37vZcZgaORm1" },
  f3: { id: idOf("Market3"), name: "zz_market, top floor", from: "rjnLaLPxS3B7tBJD" },
};
export const GRID = 150;
/** Squares [column, row] from the canvas corner, on open ground of each map. `hut`: a closed box setup builds on the campfire map, so somebody there is out of sight. */
export const SPOTS = {
  fire: { B: [10, 8], I: [11, 8], O: [12, 8], W: [13, 8], K: [14, 8], M: [15, 8], L: [9, 8], hut: [30, 8], chest1: [10, 6], chest2: [12, 6], chest3: [14, 6] },
  f1: { B: [15, 8], I: [16, 8], O: [17, 8], W: [18, 8], K: [19, 8], M: [20, 8], L: [14, 8], shop1: [16, 6], shop2: [19, 6], extra: [21, 6] },
  f2: { B: [11, 19], I: [12, 19], O: [13, 19], W: [14, 19], K: [15, 19], M: [16, 19], L: [10, 19], shop1: [12, 17], extra: [15, 17] },
  f3: { B: [10, 18], I: [11, 18], O: [12, 18], W: [13, 18], K: [14, 18], M: [15, 18], L: [9, 18], shop1: [12, 16] },
};

/** Goods: `stock` null: endless. `lot`: pieces for one price. `ask`: only the GM can sell it. */
const goods = (code, name, k, price, stock, more = {}) => ({ id: idOf(`G${code}`), name, k, price, stock, ...more });
const shop = (name, map, spot, items) => ({ id: idOf(`S${name}`), token: idOf(`M${name}`), name: `ZZ ${name}`, map, spot, items });
export const SHOPS = {
  Potions: shop("Potions", "f1", "shop1", [goods("Healing", "Potion of Healing", "potion", 50, null), goods("Greater", "Potion of Greater Healing", "potion", 150, 4), goods("Web", "Scroll of Web", "scroll", 200, 2)]),
  Arms: shop("Arms", "f1", "shop2", [goods("Shortbow", "Shortbow +1", "bow", 400, 1, uncommon), goods("Longsword", "Longsword +1", "sword", 1000, 1, uncommon), goods("Arrows", "Arrows", "arrows", 1, 200, { lot: 20 })]),
  Wonders: shop("Wonders", "f2", "shop1", [goods("Cloak", "Cloak of Protection", "cloak", 400, 1, uncommon), goods("Holding", "Bag of Holding", "bag", 400, 1, uncommon),
    goods("WarMage", "Wand of the War Mage", "junk", 4000, 1), goods("Gauntlets", LONG, "gloves", 600, 1, uncommon), goods("Idol", "Strange Idol", "junk", 0, 1, { ask: true }),
    goods("Identify", "Identify an Item", "junk", 20, null, { ask: true, service: true })]),
  Tinker: shop("Tinker", "f3", "shop1", [goods("Kit", "Healer's Kit", "kit", 5, 10), goods("Tools", "Thieves' Tools", "tool", 25, 1), goods("Chest", "Traveller's Chest", "bag", 40, 1, { ask: true }),
    goods("Rope", "Rope", "junk", 1, 1, { in: "Chest", ask: true }), ...Array.from({ length: 40 }, (_, n) => { const no = String(n + 1).padStart(2, "0"); return goods(`Trinket${no}`, `Trinket ${no}`, "junk", 1, 1); })]),
};
/** What the restock macro of F5 fills ZZ Arms from: the same goods, the Shortbow dearer. World items in a folder of our own, never under Market Stock. */
export const RESTOCK = { shop: "Arms", key: "zz-market-arms", items: SHOPS.Arms.items.map((g, n) => ({ ...g, id: idOf(`R${n}`), price: g.name === "Shortbow +1" ? 450 : g.price })) };

export const FOLDERS = { Scene: idOf("FolderS"), Actor: idOf("FolderA"), Item: idOf("FolderI") };
export const SETTINGS = { helpers: "Tobbin, ZZ Tobbin", tradeInCut: 0, writer: "Claude" };

/** What the bodies need of it all. */
export const L = { PEOPLE, ONE, LISTS, GMS, MAPS, GRID, SPOTS, SHOPS, RESTOCK, FOLDERS, SETTINGS };

/** The real heroes' names (request.md section 16): none of them may stand anywhere in a ZZ window. "Tobbin" alone is not in it: ZZ Tobbin has the name too. */
export const REAL = ["Bazgar", "Duggar", "Marwen", "Sabriel", "Caven", "Marrith", "Talo", "Tobbin Quick"];
