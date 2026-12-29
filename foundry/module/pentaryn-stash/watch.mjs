/**
 * Pentaryn Stash — feature: tells this client that something the stash shows has changed.
 *
 * Every client listens to the documents reach, load and rows are read from, and fires ONE
 * `pentaryn-stash.changed` a moment after the first change of a burst (never pushed back by the
 * next one, so a walking party cannot hold it off). It writes nothing. The window re-reads
 * `view()` on it; nothing is computed here. A change to somebody outside the party is no news, unless it is a
 * shop (`market`: its goods and prices): whose it is, is asked once at the end of the burst.
 */

import { MODULE } from "./stash-core.mjs";
import { readFlag } from "./lib/flags.mjs";
import { partyFilter } from "./party-adapter.mjs";
import { isMerchant } from "./shop-adapter.mjs";

/** Short enough that the far side greys well within a second. */
export const SETTLE_MS = 80;

/** Hook → what kind of change it is, and `of`: whose document has to be the party's. Not deleteActor: a deleted actor is pinned no more. */
const WATCHED = Object.freeze({
  createItem: { kind: "items", of: "Item" }, updateItem: { kind: "items", of: "Item" }, deleteItem: { kind: "items", of: "Item" },
  updateActor: { kind: "load", of: "Actor" },
  createActiveEffect: { kind: "load", of: "Effect" }, updateActiveEffect: { kind: "load", of: "Effect" }, deleteActiveEffect: { kind: "load", of: "Effect" },
  createToken: { kind: "reach", of: "Token" }, updateToken: { kind: "reach", of: "Token" }, deleteToken: { kind: "reach", of: "Token" },
  createWall: { kind: "reach", of: "Wall" }, updateWall: { kind: "reach", of: "Wall" }, deleteWall: { kind: "reach", of: "Wall" },
  updateUser: { kind: userKind }, deleteUser: { kind: "party" }, userConnected: { kind: "party" },
  deleteActor: { kind: "party" },
  controlToken: { kind: () => (game.user.isGM ? "party" : null) },     // whose party a GM without a character looks at
  createSetting: { kind: settingKind }, updateSetting: { kind: settingKind },
  updateChatMessage: { kind: receiptKind }, deleteChatMessage: { kind: receiptKind },     // an Undo marks its buy after everything else is written
  createCombatant: { kind: "combat" }, deleteCombatant: { kind: "combat" }, updateCombat: { kind: "combat" }, deleteCombat: { kind: "combat" },
});

/** The settings the stash shows something of: the pinning switch, our own, and the History list. */
function settingKind({ key = "" }) {
  if (key === `${MODULE}.history`) return "history";
  return key === "pentaryn-pins.pinning" || key.startsWith(`${MODULE}.`) ? "party" : null;
}

/** Of a User only the pin and the role: other modules write their own flags there all the time (pentaryn-resume after every pan). */
function userKind(_user, changes) {
  return changes?.flags?.["pentaryn-pins"] !== undefined || changes?.role !== undefined ? "party" : null;
}

/** Of the chat only the receipts of a party buy: the Undo line is read from them. */
function receiptKind(message) {
  return readFlag(message, MODULE, "buy") ? "market" : null;
}

/** Whose an Item or an Actor is; null for anything else. */
const holderOf = (type, doc) => ({ Item: doc.parent, Actor: doc })[type] ?? null;

const kinds = new Set();
/** Changes whose document still has to be asked about: `[kind, type, doc]`. */
const asked = [];
let timer = null;

export function install(reg, ctx) {
  const flush = () => {
    timer = null;
    const concerns = asked.length ? partyFilter() : null;
    for (const [kind, type, doc] of asked.splice(0)) {
      if (!kinds.has(kind) && concerns(type, doc)) kinds.add(kind);
      if (!kinds.has("market") && isMerchant(holderOf(type, doc))) kinds.add("market");
    }
    const changed = [...kinds].sort();
    kinds.clear();
    if (!changed.length) return;
    ctx.emit("changed", { kinds: changed });
  };
  for (const [hook, { kind, of }] of Object.entries(WATCHED)) {
    reg.on(hook, (doc, changes) => {
      const what = typeof kind === "function" ? kind(doc, changes) : kind;
      if (!what) return;
      if (of) asked.push([what, of, doc]);
      else kinds.add(what);
      timer ??= setTimeout(flush, SETTLE_MS);
    }, { label: `watch: ${hook}` });
  }
}

export function uninstall() {
  clearTimeout(timer);
  timer = null;
  kinds.clear();
  asked.length = 0;
}
