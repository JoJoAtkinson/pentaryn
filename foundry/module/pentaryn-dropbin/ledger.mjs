/**
 * Pentaryn Drop Bin — FEATURE: the ledger
 * =======================================
 *
 * A record of every physical item that leaves a character's sheet, with the item's complete source object,
 * so `restore(n)` is faithful after the pile, actor or scene is long gone. Rows are only added; nothing
 * trims them, and only the GM's clear() empties the log. A character marked `noLedger` leaves none.
 *
 * Two capture paths, registered at `ready`:
 *   1. Item Piles' drop hook — an item dropped onto the canvas as a pile. Item Piles fires it on
 *      every client, so only the active GM user's client records it (DB-AC-1), on the pile's scene.
 *   2. Core `preDeleteItem` — a physical item removed from a character sheet outright, captured in the
 *      PRE hook because after deletion the data is unreachable.
 * A whole item dropped on the canvas is seen by both: the drop row takes the delete row's place and number.
 * When a pile gave the item a new id, Item Piles' pre-transfer hook has supplied the old one. Its give hook
 * tells of a gift another user accepted, which is no loss.
 *
 * Writes are funnelled to the active GM: world settings are not player-writable, file uploads are
 * GM-only, and two writers would overwrite each other's row, so every other client's entry is relayed
 * through socketlib (socketlib-adapter.mjs). The JSON mirror (assets/drop-bin/drop-log.json) is a
 * convenience for reading outside Foundry; the world setting is the source of truth.
 *
 * Adjustments rows: the socketlib relay (socketlib-dropbin-relay); Item Piles' drop hook and pile
 * checks go through piles.mjs (itempiles-corpses).
 */

import {
  MODULE, DIR, FILE, DEDUPE_MS, MIRROR_DEBOUNCE_MS, isEntryShape, isPlausibleSender, makeEntry, normaliseDeltas, listLast, findEntry, searchLog,
  briefOf, keepsLedger, shouldCaptureDelete, restoreTarget, stillThere, pileScene, resolvePile, isActiveGMSelf, takeMoved, takeGift, rememberTransfer, foldKept,
} from "./dropbin-core.mjs";
import { readLog, appendLedger, clearLog, ledgerBusy, unwritten } from "./settings.mjs";
import { dropHook, preTransferHook, giveHook, actorClassType, isValidItemPile } from "./piles.mjs";
import { registerRecord, hasSocket, executeAsGM, recordOn, resetSocket, socketlibPresent } from "./socketlib-adapter.mjs";

/* ------------------------------------------------------------------ storage */

/** Mirror to disk. Best-effort: a failed mirror must never lose the entry. */
async function writeMirror(log) {
  if (!game.user.isGM) return false;
  try {
    const FP = foundry.applications.apps.FilePicker?.implementation ?? FilePicker;
    const json = JSON.stringify(log, null, 2);
    const file = new File([json], FILE, { type: "application/json" });
    const res = await FP.upload("data", DIR, file, {}, { notify: false });
    return !!res;
  } catch (err) {
    console.warn(`${MODULE} | JSON mirror failed (the world setting is still authoritative)`, err);
    return false;
  }
}

/**
 * The mirror, trailing-debounced (items-journal-19): a burst of drops uploads the whole ledger
 * once, MIRROR_DEBOUNCE_MS after the last entry, reading the ledger when it fires. export() and
 * clear() write at once and cancel a pending one.
 */
let mirrorTimer = null;
let mirrorPending = false;
function mirrorSoon() {
  mirrorTimer ??= foundry.utils.debounce(() => {
    mirrorPending = false;
    writeMirror(readLog());
  }, MIRROR_DEBOUNCE_MS);
  mirrorPending = true;
  mirrorTimer();
}
function cancelMirror() {
  mirrorTimer?.cancel?.();
  mirrorPending = false;
}

/**
 * Entries relayed before `ready` (DB-AC-2): the relay is registered at socketlib.ready, when world
 * settings cannot be written yet. Each waits here and is recorded at ready, in arrival order.
 */
