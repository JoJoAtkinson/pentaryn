/**
 * Pentaryn Movement — the module's toolbar buttons: the player's ghost, the GM's policy, the GM's movement help switch; follow.mjs gives its own.
 *
 * GLUE for ghost.mjs, which installs it.
 */

import * as core from "./movement-core.mjs";
import {
  ASSIST_KEYS, ASSIST_TOOL, CSS, GM_CLIP_KEYS, GM_ICONS, GM_KEYS, GM_TOOL, MODULE, NOTIFY_BLOCKED, TOOL, TOOL_CLIP_KEYS, TOOL_KEYS
} from "./movement-core.mjs";
import { policyWrite, setting } from "./settings.mjs";
import { exemptTokenIds } from "./combat-adapter.mjs";
import { combatActive, feature, log, policy, wish } from "./ghost-effect.mjs";
import { redrawControls } from "./screen-adapter.mjs";

function toolclip(heading, paragraphs) {
  const SC = foundry.applications.ui.SceneControls;
  return { heading, items: SC.buildToolclipItems(paragraphs.map(paragraph => ({ paragraph }))) };
}

export function addTools(controls) {
  const tools = controls?.tokens?.tools;
  if (!tools) return;
  const now = liveState();

  const pt = core.playerTool({ isGM: game.user.isGM, ...now });
  if (pt.visible) {
    tools[TOOL] = {
      name: TOOL,
      order: 4.5,
      title: TOOL_KEYS[pt.state],
      icon: "fa-solid fa-ghost",
      toggle: true,
      active: pt.active,
      onChange: (_event, active) => onPlayerToggle(active),
      toolclip: toolclip(TOOL_KEYS[pt.state], [TOOL_CLIP_KEYS.what, TOOL_CLIP_KEYS[pt.state],
        ...(pt.exempt ? [TOOL_CLIP_KEYS.exempt] : []), TOOL_CLIP_KEYS.vision])
    };
  }

  const gt = core.gmTool({ isGM: game.user.isGM, policy: now.policy });
  if (gt.visible) {
    tools[GM_TOOL] = {
      name: GM_TOOL,
      order: 4.6,
      title: GM_KEYS[gt.state],
      icon: GM_ICONS[gt.state],
      toggle: true,
      active: gt.active,
      onChange: (_event, active) => onGmFlip(active),
      toolclip: toolclip(GM_KEYS[gt.state], GM_CLIP_KEYS)
    };
  }

  // The player's sheep, cat or wolf (follow.mjs).
  const ft = feature?.exposed?.followTool?.() ?? null;
  if (ft) tools[ft.name] = ft;

  // The table's drag help, one click (Joe, 2026-11-22): off, everyone drags as plain Foundry does.
  if (game.user.isGM) {
    const on = setting("assist") !== false;
    tools[ASSIST_TOOL] = {
      name: ASSIST_TOOL,
      order: 4.7,
      title: on ? ASSIST_KEYS.on : ASSIST_KEYS.off,
      icon: on ? "fa-solid fa-route" : "fa-solid fa-arrows-up-down-left-right",
      toggle: true,
      active: on,
      onChange: (_event, active) => onAssistFlip(active),
      toolclip: toolclip(on ? ASSIST_KEYS.on : ASSIST_KEYS.off, [ASSIST_KEYS.clip])
    };
  }
}

/** The GM's drag-help button: writes the world setting, the toast names the state now in effect. */
async function onAssistFlip(active) {
  if (!game.user.isGM) return;
  try {
    await game.settings.set(MODULE, "assist", !!active);
    ui.notifications.info(game.i18n.localize(active ? ASSIST_KEYS.on : ASSIST_KEYS.off));
  } catch (err) {
    log.warn("drag help flip failed", err);
  }
}

/** The player's button, and `setGhost` on the API. */
export async function onPlayerToggle(active) {
  try {
    if (active) {
      const { allowed, reason } = core.ghostAllowed(liveState());   // exempt included: an incorporeal token of yours in the fight
      if (!allowed) {
        ui.notifications.warn(NOTIFY_BLOCKED[reason], { localize: true });
        await game.settings.set(MODULE, "ghost", false);
        rerenderControls(true);
        return;
      }
    }
    await game.settings.set(MODULE, "ghost", !!active);
  } catch (err) {
    log.warn("ghost toggle failed", err);
  }
}

/**
 * The GM's button. The flip is computed from the live policy inside the policy queue, so a quick
 * double click flips from the first click's result; the toast names the mode in effect after the
 * write (movement-async-1).
 */
async function onGmFlip(active) {
  if (!game.user.isGM) return;
  try {
    await policyWrite(async () => {
      const next = core.flipPolicy(policy(), setting("ghostPolicyLast"), !!active);
      if (next.last !== setting("ghostPolicyLast")) await game.settings.set(MODULE, "ghostPolicyLast", next.last);
      await game.settings.set(MODULE, "ghostPolicy", next.policy);
      ui.notifications.info(game.i18n.localize(GM_KEYS[policy()]));
    });
  } catch (err) {
    log.warn("policy flip failed", err);
  }
}

/**
 * policy, combat on the viewed scene, wish and exempt, read live once (one combat scan). `exempt`
 * (an owned incorporeal or GM-flagged token is here) is looked up only when a fight would block ghost.
 */
export const liveState = () => {
  const now = { policy: policy(), combatActive: combatActive(), wish: wish() };
  now.exempt = core.fightBlocks(now.policy, now.combatActive) && !game.user.isGM && exemptTokenIds(canvas?.scene).length > 0;
  return now;
};

let lastToolKey = null;
export function rerenderControls(force = false, now = liveState()) {
  const key = JSON.stringify([now.policy, core.playerTool({ isGM: game.user.isGM, ...now })]);
  if (!force && key === lastToolKey) return false;
  lastToolKey = key;
  redrawControls();
  return true;
}

/** The pm-blocked badge on the player's button while a combat has switched ghost off. */
export function markBlocked(element) {
  const btn = (element ?? ui.controls?.element)?.querySelector?.(`button.tool[data-tool="${TOOL}"]`);
  if (!btn) return;
  const pt = core.playerTool({ isGM: game.user.isGM, ...liveState() });
  btn.classList.toggle(CSS.blocked, pt.state === "combat");
}

/** The next rerenderControls redraws whatever the buttons show. */
export function forgetControls() {
  lastToolKey = null;
}
