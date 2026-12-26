/**
 * Pentaryn Portal Cards — ADAPTER: Foundry documents ↔ the plain data portals-core reads, and the
 * GM's scene writes (snapshot, region move, party teleport, linking).
 *
 * The only file that touches game.itempiles. May import core and lib only; the setting reader and
 * the module's log arrive through configureSceneAdapter() (called by the entry at evaluation,
 * before any hook can fire).
 */

import { MODULE, FLAG_SCOPE, SNAP_DIR, esc, cardData, dialogIdParts, cropWindow, translateShapes, blockingWallCoords, tokenBox, boxCentre,
  occupiedBy, crowded, isAoeHandle, summonerActorId, playerOwners, isPC, isScenery, partySelection, ringSpots, wallBlocker, assignSpots,
  partyPreview, hasDestination, withoutDestination, displaceOptions, followersOf, heldCompanions, elevationOnLevel, carriedLevel, edgeGap, feetPerSquare, reachFeet, SHARED_REACH_FT,
  TELEPORT_TYPE, NEW_TELEPORT_BEHAVIOR } from "./portals-core.mjs";
import { fail } from "./lib/errors.mjs";
import { flagPath } from "./lib/flags.mjs";
import { rootActorId } from "./lib/root-actor.mjs";
import { pullCandidates, sourceLevel, usersToPull } from "./lib/pull-rule.mjs";

const deps = { setting: () => undefined, log: null, emit: null };

/** The entry hands over the setting reader, the module's one log and its event emitter (kit emitter over HOOKS). */
export function configureSceneAdapter({ setting, log, emit } = {}) {
  if (setting) deps.setting = setting;
  if (log) deps.log = log;
  if (emit) deps.emit = emit;
}

/* -------------------------------------------- */
/*  Cards and destinations                      */
/* -------------------------------------------- */

/** Card data for one destination region, with fallbacks (core cardData); null for no region. */
/**
 * ROB-6 [declared]: the legacy rows take a document or its uuid string, as snapshot does. A string
 * resolves through fromUuidSync; one that names no `documentName` → null, with a log warning.
 * Anything that is not a string passes through untouched.
 */
export function docOf(docOrUuid, documentName, row) {
  if (typeof docOrUuid !== "string") return docOrUuid;
  let doc = null;
  try { doc = fromUuidSync(docOrUuid); } catch (err) { deps.log?.debug(`${row}: fromUuidSync`, err); }
  if (doc?.documentName === documentName) return doc;
  deps.log?.warn(`${row}: no ${documentName} at ${docOrUuid}`);
  return null;
}

export function cardFor(regionOrUuid) {
  const region = docOf(regionOrUuid, "Region", "cardFor");
  if (!region) return null;
  const scene = region.parent;
  return cardData({
    flags: region?.flags?.[MODULE],
    uuid: region.uuid,
    sceneNavName: scene?.navName, sceneName: scene?.name, sceneThumb: scene?.thumb,
    regionName: region.name
  });
}

/** The core dialog's id is `dialog-<behaviorUuid>-<tokenId>`: → its teleport behavior, or null. */
export function behaviorOf(app) {
  const parts = dialogIdParts(app?.id ?? "");
  if (!parts) return null;
  const behavior = fromUuidSync(parts.behaviorUuid);
  return behavior?.type === TELEPORT_TYPE ? behavior : null;
}

export function teleportBehaviors(region) {
  return region.behaviors.filter(b => b.type === TELEPORT_TYPE && !b.disabled);
}

/** Core 14.368+ stores a same-scene destination relative to its behavior; resolve against it. */
export const toAbsolute = behavior => u => foundry.utils.parseUuid(u, { relative: behavior })?.uuid ?? null;

/** One behavior's destination regions, resolved relative to it (core 14.368+), in order; unresolvable entries dropped. */
export const behaviorDestinations = behavior =>
  [...(behavior.system.destinations ?? [])].map(u => fromUuidSync(u, { relative: behavior })).filter(Boolean);

export function destinationsOf(region) {
  const out = [];
  for (const b of teleportBehaviors(region)) for (const d of behaviorDestinations(b)) out.push({ region: d, behavior: b });
  return out;
}

/**
 * The one "revealed" rule (EXT-1): every enabled teleport behavior with at least one resolvable
 * destination — what a player can actually travel through — is revealed. A stub with nowhere to go
 * does not count. The card's hint and switch, the badge and inspect() all read this.
 */
export function passageRevealed(region) {
  return destinationsOf(region).every(d => d.behavior.system.revealed);
}

/* -------------------------------------------- */
/*  Snapshot: crop the scene art around a region */
/* -------------------------------------------- */

/**
 * Crop the destination scene's background around a region and save it as the card image.
 * Reads the background file directly (not the canvas), so it works for any scene — including
 * one nobody is viewing — and shows the art as drawn, not as darkness and vision render it.
 *
 * @param {RegionDocument|string} regionOrUuid
 * @param {{squaresWide?: number, squaresHigh?: number}} [opts]  Size of the window, in grid squares.
 */
