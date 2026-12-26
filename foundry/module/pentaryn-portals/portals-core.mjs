/**
 * Pure logic for pentaryn-portals: who travels with the party, and where they land.
 * No Foundry globals at load, so `node test/run.mjs` can load it bare. The HTML helpers call the
 * pure `foundry.utils.escapeHTML` at run time only.
 *
 * A "token record" is a plain object the Foundry side builds from a TokenDocument:
 *
 *   { id, name, actorId, rootActorId?, type, linked, pile, excluded, owners, summoner, polymorphed, handle, leader?, doc }
 *
 *     rootActorId: string      only while wild-shaped/polymorphed: the ORIGINAL actor's id, which its
 *                              summons name as their origin (followersOf, leaderOf, partySelection)
 *     leader:      true        teleportToken's lead only: it leads its company in assignSpots even
 *                              when it is not isPC
 *     owners:      string[]    non-GM user ids with OWNER on the token's actor (explicit, not default)
 *     follows:     string[]    with pentaryn-movement on: ids of the moving tokens it follows ("Follow me"). It alone
 *                              decides then; without it the owner and summon rules below do
 *     summoner:    string|null actor id from flags.dnd5e.summon.origin ("Actor.<id>.Item.<id>")
 *     polymorphed: boolean     flags.dnd5e.isPolymorphed on the token's actor
 *     handle:      boolean     a pentaryn-aoe area handle (the token a spell area is attached to)
 *     doc:         TokenDocument  the source document (Foundry side only)
 */

export const MODULE = "pentaryn-portals";
export const SHORT = "portals";
export const NS = "portals";
export const VERSION = "0.9.1";                        // === module.json version (core.test pins it)
export const CONTRACT = "pentaryn-portals/api@1";     // bump the major on a published-shape change
export const I18N = "PENTARYN_PORTALS";
export const CSS = "ppt-";                             // every class this module puts in the DOM starts ppt- (S7)
export const FLAG_SCOPE = MODULE;
/**
 * Events this module emits (kit emitter). prePull (code review 2026-10-17 CR7): fired with
 * `Hooks.call` once at each pull site — teleportToken and Teleport party onto another scene —
 * before `scene.pullUsers`, so another module (pentaryn-pins: a player pinned to a token elsewhere)
 * can leave users out without portals knowing it exists. A listener removes Users from `users` IN
 * PLACE; returning false vetoes: every user in `users` stays behind.
 */
export const HOOKS = Object.freeze({
  prePull: Object.freeze({ name: "pentaryn-portals.prePull", pre: true,
    args: "(users: User[] — mutable: splice out a user to leave them behind, { scene: the destination Scene, level: landed level id|null, "
      + "token: the carried TokenDocument (on scene) | null for Teleport party, reason: \"token\" (teleportToken) | \"party\" (Teleport party), "
      + "pull: User[] — teleportToken's opts.pull, pulled whatever a listener does, "
      + "gather: { later } — teleportToken's opts.gather when this carry is one member's move of a pentaryn-pins gather | null }) "
      + "— fired only when users is not empty; false = pull none of users" }),
});
/** Where Snapshot saves its crops (Data). */
export const SNAP_DIR = "assets/tokens/custom/portals";
/** The core RegionBehavior type every link rides on (Teleport Token). */
export const TELEPORT_TYPE = "teleportToken";
/**
 * EXT-2 [declared]: what a new link creates when the region has no teleport behavior yet — ask
 * first, revealed, fade 1500 ms, centre, snap. linkRegions adds `system.destinations` (first).
 */
