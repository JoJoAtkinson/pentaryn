/**
 * Pentaryn Drop Bin — the ledger's pure half
 * ==========================================
 *
 * The entry shape, the dedupe rule, the append, the reads over a log and the delete-capture guards.
 * No Foundry global is touched: everything a rule needs from the world (the user, the scene, the
 * clock, Item Piles' answers) is passed in, so `node test/run.mjs` proves it bare.
 */

import { MODULE } from "./loot-core.mjs";

/** Where the JSON mirror goes (Data/assets/drop-bin/drop-log.json). */
export const DIR = "assets/drop-bin";
export const FILE = "drop-log.json";
/**
 * Two entries with the same key this close together are one event seen on two clients. Also the time in
 * which a drop row replaces its delete row (dropReplacesTail) and for which a transfer or a gift is
 * remembered (rememberTransfer, takeMoved, takeGift): shorter, and one drop leaves two rows.
 */
export const DEDUPE_MS = 2000;
/** The JSON mirror is written this long after the last entry of a burst (export() writes at once). */
export const MIRROR_DEBOUNCE_MS = 2000;

/** The operation option every pentaryn-stash write carries: the request's id, or true (its README, "Flags other modules read"). */
export const STASH_OPTION = "pentarynStash";

/** The ready line's size hint: the ledger as JSON, in whole KB (at least 1 when not empty). */
export const ledgerKB = log => (log.length ? Math.max(1, Math.round(JSON.stringify(log).length / 1024)) : 0);

/**
 * The fields that identify one loss: reason, item name, the actor it left, the quantity, the item
 * source's _id and the pile it went to (dropbin-EC-2) — so a second same-named item lost within
 * DEDUPE_MS is its own entry, while one event seen on two clients is still one.
 */
export const dedupeKey = e => `${e.reason}|${e.itemName}|${e.fromActorId}|${e.quantity}|${e.item?._id ?? ""}|${e.pileUuid ?? ""}`;

/** The log's last entry when `entry` repeats it within `dedupeMs`, else null. */
export function duplicateOfTail(log, entry, dedupeMs = DEDUPE_MS) {
  const tail = log[log.length - 1];
  return tail && dedupeKey(tail) === dedupeKey(entry) && entry.t - tail.t < dedupeMs ? tail : null;
}

/**
 * The shape an entry must have to be appended (dropbin-R10): an object whose reason is 'drop' or
 * 'delete', with a string itemName, numeric t and quantity, and an item that is null or an object.
 * A relayed entry is checked before it joins a batch, so a malformed one cannot reject the others.
 */
export const isEntryShape = e =>
  !!e && typeof e === "object" && (e.reason === "drop" || e.reason === "delete") && typeof e.itemName === "string"
  && typeof e.t === "number" && typeof e.quantity === "number" && (e.item === null || typeof e.item === "object");

/**
 * The relayed entry's sender is plausible (DB-AC-3): socketlib hands the relay no sender id, so
 * `entry.userId` must name an existing user who is a GM or owns the actor `entry.fromActorId` —
 * the ownership test only when that actor still exists. Forging past it needs the console.
 */
export function isPlausibleSender(entry, { users, actors }) {
  const user = typeof entry?.userId === "string" ? users?.get(entry.userId) : null;
  if (!user) return false;
  if (user.isGM) return true;
  const actor = entry.fromActorId ? actors?.get(entry.fromActorId) : null;
  return !actor || actor.testUserPermission(user, "OWNER") === true;
}

/**
 * A drop that finishes the tail's 'delete' row (DB-AC-1 live, FIX-3): Item Piles' drop removes the
 * item from the character on the active GM's client before it fires the drop hook, so the sheet-delete
 * capture has just recorded that same item (same actor, same item source _id, within `dedupeMs`).
 * The drop is the one row; it takes the delete row's place and number. The tail's `_id` may match the
 * drop item's own `_id` (a new pile keeps it) or `sourceId`, the id the item had on the character when
 * an existing pile gave it a new one (takeMoved, wave 3 item 1): either one, so a wrong `sourceId`
 * never hides the own-id match.
 */