export async function snapshot(regionOrUuid, { squaresWide = 8, squaresHigh = 5 } = {}) {
  if (!game.user.isGM) return null;
  const region = typeof regionOrUuid === "string" ? fromUuidSync(regionOrUuid) : regionOrUuid;
  const scene = region?.parent;
  // v14: the art is on the scene's Levels (Scene#background is a deprecated shim reading firstLevel).
  const src = scene?.firstLevel?.background?.src;
  if (!src) { ui.notifications.warn(_loc("PENTARYN_PORTALS.Notify.NoBackground")); return null; }

  const b = region.bounds ?? region.object?.bounds;
  const shape = region.shapes?.[0];
  const { x: cx, y: cy } = boxCentre(b ?? { x: shape?.x ?? 0, y: shape?.y ?? 0, width: shape?.width ?? 0, height: shape?.height ?? 0 });

  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => resolve(i);
    i.onerror = cause => reject(new Error(`portal snapshot: cannot load ${src}`, { cause }));
    i.src = src;
  });
  const { x, y, w, h, outW, outH, mx, my, markR } = cropWindow({
    cx, cy, dims: scene.dimensions, natural: { w: img.naturalWidth, h: img.naturalHeight }, squaresWide, squaresHigh });
  const c = document.createElement("canvas");
  c.width = outW; c.height = outH;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, x, y, w, h, 0, 0, outW, outH);
  // Mark the arrival square so the thumbnail says *where*, not just *what*.
  ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(mx, my, markR, 0, Math.PI * 2); ctx.stroke();

  const blob = await new Promise(r => c.toBlob(r, "image/webp", 0.88));
  // ROB-1: no blob, or an upload that answers without a path, is a failure — warn, write nothing.
  const failed = () => {
    deps.log?.warn("snapshot upload failed");
    ui.notifications.warn(_loc("PENTARYN_PORTALS.Notify.SnapshotFailed"));
    return null;
  };
  if (!blob) return failed();
  const name = `${scene.id}-${region.id}.webp`;
  const FP = foundry.applications.apps.FilePicker.implementation;
  // An existing folder is the normal case; anything else (a permission failure) is worth a line.
  await FP.createDirectory("data", SNAP_DIR).catch(err => {
    if (!/EEXIST|exists/i.test(err?.message ?? "")) deps.log?.warn("create dir", err);
  });
  const res = await FP.upload("data", SNAP_DIR, new File([blob], name, { type: "image/webp" }), {}, { notify: false });
  const path = res?.path;
  if (!path) return failed();
  // Cache-bust so a re-snapshot shows immediately.
  await region.update({ [flagPath(FLAG_SCOPE, "img")]: `${path}?v=${Date.now().toString(36)}` });
  return path;
}

/* -------------------------------------------- */
/*  Moving a travel spot                        */
/* -------------------------------------------- */

/**
 * Move a travel spot by (dx, dy), snapped so its bounds' corner lands on the grid. Every shape
 * moves together, and so does any travel-glyph tile tagged with this region's id.
 * @returns {Promise<boolean|null>} true when it wrote; false when the snap left it where it was
 *   (the caller redraws the badge it dragged); null with no shapes or no bounds
 */
export async function moveRegionDocs(region, dx, dy) {
  const scene = region.parent;
  // Snap the region's BOUNDS, not a shape's x/y: in v14 a rectangle shape's x/y is its centre,
  // so snapping that to a grid vertex leaves the square half a cell off.
  const bounds = region.bounds;
  if (!region.shapes.length || !bounds) return null;
  const ox = bounds.x, oy = bounds.y;
  const snapped = scene.grid.getSnappedPoint({ x: ox + dx, y: oy + dy }, { mode: CONST.GRID_SNAPPING_MODES.TOP_LEFT_VERTEX });
  const sx = snapped.x - ox, sy = snapped.y - oy;
  if (!sx && !sy) return false;
  const shapes = translateShapes(region.shapes.map(sh => sh.toObject?.() ?? foundry.utils.deepClone(sh)), sx, sy);
  await region.update({ shapes });
  const tiles = scene.tiles.filter(t => t.flags?.pentaryn?.travel?.regionId === region.id);
  if (tiles.length) await scene.updateEmbeddedDocuments("Tile", tiles.map(t => ({ _id: t.id, x: t.x + sx, y: t.y + sy })));
  return true;
}

/* -------------------------------------------- */
/*  GM: move the whole party, and everyone's view */
/* -------------------------------------------- */

/**
 * GM only: go and look at a destination without moving anyone. Your view only; players stay put.
 * The destination's own badge (if it links back) is the way home, or the scene nav.
 */
export async function lookAt(regionOrUuid) {
  if (!game.user.isGM) return;
  const destRegion = docOf(regionOrUuid, "Region", "lookAt");
  if (!destRegion) return;
  const { x, y } = boxCentre(destRegion.bounds);
  if (canvas.scene?.id !== destRegion.parent.id) {
    await destRegion.parent.view(); // resolves once the new canvas is drawn
  }
  await canvas.animatePan({ x, y, scale: Math.max(canvas.stage.scale.x, 0.6), duration: 600 });
  // No canvas.ping here: pings broadcast, and a player on that scene would see the GM looking.
  ui.notifications.info(_loc("PENTARYN_PORTALS.Notify.Looking", { title: cardFor(destRegion).title }));
}