export const NEW_TELEPORT_BEHAVIOR = Object.freeze({
  name: "Teleport", type: TELEPORT_TYPE,
  system: Object.freeze({ placement: "center", snap: true, choice: true, revealed: true,
    dialog: Object.freeze({ revealed: null, unrevealed: null }), transition: Object.freeze({ type: "fade", duration: 1500 }) })
});
/**
 * Update options for an instant token move: one `displace` waypoint per token (core's own
 * region-teleport shape in v14, RegionDocument#teleportTokens), no animation. Replaces the
 * `teleport` update option, deprecated since v13 (portals-w3-1b).
 *
 * A move that carries `level` (a string) or `elevation` (a finite number) carries it in its waypoint
 * too: core takes the movement from explicit waypoints and fills a missing `waypoint.level` /
 * `waypoint.elevation` with the token's previous one, so a value only in the update would be
 * dropped (v14 token.mjs #cleanAndValiateMovementWaypoints). A move with neither gets exactly
 * `{ x, y, action }`, as before (spreadArrival, a same-floor party move). One builder for every
 * caller (review R3: teleportToken's displaceToLevel was a copy of this).
 * @param {{_id: string, x: number, y: number, elevation?: number, level?: string}[]} moves
 */
export function displaceOptions(moves) {
  const point = ({ x, y, elevation, level }) => ({ x, y, ...(Number.isFinite(elevation) ? { elevation } : {}),
    ...(typeof level === "string" ? { level } : {}), action: "displace" });
  return { animate: false, movement: Object.fromEntries(moves.map(m => [m._id, { waypoints: [point(m)] }])) };
}

/**
 * The elevation a token gets when it lands on another floor: the same height above the floor's base
 * as above its old floor's, clamped into the new floor (core's own paste rule, placeables/token.mjs
 * _pasteObject). `clamp(elevation, depth)` is the destination Level's clampElevation.
 *
 * `srcClamp` (optional) is the source Level's clampElevation. A token it would move — flying above
 * its floor, burrowing below it, its head through the ceiling — is outside its floor (core never
 * clamps a token into its own level; a v14 default level is only 0 to 4 grid units), so it keeps its
 * height above the base, unclamped: a familiar at 30 ft follows its PC at 30, not 15 (review T1).
 */
export function elevationOnLevel(elevation, depth, srcBase, destBase, clamp, srcClamp = null) {
  const e = Number(elevation) || 0;
  const d = Number(depth) || 0;
  const mapped = e - (Number(srcBase) || 0) + (Number(destBase) || 0);
  if (typeof srcClamp === "function" && srcClamp(e, d) !== e) return mapped;
  return clamp(mapped, d);
}

/**
 * The level a token carried to another scene by carryTo's plain path (bringFollowers,
 * teleportParty) is created on: `preferred` (the arrived PC's level, the destination region's one
 * level) when the destination has it, else the token's own level when the destination has that id
 * too (single-level scenes share core's defaultLevel0000), else `initial` (the destination's
 * initial level). Never a level the destination does not have: core creates such a token, and then
 * refuses every later move of it with "level must exist" (v14 token.mjs
 * #cleanAndValiateMovementWaypoints). null only when there is nothing to pick.
 * @param {string|null} own  @param {{has: (id: string) => boolean, preferred?: string|null, initial?: string|null}} dest
 */
export function carriedLevel(own, { has, preferred = null, initial = null } = {}) {
  const ok = id => typeof id === "string" && !!id && !!has?.(id);
  if (ok(preferred)) return preferred;
  if (ok(own)) return own;
  return ok(initial) ? initial : null;
}

/** The fallback card image. */
export const DOOR_ICON = "icons/svg/door-exit.svg";

export const OWNER = 3;

/** Actor id of the summoner, from dnd5e's `flags.dnd5e.summon.origin` (an Item uuid). */
export function summonerActorId(origin) {
  if (typeof origin !== "string") return null;
  const m = origin.match(/(?:^|\.)Actor\.([^.]+)/);
  return m ? m[1] : null;
}

/** Non-GM users with explicit OWNER on an ownership map. `default` is ignored on purpose. */
export function playerOwners(ownership, gmIds = []) {
  const gm = new Set(gmIds);
  return Object.entries(ownership ?? {})
    .filter(([id, lvl]) => id !== "default" && !gm.has(id) && lvl >= OWNER)
    .map(([id]) => id);
}

/**
 * Marker and crowd actors: GM scenery, never part of the party. A name containing "(crowd)" or
 * starting "Marker" + optional space + "·", or a folder starting Crowd / Markers / Temp Markers.
 *
 * One of three different "is this scaffolding?" rules (finding -38; pentaryn-prompts'
 * scene-adapter isScaffold and pentaryn-aoe's core isCreature are the others) — compared in
 * context/foundry/markers.md, "Who checks for Markers and crowd". Not merged on purpose.
 */
