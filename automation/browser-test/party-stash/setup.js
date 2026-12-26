// Party stash suite: create the suite's own users, heroes and scenes. Body of an async function (eval-js, a GM console, or the runner's GM page).
// Idempotent. Creates or repairs ONLY documents with the ids below (all start "zzStash" or "00zzStash", all named "ZZ Stash ..."). Returns { ok, ... }.
// First run: as the headless GM through mcp__foundry__eval-js (the runner logs in as "ZZ Stash GM", which this creates). Reset per case is reset.js; removal is teardown.js.
// LAYOUT and wallsOf are the single source of the test geometry: geometry-check.mjs reads them from between the markers.

/*LAYOUT-BEGIN*/
const LAYOUT = {
  prefix: "ZZ Stash",
  users: {
    A: { id: "zzStashPlayer00A", name: "ZZ Stash A", hero: "zzStashHero0000A", heroName: "ZZ Stash Hero A", token: "zzStashToken000A", color: "#c0392b" },
    B: { id: "zzStashPlayer00B", name: "ZZ Stash B", hero: "zzStashHero0000B", heroName: "ZZ Stash Hero B", token: "zzStashToken000B", color: "#2980b9" },
    C: { id: "zzStashPlayer00C", name: "ZZ Stash C", hero: "zzStashHero0000C", heroName: "ZZ Stash Hero C", token: "zzStashToken000C", color: "#27ae60" },
    D: { id: "zzStashPlayer00D", name: "ZZ Stash D", hero: "zzStashHero0000D", heroName: "ZZ Stash Hero D", token: "zzStashToken000D", color: "#8e44ad" },
    E: { id: "zzStashPlayer00E", name: "ZZ Stash E", hero: "zzStashHero0000E", heroName: "ZZ Stash Hero E", token: "zzStashToken000E", color: "#d35400" },
  },
  // gm sorts after the headless bot's id (it never becomes the active GM while the bot is online); gm0 sorts before it (the active GM of L13a)
  gm: { id: "zzStashGMaster01", name: "ZZ Stash GM" },
  gm0: { id: "00zzStashGMast00", name: "ZZ Stash GM0" },
  scenes: {
    // floor: rectangles of squares [col0, row0, col1, row1], inclusive; every other square is rock behind walls.
    // The corridor is one square wide and Z-shaped: leg 1 east (row 2), leg 2 south (col 9), leg 3 east (row 8). Room for E west of leg 1, a niche east of corner 1.
    cellar: {
      id: "zzStashScene0001", name: "ZZ Stash Cellar", cols: 24, rows: 14,
      floor: [[0, 2, 1, 2], [2, 2, 9, 2], [9, 2, 9, 8], [9, 8, 19, 8], [10, 2, 11, 2]],
      doors: { dE: [[2, 2], [2, 3]], d1: [[9, 5], [10, 5]], d2: [[13, 8], [13, 9]] },
    },
    loft: { id: "zzStashScene0002", name: "ZZ Stash Loft", cols: 12, rows: 8, floor: [[1, 1, 10, 6]], doors: {} },
  },
  // squares [col, row]
  spots: {
    cellar: { A: [3, 2], B: [9, 2], C: [9, 8], D: [15, 8], E: [1, 2], niche: [11, 2], pile: [4, 2], chest: [5, 2], pile2: [6, 2], far: [18, 8], D12: [12, 8] },
    loft: { A: [2, 2], B: [3, 2], C: [5, 2], D: [6, 2], E: [8, 4] },
  },
  grid: 100,
};
/*LAYOUT-END*/

/*WALLS-BEGIN*/
// The wall segments (pixels) of one LAYOUT scene: every edge between floor and rock, merged into long runs, plus the doors.
function wallsOf(scene, grid) {
  const floor = new Set();
  for (const [c0, r0, c1, r1] of scene.floor) for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) floor.add(`${c},${r}`);
  const doorKeys = new Set(Object.values(scene.doors).map(([a, b]) => `${a}|${b}`));
  const h = new Map(), v = new Map(); // h: row line y -> [cols], v: column line x -> [rows]
  const add = (map, line, at) => { if (!map.has(line)) map.set(line, new Set()); map.get(line).add(at); };
  for (const key of floor) {
    const [c, r] = key.split(",").map(Number);
    if (!floor.has(`${c},${r - 1}`)) add(h, r, c);
    if (!floor.has(`${c},${r + 1}`)) add(h, r + 1, c);
    if (!floor.has(`${c - 1},${r}`)) add(v, c, r);
    if (!floor.has(`${c + 1},${r}`)) add(v, c + 1, r);
  }
  const out = [];
  const runs = (map, horizontal) => {
    for (const [line, set] of map) {
      const at = [...set].sort((a, b) => a - b);
      let start = at[0], prev = at[0];
      for (let i = 1; i <= at.length; i++) {
        if (at[i] === prev + 1) { prev = at[i]; continue; }
        const c = horizontal ? [start, line, prev + 1, line] : [line, start, line, prev + 1];
        out.push({ c: c.map(n => n * grid), door: 0, ds: 0 });
        start = prev = at[i];
      }
    }
  };
  runs(h, true);
  runs(v, false);
  for (const [name, [a, b]] of Object.entries(scene.doors)) {
    if (!doorKeys.has(`${a}|${b}`)) continue;
    out.push({ c: [a[0] * grid, a[1] * grid, b[0] * grid, b[1] * grid], door: 1, ds: 0, name });
  }
  return out;
}
/*WALLS-END*/

