# Changelog — Pentaryn Combat (`pentaryn-combat`)

## 0.3.10 — 2026-12-13 (code review round 3 of PR 8)

- **[declared] With `skipPickerGuide` off, the cue waits for Argon to place its label.** Argon creates the
  label empty at the page's top-left and moves it only on the first mousemove, so 0.3.9 showed
  " · Enter: done · +/- count · right-click cancels" alone in the corner until the mouse moved (the bug A2
  fixed for `skipPickerGuide` on). The label gets a `pentaryn-combat-cue-wait` class (CSS hides `::after`)
  and a `MutationObserver` on its `style` removes it once Argon has set its position and text; the label's
  position and text are never written in this mode.
- **[declared] Enter sends exactly M−N "-"**, read from Argon's "N/M" label, and none when the gap is over 32,
  so a failed finish never lowers Argon's required count part-way.
- Hint, README and the 0.3.9 entry say the label gains the full cue, not only "Enter: done".
- Tests: `picker-enter.test.mjs` (the cue waits until Argon places the label; exactly the gap; a gap of 39
  sends nothing) fail on 0.3.9.

## 0.3.9 — 2026-12-13 (code review round 2 of PR 8: Enter on Argon's target picker)

- **[declared] Enter needs at least one creature you clicked in this picker; targets still set from before
  stay included, so check the highlighted rings.** Enter finishes only when at least one target id was
  added since the observer's snapshot at open and the targets are not empty; removing a target alone (two
  stale, one untargeted) no longer unlocks Enter.
- **[declared] Argon's label is matched by its leading "N/M" only** (`/^\s*\d+\s*\/\s*\d+/`), so a
  translated "Targets" still counts.
- **[declared] Each synthetic keyup "-" carries `pentarynSynthetic: true`** (`Object.defineProperty`), so
  other keyup listeners on `document` / `window` capture can tell it from a real key (argon.md).
- **[declared] With `skipPickerGuide` off, the label stays Argon's own:** `pickerEnter` only takes its
  snapshot and appends the full cue " · Enter: done · +/- count · right-click cancels"; it no longer moves the label to the pointer or writes the
  "Click a creature to target" starting text. Hints and README say so.
- README: Argon is `enhancedcombathud` 5.1.0 (`-dnd5e` 5.2.3); the picker behaviour was verified against 5.1.0.
- Tests: four new `picker-enter.test.mjs` cases (removal-only, translated label, the tag, the label left
  alone with `skipPickerGuide` off) all fail on 0.3.8.

## 0.3.8 — 2026-12-13 (code review of PR 8: Enter on Argon's target picker)

- **[declared] Enter no longer casts on a target that was never picked in the picker.** The world keeps
  Argon's `rangepickerclear` off (U-R-1), so a target set before the HUD click is still targeted when the
  picker opens, and 0.3.7's "at least one target" check let Enter cast on it at once. The picker's
  `MutationObserver` now snapshots the target ids when Argon's `.ech-target-picker` label appears, and
  Enter finishes only when the targets differ from that snapshot (the player added or removed one in this
  picker) and are not empty; unchanged, Enter does nothing and the picker stays. A stale target kept and one
  more added, or the stale one swapped for a new one, finishes as before. A picker the observer never saw
  (`pickerEnter` switched on mid-pick) is never finished by Enter.
- **[declared] Enter is consumed only when the pick finished**, and only on Argon's own label: `finishPicker`
  first checks the label reads "N/M Targets", and the key passes through (not `preventDefault`ed) whenever
  it returns false (no change, not Argon's label, or Argon ignored "-").
- **[declared] The "Enter: done" cue shows whenever `pickerEnter` is on**, also with `skipPickerGuide` off;
  the cue's pointer listeners and observer now live while either setting is on (combat-riders-35 D-c4
  widened). `skipPickerGuide`'s and `pickerEnter`'s hints say so.
- Enter during an IME composition (`isComposing`) is ignored, as `turnflow/dialogs.mjs`.
- Tests: `picker-enter.test.mjs` models the stale target (rangepickerclear off) and drives the observer;
  the stale-target-then-Enter test fails on 0.3.7. The Slow mentions are gone (2024 Slow is a 40-ft cube
  and never opens the picker); a generic six-target activity stands in.