export function isScenery({ name = "", folders = [] } = {}) {
  if (/\(crowd\)/i.test(name) || /^Marker\s*·/.test(name)) return true;
  return folders.some(f => /^(Crowd\b|Markers\b|Temp Markers\b)/i.test(String(f ?? "")));
}

/**
 * Is this token one of pentaryn-aoe's area handles? Its token carries `flags.pentaryn-aoe.handle`,
 * or its actor carries `flags.pentaryn-aoe.handleActor` (the shared handle actor).
 *
 * A COPY of pentaryn-aoe's `isHandleTarget` (pentaryn-aoe/core.mjs) — module isolation forces one,
 * so this is the one explicit, tested copy in portals (finding -43; pentaryn-creatures has the same
 * signature). aoe's `doc.token` branch is left out: a TokenDocument has no `.token`.
 * @param {object} [tokenFlags]  the TokenDocument's flags  @param {object} [actorFlags]  its actor's
 */
export function isAoeHandle(tokenFlags, actorFlags) {
  return !!(tokenFlags?.["pentaryn-aoe"]?.handle || actorFlags?.["pentaryn-aoe"]?.handleActor);
}

/** A player character: a linked `character` token that is not an item pile. */
export const isPC = t => t.type === "character" && t.linked && !t.pile;

/**
 * Never carried along: piles, markers, crowd, other PCs, and area handles. A handle is owned by
 * every player (so anyone can drag the area) but its area stays on the old scene; carried, it
 * arrived alone as a stray "Circle of Death (Caven)" (usability Area 8, L11).
 */
const carriable = t => !t.pile && !t.excluded && !t.handle && !isPC(t);

/**
 * GM "Teleport party": every PC, plus every token a player owns or a PC summoned.
 * @param {object[]} records
 * @returns {object[]} the records to move, PCs first
 */
export function partySelection(records) {
  const pcs = records.filter(isPC);
  // a wild-shaped PC's summons name its original actor (rootActorId): code review 2026-10-17 #4
  const pcActors = new Set(pcs.flatMap(t => [t.actorId, t.rootActorId]).filter(Boolean));
  const followers = records.filter(t => carriable(t)
    && (t.follows ? pcs.some(p => t.follows.includes(p.id)) : t.owners.length > 0 || (t.summoner && pcActors.has(t.summoner))));
  return [...pcs, ...followers];
}

/**
 * The PC a follower should land beside: the PC who summoned it; else its own PC (the first PC whose
 * players own all of it, as before); else, for a companion SHARED by several characters' players
 * (a co-owned steed), the LAST PC in `pcs` one of its owners owns — the last-moved owner takes it
 * (pin-2026-10-gather.md §11, Joe 2026-10-17; it was the first before 0.8.0). Null when none (it
 * lands wherever there is room).
 * @param {object} follower  @param {object[]} pcs  records, in party order
 * @returns {string|null} the PC record's id
 */
export function leaderOf(follower, pcs) {
  if (follower.follows) return pcs.find(p => follower.follows.includes(p.id))?.id ?? null;
  if (follower.summoner) {
    const pc = pcs.find(p => p.actorId === follower.summoner || (p.rootActorId && p.rootActorId === follower.summoner));
    if (pc) return pc.id;
  }
  const own = pcs.find(p => ownsAll(follower, p));
  if (own) return own.id;
  return pcs.findLast(p => shares(follower, p))?.id ?? null;
}

/**
 * Hand out landing spots so each follower lands next to its PC (usability Area 8, L11: the
 * Elemental Spirit landed in the ring by order, away from its druid). PCs take the free spot
 * nearest the centre (`spots` comes centre-first from ringSpots); a follower takes the free spot
 * nearest its leader's. Every party member gets one of `spots`; there must be as many spots.
 * @param {{x:number,y:number}[]} spots   centre-first
 * @param {object[]} party                partySelection output (PCs first)
 * @param {{fits?: (spot:{x:number,y:number}, i:number, out:({x:number,y:number}|undefined)[]) => boolean}} [opts]
 *   fits: party member i's whole footprint is clear at that spot, given the spots handed out so far
 *   (portals-edge-2: a Large steed covered its rider). A spot that does not fit is a last resort.
 * @returns {{x:number,y:number}[]}       a spot per party member, in party order
 */
