// Feedback VsMNVh [declared]: Enter while Argon's target picker is open finishes the pick with the
// targets already picked (Bless on 2 of 3, a six-target activity on fewer). The fake Argon below copies
// TargetPicker (enhancedcombathud 5.1.0, scripts/app/targetPicker.js): a keyup listener on document
// where "-" lowers the required count (never below 1) and "+" raises it, and the pick ends with
// success, removing the label, once the targets picked reach the count.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { LANG, MODULE, setupWorld } from "./fixtures/world.mjs";

mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
const W = await setupWorld({ gm: false });
const { F, doc } = W;
await import("../combat.mjs");
await import("../hud.mjs");
const picker = await import("../hud/picker.mjs");
F.fire("init");
F.fire("setup");
F.fire("ready");

/* the fake Argon TargetPicker */
const argon = { max: 0, label: null, ended: [] };
function checkComplete() {
  if (argon.label && F.game.user.targets.size >= argon.max) {
    argon.label.remove();
    argon.label = null;
    argon.ended.push(true);
  }
}
doc.addEventListener("keyup", (ev) => {
  if (!argon.label) return;
  if (ev.key === "-" || ev.key === "_") { if (argon.max > 1) argon.max--; checkComplete(); }
  else if (ev.key === "+" || ev.key === "=") { argon.max++; checkComplete(); }
});

const tok = id => ({ id });
const relabel = () => { if (argon.label) argon.label.textContent = `${F.game.user.targets.size}/${argon.max} Targets`; };
/** Argon's targetToken hook: the label shows the new count, and the pick ends once it reaches max. */
function target(t, on = true) {
  const set = F.game.user.targets;
  if (on) set.add(t); else for (const x of [...set]) if (x.id === t.id) set.delete(x);
  relabel();
  checkComplete();
}
/**
 * Open the fake picker: `stale` targets kept from before the click (rangepickerclear off, U-R-1),
 * the label appended and seen by the module's observer (as the browser's MutationObserver would),
 * then `picked` creatures targeted in the picker.
 */
function openPicker(max, picked, { stale = [] } = {}) {
  argon.label?.remove();
  argon.max = max;
  argon.ended = [];
  F.game.user.targets.clear();
  for (const id of stale) F.game.user.targets.add(tok(id));
  argon.label = doc.createElement("div");
  argon.label.className = "ech-target-picker";
  doc.body.append(argon.label);
  const el = argon.label;
  for (const o of doc.observers.filter(o => !o.disconnected)) o.cb([{ addedNodes: [el], removedNodes: [] }]);
  relabel();
  for (let i = 0; i < picked; i++) target(tok(`tok${i}`));
  doc.dispatched.length = 0;
  return el;
}
const minuses = () => doc.dispatched.filter(d => d.type === "keyup" && d.key === "-" && d.bubbles === false).length;
const keydowns = () => doc.listeners.filter(l => l.type === "keydown" && l.capture).length;
const enter = (init = {}) => doc.fire("keydown", { key: "Enter", ...init });

test("required 3, picked 2: Enter sends one '-', Argon ends the pick, the key is consumed", async () => {
  const el = openPicker(3, 2);
  assert.equal(el.classList.contains("pentaryn-combat-cue-wait"), false, "skipPickerGuide on: placed by us, no wait");
  const ev = await enter();
  assert.equal(minuses(), 1);
  assert.equal(el.isConnected, false);
  assert.deepEqual(argon.ended, [true]);
  assert.equal(ev.defaultPrevented, true);
  assert.equal(ev.propagationStopped, true);
});

test("required 6, picked 2 (a six-target activity): four '-'", async () => {
  const el = openPicker(6, 2);
  await enter();
  assert.equal(minuses(), 4);
  assert.equal(el.isConnected, false);
  assert.equal(argon.max, 2);
});

test("picked 0: nothing sent, the picker stays, the key is not consumed", async () => {
  const el = openPicker(3, 0);
  const ev = await enter();
  assert.equal(minuses(), 0);
  assert.equal(el.isConnected, true);
  assert.equal(argon.max, 3);
  assert.equal(ev.defaultPrevented, false);
  assert.equal(picker.finishPicker(), false);
});

