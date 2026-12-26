/**
 * Worlds to sit down in: plain document data for Table.open. `worldOf(map, changes)` puts a map (maps.mjs) with its
 * tokens, the people who own them and the settings together; `world` takes the pieces.
 */
import { mapOf } from "./maps.mjs";
import { GRID as G, VAULT_DOORS } from "./vault.mjs";

/** The headless bot (no canvas, role 3 as on BOSS), the GM himself (role 4: he outranks the bot) and a helper GM who does not. */
export const GM = "gmClaude00000000";
export const CHIEF = "gmChief000000000";
export const HELPER = "gmHelper00000000";
export const SCENE = "scene00000000000";
export const ELSEWHERE = "sceneElsewhere00";
export const LEVEL = "defaultLevel0000";
/** The floor above, on a map where a token is `up` there. */
export const UPPER = "upperLevel000000";
/** A 16-character id that says what it is: id("hero", 1) = "hero000000000001". */
export const id = (word, n = 0) => word + String(n).padStart(16 - word.length, "0");
export const PLAYER = { a: id("playerA"), b: id("playerB"), c: id("playerC"), d: id("playerD") };
export const HERO = n => id("hero", n);

/** (The GM made them all, and Foundry writes whoever makes an actor into it as its owner.) */
const actor = t => ({ _id: t.actorId, ...(t.summonedBy ? { flags: { dnd5e: { summon: { origin: `Actor.${t.summonedBy}.Item.${id("spell")}` } } } } : {}), name: t.name, type: t.type ?? "character", ownership: { default: 0, [CHIEF]: 3, ...Object.fromEntries([t.owner, PLAYER[t.also]].filter(Boolean).map(o => [o, 3])) },
  system: { ...(t.body ? { traits: { size: t.body } } : {}), ...(t.creature ? { details: { type: { value: t.creature } } } : {}), attributes: { hp: { value: t.hp ?? 10, max: t.thing === "prop" ? 0 : 10 }, movement: { speeds: { walk: String(t.walk ?? 30), ...(t.fly ? { fly: "60" } : {}) } } } },
  effects: (t.statuses ?? []).map((s, i) => ({ _id: id("effect", i + 1), name: s, statuses: [s] })) });
/** What is no creature: `thing`: "loot" (an Item Piles container), "corpse" (a dead one pentaryn-dropbin made a pile of), "prop" (an npc without hit points: a marker, an area). */
const pile = type => ({ "item-piles": { data: { enabled: true, type } } }), THING = { loot: pile("container"), corpse: { ...pile("pile"), "pentaryn-dropbin": { corpse: true } } };
const token = t => ({ _id: t._id, name: t.name, actorId: t.actorId, actorLink: !t.unlinked, x: t.x, y: t.y, width: t.size ?? 1, height: t.size ?? 1, disposition: t.disposition ?? 1,
  displayName: 30, hidden: !!t.hidden, locked: !!t.locked, level: t.up ? UPPER : LEVEL, ...(t.up ? { elevation: 10 } : {}), ...(t.fly ? { movementAction: "fly", elevation: 10 } : {}), ...(t.high ? { elevation: t.high } : {}), sight: { enabled: true, range: 0 }, flags: THING[t.thing] ?? {} });
/** What a region that reacts to tokens does (`react`), on the page of whoever moves one in; core cuts any way across it there and that page sends the rest. */
const REACT = {
  /** Nothing anybody sees: the way is only cut. */
  bell: "",
  /** The walk ends there, as a trap's would. */
  trap: "if (event.user.isSelf) event.data.token.stopMovement();",
  /** The walk waits there a moment and goes on. */
  door: "if (!event.user.isSelf) return; const go = event.data.token.pauseMovement(); await new Promise(r => setTimeout(r, 700)); await go?.();",
};
/**
 * A region over whole squares `at`: [row, col, rows, cols]: `teleport` to another region's name, `terrain`: a multiple of
 * the walking cost, or `react`: bell, trap or door (above), as a token walks in; `hidden`: from players.
 */