export function assignSpots(spots, party, { fits = () => true } = {}) {
  const free = spots.map((s, i) => ({ ...s, i }));
  const take = idx => free.splice(idx, 1)[0];
  // a leader: a PC, or teleportToken's lead (`leader: true`, e.g. a polymorphed NPC) — code review 2026-10-17 #5
  const leads = t => isPC(t) || t.leader === true;
  const pcs = party.filter(leads);
  const at = new Map();
  const out = new Array(party.length);
  // Group: each leader, then its followers; followers with no leader last.
  const order = [];
  const lead = party.map(t => (leads(t) ? null : leaderOf(t, pcs)));
  for (const [i, t] of party.entries()) {
    if (!leads(t)) continue;
    order.push(i);
    for (const [j] of party.entries()) if (lead[j] === t.id) order.push(j);
  }
  for (const [j, t] of party.entries()) if (!leads(t) && !lead[j]) order.push(j);
  // ringSpots pads a boxed-in landing with copies of the centre; a copy is a last resort.
  const used = new Set();
  const key = s => `${s.x},${s.y}`;
  for (const i of order) {
    if (!free.length) break;
    const anchor = lead[i] ? at.get(lead[i]) : null;
    let idx = 0, best = Infinity;
    free.forEach((s, k) => {
      const near = anchor ? Math.max(Math.abs(s.x - anchor.x), Math.abs(s.y - anchor.y)) * 1e6 + Math.hypot(s.x - anchor.x, s.y - anchor.y) : k;
      const d = (used.has(key(s)) ? 1e15 : 0) + (fits(s, i, out) ? 0 : 1e12) + near;
      if (d < best) { best = d; idx = k; }
    });
    const { x, y } = take(idx);
    used.add(key({ x, y }));
    out[i] = { x, y };
    if (leads(party[i])) at.set(party[i].id, { x, y });
  }
  for (let i = 0; i < out.length; i++) out[i] ??= { ...(spots[0] ?? { x: 0, y: 0 }) };
  return out;
}

/**
 * The GM's preview line before a party teleport: who goes, PCs first, each follower after the PC
 * it lands beside. → [{ id, name, follower: boolean, leaderName: string|null }]
 */
export function partyPreview(party) {
  const pcs = party.filter(isPC);
  const nameOf = id => pcs.find(p => p.id === id)?.name ?? null;
  return party.map(t => ({ id: t.id, name: t.name ?? t.id, follower: !isPC(t),
    leaderName: isPC(t) ? null : nameOf(leaderOf(t, pcs)) }));
}

/** pin-2026-10-gather.md §11: how close a SHARED companion must be to a moving owner in a single move. */
export const SHARED_REACH_FT = 10;

/**
 * The gap between two boxes `{ x, y, w, h }` in px: 0 when they touch or overlap, else the larger of the
 * two axis gaps (the 5e grid: a diagonal square counts as one). reachFeet turns it into 5e distance.
 */
export function edgeGap(a, b) {
  const gx = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gy = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h));
  return Math.max(gx, gy);
}

/**
 * Feet per grid square from a scene's grid `distance` and `units` (code review G3): feet as given
 * ("ft", "feet", "'", or no unit: dnd5e's default); metres at dnd5e's 1.5 m = 5 ft; any other unit
 * (a travel map's miles) or no usable distance → 5, one 5e square.
 */
