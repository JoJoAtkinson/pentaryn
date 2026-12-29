/**
 * Pentaryn Stash — what a move writes, and what it reads back to know what is left. ADAPTER.
 *
 * Every half of a move is ONE `modifyBatch`: one round trip, and the server tries all of it before it
 * writes any of it. A refusal by the server (a copy that is there already, an item that is gone) is
 * not thrown by core, only shown; the caller looks at the world again either way.
 */

import { FLAG_KEYS, FREEZE, MODULE, MOVE_OPTION, coinData, coinsOf, copyData, itemOf, purseData, stackData, stashFlag } from "./stash-core.mjs";
import { flagPath, readFlag } from "./lib/flags.mjs";

export const PURSE_IMG = "icons/containers/bags/coinpouch-simple-leather-tan.webp";

/** A document by uuid, or null. */
export const docAt = uuid => fromUuidSync(uuid) ?? null;

const itemAt = (uuid, id) => docAt(uuid)?.items?.get(id) ?? null;
const source = doc => doc._source ?? doc;

/** The world as core/settle.mjs asks for it. */
export const seen = Object.freeze({
  actor: uuid => docAt(uuid) !== null,
  item(uuid, id) {
    const item = itemAt(uuid, id);
    return item && { quantity: source(item).system.quantity, stamp: stashFlag(item).stamp };
  },
  purse(uuid) {
    const doc = docAt(uuid);
    return doc && { coins: coinsOf(source(doc).system.currency), stamp: stashFlag(doc).stamp };
  },
  flag(uuid, id) {
    const item = itemAt(uuid, id);
    return item && itemOf(item);
  },
  marker(uuid, id) {
    const doc = docAt(uuid);
    return doc ? readFlag(doc, MODULE, `markers.${id}`) ?? null : undefined;
  },
});

/** Updates of one half, gathered per document: `{ _id, ...changes }`. */
class Updates {
  #docs = new Map();

  add(doc, changes) {
    if (!doc) return;
    const row = this.#docs.get(doc.uuid) ?? { doc, update: { _id: doc.id } };
    Object.assign(row.update, changes);
    this.#docs.set(doc.uuid, row);
  }