if (!game.user.isGM) return { ok: false, error: "GM only" };
if (game.world.id === undefined) return { ok: false, error: "no world" };
for (const id of ["pentaryn-stash", "pentaryn-pins", "pentaryn-dropbin", "item-piles"]) {
  if (!game.modules.get(id)?.active) return { ok: false, error: `module ${id} is not active` };
}
const L = LAYOUT;
const notes = [];

// users: player role for A to E, Assistant GM for the two GM logins; no password
const wantUsers = [...Object.values(L.users).map(u => ({ ...u, role: CONST.USER_ROLES.PLAYER })), { ...L.gm, role: CONST.USER_ROLES.ASSISTANT }, { ...L.gm0, role: CONST.USER_ROLES.ASSISTANT }];
for (const u of wantUsers) {
  const have = game.users.get(u.id);
  if (have) {
    if (have.name !== u.name) return { ok: false, error: `user id ${u.id} is taken by ${have.name}` };
    continue;
  }
  if (game.users.getName(u.name)) return { ok: false, error: `a user named ${u.name} exists with another id` };
  await User.create({ _id: u.id, name: u.name, role: u.role, password: "", color: u.color ?? "#7f8c8d" }, { keepId: true });
}

// scenes: no background, no token vision (reach never depends on it), players may view and switch to them
const playerIds = Object.values(L.users).map(u => u.id);
for (const s of Object.values(L.scenes)) {
  let scene = game.scenes.get(s.id);
  if (!scene) {
    if (game.scenes.getName(s.name)) return { ok: false, error: `a scene named ${s.name} exists with another id` };
    scene = await Scene.create({
      _id: s.id, name: s.name, navigation: true, padding: 0, width: s.cols * L.grid, height: s.rows * L.grid,
      grid: { type: CONST.GRID_TYPES.SQUARE, size: L.grid, distance: 5, units: "ft" },
      tokenVision: false, fog: { mode: CONST.FOG_EXPLORATION_MODES?.DISABLED ?? 0 },
      ownership: { default: 0, ...Object.fromEntries(playerIds.map(id => [id, 2])) },
      flags: { world: { zzStash: LAYOUT } },
    }, { keepId: true });
  } else await scene.update({ "flags.world.zzStash": _replace(LAYOUT), ownership: { default: 0, ...Object.fromEntries(playerIds.map(id => [id, 2])) } });
  if (scene.walls.size) await scene.deleteEmbeddedDocuments("Wall", scene.walls.map(w => w.id));
  const N = CONST.WALL_SENSE_TYPES.NORMAL;
  await scene.createEmbeddedDocuments("Wall", wallsOf(s, L.grid).map(w => ({ c: w.c, door: w.door, ds: w.ds, sight: N, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, light: N, sound: N, flags: w.name ? { world: { zzDoor: w.name } } : {} })));
}

// heroes: one linked character per player, owned by that player and assigned to them; noLedger: nothing they lose gets into dropbin's ledger
for (const u of Object.values(L.users)) {
  let actor = game.actors.get(u.hero);
  if (!actor) {
    if (game.actors.getName(u.heroName)) return { ok: false, error: `an actor named ${u.heroName} exists with another id` };
    actor = await Actor.create({
      _id: u.hero, name: u.heroName, type: "character", img: "icons/svg/mystery-man.svg",
      ownership: { default: 0, [u.id]: 3 },
      system: { abilities: { str: { value: 10 } }, traits: { size: "med" } },
      prototypeToken: { name: u.heroName, actorLink: true, lockRotation: true, disposition: 1, sight: { enabled: false } },
      flags: { "pentaryn-dropbin": { noLedger: true } },
    }, { keepId: true });
  } else await actor.update({ "flags.pentaryn-dropbin.noLedger": true });
  await game.users.get(u.id).update({ character: actor.id });
}
return { ok: true, users: wantUsers.map(u => u.name), scenes: Object.values(L.scenes).map(s => s.name), heroes: Object.values(L.users).map(u => u.heroName), activeGM: game.users.activeGM?.name ?? null, notes };