export function feetPerSquare(distance, units) {
  const d = Number(distance);
  if (!Number.isFinite(d) || d <= 0) return 5;
  const u = String(units ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (["", "ft", "feet", "foot", "'"].includes(u)) return d;
  if (["m", "meter", "meters", "metre", "metres"].includes(u)) return d * 5 / 1.5;
  return 5;
}

/**
 * 5e distance in feet between two tokens whose edges are `gapPx` apart on a `gridPx` grid (code review
 * G3): the squares counted to reach the other, its square included — adjacent (touching) is one square
 * (5 ft), one empty square between is 10 ft. So "within 10 ft" is an edge gap of at most 10 ft minus
 * one square.
 */
export function reachFeet(gapPx, gridPx, ftPerSquare = 5) {
  const g = Number(gridPx) > 0 ? Number(gridPx) : 100;
  return (Math.max(0, Number(gapPx) || 0) / g + 1) * ftPerSquare;
}

/** Every player who owns `t` owns `leader` too: it is that character's own companion. */
const ownsAll = (t, leader) => (t.owners ?? []).length > 0 && t.owners.every(u => (leader.owners ?? []).includes(u));
/** Some player who owns `t` owns `leader`. */
const shares = (t, leader) => (t.owners ?? []).some(u => (leader.owners ?? []).includes(u));

/**
 * Who comes along when `leaders` move, and with which of them (portal hop, teleportToken, a pins
 * gather). One rule for every move (pin-2026-10-gather.md §11, Joe 2026-10-17):
 *
 * - a summon goes with the leader it names as its origin (`summoner`; a wild-shaped leader's
 *   `rootActorId` counts) — the first such leader;
 * - its OWN companion (every player who owns it owns the leader) goes with the first such leader,
 *   at any distance — unchanged;
 * - a SHARED companion (one owner of it owns a leader, but no one leader is owned by all of them —
 *   a steed two players co-own):
 *     - single move (`gather` null): only when `near(t, leader)` — within SHARED_REACH_FT of it,
 *       token edges, same level (the adapter's test). Of several leaders within reach, the LAST
 *       (the last-moved owner) takes it. None within reach → it stays and the GM drags it;
 *     - gather (`gather: { later }`, from pentaryn-pins through teleportToken opts.gather): always,
 *       with the last-moved of its gathered owners: it waits while a `later` entry's user owns it
 *       and that entry's token is among `leaders`/`records` (it stands on this scene and moves later);
 *       otherwise the last leader that shares it takes it, at any distance. Offline co-owners are
 *       never in `later`, so they do not count.
 *
 * Never: piles, scenery, area handles, other PCs (carriable), a token no player owns that no leader summoned.
 * This replaces "a co-owned steed comes when all its owners go together" (before 0.8.0).
 * @param {object[]} leaders  records of the tokens that move, in move order
 * @param {object[]} records  every other token on their (origin) scene
 * @param {{near?: (t: object, leader: object) => boolean, gather?: {later: {user: string, token: string}[]}|null}} [opts]
 * @returns {{record: object, leader: string}[]} in `records` order
 */
export function companionsOf(leaders, records, opts = {}) {
  return companionPlan(leaders, records, opts).come;
}

/**
 * The shared companions a gather call leaves where they stand for a later gathered co-owner on their
 * scene (companionsOf's "it waits" case; code review G5): teleportToken reports them as `held`, so a
 * gather whose later member then fails can still carry them with the last owner that moved. [] for a
 * single move. Same arguments as companionsOf.
 * @returns {object[]} records, in `records` order
 */
export function heldCompanions(leaders, records, opts = {}) {
  return companionPlan(leaders, records, opts).held;
}

/** companionsOf's one pass: `come` ({ record, leader }) and, in a gather, `held` (records waiting for a later co-owner). */
function companionPlan(leaders, records, { near = () => false, gather = null } = {}) {
  const leaderIds = new Set(leaders.map(t => t.id));
  const here = new Set([...leaders, ...records].map(t => t.id));
  const laterOwners = new Set((gather?.later ?? []).filter(e => here.has(e.token)).map(e => e.user));
  const come = [], held = [];
  for (const t of records) {
    if (leaderIds.has(t.id) || !(carriable(t) || t.follows && isPC(t))) continue;
    let leader = null;
    if (t.follows) leader = leaders.find(l => t.follows.includes(l.id)) ?? null;
    else if (t.summoner) {
      // a leader's `rootActorId` (recordOf: the original of a wild-shaped PC) also counts,
      // since dnd5e names the ORIGINAL actor as a summon's origin
      leader = leaders.find(l => l.actorId === t.summoner || (l.rootActorId && l.rootActorId === t.summoner)) ?? null;
    } else if ((t.owners ?? []).length) {
      leader = leaders.find(l => ownsAll(t, l)) ?? null;
      if (!leader) {
        const sharers = leaders.filter(l => shares(t, l));
        if (gather && sharers.length && t.owners.some(u => laterOwners.has(u))) held.push(t);
        else if (gather) leader = sharers.at(-1) ?? null;
        else leader = sharers.filter(l => near(t, l)).at(-1) ?? null;
      }
    }
    if (leader) come.push({ record: t, leader: leader.id });
  }
  return { come, held };
}

/**
 * The tokens that come along when `leaders` move: companionsOf's records (its rule, its options).
 * So a familiar follows its wizard and a pet its only player's PC; a steed two players co-own comes
 * with a single mover only within 10 ft, in a gather always.
 * @param {object[]} leaders  records of the tokens that just teleported
 * @param {object[]} records  every token still on the origin scene
 * @param {Parameters<typeof companionsOf>[2]} [opts]
 */
export function followersOf(leaders, records, opts = {}) {
  return companionsOf(leaders, records, opts).map(c => c.record);
}

/** Grid cells outward from (cx, cy): the centre, then each ring around it, skipping cells a wall cuts off. */
function* ringCells(cx, cy, g, maxRing, blocked) {
  for (let ring = 0; ring < maxRing; ring++) {
    for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
      const x = cx + dx * g, y = cy + dy * g;
      if (ring && blocked([cx, cy], [x, y])) continue;
      yield { x, y };
    }
  }
}

