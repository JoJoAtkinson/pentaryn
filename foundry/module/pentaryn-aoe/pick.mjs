/**
 * Part D2 (0.10.0, feedback I2i1Ba, RZN3MH, Bi4L9A) — "Who gets it?": a buff cast at nobody asks.
 *
 * Bless cast with nothing targeted spent the slot, put "Concentrating: Bless" on the caster and
 * nothing on anyone: the card had no targets for Part D's auto-apply (effects.mjs) and a player has
 * no tray rights over other players' characters. Plan: context/plans/aoe-buff-picker-2026-12.md.
 *
 *  - On the caster's client (`dnd5e.postUseActivity` fires only there), a cast that
 *    core.buffPromptReason calls a buff (a one-effect `utility` or `heal` card for other creatures, not
 *    Self range, no area, not an excluded spell) with NOTHING targeted opens a picker: the creatures
 *    on the caster's scene on the caster's side (its token's disposition; the caster's own token is
 *    always listed), by token name, up to the scaled activity's target count (blank = no limit).
 *  - OK: the picked tokens become the user's targets (when the caster's scene is the one on screen)
 *    and the usage card's `system.targets`, with `flags.pentaryn-aoe.picked` in the same update. That
 *    update re-runs Part D's auto-apply on the applier's client (effects.mjs, updateChatMessage), so
 *    the GM writes the effect onto creatures the player does not own.
 *  - A `heal` activity (Aid) rolls its healing as dnd5e's own subsequent action right after the hook,
 *    with the targets of that moment: none. While the picker is open that roll is held
 *    (`subsequentActions` false, read by dnd5e as soon as the listeners return) and made here once
 *    the picker closes, exactly as the card's Healing button does it, with the picked targets.
 *  - Skip or close: nothing is written and today's behaviour follows (the held heal still rolls).
 *  - An untargeted touch spell for one willing creature (Mage Armor) keeps the untargetedSelf rule:
 *    no prompt, it goes on the caster.
 * Setting pickBuffTargets (world, default on, read live).
 */

import { MODULE, buffPromptReason, defaultsToCaster, pickLimit } from "./core.mjs";
import { hasSpeakerToken } from "./messages-adapter.mjs";
import { setting } from "./settings.mjs";
import { targetDescriptors } from "./messages-adapter.mjs";
import { makeLog } from "./lib/log.mjs";

let log = makeLog(MODULE);   // the entry's ctx.log once installed
let exposed = {};            // careful.mjs's creatureChoices / ownToken, through ctx.exposed
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/** TOKEN_DISPOSITIONS FRIENDLY (core constant). */
const FRIENDLY = 1;

/** -8: a silent stop, traced only while CONFIG.debug["pentaryn-aoe"] is on. */
function why(id, outcome) {
  log.trace("pick", { id: id ?? null, outcome });
  log.debug(`pick: ${outcome}`, id ?? "");
}

/** The caster's side: its token's disposition, else FRIENDLY for a player-owned actor, else its prototype's. */
function casterSide(own, actor) {
  const d = own?.disposition;
  if (Number.isFinite(d)) return d;
  if (actor?.hasPlayerOwner) return FRIENDLY;
  const p = actor?.prototypeToken?.disposition;
  return Number.isFinite(p) ? p : FRIENDLY;
}

/** The usage card dnd5e just created (a ChatMessage document; a `create: false` use has none). */
function usageCard(results) {
  const m = results?.message;
  return m?.id && typeof m.update === "function" && m.type === "usage" ? m : null;
}

/**
 * Should this use ask? The card's recorded targets and the user's current ones must both be empty.
 * @returns {boolean}
 */
function wants(activity, message) {
  const item = activity?.item;
  return buffPromptReason({
    activityType: activity?.type ?? null,
    affectsType: activity?.target?.affects?.type ?? null,
    rangeUnits: activity?.range?.units ?? null,
    templateType: activity?.target?.template?.type || null,
    effectCount: message.system?.effects?.length ?? 0,
    identifier: item?.system?.identifier || null,
    targetCount: (message.system?.targets?.length ?? 0) + (game.user?.targets?.size ?? 0),
  }) === "prompt"
    // A touch spell with no caster token to list is left to untargetedSelf (effects.mjs agrees).
    && (!(setting("untargetedSelf") && defaultsToCaster({ affectsType: activity?.target?.affects?.type, rangeUnits: activity?.range?.units }))
      || hasSpeakerToken(message));
}

/**
 * The picker: one box per creature (token name), none ticked, at most `max` (null: no limit).
 * @returns {Promise<string[]>} the chosen token ids; [] when skipped or closed
 */
