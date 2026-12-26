/**
 * Pentaryn Portal Cards — FEATURE: summons follow their PC through a native teleport, and an
 * arriving PC steps off an occupied square.
 *
 * When a player walks their PC through a link to another scene, core's Teleport Token behavior
 * creates the PC on the destination and deletes the old token with `replacements`. Their summons
 * stay behind. The active GM sees that delete and carries the PC's followers (its own summons, and
 * tokens only that player owns) to land around the PC.
 *
 * Only a real portal counts: the PC must have been standing in a region whose teleport leads to
 * the destination scene. A GM cut-and-paste of a PC between scenes, or dnd5e reverting a form,
 * also deletes with `replacements`, and does not drag anything along.
 *
 * Inside one map (a teleport, stairs to another level) no token is deleted: there `moveToken` tells, and
 * who follows the PC (pentaryn-movement) is put beside it.
 */

import { MODULE, FLAG_SCOPE, crowded, displaceOptions, companionsOf, isAoeHandle, tokenBox, tokenCentre } from "./portals-core.mjs";
import { carryTo, clashNotice, destinationsOf, docOf, gmUserIds, heroesOf, landingPlaces, linked, moveOnScene, pullHeroes, reachTest, recordOf, warmRegionTrees } from "./scene-adapter.mjs";
import { setting } from "./settings.mjs";
import { PARTY_ROWS } from "./api-manifest.mjs";
import { claimDocument } from "./lib/election.mjs";
import { flagPath } from "./lib/flags.mjs";
import { sourceLevel } from "./lib/pull-rule.mjs";

/** Tokens deleted by one operation, gathered so a party walking through together is one pass. */
const pendingOps = new WeakMap();
/** The module's log, from install(). */
let log = null;

/** `at`: where it stood (default: where it is). */
export function cameThroughPortal(token, destScene, at = token) {
  const scene = token.parent;
  const c = token.getCenterPoint?.(at) ?? at;
  const p = { x: c.x, y: c.y, elevation: at.elevation ?? 0 };
  return scene.regions.some(r => {
    if (!destinationsOf(r).some(d => d.region.parent === destScene)) return false;
    try { if (r.testPoint(p)) return true; } catch (err) { log?.debug("region testPoint", err); }
    return !!r.bounds?.contains?.(p.x, p.y);
  });
}

/** Where `arrived` should step to, or null when it is not on anyone (or has nowhere to go). */
function stepOff(arrived) {
  const dest = arrived.parent;
  const g = dest.grid.size;
  const box = t => tokenBox(t, g);
  // An aoe area handle is invisible scaffolding, flagged on its token or only on its actor (-43).
  const others = dest.tokens.filter(t => t.id !== arrived.id && !t.hidden && !isAoeHandle(t.flags, t.actor?.flags)).map(box);
  if (!crowded(box(arrived), others)) return null;
  const { x: cx, y: cy } = tokenCentre(arrived, g);
  const [place] = landingPlaces(dest, [arrived], cx, cy);
  if (!place || (place.x === arrived.x && place.y === arrived.y)) return null;
  return place;
}

/**
 * A PC that lands on someone (usability Area 6 re-run, W7: two PCs crossing together plus one
 * already there all stood on the one landing square) steps to the nearest free square around it.
 * GM, after core's teleport created the token. Setting spreadArrivals.
 *
 * Every active-GM tab runs this (the MCP bridge and a GM browser are both activeGM.isSelf), so a
 * move is claimed first and only the winning tab writes (portals-async-1). The claim flag leaves
 * in the winner's own write, so core's next teleport (toObject) does not carry it to a new scene;
 * an emptied `claims` object leaves with it (portals-w3-2).
 */