/**
 * Landing squares, filling outward from (cx, cy): centre, then each ring around it.
 * @param {number} cx  @param {number} cy  centre in canvas px
 * @param {number} g   grid size in px
 * @param {number} n   how many spots
 * @param {{blocked?: (from:number[], to:number[]) => boolean, occupied?: (x:number, y:number, w?:number, h?:number) => boolean,
 *   maxRing?: number, footprint?: (x:number, y:number, i:number) => {x:number,y:number,w:number,h:number}}} [opts]
 *   blocked: a wall cuts the line from the centre to the spot. occupied: a token already stands there.
 *   footprint: the i-th token's box when it lands on (x, y) (portals-edge-2). With it, `occupied`
 *   gets that box, and a spot is skipped when the box overlaps one an earlier token took; each spot
 *   scans the ring from the centre, so a small token still fills a square a big one could not.
 * @returns {{x:number, y:number}[]} exactly n spots (stacks on the centre if boxed in)
 */
export function ringSpots(cx, cy, g, n, { blocked = () => false, occupied = () => false, maxRing = 8, footprint = null } = {}) {
  const cells = ringCells(cx, cy, g, maxRing, blocked);
  const seen = [], spots = [], taken = [];
  const free = (c, i) => {
    if (c.used) return false;
    if (!footprint) return !(c.used = occupied(c.x, c.y)); // a stander's square stays taken
    const b = footprint(c.x, c.y, i);
    return !occupied(b.x, b.y, b.w, b.h) && !crowded(b, taken);
  };
  for (let i = 0; i < n; i++) {
    let hit = seen.find(c => free(c, i));
    while (!hit) {
      const next = cells.next();
      if (next.done) break;
      seen.push(next.value);
      if (free(next.value, i)) hit = next.value;
    }
    if (!hit) break;
    hit.used = true;
    spots.push({ x: hit.x, y: hit.y });
    if (footprint) taken.push(footprint(hit.x, hit.y, i));
  }
  while (spots.length < n) spots.push({ x: cx, y: cy });
  return spots;
}

/** Segment-intersection test against wall coordinate arrays [x0,y0,x1,y1]. */
export function wallBlocker(wallCoords) {
  const ccw = (a, b, c) => (c[1] - a[1]) * (b[0] - a[0]) > (b[1] - a[1]) * (c[0] - a[0]);
  return (p, q) => wallCoords.some(c => {
    const a = [c[0], c[1]], b = [c[2], c[3]];
    return (ccw(p, a, b) !== ccw(q, a, b)) && (ccw(p, q, a) !== ccw(p, q, b));
  });
}

