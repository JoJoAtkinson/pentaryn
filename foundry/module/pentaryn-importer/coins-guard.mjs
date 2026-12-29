/**
 * FEATURE: a D&D Beyond sync leaves a hero's coins alone once the party stash has written them. ddb-importer writes D&D
 * Beyond's coins onto the sheet by default: coins put into the Party Purse would come back, gold from the party would
 * vanish. pentaryn-stash marks such an actor (`flags.pentaryn-stash.coinsHere`); from then on their coins live in Foundry.
 *
 * How (slice C; until then nothing is registered here): in `preUpdateActor`, a change to a marked actor that carries a
 * new `flags.ddbimporter.importId`, as every import's does, loses its `system.currency`. Core sends the changed object.
 */

/** The actor's mark, and what tells an import from any other change. */
export const COINS_HERE = "flags.pentaryn-stash.coinsHere";
export const IMPORT_ID = "flags.ddbimporter.importId";

export function install(_reg, _ctx) {}

/** Nothing kept: the hook goes with the registry. */
export function uninstall() {}
