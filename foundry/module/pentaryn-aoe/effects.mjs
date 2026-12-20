/**
 * Part D — a spell's effects land on you when you are the one it's for.
 *
 * dnd5e puts an Effects tray at the bottom of a usage card and applies nothing until someone
 * clicks in it. At the 2026-10-08 table a player cast Mage Armor targeting himself and his AC never
 * changed: nothing said the effect was still waiting. This file:
 *
 *  - auto-applies a usage card's one effect to the caster when the card's only target is the caster,
 *    or the activity can only affect its user (Shield), or (setting untargetedSelf) a touch spell for
 *    one willing creature was cast with nothing targeted (Mage Armor, usability Area 6 re-run W1).
 *    Since 0.9.0 (feedback eapRrg, setting autoApplyTargets) a one-effect utility spell (Bless,
 *    Shield of Faith, Longstrider) also goes on every creature the card targeted, up to the spell's
 *    target count at the card's slot, never while a target is hostile to the caster
 *    (core.targetsApplyReason); the GM's write reaches actors
 *    the caster does not own, and dnd5e's dependentOn link removes them when concentration ends.
 *    The same spell's effect from another source is replaced, not stacked (setting noSpellStacking). A card with several effects is a choice
 *    (Guidance's skills) and is left in the tray. The active GM's client does the write, so a
 *    player who can't write still gets it; with no GM online, the casting client does it itself.
 *  - records what was applied on the message (flags.pentaryn-aoe.effectsApplied), and adds a
 *    one-line "Applied to Caven: Mage Armor" note to the card;
 *  - highlights an Effects tray that still has effects nobody has applied, until someone applies
 *    them (dnd5e's own Apply button is noticed and recorded too).
 *
 * Applying IS dnd5e 6's tray: the data comes from EffectApplicationElement#_prepareEffectData on a
 * detached <effect-application> bound to the card (system.origin, dependentOn/scaling/spellLevel,
 * the activity's replacement values and auto-duration, _stats.duplicateSource — or compendiumSource
 * for a dnd5e.effects pack effect). An effect already on the actor from that source is refreshed,
 * not duplicated, so a later press of the tray's own Apply refreshes the same effect.
 */

import { MODULE, aoeFlags, buffPromptReason, selfApplyReason, targetsApplyReason, pendingEffects, sameSpellEffect, strongerSpellVariant, addSignature, levelLadderKey } from "./core.mjs";
import { setting } from "./settings.mjs";
import { claimMessage } from "./lib/election.mjs";
import { makeLog } from "./lib/log.mjs";
import { FEATURE_ROWS } from "./api-manifest.mjs";
import { cardEffects, messageFrom, recordedTarget, spellOf, hasSpeakerToken } from "./messages-adapter.mjs";

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/** Cards older than this are settled: last session's log never lights up. */
const HIGHLIGHT_MAX_AGE = 60 * 60 * 1000;
/** Let dnd5e's own apply loop finish before the flag write re-renders the card. */
const MARK_DELAY = 1200;
/** How long a fresh self-cast card waits for the auto-apply before it may light up. */
const AUTO_GRACE = 15 * 1000;

let log = makeLog(MODULE);   // the entry's ctx.log once installed

const inflight = new Set();          // message ids being auto-applied on this client
const localApplied = new Map();      // message id → Set(effect ids) applied from this client

/* -------------------------------------------- */
/*  Reading a usage card                        */
/* -------------------------------------------- */

/**
 * The actors a usage card targeted, each with the name the card shows for it (the recorded token
 * name): dnd5e 6 records { actor, token } uuids (migrated cards only the actor). A target whose
 * actor no longer resolves (deleted, its token gone with no actor) is skipped.
 */