export async function spreadArrival(tokenOrUuid) {
  const arrived = docOf(tokenOrUuid, "Token", "spreadArrival");   // ROB-6
  if (!arrived) return undefined;
  // Outside a fight pentaryn-movement steps him aside by its own rule (its way/apart.mjs).
  if (game.pentaryn?.movement?.loose?.(arrived.parent, [arrived])) return arrived;
  if (!setting("spreadArrivals") || !stepOff(arrived)) return arrived;
  const won = await claimDocument(arrived, "spread", { scope: MODULE, reread: d => d.parent?.tokens?.get?.(d.id) ?? {} });
  if (!won) return arrived;
  const place = stepOff(arrived);                                 // the scene may have moved on meanwhile
  const changes = { ...place };
  // The claim leaves with the move; when it was the only one, `claims` goes too — no empty {} left (portals-w3-2).
  const claims = arrived.flags?.[MODULE]?.claims;
  if (claims?.spread !== undefined) {
    const others = Object.keys(claims).some(k => k !== "spread");
    changes[flagPath(FLAG_SCOPE, others ? "claims.spread" : "claims")] = _del;
  }
  if (!Object.keys(changes).length) return arrived;
  if (place) warmRegionTrees(arrived.parent);   // a displace step: core's teleport segmentizer needs the trees built
  await arrived.update(changes, place ? displaceOptions([{ _id: arrived.id, ...place }]) : {});
  return arrived;
}

/**
 * The token ids of `scene` that each destination scene of `replacements` ALREADY holds (a duplicated
 * scene keeps token ids), read in the delete hook, before any GM tab has carried anyone: later, a
 * follower another tab just carried looks exactly the same (review L3). → Map<sceneId, Set<tokenId>>
 */
export function heldIds(scene, replacements) {
  const out = new Map();
  for (const uuid of Object.values(replacements ?? {})) {
    let dest = null;
    try { dest = fromUuidSync(uuid)?.parent ?? null; } catch (err) { log?.debug("replacement uuid", err); }
    if (!dest || dest === scene || out.has(dest.id)) continue;
    out.set(dest.id, new Set(scene.tokens.filter(t => dest.tokens.has(t.id)).map(t => t.id)));
  }
  return out;
}

/** `held`: heldIds() from the delete hook; a follower whose id the destination already held stays, and the GM is told. */
export async function bringFollowers(scene, deleted, replacements, { held = new Map() } = {}) {
  const leaders = [];
  const gmIds = gmUserIds();
  for (const t of deleted) {
    const newUuid = replacements[t.id];
    let arrived = newUuid ? fromUuidSync(newUuid) : null;
    if (!arrived && newUuid) arrived = await fromUuid(newUuid).catch(() => null);
    if (!arrived || arrived.parent === scene) continue;           // same scene: not a portal hop
    const r = recordOf(t, { gmIds });
    if (r.type !== "character" && !r.polymorphed) continue;       // only a PC brings company
    if (!cameThroughPortal(t, arrived.parent)) continue;
    try { await spreadArrival(arrived); } catch (err) { log.warn("arrival spread skipped", err); }
    leaders.push({ record: r, arrived });
  }
  if (!leaders.length) return;
  const gone = new Set(deleted.map(t => t.id));
  const remaining = linked(scene.tokens.filter(t => !gone.has(t.id)).map(t => recordOf(t, { gmIds })), leaders.map(l => l.record));
  // Who comes is who follows one of them (`linked`); without pentaryn-movement, the owner rules:
  // each PC's own company lands around that PC. A companion several characters' players co-own (a
  // shared steed) comes only within 10 ft of a PC that went through, measured where that PC stood;
  // of several within reach, the last of them takes it (pin-2026-10-gather.md §11; before 0.8.0 it
  // came when all its owners went together, beside the first).
  const company = companionsOf(leaders.map(l => l.record), remaining, { near: reachTest(scene) });
  for (const { record, arrived } of leaders) {
    let followers = company.filter(c => c.leader === record.id && scene.tokens.has(c.record.id)).map(c => c.record);
    const dest = arrived.parent;
    const taken = held.get(dest.id);
    const stuck = taken ? followers.filter(f => taken.has(f.id)).map(f => f.doc) : [];
    if (stuck.length) {
      clashNotice(stuck, dest);
      followers = followers.filter(f => !taken.has(f.id));
    }
    if (!followers.length) continue;
    const { x: cx, y: cy } = tokenCentre(arrived, dest.grid.size);
    const heroes = heroesOf(followers);
    try {
      // onto the PC's own floor (core put it there), never the source level id (carryTo)
      await carryTo(followers.map(f => f.doc), dest, cx, cy, null, { preferLevel: arrived.level ?? null });
    } catch (err) {
      // Two tabs on the GM account (the MCP bridge and a browser) both run this. carryTo creates
      // with keepId, so the server takes one create and refuses the other: that refusal is the
      // election (finding -28). Any other failure still rejects ("summons did not follow").
      // Keep it this way (portals-async-3): these are embedded Tokens, and an embedded create with
      // keepId and an _id the scene already holds is refused with "already exists". The
      // blueprint's note that a keepId create *replaces* the document is about world documents
      // (journals, actors) and does not apply here. Do not swap this for a flag claim:
      // claimDocument is used only by spreadArrival (portals-async-1), never here.
      if (!/already exists/i.test(err?.message ?? "")) throw err;
      log?.debug("followers already carried by another session", err);
      continue;
    }
    try { pullHeroes(heroes, scene, dest); } catch (err) { log.warn("a following hero's player was not pulled", err); }
    const names = followers.map(f => f.name).join(", ");
    ui.notifications.info(_loc("PENTARYN_PORTALS.Notify.Followed", { name: arrived.name, names, place: dest.navName || dest.name }));
  }
}

