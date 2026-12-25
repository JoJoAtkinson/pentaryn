/**
 * Pure helpers for concentration, Argon and cast-flow (concentration.mjs, argon.mjs, cast-flow.mjs,
 * patches.mjs, shapes.mjs; no Foundry globals at import).
 * Fixtures: test/table.test.mjs (`node test/table.test.mjs`, also run from test/run.mjs).
 */

import { MODULE } from "./riders-core.mjs";

/** The one module id lives in riders-core (core → core); `MOD` is kept for old imports. */
export { MODULE, MODULE as MOD };

/** The flag a summoned token carries: the uuid of the concentration effect that keeps it. */
export const SUMMON_FLAG = "concentration";

/** What an expired timed effect becomes, world-wide (expiry.mjs sets CONFIG.ActiveEffect.expiryAction; core's default `"update"` keeps it grey). */
export const EXPIRY_ACTION = "delete";

/**
 * The concentration effect that a cast of `itemId` started, among an actor's effects.
 * dnd5e 6 marks each concentration effect with flags.dnd5e.item = { id, type, ... }.
 * The last match wins (a re-cast creates the new effect before ending the old one).
 * @param {Iterable<{ id?: string, uuid?: string, flags?: object, statuses?: Set<string>|string[] }>} effects
 * @param {string} itemId
 * @param {string} [status="concentrating"]
 * @returns {object|null}
 */
export function concentrationEffectFor(effects, itemId, status = "concentrating") {
  if (!itemId) return null;
  let found = null;
  for (const e of effects ?? []) {
    if (!isConcentration(e, status)) continue;
    const data = e?.flags?.dnd5e?.item ?? {};
    if (data.id === itemId || data.data?._id === itemId) found = e;
  }
  return found;
}

/**
 * Is this effect a concentration effect (it carries the concentrating status)? The same Set-or-array
 * reading as concentrationEffectFor. The summon cleanup returns early for every other deleted
 * effect (Dodge, Dash, Reckless…) before it scans any scene (combat-riders-23).
 * @param {{ statuses?: Set<string>|string[] }} effect
 * @param {string} [status="concentrating"]
 */
export function isConcentration(effect, status = "concentrating") {
  const statuses = effect?.statuses instanceof Set ? effect.statuses : new Set(effect?.statuses ?? []);
  return statuses.has(status);
}

/**
 * Ids of the tokens (of one scene) that a deleted concentration effect was keeping on the map.
 * @param {Iterable<{ id: string, flags?: object }>} tokens
 * @param {string} effectUuid
 * @returns {string[]}
 */
export function summonTokenIds(tokens, effectUuid) {
  if (!effectUuid) return [];
  const ids = [];
  for (const t of tokens ?? []) {
    if (t?.flags?.[MODULE]?.[SUMMON_FLAG] === effectUuid) ids.push(t.id);
  }
  return ids;
}

/** The concentration-effect uuid a summoned token carries, or null (the stamp, concentration.mjs). */
export function summonStampOf(token) {
  const uuid = token?.flags?.[MODULE]?.[SUMMON_FLAG];
  return typeof uuid === "string" && uuid ? uuid : null;
}

/**
 * Did this HP change take the creature to 0 (TwPCoB)? `after` is the new value; `before` the old one
 * when the update carries it (dnd5e puts the pre-update hp in `options.dnd5e.hp`), so a second hit on a
 * creature already at 0 is not a fall. No `before`: 0 or less is a fall.
 * @param {{ before?: number|null, after?: number|null }} p
 */
export function droppedToZero({ before = null, after = null } = {}) {
  const now = after == null ? NaN : Number(after);
  if (!Number.isFinite(now) || now > 0) return false;
  const was = before == null ? NaN : Number(before);   // null / undefined: the old value is unknown
  return !Number.isFinite(was) || was > 0;
}

/**
 * The spell a concentration effect holds, for the "fell" chat line: the actor's item named by
 * flags.dnd5e.item (`id`, or a cached copy's `data`), else the effect's own name.
 * @param {{ itemFlag?: { id?: string, data?: { _id?: string, name?: string } }|null, items?: Iterable<{ id: string, name: string }>, effectName?: string }} p
 */
export function concentrationSpellName({ itemFlag = null, items = [], effectName = "" } = {}) {
  const id = itemFlag?.id ?? itemFlag?.data?._id ?? null;
  if (id) for (const i of items ?? []) if (i?.id === id && i.name) return i.name;
  return itemFlag?.data?.name || effectName || "";
}

