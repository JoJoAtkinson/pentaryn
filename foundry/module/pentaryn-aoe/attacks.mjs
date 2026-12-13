/**
 * Part C — "the damage isn't being rolled".
 *
 * Nothing in dnd5e was broken: 5.x and 6.x post the attack roll as its own message (type "attack")
 * and leave the Damage button on the usage card above it, so a player who only clicks Attack never rolls
 * damage. With autoDamageOnHit on, the roller's own client rolls damage straight after a hit
 * (or after any attack whose target AC it can't know), exactly as clicking Damage would.
 * A known miss or a natural 1 rolls nothing. The manual Damage button stays. Since 0.7.1 the damage
 * card's targets are only the attack card's targets this roll hit (core.attackHitTargets; an unknown AC
 * counts as hit), not the roller's current targets dnd5e would record, so a missed creature is not in
 * its Apply tray; when the card recorded targets and every one was missed, nothing rolls. Since 0.8.0
 * nothing rolls either when the attack card recorded NO target (core.autoDamageHasTarget): a natural 20
 * at nobody had rolled damage whose Apply tray offered each viewer's selection (often the attacker).
 *
 * J1 (feedback fs7q6K, Psionic Lash): a save activity has the same gap — Use posts the card, and the
 * damage waits for a Damage click. With autoDamageOnSave on, using a save activity that has damage
 * and at least one recorded target rolls its damage at once on the user's own client, threaded under
 * the usage card with the card's targets, exactly as the card's Damage button would. Part B then
 * builds the GM tray from those targets. A save spell that places an area is left alone (its damage
 * is rolled once the area is down), and a use with no target posts nothing extra.
 *
 * D2 (feedback ORGqVN, hKDbzi): with dnd5e's attackRollVisibility at hideAC (players know hit or miss,
 * never the AC) a miss still looked like nothing happening. With hitMissLabels on, dnd5e.renderChatMessage
 * on an attack card adds "— Hit" (blue) or "— Miss" (orange) to its title for one target, "Hit" / "Miss"
 * on each target pill for several, and a rendered "Miss — no damage" line when every target was missed —
 * never a new ChatMessage (every client renders; a posted line would come once per client). The damage
 * card after a hit gets a blue title. Render-only, idempotent on a re-render; nothing while the
 * visibility is "none" (core.attackOutcome).
 *
 * 0.9.0 (feedback uC5Rbf): dnd5e snapshots the roller's targets when the Attack Roll window OPENS
 * (Activity#rollAttack) and never looks again, so untargeting the allies and targeting the dummy while
 * the window was open still attacked the allies. With retargetAttacks on, dnd5e.postAttackRollConfiguration
 * (after the window, before the roll is evaluated, on the roller's client only) puts the targets current
 * at the Roll click on the message about to be created and the single-target AC on the rolls
 * (core.retargetAttack). Nothing is written: Hit/Miss, the auto damage above and pentaryn-reactions
 * then read the corrected card. A config.target the caller set is kept; `config.keepTargets === true`
 * opts a caller out, and a caller that passes its own `message.data.system.targets` must set it. Since
 * 0.9.3 no target at the Roll click (cleared at turn end) keeps dnd5e's snapshot.
 */

import { MODULE, RECENT_MESSAGES, attackHitTargets, attackOutcome, autoDamageHasTarget, retargetAttack, shouldAutoDamage, shouldAutoDamageOnUse } from "./core.mjs";
import { setting, dnd5eAttackVisibility } from "./settings.mjs";
import { activityOf, targetDescriptors } from "./messages-adapter.mjs";
import { makeLog } from "./lib/log.mjs";

let log = makeLog(MODULE);   // the entry's ctx.log once installed

/**
 * 0.9.0 (uC5Rbf): dnd5e.postAttackRollConfiguration — SYNC (a Hooks.call: a literal false would veto
 * the roll) and always returns undefined. Refreshes the not-yet-created attack message's targets and
 * the rolls' target AC from the roller's targets at the Roll click (core.retargetAttack).
 * @param {object[]} rolls   the configured, unevaluated rolls ([] when the window was cancelled)
 * @param {object} config    the roll process config (subject = the activity, target = the single-target AC)
 * @param {object} dialog
 * @param {object} message   the message config (`data.system.targets` = dnd5e's snapshot)
 */
