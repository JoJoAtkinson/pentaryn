/**
 * A synthetic party as plain data (core/claim.mjs PartyCut), for the core tests and the window's.
 * Ids are 16 characters, like Foundry's. Four heroes stand in one corridor; each sees only the next.
 */
import { itemOf } from "../../stash-core.mjs";

export const NOW = 1790000000000;
export const DAY = 86400000;
const id = s => s.padEnd(16, "0");

export const IDS = Object.freeze({
  bram: id("bram"), dell: id("dell"), mira: id("mira"), sol: id("sol"), far: id("far"),
  uBram: id("uBram"), uDell: id("uDell"), uMira: id("uMira"), uSol: id("uSol"), uFar: id("uFar"), gm: id("gm"),
  scene: id("cave"), other: id("inn"),
});

/** The one list everybody in the worlds of the tests is on, unless their flag says something else (core/party.mjs). */
export const LIST = id("party");

/** One raw item (Foundry source shape). `flag` is flags.pentaryn-stash. */
export function rawItem(name, { type = "loot", subtype = "", quantity = 1, weight = 0, flag = null, ddb = null, props = [], flags = {}, ...system } = {}) {
  return {
    _id: id(name.replace(/[^A-Za-z0-9]/g, "").slice(0, 16)), name, type, img: "icons/svg/item-bag.svg",
    system: { quantity, weight: { value: weight, units: "lb" }, type: { value: subtype }, properties: props, identified: true, ...system },
    flags: { ...(flag ? { "pentaryn-stash": flag } : {}), ...(ddb ? { ddbimporter: ddb } : {}), ...flags },
  };
}
export const cut = (name, opts) => itemOf(rawItem(name, opts), { sig: true });

/** A shared flag known to these ids. */
export const shared = (ids, since = NOW - DAY, extra = {}) => ({ shared: true, since, knownBy: Object.fromEntries(ids.map(i => [i, true])), ...extra });

/** A 100 px token whose top-left is (x, y) in squares. */
export const token = (x, y, { scene = IDS.scene, level = null, size = 1 } = {}) => ({ sceneId: scene, level, x: x * 100, y: y * 100, w: size * 100, h: size * 100 });

export function member(key, over = {}) {
  const uid = IDS[`u${key[0].toUpperCase()}${key.slice(1)}`];
  return { id: IDS[key], uuid: `Actor.${IDS[key]}`, name: key[0].toUpperCase() + key.slice(1), img: "", users: [uid], owners: [uid, IDS.gm],
    online: true, inCombat: false, ddb: false, tokens: [], load: { carried: 50, limit: 150 }, coins: {}, items: [], markers: [], list: LIST, tick: null, met: [], ...over };
}

export const wall = (x0, y0, x1, y1, over = {}) => ({ c: [x0 * 100, y0 * 100, x1 * 100, y1 * 100], sight: 20, dir: 0, door: 0, ds: 0, levels: [], ...over });

/**
 * A winding corridor (squares): Bram at (0,0), Dell (4,0), Mira (4,4), Sol (0,4), with a solid
 * block between the two legs, so Bram–Dell–Mira–Sol is a chain and no two others see each other.
 */
export const CORRIDOR = [wall(1, 1, 4, 1), wall(4, 1, 4, 4), wall(4, 4, 1, 4), wall(1, 4, 1, 1), wall(0, 2.5, 1, 2.5)];

export function party({ members, walls = CORRIDOR, enabled = true } = {}) {
  const ALL = [IDS.bram, IDS.dell, IDS.mira, IDS.sol];
  return {
    enabled,
    scenes: { [IDS.scene]: { grid: { size: 100, distance: 5 }, walls }, [IDS.other]: { grid: { size: 100, distance: 5 }, walls: [] } },
    members: members ?? [
      member("bram", { tokens: [token(0, 0)], load: { carried: 141, limit: 270 }, coins: { gp: 20 }, items: [
        cut("Rope", { type: "consumable", subtype: "trinket", weight: 5, flag: shared(ALL) }),
        cut("Potion of Healing", { type: "consumable", subtype: "potion", quantity: 5, weight: 0.5, flag: shared(ALL, NOW - 20 * DAY) }),
        cut("Love Letter", {}),
      ] }),
      member("dell", { tokens: [token(4, 0)], load: { carried: 170, limit: 180 }, items: [
        cut("Backpack", { type: "container", weight: 5, flag: shared([IDS.dell, IDS.bram]) }),
        cut("Bedroll", { subtype: "gear", weight: 7, container: id("Backpack") }),
        cut("Cloak of Eyes", { type: "equipment", subtype: "wondrous", props: ["mgc"], equipped: true, flag: shared(ALL) }),
      ] }),
      member("mira", { tokens: [token(4, 4)], load: { carried: 130, limit: 120 }, ddb: true, items: [
        cut("Ring of Secrets", { type: "equipment", subtype: "ring", identified: false, unidentified: { name: "Cold Iron Band (Q7)" }, flags: { world: { idCode: "Q7" } }, flag: shared(ALL) }),
        cut("Party Purse", { type: "container", currency: { gp: 100 }, flag: { ...shared(ALL), purse: true } }),
      ] }),
      member("sol", { tokens: [token(0, 4)], items: [cut("Garnet", { subtype: "gem", quantity: 3, flag: shared([IDS.sol, IDS.mira]) })] }),
    ],
  };
}
