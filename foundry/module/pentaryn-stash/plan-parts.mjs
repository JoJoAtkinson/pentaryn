/**
 * Pentaryn Stash — what every plan is made with: who asks, a refusal, a History line, the flag rows.
 * Used by plan-flags.mjs and plan-hands.mjs; it registers nothing and writes nothing.
 */

import { no } from "./stash-core.mjs";
import { actorIdOf } from "./party-adapter.mjs";

export const memberOf = (cut, id) => cut.members.find(m => m.id === id) ?? null;
export const refuse = (code, data) => ({ answer: no(code, data) });
export const count = ({ name, quantity }) => ({ name, quantity });
export const event = (requestId, n, now, fields) => ({ id: `${requestId}.${n}`, at: now, by: null, from: null, to: [], items: [], coins: {}, knownBy: [], ...fields });

/** Whose character asks: the one named, else the sender's own pinned one. `undefined`: named, but nobody. */
export function acting(cut, ref, sender) {
  if (ref === undefined || ref === null) return cut.members.find(m => m.users.includes(sender.id))?.id ?? null;
  if (typeof ref !== "string") return undefined;
  return actorIdOf(ref) ?? undefined;
}

/** Who a History line says did it: nobody for a GM moving another's things. */
export const doer = (member, sender) => (sender.isGM && !member?.users.includes(sender.id) ? null : member?.id ?? null);

/** Flag rows gathered per item: a later one may add the freeze, never lose the flag. */
export class Flags {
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
