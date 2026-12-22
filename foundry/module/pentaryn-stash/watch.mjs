/**
 * Pentaryn Stash — feature: tells this client that something the stash shows has changed.
 *
 * Every client listens to the documents reach, load and rows are read from, and fires ONE
 * `pentaryn-stash.changed` a moment after the first change of a burst (never pushed back by the
 * next one, so a walking party cannot hold it off). It writes nothing. The window re-reads
 * `view()` on it; nothing is computed here.
 */

/** Short enough that the far side greys well within a second. */
export const SETTLE_MS = 80;

/** Hook → what kind of change it can be. */
const WATCHED = Object.freeze({
  createItem: "items", updateItem: "items", deleteItem: "items",
  updateActor: "load",
  createToken: "reach", updateToken: "reach", deleteToken: "reach",
  createWall: "reach", updateWall: "reach", deleteWall: "reach",
  updateUser: "party", userConnected: "party",
  createCombatant: "combat", deleteCombatant: "combat", updateCombat: "combat", deleteCombat: "combat",
});

const kinds = new Set();
let timer = null;

export function install(reg, ctx) {
  const flush = () => {
    timer = null;
    const changed = [...kinds].sort();
    kinds.clear();
    ctx.emit("changed", { kinds: changed });
  };
  for (const [hook, kind] of Object.entries(WATCHED)) {
    reg.on(hook, doc => {
      if (kind === "items" && doc?.parent?.documentName !== "Actor") return;
      kinds.add(kind);
      timer ??= setTimeout(flush, SETTLE_MS);
    }, { label: `watch: ${hook}` });
  }
}

export function uninstall() {
  clearTimeout(timer);
  timer = null;
  kinds.clear();
}
