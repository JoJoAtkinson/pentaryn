/**
 * pentaryn-importer — DDB corrections, the PURE part (no Foundry globals; node imports it bare).
 *
 * D&D Beyond player characters arrive through the third-party ddb-importer module (the actor carries
 * `flags.ddbimporter`). It gets a few things wrong for this table, and every re-sync from D&D Beyond
 * puts them back. Each rule below corrects one of those shapes, generically (by item type, name,
 * identifier and data shape — never by an actor or item id), so every DDB character gets the same
 * treatment. The glue (ddb-adapter.mjs, ddb-corrections.mjs) snapshots a live Actor into the plain
 * shape below, resolves the lookups a rule needs, runs `planCorrections`, and applies the ops.
 *
 * A rule is `{ id, label, doc, match(actor, item), plan(actor, item, lookups) → { changes, notes } }`.
 * Idempotent by construction: an item that is already correct does not match, or plans nothing.
 * Items frozen with `flags.ddbimporter.ignoreItemImport` are left alone — a frozen item is hands-off
 * for a ddb-importer sync and for these rules alike. `ignoreItemUpdate` is NOT a freeze: ddb-importer
 * 7.5.8 reads it only to stop pushing the item back to D&D Beyond (its dynamic sync), while a sync
 * from D&D Beyond still overwrites it, so the rules still apply (Chris's Premades items carry it).
 *
 * Snapshot (all `_source` data, plain JSON):
 *   actor   { id, name, ddb: boolean, importId, stamp, system, items: [item] }
 *   item    { _id, name, type, system, flags, source, sourceKey?, castKeys?, effects: [effect] }
 *           (`source` is `_stats.compendiumSource`, or null; `sourceKey` the same uuid normalised by
 *           Foundry's parseUuid, `castKeys` each Cast activity's spell uuid normalised, by activity id —
 *           both optional, the raw uuid stands in)
 *           `actor.stash`, optional: what pentaryn-stash's markers.plan answered for this actor —
 *           { remove: [{ item: id, name }], clear: [{ marker, why }], error? }
 *   effect  { _id, name, disabled, transfer, duration: { value, units, expiry }, changes: [{ key, type, value, priority }], flags, keys? }
 *           (`changes` are the effect's `system.changes` (core 14), `keys` their keys)
 *   lookups { spells: { [uuid]: { name, system } | null }, phbSpells: [{ _id, name }] | null }
 *
 * Ops (one per change; the adapter batches them):
 *   { op: "retype",        itemId, data: { type, system } }      a type change: the whole system replaced
 *   { op: "updateItem",    itemId, data: { "<path>": value } }   batched into one updateEmbeddedDocuments
 *   { op: "createEffects", itemId, data: [effectData] }           deterministic `_id`s, created with keepId
 *   { op: "updateActor",   data: { "<path>": value } }            merged with the correction stamp
 *   { op: "deleteItem",    itemId, stash? }                        batched into one deleteEmbeddedDocuments; `stash`
 *                                                                  ones in their own, with the option pentarynStash
 *   { op: "clearMarker",   marker, quiet: true }                  a pentaryn-stash marker dropped, in the actor update
 *   { op: "updateEffects", itemId, data: [{ _id, "<path>": value }] }  one updateEmbeddedDocuments("ActiveEffect") per item
 *
 * Ported from the 2026-10-19 fix scripts (scripts/foundry/fixes/): 2026-10-19-ddb-pc-cleanup.js
 * (feedback tiDvFa), 2026-10-19-wand-cast-spell.mjs (ixcdvA), 2026-10-19-transmuters-stone.js (tNdOEx).
 */

import { MODULE, VERSION } from "./importer-core.mjs";

/** The flag key (under this module's scope) of the correction stamp on a corrected actor. */
export const STAMP_KEY = "ddbCorrections";

/** The PHB spell compendium a Cast activity is repointed at. */
export const PHB_SPELLS = "dnd-players-handbook.spells";

/** pentaryn-riders' flag scope: it reads `choice` on pick-one effects (its README, Data written). */
export const RIDERS = "pentaryn-riders";

/** pentaryn-stash: it says which copies a sync put back of items given away (its markers.plan). */
export const STASH = "pentaryn-stash";

/**
 * ddb-importer's per-item flag that makes a sync skip an item; the rules skip it too. Only
 * `ignoreItemImport`: in ddb-importer 7.5.8 the import path (mergeExistingItems,
 * clearItemsByUserSelection) honours it alone. `ignoreItemUpdate` only stops the push back to D&D
 * Beyond, so an item carrying just that one is still overwritten by a sync and still corrected.
 */
export const FREEZE_FLAGS = Object.freeze(["ignoreItemImport"]);

const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const get = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
const blank = v => v === undefined || v === null || String(v).trim() === "";

/** True when ddb-importer will skip this item on a sync (and so do the rules). */
export function isFrozen(item) {
  return FREEZE_FLAGS.some(k => get(item, `flags.ddbimporter.${k}`) === true);
}

/** A stable 16-character document id for (`seed`), so two tabs creating the same effect collide, not duplicate. */
export function stableId(seed) {
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  let out = "";
  for (let round = 0; out.length < 16; round++) {
    for (const ch of `${seed}#${round}`) {
      h1 = Math.imul(h1 ^ ch.charCodeAt(0), 16777619) >>> 0;
      h2 = Math.imul(h2 + ch.charCodeAt(0), 2246822519) >>> 0;
    }
    let n = (h1 ^ h2) >>> 0;
    for (let i = 0; i < 5 && out.length < 16; i++) {
      out += ALPHABET[n % 62];
      n = Math.floor(n / 62);
    }
  }
  return out;
}