/* Who counts as party. The rules are pure (portals-core.mjs); this turns a TokenDocument into
 * the plain record they read. */

export function folderNames(actor) {
  const out = [];
  for (let f = actor?.folder; f; f = f.folder) out.push(f.name);
  return out;
}

/** The GM users' ids, once per pass (finding -36: recordOf used to scan the users per token). */
export const gmUserIds = () => game.users.filter(u => u.isGM).map(u => u.id);

/**
 * The plain record the party rules read (portals-core). Pass `{ gmIds }` when building many: the
 * second argument is an options object, so `tokens.map(recordOf)` (an index there) still works.
 *
 * Item Piles: `isValidItemPile(actor)` with no flag fallback, unlike pentaryn-aoe's resolve.mjs
 * (token document, falls back to flags). Deliberate: aoe excludes creatures and tolerates a false
 * positive; portals must never leave a pile-PC behind. Unifying them is a decision for Joe.
 */
export function recordOf(t, { gmIds = gmUserIds() } = {}) {
  const a = t.actor;
  let pile = false;
  try { pile = !!(a && game.itempiles?.API?.isValidItemPile?.(a)); } catch (err) { deps.log?.debug("item piles check", err); }
  const actorId = a?.id ?? t.actorId ?? null;
  // a transformed token's summons name its ORIGINAL actor (review #4); only then, so a record keeps its shape
  const root = rootActorOf(t, a);
  return {
    id: t.id,
    name: t.name,
    actorId,
    ...(root && root !== actorId ? { rootActorId: root } : {}),
    type: a?.type ?? null,
    linked: !!t.actorLink,
    pile,
    excluded: !a || isScenery({ name: t.name, folders: folderNames(a) }) || isScenery({ name: a.name, folders: [] }),
    owners: playerOwners(a?.ownership, gmIds),
    summoner: summonerActorId(a?.getFlag?.("dnd5e", "summon.origin")),
    polymorphed: !!a?.getFlag?.("dnd5e", "isPolymorphed"),
    // pentaryn-aoe's area handle: owned by everyone, its area stays put (usability Area 8, L11).
    handle: isAoeHandle(t.flags, a?.flags),
    doc: t
  };
}

/**
 * Who follows whom is pentaryn-movement's to say ("Follow me" / "Stop following", summons by themselves): each record gets
 * `follows`, the ids of those of `leaders` it follows. A leader may be gone from the scene already. Without that module, or
 * one before 0.13, the records stay as they are and the owner rules hold.
 */
export function linked(records, leaders) {
  const of = globalThis.game?.pentaryn?.movement?.followersOf;
  if (typeof of !== "function") return records;
  for (const r of records) r.follows = [];
  for (const l of leaders) for (const id of of(l.doc)) records.find(r => r.id === id)?.follows.push(l.id);
  return records;
}

/**
 * pin-2026-10-gather.md §11: the reach test companionsOf asks for a SHARED companion in a single move —
 * `(t, leader) => boolean`, both records of tokens on `scene` (a leader may be its deleted source token:
 * its x, y and level are where it stood). True when they stand on the same level and their 5e distance
 * (reachFeet: adjacent = 5 ft, one empty square between = 10 ft; a diagonal square counts as one) is at
 * most SHARED_REACH_FT, in the scene's grid units (feetPerSquare: feet, metres converted; code review G3).
 */
export function reachTest(scene) {
  const g = scene.grid?.size ?? 100;
  const ft = feetPerSquare(scene.grid?.distance, scene.grid?.units);
  const levelOf = d => d?._source?.level ?? d?.level ?? initialOf(scene);
  return (t, leader) => {
    const a = t.doc, b = leader.doc;
    if (!a || !b || levelOf(a) !== levelOf(b)) return false;
    return reachFeet(edgeGap(tokenBox(a, g), tokenBox(b, g)), g, ft) <= SHARED_REACH_FT + 1e-6;
  };
}

/**
 * Everyone who travels when the GM moves the party: linked PCs, plus who follows one (pentaryn-movement);
 * without that module every token a player owns or a PC summoned (skeletons, familiars, Arcane Eye, steeds, transformed forms). Never item
 * piles, Markers or crowd.
 */
export function partyRecords(scene) {
  const gmIds = gmUserIds();
  const records = scene.tokens.map(t => recordOf(t, { gmIds }));
  return partySelection(linked(records, records.filter(isPC)));
}

/**
 * Top-left positions for `toks`, filled outward from (cx, cy) on `dest`: on the grid, except where
 * pentaryn-movement says that nothing holds them to it (no fight there). With `party`
 * (the partySelection records for `toks`, same order) each follower lands beside its PC.
 * Every token is tested by its whole footprint (portals-edge-2): a Large token never lands over a
 * stander or another arrival. `{ level }` counts only the standers on that level and the walls on
 * it (a wall with no levels is on every level): teleportToken, and carryTo's plain path when every
 * token arrives on one floor. Left out, every token and every wall counts.
 */
