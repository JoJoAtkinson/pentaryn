/**
 * Pentaryn Stash — feature: tells this client that something the stash shows has changed.
 *
 * Every client listens to the documents reach, load and rows are read from, and fires ONE
 * `pentaryn-stash.changed` a moment after the first change of a burst (never pushed back by the
 * next one, so a walking party cannot hold it off). It writes nothing. The window re-reads
 * `view()` on it; nothing is computed here. A change to somebody outside the party is no news: whose it
 * is, is asked once at the end of the burst.
 */

import { MODULE } from "./stash-core.mjs";
import { partyFilter } from "./party-adapter.mjs";

/** Short enough that the far side greys well within a second. */
export const SETTLE_MS = 80;

/** Hook → what kind of change it can be. */
const WATCHED = Object.freeze({
  createItem: "items", updateItem: "items", deleteItem: "items",
  updateActor: "load",
  createToken: "reach", updateToken: "reach", deleteToken: "reach",
  createWall: "reach", updateWall: "reach", deleteWall: "reach",
  updateUser: "party", userConnected: "party",
  deleteActor: "party",
  createSetting: "party", updateSetting: "party",
  createCombatant: "combat", deleteCombatant: "combat", updateCombat: "combat", deleteCombat: "combat",
});

/** Hook → whose document has to be the party's. Not deleteActor: a deleted actor is pinned no more. */
const OF_PARTY = Object.freeze({
  createItem: "Item", updateItem: "Item", deleteItem: "Item", updateActor: "Actor",
  createToken: "Token", updateToken: "Token", deleteToken: "Token", createWall: "Wall", updateWall: "Wall", deleteWall: "Wall",
});

/** The settings the stash shows something of: the pinning switch, our own, and the History list. */
function settingKind(key = "") {
  if (key === `${MODULE}.history`) return "history";
  return key === "pentaryn-pins.pinning" || key.startsWith(`${MODULE}.`) ? "party" : null;
}

/** A move's own record on a GM's User, or the window's switch: nothing anybody's window shows. */
const onlyOurs = changes => Object.keys(changes?.flags ?? {}).join() === MODULE && Object.keys(changes).every(k => ["_id", "_stats", "flags"].includes(k));

const kinds = new Set();
/** Changes whose document still has to be asked about: `[kind, type, doc]`. */
const asked = [];
let timer = null;

export function install(reg, ctx) {
  const flush = () => {
    timer = null;
    const concerns = asked.length ? partyFilter() : null;
    for (const [kind, type, doc] of asked.splice(0)) if (!kinds.has(kind) && concerns(type, doc)) kinds.add(kind);
    const changed = [...kinds].sort();
    kinds.clear();
    if (!changed.length) return;
    ctx.emit("changed", { kinds: changed });
  };
  for (const [hook, kind] of Object.entries(WATCHED)) {
    reg.on(hook, (doc, changes) => {
      if (kind === "items" && doc?.parent?.documentName !== "Actor") return;
      if (hook === "updateUser" && onlyOurs(changes)) return;
      const what = hook.endsWith("Setting") ? settingKind(doc?.key) : kind;
      if (!what) return;
      if (OF_PARTY[hook]) asked.push([what, OF_PARTY[hook], doc]);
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
