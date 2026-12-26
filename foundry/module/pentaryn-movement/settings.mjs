/**
 * Pentaryn Movement — settings. The only file outside lib/ that calls game.settings.register/get.
 *
 * The rows: ghost and owned-on-top, whose drags find their way (`pathfinding`), the GM's one switch (`assist`), who may
 * send the party (`partyMoves`) and how close heroes come to rest (`restCircle`). Every row carries full
 * literal label keys, the two hidden ones too (D-M3; never shown, since config: false rows do not render), so the
 * i18n gate proves each one. The rows that have an onChange call whatever the feature registered for that
 * key with onSettingChange(), during its synchronous install, before `init`; the others are read live.
 */

import { DEFAULT_POLICY, MODULE } from "./movement-core.mjs";
import { defineKeybindings, defineSettings, settingReader, settingsSnapshot as snapshot } from "./lib/settings.mjs";

/** key → the feature's change handler. */
const handlers = {};

/** Route a setting's onChange to `fn` (one handler per key; a later call replaces it). */
export function onSettingChange(key, fn) {
  handlers[key] = fn;
}

/** A row's onChange: forward to the handler the feature registered for that key. */
const forward = key => value => handlers[key]?.(value);

/** @type {import("./lib/settings.mjs").SettingRow[]} */
export const SETTINGS = Object.freeze([
  {
    key: "ghostPolicy", scope: "world", config: true, type: String, default: DEFAULT_POLICY,
    name: "PENTARYN_MOVEMENT.settings.policy.name",
    hint: "PENTARYN_MOVEMENT.settings.policy.hint",
    choices: {
      off: "PENTARYN_MOVEMENT.settings.policy.off",
      exploration: "PENTARYN_MOVEMENT.settings.policy.exploration",
      always: "PENTARYN_MOVEMENT.settings.policy.always"
    },
    onChange: forward("ghostPolicy"),
    doc: "GM policy for player ghost movement: off, exploration (off while a combat runs on the scene) or always.",
  },
  {
    key: "ghostPolicyLast", scope: "world", config: false, type: String, default: DEFAULT_POLICY,
    name: "PENTARYN_MOVEMENT.settings.ghostPolicyLast.name",
    hint: "PENTARYN_MOVEMENT.settings.ghostPolicyLast.hint",
    doc: "The mode the GM toolbar button restores when it is switched back on (exploration or always).",
  },
  {
    key: "ghost", scope: "client", config: false, type: Boolean, default: false,
    name: "PENTARYN_MOVEMENT.settings.ghost.name",
    hint: "PENTARYN_MOVEMENT.settings.ghost.hint",
    onChange: forward("ghost"),
    doc: "This player's ghost button (their wish); in effect only while the policy allows it. Client scope.",
  },
  {
    key: "ownedOnTop", scope: "client", config: true, type: Boolean, default: true,
    name: "PENTARYN_MOVEMENT.settings.ownedOnTop.name",
    hint: "PENTARYN_MOVEMENT.settings.ownedOnTop.hint",
    onChange: forward("ownedOnTop"),
    doc: "Draw this player's own tokens on top, on their screen only. Client scope.",
  },
  {
    key: "pathfinding", scope: "world", config: true, type: String, default: "everyone",
    name: "PENTARYN_MOVEMENT.settings.pathfinding.name",
    hint: "PENTARYN_MOVEMENT.settings.pathfinding.hint",
    choices: {
      everyone: "PENTARYN_MOVEMENT.settings.pathfinding.everyone",
      gm: "PENTARYN_MOVEMENT.settings.pathfinding.gm",
      off: "PENTARYN_MOVEMENT.settings.pathfinding.off"
    },
    doc: "Whose drag of one token finds its way round walls: everyone (default), gm (the GM's only) or off. Read live on every drag.",
  },
  {
    key: "assist", scope: "world", config: true, type: Boolean, default: true,
    name: "PENTARYN_MOVEMENT.settings.assist.name",
    hint: "PENTARYN_MOVEMENT.settings.assist.hint",
    onChange: forward("assist"),
    doc: "The GM's one switch: off, drags are plain Foundry dragging, nobody follows and nobody is sent. Ghost movement has its own setting. Pathfinding and party moves keep their own values.",
  },
  {
    key: "partyMoves", scope: "world", config: true, type: String, default: "everyone",
    name: "PENTARYN_MOVEMENT.settings.partyMoves.name",
    hint: "PENTARYN_MOVEMENT.settings.partyMoves.hint",
    choices: {
      everyone: "PENTARYN_MOVEMENT.settings.partyMoves.everyone",
      gm: "PENTARYN_MOVEMENT.settings.partyMoves.gm",
      off: "PENTARYN_MOVEMENT.settings.partyMoves.off"
    },
    doc: "Who may ask the party to move to a spot with the right-click menu (\"Who may send the party\"): everyone (default), gm (GM only) or off. Off too while the table's drag help (assist) is off. Read live.",
  },
  {
    key: "restCircle", scope: "world", config: true, type: Number, default: 70, range: { min: 30, max: 100, step: 5 },
    name: "PENTARYN_MOVEMENT.settings.restCircle.name",
    hint: "PENTARYN_MOVEMENT.settings.restCircle.hint",
    doc: "How close heroes come to rest (0.13): the circle each keeps clear of the others' where there is room, in % of the token's width. Read live.",
  },
]);