let preReady = [];

/** Record the held entries in arrival order; each relay's promise settles with its number. */
function drainPreReady() {
  const held = preReady;
  preReady = [];
  for (const it of held) recordAsGM(it.entry, it.opts).then(it.resolve, it.reject);
}

/**
 * Append one entry. GM-only — everything else routes here through socketlib.
 * appendLedger de-dupes, because two tabs of one GM account both record a drop and both get a relay, and
 * puts a drop in the place of its delete row. Before `ready` the entry is
 * held and recorded at ready (DB-AC-2); settings.set is never called before ready. A malformed entry
 * (isEntryShape) resolves null with one console warning and is never appended (dropbin-R10); so is
 * one whose userId is not an existing GM or the owner of its still-existing actor (DB-AC-3).
 * `opts` (appendEntry's) comes from this client's own drop capture, or with a row kept over a reload.
 */
async function recordAsGM(entry, opts) {
  if (!isEntryShape(entry)) {
    console.warn(`${MODULE} | malformed ledger entry ignored`, entry);
    return null;
  }
  if (!game.ready) return new Promise((resolve, reject) => preReady.push({ entry, opts, resolve, reject }));
  if (!game.user.isGM) return null;
  if (!isPlausibleSender(entry, { users: game.users, actors: game.actors })) {
    console.warn(`${MODULE} | ledger entry refused: its user is unknown, or neither a GM nor the actor's owner`, entry);
    return null;
  }
  const { n, duplicate } = await appendLedger(entry, DEDUPE_MS, opts);
  if (duplicate) return n;
  mirrorSoon();

  console.log(`${MODULE} | #${n} ${entry.reason}: ${entry.itemName} from ${entry.fromActorName}`);
  return n;
}

/**
 * Called from any client. The active GM writes; another GM hands him the entry (two clients that each
 * write the whole log lose a row) and writes it himself only when that fails. Never rejects (the capture
 * hooks do not await it): a relay with no GM online, or a failed write, is one console warning
 * naming the entry (items-journal-21), and resolves null.
 */
function submit(entry, opts) {
  const lost = err => {
    console.warn(`${MODULE} | ledger entry not recorded${game.user.isGM ? "" : " (no GM?)"}`,
      { reason: entry.reason, item: entry.itemName, actor: entry.fromActorName }, err);
    return null;
  };
  if (game.user.isGM) {
    const here = () => recordAsGM(entry, opts);
    const writer = isActiveGMSelf(game.users) || !hasSocket() ? null : game.users.activeGM;
    return (writer ? new Promise(resolve => resolve(recordOn(writer.id, entry, opts))).catch(here) : here()).catch(lost);
  }
  if (hasSocket()) return new Promise(resolve => resolve(executeAsGM("record", entry))).catch(lost);
  console.warn(`${MODULE} | no socketlib and not a GM — entry dropped`, entry);
  return null;
}

function baseEntry(reason, actor, item, quantity, scene = canvas?.scene) {
  return makeEntry(reason, { actor, item, quantity, user: game.user, scene, now: Date.now() });
}

/* ------------------------------------------------------------------- a cut */

/** Where the rows a page could not write wait for the next one: this browser tab's, one per world. */
const keptKey = () => `${MODULE}.unwritten.${game.world.id}`;

/** The page goes: keep the rows not answered yet. Best-effort, as the mirror: else one warning names them. */
function keepUnwritten() {
  const rows = unwritten();
  if (!rows.length) return;
  try {
    globalThis.sessionStorage.setItem(keptKey(), JSON.stringify(rows));
  } catch (err) {
    console.warn(`${MODULE} | ledger entries not recorded, and not kept over the reload: `
      + rows.map(({ entry }) => `${entry.itemName} from ${entry.fromActorName}`).join(", "), err);
  }
}

