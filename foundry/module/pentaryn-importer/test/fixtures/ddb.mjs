/**
 * Synthetic D&D Beyond characters for the DDB-corrections tests, shaped like the ddb-importer 7.5.8
 * transfers read from the live pentaryn world on 2026-10-19 (read-only): consumable-trinket apparel,
 * feat 1/day spells with method "atwill" and uses.max "1", a wand whose Cast activity points at a DDB
 * spell that spends its own uses, a homebrew item with no PHB spell, the Transmuter's Stone feat with
 * its benefit baked into base data; and (2026-11-07, feedback HdWHWk / rj3l7f) a Goliath Eldritch Knight
 * whose one-round reaction effects (Shield, Precision Attack) expire on core's plain `turnStart` and whose
 * Large Form effect changes no size. Names are generic; no live ids.
 *
 * `snapshot()` is the plain shape ddb-core.mjs plans on; `liveActor()` wraps one in the few Document
 * behaviours ddb-adapter.mjs touches, recording every write in `writes`.
 */

const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

export const DDB_MM = "Compendium.world.ddb-spells.Item.ddbMagicMissil24";
export const DDB_DM = "Compendium.world.ddb-spells.Item.ddbDetectMagic24";
export const DDB_HB = "Compendium.world.ddb-spells.Item.ddbMenaciProvo14";
export const PHB_INDEX = [
  { _id: "phbsplMagicMissi", name: "Magic Missile" },
  { _id: "phbsplDetectMagi", name: "Detect Magic" },
  { _id: "phbsplFalseLifex", name: "False Life" },
];

/** A DDB spell copy whose damage activity spends the spell's own (absent) uses with the slot off. */
const selfSpender = (name, level) => ({
  name,
  system: {
    level, uses: { max: "" },
    activities: { dmg: { _id: "dmg", type: "damage", consumption: { spellSlot: false, targets: [{ type: "itemUses", target: "", value: "1" }] } } },
  },
});

export const SPELLS = {
  [DDB_MM]: selfSpender("Magic Missile", 1),
  [DDB_DM]: selfSpender("Detect Magic (2024)", 1),
  [DDB_HB]: selfSpender("Menacing Provocation", 1),
};

const item = (_id, name, type, system, flags = {}, effects = [], source = null) => ({ _id, name, type, system, flags, source, effects });
const cast = (id, uuid) => ({ [id]: { _id: id, type: "cast", spell: { uuid, level: null }, consumption: { spellSlot: false, targets: [] } } });
/** A utility activity that applies the listed effects (`activation` as ddb-importer writes it). */
const utility = (id, name, activation, effectIds, extra = {}) => ({ [id]: { _id: id, type: "utility", name,
  activation: { type: activation, value: null, override: false }, effects: effectIds.map(_id => ({ _id, level: {}, uuid: null })),
  duration: { units: "inst", override: false, concentration: false, expiry: null }, uses: { spent: 0, recovery: [], max: "" }, ...extra } });
/** An applied effect as ddb-importer 7.5.8 writes it (core 14: `system.changes`, duration `{ value, units, expiry }`). */
const effect = (_id, name, duration, changes, extra = {}) => ({ _id, name, disabled: false, transfer: false, duration: { expired: false, ...duration },
  changes: changes.map(c => ({ priority: 20, phase: "initial", conditions: "{}", replacement: "", ...c })), flags: {}, ...extra });
export const ONE_ROUND = { value: 6, units: "seconds", expiry: "turnStart" };