export function dropReplacesTail(log, entry, dedupeMs = DEDUPE_MS, sourceId = null) {
  const tail = log[log.length - 1];
  const ids = [entry?.item?._id, sourceId].filter(Boolean);
  return !!(tail && entry?.reason === "drop" && tail.reason === "delete" && ids.length && ids.includes(tail.item?._id)
    && tail.fromActorId === entry.fromActorId && entry.t - tail.t < dedupeMs);
}

/**
 * The rows kept over a reload, `{entry, opts}`, without a delete whose drop is kept too: the log may hold
 * that drop in its place already, and the delete would come back as a second loss.
 */
export function foldKept(rows) {
  const out = [];
  for (const row of rows) {
    if (dropReplacesTail(out.map(r => r.entry), row.entry, DEDUPE_MS, row.opts?.sourceId)) out.pop();
    out.push(row);
  }
  return out;
}

/** Most transfers kept (wave 3 item 1): far more than one burst of drops within `dedupeMs`. */
export const TRANSFERS_KEPT = 32;

/**
 * The recent-transfers list with `transfer` added (wave 3, dropbin item 1): one entry per Item Piles
 * transfer, `{actorId, t, moved: [{_id, name, type, quantity}]}`. Entries `dedupeMs` older than
 * `transfer` are dropped, and at most TRANSFERS_KEPT stay. Never mutates its input.
 */
export function rememberTransfer(transfers, transfer, dedupeMs = DEDUPE_MS) {
  const kept = (transfers ?? []).filter(x => x && transfer.t - x.t < dedupeMs);
  return [...kept, transfer].slice(-TRANSFERS_KEPT);
}

/**
 * The id on the character of the item a drop moved, taken out of the recent-transfers list (wave 3,
 * dropbin item 1). A drop onto an existing pile is Item Piles' `_transferItems`: its
 * `preTransferItems` hook names the character's items it moves, then the pile gets the item under a
 * new id. Only this actor's transfers younger than `dedupeMs` count (another actor's, such as a player
 * looting a corpse in between, are passed over); the newest is tried first, by `_id`, then by name,
 * type and quantity. A matched item is removed from its transfer, so it never matches a second drop.
 * @returns {{ id, transfers }} — `id` null on no match.
 */
export function takeMoved(transfers, { actorId, item, quantity, now, dedupeMs = DEDUPE_MS }) {
  const list = transfers ?? [];
  const live = i => list[i] && list[i].actorId === actorId && now - list[i].t < dedupeMs;
  const tests = [m => !!item?._id && m._id === item._id,
    m => m.name === item?.name && m.type === item?.type && m.quantity === quantity];
  for (const hit of tests) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (!live(i)) continue;
      const moved = list[i].moved ?? [];
      const k = moved.findIndex(hit);
      if (k < 0) continue;
      const next = list.slice();
      next[i] = { ...list[i], moved: moved.filter((_, j) => j !== k) };
      return { id: moved[k]._id ?? null, transfers: next };
    }
  }
  return { id: null, transfers: list };
}

/**
 * The accepted gift (`{actorId, itemId, t}`) this delete is the giver's end of, taken out of the list so
 * it counts once: the receiver has the thing already. @returns {{ gift, gifts }}, `gift` null on no match.
 */
export function takeGift(gifts, { actorId, itemId, now, dedupeMs = DEDUPE_MS }) {
  const gift = gifts.find(g => g.actorId === actorId && g.itemId === itemId && now - g.t < dedupeMs) ?? null;
  return { gift, gifts: gift ? gifts.filter(g => g !== gift) : gifts };
}

/**
 * Append `entry` as number `counter + 1`, recognise it as a repeat of the tail, or (a drop finishing
 * the tail's delete, dropReplacesTail) put it in the tail's place under the tail's number. `sourceId`:
 * as dropReplacesTail. `kept`: a row kept over a reload; it may have been written after all, by that page
 * or by another GM, and others after it, so the whole log is searched for it. Never mutates its inputs.
 * @returns {{ log, counter, n, duplicate }} — on a duplicate the log and counter are the ones passed in
 * and `n` is the number of the row that is there.
 */