export function landingPlaces(dest, toks, cx, cy, party = null, { level } = {}) {
  const g = dest.grid.size;
  const onLevel = typeof level === "string";
  // Skip squares a wall cuts off from the landing (the pit wall, a cell's bars). Tested against
  // the destination's wall documents, because that scene may not be on the canvas.
  // core's own rule (CanvasDocument#includedInLevel: no levels = every level), not a copy of it (review R8)
  const walls = blockingWallCoords(onLevel ? dest.walls.filter(w => w.includedInLevel?.(level) !== false) : dest.walls);
  // Don't land on someone already standing there (the PC who just arrived, a guard); a square passed over gives no hidden one away.
  const moving = new Set(toks.map(t => t.id));
  const standing = dest.tokens.filter(t => !t.hidden && !moving.has(t.id) && (!onLevel || !t.level || t.level === level));
  const occupied = occupiedBy(standing.map(t => tokenBox(t, g)));
  const loose = game.pentaryn?.movement?.loose?.(dest, toks) ?? false;
  // toks[i]'s box centred on a ring spot, top-left on the grid unless loose: what is tested is what lands.
  const boxes = new Map();
  const boxAt = ({ x, y }, i) => {
    const k = `${i}|${x},${y}`;
    if (!boxes.has(k)) {
      const w = toks[i].width * g, h = toks[i].height * g;
      const p = { x: Math.round(x - w / 2), y: Math.round(y - h / 2) };
      const s = loose ? p : dest.grid.getSnappedPoint({ x: x - w / 2, y: y - h / 2 }, { mode: CONST.GRID_SNAPPING_MODES.TOP_LEFT_VERTEX });
      boxes.set(k, { x: s.x, y: s.y, w, h });
    }
    return boxes.get(k);
  };
  const clear = b => !occupied(b.x, b.y, b.w, b.h);
  const blocked = wallBlocker(walls);
  let spots;
  if (party?.length === toks.length) {
    // Spare squares let a follower pick one touching its PC, and cover the extra squares a big token fills.
    const n = toks.reduce((sum, t) => sum + Math.max(1, Math.ceil(t.width) * Math.ceil(t.height)), 0) + 8;
    const ring = ringSpots(cx, cy, g, n, { blocked, occupied });
    const fits = (s, i, out) => clear(boxAt(s, i)) && !crowded(boxAt(s, i), out.flatMap((o, j) => (o ? [boxAt(o, j)] : [])));
    spots = assignSpots(ring, party, { fits });
  } else {
    spots = ringSpots(cx, cy, g, toks.length, { blocked, occupied, footprint: (x, y, i) => boxAt({ x, y }, i) });
  }
  return toks.map((t, i) => { const b = boxAt(spots[i], i); return { x: b.x, y: b.y }; });
}

/** GM: move tokens to another scene around (cx, cy). Plain create + delete, no `replacements`, so
 *  this never re-triggers the follow hook (party.mjs). Each token's data is its own toObject() with
 *  the landing spot and what arrivals() gives it: `{ level }` (teleportToken) puts every token on
 *  that level; left out (bringFollowers, teleportParty) each lands on a level the destination has
 *  (carriedLevel: `preferLevel`, else its own id when the destination has it, else the destination's
 *  initial level). Carrying the source level id across left the token on no floor, and core then
 *  refused every move of it ("level must exist"). Its elevation is mapped onto the floor it lands on.
 *  A keepId create the server refuses with "already exists" rejects as it is: bringFollowers reads
 *  that as the GM-tab election, so a mover whose id the destination ALREADY held (a duplicated scene)
 *  is the caller's to filter out first (idClash; review L3).
 *  → the one floor every token landed on (a level id), or null when they landed on several, the
 *  destination has no levels, or there was nothing to carry (teleportParty pulls and views with it). */
export async function carryTo(toks, dest, cx, cy, party = null, { level, preferLevel = null } = {}) {
  if (!toks.length) return null;
  const from = toks[0].parent;
  const { onFloor, patch } = arrivals(toks, dest, { level, preferLevel });
  const places = landingPlaces(dest, toks, cx, cy, party, onFloor);
  await dest.createEmbeddedDocuments("Token", toks.map((t, i) => ({ ...t.toObject(), ...places[i], ...patch(i) })), { keepId: true });
  await from.deleteEmbeddedDocuments("Token", toks.map(t => t.id));
  return onFloor.level ?? null;
}

/** A scene's initial level id (else its first), or null. */
const initialOf = scene => scene.initialLevel?.id ?? scene.firstLevel?.id ?? null;

/** The level `t` stands on as `dest` sees it: its source level; with none, on its own scene, the initial
 *  level (core's own default, v14 TokenDocument#_initializeSource); null otherwise. */
const ownLevel = (t, dest) => t._source?.level ?? t.level ?? (t.parent === dest ? initialOf(dest) : null);

/**
 * Where each of `toks` arrives on `dest` (another scene, or its own), one rule for every mover
 * (review R3 / L2 / A2-1 / A2-5). `level` (teleportToken, already checked against `dest`): every
 * token lands on it. Left out (bringFollowers, teleportParty): carriedLevel — `preferLevel` when
 * `dest` has it, else the token's own level when `dest` has that id, else the initial level; a
 * scene with no levels (pre-v14 data) leaves the level alone.
 * → `{ onFloor, patch }`: `onFloor` is `{ level }` when every token lands on one floor (landing then
 * counts only that floor's standers and walls), else `{}` (every floor counts, as before);
 * `patch(i)` is the i-th token's `{ level?, elevation? }`: the level when it is given or changes, and
 * the elevation mapped onto the floor whenever the token changes floor or scene (elevationPatch).
 */