function targetEntries(message) {
  return (message.system?.targets ?? []).map(tg => {
    const { token, actor } = recordedTarget(tg);
    const a = token?.actor ?? (actor ? fromUuidSync(actor, { strict: false }) : null);
    // Never the actor's name: the card line is public and a token name may hide it (0.9.2, review PR 10).
    return { actor: a, name: tg?.name || token?.name || "", disposition: tokenDisposition(token, a), token };
  }).filter(e => e.actor?.effects);
}

/** A token's disposition, else its actor's (a synthetic actor's token, its prototype token), else null. */
function tokenDisposition(token, actor) {
  const d = token?.disposition ?? actor?.token?.disposition ?? actor?.prototypeToken?.disposition;
  return Number.isFinite(d) ? d : null;
}

/**
 * The caster's disposition (0.9.3, review round 2): its token on the targets' scene first — the
 * speaker's token, else a token of the caster on the first target's scene — then FRIENDLY for an
 * actor with a player owner (a PC cast from its sheet with no token on that scene), and only then
 * its prototype token. null when none is known.
 */
function casterDisposition(message, caster, firstTarget = null) {
  const sp = message?.speaker ?? {};
  let token = sp.token ? (game.scenes?.get(sp.scene) ?? canvas?.scene)?.tokens?.get(sp.token) ?? null : null;
  const scene = firstTarget?.parent ?? null;
  if (!token && scene?.tokens) token = scene.tokens.find(t => t.actor === caster || (t.actor?.uuid && t.actor.uuid === caster?.uuid)) ?? null;
  const d = token?.disposition;
  if (Number.isFinite(d)) return d;
  if (caster?.hasPlayerOwner) return 1;   // TOKEN_DISPOSITIONS.FRIENDLY
  return tokenDisposition(null, caster);
}

/** The actors a usage card targeted (targetEntries without the names). */
function targetActors(message) {
  return targetEntries(message).map(e => e.actor);
}

/** Is `applied` (on an actor) a copy of the card effect `effect`? dnd5e 6 links them by source, not origin. */
const copiedFrom = (applied, effect) => applied._stats?.duplicateSource === effect.uuid
  || applied._stats?.compendiumSource === effect.uuid;

function appliedIds(message) {
  const flagged = aoeFlags(message).effectsApplied?.ids ?? [];
  return [...new Set([...flagged, ...(localApplied.get(message.id) ?? [])])];
}

/**
 * Effect ids on the card still waiting. Applied = recorded on the message, or already on every
 * creature the card targeted (covers a GM who applied it some other way).
 */
export async function pendingFor(message, { effects = null } = {}) {
  message = messageFrom(message);
  // A settled card never lights up (pendingEffects says so too); answer before resolving its
  // effects, which on dnd5e 6 is an async fromUuid per card (a pack fetch for dnd5e.effects).
  if (Date.now() - (message?.timestamp ?? 0) > HIGHLIGHT_MAX_AGE) return [];
  effects ??= await cardEffects(message);   // -14: a caller that already has them passes them
  if (!effects.length) return [];
  const applied = new Set(appliedIds(message));
  const targets = targetActors(message);
  if (targets.length) {
    for (const e of effects) {
      if (targets.every(a => a.effects.some(x => copiedFrom(x, e) && !x.disabled))) applied.add(e.id);
    }
  }
  return pendingEffects(effects.map(e => e.id), [...applied],
    { ageMs: Date.now() - (message.timestamp ?? 0), maxAgeMs: HIGHLIGHT_MAX_AGE });
}

/* -------------------------------------------- */
/*  Applying                                    */
/* -------------------------------------------- */

/**
 * One effect onto one actor, exactly as dnd5e's tray does it (refresh, never duplicate): the data
 * comes from the tray's own _prepareEffectData on a detached <effect-application> bound to the card.
 */
