/**
 * The synthetic party of party.mjs as stub documents, for the glue tests. Never real campaign data:
 * test/ ships to Data/.
 */
import { makeDoc } from "../kit/foundry-stub.mjs";
import { readJSON } from "../kit/harness.mjs";
import { IDS, NOW, rawItem, shared } from "./party.mjs";

export { IDS } from "./party.mjs";
const ALL = [IDS.bram, IDS.dell, IDS.mira, IDS.sol];
const LANG = readJSON(new URL("../../lang/en.json", import.meta.url));

function hero(key, items, extra = {}) {
  const uid = IDS[`u${key[0].toUpperCase()}${key.slice(1)}`];
  const actor = makeDoc("Actor", { id: IDS[key], name: key[0].toUpperCase() + key.slice(1), type: "character", ownership: { default: 0, [uid]: 3 }, ...extra });
  const docs = items.map(raw => {
    const { _id, ...data } = raw;
    const doc = makeDoc("Item", { id: _id, ...data }, { parent: actor });
    Object.defineProperty(doc, "isOwner", { get: () => actor.testUserPermission(game.user, "OWNER"), enumerable: false });
    return doc;
  });
  Object.defineProperty(actor, "items", { value: docs, enumerable: false, writable: true });
  return actor;
}

/** installFoundry() options for a world with this module active. */
export function world(moduleId, extra = {}) {
  const rope = { type: "consumable", subtype: "trinket", weight: 5 };
  return {
    lang: LANG,
    user: { id: IDS.gm, name: "Gamemaster", isGM: true },
    users: ["Bram", "Dell", "Mira", "Sol"].map(n => ({ id: IDS[`u${n}`], name: `Player ${n}`, isGM: false })),
    actors: [
      hero("bram", [rawItem("Rope", { ...rope, flag: shared(ALL, NOW) }), rawItem("Love Letter", {}), rawItem("Claws", { type: "weapon", subtype: "natural" })]),
      hero("dell", [rawItem("Backpack", { type: "container", flag: shared([IDS.dell, IDS.bram], NOW) }), rawItem("Bedroll", { subtype: "gear", container: "Backpack00000000" }),
        rawItem("Cloak", { type: "equipment", subtype: "wondrous", equipped: true })]),
      hero("mira", [rawItem("Rope", { ...rope, ddb: { id: 983, definitionId: 12 } }), rawItem("Ring of Secrets", { type: "equipment", identified: false, unidentified: { name: "Odd Band" }, flag: shared(ALL, NOW) })],
        { flags: { ddbimporter: { importId: "i1" }, [moduleId]: { markers: { 983: { id: "983", definitionId: "12", name: "Rope", type: "consumable", item: "x", at: NOW } } } } }),
      hero("sol", []),
      hero("far", [], { name: "Mira" }),
    ],
    modules: [{ id: moduleId, version: "0.1.0" }],
    ...extra,
  };
}