const region = ({ name, at: [row, col, h, w], teleport, terrain, react, hidden }, i, G) => ({ _id: id("region", i + 1), name, levels: [LEVEL], ...(hidden ? { hidden } : {}), shapes: [{ type: "rectangle", x: col * G, y: row * G, width: w * G, height: h * G }],
  behaviors: [...(teleport ? [{ _id: id("behavior", i + 1), type: "teleportToken", system: { destinations: [`Scene.${SCENE}.Region.${id("region", teleport)}`], placement: "center" } }] : []),
    ...(terrain ? [{ _id: id("behavior", i + 1), type: "modifyMovementCost", system: { difficulties: { walk: terrain } } }] : []),
    ...(react ? [{ _id: id("behavior", i + 1), type: "executeScript", system: { events: ["tokenMoveIn"], source: REACT[react] } }] : [])] });
const scene = (_id, name, active, { width, height, padding = 0, grid = 100, tokenVision = false, regions = [] }, walls = [], tokens = []) => ({
  _id, name, active, navigation: true, width, height, padding, tokenVision, grid: { type: 1, size: grid, distance: 5, units: "ft" }, environment: { globalLight: { enabled: true } },
  levels: tokens.some(t => t.up) ? [{ _id: LEVEL, name: "Ground", elevation: { bottom: 0, top: 10 } }, { _id: UPPER, name: "Upper", elevation: { bottom: 10, top: 20 } }] : [{ _id: LEVEL, name: "Ground" }], walls: walls.map((w, i) => ({ _id: w._id ?? id("wall", i + 1), ...w })), tokens: tokens.map(token),
  regions: regions.map((r, i) => region(r, i, grid)) });

/** The world's settings where characters are pinned (pages are made ready for these: copies.mjs). */
export const PINNING = { "pentaryn-pins.pinning": true };

/**
 * `heroes`: [{ name, owner, also (a second owner's letter), x, y, size, disposition, type, hidden, locked, statuses, walk, follow, body: "sm" (its size on the sheet), creature:
 * "ooze" (an npc's type) }] in scene pixels; `walls`:
 * wall data. The four of PLAYER, and any other owner named by user id, are users: Trusted players, each with the first
 * hero of theirs as their character. `follow`: { a: false } a player's lone wolf; `party`: names in dnd5e's primary party;
 * `settings`: { "pentaryn-movement.partyMoves": "gm" }; `regions`: see region above. `pins`: each player's first hero is
 * pinned to him (pentaryn-pins on), and what else he owns was summoned by it, as the new core's rules ask; `follow` then
 * holds modes: { c: "ask", d: "never" }.
 */
export function world({ heroes = [], walls = [], follow = {}, party = null, settings = {}, pins = false, ...size }) {
  const list = heroes.map((h, i) => ({ ...h, owner: PLAYER[h.owner] ?? h.owner, _id: HERO(i + 1), actorId: id("actor", i + 1) })), first = o => list.find(h => h.owner === o);
  if (pins) for (const h of list) if (h.owner && first(h.owner) !== h) h.summonedBy = first(h.owner).actorId;
  const owners = [...new Set([...Object.values(PLAYER), ...list.map(h => h.owner).filter(Boolean)])].sort();
  const group = party && { _id: id("party"), name: "The party", type: "group", system: { members: party.map(n => ({ actor: list.find(h => h.name === n).actorId })) } };
  // The first keeps dnd5e from starting its one-off migration at the first login.
  const stored = { "dnd5e.systemMigrationVersion": "99.0.0", ...(group ? { "dnd5e.primaryParty": { actor: group._id } } : {}), ...(pins ? PINNING : {}), ...settings };
  return {
    Setting: Object.entries(stored).map(([key, value], i) => ({ _id: id("setting", i + 1), key, value: JSON.stringify(value) })),
    User: [{ _id: GM, name: "Claude", role: 3 }, { _id: CHIEF, name: "Chief", role: 4 }, { _id: HELPER, name: "Helper", role: 3 },
      ...owners.map(o => ({ _id: o, name: o.replace(/0+$/, ""), role: 2, character: first(o)?.actorId ?? null,
        flags: { ...(letterOf(o) in follow ? { "pentaryn-movement": { follow: follow[letterOf(o)] } } : {}), ...(pins && first(o) ? { "pentaryn-pins": { actor: first(o).actorId } } : {}) } }))],
    Actor: [...list.map(actor), ...(group ? [group] : [])],
    Scene: [scene(SCENE, "Table", true, size, walls, list), scene(ELSEWHERE, "Elsewhere", false, { width: 1000, height: 1000 })],
  };
}
export const letterOf = user => Object.keys(PLAYER).find(k => PLAYER[k] === user) ?? user;