/**
 * Should a new effect's `turnStart` expiry become dnd5e's owner-aware `sourceStart` (HdWHWk, triage
 * C3, narrowed)? Core's plain `turnStart` keys on the combatant whose turn it was when the effect was
 * created, so a self-cast reaction (Shield, cast on the attacker's turn) expired at the ATTACKER's
 * next turn. Rewritten only when: the expiry is `turnStart`, combat has started, the effect's origin
 * is the actor it is created on or one of that actor's items or activities, and it is not that
 * actor's turn. The origin: dnd5e's `system.origin.actor` when it is recorded (the authority), else
 * ANY of `system.origin.activity`, `system.origin.item` or the plain `origin` — on an effect dnd5e's
 * activity applied, `item` is the spell's COMPENDIUM uuid and only `activity` names the caster
 * (0.7.2). Everything else is untouched: a caster's effect on a foe (origin another actor), the
 * caster's own turn (turnStart is right there), no combat.
 * @param {object} p
 * @param {string|null} p.expiry          `duration.expiry` as created
 * @param {string|null} [p.origin]        the effect's `origin` uuid
 * @param {{ actor?: string, item?: string, activity?: string }|null} [p.systemOrigin]  dnd5e's `system.origin`
 * @param {string|null} p.parentUuid      the actor the effect is created on
 * @param {boolean} p.combatStarted
 * @param {string|null} [p.turnActorUuid] the actor whose turn it is
 * @returns {"sourceStart"|null}  the new expiry, or null to leave the effect alone
 */
export function selfEffectExpiry(p = {}) {
  const { expiry = null, origin = null, systemOrigin = null, parentUuid = null, combatStarted = false, turnActorUuid = null } = p ?? {};
  if (expiry !== "turnStart" || !combatStarted || !parentUuid) return null;
  const own = ref => typeof ref === "string" && (ref === parentUuid || ref.startsWith(`${parentUuid}.`));
  const actor = systemOrigin?.actor;
  const self = typeof actor === "string" && actor ? own(actor) : [systemOrigin?.activity, systemOrigin?.item, origin].some(own);
  if (!self) return null;
  if (turnActorUuid === parentUuid) return null;
  return "sourceStart";
}

/**
 * The caster to record in `system.origin.actor` on a `sourceStart` / `sourceEnd` effect that has none
 * (0.7.2; live 2026-11-07: Caven's Shield barrier went when round 3 began on Marrith's turn). dnd5e's
 * `getSourceActor()` reads `fromUuidSync(o.actor ?? o.item ?? o.activity ?? origin)`, and on an effect
 * its activity applied `item` is the spell's COMPENDIUM uuid: that resolves to an index entry with no
 * `.actor`, the source is null, `isExpiryEvent` finds no combatant for it and falls back to "past the
 * creation round" — the first turn of the next round, whoever's it is. With `actor` recorded, dnd5e
 * reads it first, on every client. Nothing is written for any other expiry, or when `actor` is there.
 * @param {object} p
 * @param {string|null} p.expiry   `duration.expiry` as it will be created (after the turnStart rewrite)
 * @param {{ actor?: string|null }|null} [p.systemOrigin]  dnd5e's `system.origin`
 * @param {Iterable<string|null>|(() => Iterable<string|null>)} [p.candidates]  the actor uuids the
 *   origin's activity, item and plain `origin` resolve to, in that order, null for one that does not
 *   (a compendium entry); a function is called only when the expiry asks for a source (the resolving is
 *   the adapter's and costs a lookup per candidate)
 * @returns {string|null}  the uuid to write, or null to leave the effect alone
 */
export function sourceActorFor(p = {}) {
  const { expiry = null, systemOrigin = null, candidates = [] } = p ?? {};
  if (expiry !== "sourceStart" && expiry !== "sourceEnd") return null;
  const actor = systemOrigin?.actor;
  if (typeof actor === "string" && actor) return null;
  const list = typeof candidates === "function" ? candidates() : candidates;
  for (const c of list ?? []) if (typeof c === "string" && c) return c;
  return null;
}