  /** One operation per kind and parent. A token's own actor has the token as its parent. */
  operations() {
    const groups = Map.groupBy(this.#docs.values(), r => `${r.doc.documentName} ${r.doc.parent?.uuid ?? ""}`);
    return [...groups.values()].map(rows => ({ action: "update", documentName: rows[0].doc.documentName, parent: rows[0].doc.parent ?? null, updates: rows.map(r => r.update) }));
  }
}

/** `want` key by key, never the stamp: the same update may carry the coins of this very move. */
function flagChanges(item, want) {
  const out = {};
  for (const key of FLAG_KEYS) {
    if (want[key] !== undefined) out[flagPath(MODULE, key)] = key === "knownBy" ? _replace(want.knownBy) : want[key];
    else if (readFlag(item, MODULE, key) !== undefined) out[flagPath(MODULE, key)] = _del;
  }
  return out;
}

/**
 * One batch: tried whole by the server, then written whole, in this order.
 * @param {object[]} operations  `{ action, documentName, parent, … }`
 * @param {string} id        the request id, for the option every stash write carries
 * @param {object} [options]  for every operation (`{ noHook: true }`)
 * @returns {Promise<object[][]>|null}  the documents of every step the server answered without an error. Fewer than were
 *   sent: something was refused, and this page may have taken steps for written that were not (plan-deal.mjs)
 */
export function send(operations, id, options = {}) {
  return operations.length ? foundry.documents.modifyBatch(operations.map(o => ({ ...options, [MOVE_OPTION]: id, ...o }))) : null;
}

/**
 * What is written beside new coins of `doc`: a D&D Beyond hero's own coins live in Foundry from the first time on that
 * the stash writes them, or the next sync would put back what was given away (pentaryn-importer coins-guard.mjs).
 */
export const coinsHere = doc => (doc?.documentName === "Actor" && readFlag(doc, "ddbimporter") !== undefined ? { [flagPath(MODULE, "coinsHere")]: true } : {});

const coinChanges = (doc, row, id) => ({ ...coinData(row, id), ...coinsHere(doc) });

/**
 * The first half: copies, joined stacks, coins received, the flags of what stays, and after them all
 * `note`, the desk's word on the record that they were written. Client and server take a batch's
 * operations one after the other, in the order given, and stop at an error (14.370:
 * client-backend modifyDocumentBatch, server-backend): the note never stands without the rest.
 */
export async function give(record, d, note = null) {
  const from = record.from && docAt(record.from);
  const creates = [];
  for (const [uuid, rows] of Map.groupBy(d.create, c => c.to)) {
    const data = rows.map(row => {
      if (row.source === null) return purseData(row, { name: _loc("PENTARYN_STASH.PartyPurse"), img: PURSE_IMG });
      const item = from?.items.get(row.source);
      return item ? copyData(item.toObject(), row) : null;
    }).filter(Boolean);
    if (data.length) creates.push({ action: "create", documentName: "Item", parent: docAt(uuid), data, keepId: true, keepEmbeddedIds: true });
  }
  const updates = new Updates();
  for (const row of d.raise) {
    const { _id, ...changes } = stackData(row, record.id);
    updates.add(itemAt(row.to, _id), changes);
  }
  for (const row of d.coins.filter(c => c.side === "in")) {
    const doc = docAt(row.doc);
    updates.add(doc, coinChanges(doc, row, record.id));
  }
  for (const row of d.flags) {
    const item = itemAt(row.actor, row.id);
    updates.add(item, { ...(row.want ? flagChanges(item, row.want) : {}), ...(row.freeze ? { [FREEZE]: true } : {}) });
  }
  await send([...creates, ...updates.operations(), ...(note ? [note] : [])], record.id);
}

/**
 * The second half: markers, what the giver has less of, coins given, and `pileUpdate` (the pile's
 * share records) once: by the stamp it shares with the pile's coins, so the two must stay in one batch.
 * Without the pre-hooks: when the copy has arrived, no other module may keep the
 * original there too.
 */
export async function takeAway(record, d, pileUpdate = null) {
  const from = docAt(record.from);
  const updates = new Updates();
  for (const { actor, marker } of d.mark) updates.add(docAt(actor), { [flagPath(MODULE, `markers.${marker.id}`)]: _replace(marker) });
  for (const { actor, id } of d.unmark) updates.add(docAt(actor), { [flagPath(MODULE, `markers.${id}`)]: _del });
  for (const row of d.reduce) {
    if (row.quantity <= 0) continue;
    const { _id, ...changes } = stackData(row, record.id);
    updates.add(itemAt(record.from, _id), changes);
  }
  for (const row of d.coins.filter(c => c.side === "out")) {
    const doc = docAt(row.doc);
    updates.add(doc, coinChanges(doc, row, record.id));
  }
  if (from && pileUpdate && Object.keys(pileUpdate).length && stashFlag(from).stamp !== record.id) {
    updates.add(from, { ...pileUpdate, [flagPath(MODULE, "stamp")]: record.id });
  }
  const gone = d.reduce.filter(r => r.quantity <= 0 && from?.items.has(r.id)).map(r => r.id);
  const deletes = gone.length ? [{ action: "delete", documentName: "Item", parent: from, ids: gone }] : [];
  await send([...updates.operations(), ...deletes], record.id, { noHook: true });
}

/** One new row of a Deal: the shop's goods, or what was sold, without what Item Piles keeps on it. */
function dealRow({ id, from, quantity, cp, flag }) {
  const data = copyData(from, { id, parent: null, quantity, flag });
  delete data.flags["item-piles"];
  if (cp !== null) data.system.price = { ...data.system.price, value: cp / 100, denomination: "gp" };
  return data;
}

const create = (documentName, parent, data) => ({ action: "create", documentName, parent, data, keepId: true, keepEmbeddedIds: true });
const update = (rows, changes) => {
  const all = new Updates();
  for (const row of rows) all.add(docAt(row.uuid), changes(row));
  return all.operations();
};

/** New coins and a new Party Purse. */
const coinSteps = ({ coins, newPurse }, id) => [
  ...update(coins, c => coinChanges(docAt(c.uuid), c, id)),
  ...(newPurse ? [create("Item", docAt(newPurse.to), [purseData(newPurse, { name: _loc("PENTARYN_STASH.PartyPurse"), img: PURSE_IMG })])] : []),
];

/** The receipt of a Deal, open: with all of the Deal in it, so that it can be finished from here. */
const receiptStep = ({ kind, receipt: { id, flag }, ...open }, line) =>
  create("ChatMessage", null, [{ _id: id, ...line, speaker: { alias: _loc("PENTARYN_STASH.Title") }, flags: { [MODULE]: { [kind]: { ...flag, open } } } }]);

/**
 * A Deal as the steps of its one batch, in the order of its fields: the receipt, then what is taken, then what is given.
 * @param {import("./core/market-types.mjs").Deal} deal
 * @param {{ content: string, whisper: string[] }|null} line  what the receipt says, and to whom; null: it is there, and `deal` is what is left (core/deal.mjs leftOf)
 */
export function dealOperations(deal, line) {
  const { id } = deal.receipt, itemUuid = r => `${r.actor}.Item.${r.id}`;
  const left = row => {
    const { _id, ...changes } = stackData(row, id);
    return changes;
  };
  const gone = Map.groupBy([...deal.sold.filter(s => s.quantity <= 0).map(s => s.uuid), ...deal.extra ?? []].map(docAt), item => item.parent.uuid);
  return [
    ...(line ? [receiptStep(deal, line)] : []),
    ...update(deal.wishes, w => ({ [flagPath(MODULE, `wishes.${w.id}`)]: w.wish === null ? _del : _replace(w.wish) })),
    // a container is always 1 in dnd5e: sold out is Item Piles' own mark, and the row stays for Undo
    ...update(deal.stock, s => ({ ...(docAt(s.uuid).type === "container" ? { "flags.item-piles.item.notForSale": s.quantity < 1 } : { "system.quantity": s.quantity }),
      [flagPath(MODULE, "stamp")]: id })),
    ...update(deal.sold.filter(s => s.quantity > 0), left),
    ...[...gone.values()].map(items => ({ action: "delete", documentName: "Item", parent: items[0].parent, ids: items.map(i => i.id) })),
    ...update(deal.mark.map(m => ({ ...m, uuid: m.actor })), m => ({ [flagPath(MODULE, `markers.${m.marker.id}`)]: _replace(m.marker) })),
    ...update(deal.freeze.map(f => ({ uuid: itemUuid(f) })), () => ({ [FREEZE]: true })),
    ...coinSteps(deal, id),
    ...update(deal.back, left),
    ...[...Map.groupBy(deal.items, i => i.to)].map(([to, rows]) => create("Item", docAt(to), rows.map(dealRow))),
  ];
}

/** The world as core/deal.mjs leftOf asks for it. @param {string[]} ids  whose items may hold what was bought */
export const seenBy = ids => ({
  ...seen,
  item: uuid => { const { parent, id } = docAt(uuid) ?? {}; return id ? seen.item(parent.uuid, id) : null; },
  wish: (uuid, id) => readFlag(docAt(uuid), MODULE, `wishes.${id}`) !== undefined,
  tagged: tag => ids.flatMap(id => [...(game.actors.get(id)?.items ?? [])]).filter(i => i.id === tag || readFlag(i, MODULE, "tag") === tag)
    .map(i => ({ uuid: i.uuid, id: i.id, quantity: source(i).system.quantity })),
});

/** Its receipt says that a Deal is done: from now on nobody finishes it any more. An Undo marks its buy as well: the line that says so may be deleted. */
export const closeDeal = ({ kind, receipt: { id, flag }, actor }) => send(kind === "tick" ? [tickStep(actor, _del, ".open")] :
  [{ action: "update", documentName: "ChatMessage", parent: null, updates: [{ _id: id, [flagPath(MODULE, `${kind}.open`)]: _del },
    ...(game.messages.has(flag.of) ? [{ _id: flag.of, [flagPath(MODULE, "buy.undone")]: true }] : [])] }], id, { noHook: true });

const tickStep = (actor, value, key = "") => ({ action: "update", documentName: "Actor", parent: null, updates: [{ _id: actor, [flagPath(MODULE, `party${key}`)]: value }] });

/**
 * A tick of the Party tab, and with it the party gold that somebody who leaves passes on: one batch. While the gold is on
 * its way the tick says so (`open`); cut off there, it is finished as a buy is (market-adapter.mjs openDeals).
 */
export function writeTick(actor, tick, gold, id) {
  const steps = coinSteps(gold, id);
  return send(steps.length ? [tickStep(actor, _replace({ ...tick, open: { id, ...gold } })), ...steps, tickStep(actor, _del, ".open")] : [tickStep(actor, _replace(tick))], id);
}

/** Is this chat message on the server, whatever this page believes? */
export async function isOnServer(id) {
  return (await CONFIG.DatabaseBackend.get(ChatMessage.implementation, { query: { _id: id } })).length > 0;
}

/** Keep a D&D Beyond sync off these items. */
export async function freeze(actor, ids) {
  if (ids.length) await actor.updateEmbeddedDocuments("Item", ids.map(_id => ({ _id, [FREEZE]: true })), { [MOVE_OPTION]: true });
}

/** Add to who a character has met, one key each, so a write from elsewhere merges. Open sheets are not drawn again for it. */
export async function writeMet(rows) {
  await foundry.documents.modifyBatch([{ action: "update", documentName: "Actor", parent: null, render: false,
    updates: rows.map(({ id, met }) => ({ _id: id, ...Object.fromEntries(met.map(other => [flagPath(MODULE, `met.${other}`), true])) })) }]);
}

/**
 * Delete an emptied pile's token. False: it stays, since the server has something in it that this page does not
 * know of: core drops what it hears while it loads. Of coins like that nobody is told: the answer has only items.
 * `empty()` looks once more after the answer, since something may have been put in meanwhile. What is put in
 * while the delete itself travels goes with the token: the server has no "delete if empty".
 */
export async function deleteToken(uuid, id, empty) {
  const token = docAt(uuid);
  if (!token) return true;
  const there = await CONFIG.DatabaseBackend.get(Item.implementation, { parent: token.actor });
  if (there.some(i => !token.actor.items.has(i.id))) return false;
  if (empty()) await token.delete({ [MOVE_OPTION]: id });
  return true;
}

/** One whispered line, once: its id comes from the request, so a second look posts nothing. */
export async function whisper(id, { to, content }) {
  if (game.messages.has(id)) return;
  await ChatMessage.implementation.create({ _id: id, content, whisper: to, speaker: { alias: _loc("PENTARYN_STASH.Title") } }, { keepId: true });
}