async function applyEffect(message, effect, actor) {
  const Tray = customElements.get("effect-application");
  if (!Tray?.prototype?._prepareEffectData) throw new Error("dnd5e <effect-application> is not available");
  const tray = new Tray();
  tray.chatMessage = message;
  const { action, data } = await tray._prepareEffectData(effect, actor);
  if (action === "update") {
    // A refresh with nothing new to write resolves undefined in core; the effect is still on.
    const existing = actor.effects.get(data._id);
    return existing ? ((await existing.update(data)) ?? existing) : null;
  }
  // undefined when a preCreateActiveEffect listener vetoed it (the no-stacking rule's stronger Aid).
  return ActiveEffect.implementation.create(data, { parent: actor });
}

/**
 * The same spell from another source (Shield from a slot, then from a Ring of Spell Storing) is
 * replaced, not stacked (setting noSpellStacking; usability Area 6 re-run W2). dnd5e refreshes only
 * an effect copied from the same source effect, and three paths copy a card's effect onto an actor
 * (this file, pentaryn-combat's self effects, the tray's Apply), so this sits on the creation
 * itself: a new effect copied from a spell's effect removes an enabled one of the same name copied
 * from the same spell. Runs on the creating client only (preCreate).
 */
function onPreCreateEffect(effect) {
  if (!setting("noSpellStacking")) return;
  const actor = effect?.parent;
  if (actor?.documentName !== "Actor" || !effect._stats?.duplicateSource) return;
  const spell = spellOf(effect);
  if (!spell) return;
  // The cheap tests first: only an enabled effect of the same name has its spell looked up (aoe-perf-2).
  const old = sameSpellEffect({ name: effect.name, spell },
    actor.effects.filter(e => e.id !== effect.id && !e.disabled && e.name === effect.name)
      .map(e => ({ id: e.id, name: e.name, disabled: e.disabled, spell: spellOf(e) })));
  if (old) actor.effects.get(old)?.delete().catch(err => log.warn(`replace ${effect.name}`, err));
  // 0.10.0 (Bi4L9A): the same spell at another level (Aid's "Level N" effects have different names)
  // keeps the stronger one. Cheap tests first (aoe-perf-2): only an enabled, differently named copy
  // whose changes add plain numbers to exactly the incoming effect's keys has its spell looked up.
  const ladder = levelLadderKey(effect.name);
  const mine = ladder ? addSignature(changesOf(effect)) : null;
  if (!mine) return;
  const others = actor.effects.filter(e => e.id !== effect.id && !e.disabled && e.name !== effect.name && e._stats?.duplicateSource
    && levelLadderKey(e.name) === ladder && addSignature(changesOf(e))?.keys === mine.keys);
  if (!others.length) return;
  const { replace, refuse } = strongerSpellVariant({ name: effect.name, spell, changes: changesOf(effect) },
    others.map(e => ({ id: e.id, name: e.name, disabled: e.disabled, changes: changesOf(e), spell: spellOf(e) })));
  if (refuse) {
    log.info(`${actor.name}: ${effect.name} not added, a stronger effect of the same spell is on`);
    return false;   // a synchronous veto: the weaker casting changes nothing (PHB, Combining Magical Effects)
  }
  for (const id of replace) actor.effects.get(id)?.delete().catch(err => log.warn(`replace ${effect.name}`, err));
}

/**
 * Does `actor` hold a stronger effect of the card's spell on the same level ladder, so the
 * no-stacking veto refused this one (core.strongerSpellVariant → refuse)?
 */
function keptStronger(message, effect, actor) {
  if (!setting("noSpellStacking")) return false;
  const item = effect?.parent?.documentName === "Item" ? effect.parent : message.getAssociatedItem?.();
  if (item?.type !== "spell") return false;
  const spell = item.system?.identifier || item.name;
  const others = actor.effects.filter(e => !e.disabled && e.name !== effect.name && e._stats?.duplicateSource
    && levelLadderKey(e.name) === levelLadderKey(effect.name));
  if (!others.length) return false;
  return strongerSpellVariant({ name: effect.name, spell, changes: changesOf(effect) },
    others.map(e => ({ id: e.id, name: e.name, disabled: e.disabled, changes: changesOf(e), spell: spellOf(e) }))).refuse;
}