function arrivals(toks, dest, { level, preferLevel = null } = {}) {
  const given = typeof level === "string";
  const lv = toks.map(t => (given ? level : arrivalLevel(t, dest, preferLevel)));
  const floors = new Set(lv.map((l, i) => l ?? ownLevel(toks[i], dest)));
  const [one] = floors;
  const onFloor = floors.size === 1 && typeof one === "string" && dest.levels?.has?.(one) ? { level: one } : {};
  const patch = i => {
    if (!lv[i]) return {};
    const lift = elevationPatch(toks[i], dest, lv[i]);
    return given || lv[i] !== ownLevel(toks[i], dest) ? { level: lv[i], ...lift } : lift;
  };
  return { onFloor, patch };
}

/** The level a token lands on in `dest` by the plain rule (carriedLevel); null when `dest` has no levels (pre-v14 data). */
function arrivalLevel(t, dest, preferLevel) {
  const levels = dest.levels;
  if (!levels || typeof levels.has !== "function") return null;
  return carriedLevel(ownLevel(t, dest), { has: id => levels.has(id), preferred: preferLevel, initial: initialOf(dest) });
}

/** The movers whose token id `dest` already holds (a duplicated scene keeps token ids): a keepId create of
 *  them fails every time, so it is no race. None on the movers' own scene. */
export function idClash(toks, dest) {
  return toks.filter(t => t.parent !== dest && dest.tokens.has(t.id));
}

/** GM: tell the GM that `stuck` stayed behind because `dest` already holds their token ids (review L3). */
export function clashNotice(stuck, dest) {
  const names = stuck.map(t => t.name).join(", ");
  deps.log?.warn("token ids already on the destination", { scene: dest.id, ids: stuck.map(t => t.id) });
  ui.notifications.warn(_loc("PENTARYN_PORTALS.Notify.IdClash", { names, place: dest.navName || dest.name }));
}

/** The token's ROOT actor id (the kit's rule, shared with pentaryn-pins: review #11); `a` = its actor, already read. */
const rootActorOf = (t, a) => rootActorId({ actorId: a?.id ?? t.actorId ?? null, tokenOriginal: t.flags?.dnd5e?.originalActor,
  actorOriginal: a?.getFlag?.("dnd5e", "originalActor"), previousIds: a?.getFlag?.("dnd5e", "previousActorIds") });

/** `{ elevation }` mapped onto `level` of `dest` when that is another floor or another scene (elevationOnLevel);
 *  `{}` on its own floor. Two scenes' default levels share the id defaultLevel0000 but not their range
 *  (its top is 4 grid units, review A2-5), so another scene always maps. A token outside its own floor's
 *  range (flying, burrowing) keeps its height above the base, unclamped (review T1). */
function elevationPatch(t, dest, level) {
  const own = ownLevel(t, t.parent);
  if (dest === t.parent && own === level) return {};
  const to = dest.levels?.get?.(level);
  if (!to?.elevation || typeof to.clampElevation !== "function") return {};
  const from = t.parent?.levels?.get?.(own);
  const srcBase = from?.elevation?.base ?? 0;
  const srcClamp = typeof from?.clampElevation === "function" ? (e, d) => from.clampElevation(e, d) : null;
  return { elevation: elevationOnLevel(t.elevation, t.depth, srcBase, to.elevation.base, (e, d) => to.clampElevation(e, d), srcClamp) };
}

/* -------------------------------------------- */
/*  Who is pulled (pins rebuild 2026-10-17 §2)   */
/* -------------------------------------------- */

/*
 * core's Teleport Token pull rule is the kit's (lib/pull-rule.mjs: usersToPull over pullCandidates,
 * shared with pentaryn-pins — code review 2026-10-17 CR8), evaluated the way core does: AFTER the
 * carry, against the source scene, so the carried company is already off it (review R6: core's own
 * hop leaves the company behind for a tick and so does not pull an owner with a sighted familiar;
 * teleportToken carries it first, so it does — on purpose). core: teleport-token.mjs:212-236.
 */

/**
 * Fire `pentaryn-portals.prePull` (HOOKS.prePull, CR7) over `users` — once per pull site, only when
 * there is someone to leave out — and return who is left: a listener splices users out in place
 * (pentaryn-pins drops a player pinned to a token on another scene); a veto (false) leaves nobody.
 * A throwing listener is caught by Foundry's Hooks.call (logged, the rest still run). No emitter
 * configured (a bare import) → `users` unchanged.
 */
function filterPull(users, info) {
  if (!users.length || !deps.emit) return users;
  const list = [...users];
  return deps.emit("prePull", list, info) === false ? [] : list.filter(Boolean);
}