/** Write what the page before this one kept; a row that arrived after all is not written again (`kept`). */
function writeKept() {
  if (!game.user.isGM) return;
  try {
    const rows = JSON.parse(globalThis.sessionStorage?.getItem(keptKey()) ?? "[]");
    if (!rows.length) return;
    globalThis.sessionStorage.removeItem(keptKey());
    for (const { entry, opts } of foldKept(rows)) submit(entry, { ...opts, kept: true });
  } catch (err) {
    console.warn(`${MODULE} | could not read the ledger entries kept over the reload`, err);
  }
}

/** Undoes what reloadWhenCut listens to. */
let hangUp = null;

/**
 * socket.io forgets the reply to a write when the connection drops, and Foundry loads the page again only
 * after a gap of 5 s: after a shorter one the ledger's queue would wait for that reply for ever, and every
 * row behind it. So the page is loaded again when a write was under way, and whoever loads it, the rows go
 * along. The same rule as reloadWhenCut in pentaryn-stash/moves.mjs; both may ask at the same cut, which is
 * one reload (debounced).
 */
function reloadWhenCut() {
  let cut = false;
  const listeners = {
    disconnect: () => { cut ||= ledgerBusy(); },
    connect: () => { if (cut) foundry.utils.debouncedReload(); },
  };
  for (const [name, fn] of Object.entries(listeners)) game.socket?.on(name, fn);
  globalThis.addEventListener?.("pagehide", keepUnwritten);
  hangUp = () => {
    for (const [name, fn] of Object.entries(listeners)) game.socket?.off?.(name, fn);
    globalThis.removeEventListener?.("pagehide", keepUnwritten);
  };
}

/* ------------------------------------------------------------------- capture */

/**
 * The recent Item Piles transfers this client ran (wave 3, dropbin item 1), newest last: each its
 * source actor, when, and the items it moved as `{_id, name, type, quantity}` (rememberTransfer keeps
 * those younger than DEDUPE_MS). A drop onto an existing pile gives the item a new id on the pile;
 * takeMoved finds its id on the character here, from that actor's own transfer even when another
 * actor's ran in between, and takes it out so it never matches a later drop.
 */
let transfers = [];
/** The gifts accepted in the last DEDUPE_MS whose giver's item is still to be removed here (takeGift). */
let gifts = [];

function registerCapture(reg) {
  const DROP = dropHook();
  const PRE_TRANSFER = preTransferHook();
  const GIVE = giveHook();

  // 0. Item Piles' pre-transfer hook: remember what left the character. Returns nothing (never a veto).
  if (PRE_TRANSFER) {
    reg.on(PRE_TRANSFER, (source, sourceUpdates) => {
      try {
        const deltas = Array.isArray(sourceUpdates?.itemDeltas) ? sourceUpdates.itemDeltas : [];
        transfers = rememberTransfer(transfers, { actorId: source?.id ?? null, t: Date.now(), moved: deltas.map(d => ({
          _id: d?.item?._id ?? null, name: d?.item?.name, type: d?.item?.type, quantity: Math.abs(d?.quantity ?? 0) })) }, DEDUPE_MS);
      } catch (err) {
        console.warn(`${MODULE} | transfer capture failed`, err);
      }
    }, { label: "transfer capture" });
  }

  // 1. dropped onto the canvas as an Item Pile. Item Piles calls the hook on every client
  // (DB-AC-1): the active GM user records it — the corpses' runner rule — and the scene is the
  // pile token's, not this client's canvas. Two tabs of that GM both record; the tail dedupe
  // catches the second.
  if (DROP) {
    reg.on(DROP, (source, target, itemDeltas, position) => {
      if (!isActiveGMSelf(game.users)) return;
      try {
        const actor = source?.actor ?? source;
        if (!keepsLedger(actor)) return;
        const pile = resolvePile(target, u => globalThis.fromUuidSync?.(u));
        const scene = pileScene(pile.doc);
        for (const d of normaliseDeltas(itemDeltas)) {
          const doc = d?.item ?? d;
          const obj = doc?.toObject ? doc.toObject() : foundry.utils.duplicate(doc ?? {});
          const e = baseEntry("drop", actor, obj, Math.abs(d?.quantity ?? obj?.system?.quantity ?? 1), scene);
          e.x = position?.x ?? null;
          e.y = position?.y ?? null;
          e.pileUuid = pile.uuid;
          const taken = takeMoved(transfers, { actorId: actor?.id ?? null, item: obj, quantity: e.quantity, now: e.t });
          transfers = taken.transfers;
          const sourceId = taken.id;
          submit(e, sourceId ? { sourceId } : undefined);
        }
      } catch (err) {
        console.warn(`${MODULE} | drop capture failed`, err);
      }
    }, { label: "drop capture" });
  }

  // Item Piles' "Give to character", accepted by another user: the receiver has the item before it is
  // removed here, so that delete is no loss. With one user on both sides Item Piles removes it first,
  // and the row is the safety net. Returns nothing (never a veto).
  if (GIVE) {
    reg.on(GIVE, (source, _target, itemData, giverId, receiverId) => {
      try {
        if (giverId === receiverId) return;
        const t = Date.now();
        gifts = [...gifts.filter(g => t - g.t < DEDUPE_MS),
          { actorId: (source?.actor ?? source)?.id, itemId: itemData?.item?._id ?? itemData?.item?.id, t }];
      } catch (err) {
        console.warn(`${MODULE} | gift capture failed`, err);
      }
    }, { label: "gift capture" });
  }

  // 2. deleted straight off a character sheet — capture BEFORE it is unreachable
  reg.on("preDeleteItem", (item, options, userId) => {
    try {
      const actor = item?.parent;
      if (!shouldCaptureDelete({ userId, selfId: game.user.id, actor, characterType: actorClassType(),
        isPile: isValidItemPile, options, item })) return;
      const given = takeGift(gifts, { actorId: actor.id, itemId: item.id, now: Date.now() });
      gifts = given.gifts;
      if (given.gift) return;
      submit(baseEntry("delete", actor, item.toObject(), item.system?.quantity ?? 1));
    } catch (err) {
      console.warn(`${MODULE} | delete capture failed`, err);
    }
  }, { label: "delete capture" });
}

