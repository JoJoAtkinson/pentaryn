/**
 * FEATURE: a D&D Beyond sync leaves a hero's coins alone once the party stash has written them. ddb-importer writes D&D
 * Beyond's coins onto the sheet by default: coins put into the Party Purse would come back, gold from the party would
 * vanish. pentaryn-stash marks such an actor (`flags.pentaryn-stash.coinsHere`); from then on their coins live in Foundry.
 *
 * How: in `preUpdateActor`, a change to a marked actor that carries a new `flags.ddbimporter.importId`, as every import's
 * does, loses its `system.currency`. Core fires the hook on the client that syncs, with the change expanded, and sends
 * the changed object. Any other change to the coins, by hand on the sheet or by the stash, goes through.
 */

/** The actor's mark, and what tells an import from any other change. */
export const COINS_HERE = "flags.pentaryn-stash.coinsHere";
export const IMPORT_ID = "flags.ddbimporter.importId";

export function install(reg) {
  reg.on("preUpdateActor", keepCoins, { label: "coins guard" });
}

/** Returns nothing: the rest of the import goes on. */
function keepCoins(actor, changes) {
  const { getProperty } = foundry.utils;
  const id = getProperty(changes, IMPORT_ID);
  if (!id || id === getProperty(actor, IMPORT_ID) || !getProperty(actor, COINS_HERE)) return;
  delete changes.system?.currency;
}

/** Nothing kept: the hook goes with the registry. */
export function uninstall() {}