/** key → the feature's keybinding handler (report.mjs registers it with onKey during its synchronous install). */
const keyHandlers = {};

/** Route a keybinding's onDown to `fn` (one handler per key; null removes it). */
export function onKey(key, fn) {
  keyHandlers[key] = fn;
}

/** Keybinding rows. onDown forwards to what the feature registered with onKey(). */
export const KEYBINDINGS = Object.freeze([
  {
    key: "wrongMove",
    name: "PENTARYN_MOVEMENT.telemetry.wrongMove.name",
    hint: "PENTARYN_MOVEMENT.telemetry.wrongMove.hint",
    editable: [{ key: "KeyW", modifiers: ["Alt"] }],
    onDown: () => keyHandlers.wrongMove?.() ?? false,
    doc: "That move was wrong: files the last ten seconds of what this page heard of moves through pentaryn-feedback (report.mjs).",
  },
]);

/** Called from the entry's `init` handler (rows already registered are skipped). */
export function registerSettings() {
  defineSettings(MODULE, SETTINGS);
  try { defineKeybindings(MODULE, KEYBINDINGS); }
  catch (err) { globalThis.console?.debug?.(`${MODULE} | keybindings not registered`, err); }
}

const rawSetting = settingReader(MODULE, SETTINGS);

/** Settings that read as off while the table switch (`assist`) is off. Everything else it turns off reads setting("assist") itself. */
const ASSISTED = Object.freeze({ pathfinding: "off", partyMoves: "off" });

/** The live value; the row default when unregistered or unreadable. */
export const setting = key => (key in ASSISTED && rawSetting("assist") === false ? ASSISTED[key] : rawSetting(key));

/** Rows of older versions: their stored values are deleted once, at ready (the world's by the active GM). */
export const RETIRED = Object.freeze({
  world: ["groupMovement", "fightGroupDrags", "groupStagger", "groupDrags", "deadTerrain"],
  client: ["smoothCorners", "clickToStop", "pathfindMine"],
});
export async function dropRetired() {
  for (const key of RETIRED.client) globalThis.localStorage?.removeItem(`${MODULE}.${key}`);
  if (game.users.activeGM?.isSelf) for (const key of RETIRED.world) await game.settings.storage.get("world").getSetting(`${MODULE}.${key}`)?.delete();
}

/**
 * Keys whose row is not registered, or whose raw read throws or returns a value of another type
 * than the row default (rob-4: the selftest check, which `setting()`'s default fallback would hide).
 */
export function unreadableSettings() {
  return SETTINGS.filter(r => {
    if (!game.settings.settings.has(`${MODULE}.${r.key}`)) return true;
    try {
      return typeof game.settings.get(MODULE, r.key) !== typeof r.default;
    } catch {
      return true;
    }
  }).map(r => r.key);
}

/** One queue for every policy write on this client (created on first use). */
let policySem = null;

/**
 * Run `fn` (an async read-compute-write of ghostPolicy/ghostPolicyLast) after every earlier policy
 * write on this client has finished, so the GM button and setPolicy never compute from a stale
 * policy (movement-async-1). Resolves to what `fn` returns; a rejection rejects that caller only.
 */
export function policyWrite(fn) {
  policySem ??= new foundry.utils.Semaphore(1);
  return policySem.add(fn);
}

export function settingsSnapshot() {
  return snapshot(MODULE, SETTINGS);
}