/** The wizard: apparel, notes, free casts, a wand, a lens, the stone. */
export function wizard({ importId = "imp1", stamp = null } = {}) {
  return {
    id: "actorWizard00001", name: "Test Wizard", ddb: true, importId, stamp,
    system: { attributes: { senses: { ranges: { darkvision: 60 } } }, abilities: { con: { proficient: 1 } } },
    items: [
      item("robe", "Robe", "consumable", { type: { value: "trinket" }, quantity: 1, weight: { value: 4 }, equipped: false, uses: { max: 1 } }),
      item("witch", "Witch Robes", "consumable", { type: { value: "trinket" }, quantity: 1, equipped: true, description: { value: "<p>black</p>" } }),
      item("notes", "Field Notes", "consumable", { type: { value: "trinket" }, quantity: 1 }),
      item("orcrobe", "Orc Sized Robes", "consumable", { type: { value: "" }, quantity: 1 }),
      item("oil", "Oil", "consumable", { type: { value: "trinket" }, quantity: 3, container: "bp" }),
      item("scroll", "Scroll of Sleep", "consumable", { type: { value: "scroll" }, container: "bp" }),
      item("potion", "Potion of Cloak Shadows", "consumable", { type: { value: "potion" } }),
      item("clothes", "Traveler's Clothes", "equipment", { type: { value: "clothing" } }),
      item("bp", "Backpack", "container", {}),
      item("race", "Human", "race", { senses: { ranges: {} } }),
      item("fl1", "False Life", "spell", { level: 1, method: "atwill", sourceItem: "feat:shadow-touched", uses: { max: "1", recovery: [{ period: "lr" }] } }),
      item("fl2", "False Life", "spell", { level: 1, method: "spell", sourceItem: "feat:shadow-touched", uses: { max: "" } }),
      item("inv", "Invisibility", "spell", { level: 2, method: "atwill", sourceItem: "feat:shadow-touched", uses: { max: "1", recovery: [{ period: "lr" }] } }),
      item("swa", "Speak with Animals", "spell", { level: 1, method: "atwill", sourceItem: "feat:magic-initiate-druid", uses: { max: "1", recovery: [{ period: "lr" }] } }),
      item("hand", "Mage Hand", "spell", { level: 0, method: "atwill", sourceItem: "class:wizard", uses: { max: "" } }),
      item("wand", "Wand of Magic Missiles", "equipment", { activities: cast("castMaMi", DDB_MM), uses: { max: "7" } }),
      item("lens", "Prism-Silt Lens", "equipment", { activities: cast("castDeMa", DDB_DM), uses: { max: "3" } }),
      item("alt", "Wondrous Alteration", "feat", { activities: { castAlt: { _id: "castAlt", type: "cast", spell: { uuid: null } } } }),
      item("stone", "Transmuter's Stone", "feat", { identifier: "transmuters-stone" }),
      // dnd5e's cached copy of the lens's DDB Detect Magic (flags.dnd5e.cachedFor): stale once repointed
      item("dmCache", "Detect Magic", "spell", { level: 1, method: "spell", uses: { max: "" } },
        { dnd5e: { cachedFor: ".Item.lens.Activity.castDeMa" } }, [], DDB_DM),
    ],
  };
}

/** The fighter: an orc (species darkvision), a homebrew axe with a self-spending Cast, gear. */
export function fighter({ importId = "imp2", stamp = null, frozenAxe = false } = {}) {
  return {
    id: "actorFighter0001", name: "Test Fighter", ddb: true, importId, stamp,
    system: { attributes: { senses: { ranges: { darkvision: 120 } } }, abilities: { con: { proficient: 1 } } },
    items: [
      item("race", "Orc", "race", { senses: { ranges: { darkvision: 120 } } }),
      item("rope", "Rope", "consumable", { type: { value: "trinket" } }),
      item("axe", "Axe of Resonant Provocation", "weapon", { activities: cast("castMePr", DDB_HB) },
        frozenAxe ? { ddbimporter: { ignoreItemImport: true } } : {}),
    ],
  };
}

/**
 * The knight: a Goliath Eldritch Knight (Battle Master dip), as the 2026-11-06 live read describes the
 * shapes: Shield's barrier and the Precision Attack bonus last 6 s with core's plain `turnStart`; Large Form
 * changes speed and Strength checks but not size; Stone's Endurance is a reaction with no effect; Feather
 * Fall a reaction whose effect lasts a minute (never touched).
 */