export function onPostAttackRollConfiguration(rolls, config, dialog, message) {
  if (!setting("retargetAttacks") || !rolls?.length) return undefined;
  if (config?.subject?.type !== "attack" || config.keepTargets === true) return undefined;
  const stale = foundry.utils.getProperty(message ?? {}, "data.system.targets");
  // A caller that passes its own message.data.system.targets must set config.keepTargets, or the
  // targets at the Roll click replace them (the hook cannot tell them from dnd5e's snapshot).
  if (!Array.isArray(stale)) return undefined;
  const fresh = targetDescriptors(game.user?.targets ?? []);
  const out = retargetAttack({ stale, fresh, rollTargets: rolls.map(r => r?.options?.target), configTarget: config.target });
  if (!out.changed) return undefined;
  // 0.9.3 (review round 2): every new value first, the writes last, the caller's config first among
  // them — a throw while working it out (or on the config) leaves the message and the rolls as dnd5e made them.
  const plan = rolls.map((roll, i) => (roll?.options ? { roll, next: out.rollTargets[i], die: roll.d20?.options ?? null } : null));
  // Only the snapshot's AC follows the new targets; a config.target the caller set is kept (0.9.2).
  if (out.configTarget !== config.target) config.target = out.configTarget;
  for (const p of plan) {
    if (!p) continue;
    p.roll.options.target = p.next;
    // D20Roll#configureModifiers copied the old AC onto the d20 at construction (its tooltip colours).
    if (p.die) {
      if (Number.isFinite(p.next)) p.die.target = p.next;
      else delete p.die.target;
    }
  }
  foundry.utils.setProperty(message, "data.system.targets", out.targets);
  log.info("retarget", { from: stale.map(t => t?.name ?? t?.token ?? null), to: out.targets.map(t => t?.name ?? t?.token ?? null) });
  return undefined;
}

export async function onPostRollAttack(rolls, { subject } = {}) {
  if (!setting("autoDamageOnHit") || subject?.type !== "attack") return;
  const roll = rolls?.[0];
  if (!roll) return;
  const decision = shouldAutoDamage({
    total: roll.total, target: roll.options?.target, isCritical: roll.isCritical, isFumble: roll.isFumble
  });
  if (!decision || !subject.damage?.parts?.length) return;

  // dnd5e 6: the attack message is the roll's parent (BasicRoll.buildPost sets it); the scan is
  // the fallback for a roll that lost it.
  const attackMsg = (roll.parent?.type === "attack" ? roll.parent : null) ?? game.messages.contents.slice(-10).reverse()
    .find(m => m.type === "attack" && m.system?.activity?.uuid === subject.uuid);
  const attackMode = roll.options?.attackMode ?? attackMsg?.system?.mode ?? undefined;
  const ammoId = roll.options?.ammunition ?? attackMsg?.system?.ammunition;
  const ammunition = ammoId ? subject.actor?.items.get(ammoId) : undefined;
  // Thread the damage roll under the same usage card, as the Damage button would. The live
  // system.origin is the resolved message; the source holds its id.
  const origin = roll.options?.originatingMessage ?? attackMsg?._source?.system?.origin ?? null;
  // 0.7.1 (playtest 2026-11-21): dnd5e records the roller's CURRENT targets on the damage card, so one
  // roll against two targets that hit one listed both in the Apply tray. The card gets only the
  // targets this roll hit (an unknown AC counts as hit); every one missed → no damage at all (with
  // two or more targets dnd5e gives the roll no single AC, so shouldAutoDamage alone rolled).
  // 0.8.0 (Joe 2026-11-21): with NO target recorded nothing rolls either. A natural 20 at nobody had
  // rolled damage and dnd5e's Apply tray then offered whatever each viewer had selected (the attacker,
  // often); with no target the card's own Damage button stays for the player to click.
  const hits = attackHitTargets(attackMsg?.system?.targets, { total: roll.total, isCritical: roll.isCritical, isFumble: roll.isFumble });
  if (!autoDamageHasTarget(hits)) return;
  const system = { ...(origin ? { origin } : {}), targets: hits };
  return subject.rollDamage({ attackMode, ammunition, isCritical: roll.isCritical }, { configure: false }, { data: { system } });
}

/** The targets the usage card recorded (dnd5e 6 `system.targets`; the data form when the card was not created). */
const usageTargets = results => results?.message?.system?.targets ?? results?.message?.data?.system?.targets ?? [];

/**
 * J1: dnd5e.postUseActivity on the using client. Returns nothing (never a veto); refund's own
 * listener (Part F) is the one that may return false for a cancelled area, and an area activity is
 * skipped here anyway.
 */
export async function onPostUseActivity(activity, usageConfig, results) {
  if (!setting("autoDamageOnSave") || !activity) return;
  const targets = usageTargets(results);
  const go = shouldAutoDamageOnUse({
    type: activity.type, damageParts: activity.damage?.parts?.length ?? 0, targets: targets.length,
    template: activity.target?.template?.type ?? null
  });
  if (!go) return;
  // The usage card's id threads the damage under it, as the card's Damage button does (SaveActivity
  // #rollDamage passes the card's targets the same way), so Part B and dnd5e's outcomes agree.
  const origin = results?.message?.id ?? null;
  const message = { data: { system: { ...(origin ? { origin } : {}), targets } } };
  return activity.rollDamage({ event: usageConfig?.event }, { configure: false }, message);
}

/* -------------------------------------------- */
/*  D2: Hit / Miss on the card                  */
/* -------------------------------------------- */

const LABELS = [".pa-hit-label", ".pa-miss-line", ".pa-pill-result"];

/** Does this viewer get to know hit or miss on this card? dnd5e's rule, with "none" meaning nobody. */
function resultVisible(message) {
  if (!setting("hitMissLabels") || dnd5eAttackVisibility() === "none") return false;
  return message?.isContentVisible !== false;
}

