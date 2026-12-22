/**
 * Pentaryn Stash — feature: what the active GM notices by itself.
 *  - unpin   a character leaves the party with shared things on them: a whisper to the GMs (plan 3)
 *  - gone    a shared thing is off its carrier's sheet, and not by a move: a History line (2.4), "used up"
 *            only when that is what happened, else "no longer has"
 *  - bags    a thing put into a shared bag of a D&D Beyond character is shared from then on, so it is
 *            frozen against a sync like the rest of the bag (4)
 */

import { MOVE_OPTION, byId, hashId, isShared, isStashable, seededRandom, withKnowers } from "./stash-core.mjs";
import { recordHistory } from "./settings.mjs";
import { cutOf, isDdb, itemCuts, partyCut, pinnedIds, rootIdOf } from "./party-adapter.mjs";
import { leftLine } from "./text-adapter.mjs";
import { freeze, whisper } from "./write-adapter.mjs";
import { isActiveGM } from "./lib/election.mjs";

/** Long enough for a pin that moves to another player (off one user, on another) to be no unpinning. */
export const SETTLE_MS = 500;
/** A copy this young elsewhere in the party: it was handed over on the sheets, not used up. */
const HANDED_MS = 10000;

let pinned = null;
let timer = null;
/** Actors whose bags got something new, until the burst (a whole sync) is over. */
const bagged = new Set();
let bagTimer = null;

/** Two tabs of one GM account both see it: the later one finds the line there already. */
const stagger = () => seededRandom(game.socket?.id ?? "")() * 600;

async function whoLeft(log) {
  const before = pinned, now = pinnedIds();
  pinned = now;
  if (!before || !isActiveGM()) return;
  for (const id of before) {
    const actor = now.has(id) ? null : game.actors.get(id);
    const items = actor ? itemCuts(actor).filter(i => i.flag.shared && isStashable(i)) : [];
    if (!items.length) continue;
    const stamp = Math.floor(Date.now() / 60000);
    try {
      await whisper(hashId("unpin", id, stamp), { to: [...game.users].filter(u => u.isGM).map(u => u.id), content: leftLine({ name: actor.name, items }) });
    } catch (err) {
      log.warn("unpin notice", err);
    }
  }
}

/** Was this handed to somebody on the character sheets? Then the same thing has just appeared there. */
function handedOver(cut, item, carrier) {
  const now = Date.now();
  return cut.members.some(m => m.id !== carrier && [...(game.actors.get(m.id)?.items ?? [])].some(i => {
    const c = cutOf(i);
    return c.name === item.name && c.type === item.type && c.flag.since === item.flag.since && now - (i._stats?.createdTime ?? 0) < HANDED_MS;
  }));
}

/** dnd5e deletes the last one of a stack that is set to go when it is empty; a stack thrown away was not used. */
const lastOneUsed = item => item.type === "consumable" && item.system.quantity === 1 && item.system.uses?.autoDestroy === true;

function goneFrom(doc, { id, kind, quantity }, log) {
  const item = cutOf(doc);
  if (!item.flag.shared || !isStashable(item)) return;
  const cut = partyCut(), carrier = rootIdOf(doc.parent);
  if (!cut.members.some(m => m.id === carrier) || handedOver(cut, item, carrier)) return;
  recordHistory([{ id, at: Date.now(), kind, by: carrier, from: carrier, to: [], items: [{ name: item.name, quantity }], coins: {}, knownBy: withKnowers(item.flag.knownBy, [carrier]) }])
    .catch(err => log.warn("history: gone", err));
}

/** One write per character for everything that lies unfrozen in a shared bag. */
async function freezeBags(log) {
  const ids = [...bagged];
  bagged.clear();
  for (const id of ids) {
    const actor = game.actors.get(id);
    if (!actor) continue;
    const items = itemCuts(actor), map = byId(items);
    try {
      await freeze(actor, items.filter(i => i.container && !i.frozen && isStashable(i) && isShared(i, map)).map(i => i.id));
    } catch (err) {
      log.warn("freezing a shared bag's contents", err);
    }
  }
}

const byMove = options => options?.[MOVE_OPTION] !== undefined;

export function install(reg, ctx) {
  const look = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void whoLeft(ctx.log), SETTLE_MS + stagger());
  };
  if (game.ready) pinned = pinnedIds();
  else reg.once("ready", () => { pinned = pinnedIds(); }, { label: "notices: who is pinned" });
  reg.on("updateUser", (_user, changes) => {
    if (changes?.flags?.["pentaryn-pins"] !== undefined) look();
  }, { label: "notices: unpin" });
  reg.on("deleteUser", look, { label: "notices: a pinned user deleted" });
  const intoBag = (item, options) => {
    const actor = item.parent;
    if (!isActiveGM() || byMove(options) || !item.system?.container || actor?.documentName !== "Actor" || actor.isToken || !isDdb(actor)) return;
    bagged.add(actor.id);
    clearTimeout(bagTimer);
    bagTimer = setTimeout(() => void freezeBags(ctx.log), SETTLE_MS);
  };
  reg.on("createItem", intoBag, { label: "notices: new in a bag" });
  reg.on("updateItem", (item, changes, options) => {
    if (changes?.system?.container) intoBag(item, options);
  }, { label: "notices: put into a bag" });
  reg.on("deleteItem", (item, options) => {
    if (!isActiveGM() || byMove(options) || item.parent?.documentName !== "Actor" || !(item.system?.quantity > 0)) return;
    goneFrom(item, { id: `used.${item.id}.gone`, kind: lastOneUsed(item) ? "used" : "gone", quantity: item.system.quantity }, ctx.log);
  }, { label: "notices: used up, deleted" });
  reg.on("updateItem", (item, changes, options) => {
    if (!isActiveGM() || byMove(options) || item.parent?.documentName !== "Actor" || changes?.system?.quantity !== 0) return;
    goneFrom(item, { id: `used.${item.id}.${item._stats?.modifiedTime ?? 0}`, kind: "used", quantity: 1 }, ctx.log);
  }, { label: "notices: used up, none left" });
}

export function uninstall() {
  clearTimeout(timer);
  timer = null;
  clearTimeout(bagTimer);
  bagTimer = null;
  bagged.clear();
  pinned = null;
}
