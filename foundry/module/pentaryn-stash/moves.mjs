/**
 * Pentaryn Stash — feature: everything that writes, on the active GM (plan 2.2, 2.3, 2.6, 4, 5).
 *
 * Each move is a `plan`: it reads the party and the pile as plain data, asks the same check the
 * window greys its buttons with (core/claim.mjs), and says what to write as a record. The desk
 * (desk-adapter.mjs) stakes, writes and closes it, exactly once whoever is looking. Nothing here needs
 * a canvas: the active GM is usually the headless bot, on another scene.
 */

import {
  PHYSICAL, byId, checkClaim, checkGroup, checkLoot, checkPurse, checkShare, checkTell, checkUnshare,
  coinCount, coinsOf, flagFor, flagRecord, goesWhenEmpty, hashId, isEmptied, isNear, isPurse, kindCounts, kindOf, lastTaker, loadOf, lootedFrom, no, planMove,
  rawFlag, reachOf, seededRandom, shareTheLoad, totalWeight, withKnowers, yes,
} from "./stash-core.mjs";
import { coinsPerLb, emptyPilesGo, recordHistory, setting } from "./settings.mjs";
import { makeDesk } from "./desk-adapter.mjs";
import { actorCut, actorIdOf, audience, cutOf, itemAt, partyCut, rootOfToken, signedItems, tokenCut } from "./party-adapter.mjs";
import { pilesReady, readPile, shareUpdate } from "./pile-adapter.mjs";
import { claimLine, lootLine, refusalText } from "./text-adapter.mjs";
import { deleteToken, docAt, give, seen, takeAway, whisper } from "./write-adapter.mjs";
import { isActiveGM } from "./lib/election.mjs";

/** More than anybody ticks by hand; keeps a crafted request small. */
const MAX_ITEMS = 200;

const memberOf = (cut, id) => cut.members.find(m => m.id === id) ?? null;
const named = (cut, ids) => ids.map(id => ({ id, name: memberOf(cut, id)?.name ?? "" }));
const refuse = (code, data) => ({ answer: no(code, data) });
const count = ({ name, quantity }) => ({ name, quantity });
const event = (requestId, n, now, fields) => ({ id: `${requestId}.${n}`, at: now, by: null, from: null, to: [], items: [], coins: {}, knownBy: [], ...fields });

/** Whose character asks: the one named, else the sender's own pinned one. `undefined`: named, but nobody. */
function acting(cut, ref, sender) {
  if (ref === undefined || ref === null) return cut.members.find(m => m.users.includes(sender.id))?.id ?? null;
  if (typeof ref !== "string") return undefined;
  return actorIdOf(ref) ?? undefined;
}

/** Who a History line says did it: nobody for a GM moving another's things. */
const doer = (member, sender) => (sender.isGM && !member?.users.includes(sender.id) ? null : member?.id ?? null);

/* ── the flags: share, private, tell, Move to… ─────────────────────────── */

/** Flag rows gathered per item: a later one may add the freeze, never lose the flag. */
class Flags {
  #rows = new Map();

  set(member, item, want, freeze = false) {
    const key = `${member.id}.${item.id}`;
    const row = this.#rows.get(key) ?? { actor: member.uuid, id: item.id, want: null, freeze: false };
    if (want) row.want = want;
    row.freeze ||= freeze && !item.frozen;
    this.#rows.set(key, row);
  }