/** The card's evaluated targets: dnd5e's own getter, else read back from the rendered pills. */
function evaluatedTargets(message, html) {
  const own = message?.system?.evaluatedTargets;
  if (Array.isArray(own)) return own;
  return [...(html?.querySelectorAll?.("target-pill") ?? [])]
    .filter(p => p.hasAttribute?.("data-hit") || p.hasAttribute?.("data-miss"))
    .map(p => ({ isMiss: p.hasAttribute("data-miss") }));
}

/** The title element of a dnd5e roll card: the header's subtitle, else its title. */
const titleOf = html => html?.querySelector?.(".card-header .subtitle") ?? html?.querySelector?.(".card-header .title") ?? null;

function span(cls, text) {
  const el = document.createElement("span");
  el.className = cls;
  el.textContent = text;
  return el;
}

/** D2 on an attack card. Re-rendering replaces the labels instead of adding a second set. */
function decorateAttack(message, html) {
  for (const sel of LABELS) for (const old of html.querySelectorAll(sel)) old.remove();
  const out = attackOutcome({ targets: evaluatedTargets(message, html), visible: resultVisible(message) });
  if (!out) return null;
  const title = titleOf(html);
  if (out.title && title) {
    const hit = out.title === "hit";
    title.append(span(`pa-hit-label ${hit ? "pa-hit" : "pa-miss"}`, ` ${_loc(hit ? "PENTARYN_AOE.Attack.TitleHit" : "PENTARYN_AOE.Attack.TitleMiss")}`));
  }
  if (out.pills) {
    for (const pill of html.querySelectorAll("target-pill")) {
      const miss = pill.hasAttribute("data-miss");
      if (!miss && !pill.hasAttribute("data-hit")) continue;
      pill.append(span(`pa-pill-result ${miss ? "pa-miss" : "pa-hit"}`, _loc(miss ? "PENTARYN_AOE.Attack.Miss" : "PENTARYN_AOE.Attack.Hit")));
    }
  }
  if (out.missLine) {
    const line = document.createElement("p");
    line.className = "pa-miss-line pa-miss";
    line.textContent = _loc("PENTARYN_AOE.Attack.MissLine");
    (html.querySelector(".message-content") ?? html).append(line);
  }
  return out;
}

/**
 * The attack card a damage card follows: the newest attack card of the same activity posted before it,
 * among the last few messages. null when there is none.
 */
function attackBefore(message) {
  const uuid = message?.system?.activity?.uuid ?? activityOf(message)?.uuid ?? null;
  if (!uuid) return null;
  const at = message.timestamp ?? Infinity;
  const recent = game.messages.contents.slice(-RECENT_MESSAGES);
  for (let i = recent.length - 1; i >= 0; i--) {
    const m = recent[i];
    if (m.id === message.id || m.type !== "attack" || (m.timestamp ?? 0) > at) continue;
    if ((m.system?.activity?.uuid ?? null) === uuid) return m;
  }
  return null;
}

/** D2 on a damage card: a blue title when the attack it follows hit (any target). */
function decorateDamage(message, html) {
  for (const old of html.querySelectorAll(".pa-hit-title")) old.classList.remove("pa-hit-title");
  if (!resultVisible(message)) return null;
  const attack = attackBefore(message);
  if (!attack) return null;
  const out = attackOutcome({ targets: evaluatedTargets(attack, null), visible: resultVisible(attack) });
  const title = titleOf(html);
  if (out?.hit && title) title.classList.add("pa-hit-title");
  return out;
}

/** dnd5e.renderChatMessage: every client, its own render. */
export function onRenderChatMessage(message, html) {
  if (!html?.querySelector) return null;
  if (message?.type === "attack") return decorateAttack(message, html);
  if (message?.type === "damage") return decorateDamage(message, html);
  return null;
}

export function install(reg, ctx) {
  if (ctx?.log) log = ctx.log;
  reg.on("dnd5e.renderChatMessage", reg.guardSwallowAsync("renderChatMessage(hit-miss)", onRenderChatMessage), { guard: false, label: "renderChatMessage(hit-miss)" });
  // Before postRollAttack (golden/hooks.json): the attack card's targets are settled before anything reads them.
  reg.on("dnd5e.postAttackRollConfiguration", reg.guard("postAttackRollConfiguration(retarget)", onPostAttackRollConfiguration), { guard: false, label: "postAttackRollConfiguration(retarget)" });
  reg.on("dnd5e.postRollAttack", reg.guardSwallowAsync("postRollAttack", onPostRollAttack), { guard: false, label: "postRollAttack" });
  reg.on("dnd5e.postUseActivity", reg.guardSwallowAsync("postUseActivity(save)", onPostUseActivity), { guard: false, label: "postUseActivity(save)" });
}

export function uninstall() {}

// Test seam (characterisation checkpoint): tests import this through test/fixtures/seams.mjs only. Not part of the API.
export const _internals = { decorateAttack, decorateDamage, attackBefore, evaluatedTargets, resultVisible };
