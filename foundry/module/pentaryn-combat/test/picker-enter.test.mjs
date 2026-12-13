// Feedback VsMNVh [declared]: Enter while Argon's target picker is open finishes the pick with the
// targets already picked (Bless on 2 of 3, Slow on fewer than 6). The fake Argon below copies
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

function openPicker(max, picked) {
  argon.label?.remove();
  argon.max = max;
  argon.ended = [];
  argon.label = doc.createElement("div");
  argon.label.className = "ech-target-picker";
  argon.label.textContent = `${picked}/${max} Targets`;
  doc.body.append(argon.label);
  F.game.user.targets.clear();
  for (let i = 0; i < picked; i++) F.game.user.targets.add({ id: `tok${i}` });
  doc.dispatched.length = 0;
  return argon.label;
}
const minuses = () => doc.dispatched.filter(d => d.type === "keyup" && d.key === "-" && d.bubbles === false).length;
const keydowns = () => doc.listeners.filter(l => l.type === "keydown" && l.capture).length;
const enter = (init = {}) => doc.fire("keydown", { key: "Enter", ...init });

test("required 3, picked 2: Enter sends one '-', Argon ends the pick, the key is consumed", async () => {
  const el = openPicker(3, 2);
  const ev = await enter();
  assert.equal(minuses(), 1);
  assert.equal(el.isConnected, false);
  assert.deepEqual(argon.ended, [true]);
  assert.equal(ev.defaultPrevented, true);
  assert.equal(ev.propagationStopped, true);
});

test("required 6, picked 2 (Slow): four '-'", async () => {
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

test("Argon renamed its label or ignores '-': finishPicker gives up after 32 and reports false", async () => {
  const el = doc.createElement("div");
  el.className = "ech-target-picker";
  doc.body.append(el);
  F.game.user.targets.clear();
  F.game.user.targets.add({ id: "tok0" });
  doc.dispatched.length = 0;
  assert.equal(picker.finishPicker(), false);
  assert.equal(minuses(), 32);
  el.remove();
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
  assert.equal(el.isConnected, false, "back on: Enter finishes");
});

test("the cue text: PickerCueEnter mentions Enter, +/- and right-click", () => {
  assert.equal(LANG.PENTARYN_COMBAT.Hud.PickerCueEnter, " · Enter: done · +/- count · right-click cancels");
});