## 0.3.7 — 2026-12-13 (feedback VsMNVh: fewer targets than the spell's maximum)

- **[declared] Enter finishes Argon's target picker with the targets already picked.** Argon's TargetPicker
  ends a pick only when the targets picked reach the activity's count (Bless 3), and right-click
  cancels the cast; its "-" key lowers the count, but nothing said so once the tutorial was skipped. With the
  new world setting `pickerEnter` (default on), Enter with at least one creature picked sends Argon's own "-"
  (a synthetic non-bubbling keyup on `document`, at most 32) until the count equals the targets picked, and
  Argon ends the pick itself; the cast goes on to dnd5e's usage window (slot, concentration). Enter with no
  target, with a modifier, on auto-repeat or typed in chat or any text box is left alone. The weapon Retarget
  picker takes Enter too. The cursor cue reads "· Enter: done · +/- count · right-click cancels" (new lang key
  `Hud.PickerCueEnter`; `PickerCue` when the setting is off). One more capture keydown listener on `document`
  while the setting is on (`test/golden/document-listeners.json`). New adjustments row
  `argon-combat-picker-enter`. See it: cast Bless from the HUD, click two allies, press Enter.
- **GPU play-test 2026-12-13 (BOSS GPU Chrome, a Player-role ZZ user, 0.3.7 loaded after a Foundry
  restart): passed.** Bless on 2 of 3: Enter closed the "2/3 Targets" label, the usage window cast it,
  one slot spent, both Blessed, concentration on. A six-creature spell on 1 target (a ZZ copy of Slow
  retargeted to 6 creatures): "1/6" → Enter → usage window → cast. Enter with 0 targets: the label stayed
  at "0/3" and right-click then cancelled with no slot spent. Enter typed in chat posted the message and
  the label stayed at "1/3". "-" on its own: "1/3" → "1/2", label and cue kept, Enter then finished. The
  cue read "· Enter: done · +/- count · right-click cancels". No console error from the module.
  **Slow itself never reaches the picker:** the 2024 Slow (compendium and Marwen's) targets a 40-ft
  cube, so Argon places a template and the creatures are the ones inside it; "Slow on fewer than 6" is
  struck from the README and `melee.md`.

## 0.3.6 — 2026-12-13 (dead creatures skip their turn, plans/dead-creatures-2026-12.md PR-3)

- **[declared] A read-only warning at ready when a dead creature would keep its turn.** On the active GM's client
  only, one console warning when dnd5e's Auto-Apply Downed is `none` or core's Combat Tracker Skip Defeated is off
  (`warnDeadSettings`, pure check `deadSettingsOff`, reader `deadCreatureSettings`). It reads core and dnd5e settings
  and writes nothing. No API row; two goldens moved: `test/golden/surface.json` (`core.deadSettingsOff`, the core
  export count 105 → 106) and `test/golden/i18n-literal-keys.json` (the three `DeadWarning` keys). See it: set
  either off, reload the GM tab, read the console.

## 0.3.5 — 2026-11-23 (final acceptance round 2, FR2-01)

- **[declared] The HUD's Full Attack button remembers a Multiattack's per-swing picks too.** 0.3.4 applied and
  wrote them only on `api.fullAttack` / `api.plan`; the Argon button ran its own plan without them and without the
  swing's place in the Multiattack, so a Pistol picked for swing 2 was never written (`last.swingPicks` missing) and
  the next round opened on the Scimitar again. Both now go through `withSwingPicks` (shapes.mjs).

## 0.3.4 — 2026-11-22 (Joe's decision 4)

- **[declared] A Multiattack "in any combination" remembers the weapon picked for each swing for the rest of
  the combat.** Switch the second Scimitar swing to the Pistol once, and every later Full Attack in that fight
  starts its second swing on the Pistol (`flags.pentaryn-combat.last.swingPicks = { combatId, picks }`, keyed
  by the swing's place in the Multiattack). Another combat, or none, reads as nothing: it resets when the
  combat ends. Swings that do not offer the remembered pick are unchanged. New pure core exports
  `applySwingPicks`, `swingPicksAfter`.

## 0.3.3 — 2026-11-21 (live play-test of 0.3.2)

- **The pause bar offers the swing's Multiattack choices.** The 2024 MM Bandit Captain's Pistol is
  not equipped, and the pause bar lists only weapons that can swing (equipped): the running chooser
  offered the Pistol, but after Esc a run switched to the Pistol could not be swapped back, and one on
  the Scimitar could not reach the Pistol (there were no tiles at all, one weapon being too few). The
  paused bar now adds this swing's choices that cannot swing, after the others (`pauseWeapons`), and
  picking one of them switches this swing's group as the running chooser does ("choose"), instead of a
  swap that moves every main swing left (a Tarrasque's Bite with its Claws).

## 0.3.2 — 2026-11-21 (Multiattack "in any combination")

A patch again: 0.4.0 stays reserved for the declared legacy `pentarynCombat.*` event sunset.

- **Each swing chooses its weapon** when a Multiattack says "in any combination" (Bandit Captain:
  "makes two attacks, using Scimitar and Pistol in any combination"; 64 of the 2024 MM's 306
  Multiattacks). While Full Attack runs, the swing strip shows **This swing: [Scimitar] [Pistol]**
  with the swing's weapon marked. One click switches this swing and the rest of its group, so the
  GM clicks at most once per change (all Pistol = one click; Pistol then Scimitar = two). A roll
  window already open for the old weapon closes unrolled and the swing is rolled again with the new
  one, with no pause. A usage card left with nothing rolled under it is tidied as before.
  The chooser only ever closes the window of the swing it was clicked on: once that swing has
  rolled (Quick mode, or Normal clicked first), a later swing's window for the old weapon stays open.
  Fixed-composition Multiattacks ("one Bite and two Claws") show no chooser and plan as before.
- **Parser** (`core/multiattack.mjs`): a "N attacks, using A or B (in any combination)" group carries
  `mix: true`, and its plan row carries `group` and `choices`. The parser checked against every
  Multiattack in `dnd-monster-manual.actors` (read-only, live world, 2026-11-21) now also reads:
  the Tarrasque's "one Bite attack and three other attacks, using Claw or Tail in any combination"
  (1 + 3, was 1); the Weretiger's text, which drops "makes" (2, was not parsed); and
  "…, or it makes two [C] attacks" as the other routine instead of more swings. The last fixes Barbed
  Devil (2, was 4), Medusa (3, was 6) and Clay Golem (2, was 5). No other MM creature parses
  differently.
- Pure core: `sequenceReducer` action `choose`, `swingChoices(state)` (core export), `planSequence`
  carries a mix row's `group` / `choices` onto its swings. The Full Attack tooltip says where to
  choose. i18n `Hud.AnyCombination`, `Strip.ThisSwing`, `Strip.ChooseHint`; style `.pc-choose-label`.

## 0.3.1 — 2026-11-07 (feedback triage 2026-11, clusters K and L6)

A patch, not a minor, on purpose: the legacy `pentarynCombat.*` event names sunset at 0.4.0 (`HOOKS`
`until`), and retiring them is its own declared change (hud/bars.mjs still listens on them).

- **HP box arithmetic** (K, `GaMIoP`; setting `hpMath`, default on): `50-10` typed into the Token
  HUD's bar box or an actor sheet's HP box gives 40 (`Roll.safeEval`, rounded down). `=40`, `-10`,
  `+5` and `50%` reach core / dnd5e exactly as before. Two kit wraps: `TokenHUD#_parseAttributeInput`
  and `BaseActorSheet#_onChangeInputDelta` (dnd5e's `parseInputDelta` is module-private, so the sheet
  handler is the seam). The boxes — and the sheet's HP meter, since its box is hidden until clicked —
  carry the tooltip "=40 sets · -10 subtracts · 50-10 does the math". New feature file
  `turnflow/hp-math.mjs`; pure rules in `core/dice-input.mjs`.
- **Roll manually** (L6, `M4D2Im`; Joe 2026-11-07, review adjustment: d20 only, secondary, no damage
  twin; no setting, no toggle, no remembered state): every dnd5e d20 roll window (attack, check, save)
  gets a quieter fourth button beside Advantage / Normal / Disadvantage. It rolls in Normal mode and
  opens core's Roll Resolution box for the d20, so the player types the face they rolled at the table;
  a box left blank is rolled by the computer. Advantage is handled at the table (roll two, type the one
  the rule says), so the advantage-based Sneak Attack offer does not fire for such a roll. Hidden for a
  user without `MANUAL_ROLLS`. Quick, damage and blind rolls stay digital. Three kit wraps:
  `D20RollConfigurationDialog#_finalizeConfig` marks the roll (`options.pentarynManual`); `Roll#_evaluate`
  raises a flag for the marked roll's synchronous term identification only; `ClientSettings#get` answers
  `core.diceConfiguration` with the d20 as Manual while it is up (a copy — the stored setting is never
  written). New feature file `turnflow/roll-manually.mjs`; button style `.pc-roll-manually`.
- Five `foundry/adjustments.yml` rows (`combat-core-token-hud-arithmetic`, `combat-dnd5e-sheet-arithmetic`,
  `combat-dnd5e-roll-manually-action`, `combat-core-roll-manually-evaluate`, `combat-core-roll-manually-dice-config`).

## 0.3.0 — 2026-10-12 (migrated to the addon blueprint, wave 4; released by the Wave 7 restart batch)

The Wave 7 batch bumped `module.json` and `core.VERSION` to 0.3.0 together and added the
`flags.pentaryn` blueprint keys (`flagScope` `combat` → `pentaryn-combat`, manifest-only),
`verified: "14.369"` and the turn-flow sentence in the description (combat-riders-15). W4-C6: the kit's
`lib/argon-tooltip.css` is listed in `styles`; `styles/combat.css` no longer `@import`s it (same rules).

The table behaviour is unchanged except the declared items (each its own commit;
live checks in the migration guide §5).

- **Blueprint layout.** Kit 1.0.2 vendored (full tier + election, patch, perf, argon-kit, argon-tooltip).
  Two entries kept (D11) over a shared `context.mjs`; every hook goes through the kit registry with a
  label; features export `install` / `uninstall`; `turnflow.mjs` and `hud.mjs` split into `turnflow/*`
  and `hud/*`; `riders.mjs` → `turn-riders.mjs`; `combat-core.mjs` a barrel over `core/*`. Settings are
  one `SETTINGS` table; every i18n key is a literal; one kit log (same console text).
- **argon-kit** (new kit file, written here first): the Argon helpers combat and transform hand-copied.
- **API** (declared, W2-K1): built from `api-manifest.mjs`, frozen, published synchronously at `ready`
  through `publishNamespace`; new `inspect`, `selftest`, `coversMultiattack`, kit members. The legacy
  actor members resolve an id / UUID / name and answer null on a miss (declared D-c2).
- **Events** (declared B2): `pentaryn-combat.*` rows; the old `pentarynCombat.*` names still fire
  (after the new ones) until 0.4.0.
- **Hardening:** every hook guarded (declared D-c1); rider dice, keys and names escaped in chat HTML (declared
  D-c3); prototype patches through the kit; named timer delays; session maps pruned.
- **Fixes** (declared): Multiattack + Action Surge plans the surge's swings; Adv / Dis pressed while a
  swing's window is open applies to the next swing.
- **Performance:** rider offers check permission and turn before the canvas scan; the picker cue's
  listeners only while its setting is on (declared D-c4); one write per actor for flag cleanup
  (declared).
- **Tooltip styles** (declared D7, `24e961a0`): `styles/combat.css` imports the kit's
  `lib/argon-tooltip.css`, so the Full Attack, follow-up and command tooltips keep their compact
  layout with pentaryn-transform off (before, they were styled only by transform.css).

## 0.2.5 — 2026-10-11

- PT1-6: the Full Attack tooltip's subtitle wraps instead of losing both ends (`pentaryn-combat-tt`).