/**
 * Durations say "left" (VDalcb, triage K: Caven could not tell time left from time passed). dnd5e's
 * `ActiveEffect5e#getDurationParts` answers core's remaining-duration label split on ", " ("9 rounds",
 * "1 hr", "30 min"); the sheet's Effects tab and the effect tooltip print the first two parts. Only a
 * duration that counts down gets the word: one dnd5e times (`supportsDuration`), with time still left
 * (`remaining` finite and above 0), and not a start- or end-of-turn special (dnd5e draws those as an icon
 * and "Start" / "End"). Core already says "… ago" once an effect has run out, and "Now" at 0.
 * @param {string[]} parts  what getDurationParts answered
 * @param {{ supportsDuration?: boolean, remaining?: number, special?: string|null }} state
 * @param {(part: string) => string} left  "9 rounds" → "9 rounds left" (the localized wording)
 * @returns {string[]}  a new array with the last printed part worded, or `parts` itself, untouched
 */
export function durationLeftParts(parts, { supportsDuration = false, remaining = NaN, special = null } = {}, left) {
  if (!Array.isArray(parts) || !parts.length || typeof left !== "function") return parts;
  if (supportsDuration !== true || special) return parts;
  const r = Number(remaining);
  if (!Number.isFinite(r) || r <= 0) return parts;
  const at = Math.min(parts.length, 2) - 1;   // the templates print parts [0] and [1]
  if (typeof parts[at] !== "string" || !parts[at].trim()) return parts;
  return parts.map((p, i) => (i === at ? left(p) : p));
}

/**
 * Does this item have an activity that spends another item's uses (`itemUses` consumption)?
 * Argon's badge on such a button shows the other item's uses, but Argon only re-renders the
 * button when its OWN item changes.
 * @param {{ system?: { activities?: Iterable<object> } }} item
 * @param {string} targetId   the item whose uses changed
 * @returns {boolean}
 */
export function spendsUsesOf(item, targetId) {
  if (!item || !targetId) return false;
  for (const a of item.system?.activities ?? []) {
    for (const t of a?.consumption?.targets ?? []) {
      if (t?.type === "itemUses" && t.target === targetId) return true;
    }
  }
  return false;
}

/* ── usability Area 5 re-run (cast-flow.mjs, argon-tidy.mjs parts 3–4) ──── */

/** Metamagic options (PHB 2024). None needs Argon's target picker: Careful Spell is chosen in the area tray. */
export const METAMAGIC = new Set([
  "careful-spell", "distant-spell", "empowered-spell", "extended-spell", "heightened-spell",
  "quickened-spell", "seeking-spell", "subtle-spell", "transmuted-spell", "twinned-spell"
]);

/** Should Argon's target picker be skipped for this item (a Metamagic option)? */
export function skipsTargetPicker(item) {
  return METAMAGIC.has(item?.system?.identifier ?? "");
}

/**
 * The level-scaling default for an activity that RESTORES a spell slot at a level the user picks
 * (Pearl of Power: "regain one expended spell slot of level 3 or lower"). dnd5e opens the slider at
 * the lowest level, so restoring a 3rd-level slot took an extra click (S11). The highest level at or
 * below the cap with a slot spent is the sensible default. An activity whose cost grows with the
 * level (Font of Magic: points → slot) is left alone: the cheapest level stays the default there.
 *
 * @param {object} p
 * @param {{type: string, value?: string, target?: string}[]} p.targets  consumption targets
 * @param {{allowed?: boolean, max?: string|number}} p.scaling          consumption.scaling
 * @param {Record<number, {value: number, max: number}>} p.slots          spell slots by level
 * @returns {number|null}  the scaling (levels above the base), or null to leave dnd5e's default
 */
export function restoreSlotScaling({ targets = [], scaling = {}, slots = {} } = {}) {
  if (!scaling?.allowed) return null;
  if ((targets ?? []).some(t => String(t?.value ?? "").includes("@scaling"))) return null;
  const restore = (targets ?? []).find(t => t?.type === "spellSlots" && Number(t.value) < 0);
  if (!restore) return null;
  const base = Number(String(restore.target ?? "").replace(/^spell/, "")) || 1;
  const cap = String(scaling.max ?? "").trim() === "" ? 9 : base + Math.max(0, Number(scaling.max) - 1);
  for (let level = Math.min(9, cap); level >= base; level--) {
    const s = slots?.[level];
    if (s && Number(s.max) > 0 && Number(s.value) < Number(s.max)) return level - base;
  }
  return null;
}

