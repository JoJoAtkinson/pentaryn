/**
 * Pentaryn Stash — settings. The only file outside lib/ that calls game.settings.register/get.
 *
 * Every row carries LITERAL `name` and `hint` keys: the i18n gate sees a literal as a definite
 * reference, so a missing lang key fails the gate instead of showing a raw key in the menu.
 */

import { COINS_PER_LB, I18N, LIGHT_WEIGHT, MODULE, addHistory } from "./stash-core.mjs";
import { defineKeybindings, defineSettings, serialStore, settingReader, settingsSnapshot as snapshot } from "./lib/settings.mjs";

/** @type {import("./lib/settings.mjs").SettingRow[]} */
export const SETTINGS = Object.freeze([
  {
    key: "lightWeight", scope: "world", config: true, type: Number, default: LIGHT_WEIGHT, range: { min: 0, max: 10, step: 0.5 },
    name: "PENTARYN_STASH.Setting.lightWeight.Name",
    hint: "PENTARYN_STASH.Setting.lightWeight.Hint",
    doc: "Share the load: a thing of this many pounds or less is light and leans toward whoever carries its kind; heavier goes to whoever has the most room.",
  },
  {
    key: "newDays", scope: "world", config: true, type: Number, default: 9, range: { min: 0, max: 30, step: 1 },
    name: "PENTARYN_STASH.Setting.newDays.Name",
    hint: "PENTARYN_STASH.Setting.newDays.Hint",
    doc: "Real days an item shows the New pill after the party got it (0: never). Read live; nothing is written when it expires.",
  },
  {
    key: "tradeInCut", scope: "world", config: true, type: Number, default: 0, range: { min: 0, max: 90, step: 1 },
    name: "PENTARYN_STASH.Setting.tradeInCut.Name",
    hint: "PENTARYN_STASH.Setting.tradeInCut.Hint",
    doc: "Party market: percent off what the things in To sell bring together. Read live; no price on an item is ever written.",
  },
  {
    key: "helpers", scope: "world", config: true, type: String, default: "Tobbin",
    name: "PENTARYN_STASH.Setting.helpers.Name",
    hint: "PENTARYN_STASH.Setting.helpers.Hint",
    doc: "Party market: names of pinned helpers, with commas between them. No Gear value bar, never the next big item.",
  },
  {
    key: "history", store: true, type: Array, default: [],
    doc: "The last 200 stash events, oldest first (core/history.mjs HistoryEvent). Written by the active GM, or by the GM's page that finishes a move it began as that.",
  },
]);

export const KEYBINDINGS = Object.freeze([
  {
    key: "open", editable: [{ key: "KeyS", modifiers: ["Alt"] }], restricted: false,
    name: "PENTARYN_STASH.Keybind.open.Name",
    hint: "PENTARYN_STASH.Keybind.open.Hint",
    onDown: () => {
      game.modules.get(MODULE)?.api?.open?.({ toggle: true });
      return true;
    },
    doc: "Open or close the party stash (Alt+S; rebind it in Configure Controls).",
  },
]);

/** Called from the entry's `init` handler, and again by a hot patch (both kit calls skip what exists). */
export function registerSettings({ log } = {}) {
  defineSettings(MODULE, SETTINGS, { i18nRoot: I18N, log });
  defineKeybindings(MODULE, KEYBINDINGS, { i18nRoot: I18N, log });
}

/** The live value; the row default when unregistered or unreadable. */
export const setting = settingReader(MODULE, SETTINGS);

/** The two settings of the party market, as core/market.mjs buildMarket takes them. */
export const marketSettings = () => ({
  tradeInCut: Math.min(90, Math.max(0, Number(setting("tradeInCut")) || 0)),
  helpers: String(setting("helpers") ?? "").split(",").map(name => name.trim().toLowerCase()).filter(Boolean),
});

export function settingsSnapshot() {
  return snapshot(MODULE, SETTINGS);
}

let underWay = 0;

/** A write outside the desk that others wait behind: until its reply is there, moves.mjs loads the page again after a lost connection. */
export async function counted(write) {
  underWay++;
  try {
    return await write();
  } finally {
    underWay--;
  }
}

export const writing = () => underWay > 0;

let store = null;

/**
 * Add events to the History list. Who writes is the callers' choice: the desk works for the active GM and may
 * finish what it began after another has become that one; notices.mjs asks for itself. An event already there
 * is not added again, so a second GM adds nothing.
 */
export function recordHistory(events) {
  store ??= serialStore(MODULE, "history", { anyGM: true });
  return counted(() => store.write(log => addHistory(log, events)));
}

/** A setting of the system or of another module; `fallback` when that package is not there. */
function foreign(scope, key, fallback) {
  try {
    return game.settings.get(scope, key);
  } catch {
    return fallback;
  }
}

/** Coins to the pound; 0 while dnd5e's own currency-weight rule is off. */
export const coinsPerLb = () => (foreign("dnd5e", "currencyWeight", true) ? COINS_PER_LB : 0);

/** Item Piles' world default for a pile that says nothing itself: does it go when it is empty? */
export const emptyPilesGo = () => foreign("item-piles", "deleteEmptyPiles", false) === true;

/** Does pentaryn-importer take away the copies a D&D Beyond sync puts back? The stash only leaves the markers. */
export const correctionsOn = () => foreign("pentaryn-importer", "ddbCorrections", false) === true;