/**
 * Teleport destinations as absolute Region UUIDs.
 *
 * Since core 14.368 the Teleport Token behavior's `destinations` field relativizes on clean
 * (`DocumentUUIDField({relative: true, relativize: true})`): a same-scene destination is stored
 * relative to its behavior (`"..<regionId>"`), a cross-scene one stays absolute. Comparing raw
 * entries against `region.uuid` therefore misses every same-scene link. `toAbsolute` is the
 * Foundry side's `u => parseUuid(u, {relative: behavior})?.uuid`; an entry it cannot resolve is
 * kept as written.
 */
export function absoluteDestinations(stored, toAbsolute) {
  return [...(stored ?? [])].map(u => toAbsolute(u) ?? u);
}

/** Does `stored` (relative or absolute entries) already lead to the region with this uuid? */
export function hasDestination(stored, uuid, toAbsolute) {
  return absoluteDestinations(stored, toAbsolute).includes(uuid);
}

/** `stored` without whichever entry (relative or absolute) leads to `uuid`. */
export function withoutDestination(stored, uuid, toAbsolute) {
  return [...(stored ?? [])].filter(u => (toAbsolute(u) ?? u) !== uuid);
}

/**
 * Can this region be a landing spot (a link's target)? Only when it has no behaviors other than
 * Teleport Token — one rule for the Portal card's Add-a-destination list and api.link() (EXT-9).
 * `region.behaviors` is any iterable of `{ type }` (a Foundry collection or a plain array).
 */
export function landingCandidate(region) {
  return ![...(region?.behaviors?.values?.() ?? region?.behaviors ?? [])].some(b => b.type !== TELEPORT_TYPE);
}

/**
 * Does a token that just arrived share a square with someone already there? (usability Area 6
 * re-run, W7: two PCs crossing at once, plus the Fighter already there, all stood on the one
 * landing square.) Boxes are {x, y, w, h} in pixels; touching edges do not count.
 * @param {{x:number,y:number,w:number,h:number}} box
 * @param {{x:number,y:number,w:number,h:number}[]} others
 */
export function crowded(box, others = []) {
  return (others ?? []).some(o => box.x < o.x + o.w && o.x < box.x + box.w && box.y < o.y + o.h && o.y < box.y + box.h);
}

/* -------------------------------------------- */
/*  Cards, dialog ids and geometry (finding -26) */
/* -------------------------------------------- */

/** HTML-escape anything (null → ""). Pure, through foundry.utils.escapeHTML at call time. */
export const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/**
 * Card data for one destination region, from plain inputs, with fallbacks: title → the scene's
 * nav name → its name → the region's name; image → the scene thumbnail → the door icon.
 * @param {{ flags?: object, sceneNavName?: string, sceneName?: string, sceneThumb?: string,
 *   regionName?: string, uuid: string }} input  `flags` is the region's flags.pentaryn-portals
 */
export function cardData({ flags, sceneNavName, sceneName, sceneThumb, regionName, uuid }) {
  const f = flags ?? {};
  return {
    uuid,
    title: f.title?.trim() || sceneNavName || sceneName || regionName,
    img: f.img?.trim() || sceneThumb || DOOR_ICON,
    description: f.description?.trim() || ""
  };
}

/** One card as HTML: a plain card, or a radio choice that submits the core dialog's `destination`. */
export function cardHTML(c, { radio = false, checked = false } = {}) {
  // Plain text with line breaks: the GM writes it in a textarea, players only read it.
  const desc = c.description ? `<p class="ppt-desc">${esc(c.description).replace(/\n/g, "<br>")}</p>` : "";
  const body = `<img class="ppt-thumb" src="${esc(c.img)}" alt="">
    <div class="ppt-text"><h4>${esc(c.title)}</h4>${desc}</div>`;
  if (!radio) return `<div class="ppt-card">${body}</div>`;
  return `<label class="ppt-card ppt-choice"><input type="radio" name="destination" value="${esc(c.uuid)}" ${checked ? "checked" : ""}>${body}</label>`;
}

