/**
 * Argon's target picker, reused for a Retarget through a hidden button, and its one-time tutorial
 * (feature; setting skipPickerGuide, U-R-2 and Area 2 A2), and Enter to finish a pick with fewer
 * targets than the spell's maximum (setting pickerEnter, feedback VsMNVh). Registers with the runner
 * (sequence.registerTargetPicker, test/graph-allow.json) while hud.mjs evaluates, as before.
 */

import { MODULE } from "../combat-core.mjs";
import { makeLog } from "../lib/log.mjs";
import { setting, argonSetting, setArgonSetting, hasArgonSetting } from "../settings.mjs";
import { releaseTargets } from "../argon.mjs";
import { argonClasses } from "./buttons-ui.mjs";
import { registerTargetPicker } from "../sequence.mjs";
import { opts } from "../context.mjs";

const log = makeLog(MODULE);

/* ── Argon's target picker, reused through a hidden button ───────────────── */

function argonPickerOn() {
  return !!argonSetting("rangepicker", () => false);
}

/** Argon's picker for a Retarget; undefined when it can't run (the sequence then waits for targetToken). */
async function argonPicker(activity) {
  const C = argonClasses();
  if (!C || !argonPickerOn() || !ui.ARGON?._token) return undefined;
  // "New target" means a new one. With Argon's rangepickerclear off (U-R-1: a pre-set target is
  // kept for weapons clicked by hand) its picker would see the old target, call 1/1 done and end at
  // once, so the swing would go to the old target. Clear first, whatever that setting says.
  releaseTargets();
  const probe = new C.PickerProbe({ activity });
  let picked = false;
  probe._onLeftClick = async () => { picked = true; };
  await probe._onPreLeftClick(new MouseEvent("mouseup", { button: 0 }));
  return picked && game.user.targets.size > 0;
}

/* ── Argon's Target Picker Tutorial (U-R-2, setting skipPickerGuide) ─────── */
// Argon shows a one-time "Target Picker Tutorial" dialog (Confirm to continue) the first time a
// browser opens its picker, usually mid-combat. Its flag is a client setting, so every client marks
// it seen on ready. The tutorial's one tip a player needs at the moment of picking, right-click
// cancels, goes on Argon's own cursor label instead (CSS ::after, styles/combat.css).

function applyPickerGuide() {
  const on = !!setting("skipPickerGuide");
  const enter = !!setting("pickerEnter");
  // The cue (and its placement) shows while either setting is on: "Enter: done" with pickerEnter
  // even when the tutorial is Argon's own (0.3.8, review PR 8 #3).
  const cueOn = on || enter;
  cueListening(cueOn);
  enterListening(enter);
  try {
    document.body.classList.toggle("pentaryn-combat-picker-cue", cueOn);
    const cue = enter ? "PENTARYN_COMBAT.Hud.PickerCueEnter" : "PENTARYN_COMBAT.Hud.PickerCue";
    if (cueOn) document.body.style.setProperty("--pentaryn-combat-picker-cue", JSON.stringify(_loc(cue)));
  } catch (err) { log.debug("picker cue (no body yet)", err); }
  if (!on || !hasArgonSetting("targetPickerGuideShown")) return;
  const warn = err => log.warn("marking Argon's picker tutorial seen failed", err);
  try {
    // ac-1: settings.set is async; a rejected write is warned here, a throwing read by the catch
    if (!argonSetting("targetPickerGuideShown")) Promise.resolve(setArgonSetting("targetPickerGuideShown", true)).catch(warn);
  } catch (err) { warn(err); }
}


/**
 * Area 2 (A2): Argon's "0/1 Targets" label is created empty at the page's top-left and only moves
 * (and gets its text) on the first mousemove, so a player who had not moved yet saw the cue pinned
 * in the corner. Place it at the pointer (where the HUD button was clicked) with a starting text.
 */
