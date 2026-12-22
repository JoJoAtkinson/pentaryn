/**
 * What the party really carried on 2026-12-21 (names and types only, no owners), sorted by the group
 * each thing should show in. One line per name: `name ; type/subtype ; m` (m: magical) ` xN` when N
 * separate items share it. `~` marks a plain thing whose name does not give it away: the guess puts it
 * in Tools & gear and "Move to…" is the fix. Moving a line is a decision, not a refactor.
 */
const TABLE = {
  natural: `
Unarmed Strike ; weapon/natural x3`,
  unidentified: `
Unidentified Container ; container/ ; u`,
  potions: `
Potion of Healing ; consumable/potion ; m
Scroll of Sleep ; consumable/scroll ; m
Ancient Writing Spell Scroll. Weapon. Above 5th Level ; consumable/scroll ; m
Scroll of Hold Person ; consumable/scroll ; m
Scroll of Distort Value ; consumable/scroll ; m
Scroll of Chromatic Orb ; consumable/scroll ; m
Vial ; consumable/potion
Spell Scroll: Greater Restoration ; consumable/scroll ; m`,
  arms: `
Axe of Resonant Provocation ; weapon/martialM ; m
Shield ; equipment/shield x2
Chain Shirt ; equipment/medium x2
Murder Knife ; weapon/simpleM
Masterwork Battleaxe ; weapon/martialM
Axe of R. +1 ; weapon/martialM
War Pick ; weapon/martialM
Warhammer ; weapon/martialM
Sentinel Shield ; equipment/shield ; m
Scimitar ; weapon/martialM
Dagger ; weapon/simpleM x3
Silvered Dagger ; weapon/simpleM
Studded Leather Armor ; equipment/light
Enspelled Shortsword ; weapon/martialM ; m
Light Crossbow ; weapon/simpleR
Shortsword, +1 ; weapon/martialM ; m
Dart ; weapon/simpleR
Rapier ; weapon/martialM`,
  magic: `
Crumbling Ward-Tile: One Use, -1d6 Damage taken ; loot/
Broach of the Wall ; loot/
Taking Ground Medallion ; loot/
Coin of Delayed Consequences ; loot/
Sending Stone (one of a pair) ; equipment/wondrous ; m
Boots of Shadowkind ; equipment/wondrous ; m
Heward's Handy Spice Pouch ; equipment/wondrous ; m
Adventurer's Ring ; equipment/ring ; m
Charlatan's Die ; equipment/wondrous ; m
Immovable Rod ; equipment/rod ; m
Prism-Silt Lens ; equipment/wand ; m
Wand of Magic Missiles ; equipment/wand ; m
Velaravos Compression Band ; equipment/trinket ; m
Boots of the Last Watch ; equipment/trinket ; m
Chandalier of Crystal Glass ; equipment/trinket ; m
Amulet of Anchored Will ; equipment/trinket ; m
Stone of Good Luck (Luckstone) ; equipment/wondrous ; m
Enduring Spellbook ; loot/gear ; m
Eyes of Minute Seeing ; equipment/wondrous ; m
Belt of Dwarvenkind ; equipment/wondrous ; m`,
  gear: `
Stone-Quiet Boots ; loot/ ~
Old World Chalk ; loot/ ~
Backpack ; container/ x3
Pouch ; container/ x3
Climber's Kit ; consumable/trinket
Blackwater Iodine Salts ; loot/ ~
Rations ; consumable/food x3
Rope ; consumable/trinket x3
Cook's Utensils ; tool/art x2
Bedroll ; loot/gear x4
Blanket ; loot/gear x3
Dance-Claves ; tool/
Tinderbox ; consumable/trinket x3
Waterskin ; consumable/food
Grappling Hook ; consumable/trinket
Glowcap Jerky (2) ; loot/ ~
Heward's Handy Haversack ; container/ ; m
Potion Pouch ; container/
Sack ; container/ x2
Waterskin ; container/
Ball Bearings ; consumable/trinket
Book ; loot/gear x4
Climber's Kit ; equipment/
Flask ; container/
Grappling Hook ; equipment/trinket
Forgery Kit ; tool/
Ink ; consumable/trinket x3
Ink Pen ; equipment/trinket
Jug ; container/
Paper ; loot/gear
Parchment ; loot/gear
Thieves' Tools ; tool/ x2
Tinderbox ; equipment/trinket
Glass Bottle ; consumable/trinket
Iron Pot ; loot/ ~
Iron Spikes ; loot/ ~
Signal Whistle ; equipment/trinket
String ; loot/gear x2
Den Key ; loot/
Ink-Thumb's Key Ring ; loot/
Ink-Thumb's True Ledger ; loot/
Stolen Registry Seal ; loot/
Tin Cup ; loot/ ~
Iron disc with line through it. ; loot/ ~
Concordance Library Card ; loot/
Old-World Chalk Stick ; loot/ ~
Black Lake Iodine Salt ; loot/ ~
Green Mushroom Spores ; loot/
Golem Token ; loot/ ~
Golem Spine Rivet ; loot/ ~
Soul-Detecting Crystal ; loot/ ~
Spellbook ; equipment/trinket
Herbalism Kit ; tool/
Marwen's Field Notes ; equipment/trinket
Traveler's Clothes ; equipment/clothing
Component Pouch ; container/
Robe ; equipment/clothing x4
Witch Robes ; equipment/clothing
Cold Weather Mountain Gear ; equipment/clothing
Raven Voodoo Doll of Worship ; loot/ ~
Simple Derro Clothes ; equipment/clothing
Oil ; consumable/trinket
Parchment ; consumable/trinket x3
Orc Sized Robes ; equipment/clothing
Lamp ; consumable/trinket x2
Candle ; consumable/trinket
Ink Pen ; consumable/trinket x2
Frog Legs ; loot/
Moth Wings ; loot/ ~
Needle ; loot/ ~
Scissors ; loot/ ~
Spider Webs ; loot/ ~
Campfire Ash ; loot/ ~
Wool ; loot/ ~
Chicken Feathers ; loot/
Seeds ; loot/ ~
Bird Bones ; loot/
Squirrel Tooth ; loot/ ~
Jar of Honey ; loot/ ~
Blades of Grass ; loot/ ~
Bag of Salt ; loot/
Candle Wax ; loot/ ~
Crow Feather ; loot/
Shards of Glass ; loot/ ~
An Old Key ; loot/
Folded, Sweat Stained Cloth ; loot/ ~
Flask of Whiskey ; loot/ ~
Empty Vial ; loot/ ~
Worn Shoelaces ; loot/
Old Map ; loot/
Clump of Hair ; loot/ ~
Onion Peels ; loot/ ~
Bar of Soap ; loot/ ~
Bread Crumbs ; loot/ ~
Grasshopper Legs ; loot/
Bit of Bark ; loot/ ~
Undead skeleton rib bone ; loot/
Spider Webs from Giant Spider ; loot/ ~
Newborn Giant Spider Legs ; loot/
Newborn Giant Spider Poison Gland ; loot/
20gp Familiar Incense ; loot/ ~
Custom Item ; loot/ ~
Saddlebags ; container/
Holy Symbol ; equipment/trinket x3
Healer's Kit ; consumable/trinket
Paper ; consumable/trinket
Calligrapher's Supplies ; tool/art
Flute ; tool/music
Holy Water ; consumable/trinket`,
  treasure: `
Gold-Chased Ceremonial Hammer ; loot/art
Garnet ; loot/gem
Gold Funeral Mask ; loot/art
Topaz ; loot/gem
Bloodstone ; loot/gem
Toll Gem ; loot/gem
Rhodonite Steel Ingot ; loot/tradeGood
Silver Beard-Clasp Set ; loot/art
Tarnished Ring with Ancient Mark ; loot/
Pearl ; loot/gem
Black Pearl ; loot/gem
Carnelian ; loot/gem`,
};

const LINE = /^(.+?) ; (\w+)\/(\w*)(?: ; ([mu]))?(?: (~))?(?: x(\d+))?$/;

/** `[{ name, type, subtype, magic, identified, group, plain, times }]` */
export const CARRIED = Object.freeze(Object.entries(TABLE).flatMap(([group, text]) => text.trim().split("\n").map(line => {
  const m = LINE.exec(line);
  if (!m) throw new Error(`carried.mjs: cannot read "${line}"`);
  return Object.freeze({ name: m[1], type: m[2], subtype: m[3], magic: m[4] === "m", identified: m[4] !== "u", group, plain: m[5] === "~", times: Number(m[6] ?? 1) });
})));
