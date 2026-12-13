/**
 * ADAPTER: one tab per browser runs the kill writes (0.4.3, PR 9 review; W2-D1)
 * ===========================================================================
 *
 * `users.activeGM.isSelf` is per user, not per tab: every open tab of the active GM's account passed
 * it, so two tabs both created dnd5e's static-id Dead (`dnd5edead0000000`) for one kill, the server
 * refused the second, and core's SocketInterface showed a red error toast on the losing tab (no
 * create option avoids it: `#handleError` toasts and logs before the promise rejects).
 *
 * The browser's Web Locks API elects one tab: at `init` every tab asks for one lock per world and
 * user, held until the tab closes. The tab holding it is the runner; when it closes or reloads, the
 * next tab in line gets the lock and the `onRunnerTab` callbacks run, so it can sweep what it missed.
 * No document is written and nothing waits. Before `init` (never asked) every tab counts as a runner,
 * as before 0.4.3; while its request is queued behind another tab, a tab is not.
 *
 * Residual: the lock is per browser profile, so the same GM account open in two browsers (or on two
 * machines) still has two runners; and without Web Locks (a plain-http origin other than localhost,
 * where browsers do not expose `navigator.locks`) every tab runs, as before 0.4.3.
 */

import { MODULE } from "./dropbin-core.mjs";

let state = "none";          // "none" (never asked) | "waiting" | "leader" | "open" (no Web Locks: every tab)
let release = null;
let listeners = [];
let generation = 0;          // a grant for a request made before releaseTab is handed straight back

/** The lock name: one per world and user, so a player's tabs never stand in a GM's line. */
export const lockName = (worldId, userId) => `${MODULE}:runner:${worldId ?? "world"}:${userId ?? "user"}`;

/** Run `fn` each time this tab becomes the runner after the world is ready (another tab closed). */
export function onRunnerTab(fn) {
  if (typeof fn === "function") listeners.push(fn);
}

function becameRunner() {
  if (!globalThis.game?.ready) return;          // first in line before ready: the ready sweeps cover it
  for (const fn of listeners) {
    try { fn(); } catch (err) { console.warn(`${MODULE} | tab lock: a runner callback failed`, err); }
  }
}

/** Ask for the runner lock (the entry, at `init`); once per load, again after `releaseTab`. */
export function claimTab({ nav = globalThis.navigator, worldId = globalThis.game?.world?.id,
  userId = globalThis.game?.userId ?? globalThis.game?.user?.id } = {}) {
  if (state !== "none") return;
  const locks = nav?.locks;
  if (typeof locks?.request !== "function") { state = "open"; return; }
  state = "waiting";
  const gen = ++generation;
  Promise.resolve(locks.request(lockName(worldId, userId), () => new Promise(resolve => {
    if (gen !== generation || state !== "waiting") return resolve();   // released while queued
    release = resolve;
    state = "leader";
    becameRunner();
  }))).catch(err => {
    if (gen !== generation) return;
    console.warn(`${MODULE} | tab lock: Web Locks refused (${err?.message ?? err}); every tab runs`);
    state = "open";
  });
}

/** Whether this tab may run: the lock holder, every tab without Web Locks, or before `init`. */
export const isRunnerTab = () => state !== "waiting";

/** Give the lock back (uninstall; a hot re-import claims again); the next tab in line takes over. */
export function releaseTab() {
  release?.();
  release = null;
  listeners = [];
  state = "none";
  generation++;
}

/** For the tests and `inspect`: "none" | "waiting" | "leader" | "open". */
export const tabState = () => state;