/** The map with more walls and doors in it. */
function withLines(map, lines) {
  if (!lines.length) return map;
  const walls = lines.map(({ line: [r0, c0, r1, c1], name, heights, ...w }, i) => ({ _id: id("line", i + 1), c: [c0, r0, c1, r1].map(v => Math.round(v * map.grid)), name, ...w, ...(heights ? { flags: { "wall-height": { bottom: heights[0], top: heights[1] } } } : {}) }));
  return { ...map, walls: [...map.walls, ...walls.map(({ name, ...w }) => w)], doors: { ...map.doors, ...Object.fromEntries(walls.filter(w => w.name).map(w => [w.name, w._id])) } };
}

/**
 * A map with people in it: { map, tokens, world }. `at`: { "Hero 4": [row, col] } puts tokens elsewhere; `heroes`: how
 * many heroes sit there; `without` / `only`: names; `change`: { "Hero 8": { size: 2 } } any token field; `doors`:
 * { carpet: 0 } door states by name (or `{ all: 1 }`); `add`: [{ name, owner, at: [row, col], ... }] more tokens;
 * `lines`: more walls, anywhere: [{ line: [row, col, row, col] (corners of squares, fractions too), name, door (2: a secret
 * one), ds, dir, heights: [bottom, top] (Wall Height's) }]; the rest goes to `world`.
 */
export function worldOf(spec, { at = {}, heroes = Infinity, without = [], only = null, change = {}, doors = {}, add = [], lines = [], vision = false, ...rest } = {}) {
  const map = withLines(mapOf(spec), lines), G = map.grid;
  const state = w => { const name = Object.keys(map.doors).find(k => map.doors[k] === w._id && k in doors); return name ? doors[name] : doors.all ?? w.ds; };
  const tokens = [...map.tokens, ...add.map(({ at: [row, col], ...t }) => ({ x: col * G, y: row * G, ...t }))].filter(t => !without.includes(t.name) && (!only || only.includes(t.name)) && !(+t.name.match(/^Hero (\d+)$/)?.[1] > heroes))
    .map(t => ({ ...t, ...(at[t.name] ? { x: at[t.name][1] * G, y: at[t.name][0] * G } : {}), ...change[t.name] }));
  return { map, tokens, world: world({ grid: G, width: map.width, height: map.height, padding: map.padding, tokenVision: vision, walls: map.walls.map(w => (w.door ? { ...w, ds: state(w) } : w)), heroes: tokens, regions: map.regions, ...rest }) };
}

/* ── the vault, by hand ────────────────────────────────────────────────── */

/** The top left (px) of the vault's square (row, col), and the centre of the square there: where a hand points. */
export const square = (row, col) => ({ x: col * G, y: row * G });
export const centre = p => ({ x: p.x + G / 2, y: p.y + G / 2 });
export const DOOR = VAULT_DOORS;
/** Rooms the live matrix walks to. */
export const ROOM = { nw: square(11, 16), carpet: square(39, 12), ne: square(16, 33) };

/** The heroes only: `at`: { heroNumber: square() }, `heroes`: how many, `doors`: "real" or "open". */
export function vaultWorld({ at = {}, heroes = 8, doors = "real" } = {}) {
  const all = mapOf(`vault:${doors}`).tokens.map(t => t.name);
  return worldOf(`vault:${doors}`, { heroes, without: all.filter(n => n.startsWith("MT")), change: Object.fromEntries(Object.entries(at).map(([n, p]) => [`Hero ${n}`, p])) }).world;
}
