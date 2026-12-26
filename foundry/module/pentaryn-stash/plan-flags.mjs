/**
 * Pentaryn Stash — the plans that write flags only, on things that stay where they are: share, make
 * private, Tell them, Move to…. What a plan is: moves.mjs, which puts them on the desk.
 */

import { checkGroup, checkShare, checkTell, checkUnshare, flagFor, flagRecord, no, rawFlag, reachOf, withKnowers, yes } from "./stash-core.mjs";
import { itemAt, partyCut } from "./party-adapter.mjs";
import { refusalText } from "./text-adapter.mjs";
import { Flags, acting, count, doer, event, memberOf, refuse } from "./plan-parts.mjs";

/** More than anybody ticks by hand; keeps a crafted request small. */
const MAX_ITEMS = 200;

const named = (cut, ids) => ids.map(id => ({ id, name: memberOf(cut, id)?.name ?? "" }));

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

export function share({ requestId, items }, { sender, now }) {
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

export function unshare({ requestId, items }, { sender, now }) {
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

export function tell({ requestId, actor }, { sender, now }) {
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

export function setGroup({ requestId, item: ref, group = null, actor }, { sender, now }) {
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