/* ----------------------------------------------------------------------- API */

const all = () => readLog();
/** The last n entries, newest first; `{brief: true}` drops the item sources (items-journal-28). */
function list(n = 20, opts) {
  const brief = !!opts?.brief;
  const out = listLast(readLog(), n);
  return brief ? out.map(briefOf) : out;
}
const get = n => findEntry(readLog(), n);
const search = text => searchLog(readLog(), text);

/**
 * Recreate entry #n with no toast (items-journal-28): `{ok: true, item, actor}`, or
 * `{ok: false, reason: "not-gm" | "no-entry" | "no-actor" | "not-created" | "already-there"}`
 * (not-created: a preCreateItem listener vetoed the item, the create threw — logged once — or the
 * entry has no item source; already-there: stillThere found it, at `where: {actor, item}`, and
 * `opts.force` was not set). Never rejects. Defaults to the actor it left.
 *
 * The item keeps its id where that is free: a bag and its contents belong together again, and of two
 * GM pages restoring one row at once the server refuses the second.
 */
async function restoreResult(n, target = null, opts) {
  if (!game.user.isGM) return { ok: false, reason: "not-gm" };
  const entry = findEntry(readLog(), n);
  if (!entry) return { ok: false, reason: "no-entry" };

  const actor = restoreTarget(target, entry, {
    isActor: x => x instanceof Actor, actors: game.actors, fromUuid: u => globalThis.fromUuidSync?.(u),
  });
  if (!actor) return { ok: false, reason: "no-actor" };

  // an entry with no item source has nothing to recreate (dropbin-R5)
  if (!entry.item || typeof entry.item !== "object") return { ok: false, reason: "not-created" };
  if (!opts?.force) {
    const { doc } = resolvePile(entry.pileUuid, u => globalThis.fromUuidSync?.(u));
    const where = stillThere(entry, { actors: game.actors, target: actor, pile: doc?.actor ?? doc });
    if (where) return { ok: false, reason: "already-there", where };
  }
  const obj = foundry.utils.duplicate(entry.item);
  obj.flags = { ...obj.flags, [MODULE]: { ...obj.flags?.[MODULE], restored: entry.n } };
  const keepId = !!obj._id && !actor.items.has(obj._id);
  if (!keepId) delete obj._id;
  let made;
  try {
    [made] = await actor.createEmbeddedDocuments("Item", [obj], { keepId });
  } catch (err) {
    // a server/validation error is a coded refusal, not a rejection (dropbin-R5)
    console.warn(`${MODULE} | restore #${entry.n} failed`, err);
    return { ok: false, reason: "not-created" };
  }
  // a preCreateItem listener that vetoes the item resolves the create to []
  if (!made) return { ok: false, reason: "not-created" };
  return { ok: true, item: made, actor };
}