  get rows() {
    return [...this.#rows.values()];
  }
}

/** Run one check over every item asked for; the answer names each that was refused. */
function eachItem(items, cut, sender, check, onYes) {
  const refs = Array.isArray(items) ? items : [items];
  if (!refs.length || refs.length > MAX_ITEMS || refs.some(r => typeof r !== "string")) return { bad: no("BAD_ARGS", { what: "items" }) };
  const refused = [], unchanged = [], done = [];
  for (const ref of new Set(refs)) {
    const at = itemAt(ref);
    const may = at ? check(cut, { actor: at.actor, item: at.id }, { sender }) : no("BAD_ARGS", { what: "items" });
    if (!may.ok) refused.push({ item: ref, code: may.code, reason: refusalText(may.code, may.data), data: may.data });
    else if (may.unchanged) unchanged.push(ref);
    else {
      const carrier = memberOf(cut, at.actor);
      onYes({ may, carrier, item: carrier.items.find(i => i.id === at.id) });
      done.push(ref);
    }
  }
  if (!done.length && !unchanged.length) return { bad: no(refused[0].code, refused[0].data) };
  return { done, unchanged, refused: refused.map(({ data: _data, ...r }) => r) };
}

function share({ requestId, items }, { sender, now }) {
  const cut = partyCut();
  const flags = new Flags(), told = new Set(), byCarrier = new Map();
  const { bad, done, unchanged, refused } = eachItem(items, cut, sender, checkShare, ({ may, carrier, item }) => {
    const knownBy = withKnowers([carrier.id], reachOf(carrier.id, cut).inReach);
    flags.set(carrier, item, flagFor("shared", { existing: item.flag, now, knownBy }), true);
    for (const id of may.freeze) flags.set(carrier, carrier.items.find(i => i.id === id), null, true);
    for (const id of knownBy) told.add(id);
    const e = byCarrier.get(carrier.id) ?? byCarrier.set(carrier.id, { kind: "shared", by: doer(carrier, sender), from: carrier.id, items: [], knownBy }).get(carrier.id);
    e.items.push(count(item));
  });
  if (bad) return { answer: bad };
  const answer = yes({ shared: done, unchanged, refused, knownBy: named(cut, cut.members.map(m => m.id).filter(id => told.has(id))) });
  if (!done.length) return { answer };
  const events = [...byCarrier.values()].map((e, n) => event(requestId, n, now, e));
  return { record: { ...flagRecord({ requestId, kind: "share", by: sender.id, now, flags: flags.rows }), events, chat: null, answer } };
}

function unshare({ requestId, items }, { sender, now }) {
  const cut = partyCut();
  const flags = new Flags(), events = [];
  const { bad, done, unchanged, refused } = eachItem(items, cut, sender, checkUnshare, ({ may, carrier, item }) => {
    for (const id of may.clear) {
      const i = carrier.items.find(x => x.id === id);
      flags.set(carrier, i, rawFlag({ ...i.flag, shared: false }));
    }
    events.push(event(requestId, events.length, now, { kind: "private", by: doer(carrier, sender), from: carrier.id, items: [count(item)], knownBy: withKnowers(item.flag.knownBy, [carrier.id]) }));
  });
  if (bad) return { answer: bad };
  const answer = yes({ private: done, unchanged, refused });
  if (!done.length) return { answer };
  return { record: { ...flagRecord({ requestId, kind: "unshare", by: sender.id, now, flags: flags.rows }), events, chat: null, answer } };
}

function tell({ requestId, actor }, { sender, now }) {
  const cut = partyCut();
  const id = acting(cut, actor, sender);
  if (id === undefined) return refuse("BAD_ARGS", { what: "actor" });
  const reach = reachOf(id, cut);
  const may = checkTell(cut, { actor: id }, { sender, reach });
  if (!may.ok) return { answer: may };
  const answer = yes({ count: may.count, who: named(cut, may.who) });
  if (!may.count) return { answer };
  const flags = new Flags(), items = [];
  for (const t of may.tell) {
    const carrier = memberOf(cut, t.carrier);
    const item = carrier.items.find(i => i.id === t.item);
    flags.set(carrier, item, rawFlag({ ...item.flag, knownBy: withKnowers(item.flag.knownBy, t.add) }));
    items.push(count(item));
  }
  const events = [event(requestId, 0, now, { kind: "told", by: doer(memberOf(cut, id), sender), from: id, to: may.who, items, knownBy: reach.inReach })];
  return { record: { ...flagRecord({ requestId, kind: "tell", by: sender.id, now, flags: flags.rows }), events, chat: null, answer } };
}

function setGroup({ requestId, item: ref, group = null, actor }, { sender, now }) {
  const cut = partyCut();
  const id = acting(cut, actor, sender), at = itemAt(ref);
  if (id === undefined || !at) return refuse("BAD_ARGS", { what: at ? "actor" : "item" });
  const may = checkGroup(cut, { actor: id, carrier: at.actor, item: at.id, group }, { sender });
  if (!may.ok) return { answer: may };
  const carrier = memberOf(cut, at.actor);
  const item = carrier.items.find(i => i.id === at.id);
  const answer = yes({ item: `${carrier.uuid}.Item.${item.id}`, group });
  if (item.flag.group === group) return { answer };
  const flags = new Flags();
  flags.set(carrier, item, rawFlag({ ...item.flag, group }));
  return { record: { ...flagRecord({ requestId, kind: "group", by: sender.id, now, flags: flags.rows }), events: [], chat: null, answer } };
}

/* ── things that change hands ──────────────────────────────────────────── */

const giver = m => ({ uuid: m.uuid, id: m.id, ddb: m.ddb, items: signedItems(m.id), markers: m.markers });
const receiver = m => ({ uuid: m.uuid, items: signedItems(m.id), markers: m.markers });

/** "I'll carry it", and the GM dragging a row onto a carrier. */
function claim(request, { sender, now }, desk) {
  const { requestId, actor, quantity = null } = request;
  const cut = partyCut();
  const id = acting(cut, actor, sender), at = itemAt(request.item);
  if (id === undefined || !at) return refuse("BAD_ARGS", { what: at ? "actor" : "item" });
  const taken = lastTaker(desk.done(), `Actor.${at.actor}`, at.id);
  const may = checkClaim(cut, { actor: id, carrier: at.actor, item: at.id, quantity }, { sender, taken });
  if (!may.ok) return { answer: may };
  const from = memberOf(cut, at.actor), to = memberOf(cut, id);
  const item = from.items.find(i => i.id === may.item);
  const intent = planMove({ requestId, kind: "claim", by: sender.id, now, how: "shared", knownBy: [id],
    from: giver(from), to: { [id]: receiver(to) }, gives: [{ id: item.id, to: id, quantity: may.quantity }] });
  const flag = intent.create[0]?.flag;
  const knownBy = flag ? Object.keys(flag.knownBy) : signedItems(id).find(i => i.id === intent.raise[0].id).flag.knownBy;
  const answer = yes({ item: `${to.uuid}.Item.${(intent.create[0] ?? intent.raise[0]).id}`, name: item.name, quantity: may.quantity,
    from: { id: from.id, name: from.name }, to: { id, name: to.name }, over: may.over });
  return { record: { ...intent, flags: [], answer,
    events: [event(requestId, 0, now, { kind: "taken", by: doer(to, sender), from: from.id, to: [id], items: [{ name: item.name, quantity: may.quantity }], knownBy })],
    chat: { whisper: audience(cut, knownBy), content: claimLine(answer, { byGM: doer(to, sender) === null }) } } };
}

/** The Party Purse a character carries themselves, if any. */
const ownPurse = m => m.items.find(isPurse) ?? null;

/**
 * "Somebody already took that" and "is empty" only when that is known: a GM's page that was loading when the
 * pile was made can hold it without its things (core drops what it hears too early), and says so (`unseen`).
 */
function notSeen(refused, pile, items, records) {
  const missing = refused.code === "ALREADY_LOOTED" ? items.filter(id => !pile.held.includes(id)) : [];
  if (!missing.length && !(refused.code === "EMPTY" && !pile.held.length)) return refused;
  const looted = lootedFrom(records, pile.actor);
  const known = missing.length ? missing.every(id => looted.includes(id)) : looted.length > 0;
  return known ? refused : no(refused.code, { ...refused.data, unseen: true });
}

/** One of the three loot buttons (plan 2.3). */
function loot(request, { sender, now }, desk) {
  const { requestId, mode, items = null, pile: ref } = request;
  // an object here is not a document but whatever the sender made up: its items, its place, its uuid
  if (ref !== undefined && ref !== null && typeof ref !== "string") return refuse("BAD_ARGS", { what: "pile" });
  const cut = partyCut();
  const id = acting(cut, request.actor, sender);
  if (id === undefined) return refuse("BAD_ARGS", { what: "actor" });
  const doc = id ? game.actors.get(id) : null;
  const looter = memberOf(cut, id) ?? (doc ? actorCut(doc) : null);
  const found = pileCut(ref, id, { sig: true });
  const pile = found?.actor === looter?.uuid ? null : found;
  const reach = reachOf(id, cut);
  const may = checkLoot(cut, { actor: id, mode, items }, { sender, pile, looter, reach });
  if (!may.ok) return { answer: notSeen(may, pile, items, desk.done()) };

  const map = byId(pile.items), perLb = coinsPerLb();
  const weightOf = i => (i.type === "container" ? totalWeight(i, pile.items, { coinsPerLb: perLb }) : i.weight);
  const near = mode === "share" ? may.inReach.map(x => memberOf(cut, x)) : [looter];
  const split = mode === "share"
    ? shareTheLoad({ random: seededRandom(requestId), looter: id, coins: may.coins, coinsPerLb: perLb, lightWeight: setting("lightWeight"),
      members: near.map(m => ({ id: m.id, ...m.load, counts: kindCounts(m.items) })),
      items: may.items.map(x => map.get(x)).map(i => ({ id: i.id, name: i.name, quantity: i.quantity, weight: weightOf(i), kind: kindOf(i), whole: i.type === "container" })) })
    : { gives: may.items.map(x => ({ id: x, to: id, quantity: map.get(x).quantity })), left: [], coins: coinCount(may.coins) ? { [id]: may.coins } : {},
      carried: { [id]: looter.load.carried + may.items.reduce((n, x) => n + weightOf(map.get(x)) * map.get(x).quantity, 0) + (perLb ? coinCount(may.coins) / perLb : 0) } };
  if (!split.gives.length && !Object.keys(split.coins).length) return { answer: yes({ mode, got: [], left: split.left.map(count), emptied: false }) };

  const knownBy = mode === "keep" ? [id] : may.inReach;
  const purse = mode === "carry" && coinCount(may.coins) ? ownPurse(looter) : null;
  const newPurse = mode === "carry" && coinCount(may.coins) && !purse ? { to: id, coins: may.coins } : null;
  const coins = [];
  if (purse) coins.push({ doc: `${looter.uuid}.Item.${purse.id}`, side: "in", have: purse.coins, coins: may.coins });
  else if (!newPurse) for (const m of near) if (split.coins[m.id]) coins.push({ doc: m.uuid, side: "in", have: m.coins, coins: split.coins[m.id] });
  if (coinCount(may.coins)) coins.push({ doc: pile.actor, side: "out", have: pile.coins, coins: may.coins });

  const intent = planMove({ requestId, kind: "loot", by: sender.id, now, how: mode === "keep" ? "private" : "shared", knownBy, coins, newPurse,
    from: { uuid: pile.actor, items: pile.items }, to: Object.fromEntries(near.map(m => [m.id, receiver(m)])), gives: split.gives });
  const flags = new Flags();
  if (purse) flags.set(looter, purse, rawFlag({ ...purse.flag, knownBy: withKnowers(purse.flag.knownBy, knownBy) }));

  const got = near.map(m => ({ id: m.id, name: m.name, items: split.gives.filter(g => g.to === m.id).map(g => ({ name: map.get(g.id).name, quantity: g.quantity })),
    coins: split.coins[m.id] ?? {}, over: loadOf(split.carried[m.id], m.load.limit).over })).filter(g => g.items.length || coinCount(g.coins));
  const after = { coins: items === null ? {} : pile.coins, items: pile.items.map(i => ({ ...i, quantity: intent.reduce.find(r => r.id === i.id)?.quantity ?? i.quantity })) };
  const answer = yes({ mode, got, left: split.left.map(count), emptied: isEmptied(after) });
  return { record: { ...intent, flags: flags.rows, answer, pile: { actor: pile.actor, token: pile.token },
    events: [event(requestId, 0, now, { kind: "looted", by: doer(looter, sender), from: pile.name, to: got.map(g => g.id), items: totals(got), coins: may.coins, knownBy })],
    chat: { whisper: audience(cut, mode === "keep" ? [] : knownBy), content: lootLine({ mode, name: looter.name, pile: pile.name, got, left: answer.left }) } } };
}

/** What everybody got together, one line a name. */
function totals(got) {
  const out = new Map();
  for (const { name, quantity } of got.flatMap(g => g.items)) out.set(name, (out.get(name) ?? 0) + quantity);
  return [...out].map(([name, quantity]) => ({ name, quantity }));
}

/** Put coins in the party fund, or take them out (plan 2.6). */
const fund = way => ({ requestId, purse: ref, coins: asked, actor }, { sender, now }) => {
  const cut = partyCut();
  const id = acting(cut, actor, sender), at = ref === undefined || ref === null ? null : itemAt(ref);
  if (id === undefined || (ref && !at)) return refuse("BAD_ARGS", { what: ref && !at ? "purse" : "actor" });
  const reach = reachOf(id, cut);
  const may = checkPurse(cut, { actor: id, carrier: at?.actor, purse: at?.id, coins: asked }, way, { sender, reach });
  if (!may.ok) return { answer: may };
  const m = memberOf(cut, id), carrier = memberOf(cut, may.carrier);
  const purse = carrier.items.find(i => i.id === may.purse) ?? null;
  const [taken, given] = way === "put" ? ["out", "in"] : ["in", "out"];
  const coins = [{ doc: m.uuid, side: taken, have: m.coins, coins: may.coins }];
  if (purse) coins.push({ doc: `${carrier.uuid}.Item.${purse.id}`, side: given, have: purse.coins, coins: may.coins });
  const intent = planMove({ requestId, kind: "fund", by: sender.id, now, how: "shared", knownBy: reach.inReach, gives: [], coins,
    from: { uuid: m.uuid, id, items: [] }, to: { [id]: { uuid: m.uuid, items: [] } }, newPurse: purse ? null : { to: id, coins: may.coins } });
  const sign = way === "put" ? 1 : -1;
  const within = { ...purse?.coins };
  for (const [d, n] of Object.entries(may.coins)) within[d] = (within[d] ?? 0) + sign * n;
  const knownBy = purse ? withKnowers(purse.flag.knownBy, [carrier.id]) : withKnowers(reach.inReach, [id]);
  const answer = yes({ purse: `${carrier.uuid}.Item.${purse?.id ?? intent.create[0].id}`, coins: coinsOf(within) });
  return { record: { ...intent, flags: [], answer, chat: null,
    events: [event(requestId, 0, now, { kind: "fund", by: doer(m, sender), ...(way === "put" ? { from: id } : { to: [id] }), coins: may.coins, knownBy })] } };
};

/* ── the pile ──────────────────────────────────────────────────────────── */

/** The token and actor behind a pile reference; a world actor answers with its token near the looter. */
function pileDocs(ref, rootId) {
  let doc = null;
  try {
    doc = typeof ref === "string" ? docAt(ref) : ref?.document ?? ref ?? null;
  } catch {
    return {};                                                 // a uuid into a compendium
  }
  if (doc?.documentName === "Token") return { token: doc, actor: doc.actor };
  if (doc?.documentName !== "Actor") return {};
  if (doc.token) return { token: doc.token, actor: doc };
  const scenes = [...game.scenes].filter(s => [...s.tokens].some(t => t.actorId === doc.id && t.actorLink));
  const scene = scenes.find(s => [...s.tokens].some(t => rootOfToken(t) === rootId)) ?? scenes[0];
  return { token: scene ? [...scene.tokens].find(t => t.actorId === doc.id && t.actorLink) : null, actor: doc };
}

/**
 * A pile as core/claim.mjs PileCut, for the character `rootId`; null when it is not a pile. Also
 * `actor` and `token` (uuids), `hidden`, and `goes`: it deletes itself when it is empty.
 */
export function pileCut(ref, rootId, { sig = false } = {}) {
  const { token, actor } = pileDocs(ref, rootId);
  const pile = readPile(actor);
  if (!pile) return null;
  const { items, distance, deletes, ...state } = pile;
  const looters = token && rootId ? [...token.parent.tokens].filter(t => rootOfToken(t) === rootId).map(tokenCut) : [];
  return { ...state, uuid: (token ?? actor).uuid, name: token?.name ?? actor.name, actor: actor.uuid, token: token?.uuid ?? null, hidden: token?.hidden === true,
    near: !!token && isNear(tokenCut(token), looters, { distance, size: token.parent.grid?.size }),
    goes: goesWhenEmpty(deletes, emptyPilesGo()), items: items.map(i => cutOf(i, { sig })).filter(i => PHYSICAL.includes(i.type)) };
}

/* ── the desk's last step, and the feature ─────────────────────────────── */

/** What a receiver who is gone, or whom some module lets have nothing, did not get stayed in the pile. */
function withoutLost({ answer = yes(), events = [], chat = null, ...record }, lost) {
  if (record.kind !== "loot" || !lost.length) return { answer, events, chat };
  const gone = g => lost.some(uuid => uuid === `Actor.${g.id}` || uuid.startsWith(`Actor.${g.id}.`));
  const got = answer.got.filter(g => !gone(g)), left = [...answer.left, ...answer.got.filter(gone).flatMap(g => g.items)];
  return { answer: { ...answer, got, left }, events: events.map(e => ({ ...e, to: got.map(g => g.id), items: totals(got) })), chat: null };
}

/**
 * The moves, on one desk.
 * @param {object} log
 * @param {{ timing?: object, history?: (events: object[]) => Promise }} [opts]  tests give each of their tabs its own
 */
export function makeMoves(log, { timing, history = recordHistory } = {}) {
  /** Safe to repeat: events by id, the line by id, a deleted pile is not there to delete. */
  async function after(record, lost) {
    const { answer, events, chat } = withoutLost(record, lost);
    const step = async (what, fn) => {
      try {
        await fn();
      } catch (err) {
        log.warn(`${record.kind}: ${what} failed, the move itself is done`, err);
      }
    };
    if (events.length) await step("history", () => history(events));
    if (chat) await step("chat", () => whisper(hashId("chat", record.id), { to: chat.whisper, content: chat.content }));
    if (!record.pile) return answer;
    const pile = record.pile.token ? pileCut(record.pile.token, null) : null;
    const emptied = pile ? isEmptied(pile) : answer.emptied;
    if (pile?.goes && emptied) await step("deleting the empty pile", () => deleteToken(record.pile.token, record.id));
    return { ...answer, emptied };
  }

  /** The pile's own share records, from what was planned: the desk writes them once, with the coins. */
  function pileUpdate(record) {
    const actor = record.pile && docAt(record.pile.actor);
    if (!actor) return null;
    const raw = id => actor.items.get(id)?.toObject();
    const pieces = to => [...record.create.filter(c => c.to === to && c.source && !c.parent).map(c => [c.source, c.quantity]),
      ...record.raise.filter(r => r.to === to).flatMap(r => r.parts.map(p => [p.source, p.take]))]
      .map(([id, quantity]) => ({ raw: raw(id), quantity })).filter(i => i.raw);
    const taken = record.answer.got.map(g => ({ who: `Actor.${g.id}`, items: pieces(`Actor.${g.id}`), coins: g.coins }));
    return shareUpdate(actor, taken, { emptied: record.answer.emptied });
  }

  const desk = makeDesk({ log, seen, give, after, timing, takeAway: (record, d) => takeAway(record, d, pileUpdate(record)) });
  const at = plan => (request, by) => desk.ask({ id: request.requestId, by: by.sender.id }, () => plan(request, by, desk), { dryRun: request.dryRun === true });
  return {
    share: at(share), unshare: at(unshare), tell: at(tell), claim: at(claim), loot: at(loot), setGroup: at(setGroup),
    "purse.put": at(fund("put")), "purse.take": at(fund("take")),
    /** Finish or undo what a reload cut off; the active GM only. Never throws. */
    async resume({ dryRun = false } = {}) {
      if (!dryRun && !isActiveGM()) return no("NOT_GM", { what: "resume" });
      try {
        return yes(await desk.resume({ dryRun }));
      } catch (err) {
        log.error("resume", err);
        return no("INTERNAL", { what: "resume" });
      }
    },
    open: desk.open,
  };
}

export function install(reg, ctx) {
  const { open, ...moves } = makeMoves(ctx.log);
  ctx.expose({
    partyCut, pileCut, moves,
    checks: () => {
      const waiting = open();
      return [{ label: "item-piles can be read", ok: pilesReady() }, { label: "no move was left half done", ok: !waiting.length, detail: waiting.join(", ") || null }];
    },
  });
  // a GM's tab that goes in the middle of a move leaves it open: whoever is the active GM now closes it
  reg.on("userConnected", (user, connected) => {
    if (!connected && user.isGM && isActiveGM()) void moves.resume();
  }, { label: "moves: a GM left" });
}

export function uninstall() {}