/* -------------------------------------------------------------------------------------------- */
/*  Rule 1 — apparel and notes typed as consumables                                               */
/* -------------------------------------------------------------------------------------------- */

/** The apparel / notes word must be the name's LAST word (its head noun): "Witch Robes", "Fine Clothes",
 *  "Marwen's Field Notes" match; "Cloak Clasp", "Dress Sword", "Notes of the Fallen" (no) do not. */
const APPAREL = /\b(robes?|clothes|clothing|garb|attire|vestments?|cloak|tunic|gown|dress)$/i;
const NOTES = /\b(notes|journal|diary|notebook|logbook)$/i;
/** System fields carried across a consumable → equipment change (both data models define them). */
const KEEP = ["description", "source", "identified", "unidentified", "container", "quantity", "weight",
  "price", "rarity", "equipped", "attuned", "attunement", "properties", "identifier", "magicalBonus"];

/** The name without parentheticals ("Robes (fine)"), trimmed. */
const headName = name => String(name ?? "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();

function apparelKind(item) {
  if (item.type !== "consumable") return null;
  const sub = get(item, "system.type.value") ?? "";
  if (sub && sub !== "trinket") return null;          // a real potion, scroll, food… stays
  const name = headName(item.name);
  return APPAREL.test(name) ? "clothing" : NOTES.test(name) ? "trinket" : null;
}

/**
 * Every DDB consumable arrives with uses.max "1" (no recovery) and one `utility` activity that spends
 * the item's own uses (read from the live world 2026-10-19): that default is what the retype drops.
 * Anything beyond it — magical, attunement, real uses, another activity — is an item the rule does
 * not understand, so it is reported and left alone. @returns {string|null} why it is skipped
 */
function apparelSkip(item) {
  const sys = item.system ?? {};
  const props = Array.isArray(sys.properties) ? sys.properties : Object.keys(sys.properties ?? {});
  if (props.includes("mgc")) return "magical";
  if (!blank(sys.attunement)) return `requires attunement (${sys.attunement})`;
  if (!blank(sys.magicalBonus)) return "has a magical bonus";
  const max = String(sys.uses?.max ?? "").trim();
  if ((max && max !== "0" && max !== "1") || (sys.uses?.recovery ?? []).length) return `has uses (${max || "?"})`;
  const acts = Object.values(sys.activities ?? {});
  const odd = acts.filter(a => !(a?.type === "utility" && isDefaultUse(a)));
  if (odd.length) return `has activities (${odd.map(a => a?.name || a?.type || "?").join(", ")})`;
  return null;
}

/** A DDB default "use" activity: spends nothing, or only the item's own uses; rolls and applies nothing. */
function isDefaultUse(a) {
  const targets = a?.consumption?.targets ?? [];
  if (!targets.every(t => t?.type === "itemUses" && !t?.target)) return false;
  if (!blank(get(a, "roll.formula"))) return false;
  return !(a?.effects ?? []).length;
}

const apparelAsEquipment = {
  id: "apparel-as-equipment",
  label: "Apparel and notes typed as consumables",
  doc: "D&D Beyond custom Adventuring Gear arrives as a consumable trinket: robes, clothes and cloaks "
    + "(the name's last word) become equipment (clothing), notes and journals equipment (trinket). "
    + "Quantity, weight, price, description, container, equipped state, properties, attunement, "
    + "identifier and magical bonus are kept, and so is the item id; the consumable's default single "
    + "use and its use activity are dropped. An item that is magical, needs attunement or has real uses "
    + "or activities is only reported.",
  match: (actor, item) => apparelKind(item) !== null,
  plan(actor, item) {
    const kind = apparelKind(item);
    const skip = apparelSkip(item);
    if (skip) {
      return { changes: [], notes: [{ item: item.name, note: `looks like ${kind === "clothing" ? "apparel" : "notes"} but ${skip}: `
        + "left a consumable — retype it by hand if it should be equipment" }] };
    }
    const system = { type: { value: kind, baseItem: "" } };
    for (const k of KEEP) if (item.system?.[k] !== undefined) system[k] = clone(item.system[k]);
    const sub = get(item, "system.type.value") || "-";
    return {
      changes: [{ op: "retype", itemId: item._id, data: { type: "equipment", system },
        summary: `${item.name}: consumable/${sub} → equipment/${kind}` }],
      notes: [],
    };
  },
};

/* -------------------------------------------------------------------------------------------- */
/*  Rule 2 — a feat's 1/day free cast filed as At-Will                                            */
/* -------------------------------------------------------------------------------------------- */

const freeCastInnate = {
  id: "freecast-innate",
  label: "1/day free casts shown as At-Will",
  doc: "Shadow Touched, Magic Initiate and the like arrive as spellcasting method `atwill` with uses "
    + "per rest, so dnd5e lists them under At-Will. They become method `innate` (Innate Spellcasting), "
    + "uses kept. An at-will spell with no uses is a real at-will spell and is left alone.",
  match: (actor, item) => item.type === "spell" && get(item, "system.method") === "atwill" && !blank(get(item, "system.uses.max")),
  plan(actor, item) {
    const recovery = (get(item, "system.uses.recovery") ?? []).map(r => r?.period).filter(Boolean).join(",") || "?";
    return {
      changes: [{ op: "updateItem", itemId: item._id, data: { "system.method": "innate" },
        summary: `${item.name}: At-Will → Innate (${get(item, "system.uses.max")}/${recovery})` }],
      notes: [],
    };
  },
};

/* -------------------------------------------------------------------------------------------- */
/*  Rule 3 — a Cast activity whose spell spends its own (absent) uses                             */
/* -------------------------------------------------------------------------------------------- */

/** A spell name for matching: parentheticals dropped ("(2024)"), whitespace collapsed, lower case. */
export function spellKey(name) {
  return String(name ?? "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

/** The spell's activities that spend the spell's own uses with the slot off while it has no uses. */
export function selfSpendingActivities(spell) {
  const max = String(get(spell, "system.uses.max") ?? "").trim();
  if (max && max !== "0") return [];
  return Object.values(get(spell, "system.activities") ?? {}).filter(a =>
    a?.consumption?.spellSlot === false
    && (a.consumption.targets ?? []).some(t => t?.type === "itemUses" && !t.target));
}

/** The Cast activities of an item that point at a spell outside the PHB pack. */
function foreignCasts(item) {
  return Object.values(get(item, "system.activities") ?? {}).filter(a =>
    a?.type === "cast" && typeof a.spell?.uuid === "string" && a.spell.uuid
    && !a.spell.uuid.startsWith(`Compendium.${PHB_SPELLS}.`));
}

/** The spell uuids `planCorrections` needs resolved for this actor (the adapter looks them up). */
export function spellUuidsNeeded(actor) {
  const out = new Set();
  for (const item of actor.items ?? []) {
    if (isFrozen(item)) continue;
    for (const a of foreignCasts(item)) out.add(a.spell.uuid);
  }
  return [...out];
}

/**
 * What cast-self-uses does with one foreign Cast activity: `{ uuid, level, name }` to repoint it,
 * `{ note }` to report it, `{}` to leave it (not looked up, or not self-spending).
 */
function repointFor(act, lookups) {
  const uuid = act?.spell?.uuid;
  if (!lookups?.spells || !(uuid in lookups.spells)) return {};     // not looked up: no opinion
  const spell = lookups.spells[uuid];
  if (!spell) return { note: `Cast activity ${act._id}: spell ${uuid} not found` };
  if (!selfSpendingActivities(spell).length) return {};
  const match = (lookups.phbSpells ?? []).find(e => spellKey(e.name) === spellKey(spell.name)) ?? null;
  if (!match) {
    return { note: `${spell.name} spends its own uses and has no PHB spell of that name: `
      + "fix the item by hand, then freeze it (scripts/foundry/fixes/2026-10-19-ddb-freeze-items.js)" };
  }
  const level = act.spell.level ?? get(spell, "system.level") ?? null;
  return { uuid: `Compendium.${PHB_SPELLS}.Item.${match._id}`, level, name: spell.name };
}

const castSelfUses = {
  id: "cast-self-uses",
  label: "Item Cast activities that spend the spell's own uses",
  doc: "A wand or other item whose Cast activity points at a DDB copy of a spell that spends its own "
    + "uses with the slot off cannot cast (\"No uses on <spell> available\") and never spends the item's "
    + "charges. The activity is repointed at the PHB spell of the same name, at the spell's level, with "
    + "the slot flag on — what the DMG's own wands do — so the item's charges are spent. A spell with no "
    + "PHB match (homebrew) is only reported: freeze that item (flags.ddbimporter.ignoreItemImport) "
    + "after a fix by hand.",
  match: (actor, item) => foreignCasts(item).length > 0,
  plan(actor, item, lookups) {
    const changes = [];
    const notes = [];
    const data = {};
    const moved = [];
    for (const act of foreignCasts(item)) {
      const r = repointFor(act, lookups);
      if (r.note) notes.push({ item: item.name, note: r.note });
      if (!r.uuid) continue;
      data[`system.activities.${act._id}.spell.uuid`] = r.uuid;
      data[`system.activities.${act._id}.spell.level`] = r.level;
      data[`system.activities.${act._id}.consumption.spellSlot`] = true;
      moved.push(r.name);
    }
    if (moved.length) {
      changes.push({ op: "updateItem", itemId: item._id, data,
        summary: `${item.name}: Cast ${moved.join(", ")} → PHB spell (spends the item's charges)` });
    }
    return { changes, notes };
  },
};

/* -------------------------------------------------------------------------------------------- */
/*  Rule 4 — a cached spell copy left behind by a repointed Cast activity                         */
/* -------------------------------------------------------------------------------------------- */

/** `flags.dnd5e.cachedFor` → `{ itemId, activityId }` (relative ".Item.x.Activity.y", or a full uuid). */
export function cachedForRef(value) {
  const m = /(?:^|\.)Item\.([^.]+)\.Activity\.([^.]+)$/.exec(String(value ?? ""));
  return m ? { itemId: m[1], activityId: m[2] } : null;
}

/**
 * The spell uuid a Cast activity points at once this run's corrections land: cast-self-uses' PHB
 * target when it repoints the activity now, else the activity's own uuid (a frozen item keeps its).
 */
function castTargetOf(parent, act, lookups) {
  const uuid = act?.spell?.uuid;
  if (!uuid || isFrozen(parent) || uuid.startsWith(`Compendium.${PHB_SPELLS}.`)) return uuid ?? null;
  if (!lookups?.spells || !(uuid in lookups.spells)) return null;   // not looked up: no opinion
  return repointFor(act, lookups).uuid ?? uuid;
}

/** A uuid as the snapshot compares it: the adapter's normalised key (core's parseUuid), else as written. */
const keyOf = (raw, key) => (typeof key === "string" && key ? key : raw ?? null);

const staleCastCache = {
  id: "stale-cast-cache",
  label: "Cached spell copies a repointed Cast activity left behind",
  doc: "dnd5e keeps a copy of a Cast activity's spell on the actor (flags.dnd5e.cachedFor). When "
    + "an activity is repointed, dnd5e deletes the old copy itself (preUpdateActivities / "
    + "onUpdateActivities), so a repoint cast-self-uses plans in the same run is left to dnd5e. A copy "
    + "that survived anyway (an earlier run, or a repoint dnd5e did not see) and whose compendium "
    + "source is not the spell its activity casts now is deleted; dnd5e caches the right one again on "
    + "the next cast. Uuids compare normalised (a legacy compendium uuid is the same spell). A copy with "
    + "no recorded source, or whose activity is gone, is left alone.",
  match: (actor, item) => item.type === "spell" && !!cachedForRef(get(item, "flags.dnd5e.cachedFor")),
  plan(actor, item, lookups) {
    const none = { changes: [], notes: [] };
    const ref = cachedForRef(get(item, "flags.dnd5e.cachedFor"));
    const parent = (actor.items ?? []).find(i => i._id === ref.itemId);
    const act = get(parent, `system.activities.${ref.activityId}`);
    const current = act?.spell?.uuid ?? null;
    if (!parent || act?.type !== "cast" || blank(item.source) || !current) return none;
    const source = keyOf(item.source, item.sourceKey);
    // the activity's own spell: current, or (repointed this run) dnd5e's to remove on the update — a
    // delete of ours would race dnd5e's
    if (source === keyOf(current, parent.castKeys?.[ref.activityId])) return none;
    const target = castTargetOf(parent, act, lookups);
    if (target && target !== current && source === target) return none;   // already the new spell's copy
    return {
      changes: [{ op: "deleteItem", itemId: item._id,
        summary: `${item.name}: stale cached copy for ${parent.name} removed (it now casts another spell)` }],
      notes: [],
    };
  },
};

/* -------------------------------------------------------------------------------------------- */
/*  Rule 5 — Transmuter's Stone as pick-one passive effects                                       */
/* -------------------------------------------------------------------------------------------- */

const STONE_GROUP = "transmuters-stone";
const STONE_MAX = "min(2, 1 + floor(@classes.wizard.levels / 10))";
const STONE_IMG = "icons/commodities/gems/gem-rough-cushion-green.webp";
const RESIST = ["acid", "cold", "fire", "lightning", "poison", "thunder"];
const cap = s => s[0].toUpperCase() + s.slice(1);
const change = (key, type, value) => ({ key, type, value, phase: "initial", priority: 20 });

/** The stone's effects, by key: one always-on, the rest pick-one (flags.pentaryn-riders.choice). */
export const STONE_EFFECTS = Object.freeze([
  { key: "bearer", name: "Transmuter's Stone", choice: false,
    description: "While you have the stone: proficiency in Constitution saving throws (always on). Pick one benefit below.",
    changes: [change("system.abilities.con.proficient", "upgrade", 1)] },
  { key: "darkvision", name: "Transmuter's Stone: Darkvision", choice: true,
    description: "Darkvision 60 ft, or +60 ft to the darkvision you have. Turning this on turns the other stone benefit off.",
    changes: [change("system.attributes.senses.ranges.darkvision", "add", 60)] },
  { key: "speed", name: "Transmuter's Stone: Speed", choice: true,
    description: "Your Speed increases by 10 feet. Turning this on turns the other stone benefit off.",
    changes: [change("system.attributes.movement.speeds.walk", "add", "10")] },
  ...RESIST.map(t => ({ key: `resist-${t}`, name: `Transmuter's Stone: Resistance (${cap(t)})`, choice: true,
    description: `Resistance to ${cap(t)} damage. Turning this on turns the other stone benefit off.`,
    changes: [change("system.traits.dr.value", "add", t)] })),
]);

const isStone = item => item.type === "feat"
  && (get(item, "system.identifier") === "transmuters-stone" || item.name === "Transmuter's Stone");

/** An item's advancements as a list (dnd5e 6 stores them keyed by id; older data as an array). */
const advancementsOf = item => {
  const adv = get(item, "system.advancement");
  return Array.isArray(adv) ? adv : Object.values(adv ?? {});
};

/**
 * True when an item other than the stone grants CON save proficiency: a Trait advancement that chose
 * (or grants) `saves:con` — a Resilient feat on Constitution, or a class's saving throws. A class's
 * `primary` saves count only on the starting class (`system.details.originalClass`), its `secondary`
 * ones only on a multiclass. A Resilient feat without a chosen trait falls back to its ASI assignment.
 */
export function otherConSave(actor, stone) {
  const original = get(actor, "system.details.originalClass") ?? null;
  return (actor.items ?? []).some(item => {
    if (item._id === stone?._id) return false;
    const advs = advancementsOf(item);
    const traitCon = advs.some(a => {
      if (a?.type !== "Trait") return false;
      const saves = [...(get(a, "value.chosen") ?? []), ...(get(a, "configuration.grants") ?? [])];
      if (!saves.includes("saves:con")) return false;
      if (item.type !== "class" || !a.classRestriction) return true;
      const isOriginal = original ? original === item._id : true;
      return a.classRestriction === "primary" ? isOriginal : !isOriginal;
    });
    if (traitCon) return true;
    if (!/\bresilient\b/i.test(item.name ?? "")) return false;
    return advs.some(a => a?.type === "AbilityScoreImprovement" && Number(get(a, "value.assignments.con")) > 0);
  });
}

const DARK_PATH = "system.attributes.senses.ranges.darkvision";
const DARK_RE = /\bdarkvision\b/i;
const DARK_TYPES = new Set(["feat", "subclass", "class", "equipment"]);

/**
 * Items other than the species and the stone that evidently grant darkvision (the import may have
 * baked theirs into the base too): a feature, subclass, class or equipment whose name or description
 * says darkvision, whose own senses carry a darkvision range, or whose effects change it.
 */
export function otherDarkvision(actor, stone) {
  return (actor.items ?? []).filter(item => {
    if (item._id === stone?._id || isStone(item) || !DARK_TYPES.has(item.type)) return false;
    if (DARK_RE.test(item.name ?? "") || DARK_RE.test(String(get(item, "system.description.value") ?? ""))) return true;
    if (Number(get(item, "system.senses.ranges.darkvision")) > 0) return true;
    return (item.effects ?? []).some(e => (e.keys ?? []).includes(DARK_PATH));
  }).map(i => i.name);
}

/**
 * What the import baked into the actor's base data that the stone's effects now grant: darkvision
 * at the species' range + 60 (60 with no species darkvision) goes back to the species' range — only
 * when nothing else evidently grants darkvision (else noted, left as is) — and a CON save proficiency
 * nothing else grants goes back to none (a multiclass without `originalClass` is noted: every class's
 * primary saves were counted, the safe side).
 */
function stoneBaked(actor, stone) {
  const species = (actor.items ?? []).find(i => i.type === "race");
  const speciesDark = Number(get(species, "system.senses.ranges.darkvision")) || 0;
  const update = {};
  const notes = [];
  const base = Number(get(actor, DARK_PATH));
  if (base === speciesDark + 60) {
    const others = otherDarkvision(actor, stone);
    if (!others.length) update[DARK_PATH] = speciesDark;
    else {
      notes.push({ item: stone.name, note: `base darkvision ${base} left as is: ${others.join(", ")} may grant darkvision too — `
        + "reset it by hand if the stone's +60 is baked in" });
    }
  }
  if (Number(get(actor, "system.abilities.con.proficient")) === 1) {
    if (!otherConSave(actor, stone)) update["system.abilities.con.proficient"] = 0;
    const classes = (actor.items ?? []).filter(i => i.type === "class");
    if (classes.length > 1 && !get(actor, "system.details.originalClass")) {
      notes.push({ item: stone.name, note: "no starting class recorded (system.details.originalClass): every class's "
        + "primary saving throws counted for the CON save check — the base proficiency may be kept when only a later class grants it" });
    }
  }
  return { update, notes };
}

const transmutersStone = {
  id: "transmuters-stone",
  label: "Transmuter's Stone as pick-one effects",
  doc: "The import gives the Transmuter's Stone feat no effects and bakes the chosen benefit into the "
    + "actor's base data (darkvision 60, or the species' + 60; CON save proficiency). The feat gets one "
    + "always-on effect (CON saves) and one pick-one effect per benefit (flags.pentaryn-riders.choice, one "
    + "at a time below Wizard 10); the baked base values are reset while they are still the stone's "
    + "(darkvision back to the species' range unless another feature evidently grants darkvision, then noted; "
    + "CON saves kept when a class or Resilient grants them). A re-sync bakes "
    + "them again, so this re-applies after every sync. The benefit that was baked (darkvision) starts "
    + "on; otherwise all start off and the player picks.",
  match: (actor, item) => isStone(item),
  plan(actor, item) {
    const have = new Set((item.effects ?? []).map(e => get(e, `flags.${RIDERS}.stone`)).filter(Boolean));
    const { update: baked, notes: bakedNotes } = stoneBaked(actor, item);
    const anyChoice = STONE_EFFECTS.some(w => w.choice && have.has(w.key));
    const startOn = anyChoice ? null : ("system.attributes.senses.ranges.darkvision" in baked ? "darkvision" : null);
    const create = STONE_EFFECTS.filter(w => !have.has(w.key)).map(w => ({
      _id: stableId(`${item._id}:${STONE_GROUP}:${w.key}`),
      name: w.name, img: STONE_IMG, type: "base", transfer: true,
      disabled: w.choice ? w.key !== startOn : false,
      description: w.description,
      system: { changes: clone(w.changes) },
      flags: { [RIDERS]: { stone: w.key, ...(w.choice ? { choice: { group: STONE_GROUP, max: STONE_MAX } } : {}) } },
    }));
    const changes = [];
    const notes = [...bakedNotes];
    if (create.length) {
      changes.push({ op: "createEffects", itemId: item._id, data: create,
        summary: `${item.name}: ${create.length} effect(s) (${create.filter(c => !c.disabled).map(c => c.name).join(", ") || "none on"})` });
      if (!anyChoice && !startOn) notes.push({ item: item.name, note: "no benefit was baked in: all stone benefits start off — the player picks one" });
    }
    if (Object.keys(baked).length) {
      changes.push({ op: "updateActor", data: baked,
        summary: `${item.name}: base ${Object.keys(baked).map(k => k.split(".").slice(-2).join(".")).join(", ")} reset (the stone grants it)` });
    }
    return { changes, notes };
  },
};

/* -------------------------------------------------------------------------------------------- */
/*  Rule 6 — a one-round reaction effect that ends on the wrong creature's turn                  */
/* -------------------------------------------------------------------------------------------- */

/** The longest duration that still means "until the start of your next turn", by unit. */
const ONE_ROUND = Object.freeze({ seconds: 6, rounds: 1, turns: 1 });

/** True for a finite duration of at most one round: 6 seconds, 1 round or 1 turn (feedback HdWHWk). */
export function isOneRound(duration) {
  const value = Number(duration?.value);
  const max = ONE_ROUND[duration?.units];
  return Number.isFinite(value) && value > 0 && max !== undefined && value <= max;
}

/**
 * The activities that apply an effect: those listing its id in their `effects`; when no activity on the
 * item lists any effect, every activity (dnd5e applies the item's effects from each); when others are
 * listed but not this one, none.
 */
export function applyingActivities(item, effect) {
  const acts = Object.values(get(item, "system.activities") ?? {});
  const listed = acts.filter(a => (a?.effects ?? []).some(e => e?._id === effect._id));
  if (listed.length) return listed;
  return acts.some(a => (a?.effects ?? []).length) ? [] : acts;
}

const isReaction = a => get(a, "activation.type") === "reaction";

/**
 * The item's applied (non-transfer) effects that last one round and expire on core's plain `turnStart`,
 * when a reaction applies them — or the item is a spell: a spell's "until the start of your next turn"
 * runs from the caster's turn whatever ddb-importer wrote as its activation (it imports Shield as an
 * action). Core's `turnStart` keys on the combatant whose turn it was when the effect was created, so a
 * reaction's effect ends at the *attacker's* next turn; dnd5e's `sourceStart` ends it at the start of the
 * next turn of the actor who used the item.
 */
export function offTurnEffects(item) {
  return (item.effects ?? []).filter(e => !e.transfer && get(e, "duration.expiry") === "turnStart" && isOneRound(e.duration)
    && (item.type === "spell" || applyingActivities(item, e).some(isReaction)));
}

const reactionExpiry = {
  id: "reaction-expiry",
  label: "One-round reaction effects that end on the wrong turn",
  doc: "An effect a reaction applies for one round (Shield's barrier, a Battle Master's Precision Attack) "
    + "arrives with core's plain expiry `turnStart` and a 6-second duration. Core keys `turnStart` on whose "
    + "turn it was when the effect was created — the attacker's — so the effect outlives the caster's own "
    + "turn and sits on the sheet as Expired. It becomes dnd5e's `sourceStart` (ends at the start of the "
    + "next turn of the actor who used the item; out of combat any time advance ends it) with the duration "
    + "cleared — the shape newer ddb-importer Shield imports already have. Matches a one-round "
    + "(6 s / 1 round) `turnStart` effect applied by a reaction activity, or on a spell; a longer duration "
    + "(Feather Fall's minute) is never shortened.",
  match: (actor, item) => offTurnEffects(item).length > 0,
  plan(actor, item) {
    const effects = offTurnEffects(item);
    return {
      changes: [{ op: "updateEffects", itemId: item._id,
        data: effects.map(e => ({ _id: e._id, "duration.expiry": "sourceStart", "duration.value": null })),
        summary: `${item.name}: ${effects.map(e => e.name).join(", ")} now ends at the start of the user's next turn (sourceStart)` }],
      notes: [],
    };
  },
};

/* -------------------------------------------------------------------------------------------- */
/*  Rule 7 — Large Form without a size change                                                     */
/* -------------------------------------------------------------------------------------------- */

const SIZE_PATH = "system.traits.size";
/** ddb-importer's own LargeForm change (its ChangeHelper.overrideChange("lg", 25, "system.traits.size")). */
export const LARGE_FORM_CHANGE = Object.freeze({ key: SIZE_PATH, value: "lg", type: "override", priority: 25, phase: "initial" });

const isLargeForm = item => item.type === "feat"
  && (get(item, "system.identifier") === "large-form" || headName(item.name) === "Large Form");

/** The item's applied (non-transfer) effects with no change on the actor's size. */
const sizelessEffects = item => (item.effects ?? []).filter(e => !e.transfer && !(e.changes ?? []).some(c => c?.key === SIZE_PATH));

const largeFormSize = {
  id: "large-form-size",
  label: "Large Form without a size change",
  doc: "The Goliath's Large Form effect arrives changing walking speed and Strength checks only, so the "
    + "token stays Medium: dnd5e resizes a token from a change to system.traits.size (tokenSizeSync, on "
    + "the active GM's client) and there is none. The effect gets ddb-importer's own change, "
    + "system.traits.size override `lg` (priority 25), when it lacks one; its other changes are kept as "
    + "they are. The effect's 10-minute duration ends it and dnd5e shrinks the token back (feedback rj3l7f).",
  match: (actor, item) => isLargeForm(item) && sizelessEffects(item).length > 0,
  plan(actor, item) {
    const effects = sizelessEffects(item);
    return {
      changes: [{ op: "updateEffects", itemId: item._id,
        data: effects.map(e => ({ _id: e._id, "system.changes": [...clone(e.changes ?? []), { ...LARGE_FORM_CHANGE }] })),
        summary: `${item.name}: ${effects.map(e => e.name).join(", ")} sets size Large (the token grows)` }],
      notes: [],
    };
  },
};

/* -------------------------------------------------------------------------------------------- */
/*  Rule 8 — a spell's per-level effects offered at every level                                   */
/* -------------------------------------------------------------------------------------------- */

/** "Aid: Level 3 Max HP Bonus" → 3; null when the name names no spell level 1–9. */
export function levelOfEffectName(name) {
  const m = /\blevel\s+([1-9])\b/i.exec(String(name ?? ""));
  return m ? Number(m[1]) : null;
}

const unset = v => v === undefined || v === null || v === "";

/**
 * The activities of a spell that list one effect per slot level with no level range on any entry:
 * `[{ id, entries: [{ entry, level }] }]`. Every listed entry must have a blank `level.min` and
 * `level.max`, name an effect on the item whose name carries "Level N" (1–9), and the levels must
 * differ; two entries at least. Anything else (a range already set on one entry, an effect without a
 * level in its name, two for the same level) is not this shape and is left alone.
 */
export function unlevelledEffectSets(item) {
  if (item?.type !== "spell") return [];
  const byId = new Map((item.effects ?? []).map(e => [e._id, e]));
  const out = [];
  for (const [id, a] of Object.entries(get(item, "system.activities") ?? {})) {
    const list = Array.isArray(a?.effects) ? a.effects : [];
    if (list.length < 2) continue;
    const entries = list.map(entry => ({ entry, level: levelOfEffectName(byId.get(entry?._id)?.name) }));
    if (entries.some(({ entry, level }) => level === null || !unset(entry?.level?.min) || !unset(entry?.level?.max))) continue;
    if (new Set(entries.map(e => e.level)).size !== entries.length) continue;
    out.push({ id: a?._id ?? id, key: id, entries });
  }
  return out;
}

const activityEffectLevels = {
  id: "activity-effect-levels",
  label: "A spell's per-level effects offered at every level",
  doc: "D&D Beyond's Aid arrives with one heal activity listing eight effects, \"Aid: Level 2 Max HP Bonus\" "
    + "to \"Aid: Level 9 …\", each with no level range (min and max blank), so dnd5e puts all eight on the card "
    + "at any slot and the bonus is never auto-applied (feedback Bi4L9A). Each entry gets the level its "
    + "effect's name carries as both min and max, so the card offers the one for the slot used. Matches a "
    + "spell activity listing two or more effects whose names each say \"Level N\" (1–9, all different), "
    + "none with a level range yet; the effects themselves are not touched.",
  match: (actor, item) => unlevelledEffectSets(item).length > 0,
  plan(actor, item) {
    return {
      changes: unlevelledEffectSets(item).map(({ key, entries }) => ({
        op: "updateItem", itemId: item._id,
        data: { [`system.activities.${key}.effects`]: entries.map(({ entry, level }) => ({ ...clone(entry), level: { ...(clone(entry.level) ?? {}), min: level, max: level } })) },
        summary: `${item.name}: each of ${entries.length} effects now applies only at its own slot level (${entries.map(e => e.level).join(", ")})`,
      })),
      notes: [],
    };
  },
};

/** 2024 spells D&D Beyond sends with a fixed target count, although each higher slot adds a target (PHB 2024). */
const UPCAST_TARGETS = Object.freeze({
  bless: { from: "3", to: "2 + @item.level" },
  "enhance-ability": { from: "1", to: "@item.level - 1" },
});

const upcastRow = item => (item?.type === "spell" && item.system?.source?.rules === "2024"
  && String(item.system?.target?.affects?.count ?? "") === UPCAST_TARGETS[item.system?.identifier]?.from)
  ? UPCAST_TARGETS[item.system.identifier] : null;

const upcastTargetCounts = {
  id: "upcast-target-counts",
  label: "A spell whose target count does not grow with the slot",
  doc: "D&D Beyond's Bless says 3 targets and Enhance Ability 1 at every slot; the PHB's count rises with the slot, so "
    + "\"Who gets it?\" and the auto-apply held an upcast spell to the base number. Matches a 2024 spell by identifier "
    + "still carrying that fixed count and writes the PHB formula.",
  match: (actor, item) => !!upcastRow(item),
  plan(actor, item) {
    const row = upcastRow(item);
    return {
      changes: [{ op: "updateItem", itemId: item._id, data: { "system.target.affects.count": row.to },
        summary: `${item.name}: the target count now grows with the slot (${row.to})` }],
      notes: [],
    };
  },
};

/* -------------------------------------------------------------------------------------------- */
/*  Rule 10 — an item given away through the party stash, put back by a sync                      */
/* -------------------------------------------------------------------------------------------- */

/** `itemId → { item, name }` for the copies the stash names that are here and not frozen. */
export function stashRemovals(actor) {
  const named = new Map((actor.stash?.remove ?? []).map(r => [r.item, r]));
  return new Map((actor.items ?? []).filter(i => named.has(i._id) && !isFrozen(i)).map(i => [i._id, named.get(i._id)]));
}

const stashGivenAway = {
  id: "stash-given-away",
  label: "Items given away in the party stash that a sync put back",
  doc: "A D&D Beyond item that left its character (claimed, looted over, handed to someone) is still "
    + "listed on D&D Beyond, so the next sync puts a fresh copy back; of a stack given in part, once the "
    + "rest is used up. pentaryn-stash leaves a marker on the "
    + "character and its markers.plan names those copies (same D&D Beyond id and definition, never a frozen "
    + "item): they are deleted with the option pentarynStash, so they are not logged as lost. Anything left "
    + "inside a removed bag moves out of it. A marker is dropped only in the sync's own run: when the "
    + "inventory that sync handed over no longer lists the id, or the item has come back.",
  match: (actor, item) => stashRemovals(actor).has(item._id),
  plan(actor, item) {
    const name = stashRemovals(actor).get(item._id)?.name || item.name;
    return {
      changes: [{ op: "deleteItem", itemId: item._id, stash: true,
        summary: `${name}: the sync's copy removed (given away in the party stash)` }],
      notes: [],
    };
  },
};

/**
 * The actor as the other rules should see it once `gone` is deleted, and the moves that gets it
 * there: whatever stays (frozen items too) leaves a removed bag for the nearest bag that stays.
 */
function withoutStash(actor, gone) {
  const all = new Map((actor.items ?? []).map(i => [i._id, i]));
  const moves = [];
  const items = [];
  for (const item of actor.items ?? []) {
    if (gone.has(item._id)) continue;
    const bag = get(item, "system.container");
    if (!bag || !gone.has(bag)) {
      items.push(item);
      continue;
    }
    const seen = new Set();
    let to = bag;
    while (to && gone.has(to) && !seen.has(to)) {
      seen.add(to);
      to = get(all.get(to), "system.container") ?? null;
    }
    if (to && gone.has(to)) to = null;
    items.push({ ...item, system: { ...item.system, container: to } });
    moves.push({ rule: stashGivenAway.id, op: "updateItem", item: item.name, itemId: item._id, data: { "system.container": to },
      summary: `${item.name}: moved out of the removed ${gone.get(bag)?.name || "bag"}` });
  }
  return { view: { ...actor, items }, moves };
}

/** The markers the stash says to drop; `quiet`: housekeeping, not worth a chat line of its own. */
const markerClears = actor => (actor.stash?.clear ?? []).map(({ marker, why }) => ({
  rule: stashGivenAway.id, op: "clearMarker", item: null, marker, quiet: true,
  summary: `party stash marker ${marker} dropped (${why === "back" ? "the item is back" : "no longer on D&D Beyond"})`,
}));

/* -------------------------------------------------------------------------------------------- */
/*  The rule table and the planner                                                                */
/* -------------------------------------------------------------------------------------------- */

/** Every rule, in the order it runs. A new rule is a row here plus a table in test/ddb-core.test.mjs. */
export const RULES = Object.freeze([stashGivenAway, apparelAsEquipment, freeCastInnate, castSelfUses, staleCastCache, transmutersStone,
  reactionExpiry, largeFormSize, activityEffectLevels, upcastTargetCounts]);

/**
 * Plan the corrections for one snapshot. Pure: never mutates its inputs.
 * @param {object} actor    the snapshot (header)
 * @param {object} lookups  resolved spells and the PHB index (header)
 * @param {{rules?: object[]}} [opts]
 * @returns {{ actor: {id, name}, importId: string|null, changes: object[], notes: object[], frozen: string[] }}
 */
export function planCorrections(actor, lookups = {}, { rules = RULES } = {}) {
  const changes = [];
  const notes = [];
  const frozen = [];
  const run = (rule, view, item) => {
    if (!rule.match(view, item)) return;
    const out = rule.plan(view, item, lookups);
    for (const c of out.changes ?? []) changes.push({ rule: rule.id, item: c.itemId ? item.name : null, ...c });
    for (const n of out.notes ?? []) notes.push({ rule: rule.id, ...n });
  };
  // the stash's removals first: an item about to be deleted gets no other correction, and is no
  // evidence for one (the stone's darkvision and CON-save checks)
  const stash = rules.includes(stashGivenAway);
  const gone = stash ? stashRemovals(actor) : new Map();
  for (const item of actor.items ?? []) if (gone.has(item._id)) run(stashGivenAway, actor, item);
  const { view, moves } = gone.size ? withoutStash(actor, gone) : { view: actor, moves: [] };
  changes.push(...moves);
  if (stash && actor.stash?.error) notes.push({ rule: stashGivenAway.id, item: null, note: `the party stash did not answer: ${actor.stash.error}` });
  for (const item of view.items ?? []) {
    if (isFrozen(item)) {
      frozen.push(item.name);
      continue;
    }
    for (const rule of rules) run(rule, view, item);
  }
  if (stash) changes.push(...markerClears(actor));
  return { actor: { id: actor.id, name: actor.name }, importId: actor.importId ?? null, changes, notes, frozen };
}

/**
 * Whether the GM-ready sweep should correct this actor: a DDB actor never corrected, or corrected
 * for an earlier import. ddb-importer stores no sync timestamp; it gives every import a fresh
 * `flags.ddbimporter.importId` (`foundry.utils.randomID()` in DDBCharacterImporter), so a stamp
 * whose importId differs from the actor's marks a sync since the last correction. A stamp written by
 * another module version is due too (1.2.1): a release that adds or changes a rule re-applies once to
 * every DDB character at the next GM login (the rules are idempotent; a stamp with no version is left
 * to the importId test).
 * @param {object} actor  the snapshot
 * @param {{version?: string}} [opts]  the running module version (default VERSION)
 */
export function needsCorrection(actor, { version = VERSION } = {}) {
  if (!actor?.ddb) return false;
  const stamp = actor.stamp;
  if (!stamp || typeof stamp !== "object") return true;
  if (typeof stamp.version === "string" && version && stamp.version !== version) return true;
  return (stamp.importId ?? null) !== (actor.importId ?? null);
}

/** The stamp written on the actor after a clean run. */
export function stampFor(actor, { at, version, changes }) {
  return { importId: actor.importId ?? null, at, version, changes };
}

/** The flag path of the stamp, for an update. */
export const STAMP_PATH = `flags.${MODULE}.${STAMP_KEY}`;

/** The one summary line of a run that changed something: `<name>: n change(s) — a; b; c`. */
export function summaryLine(name, changes, errors = []) {
  const head = `DDB corrections — ${name}: ${changes.length} change(s)`;
  const body = changes.map(c => c.summary).join("; ");
  const tail = errors.length ? ` — ${errors.length} error(s), see the console` : "";
  return `${head}${body ? ` — ${body}` : ""}${tail}`;
}