/**
 * GM, after a cross-scene carry: pull core's rule's users (as the prePull listeners leave them; the hook is told
 * the call's `gather`, null outside a gather) plus `pull` (the
 * caller's own, whatever the rule says) to `dest`, with core's view options `{ level,
 * controlledTokens }` — `level` the carried token's LANDED level (what core passes:
 * destinationToken._source.level), not the requested one. De-duplicated, inactive dropped (core's
 * pullUsers drops them too); no emit when nobody is left. `but` (a hero who came along, pullHeroes): only the
 * token's owners, those left out. → `[{ id, name }]` of the users pulled.
 */
function pullAfterCarry(token, from, dest, { hidden, srcLevel, pull = [], gather = null, but = null }) {
  const landed = sourceLevel(dest.tokens.get(token.id));
  const byRule = usersToPull(pullCandidates(token, from, game.users, srcLevel), { hidden, scene: from.id, level: srcLevel })
    .map(id => game.users.get(id)).filter(u => u?.active && (!but || token.testUserPermission(u, "OWNER") && !but.some(b => b.id === u.id)));
  // `gather`: this call's own opts.gather, a per-call mark (code review G6) — never a module-wide flag
  const kept = filterPull(byRule, { scene: dest, level: typeof landed === "string" ? landed : null,
    token: dest.tokens.get(token.id) ?? token, reason: "token", pull: [...pull], gather });
  const users = [...new Set([...kept, ...pull])].filter(u => u?.active);
  if (!users.length) return [];
  dest.pullUsers(users, { ...(typeof landed === "string" ? { level: landed } : {}), controlledTokens: [token.id] });
  return users.map(u => ({ id: u.id, name: u.name }));
}

/** The heroes among `records`, with what the pull must know of them from before the carry. */
export const heroesOf = records => records.filter(isPC).map(({ doc }) => ({ doc, hidden: !!doc.hidden, srcLevel: sourceLevel(doc) }));

/** GM, after a carry: each of `heroes` (heroesOf) who came along with another takes his own players' view with him. → `pulled` and those. */
export function pullHeroes(heroes, from, dest, { gather = null, pulled = [] } = {}) {
  for (const { doc, ...was } of heroes) pulled = [...pulled, ...pullAfterCarry(doc, from, dest, { ...was, gather, but: pulled })];
  return pulled;
}

/**
 * Build every region's polygon tree on `scene` before a `displace` move of its tokens (adjustments
 * core-region-polygon-tree-warm). Foundry v14.369: a displace waypoint is a teleport, and core's
 * teleport branch of RegionDocument#segmentizeMovementPath (#getTeleportationSegments → #testSamples,
 * client/documents/region.mjs:603) reads the private #polygonTree field directly, never through the
 * lazy `polygonTree` getter (region.mjs:71-72). Until something has read the getter — a canvas draw
 * of that scene does; a scene that is not drawn, or one whose grid-affected regions were just cleared
 * (_clearPolygonTree), has none — the whole update throws in TokenDocument#_preUpdate ("Cannot read
 * properties of undefined (reading 'testPoint')") and nothing moves: pins' gather of a player already
 * on the target scene failed so (live S20, on a GM page drawing another scene). Reading the getter
 * builds the tree core would have built; a region that cannot build one is logged and left alone.
 */
export function warmRegionTrees(scene) {
  for (const r of scene?.regions ?? []) {
    try {
      void r.polygonTree;
    } catch (err) {
      deps.log?.debug(`region ${r?.id}: polygonTree failed to build`, err);
    }
  }
}

/** GM: move `toks` on their own scene around (cx, cy) in ONE displace update, no animation: carryTo's
 *  rule for the level and elevation (arrivals), each waypoint carrying them (displaceOptions). */
export async function moveOnScene(toks, cx, cy, party, { level, preferLevel = null } = {}) {
  const scene = toks[0].parent;
  const { onFloor, patch } = arrivals(toks, scene, { level, preferLevel });
  const places = landingPlaces(scene, toks, cx, cy, party, onFloor);
  const updates = toks.map((t, i) => ({ _id: t.id, ...places[i], ...patch(i) }));
  warmRegionTrees(scene);   // core's displace (teleport) segmentizer needs every region's tree built
  await scene.updateEmbeddedDocuments("Token", updates, displaceOptions(updates));
}

/**
 * GM (teleportToken): move one token and, when it is a PC (a character, or polymorphed — the same
 * leader rule as party.mjs bringFollowers), its company to (x, y) on `dest`, its own scene or
 * another. The company is followersOf the PC, gathered before anything moves, exactly as portal
 * travel picks it (a shared companion within 10 ft of it, or with `gather` always), but with no portal check: this is a deliberate GM move, not a hop. A non-PC
 * moves alone. No canvas and no GM view (the bot calls this too, and has no canvas). On another
 * scene the move ends with ONE pull (pullAfterCarry): the users core's Teleport Token rule picks,
 * plus `pull` — the mover pulls the owner (pins rebuild 2026-10-17 §2) — and one for each hero in its company. The same scene never pulls:
 * core's same-scene rule pulls only a non-self mover, and this mover is a GM.
 * → `{ followers: [{ id, name }], moved, pulled: [{ id, name }], held? }` (`pulled` [] on the same scene;
 * absent on dryRun; `held` with `gather` only: the shared companions left for a later gathered
 * co-owner, heldCompanions — code review G5), `fail("REFUSED")` when a mover's id is already on the
 * destination (dryRun too), or `fail("CONFLICT")` when another session's keepId create won (the same
 * election bringFollowers relies on). Any other error rethrows. A move to another floor maps each
 * token's elevation onto it; landing counts only that floor's tokens and walls.
 * @param {TokenDocument} token  @param {Scene} dest
 * @param {{x: number, y: number, level: string|null}} to  the centre point and the resolved level
 * @param {{dryRun?: boolean, pull?: User[], gather?: {later: {user: string, token: string}[]}|null}} [opts]
 *   pull: resolved User documents (api.mjs validates); gather: teleportToken's opts.gather (api.mjs
 *   validates) — this move is one member of a pins gather (portals-core companionsOf, §11)
 */
