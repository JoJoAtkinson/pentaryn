/**
 * Pentaryn Drop Bin — settings. The only file outside lib/ that calls game.settings.
 *
 * Two hidden world settings hold the ledger: `log` (every entry, oldest first) and `counter` (the
 * last number handed out). They are store rows: no labels, never in the settings menu. `clear()`
 * empties the log and keeps the counter, so a ledger number is never reused.
 */

import { MODULE, DEDUPE_MS, appendEntry } from "./dropbin-core.mjs";
import { defineSettings, settingReader, settingsSnapshot as snapshot } from "./lib/settings.mjs";

/** @type {import("./lib/settings.mjs").SettingRow[]} */
export const SETTINGS = Object.freeze([
  {
    key: "log", scope: "world", config: false, type: Array, default: [], store: true,
    doc: "The ledger: every entry, oldest first, each with the item's complete source object.",
  },
  {
    key: "counter", scope: "world", config: false, type: Number, default: 0, store: true,
    doc: "The last ledger number handed out. clear() keeps it, so numbers are never reused.",
  },
]);

/** Called from the entry's `init` handler (rows already registered are skipped). */
export function registerSettings() {
  defineSettings(MODULE, SETTINGS);
}

/** The live value; the row default when unregistered or unreadable. */
export const setting = settingReader(MODULE, SETTINGS);

/** The kit `settings()` member: store rows report `{ store: true, size }`, not the ledger. */
export function settingsSnapshot() {
  return snapshot(MODULE, SETTINGS);
}

/** The ledger, oldest first; [] (with a warning) when it cannot be read. */
export function readLog() {
  try {
    const v = game.settings.get(MODULE, "log");
    return Array.isArray(v) ? v : [];
  } catch (err) {
    console.warn(`${MODULE} | could not read the ledger`, err);
    return [];
  }
}

/**
 * One queue for both keys (items-journal-18): every write reads the counter and the log, decides,
 * and writes inside one task, so two appends on this client never read the same counter. Created
 * on first use (foundry.utils.Semaphore), once per page.
 */
let ledgerQueue = null;
let underWay = 0;
function queued(task) {
  underWay++;
  return (ledgerQueue ??= new foundry.utils.Semaphore(1)).add(task).finally(() => { underWay--; });
}

/** Is a ledger write under way, or waiting for one? */
export const ledgerBusy = () => underWay > 0;

/** The appends not answered yet, as `{entry, opts}`, in the order they came. */
const waiting = new Set();
export const unwritten = () => [...waiting].map(({ entry, opts }) => ({ entry, opts }));

/**
 * Appends waiting for the next write (items-journal-19). The first append starts a task at once;
 * every append that arrives while a write is in flight joins the next batch, and a batch is one
 * counter write and one log write however many entries it holds.
 */
let batch = null;

async function drain(items) {
  if (batch === items) batch = null;   // later arrivals start the next batch, queued behind this one
  try {
    let log = readLog(), counter = setting("counter") ?? 0;
    const ok = [];
    for (const it of items) {   // dropbin-R10: an entry appendEntry throws on rejects its caller only
      try {
        const r = appendEntry(log, counter, it.entry, it.dedupeMs, it.opts);
        ({ log, counter } = r);
        ok.push([it, r]);
      } catch (err) {
        it.reject(err);
      }
    }
    try {
      if (ok.some(([, r]) => !r.duplicate)) await writeLedger({ n: counter, log });
      for (const [it, r] of ok) it.resolve({ n: r.n, duplicate: r.duplicate, log });
    } catch (err) {
      for (const [it] of ok) it.reject(err);
    }
  } catch (err) {
    for (const it of items) it.reject(err);
  } finally {
    for (const it of items) waiting.delete(it);
  }
}

/**
 * Append `entry` to the ledger, serialised and coalesced. Resolves `{ n, log, duplicate }`: on a
 * duplicate of the tail (same key within `dedupeMs`) nothing is written for it and `n` is the
 * tail's. A failed write rejects the callers in that batch only; later appends still run. An entry
 * the append throws on rejects its own caller only; the rest of its batch is still written. `opts`
 * goes to appendEntry (`sourceId`: a drop's item id on the character, wave 3 dropbin item 1; `kept`).
 */
export function appendLedger(entry, dedupeMs = DEDUPE_MS, opts = {}) {
  return new Promise((resolve, reject) => {
    const item = { entry, dedupeMs, opts, resolve, reject };
    waiting.add(item);
    if (batch) {
      batch.push(item);
      return;
    }
    const mine = (batch = [item]);
    queued(() => drain(mine));
  });
}

/** Write the counter, then the log (in that order, each awaited). */
async function writeLedger({ n, log }) {
  await game.settings.set(MODULE, "counter", n);
  await game.settings.set(MODULE, "log", log);
}

/**
 * Empty the log; the counter is kept. Queued behind any append in flight, so an append that read
 * the old log cannot write it back over the clear. The waiting batch is sealed first: an append
 * asked for after the clear starts a new batch behind it instead of joining one the clear wipes.
 */
export function clearLog() {
  batch = null;
  return queued(() => game.settings.set(MODULE, "log", []));
}

/**
 * dnd5e's "Auto-Apply Downed" world setting ("none" | "npcs" | "deadOnly" | "all"), read, never
 * written (deadmark.mjs, 0.4.1). dnd5e's own `dnd5e.settings` first (what its updateDowned reads),
 * then the registered setting; unreadable (no dnd5e, not registered yet) is "none": nothing is marked.
 */
export function autoApplyDowned() {
  try {
    return globalThis.dnd5e?.settings?.autoApplyDowned ?? game.settings.get("dnd5e", "autoApplyDowned") ?? "none";
  } catch {
    return "none";
  }
}