/**
 * An actor's spell slots by level, `{ [level]: { value, max } }`, from `system.spells`: spell1 …
 * spell9 by key, numbers coerced (a missing or junk number reads 0). A Pact slot is its own
 * consumption type and is left out. One builder for cast-flow's restore-slot default and its
 * Arcane Recovery picker (combat-riders-26 ext.).
 * @param {Record<string, {value?: *, max?: *}>} spells
 * @returns {Record<number, {value: number, max: number}>}
 */
export function slotsFrom(spells) {
  const slots = {};
  for (let level = 1; level <= 9; level++) {
    const s = spells?.[`spell${level}`];
    if (s) slots[level] = { value: Number(s.value) || 0, max: Number(s.max) || 0 };
  }
  return slots;
}

/* ── usability Area 6 re-run (wizard) ───────────────────────────────────── */

/**
 * Should a summon cast start with "Place Summons" ticked? dnd5e ticks it only when the activity's
 * own `summon.prompt` is set, and the PHB's Summon Undead and Animate Dead ship with it off, so
 * the player had to tick it every cast and only then saw the profile choice (W7, W9). Ticked when
 * placing is possible at all and the caller did not ask for no summons.
 * @param {{type: string, create: boolean|undefined, canSummon: boolean, hasScene: boolean, profiles: number}} p
 */
export function placeSummonsDefault({ type = "", create, canSummon = false, hasScene = false, profiles = 0 } = {}) {
  if (type !== "summon" || create === true) return false;
  return !!(canSummon && hasScene && profiles > 0);
}

/** Is this a wildcard texture path ("…/skeleton-*.webp") that a client cannot load as it is? */
export function isWildcardPath(src) {
  return typeof src === "string" && /[*?]/.test(src);
}

/** Feature identifiers that can turn a FAILED save into a success after the roll (keep the button). */
export const AFTER_FAIL_FEATURES = Object.freeze(["indomitable", "mind-sharpener", "bardic-inspiration"]);

/**
 * A rolled concentration save: what to show and whether to end the concentration now (W9).
 * dnd5e 6 marks a failed concentration save with a Break Concentration button and ends nothing;
 * the player had to read the bare total and click it. PHB: "If you take damage, you must succeed
 * on a Constitution saving throw to maintain Concentration."
 * @param {object} p
 * @param {number} p.total        the save's total
 * @param {number|null} p.dc      the roll's target (the DC), if known
 * @param {boolean} p.canBreak    dnd5e's own SaveMessageData#canBreakConcentration (a failure, not
 *                                already broken, an owner, concentration rules on, not resisted)
 * @param {boolean} [p.canResist] an NPC can still spend a Legendary Resistance
 * @param {string[]} [p.features] the actor's feature identifiers and active effect names, lowercased
 * @param {boolean} [p.auto]      the setting
 * @returns {{dc: number|null, failed: boolean|null, autoBreak: boolean}}
 */
export function concentrationResult({ total = null, dc = null, canBreak = false, canResist = false, features = [], auto = true } = {}) {
  const knownDc = Number.isFinite(Number(dc)) && dc !== null ? Number(dc) : null;
  const failed = knownDc !== null && Number.isFinite(Number(total)) ? Number(total) < knownDc : (canBreak ? true : null);
  const keep = canResist || (features ?? []).some(f => AFTER_FAIL_FEATURES.some(id => String(f).includes(id)));
  return { dc: knownDc, failed, autoBreak: !!(auto && canBreak && !keep) };
}

/**
 * Arcane Recovery's budget: combined levels up to half the Wizard level, rounded up (PHB), plus
 * `bonus` (1 with an Arcane Grimoire, DMG: "increase the number of slot levels you recover by 1").
 */
export function arcaneRecoveryCap(wizardLevel, bonus = 0) {
  return Math.max(0, Math.ceil((Number(wizardLevel) || 0) / 2) + Math.max(0, Number(bonus) || 0));
}

/** Highest slot level Arcane Recovery may restore ("none of the slots can be level 6 or higher"). */
export const ARCANE_RECOVERY_MAX_LEVEL = 5;

/**
 * Does this item raise Arcane Recovery's budget by 1? An Arcane Grimoire (by name, so "+1 Arcane
 * Grimoire" too), held: equipped and not inside a container (dnd5e `system.container` is the
 * container's id), and attuned when it needs attunement (`system.attunement === "required"`).
 * A grimoire in a backpack does not count (riders review 2026-10-19, finding 4). An item type with no
 * `system.equipped` field (loot) passes `equipped` undefined: it counts as held when it is not in a
 * container (second review); only `equipped: false` (or null) is unequipped.
 */