function onDeleteToken(token, options) {
  const replacements = options?.replacements;
  if (!replacements || !game.users.activeGM?.isSelf) return;
  // One delete operation calls this hook once per token with the same options object, and the
  // others are already out of scene.tokens by then: collect them, then act once.
  const batch = pendingOps.get(options);
  if (batch) { batch.push(token); return; }
  const deleted = [token];
  pendingOps.set(options, deleted);
  const scene = token.parent;
  const held = heldIds(scene, replacements);
  setTimeout(() => bringFollowers(scene, deleted, replacements, { held })
    .catch(err => log.warn("summons did not follow", err)), 0);
}

/** The active GM: a PC went by a teleport or stairs to another place of its own map; who followed it there comes along (in a fight they move for themselves). */
async function onMoveToken(doc, move, options) {
  const of = game.pentaryn?.movement?.followersOf, scene = doc.parent;
  if (typeof of !== "function" || !game.users.activeGM?.isSelf || options.isUndo || options["pentaryn-movement"]) return;
  const { origin, destination, passed } = move;
  if (origin.level === destination.level && !(passed.waypoints.at(-1)?.action === "displace" && cameThroughPortal(doc, scene, origin))) return;
  const gmIds = gmUserIds(), lead = recordOf(doc, { gmIds });
  if (lead.type !== "character" && !lead.polymorphed || [...game.combats].some(c => c.started && [...c.combatants].some(b => b.sceneId === scene.id))) return;
  try {
    const left = of(doc, { level: origin.level }).filter(id => !(id in (options._movement ?? {})));    // the others moved in the same go
    const come = companionsOf([lead], left.map(id => ({ ...recordOf(scene.tokens.get(id), { gmIds }), follows: [lead.id] }))).map(c => c.record.doc);
    const { x, y } = tokenCentre(doc, scene.grid.size);
    if (come.length) await moveOnScene(come, x, y, null, { level: sourceLevel(doc) });
  } catch (err) { log.warn("followers did not come along", err); }
}

/** The API rows this feature contributes (api-manifest PARTY_ROWS). */
export const contribution = () => ({ rows: PARTY_ROWS, impl: { spreadArrival } });

export function install(reg, ctx) {
  log = ctx.log;
  reg.on("deleteToken", onDeleteToken, { guard: false, label: "summons follow" });
  reg.on("moveToken", onMoveToken, { label: "who follows comes along inside one map" });
  return contribution();
}

/** Nothing to clear: pendingOps is a WeakMap keyed by core's options objects. */
export function uninstall() {}