export async function moveCompany(token, dest, { x, y, level }, { dryRun = false, pull = [], gather = null } = {}) {
  const from = token.parent;
  const gmIds = gmUserIds();
  const record = recordOf(token, { gmIds });
  const leads = record.type === "character" || record.polymorphed;
  // `leader`: assignSpots groups its company beside it even when it is not isPC (review #5)
  const lead = leads ? { ...record, leader: true } : record;
  // §11: a shared companion comes within 10 ft of the mover (reachTest), or in a gather with the last-moved owner
  const others = leads ? linked(from.tokens.filter(t => t.id !== token.id).map(t => recordOf(t, { gmIds })), [lead]) : [];
  const company = leads ? followersOf([lead], others, { near: reachTest(from), gather }) : [];
  const party = [lead, ...company];
  const toks = party.map(r => r.doc);
  const followers = company.map(r => ({ id: r.id, name: r.name }));
  // a gather: what waits for a later co-owner, so pins can still carry it if that move fails (G5)
  const held = gather ? { held: (leads ? heldCompanions([lead], others, { gather }) : []).map(r => ({ id: r.id, name: r.name })) } : {};
  // an id already on the destination (a duplicated scene) fails keepId every time: no race, so not CONFLICT
  const clash = idClash(toks, dest);
  if (clash.length) {
    return fail("REFUSED", `token id${clash.length > 1 ? "s" : ""} already on ${dest.name}: `
      + `${clash.map(t => `${t.name} (${t.id})`).join(", ")} (a duplicated scene keeps token ids: delete or re-create those)`);
  }
  if (dryRun) return { followers, moved: 0, ...held };
  if (dest === from) {
    await moveOnScene(toks, x, y, party, { level });
    return { followers, moved: toks.length, pulled: [], ...held };
  }
  // read before the carry: core evaluates its rule against the token's SOURCE level and visibility
  const hidden = !!token.hidden, srcLevel = sourceLevel(token), heroes = heroesOf(company);
  try {
    await carryTo(toks, dest, x, y, party, { level });
  } catch (err) {
    if (!/already exists/i.test(err?.message ?? "")) throw err;
    deps.log?.debug("teleportToken: another session moved it first", err);
    return fail("CONFLICT", "another session moved it first");
  }
  // the tokens have moved: a failing pull is warned, never reported as a failed move
  let pulled = [];
  try {
    pulled = pullAfterCarry(token, from, dest, { hidden, srcLevel, pull, gather });
    pulled = pullHeroes(heroes, from, dest, { gather, pulled });
  } catch (err) { deps.log?.warn("teleportToken: the pull failed (the move stands)", err); }
  return { followers, moved: toks.length, pulled, ...held };
}

/**
 * GM: who is about to move, before anything moves (usability Area 8, L11: an everyone-owned
 * scenery token joined the party silently). → true to go ahead; an empty party → warn and false
 * even with the setting off (portals-edge-4).
 */
export async function confirmParty(party, title) {
  if (!party.length) {
    ui.notifications.warn(_loc("PENTARYN_PORTALS.Party.Nobody"));
    return false;
  }
  if (!deps.setting("confirmPartyTeleport")) return true;
  const rows = partyPreview(party).map(r => `<li>${esc(r.name)}${r.follower
    ? ` <span class="ppt-follows">${r.leaderName
      ? _loc("PENTARYN_PORTALS.Party.LandsBeside", { name: esc(r.leaderName) })
      : _loc("PENTARYN_PORTALS.Party.Follower")}</span>` : ""}</li>`).join("");
  return foundry.applications.api.DialogV2.confirm({
    window: { title: _loc("PENTARYN_PORTALS.Party.Title"), icon: "fa-solid fa-person-walking-arrow-right" },
    content: `<p>${party.length === 1
      ? _loc("PENTARYN_PORTALS.Party.ConfirmOne", { title: esc(title) })
      : _loc("PENTARYN_PORTALS.Party.ConfirmMany", { n: party.length, title: esc(title) })}</p>
      <ul class="ppt-party">${rows}</ul>`,
    yes: { label: _loc("PENTARYN_PORTALS.Party.Teleport"), icon: "fa-solid fa-check", default: true },
    no: { label: _loc("PENTARYN_PORTALS.Party.Cancel") },
    rejectClose: false
  }).catch(err => { deps.log?.warn("party confirm failed", err); return false; });
}