export function isArcaneGrimoire({ name = "", attunement = "", attuned = false, equipped, container = null } = {}) {
  if (!String(name).toLowerCase().includes("arcane grimoire")) return false;
  if ((equipped !== undefined && !equipped) || container) return false;
  return attunement !== "required" || !!attuned;
}

/**
 * Is this activity D&D Beyond Importer's own Arcane Recovery macro (LdPm43)? ddb-importer imports
 * the feature with one `ddbmacro` activity whose macro `ddb.feat.arcaneRecovery` opens its own slot
 * picker after the use: with the riders picker open too, the player got two windows and each one
 * restored slots. The riders picker is the one kept; the macro is skipped for that use.
 * @param {{type?: string, fn?: string}} p  the activity type and its `macro.function`
 */
export function isDdbRecoveryMacro({ type = "", fn = "" } = {}) {
  return type === "ddbmacro" && /(^|\.)arcaneRecovery$/i.test(String(fn ?? ""));
}

/**
 * The picker's rows, one per slot level 1–5 the actor has (max > 0), in level order. Each slot is a
 * box: the first `value` are the slots still there (shown ticked and locked), the `spent` ones after
 * them can be ticked, and the first `ticked` of those open ticked (the default choice).
 * @param {Record<number, {value: number, max: number}>} slots
 * @param {Record<number, number>} choice  slots to open ticked, by level
 * @returns {{level: number, value: number, max: number, spent: number, ticked: number}[]}
 */
export function arcaneRecoveryRows(slots = {}, choice = {}) {
  const rows = [];
  for (let level = 1; level <= ARCANE_RECOVERY_MAX_LEVEL; level++) {
    const s = slots?.[level];
    const max = Math.max(0, Number(s?.max) || 0);
    if (!max) continue;
    const value = Math.min(max, Math.max(0, Number(s.value) || 0));
    const spent = max - value;
    rows.push({ level, value, max, spent, ticked: Math.min(spent, Math.max(0, Number(choice?.[level]) || 0)) });
  }
  return rows;
}

/**
 * Arcane Recovery's opening choice: spend the budget on the highest spent slots first (level 5 down
 * to 1), never above level 5, never more slots of a level than are spent. The player can change it.
 * @param {Record<number, {value: number, max: number}>} slots  spell slots by level
 * @param {number} cap  combined levels allowed
 * @returns {Record<number, number>}  slots to restore by level (only levels with one or more)
 */
export function arcaneRecoveryDefault(slots = {}, cap = 0) {
  const out = {};
  let left = Math.max(0, Number(cap) || 0);
  for (let level = ARCANE_RECOVERY_MAX_LEVEL; level >= 1 && left > 0; level--) {
    const s = slots?.[level];
    let spent = s ? Math.max(0, Number(s.max) - Number(s.value)) : 0;
    while (spent > 0 && left >= level) { out[level] = (out[level] ?? 0) + 1; left -= level; spent--; }
  }
  return out;
}

/**
 * Is a chosen recovery allowed? → { ok, used, reason }. Reasons: "level" (6th or higher), "spent"
 * (more than are spent at a level), "cap" (over the combined levels).
 */
export function arcaneRecoveryCheck(choice = {}, slots = {}, cap = 0) {
  let used = 0;
  for (const [k, n] of Object.entries(choice ?? {})) {
    const level = Number(k), count = Number(n) || 0;
    if (!count) continue;
    if (count < 0) return { ok: false, used, reason: "spent" };
    if (level > ARCANE_RECOVERY_MAX_LEVEL || level < 1) return { ok: false, used, reason: "level" };
    const s = slots?.[level];
    const spent = s ? Math.max(0, Number(s.max) - Number(s.value)) : 0;
    if (count > spent) return { ok: false, used, reason: "spent" };
    used += level * count;
  }
  if (used > cap) return { ok: false, used, reason: "cap" };
  return { ok: true, used, reason: null };
}

/** Is this item the Wizard's Arcane Recovery? Identifier or name. */
export function isArcaneRecovery({ type = "", identifier = "", name = "" } = {}) {
  if (type && type !== "feat") return false;
  return identifier === "arcane-recovery" || String(name).trim().toLowerCase() === "arcane recovery";
}
