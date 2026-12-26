/**
 * The real maps that were chosen out of all that could be read, each hard in a way of its own (README has the figures).
 * `inside`: a square ([column, row] middle) in the part people play in, where the measure would take another.
 * `off`: where nobody could stand though no wall says so (lava, deep water, a cliff, the air beside an upper floor, black
 * beyond the drawing), as boxes [left, top, right, bottom] in squares, drawn by eye on the map's own picture. The realistic
 * cases keep out of them with their places and their ways; the unreal ones do not care.
 */
/** The river and the slopes round the crypts. */
const cliffs = [[0, 0, 8, 6], [0, 6, 4, 30], [0, 26, 10, 40], [0, 30, 19, 40], [21, 31, 30, 40]];
const castle = "eledryll-maps-castle-life-bundle-1/eledryll-maps-castle-life-bundle-1", sea = "pentaryn-seafoot-maps/scenes", dmg = "dnd-dungeon-masters-guide/scenes", mad = "mad-endlesswiz/mad-endlesswiz-maps", D = "defaultLevel0000";
export const CHOSEN = {
  VAULT: { source: "world:pentaryn", scene: "fEa93ES1ZzmxGrCZ", level: D, off: [[11, 0, 19, 14], [14, 14, 16, 23], [13, 16, 17, 20]], why: "caves, curved halls and a 2 ft stair in one map; the game's own" },
  CASTLE: { source: castle, scene: "2rDTpABY2Qrpb6tw", level: "vr9YFflgy0KQUeAz", off: [[0, 0, 160, 48], [0, 0, 30, 160], [131, 0, 160, 160], [0, 122, 160, 160], [49, 48, 111, 55], [38, 74, 52, 94], [50, 78, 84, 98], [51, 74, 58, 78], [50, 94, 58, 110], [38, 102, 60, 109], [56, 98, 65, 107], [58, 102, 67, 108], [88, 78, 119, 98], [94, 74, 119, 80], [93, 98, 114, 111]], why: "160 x 160 squares, one floor of three, nine doors in a row, stair towers" },
  GROUNDS: { source: castle, scene: "2rDTpABY2Qrpb6tw", level: "h9Bu3M2iXtacVce8", off: [[0, 0, 160, 40], [0, 0, 26, 160], [133, 0, 160, 160], [0, 130, 77, 160], [83, 130, 160, 160], [46, 125, 62, 130], [62, 128, 71, 130], [98, 125, 114, 130], [89, 128, 98, 130]], why: "the most open ground: 24,000 squares to walk, ways of 250" },
  OPERA: { source: "eledryll-spiders-tear-opera-house/eledryll-spiders-tear-opera-house", scene: "JeqgTLSXyEF37H2p", level: "9MV2h0jRMsSQFs1Z", off: [[19, 4, 35, 25], [21, 26, 34, 38], [24, 38, 30, 40], [18, 46, 54, 72], [36, 44, 54, 60], [0, 0, 54, 4]], why: "round boxes, walls at every angle, secret and locked doors, three floors" },
  GATE: { source: sea, scene: "GsrbrPw2CkzYWosU", level: D, off: [[10, 0, 24, 1], [10, 0, 20, 10], [9, 10, 20, 18], [11, 18, 20, 22], [10, 24, 20, 30], [0, 27, 30, 40]], why: "a square away in the air, 97 on foot; six doors in a row" },
  ICE: { source: sea, scene: "JCmBqYv5KEi5Eb5V", level: D, why: "cave walls doubled by the rock behind them; gaps a line slips through and a body does not" },
  KEEP: { source: castle, scene: "ZQX7eXhy0Oi4CAZO", level: "AMrGLcufcOFyvZOV", off: [[0, 0, 40, 3], [10, 3, 33, 4], [0, 0, 6, 40], [6, 7, 7, 30], [0, 30, 4, 40], [4, 36, 19, 40], [10, 33, 19, 36], [23, 33, 33, 40], [33, 35, 40, 40], [37, 0, 40, 40], [36, 7, 37, 30], [6, 34, 8, 36]], why: "rooms within rooms on 40 x 40, three floors above each other. Its \"1st floor\" level is left out: all its 263 walls begin 1 ft above the floor, so with Wall Height they hold nobody there" },
  HIDEOUT: { source: dmg, scene: "dmgDungeonHideou", level: D, inside: [12.5, 37.5], why: "48 doors; several floors side by side on one map with no way between them" },
  HOUSE: { source: dmg, scene: "dmgSpookyHouse00", level: D, off: [[0, 0, 44, 3], [0, 0, 9, 20], [9, 14, 10, 20], [38, 0, 44, 20], [37, 14, 44, 20], [0, 18, 44, 20], [18, 5, 29, 15]], why: "the most doors (52), too narrow for a Large" },
  SPIRAL: { source: sea, scene: "ni0LRb4geDdDHxoD", level: D, off: [[0, 5, 2, 20], [2, 6, 3, 20], [3, 7, 4, 20], [4, 8, 5, 10], [0, 15, 30, 20], [27, 9, 30, 20], [28, 7, 30, 9], [29, 0, 30, 20], [5, 0, 29, 1]], why: "a round tower with arrow slits, 16 one-way walls, a passage under 2.5 ft" },
  PRISON: { source: "world:pentaryn", scene: "HrKj6ZgWJGkM9g7j", level: D, off: [[5, 0, 30, 1], [3, 0, 5, 2], [7, 1, 30, 2], [17, 2, 26, 3], [29, 0, 30, 20], [0, 3, 1, 20], [1, 4, 3, 20], [3, 13, 5, 16], [0, 19, 30, 20], [9, 18, 25, 20], [19, 17, 25, 20]], why: "cells behind bars drawn as rows of posts, secret doors; the game's own" },
  KINGS: { source: sea, scene: "2yNdsFovS4lWQejT", level: D, why: "the way winds nearly twice round itself" },
  WELL: { source: sea, scene: "IvVTBnBfDERxI5RI", level: D, inside: [8.5, 8.5], why: "one long cave coiled up, no doors, all curves" },
  MINE: { source: dmg, scene: "dmgMine000000000", level: D, inside: [16.5, 45.5], why: "hardly a wall on the grid; dead ends like a comb" },
  VOLCANO: { source: dmg, scene: "dmgVolcanicCaves", level: D, off: [[8, 31, 13, 39], [25, 8, 29, 11], [22, 11, 26, 15], [20, 13, 24, 18], [24, 13, 31, 16], [26, 15, 28, 20], [27, 10, 31, 13], [31, 13, 38, 19], [34, 18, 38, 24], [32, 23, 37, 36], [30, 25, 32, 32], [31, 34, 36, 37], [18, 20, 21, 22], [21, 20, 23, 24]], why: "781 crooked walls, ledges one may only drop from" },
  CATACOMB: { source: "world:space-journey", scene: "TpQYFo7SmePAZsa0", level: D, off: cliffs, why: "1,463 walls on 30 x 40, crypts bent round each other, 19 one-way walls for ledges" },
  CRYPT: { source: sea, scene: "CQ3tM1Az3AJICiaN", level: D, off: cliffs, why: "the same crypts as CATACOMB drawn anew with 1,495 walls: its ledges are whole walls, and the way winds far more" },
  MANSION: { source: sea, scene: "QdEPCq2dxxADUvqS", level: D, why: "the longest detour of all: next door in the air, 102 squares on foot" },
  GATEHOUSE: { source: sea, scene: "PyofuXBa8kUDwLsF", level: D, why: "eight doors in a row in 30 x 20" },
  MANOR: { source: sea, scene: "O5OGIVJ8ZyaWXLl4", level: D, off: [[0, 0, 5, 20], [5, 0, 12, 2], [5, 2, 10, 6], [5, 6, 8, 14], [5, 14, 6, 20], [5, 18, 30, 20], [13, 16, 18, 20], [18, 17, 30, 20], [17, 0, 19, 6], [21, 8, 24, 13], [24, 0, 30, 13], [25, 13, 30, 20]], why: "most of it closed to a Large; roof edges as one-way walls" },
  CITY: { source: "world:pentaryn", scene: "iBdyqCrrPLU3DHMe", level: D, why: "streets and houses with pillars in every wall; the game's own" },
  PRISM: { source: mad, scene: "XdztM63pjc9nwNLO", level: D, why: "a ring of 24 one-way walls round a round room" },
  RING: { source: mad, scene: "5n728F5fcC0XLS7X", level: D, why: "a ring in a ring with slanting doors on 15 x 15" },
  VILLAGE: { source: "world:pentaryn", scene: "lJeIIpaKPrmsDv3x", level: D, why: "doors drawn as leaves standing ajar: shut, they still leave a gap; round posts at every corner" },
  SEWER: { source: sea, scene: "JAYKcOvfRrqe8wLm", level: D, off: [[16, 3, 19, 9], [18, 3, 28, 13], [28, 9, 30, 11], [0, 9, 11, 11], [12, 9, 14, 12], [12, 12, 13, 16], [16, 12, 28, 13], [14, 15, 27, 17], [2, 0, 3, 20]], why: "the most turns without a door" },
  ROOFS: { source: castle, scene: "2rDTpABY2Qrpb6tw", level: "8dKMAIHcolgZB3BN", off: [[0, 0, 160, 48], [0, 0, 30, 160], [130, 0, 160, 160], [0, 122, 160, 160], [49, 48, 111, 55], [52, 78, 84, 98], [94, 74, 109, 98], [39, 102, 58, 110], [58, 98, 65, 107], [97, 96, 114, 111]], why: "the castle once more: 53 walls of the ground floor belong to this level too and hold nobody up here (Wall Height)" },
  CROSSROADS: { source: dmg, scene: "dmgCrossroadsVil", level: D, off: [[26, 0, 29, 4], [28, 3, 32, 9], [27, 8, 31, 11], [26, 10, 29, 16], [26, 15, 31, 19], [29, 17, 32, 24], [26, 22, 31, 25], [24, 24, 28, 27], [22, 26, 26, 29], [21, 28, 24, 34], [22, 33, 25, 35], [24, 37, 27, 39], [26, 38, 34, 41], [33, 39, 38, 43], [36, 42, 43, 46]], why: "25 ft to a square: a body is a twentieth of its square, houses are a square or two, gaps are hairs" },
  TEMPLE: { source: sea, scene: "FVI8y7YyWI8Fl4Z9", level: D, why: "1,058 walls and 21 doors on 30 x 40; nobody has read off the picture where its ground ends" },
};