export function appendEntry(log, counter, entry, dedupeMs = DEDUPE_MS, { sourceId, kept } = {}) {
  const tail = kept ? log.find(e => dedupeKey(e) === dedupeKey(entry) && Math.abs(entry.t - e.t) < dedupeMs)
    : duplicateOfTail(log, entry, dedupeMs);
  if (tail) return { log, counter, n: tail.n, duplicate: true };
  if (dropReplacesTail(log, entry, dedupeMs, sourceId)) {
    const n = log[log.length - 1].n;
    return { log: [...log.slice(0, -1), { n, ...entry }], counter, n, duplicate: false };
  }
  const n = (counter ?? 0) + 1;
  return { log: [...log, { n, ...entry }], counter: n, n, duplicate: false };
}

/**
 * One ledger entry (key order is the stored shape; golden/ledger-entry.json pins it). `item` is the
 * item's complete source object, so a restore is faithful after the pile, actor or scene is gone. It is
 * that one document: a container's contents are rows of their own.
 * `t` and `iso` come from the same `now`.
 */
export function makeEntry(reason, { actor, item, quantity, user, scene, now }) {
  return {
    t: now,
    iso: new Date(now).toISOString(),
    reason,
    userId: user.id,
    userName: user.name,
    fromActorId: actor?.id ?? null,
    fromActorName: actor?.name ?? null,
    fromActorUuid: actor?.uuid ?? null,
    itemName: item?.name ?? "(unnamed)",
    itemType: item?.type ?? null,
    quantity: quantity ?? item?.system?.quantity ?? 1,
    sceneId: scene?.id ?? null,
    sceneName: scene?.name ?? null,
    x: null, y: null,
    pileUuid: null,
    item: item ?? null
  };
}

/**
 * The scene a dropped pile sits on (DB-AC-1): the pile token's parent, or a synthetic pile actor's
 * token's; null for anything else (a world actor, an unresolved uuid). Never the recording client's
 * canvas, which may show another scene.
 */
export function pileScene(target) {
  const token = target?.documentName === "Actor" ? target.token : target;
  return token?.documentName === "Token" ? token.parent ?? null : null;
}

/**
 * The pile Item Piles' drop hook names (DB-AC-1 live, FIX-3), as `{doc, uuid}`. Item Piles 3.3.4 passes
 * a uuid string (dropped onto an existing pile; its callHook resolves it to the document when it can),
 * the document itself, or — dropped onto empty ground — `_createItemPile`'s return value
 * `{tokenUuid, actorUuid}`, which its callHook leaves as a plain object. `fromUuid` stands for
 * `fromUuidSync`; a throw or a miss is a null doc, the uuid is kept. Anything else is nothing.
 */
export function resolvePile(target, fromUuid) {
  const find = uuid => {
    try { return (uuid && fromUuid?.(uuid)) || null; } catch { return null; }
  };
  if (typeof target === "string") return { doc: find(target), uuid: target };
  if (!target || typeof target !== "object") return { doc: null, uuid: null };
  if (target.documentName) return { doc: target, uuid: target.uuid ?? null };
  const uuid = target.tokenUuid || target.actorUuid || null;
  return { doc: find(target.tokenUuid) ?? find(target.actorUuid), uuid };
}

/**
 * A copy this close to the loss is the thing itself, handed over. The same rule as HANDED_MS in
 * pentaryn-stash/notices.mjs: change both.
 */
export const HANDED_MS = 10000;

/**
 * Where the thing of `entry` still, or again, is, as `{actor, item}`; null when nowhere, so a restore
 * doubles nothing. In this order: in its pile; restored from this row before, wherever it went; a delete
 * that never went through, or was undone; under its old id on somebody who got it since (Item Piles keeps
 * the id; the rest of a stack keeps it too, but is older than the loss); the same name and type, made at
 * that moment (dnd5e's sheet drag gives a new id). `pile` is the pile's actor, or null.
 */
export function stillThere(entry, { actors, target, pile }) {
  const everyone = [...new Set([target, ...actors])];
  const find = (who, test) => {
    for (const actor of who) {
      const item = [...(actor?.items ?? [])].find(test);
      if (item) return { actor, item };
    }
    return null;
  };
  const sameId = i => !!entry.item._id && i.id === entry.item._id;
  const since = i => (i._stats?.createdTime ?? 0) - entry.t;
  return find([pile], sameId)
    ?? find([pile, ...everyone], i => i.flags?.[MODULE]?.restored === entry.n)
    ?? (entry.reason === "delete" ? find(everyone.filter(a => a === target || a.id === entry.fromActorId), sameId) : null)
    ?? find(everyone, i => sameId(i) && since(i) >= -HANDED_MS)
    ?? find(everyone, i => i.name === entry.item.name && i.type === entry.item.type && Math.abs(since(i)) < HANDED_MS);
}