/**
 * Core's teleport dialog id is `dialog-<behaviorUuid>-<tokenId>`. → `{ behaviorUuid, tokenId }`,
 * or null for any other id. One parse for behaviorOf and plainQuestion.
 */
export function dialogIdParts(id = "") {
  if (!id.startsWith("dialog-") || !id.includes(".RegionBehavior.")) return null;
  const cut = id.lastIndexOf("-");
  return { behaviorUuid: id.slice("dialog-".length, cut), tokenId: id.slice(cut + 1) };
}

/**
 * Every shape moved by (sx, sy): polygon points pairwise, x/y where present and not null. Takes
 * plain shape objects and never mutates them.
 */
export function translateShapes(shapes, sx, sy) {
  return shapes.map(sh => {
    const o = { ...sh };
    if (Array.isArray(o.points)) o.points = o.points.map((v, i) => v + (i % 2 ? sy : sx));
    if ("x" in o && o.x != null) o.x += sx;
    if ("y" in o && o.y != null) o.y += sy;
    return o;
  });
}

/**
 * The snapshot crop: a window `squaresWide` × `squaresHigh` grid squares around (cx, cy), in the
 * background image's own pixels, clamped inside the image; the output size; and the arrival mark.
 * @param {{ cx: number, cy: number, dims: { sceneX, sceneY, sceneWidth, sceneHeight, size },
 *   natural: { w: number, h: number }, squaresWide?: number, squaresHigh?: number, outW?: number }} o
 * @returns {{ x, y, w, h, outW, outH, mx, my, markR }}
 */
export function cropWindow({ cx, cy, dims: d, natural, squaresWide = 8, squaresHigh = 5, outW = 480 }) {
  const sx = natural.w / d.sceneWidth;          // image px per canvas px
  const sy = natural.h / d.sceneHeight;
  const g = d.size;
  const w = squaresWide * g * sx, h = squaresHigh * g * sy;
  let x = (cx - d.sceneX) * sx - w / 2, y = (cy - d.sceneY) * sy - h / 2;
  x = Math.max(0, Math.min(natural.w - w, x));
  y = Math.max(0, Math.min(natural.h - h, y));
  const outH = Math.round(outW * h / w);
  // Mark the arrival square so the thumbnail says *where*, not just *what*.
  const mx = ((cx - d.sceneX) * sx - x) * outW / w, my = ((cy - d.sceneY) * sy - y) * outH / h;
  const markR = Math.max(10, g * sx * outW / w * 0.45);
  return { x, y, w, h, outW, outH, mx, my, markR };
}

/** Wall coordinates that block a landing: walls that block movement, minus open doors. */
export const blockingWallCoords = walls => walls.filter(w => w.move > 0 && !(w.door > 0 && w.ds === 1)).map(w => w.c);

/** A token's box in pixels on a grid of `g`. */
export const tokenBox = (t, g) => ({ x: t.x, y: t.y, w: t.width * g, h: t.height * g });

/** The centre of a `{x, y, width, height}` box in pixels (a region's bounds). */
export const boxCentre = b => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** A token's centre in pixels on a grid of `g` (its width and height are in squares). */
export const tokenCentre = (t, g) => ({ x: t.x + t.width * g / 2, y: t.y + t.height * g / 2 });

/**
 * `(x, y, w?, h?) => boolean`: does a point fall inside one of these boxes, or, given a size, does
 * the box at (x, y) overlap one (portals-edge-2: a Large token is tested by its footprint)?
 */
export function occupiedBy(standing) {
  return (x, y, w = 0, h = 0) => (w > 0 && h > 0 ? crowded({ x, y, w, h }, standing)
    : standing.some(s => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h));
}

/** Sample points of a region's square(s): the centre, plus a point a quarter-square in from each corner. */
export function samplePoints(b, gridSize) {
  const q = Math.min(gridSize / 4, b.width / 4, b.height / 4);
  return [
    boxCentre(b),
    { x: b.x + q, y: b.y + q }, { x: b.x + b.width - q, y: b.y + q },
    { x: b.x + q, y: b.y + b.height - q }, { x: b.x + b.width - q, y: b.y + b.height - q }
  ];
}