/** An effect's changes: core 14's `system.changes`, else the legacy top-level array. */
const changesOf = e => e?.system?.changes ?? e?.changes ?? [];

/** Record applied effect ids on the message (if this user may), and locally either way. */
async function markApplied(message, ids, extra = {}) {
  const live = game.messages.get(message.id) ?? message;
  const prev = aoeFlags(live).effectsApplied ?? {};
  const all = [...new Set([...(prev.ids ?? []), ...ids])];
  localApplied.set(live.id, new Set([...(localApplied.get(live.id) ?? []), ...ids]));
  if (!live.canUserModify(game.user, "update")) return;
  await live.update({ [`flags.${MODULE}.effectsApplied`]: { ...prev, ...extra, ids: all } });
}

/** Will the caster's client ask "Who gets it?" for this card? Then the caster is not assumed (pick.mjs ticks them). */
function willAsk(message, activity, effectCount) {
  return !!setting("pickBuffTargets") && hasSpeakerToken(message) && buffPromptReason({
    activityType: activity?.type ?? null, affectsType: activity?.target?.affects?.type ?? null,
    rangeUnits: activity?.range?.units ?? null, templateType: activity?.target?.template?.type || null,
    effectCount, identifier: message.getAssociatedItem?.()?.system?.identifier || null
  }) === "prompt";
}

/** Why this card's effects belong on its caster (core.selfApplyReason), or null. */
async function selfReason(message, effects = null) {
  effects ??= await cardEffects(message);
  const caster = message.getAssociatedActor?.();
  if (!caster || !effects.length) return null;
  const activity = message.getAssociatedActivity?.();
  return selfApplyReason({
    casterUuid: caster.uuid,
    targetUuids: (message.system?.targets ?? []).map(targetActorUuid),
    affectsType: activity?.target?.affects?.type ?? null,
    activityType: activity?.type ?? message.system?.activity?.type ?? null,
    effectCount: effects.length,
    rangeUnits: activity?.range?.units ?? null,
    untargeted: !!setting("untargetedSelf") && !willAsk(message, activity, effects.length)
  });
}

/**
 * Who a card's one effect goes on, and why (0.9.0): `{ reason, recipients }`, or null.
 *   - a self reason (selfReason: "self-only", "targeted-self", "untargeted-self") → the caster;
 *   - else "targeted" (core.targetsApplyReason: a one-effect utility activity, not too many
 *     targets for its count plus the upcast levels) → every targeted actor once, the caster too
 *     when targeted, each with the name the card shows for it.
 * `self` / `targets` say which reasons may answer (the autoApplySelf / autoApplyTargets settings).
 * @returns {Promise<{reason: string, recipients: {actor: Actor, name: string}[]}|null>}
 */
async function applyReason(message, effects = null, { self = !!setting("autoApplySelf"), targets = !!setting("autoApplyTargets") } = {}) {
  effects ??= await cardEffects(message);
  const caster = message.getAssociatedActor?.();
  if (!caster || !effects.length) return null;
  const alias = message.speaker?.alias || caster.name;
  if (self) {
    const reason = await selfReason(message, effects);
    if (reason) return { reason, recipients: [{ actor: caster, name: alias }] };
  }
  if (!targets) return null;
  // 0.9.3 (review round 2, perf): only a one-effect utility (0.10.0: or heal) card can be "targeted";
  // answer before building the scaled activity (a clone per render of every fresh card).
  if (effects.length !== 1 || !TARGETED_TYPES.has(message.system?.activity?.type ?? message.getAssociatedActivity?.()?.type)) return null;
  // The scaled activity: an upcast card's own target count (dnd5e re-prepares the formula with the
  // raised @item.level), so the upcast levels are already in it and are not added again.
  const activity = message.getAssociatedActivity?.({ scaled: true });
  // The targets whose actor still resolves (a deleted one gets nothing), each with its disposition.
  const entries = targetEntries(message);
  const reason = targetsApplyReason({
    casterUuid: caster.uuid,
    targetUuids: entries.map(e => e.actor.uuid),
    affectsType: activity?.target?.affects?.type ?? null,
    affectsCount: activity?.target?.affects?.count ?? null,
    activityType: activity?.type ?? message.system?.activity?.type ?? null,
    effectCount: effects.length,
    rangeUnits: activity?.range?.units ?? null,
    casterDisposition: casterDisposition(message, caster, entries.find(e => e.token)?.token ?? null),
    targetDispositions: entries.map(e => e.disposition),
    identifier: message.getAssociatedItem?.()?.system?.identifier ?? null
  });
  if (!reason) return null;
  const seen = new Set();
  const recipients = [];
  for (const { actor, name } of entries) {
    if (!actor.uuid || seen.has(actor.uuid)) continue;
    seen.add(actor.uuid);
    recipients.push({ actor, name: actor.uuid === caster.uuid ? alias : name });
  }
  return recipients.length ? { reason, recipients } : null;
}