export function knight({ importId = "imp3", stamp = null } = {}) {
  return {
    id: "actorKnight00001", name: "Test Knight", ddb: true, importId, stamp,
    system: { attributes: { senses: { ranges: { darkvision: 0 } } }, abilities: { con: { proficient: 1 } } },
    items: [
      item("race", "Goliath", "race", { senses: { ranges: {} } }),
      item("shield", "Shield", "spell", { level: 1, method: "spell", activities: utility("utilShield", "", "reaction", ["barrier"]) }, {}, [
        effect("barrier", "Imperceptible Barrier", ONE_ROUND, [{ key: "system.attributes.ac.bonus", value: "+5", type: "add" }]),
      ]),
      item("precise", "Maneuver: Precision Attack", "feat", { identifier: "maneuver-options-precision-attack",
        activities: utility("utilPrecise", "Precision Attack", "reaction", ["precision"]) }, {}, [
        effect("precision", "Precision Attack Bonus", ONE_ROUND, [
          { key: "system.rolls.attack.mwak.bonus", value: "@scale.battle-master.combat-superiority-die", type: "add" },
          { key: "system.rolls.attack.rwak.bonus", value: "@scale.battle-master.combat-superiority-die", type: "add" },
        ]),
      ]),
      item("large", "Large Form", "feat", { identifier: "large-form",
        activities: utility("utilLarge", "Enlarge", "bonus", ["grow"], { duration: { units: "minute", value: "10", concentration: false, override: false, expiry: null } }) }, {}, [
        effect("grow", "Large Form", { value: 600, units: "seconds", expiry: "turnStart" }, [
          { key: "system.attributes.movement.walk", value: 10, type: "add", priority: null },
          { key: "system.abilities.str.check.roll.mode", value: 1, type: "add", priority: null },
        ]),
      ]),
      item("endure", "Stone's Endurance", "feat", { identifier: "stones-endurance", activities: utility("utilEndure", "", "reaction", []) }),
      item("feather", "Feather Fall", "spell", { level: 1, method: "spell", activities: utility("utilFeather", "", "reaction", ["float"]) }, {}, [
        effect("float", "Feather Fall", { value: 60, units: "seconds", expiry: "turnStart" }, [{ key: "system.attributes.movement.fly", value: 60, type: "override" }]),
      ]),
    ],
  };
}

export const lookups = () => ({ spells: clone(SPELLS), phbSpells: clone(PHB_INDEX) });

/* -------------------------------------------------------------------------------------------- */
/*  Live-ish documents for the adapter and the feature                                            */
/* -------------------------------------------------------------------------------------------- */

class Coll extends Map {
  get contents() { return [...this.values()]; }
  [Symbol.iterator]() { return this.values(); }
  filter(fn) { return this.contents.filter(fn); }
  find(fn) { return this.contents.find(fn); }
}

const setPath = (obj, path, value) => {
  const parts = path.split(".");
  let node = obj;
  for (const p of parts.slice(0, -1)) node = (node[p] ??= {});
  node[parts.at(-1)] = value;
};

/** The `system` a type change replaces: a ForcedReplacement operator's value, or the old `==system` key. */
const replaced = changes => {
  const FR = globalThis.foundry?.data?.operators?.ForcedReplacement;
  if (FR && changes.system instanceof FR) return changes.system.value;
  return changes["==system"];
};

/** A `_del` update: the key at the path goes. */
function unsetPath(obj, path) {
  const keys = path.split(".");
  const last = keys.pop();
  delete keys.reduce((o, k) => o?.[k], obj)?.[last];
}

/**
 * A Document-like actor from a snapshot. `writes` records every write; `failRetype` makes the
 * type change throw (the recreate fallback then runs); `owners` are the user ids that own it
 * (`testUserPermission`, a GM always does).
 */