/** Item Piles passes one delta or an array of them. */
export const normaliseDeltas = itemDeltas => (Array.isArray(itemDeltas) ? itemDeltas : [itemDeltas].filter(Boolean));

/** The last `n` entries, newest first; n === 0 is none (dropbin-R1: slice(-0) is the whole log). */
export const listLast = (log, n = 20) => (n === 0 ? [] : log.slice(-n).reverse());

/** Entry number `n` (a number or a numeric string), or null. */
export const findEntry = (log, n) => log.find(e => e.n === Number(n)) ?? null;

/** The compact row `list(n, {brief: true})` returns: no item source (key order pinned). */
export const briefOf = e => ({
  n: e.n, iso: e.iso, reason: e.reason, itemName: e.itemName, itemType: e.itemType, quantity: e.quantity,
  fromActorName: e.fromActorName, sceneName: e.sceneName, pileUuid: e.pileUuid,
});

/** Entries whose item name contains `text`, case-insensitive. `String(text)`: undefined searches "undefined". */
export const searchLog = (log, text) => {
  const q = String(text).toLowerCase();
  return log.filter(e => (e.itemName ?? "").toLowerCase().includes(q));
};

/**
 * Whether what leaves this actor is recorded: not when it is marked as a test character. Its own flags
 * say it, with no walk to a root actor: an unlinked token's actor includes the world actor's flags, and
 * dnd5e copies the original's onto a transformed form.
 */
export const keepsLedger = actor => actor?.flags?.[MODULE]?.noLedger !== true;

/**
 * Whether a `preDeleteItem` is a loss to record: this client's own delete of a physical item, off an Actor of the
 * character type (Item Piles' ACTOR_CLASS_TYPE) that is not itself a pile, and not a party stash move
 * (0.5.0): that item is on another sheet, and restoring it here would double it.
 */
export function shouldCaptureDelete({ userId, selfId, actor, characterType, isPile, options, item }) {
  if (userId !== selfId) return false;                 // one client records, not all
  if (!actor || actor.documentName !== "Actor") return false;
  if (actor.type !== characterType) return false;     // characters only
  if (isPile?.(actor)) return false;                   // piles are not losses
  if (!keepsLedger(actor)) return false;
  if (options?.[STASH_OPTION]) return false;
  return item?.system?.quantity !== undefined;         // goods: dnd5e gives a spell, feat or class no quantity
}

/**
 * restore()'s target (dropbin-R3): null/undefined is the actor the entry left; otherwise an Actor
 * (a synthetic token actor too) as given, a TokenDocument's actor, or a string that is an actor id,
 * an exact actor name, or an Actor/Token UUID. An explicit target that does not resolve is null,
 * never the actor the entry left. The actor the entry left (dropbin-R4) is `fromActorUuid` first —
 * an unlinked token's synthetic actor while that token exists — then the base actor by
 * `fromActorId`. `isActor` stands for `instanceof Actor`; `actors` for `game.actors`; `fromUuid`
 * for `fromUuidSync`.
 */
export function restoreTarget(target, entry, { isActor, actors, fromUuid = () => null }) {
  const asActor = doc => {
    if (doc?.documentName === "Token") return doc.actor ?? null;
    return doc && isActor(doc) ? doc : null;
  };
  const byUuid = uuid => {
    try { return asActor(fromUuid?.(uuid) ?? null); } catch { return null; }
  };
  if (target === null || target === undefined) {
    return (entry.fromActorUuid ? byUuid(entry.fromActorUuid) : null) ?? actors.get(entry.fromActorId) ?? null;
  }
  if (typeof target !== "string") return asActor(target);
  return asActor(actors.get(target) ?? actors.getName(target) ?? null) ?? (target.includes(".") ? byUuid(target) : null);
}