/** The activity types whose one-effect card may go on its targets (core.targetsApplyReason answers the rest). */
const TARGETED_TYPES = new Set(["utility", "heal"]);

/** A recorded target's actor uuid (the token's actor when the token still exists, else the stored actor). */
function targetActorUuid(tg) {
  const { token, actor } = recordedTarget(tg);
  return token?.actor?.uuid ?? actor ?? null;
}

/** Is this client the one that writes for a card made by `userId`? */
function isApplier(userId) {
  const gm = game.users.activeGM;
  if (gm) return gm.isSelf;
  return userId === game.user.id;
}

/**
 * Apply a card's one effect to the caster or to its targets when the card is meant for them (Part
 * D: a self-cast card, or since 0.9.0 a one-effect utility spell's targets — Bless). Returns the
 * reason and what was applied, or null. Safe to call twice: a recorded card is skipped.
 *
 * Who writes: the active GM's client (createChatMessage + isApplier), which may create an effect on
 * any actor, so a player's Bless reaches creatures other players own. With no GM online the
 * casting client applies only to the actors it owns; the rest are left to the tray (the effect id
 * is not recorded, so the tray stays lit).
 * @param {ChatMessage|string} message  the card, or its id (an unknown id → null)
 * @param {{force?: boolean}} [opts]  force ignores the settings (manual use from the console)
 */