let pointer = null;
let observer = null;
let entering = false;   // pickerEnter's keydown listener is on (enterListening)
// hot: pointermove only stores the last position
const onPointer = (ev) => { pointer = { x: ev.clientX, y: ev.clientY }; };
const placeCue = (records) => {
  for (const r of records) for (const n of r.addedNodes ?? []) {
    if (!(n instanceof HTMLElement) || !n.classList.contains("ech-target-picker")) continue;
    // Enter's snapshot first, before anything else can change the targets (review PR 8 #1)
    if (entering) openedWith.set(n, targetIds());
    if (!document.body.classList.contains("pentaryn-combat-picker-cue")) continue;
    // 0.3.9 (review PR 8 round 2 #4): with skipPickerGuide off the label stays Argon's own (its
    // position and text); pickerEnter only adds the snapshot above and the "Enter: done" cue (CSS ::after).
    // 0.3.10: Argon creates it empty at the page's top-left and moves it on the first mousemove, so the
    // cue waits (a class, CSS hides ::after) until Argon has placed it, or it showed alone in the corner.
    if (!setting("skipPickerGuide")) { holdCue(n); continue; }
    if (pointer && !n.style.left) { n.style.left = `${pointer.x + 20}px`; n.style.top = `${pointer.y}px`; }
    if (!n.textContent) n.textContent = _loc("PENTARYN_COMBAT.Hud.PickerStart");
  }
};

const CUE_WAIT = "pentaryn-combat-cue-wait";
/** label → its observer, while the cue waits for Argon to place the label */
const waiting = new Map();
const argonPlaced = n => !!(n.style?.left && n.textContent?.trim());
function releaseCue(n) {
  waiting.get(n)?.disconnect();
  waiting.delete(n);
  n.classList.remove(CUE_WAIT);
}
/** Hide the cue on Argon's label until Argon sets its position and text (only our class is added). */
function holdCue(n) {
  for (const k of [...waiting.keys()]) if (!k.isConnected) releaseCue(k);   // cancelled before placed
  if (argonPlaced(n)) return;
  n.classList.add(CUE_WAIT);
  const watch = new MutationObserver(() => { if (argonPlaced(n)) releaseCue(n); });
  watch.observe(n, { attributes: true, attributeFilter: ["style"] });
  waiting.set(n, watch);
}

/* ── Enter finishes the pick with fewer targets (feedback VsMNVh, setting pickerEnter) ── */
// Argon's TargetPicker ends with success only when the targets picked reach its required count
// (Bless 3); its keyup listener on `document` takes "+" and "-" to change that count, and
// nothing else. The class and its live instance are private to Argon, so Enter drives Argon's own
// public path: a synthetic, non-bubbling keyup "-" on `document` lowers the count by one until it
// equals the picked count, and Argon then ends the pick itself and removes its label (as the
// transform precedent cancels it with a synthetic right-button mouseup, context/foundry/argon.md).
//
// 0.3.8 (review PR 8 #1): the world keeps Argon's rangepickerclear off (U-R-1), so a target set
// before the click is still targeted when the picker opens. Enter must not cast on it unpicked: the
// observer that sees Argon's label snapshot the target ids, and Enter finishes only when the targets
// are not empty and at least one of them was added in this picker (not in the snapshot; 0.3.9,
// review round 2 #1: removing a stale target alone does not unlock Enter). No snapshot (pickerEnter
// switched on mid-pick) means no finish.

const PICKER = ".ech-target-picker";
/**
 * Argon's label text, set by TargetPicker.update: "N/M Targets" (enhancedcombathud 5.1.0). Only the
 * leading "N/M" is matched, so a translated "Targets" still counts (0.3.9, review round 2 #2).
 */
const ARGON_LABEL = /^\s*(\d+)\s*\/\s*(\d+)/;
/** At most this many "-" per Enter; a wider gap sends none, so a failure never lowers Argon's count. */
const MAX_STEPS = 32;
/** label element → the target ids when Argon opened it */
const openedWith = new WeakMap();
const tokenId = t => t?.document?.id ?? t?.id;
const targetIds = () => new Set([...(game.user?.targets ?? [])].map(tokenId));

/** True when at least one target now was added since the snapshot taken as this label opened. */
function pickedHere(el) {
  const before = openedWith.get(el);
  if (!before) return false;
  for (const id of targetIds()) if (!before.has(id)) return true;
  return false;
}
const EDITABLE = "input, textarea, select, [contenteditable=''], [contenteditable='true']";