async function pick(tokens, max, spell, ticked = null) {
  const boxes = tokens.map(tk => `<label class="pa-buff-pick"><input type="checkbox" name="buff" value="${esc(tk.id)}"${tk.id === ticked ? " checked" : ""}> ${esc(tk.name)}</label>`).join("");
  const read = form => {
    const ids = [...form.querySelectorAll('input[name="buff"]:checked')].map(i => i.value);
    return max ? ids.slice(0, max) : ids;
  };
  const hint = max ? _loc("PENTARYN_AOE.Pick.Hint", { spell, n: max }) : _loc("PENTARYN_AOE.Pick.HintNoLimit", { spell });
  const out = await foundry.applications.api.DialogV2.wait({
    window: { title: _loc("PENTARYN_AOE.Pick.Title"), icon: "fa-solid fa-hand-sparkles" },
    content: `<p>${esc(hint)}</p><div class="pa-buff-picks">${boxes}</div>`,
    buttons: [
      { action: "ok", label: _loc("PENTARYN_AOE.Pick.Ok"), icon: "fa-solid fa-hand-sparkles", default: true,
        callback: (event, button) => read(button.form) },
      { action: "skip", label: _loc("PENTARYN_AOE.Pick.Skip"), icon: "fa-solid fa-forward" },
    ],
    // No more than max boxes can be ticked: the others grey out at the limit.
    render: (event, dialog) => {
      if (!max) return;
      const inputs = [...(dialog?.element?.querySelectorAll?.('input[name="buff"]') ?? [])];
      const limit = () => {
        const n = inputs.filter(b => b.checked).length;
        for (const b of inputs) b.disabled = !b.checked && n >= max;
      };
      for (const b of inputs) b.addEventListener("change", limit);
      limit();
    },
    rejectClose: false,
  });
  return Array.isArray(out) ? out : [];
}

/**
 * After the use, on the caster's client: ask, write the picked targets, then roll a held heal.
 * @param {object} activity  the used (scaled) activity
 * @param {ChatMessage} message  its usage card
 * @param {{hold?: boolean, event?: Event|null}} [opts]  hold: dnd5e's heal roll was held for us
 */
async function ask(activity, message, { hold = false, event = null } = {}) {
  let targets = null;   // dnd5e target descriptors of the pick (never documents: rollHeld sends them)
  try {
    const actor = activity.actor ?? activity.item?.actor;
    const own = exposed.ownToken?.(actor) ?? null;
    const scene = own?.parent ?? canvas?.scene ?? null;
    const side = casterSide(own, actor);
    const tokens = (exposed.creatureChoices?.(scene) ?? [])
      .filter(tk => tk === own || (own && tk.id === own.id) || tk.disposition === side);
    let picked = [];
    if (!tokens.length) { why(message.id, "nobody on the caster's side to choose"); }
    else {
      const self = setting("untargetedSelf") && defaultsToCaster({ affectsType: activity.target?.affects?.type, rangeUnits: activity.range?.units });
      const ids = await pick(tokens, pickLimit(activity.target?.affects?.count), activity.item?.name ?? "", self ? own?.id ?? null : null);
      if (!ids.length) why(message.id, "skipped");
      else picked = tokens.filter(tk => ids.includes(tk.id));
    }
    if (picked.length) {
      targets = targetDescriptors(picked);
      // The user's own targets first (only the canvas scene's tokens can be targeted), without Part
      // I's late targets following this retarget onto an older untargeted card (apply.mjs).
      if (scene && scene === canvas?.scene && typeof canvas.tokens?.setTargets === "function") {
        const retarget = () => canvas.tokens.setTargets(picked.map(tk => tk.id), { mode: "replace" });
        if (exposed.quietTargets) exposed.quietTargets(retarget);
        else retarget();
      }
      await message.update({
        "system.targets": targets,
        [`flags.${MODULE}.picked`]: { at: Date.now(), by: game.user.id, tokens: picked.map(tk => tk.id) },
      });
    }
  } finally {
    if (hold) await rollHeld(activity, message, targets, event);
  }
}

/**
 * The heal dnd5e would have rolled as the use's subsequent action, rolled now, from the card's
 * scaled activity as its Healing button does it (origin: the usage card), with the picked targets
 * when there are any (else dnd5e reads the user's targets, as it would have).
 */
async function rollHeld(activity, message, targets, event) {
  const live = game.messages?.get?.(message.id) ?? message;
  const act = live.getAssociatedActivity?.({ scaled: true }) ?? activity;
  if (typeof act?.rollDamage !== "function") return;
  const system = { origin: live.id, ...(targets?.length ? { targets } : {}) };
  try {
    await act.rollDamage({ event }, {}, { data: { system } });
  } catch (err) {
    log.warn(`${activity.item?.name ?? "heal"}: the healing roll after "Who gets it?"`, err);
  }
}

/**
 * dnd5e.postUseActivity (a Hooks.call: never return false). Synchronous up to the hold, because
 * dnd5e reads `subsequentActions` as soon as the listeners return; the picker runs after.
 */
function onUsed(activity, usage, results) {
  if (!setting("pickBuffTargets")) return;
  const message = usageCard(results);
  if (!message) return;
  if (!(activity?.actor ?? activity?.item?.actor)?.isOwner) return why(message.id, "this client does not own the caster");
  if (!wants(activity, message)) return;
  const hold = activity.type === "heal" && !!usage && usage.subsequentActions !== false;
  if (hold) usage.subsequentActions = false;
  ask(activity, message, { hold, event: usage?.event ?? null }).catch(err => log.warn("Who gets it?", err));
}

export function install(reg, ctx) {
  log = ctx.log;
  exposed = ctx.exposed;
  reg.on("dnd5e.postUseActivity", reg.guardSwallowAsync("postUseActivity(pick)", onUsed), { guard: false, label: "postUseActivity(pick)" });
}

export function uninstall() {}

// Test seam: tests import this through test/fixtures/seams.mjs only. Not part of the API.
export const _internals = { onUsed, ask, wants, casterSide, rollHeld };