export async function selfApply(message, { force = false } = {}) {
  message = messageFrom(message);
  const self = force || !!setting("autoApplySelf");
  const targets = force || !!setting("autoApplyTargets");
  if (!message || !(self || targets)) return null;
  if (aoeFlags(message).effectsApplied?.auto || inflight.has(message.id)) return null;
  inflight.add(message.id);
  try {
    const effects = await cardEffects(message);
    if (!effects.length) return null;
    const caster = message.getAssociatedActor?.();
    if (!caster || !(game.user.isGM || caster.isOwner)) return null;
    const why = await applyReason(message, effects, { self, targets });
    if (!why) return null;
    const { reason } = why;
    // No GM online: this (the casting) client writes only what it owns, and never throws for the rest.
    const recipients = game.user.isGM ? why.recipients : why.recipients.filter(r => r.actor.isOwner);
    if (!recipients.length) return null;
    // Two sessions on the GM account are both the applier: one of them applies.
    if (!force && !(await claimMessage(message, "selfApply", { scope: MODULE }))) return null;
    if (!force && aoeFlags(game.messages.get(message.id)).effectsApplied?.auto) return null;
    const reached = new Map();          // effect id → how many recipients it reached
    const landed = [];                  // recipients that got at least one effect
    for (const r of recipients) {
      let any = false;
      for (const effect of effects) {
        try {
          const doc = await applyEffect(message, effect, r.actor);
          // Review (0.10.0): only a returned document landed. A create the no-stacking veto refused
          // (a weaker Aid under a stronger one) returns nothing: that creature already has the
          // stronger effect, so it counts as reached (the tray does not light for it) but is not
          // named on the "Applied to" line. Anything else that returned nothing stays pending.
          if (doc) any = true;
          else if (!keptStronger(message, effect, r.actor)) continue;
          reached.set(effect.id, (reached.get(effect.id) ?? 0) + 1);
        } catch (err) {
          log.warn(`self-apply ${effect.name} → ${r.actor.name}`, err);
        }
      }
      if (any) landed.push(r);
    }
    const done = effects.filter(e => reached.has(e.id));
    if (!done.length) return null;
    // Only an effect that reached EVERY creature the card meant is recorded as applied, so a tray
    // with someone still waiting (not owned with no GM online, or a failed write) stays lit.
    const complete = done.filter(e => reached.get(e.id) === why.recipients.length).map(e => e.id);
    // The card line is public: name each creature as the card does (the token name, which may hide
    // the actor's full name), and an unidentified item by its unidentified name, not by the effect
    // that would give it away ("Flyer" off an unidentified potion).
    const item = message.getAssociatedItem?.();
    const actors = reason === "targeted" ? { actors: landed.map(r => r.actor.uuid) } : {};
    await markApplied(message, complete, {
      auto: true, reason, actor: caster.uuid, ...actors,
      actorName: landed.map(r => r.name || _loc("PENTARYN_AOE.Effects.Someone")).join(", "),
      names: item?.system?.identified === false ? [item.name] : done.map(e => e.name)
    });
    return { reason, actor: caster.uuid, ...actors, effects: done.map(e => e.id) };
  } finally {
    inflight.delete(message.id);
  }
}

/* -------------------------------------------- */
/*  The card                                    */
/* -------------------------------------------- */

function decorate(message, html) {
  if (message?.type !== "usage") return;
  const flag = aoeFlags(message).effectsApplied;

  // "Applied to Caven: Mage Armor" — the visible answer to "did it go on?"
  if (flag?.auto && flag.actorName && !html.querySelector(".pentaryn-aoe-applied")) {
    const p = document.createElement("p");
    p.className = "pentaryn-aoe-applied";
    p.innerHTML = `<i class="fa-solid fa-wand-sparkles" inert></i> ${esc(_loc("PENTARYN_AOE.Effects.AutoApplied", {
      actor: flag.actorName, effects: (flag.names ?? []).join(", ")
    }))}`;
    (html.querySelector(".chat-card") ?? html).append(p);
  }

  const tray = html.querySelector("effect-application");
  if (!tray || tray.dataset.pentarynAoe) return;
  tray.dataset.pentarynAoe = "1";

  const light = async (msg, effects = null) => {
    if (!(await pendingFor(msg, { effects })).length) return;
    tray.classList.add("pentaryn-aoe-unapplied");
    tray.style.setProperty("--pentaryn-aoe-unapplied", JSON.stringify(_loc("PENTARYN_AOE.Effects.Unapplied")));
  };
  const warn = err => log.warn("highlight", err);

  // A fresh card that is about to be auto-applied is not "waiting": skip the flash before the
  // GM's write lands and re-renders it. If that write never lands (the apply failed), look again
  // once the grace is over, so a failed auto-apply still lights up.
  const age = Date.now() - (message.timestamp ?? 0);
  if (setting("highlightUnapplied")) {
    (async () => {
      // -14: one effects fetch per render for a fresh card (selfReason and the highlight shared
      // it); a settled card fetches nothing. The re-check after the grace fetches fresh.
      const effects = age > HIGHLIGHT_MAX_AGE ? null : await cardEffects(message);
      const autoSoon = (setting("autoApplySelf") || setting("autoApplyTargets")) && !flag?.auto && age < AUTO_GRACE
        && !!(await applyReason(message, effects ?? undefined));
      if (!autoSoon) return light(message, effects);
      setTimeout(() => {
        const live = game.messages.get(message.id);
        if (live && tray.isConnected && !aoeFlags(live).effectsApplied?.auto) light(live).catch(warn);
      }, AUTO_GRACE - age + 250);
    })().catch(warn);
  }

  // Notice dnd5e's own Apply so the highlight goes and the card remembers. In dnd5e 6 a click on an
  // effect row only selects it (aria-pressed); the Apply button applies the pressed rows to the
  // recorded-targets selection (or the controlled tokens). Only counts when it had someone to go on.
  // Capture phase: the tray's .collapsible header handler calls stopImmediatePropagation.
  tray.addEventListener("click", ev => {
    const button = ev.target?.closest?.(".apply-button");
    if (!button || !tray.contains(button)) return;
    const ids = [...tray.querySelectorAll(".effect[data-uuid]")]
      .filter(li => li.querySelector('button[aria-pressed="true"]')).map(li => li.dataset.id).filter(Boolean);
    if (!ids.length || !applyTargets(tray).length) return;
    localApplied.set(message.id, new Set([...(localApplied.get(message.id) ?? []), ...ids]));
    pendingFor(message).then(p => { if (!p.length) tray.classList.remove("pentaryn-aoe-unapplied"); }).catch(warn);
    setTimeout(() => markApplied(message, ids).catch(err => log.warn("mark applied", err)), MARK_DELAY);
  }, true);
}

