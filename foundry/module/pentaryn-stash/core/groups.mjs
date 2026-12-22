/**
 * pentaryn-stash core — the six groups (plan 2.4) and the kind a thing counts as in a split. PURE.
 *
 * Type and subtype first, then words in the name, else Tools & gear. Plain `loot` with no subtype
 * is a guess and will miss: "Move to…" stores `flags.pentaryn-stash.group`, which wins.
 */

/** Fixed order. */
export const GROUPS = Object.freeze(["unidentified", "potions", "arms", "magic", "gear", "treasure"]);

/** The groups "Move to…" offers: an item leaves Unidentified only by being identified. */
export const MOVE_GROUPS = Object.freeze(GROUPS.filter(g => g !== "unidentified"));

const ARMOR = ["light", "medium", "heavy", "shield"];
const TREASURE = ["art", "gem", "trade", "tradeGood", "treasure"];
const POTIONS = ["potion", "scroll", "poison"];
const MAGIC = ["wand", "rod", "ring", "wondrous"];

/**
 * Words in the name, for things their type says nothing about. First match wins, so everyday
 * things come before the words they contain ("Key Ring", "Bag of Salt").
 */
const NAME_RULES = Object.freeze([
  ["gear", /\b(keys?|keyring|maps?|letters?|ledgers?|notes?|books?|journals?|cards?|kits?|bags?|pouch|sacks?|seal|shoelaces|string|rope|rations?|spores|gland|legs?|bones?|feathers?)\b/],
  ["potions", /\b(potions?|scrolls?|elixirs?|philt(er|re)s?|draughts?|antidotes?|antitoxin)\b|\bpoison$|\bvial of\b/],
  ["magic", /\b(wands?|staff|amulets?|talismans?|medallions?|circlets?|orbs?|wards?|ward-tiles?)\b|\b(coin|brooch|broach|ring|cloak|boots|gloves|gauntlets|belt|helm|stone|horn|bracers) of\b/],
  ["treasure", /\b(gems?|jewels?|jewell?ery|pearls?|diamonds?|rub(y|ies)|sapphires?|emeralds?|garnets?|topaz|opals?|amethysts?|rings?|necklaces?|bracelets?|brooch(es)?|broach|tiaras?|crowns?|goblets?|chalices?|statuettes?|figurines?|ingots?|paintings?|tapestr(y|ies)|coins?|golden)\b/],
  ["arms", /\b(swords?|longswords?|shortswords?|daggers?|knives|knife|axes?|battleaxes?|bows?|crossbows?|arrows?|bolts?|quiver|spears?|maces?|hammers?|shields?|chain ?mail|breastplate|armou?r)\b/],
]);

/** The group a name suggests, or null. */
export function groupFromName(name) {
  const text = String(name ?? "").toLowerCase();
  return NAME_RULES.find(([, re]) => re.test(text))?.[0] ?? null;
}

/** The group the type and subtype decide, or null when they say nothing. */
function groupFromType({ type, subtype, magic }) {
  if (type === "container" || type === "tool") return "gear";
  if (type === "weapon" || subtype === "ammo") return "arms";
  if (type === "equipment" && ARMOR.includes(subtype)) return "arms";
  if (type === "consumable" && POTIONS.includes(subtype)) return "potions";
  if (type === "loot" && TREASURE.includes(subtype)) return "treasure";
  if (MAGIC.includes(subtype) || magic) return "magic";
  return subtype ? "gear" : null;
}

/**
 * @param {import("./item.mjs").ItemCut} item
 * @returns {{ group: string, guessed: boolean }}  guessed: only the name (or nothing) decided
 */
export function groupOf(item) {
  if (!item.identified) return { group: "unidentified", guessed: false };
  if (MOVE_GROUPS.includes(item.flag?.group)) return { group: item.flag.group, guessed: false };
  if (item.flag?.purse) return { group: "treasure", guessed: false };
  const typed = groupFromType(item);
  if (typed) return { group: typed, guessed: false };
  return { group: groupFromName(item.name) ?? "gear", guessed: true };
}

/**
 * What a thing counts as when light loot leans toward whoever already carries its kind (plan 2.3):
 * its type and subtype, else its stash group. An unidentified thing is only ever "unidentified".
 */
export function kindOf(item) {
  if (!item.identified) return "unidentified";
  if (item.type === "weapon") return item.light ? "light weapon" : "weapon";
  if (item.type === "container" || item.type === "tool") return item.type;
  return item.subtype || `group ${groupOf(item).group}`;
}

/** `{ kind: pieces }` over everything a character carries (private items count too). */
export function kindCounts(items) {
  const out = {};
  for (const i of items) {
    if (i.natural || i.quantity <= 0) continue;
    const k = kindOf(i);
    out[k] = (out[k] ?? 0) + i.quantity;
  }
  return out;
}