/**
 * GM: move the party on canvas.scene to `destRegion`'s centre, onto its one floor when it is on
 * exactly one (on this scene too: review A2-1). → `{ moved, cancelled }` (moved = tokens moved;
 * cancelled = the GM said no, nobody counts as party, every party token was deleted while the
 * confirm was open, or the destination scene already holds a mover's token id — review L3, the GM
 * is warned); undefined for a player, no region or no scene on the canvas.
 */
export async function teleportParty(regionOrUuid, { confirm = true } = {}) {
  if (!game.user.isGM) return;
  const destRegion = docOf(regionOrUuid, "Region", "teleportParty");
  if (!destRegion) return;
  // portals-edge-5: no scene on the canvas → nothing to move, not a TypeError.
  if (!canvas?.scene) { deps.log?.warn("teleportParty: no scene"); return; }
  const from = canvas.scene;
  const dest = destRegion.parent;
  let party = partyRecords(from);
  // portals-edge-4: an empty party never pulls players or moves the view, confirm or not.
  if ((confirm || !party.length) && !(await confirmParty(party, cardFor(destRegion).title))) return { moved: 0, cancelled: true };
  // ROB-2: a token deleted while the dialog was open is dropped, not recreated on the far side.
  const kept = party.filter(r => from.tokens.has(r.doc.id));
  if (kept.length < party.length) {
    if (!kept.length) {
      ui.notifications.warn(_loc("PENTARYN_PORTALS.Party.Nobody"));
      return { moved: 0, cancelled: true };
    }
    party = kept;
  }
  const toks = party.map(r => r.doc);
  const { x: cx, y: cy } = boxCentre(destRegion.bounds);
  // the destination region's one floor, when it is on exactly one (core's own teleport rule) — on
  // this scene too: a stair region upstairs puts the party upstairs (review A2-1)
  const onLevels = destRegion.levels?.size === 1 ? [...destRegion.levels][0] : null;
  if (dest === from) {
    await moveOnScene(toks, cx, cy, party, { preferLevel: onLevels });
  } else {
    // review L3: a duplicated scene keeps token ids; the create would be refused whole
    const clash = idClash(toks, dest);
    if (clash.length) { clashNotice(clash, dest); return { moved: 0, cancelled: true }; }
    // pins rebuild §2.2/§2.5: with the party's one floor when it landed on one; the prePull listeners
    // may leave players out (pentaryn-pins: one whose character stayed on another scene, review R2)
    const floor = await carryTo(toks, dest, cx, cy, party, { preferLevel: onLevels });
    const view = floor ? { level: floor } : {};
    const users = filterPull(game.users.filter(u => !u.isGM && u.active), { scene: dest, level: floor ?? null, token: null, reason: "party", pull: [], gather: null });
    if (users.length) dest.pullUsers(users, view);
    await dest.view(view);
  }
  ui.notifications.info(_loc(toks.length === 1 ? "PENTARYN_PORTALS.Notify.PartyMovedOne" : "PENTARYN_PORTALS.Notify.PartyMovedMany",
    { n: toks.length, title: cardFor(destRegion).title }));
  return { moved: toks.length, cancelled: false };
}

/* -------------------------------------------- */
/*  Linking                                     */
/* -------------------------------------------- */

/**
 * Make `from` lead to `to`: add it to from's teleport behavior, creating one (asking first,
 * revealed, fading) if from has none yet.
 */
export async function linkRegions(from, to) {
  const b = teleportBehaviors(from)[0];
  if (b) {
    if (!hasDestination(b.system.destinations, to.uuid, toAbsolute(b))) {
      await b.update({ "system.destinations": [...b.system.destinations, to.uuid] });
    }
    return;
  }
  const { system, ...rest } = structuredClone(NEW_TELEPORT_BEHAVIOR);    // a fresh, unfrozen copy (EXT-2)
  await from.createEmbeddedDocuments("RegionBehavior", [{ ...rest, system: { destinations: [to.uuid], ...system } }]);
}

/** The card's Add a destination and api.link(): from → to, and back when twoWay. */
export async function linkPair(from, to, twoWay = false) {
  await linkRegions(from, to);
  if (twoWay) await linkRegions(to, from);
}

/** The enabled teleport behaviors of `from` that lead to `dest` (a relative or absolute entry). */
export function behaviorsLeadingTo(from, dest) {
  return teleportBehaviors(from).filter(b => hasDestination(b.system.destinations, dest.uuid, toAbsolute(b)));
}

/**
 * `from` no longer leads to `dest`: drop the entry (relative or absolute) from every teleport
 * behavior. → how many behaviors changed.
 */
export async function unlinkRegion(from, dest) {
  const updates = [];
  for (const b of teleportBehaviors(from)) {
    const next = withoutDestination(b.system.destinations, dest.uuid, toAbsolute(b));
    if (next.length !== b.system.destinations.size) updates.push({ _id: b.id, "system.destinations": next });
  }
  // One batched write for every behaviour that changes (C59).
  if (updates.length) await from.updateEmbeddedDocuments("RegionBehavior", updates);
  return updates.length;
}
