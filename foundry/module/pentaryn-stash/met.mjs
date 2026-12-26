/**
 * Pentaryn Stash — feature: the active GM records who has met whom (core/met.mjs).
 *
 * It looks when this client's own `changed` says reach or the party did (tokens, doors, players, pins; watch.mjs
 * has gathered the burst), and once at ready. No canvas and no window needed. Who is connected is kept at that
 * moment; the write follows a blink later, a different one in each tab, and leaves out what another tab of the
 * same GM has written by then. Written twice it would still be the same map.
 */

import { HOOKS, metToWrite, newPairs, seededRandom } from "./stash-core.mjs";
import { placesCut } from "./party-adapter.mjs";
import { counted } from "./settings.mjs";
import { writeMet } from "./write-adapter.mjs";
import { isActiveGM } from "./lib/election.mjs";

/** At ready: pentaryn-pins may publish after us. */
export const FIRST_LOOK_MS = 1000;
/** Two tabs of one GM write at most this far apart. */
export const SPREAD_MS = 300;

export function makeRecorder(log) {
  /** "<id> <id>" → the pair, met and not written yet. */
  const pairs = new Map();
  let timer = null;

  const write = async () => {
    const now = [...pairs.values()];
    pairs.clear();
    try {
      const rows = metToWrite(now, placesCut().members);
      if (rows.length) await counted(() => writeMet(rows));
    } catch (err) {
      log.warn("who has met whom", err);
    } finally {
      timer = null;
      if (pairs.size) plan();
    }
  };
  const plan = () => {
    timer ??= setTimeout(() => void write(), seededRandom(game.socket?.id ?? "")() * SPREAD_MS);
  };

  return {
    look() {
      if (!isActiveGM()) return;
      for (const pair of newPairs(placesCut())) pairs.set(pair.join(" "), pair);
      if (pairs.size) plan();
    },
    stop() {
      clearTimeout(timer);
      timer = null;
      pairs.clear();
    },
  };
}

let recorder = null;
let first = null;

export function install(reg, ctx) {
  recorder = makeRecorder(ctx.log);
  const start = () => { first = setTimeout(() => recorder?.look(), FIRST_LOOK_MS); };
  if (game.ready) start();
  else reg.once("ready", start, { label: "met: at login" });
  reg.on(HOOKS.changed.name, ({ kinds }) => {
    if (kinds.includes("reach") || kinds.includes("party")) recorder?.look();
  }, { label: "met: who is in reach" });
}

export function uninstall() {
  clearTimeout(first);
  first = null;
  recorder?.stop();
  recorder = null;
}