/**
 * Finish an open Argon target pick with the targets already picked. False when no picker is open,
 * its label does not start with Argon's "N/M", no target was added since the picker opened (a target
 * kept from before the click was never picked here; removing one alone does not count), the gap M−N
 * is not 1..32 (nothing is sent then), or Argon did not close after exactly M−N "-" (an Argon update
 * dropped "-"; 0.3.10: never more than the gap, so Argon's count is not lowered past the picked one).
 */
export function finishPicker() {
  const el = document.querySelector(PICKER);
  const m = ARGON_LABEL.exec(el?.textContent ?? "");
  if (!el || !m || !pickedHere(el)) return false;
  const gap = Number(m[2]) - Number(m[1]);
  if (gap < 1 || gap > MAX_STEPS) return false;
  for (let i = 0; i < gap && el.isConnected; i++) {
    // Tagged so other keyup listeners on document / window capture can tell it from a real key (0.3.9)
    const ev = new KeyboardEvent("keyup", { key: "-", bubbles: false });
    Object.defineProperty(ev, "pentarynSynthetic", { value: true });
    document.dispatchEvent(ev);
  }
  return !el.isConnected;
}

function inEditable(target) {
  if (!target || typeof target.closest !== "function") return false;
  return !!(target.isContentEditable || target.closest(EDITABLE));
}

function onPickerKey(ev) {
  if (ev.key !== "Enter" || ev.isComposing || ev.repeat || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
  if (inEditable(ev.target) || !document.querySelector(PICKER)) return;
  // Nothing picked in this picker, or Argon did not close: leave the key alone, the picker stays open.
  if (!finishPicker()) return log.debug("Enter on Argon's target picker: not finished (nothing picked here, label not Argon's, or '-' dropped)");
  ev.preventDefault();
  ev.stopPropagation();
}

/** The keydown listener exists only while pickerEnter is on (default on at install, as cueListening). */
function enterListening(on) {
  if (on && !entering) {
    document.addEventListener("keydown", onPickerKey, { capture: true });
    entering = true;
  } else if (!on && entering) {
    document.removeEventListener("keydown", onPickerKey, { capture: true });
    entering = false;
  }
}

/* ── install ─────────────────────────────────────────────────────────────── */

/**
 * combat-riders-35 [declared D-c4]: the cue's pointer listeners and its observer exist only while
 * skipPickerGuide or (0.3.8) pickerEnter is on; the observer also takes Enter's target snapshot. At install the setting is not registered yet, so its default (on) adds the
 * listeners where they always were; switching it off removes them and disconnects the observer,
 * and switching it back on adds them again (the first pick after that may have no pointer yet).
 */
let listening = false;
let cueReady = false;

function cueListening(on) {
  if (on && !listening) {
    document.addEventListener("pointermove", onPointer, { capture: true, passive: true });
    document.addEventListener("pointerdown", onPointer, { capture: true, passive: true });
    listening = true;
  } else if (!on && listening) {
    document.removeEventListener("pointermove", onPointer, { capture: true, passive: true });
    document.removeEventListener("pointerdown", onPointer, { capture: true, passive: true });
    listening = false;
    pointer = null;
  }
  if (on && cueReady && !observer) {
    observer = new MutationObserver(placeCue);
    observer.observe(document.body, { childList: true });
  } else if (!on && observer) {
    observer.disconnect();
    observer = null;
  }
  if (!on) for (const n of [...waiting.keys()]) releaseCue(n);
}

const PICKER_KEYS = new Set([`${MODULE}.skipPickerGuide`, `${MODULE}.pickerEnter`]);

export function install(reg) {
  registerTargetPicker(argonPicker);
  reg.once("ready", applyPickerGuide, opts("Argon's picker tutorial: seen"));
  const cueOn = () => !!setting("skipPickerGuide") || !!setting("pickerEnter");
  cueListening(cueOn());
  enterListening(!!setting("pickerEnter"));
  reg.once("ready", () => {
    cueReady = true;
    cueListening(cueOn());
  }, opts("picker cue: place Argon's target label"));
  // The first change from the default creates the Setting document; later ones update it.
  for (const hook of ["createSetting", "updateSetting"]) {
    reg.on(hook, (s) => { if (PICKER_KEYS.has(s?.key)) applyPickerGuide(); }, opts("picker cue setting"));
  }
}

export function uninstall() {
  registerTargetPicker(null);
  cueListening(false);
  enterListening(false);
  cueReady = false;
}