/**
 * Who the tray's Apply will act on, as dnd5e 6 decides it (EffectApplicationElement#getTargets):
 * the tray's own or the card's <recorded-targets> selection, else the controlled tokens.
 */
function applyTargets(tray) {
  const recorded = tray.targetList ?? tray.closest("[data-message-id]")?.querySelector("recorded-targets");
  if (recorded) return [...(recorded.targets ?? [])];
  return canvas.tokens?.controlled?.filter(tk => tk.actor) ?? [];
}

/* -------------------------------------------- */
/*  Hook wiring                                 */
/* -------------------------------------------- */

export function install(reg, ctx) {
  log = ctx.log;
  reg.on("createChatMessage", reg.guardSwallowAsync("createChatMessage(selfApply)", async (message, options, userId) => {
    if (!(setting("autoApplySelf") || setting("autoApplyTargets")) || !isApplier(userId)) return;
    await selfApply(message);
  }), { guard: false, label: "createChatMessage(selfApply)" });
  // 0.10.0 (I2i1Ba): "Who gets it?" (pick.mjs) fills the card's targets after it was created, so the
  // createChatMessage pass above found nobody. The update that carries flags.pentaryn-aoe.picked runs
  // the same apply, on the same client (the active GM's, else the picker's own).
  reg.on("updateChatMessage", reg.guardSwallowAsync("updateChatMessage(picked)", async (message, changes, options, userId) => {
    if (!foundry.utils.hasProperty(changes ?? {}, `flags.${MODULE}.picked`)) return;
    if (!(setting("autoApplySelf") || setting("autoApplyTargets")) || !isApplier(userId)) return;
    await selfApply(message);
  }), { guard: false, label: "updateChatMessage(picked)" });
  reg.on("dnd5e.renderChatMessage", reg.guardSwallowAsync("renderChatMessage(effects)", decorate), { guard: false, label: "renderChatMessage(effects)" });
  reg.on("preCreateActiveEffect", reg.guardSwallowAsync("preCreateActiveEffect(noStacking)", onPreCreateEffect), { guard: false, label: "preCreateActiveEffect(noStacking)" });

  return { rows: FEATURE_ROWS.effects, impl: { selfApply, pendingFor } };
}

export function uninstall() {}

// Test seam (characterisation checkpoint): tests import this through test/fixtures/seams.mjs only,
// so the blueprint refactor edits that shim, not the frozen tests. Not part of the API.
export const _internals = { targetActors, targetEntries, targetActorUuid, appliedIds, applyEffect, onPreCreateEffect, markApplied, selfReason, applyReason, isApplier, decorate, applyTargets, inflight, localApplied };