export function liveActor(snap, { isOwner = true, failRetype = false, writes = [], owners = [] } = {}) {
  const actor = {
    documentName: "Actor", id: snap.id, name: snap.name, uuid: `Actor.${snap.id}`, isOwner, writes,
    testUserPermission: (user, level) => level === "OWNER" && (user?.isGM === true || owners.includes(user?.id)),
    flags: { ...(snap.ddb ? { ddbimporter: { importId: snap.importId } } : {}),
      ...(snap.stamp ? { "pentaryn-importer": { ddbCorrections: clone(snap.stamp) } } : {}) },
    items: new Coll(),
  };
  actor._source = { system: clone(snap.system), flags: actor.flags };
  /** An effect Document-like: `_source` as core 14 stores it (`system.changes`; a snapshot's `changes` lands there). */
  const mkEffect = d => ({ id: d._id, name: d.name, disabled: d.disabled, transfer: d.transfer ?? false,
    _source: { flags: clone(d.flags ?? {}), transfer: d.transfer ?? false, duration: clone(d.duration ?? {}),
      system: { ...clone(d.system ?? {}), changes: clone(d.system?.changes ?? d.changes ?? []) } } });
  const mkItem = data => {
    const it = {
      id: data._id, name: data.name, type: data.type, effects: new Coll(),
      get system() { return this._source.system; },
      _source: { system: clone(data.system), flags: clone(data.flags ?? {}), _stats: { compendiumSource: data.source ?? null } },
      get flags() { return this._source.flags; },
      toObject() { return clone({ _id: this.id, name: this.name, type: this.type, system: this._source.system, flags: this._source.flags }); },
      async update(changes) {
        const system = replaced(changes);
        if (failRetype && changes.type) throw new Error("type change refused");
        writes.push(["item.update", this.id, clone({ ...changes, ...(system ? { system } : {}) }), Object.keys(changes)]);
        if (changes.type) this.type = changes.type;
        if (system) this._source.system = clone(system);
      },
      async createEmbeddedDocuments(kind, docs, opts) {
        writes.push(["effects.create", this.id, docs.map(d => [d._id, d.name, d.disabled]), clone(opts)]);
        for (const d of docs) {
          if (this.effects.has(d._id)) throw new Error(`ActiveEffect ${d._id} already exists`);
          this.effects.set(d._id, mkEffect(d));
        }
      },
      async updateEmbeddedDocuments(kind, updates) {
        writes.push(["effects.update", this.id, clone(updates)]);
        for (const u of updates) {
          const e = this.effects.get(u._id);
          if (!e) throw new Error(`ActiveEffect "${u._id}" does not exist!`);
          for (const [k, v] of Object.entries(u)) if (k !== "_id") setPath(e._source, k, clone(v));
        }
      },
    };
    for (const e of data.effects ?? []) it.effects.set(e._id, mkEffect(e));
    return it;
  };
  for (const data of snap.items) actor.items.set(data._id, mkItem(data));
  Object.assign(actor, {
    async updateEmbeddedDocuments(kind, updates) {
      writes.push(["items.update", clone(updates)]);
      for (const u of updates) {
        const it = actor.items.get(u._id);
        for (const [k, v] of Object.entries(u)) if (k !== "_id") setPath(it._source, k, v);
      }
      // dnd5e 6.0.6's onUpdateActivities: a Cast activity whose spell changed loses its cached copy
      const gone = [];
      for (const u of updates) {
        for (const k of Object.keys(u)) {
          const m = /^system\.activities\.([^.]+)\.spell\.uuid$/.exec(k);
          if (!m) continue;
          for (const it of actor.items.values()) {
            if (it._source.flags?.dnd5e?.cachedFor === `.Item.${u._id}.Activity.${m[1]}`) gone.push(it.id);
          }
        }
      }
      if (gone.length) {
        writes.push(["dnd5e.cache.delete", gone]);
        for (const id of gone) actor.items.delete(id);
      }
    },
    async deleteEmbeddedDocuments(kind, ids, opts) {
      writes.push(opts ? ["items.delete", ids, clone(opts)] : ["items.delete", ids]);
      const missing = ids.find(id => !actor.items.has(id));
      if (missing) throw new Error(`Item "${missing}" does not exist!`);
      for (const id of ids) actor.items.delete(id);
    },
    async createEmbeddedDocuments(kind, docs, opts) {
      writes.push(["items.create", docs.map(d => [d._id, d.type]), clone(opts)]);
      for (const d of docs) actor.items.set(d._id, mkItem({ ...d, effects: [] }));
    },
    async update(changes) {
      writes.push(["actor.update", clone(changes)]);
      for (const [k, v] of Object.entries(changes)) {
        if (globalThis._del && v === globalThis._del) unsetPath(actor, k);
        else if (k.startsWith("flags.")) setPath(actor, k, clone(v));
        else setPath(actor._source, k, v);
      }
    },
  });
  return actor;
}