/**
 * The legacy restore: restoreResult plus today's toasts. A refusal returns the Notification it
 * showed; success returns the created Item.
 */
async function restore(n, target = null, opts) {
  const r = await restoreResult(n, target, opts);
  if (r.ok) {
    ui.notifications.info(_loc("PENTARYN_DROPBIN.restore.restored", { item: r.item.name, actor: r.actor.name, n }));
    return r.item;
  }
  if (r.reason === "not-gm") return ui.notifications.warn(_loc("PENTARYN_DROPBIN.restore.gmOnly"));
  if (r.reason === "no-entry") return ui.notifications.error(_loc("PENTARYN_DROPBIN.restore.noEntry", { n }));
  if (r.reason === "already-there") {
    return ui.notifications.error(_loc("PENTARYN_DROPBIN.restore.alreadyThere", { n, item: r.where.item.name, actor: r.where.actor.name }));
  }
  if (r.reason === "not-created") return ui.notifications.error(_loc("PENTARYN_DROPBIN.restore.notCreated", { n }));
  return ui.notifications.error(_loc("PENTARYN_DROPBIN.restore.noActor", { n }));
}

async function exportMirror() {
  if (!game.user.isGM) return false;
  cancelMirror();
  const ok = await writeMirror(readLog());
  ui.notifications.info(ok ? _loc("PENTARYN_DROPBIN.export.ok", { path: `${DIR}/${FILE}` })
    : _loc("PENTARYN_DROPBIN.export.failed"));
  return ok;
}

async function clear() {
  if (!game.user.isGM) return false;
  const confirmed = await foundry.applications.api.DialogV2.confirm({
    window: { title: _loc("PENTARYN_DROPBIN.clear.title") },
    content: _loc("PENTARYN_DROPBIN.clear.body", { count: readLog().length })
  }).catch(() => false);
  if (!confirmed) return false;
  cancelMirror();
  await clearLog();
  await writeMirror([]);
  return true;
}

/* --------------------------------------------------------------- lifecycle */

/**
 * socketlib.ready → register the relay; ready → write the rows the last page kept, record any entry
 * relayed before ready (DB-AC-2), the capture hooks, then the entry's publish (one ready handler, as before the migration).
 */
export function install(reg, ctx) {
  ctx.expose({ ledger: { all, list, get, search, restore, restoreResult, export: exportMirror, clear } });
  if (globalThis.game?.ready && socketlibPresent()) {
    // a hot re-import after ready: socketlib.ready has fired already (socketlib hands back the
    // module's existing socket)
    try { registerRecord(recordAsGM); } catch (err) { ctx.log.warn("hot patch: the ledger relay was not re-registered", err); }
  } else {
    reg.once("socketlib.ready", () => {
      registerRecord(recordAsGM);
    }, { label: "socketlib.ready" });
  }
  ctx.onReady(() => {
    reloadWhenCut();
    writeKept();
    drainPreReady();
    registerCapture(reg);
    ctx.publish();
  }, "ledger ready");
}

/** Forget the relay, the recent transfers and gifts; a mirror still pending is written now rather than dropped. */
export function uninstall() {
  resetSocket();
  hangUp?.();
  hangUp = null;
  transfers = [];
  gifts = [];
  if (mirrorPending) {
    cancelMirror();
    void writeMirror(readLog());
  }
}