test("Enter typed in an input, a textarea or a contenteditable box: ignored", async () => {
  const el = openPicker(3, 2);
  const input = doc.createElement("input");
  const area = doc.createElement("textarea");
  const editable = doc.createElement("div");
  editable.setAttribute("contenteditable", "true");
  const inner = doc.createElement("span");
  editable.append(inner);
  doc.body.append(input, area, editable);
  for (const target of [input, area, editable, inner]) {
    const ev = await enter({ target });
    assert.equal(ev.defaultPrevented, false, target.localName);
  }
  assert.equal(minuses(), 0);
  assert.equal(el.isConnected, true);
  input.remove(); area.remove(); editable.remove();
});

test("Shift+Enter, a repeated Enter, another key, or no picker open: ignored", async () => {
  const el = openPicker(3, 2);
  for (const init of [{ shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { repeat: true }, { key: "a" }]) {
    const ev = await enter(init);
    assert.equal(ev.defaultPrevented, false, JSON.stringify(init));
  }
  assert.equal(minuses(), 0);
  assert.equal(el.isConnected, true);
  el.remove();
  argon.label = null;
  const ev = await enter();
  assert.equal(ev.defaultPrevented, false);
  assert.equal(minuses(), 0);
  assert.equal(picker.finishPicker(), false);
});

/* ── review PR 8 #1: a target kept from before the click (rangepickerclear off) is never "picked" ── */

test("a stale target and an immediate Enter: no finish, nothing sent, the key is not consumed", async () => {
  const el = openPicker(3, 0, { stale: ["old"] });
  assert.equal(el.textContent, "1/3 Targets");
  const ev = await enter();
  assert.equal(minuses(), 0);
  assert.equal(el.isConnected, true);
  assert.deepEqual(argon.ended, []);
  assert.equal(ev.defaultPrevented, false);
  assert.equal(ev.propagationStopped ?? false, false);
  assert.equal(picker.finishPicker(), false);
});

test("a stale target kept and one more picked: Enter finishes with both", async () => {
  const el = openPicker(3, 1, { stale: ["old"] });
  assert.equal(el.textContent, "2/3 Targets");
  const ev = await enter();
  assert.equal(minuses(), 1);
  assert.equal(el.isConnected, false);
  assert.deepEqual([...F.game.user.targets].map(t => t.id), ["old", "tok0"]);
  assert.equal(ev.defaultPrevented, true);
});

test("the stale target removed and a new one picked (same count): Enter finishes", async () => {
  const el = openPicker(3, 0, { stale: ["old"] });
  target(tok("old"), false);
  target(tok("new"));
  assert.equal(el.textContent, "1/3 Targets");
  const ev = await enter();
  assert.equal(minuses(), 2);
  assert.equal(el.isConnected, false);
  assert.deepEqual([...F.game.user.targets].map(t => t.id), ["new"]);
  assert.equal(ev.defaultPrevented, true);
});

test("the stale target removed and nothing picked: no finish (no targets)", async () => {
  const el = openPicker(3, 0, { stale: ["old", "older"] });
  target(tok("old"), false);
  target(tok("older"), false);
  const ev = await enter();
  assert.equal(minuses(), 0);
  assert.equal(el.isConnected, true);
  assert.equal(ev.defaultPrevented, false);
});

test("round 2 #1: one of two stale targets removed, nothing added: no finish (removal alone never unlocks Enter)", async () => {
  const el = openPicker(3, 0, { stale: ["old", "older"] });
  target(tok("older"), false);
  assert.equal(el.textContent, "1/3 Targets");
  const ev = await enter();
  assert.equal(minuses(), 0);
  assert.equal(el.isConnected, true);
  assert.equal(ev.defaultPrevented, false);
  assert.equal(picker.finishPicker(), false);
  target(tok("new"));
  await enter();
  assert.equal(el.isConnected, false, "a creature added in this picker unlocks Enter");
});

test("a target toggled off and on again: the same set as at open, no finish", async () => {
  const el = openPicker(3, 0, { stale: ["old"] });
  target(tok("old"), false);
  target(tok("old"));
  const ev = await enter();
  assert.equal(minuses(), 0);
  assert.equal(el.isConnected, true);
  assert.equal(ev.defaultPrevented, false);
});

test("a picker the observer never saw (pickerEnter switched on mid-pick): no snapshot, no finish", async () => {
  argon.label?.remove();
  argon.label = null;
  const el = doc.createElement("div");
  el.className = "ech-target-picker";
  el.textContent = "1/3 Targets";
  doc.body.append(el);
  F.game.user.targets.clear();
  F.game.user.targets.add(tok("tok0"));
  doc.dispatched.length = 0;
  const ev = await enter();
  assert.equal(ev.defaultPrevented, false);
  assert.equal(minuses(), 0);
  el.remove();
});

/* ── review PR 8 #2: the label must be Argon's; Enter is consumed only when the pick finished ── */

test("a .ech-target-picker that is not Argon's 'N/M Targets' label: nothing sent, the key left alone", async () => {
  const el = openPicker(3, 1);
  el.textContent = "Pick something";
  const ev = await enter();
  assert.equal(minuses(), 0);
  assert.equal(el.isConnected, true);
  assert.equal(ev.defaultPrevented, false);
  el.remove();
  argon.label = null;
});

test("round 2 #2: a translated label ('1/3 Ziele') is still Argon's: only the leading N/M is matched", async () => {
  const el = openPicker(3, 1);
  el.textContent = "1/3 Ziele";
  const ev = await enter();
  assert.equal(minuses(), 2);
  assert.equal(el.isConnected, false);
  assert.equal(ev.defaultPrevented, true);
});

test("round 2 #3: each synthetic keyup '-' carries pentarynSynthetic, so other keyup listeners can tell it from a real key", async () => {
  const seen = [];
  const spy = ev => seen.push(ev.pentarynSynthetic);
  doc.addEventListener("keyup", spy);
  openPicker(3, 1);
  await enter();
  doc.removeEventListener("keyup", spy);
  assert.deepEqual(seen, [true, true]);
});

test("Argon ignores '-': finishPicker sends exactly the gap (M−N), reports false, and Enter is not swallowed", async () => {
  const el = openPicker(3, 1);
  argon.label = null;   // the fake Argon stops listening: '-' does nothing
  const ev = await enter();
  assert.equal(minuses(), 2, "0.3.10: never more '-' than 3 − 1");
  assert.equal(el.isConnected, true);
  assert.equal(ev.defaultPrevented, false);
  assert.equal(ev.propagationStopped ?? false, false);
  el.remove();
});

test("0.3.10 (review round 3 nit): a gap over 32 ('1/40 Targets') sends no '-' at all, so Argon's count is never lowered short of done", async () => {
  const el = openPicker(40, 1);
  assert.equal(el.textContent, "1/40 Targets");
  const ev = await enter();
  assert.equal(minuses(), 0);
  assert.equal(argon.max, 40);
  assert.equal(el.isConnected, true);
  assert.equal(ev.defaultPrevented, false);
  el.remove();
  argon.label = null;
});

/* ── review PR 8 #4: an IME composition's Enter commits the text, never the pick ── */

test("Enter during an IME composition: ignored", async () => {
  const el = openPicker(3, 2);
  const ev = await enter({ isComposing: true });
  assert.equal(ev.defaultPrevented, false);
  assert.equal(minuses(), 0);
  assert.equal(el.isConnected, true);
  el.remove();
  argon.label = null;
});

test("pickerEnter off removes the keydown listener and the cue drops 'Enter: done'; back on restores both", async () => {
  const cue = () => doc.body.style["--pentaryn-combat-picker-cue"];
  const on = keydowns();
  assert.equal(cue(), JSON.stringify(LANG.PENTARYN_COMBAT.Hud.PickerCueEnter));
  await F.game.settings.set(MODULE, "pickerEnter", false);
  F.Hooks.callAll("updateSetting", { key: `${MODULE}.pickerEnter` });
  assert.equal(keydowns(), on - 1);
  assert.equal(cue(), JSON.stringify(LANG.PENTARYN_COMBAT.Hud.PickerCue));
  const el = openPicker(3, 2);
  const ev = await enter();
  assert.equal(ev.defaultPrevented, false);
  assert.equal(el.isConnected, true, "off: Enter leaves the picker alone");
  await F.game.settings.set(MODULE, "pickerEnter", true);
  F.Hooks.callAll("createSetting", { key: `${MODULE}.pickerEnter` });
  assert.equal(keydowns(), on);
  assert.equal(cue(), JSON.stringify(LANG.PENTARYN_COMBAT.Hud.PickerCueEnter));
  await enter();
  assert.equal(el.isConnected, true, "a picker opened while off has no snapshot: Enter leaves it");
  const again = openPicker(3, 2);
  await enter();
  assert.equal(again.isConnected, false, "back on: Enter finishes");
});

test("review PR 8 #3: skipPickerGuide off, pickerEnter on: the 'Enter: done' cue still shows, and Enter works", async () => {
  const cueClass = () => doc.body.classList.contains("pentaryn-combat-picker-cue");
  const cue = () => doc.body.style["--pentaryn-combat-picker-cue"];
  await F.game.settings.set(MODULE, "skipPickerGuide", false);
  F.Hooks.callAll("updateSetting", { key: `${MODULE}.skipPickerGuide` });
  assert.equal(cueClass(), true);
  assert.equal(cue(), JSON.stringify(LANG.PENTARYN_COMBAT.Hud.PickerCueEnter));
  const el = openPicker(3, 1);
  await enter();
  assert.equal(el.isConnected, false, "the observer still snapshots with the tutorial setting off");
  await F.game.settings.set(MODULE, "pickerEnter", false);
  F.Hooks.callAll("updateSetting", { key: `${MODULE}.pickerEnter` });
  assert.equal(cueClass(), false, "both off: Argon's own label");
  assert.equal(doc.observers.filter(o => !o.disconnected).length, 0);
  await F.game.settings.set(MODULE, "pickerEnter", true);
  await F.game.settings.set(MODULE, "skipPickerGuide", true);
  F.Hooks.callAll("updateSetting", { key: `${MODULE}.pickerEnter` });
  assert.equal(cueClass(), true);
});

test("round 2 #4: skipPickerGuide off, pickerEnter on: the label keeps Argon's position and text; only the snapshot and the cue are added", async () => {
  await F.game.settings.set(MODULE, "skipPickerGuide", false);
  F.Hooks.callAll("updateSetting", { key: `${MODULE}.skipPickerGuide` });
  await doc.fire("pointermove", { clientX: 300, clientY: 400 });
  argon.label?.remove();
  argon.label = null;
  F.game.user.targets.clear();
  const el = doc.createElement("div");
  el.className = "ech-target-picker";
  doc.body.append(el);
  for (const o of doc.observers.filter(o => !o.disconnected)) o.cb([{ addedNodes: [el], removedNodes: [] }]);
  assert.equal(el.style.left ?? "", "", "not moved to the pointer");
  assert.equal(el.style.top ?? "", "");
  assert.equal(el.textContent, "", "no PickerStart text");
  assert.equal(doc.body.classList.contains("pentaryn-combat-picker-cue"), true);
  assert.equal(doc.body.style["--pentaryn-combat-picker-cue"], JSON.stringify(LANG.PENTARYN_COMBAT.Hud.PickerCueEnter));
  // 0.3.10 (review round 3): the label is empty at (0,0) until Argon's first mousemove, so the cue
  // waits (CSS hides ::after on the wait class) and is released once Argon has placed and filled it.
  assert.equal(el.classList.contains("pentaryn-combat-cue-wait"), true, "the cue waits for Argon's first placement");
  const watch = doc.observers.find(o => !o.disconnected && o.targets.some(t => t.target === el));
  assert.ok(watch, "a label observer watches Argon's style writes");
  el.style.left = "320px"; el.style.top = "400px";   // Argon's update(event)
  el.textContent = "0/3 Targets";
  watch.cb([{ type: "attributes", attributeName: "style", target: el }]);
  assert.equal(el.classList.contains("pentaryn-combat-cue-wait"), false, "placed by Argon: the cue shows");
  assert.equal(watch.disconnected, true);
  assert.equal(el.style.left, "320px", "Argon's position, untouched");
  // the snapshot was still taken: a creature picked now finishes on Enter
  argon.label = el;
  argon.max = 3;
  target(tok("tok0"));
  await enter();
  assert.equal(el.isConnected, false);
  await F.game.settings.set(MODULE, "skipPickerGuide", true);
  F.Hooks.callAll("updateSetting", { key: `${MODULE}.skipPickerGuide` });
});

test("the cue text: PickerCueEnter mentions Enter, +/- and right-click", () => {
  assert.equal(LANG.PENTARYN_COMBAT.Hud.PickerCueEnter, " · Enter: done · +/- count · right-click cancels");
});
