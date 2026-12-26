/**
 * Pentaryn Stash — documents → what the window and its description card read besides `view()`.
 * ADAPTER.
 *
 * The description card reads the item itself. An unidentified item only ever gives its unidentified
 * description, and is enriched without the item as context, so nothing in the text can ask for its
 * real name.
 */

import { PHYSICAL, coinsOf } from "./stash-core.mjs";

/**
 * The description of one stash item as safe, enriched HTML; null when the item is gone.
 * @param {string} uuid  Actor.<id>.Item.<id>
 * @returns {Promise<{ html: string }|null>}
 */
export async function readDetail(uuid) {
  const item = fromUuidSync(uuid);
  if (!item?.system) return null;
  const identified = item.system.identified !== false;
  const raw = (identified ? item.system.description?.value : item.system.unidentified?.description) ?? "";
  const clean = foundry.utils.cleanHTML ? foundry.utils.cleanHTML(raw) : foundry.utils.escapeHTML(raw);
  const editor = foundry.applications?.ux?.TextEditor?.implementation;
  const html = editor ? await editor.enrichHTML(clean, { secrets: false, ...(identified ? { relativeTo: item } : {}) }) : clean;
  return { html };
}

/** When the item last changed: a new description or an identification is in no row, but it is in this. */
export function stampOf(uuid) {
  return fromUuidSync(uuid)?._stats?.modifiedTime ?? null;
}

/** The coins a character carries in their own purse. */
export function heldCoins(actorId) {
  return coinsOf(game.actors.get(actorId)?.system?.currency);
}

/** A character's name for the History tab; null when there is no such actor. */
export function actorName(actorId) {
  return game.actors.get(actorId)?.name ?? null;
}

/** Can this item be in the stash at all (by its type)? Cheap: no flags read. */
export function isPhysical(item) {
  return PHYSICAL.includes(item?.type);
}

/** No GM to carry a write out: the window still reads. */
export function noGM() {
  return !game.users.activeGM;
}
