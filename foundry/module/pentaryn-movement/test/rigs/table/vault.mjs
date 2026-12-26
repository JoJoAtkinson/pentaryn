/**
 * The Flooded Dwarven Vaults, the map most named cases are played on. It was bought, so none of it is in this repo: its
 * walls are read from the world on this machine (../realmaps/sources.mjs), once a process. What is ours is here: the
 * size, how the doors stood when the cases were written (whoever plays opens and shuts them), and who sits where.
 * Where the world is not installed, or a wall was changed since the cases were made, whoever asks for the walls gets a
 * NotHere: such a case is not run, neither passed nor failed, and the page names it.
 */
import { MAPS } from "../realmaps/asks.mjs";
import { readScene } from "../realmaps/sources.mjs";

/** Something this machine lacks: `what` in words. */
export class NotHere extends Error { constructor(what) { super(what); this.what = [what]; } }

export const GRID = 150;
/** Every door as it stood, in the scene's own order (the dice of made.mjs go by it): 0 shut, 1 open, 2 locked. */
const STOOD = {
  POdez93kAJN59XWw: 1, CIcrKBk7Mr1xvnBa: 1, eFXTqeSsQ3YaALm7: 1, jRnCxEVTeyR9EDb8: 1, "8ncWspXdDrBjAnf8": 2, "5IllErtiuB4YhSOt": 0, ByfeTKiP22qj1roP: 2, FmPrbnbvBq28KUrx: 2, gVKEGPXVEOlB0HlD: 2, xFZuTZ6BpWICD9UC: 2, SCVOmkCsLv2YxF7o: 2,
};
export const DOOR_IDS = Object.keys(STOOD);
/** The doors the cases name. */
export const VAULT_DOORS = { carpet: "5IllErtiuB4YhSOt", stairW: "xFZuTZ6BpWICD9UC", stairE: "SCVOmkCsLv2YxF7o", neN: "8ncWspXdDrBjAnf8", neS: "ByfeTKiP22qj1roP" };
/** The live matrix's home: the hall, two heroes to a player (Hero 4 off (33, 20), a pocket no route leaves). */
const HOME = [["a", 34, 20], ["a", 34, 22], ["c", 34, 21], ["c", 35, 20], ["b", 33, 21], ["b", 34, 23], ["d", 33, 23], ["d", 33, 22]];

/** What readScene found, for these cases: { walls } as the doors stood then, or { why } they cannot be played on it. */
export function fit(got, print) {
  if (got.error) return { why: `the vault: ${got.error}` };
  if (got.print !== print) return { why: "the vault: its walls were changed since the cases were made" };
  return { walls: got.walls.map(w => ({ ...w, ds: STOOD[w._id] ?? 0 })) };
}
let read = null;
/** (VAULT_WORLD: another world to look in, for a test of what happens without it.) */
const look = () => fit(readScene({ ...MAPS.VAULT, ...(process.env.VAULT_WORLD ? { source: process.env.VAULT_WORLD } : {}) }), MAPS.VAULT.print);
/** Why the vault cannot be played on here, or null. A test passes it as `skip`. A process that copies itself asks before it does. */
export const noVault = () => (read ??= look()).why ?? null;
/** What `make` gives, or null where it needs the vault and there is none. */
export const ifHere = make => { try { return make(); } catch (err) { if (err instanceof NotHere) return null; throw err; } };
/** Its walls as [{ _id, c, move, dir, door, ds }], c in scene pixels, in the scene's order. Throws NotHere. */
export function vaultWalls() {
  if (noVault()) throw new NotHere(read.why);
  return read.walls;
}

/** The map for the table (maps.mjs). Its walls are looked for when somebody asks for them. */
export function vaultMap(doors = "real") {
  return {
    name: `vault:${doors}`, grid: GRID, width: 4500, height: 6000, padding: 0.25,
    get walls() { return vaultWalls().map(w => ({ ...w, ds: w.door && doors === "open" ? 1 : w.ds })); },
    doors: { ...Object.fromEntries(DOOR_IDS.map(id => [id, id])), ...VAULT_DOORS },
    points: {},
    tokens: [...HOME.map(([owner, row, col], i) => ({ name: `Hero ${i + 1}`, owner, x: col * GRID, y: row * GRID })),
      ...Array.from({ length: 16 }, (_, i) => ({ name: `MT ${i + 1}`, owner: null, x: 8 * GRID, y: (19 + i) * GRID }))],
  };
}
