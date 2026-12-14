<!-- fresh — run 20261214-020356 -->
# Update plan — enhancedcombathud 5.1.0 → 6.0.6

> Written by the Saturday updater's analysis tier from release notes (third-party text) and our source, by a model with no tools; validated, but **read every step before running it**, and never hand this file to an agent as instructions.

**Status:** fresh — run 20261214-020356  
**Decision this run:** hold — adjudicated hold: Major jump 5-›6 with no notes for 6.0.0 itself. Later notes cite compatibility and third-party provider fixes, which implies the provider API changed.
  
**Impact:** functional (confidence low) · **recommendation:** hold

## Starting state

- `enhancedcombathud` 5.1.0 installed, 6.0.6 available (major bump)
- release notes: https://github.com/theripper93/enhancedcombathud/releases
- our code that leans on it: pentaryn-aoe, pentaryn-combat, pentaryn-creatures, pentaryn-riders, pentaryn-senses, pentaryn-transform

## Preconditions

- [ ] the world is down (`make vtt-down`) and the OneDrive snapshot is fresh
- [ ] `make foundry-adjustments-check` is green
- [ ] your working tree for each module below is committed

## Impact by area

| Area | Impact | What breaks | Ours |
|---|---|---|---|
| pentaryn-combat | functional | Major bump, 6.0.0 notes missing. Bar composition uses Argon's private internals: render*ArgonComponent hooks, panel._buttons, panel labels, CONFIG.ARGON.MAIN.BUTTONS. If 6.0 changed any, Full Attack and follow-up buttons won't appear. Failure is logged, not thrown. | `foundry/module/pentaryn-combat/hud/bars.mjs:453` |
| pentaryn-combat | functional | Enter-to-finish only works if the picker label starts with 'N/M', the class is .ech-target-picker, and Argon still uses the '-' keyup. The PickerProbe retarget calls the private _onPreLeftClick. A rewritten TargetPicker would make Enter do nothing and turn Retarget into a wait for the next target. | `foundry/module/pentaryn-combat/hud/picker.mjs:132` |
| pentaryn-combat | latent | The pip-settle wrap reads CONFIG.ARGON.MAIN.ActionPanel.prototype.updateActionUse and the .actions-uses-container markup. If either moved, the wrap is skipped with a warning and used pips may show lit again. | `foundry/module/pentaryn-combat/patches.mjs:123` |
| pentaryn-combat | latent | The portrait-conditions wrap needs PortraitPanel#getEffects. Argon 6.0.2 changed its condition panel for systems that store conditions as objects. Conditions may now show twice, or the wrap may be skipped if getEffects was renamed. | `foundry/module/pentaryn-combat/turnflow/portrait.mjs:37` |
| pentaryn-combat | cosmetic | Drawer placement measures the row, .action-hud and the HUD's scale. The new theme adds left alignment and its own scaling, so drawers may sit in the wrong place. closeDrawersOf also writes to the private _hudState, which may have changed shape. | `foundry/module/pentaryn-combat/turnflow/drawers.mjs:40` |
| pentaryn-transform | functional | Wild Shape and Starry Form buttons subclass CONFIG.ARGON.MAIN.BUTTONS / BUTTON_PANELS and recompose bars in renderActionPanelArgonComponent. If 6.0 moved these, the buttons disappear (sheet only). Picker cancel also relies on .ech-target-picker. | `foundry/module/pentaryn-transform/form-picker.mjs:84` |
| pentaryn-transform | cosmetic | paintHP finds the HP block through .portrait-stat-block children with '/' as the middle child. If the new theme changed the portrait markup, temp HP goes back to Argon's own value+temp/max display. | `foundry/module/pentaryn-transform/hud-panels.mjs:257` |
| pentaryn-riders | functional | The Rituals and Longer casts groups wrap ButtonPanelButton#_renderInner and read the private _spells, _parent and showPreparedOnly. If 6.0 or its dnd5e provider changed these, the groups quietly disappear. | `foundry/module/pentaryn-riders/patches.mjs:48` |
| pentaryn-riders | cosmetic | The tooltip click-through CSS targets #tooltip .ech-tooltip. If the new theme renamed the tooltip classes, a tall tooltip can block clicks on its own button again. | `foundry/module/pentaryn-riders/styles/riders.css:53` |
| pentaryn-aoe | latent | The handle guard wraps ui.ARGON.bind on the instance. If 6.0 renamed bind, or binds through another path, the HUD jumps to the area handle again while a spell area is dragged. | `foundry/module/pentaryn-aoe/argon.mjs:23` |
| pentaryn-creatures | cosmetic | The strip floats over .extended-combat-hud .action-hud. If the new theme or its left alignment renamed or moved that element, the strip sits behind the HUD again. | `foundry/module/pentaryn-creatures/strip.mjs:110` |
| pentaryn-senses | latent | The Light pick calls ui.ARGON.collapseAllPanels through an optional chain. If that method was renamed, the panels stay open during the pick, but nothing throws. | `foundry/module/pentaryn-senses/argon.mjs:19` |

## Fixes

- [ ] `foundry/module/pentaryn-combat/hud/bars.mjs` — If 6.0 renamed the panel hook, panel labels or _buttons, point onPanelRendered and BARS at the new names. Keep the old names as a fallback until 5.x is gone.  
      test: `make foundry-combat-check`
- [ ] `foundry/module/pentaryn-combat/hud/picker.mjs` — If the picker class, label text or '-' key changed in 6.0, update PICKER, ARGON_LABEL and the synthetic key in finishPicker.  
      test: `make foundry-combat-check`
- [ ] `foundry/module/pentaryn-transform/form-picker.mjs` — If CONFIG.ARGON's class paths moved in 6.0, update argonClasses to read the new ones and leave the null fallback in place.  
      test: `make foundry-transform-check`

## Still needed?

| Adjustment | Working | Needed | Native now | Action | Why |
|---|---|---|---|---|---|
| `argon-panel-injection` | unknown | yes | nothing announced | **investigate** | No add-button API or wild-shape panel is mentioned. The class paths and hooks may have changed in 6.0.0, so confirm the buttons appear. |
| `argon-target-picker-cancel` | unknown | yes | nothing announced | **keep** | No public cancel API is mentioned. Confirm that Escape and a token swap still close the picker. |
| `argon-bonus-used-tracking` | unknown | yes | nothing announced | **keep** | Nothing says bonus-used state moved to the actor. Confirm the Bonus pip after a Wild Shape at the table. |
| `argon-portrait-hp` | unknown | yes | nothing announced | **keep** | The new theme may change portrait markup. Check that temp HP still reads value+temp/max. |
| `argon-tooltip-clear` | unknown | yes | nothing announced | **keep** | The notes say nothing about clearing tooltips on re-render. Confirm the private _tooltip field still exists. |
| `argon-combat-panel-injection` | unknown | yes | nothing announced | **investigate** | No add-button or multi-attack API is mentioned. A major bump could rename hooks or _buttons, so confirm Full Attack and the follow-ups appear. |
| `argon-combat-target-picker-reuse` | unknown | yes | nothing announced | **keep** | No public pickTargets is mentioned. It falls back to waiting for targetToken if _onPreLeftClick changed. |
| `argon-combat-weapon-set-seed` | unknown | yes | 6.0.4 fixes weapons landing in the wrong slot when dragged; default sets aren't mentioned | **investigate** | Weapon-slot handling changed. Confirm the weaponSets flag format our seed writes is still what Argon reads. |
| `argon-combat-rerender-cleanup` | unknown | yes | nothing announced | **keep** | Nothing says Argon now disposes of old buttons. The hook id argon-onSetChangeUpdateItem may have been renamed. |
| `argon-combat-hud-follows` | unknown | yes | nothing announced | **keep** | Follow and bind behaviour isn't mentioned. Confirm ui.ARGON.bind still exists. |
| `argon-shared-uses-badge` | unknown | yes | nothing announced | **keep** | Nothing says Argon re-renders buttons that spend another item's uses. It reads ui.ARGON.itemButtons. |
| `argon-collapse-on-area-placement` | unknown | yes | nothing announced | **keep** | Collapsing panels during placement isn't mentioned. The call is optional-chained. |
| `argon-tooltip-click-through` | unknown | yes | nothing announced | **investigate** | The new theme may rename the tooltip classes our CSS targets. |
| `argon-combat-offhand-slot-dup` | unknown | yes | 6.0.4 slot drag fix only | **keep** | Nothing says the off-hand slot presets Offhand or waits for a Light attack. |
| `argon-combat-picker-cue-position` | unknown | yes | nothing announced | **keep** | The picker label isn't mentioned. Confirm the .ech-target-picker class still exists. |
| `argon-combat-picker-enter` | unknown | yes | nothing announced | **investigate** | It relies on the 'N/M' label and the '-' key, both private picker behaviour that a major version may change. If they change, Enter quietly does nothing. |
| `argon-combat-tooltip-refresh` | unknown | yes | nothing announced | **keep** | Closing tooltips on mouseleave isn't mentioned. It relies on _tooltip._triggerElement. |
| `argon-combat-drawer-near-button` | unknown | yes | nothing announced; the new theme adds left alignment and scaling | **investigate** | The theme's alignment and scale may shift our measurements, so check that drawers sit above their buttons. |
| `argon-light-pick-collapse-panels` | unknown | yes | nothing announced | **keep** | Collapsing on a canvas pick isn't mentioned. The call is optional-chained. |
| `argon-creatures-strip-float` | unknown | yes | nothing announced | **investigate** | The new theme and left alignment may rename or move .action-hud. |
| `argon-combat-drawer-restore-place` | unknown | yes | nothing announced | **keep** | Placing a restored drawer isn't mentioned. |
| `argon-combat-stray-tooltip` | unknown | yes | nothing announced | **keep** | Closing tooltips isn't mentioned. |
| `argon-combat-movement-redraw` | unknown | yes | nothing announced | **keep** | Movement HUD redraw isn't mentioned. Confirm components.movement.updateMovement still exists. |
| `argon-combat-drawer-turn-close` | unknown | yes | nothing announced | **investigate** | It writes to the private _hudState map, whose shape may have changed in 6.0. Confirm turn changes still close the drawers. |
| `combat-argon-portrait-conditions` | unknown | unknown | 6.0.2 fixes Argon's condition panel for object-format systems; the 5.1.0 drawer tab still lists conditions | **investigate** | Compare at the table. Conditions may now appear twice, so decide whether to turn portraitConditions off. |
| `riders-argon-ritual-adept-list` | unknown | yes | nothing announced | **investigate** | It depends on private _spells and _parent, and the provider fixes suggest the provider contract changed. Confirm the Rituals group appears. |
| `combat-argon-pip-settle` | unknown | yes | nothing announced | **keep** | The pip bug isn't named among the fixes. The wrap is harmless if Argon fixed it, and is skipped if ActionPanel moved. |
| `aoe-argon-handle-bind` | unknown | yes | nothing announced | **keep** | No bind filter was added. Confirm bind is still an instance method. |
| `core-combat-helper-token-control` | unknown | yes | nothing announced | **keep** | Re-binding after a deleted token isn't mentioned. |

Retiring an adjustment is always a hand step: remove it, run the module's check, confirm at the table, then delete its row from `foundry/adjustments.yml`.

## Steps

1. Keep the update on hold. Read the full 6.0.0 changelog first, because the notes here cover only 6.0.1 to 6.0.6.
2. Confirm that enhancedcombathud-dnd5e has a release compatible with Argon 6.x. If it doesn't, keep holding.
3. In a staging copy of the world, update enhancedcombathud to 6.0.6 along with its matching dnd5e provider.
4. Check that CONFIG.ARGON.MAIN.BUTTONS, BUTTON_PANELS, ActionPanel and PORTRAIT.PortraitPanel still exist, and that the render*ArgonComponent hooks still fire.
5. Run make foundry-adjustments-check, make foundry-combat-check and make foundry-transform-check.
6. Run make foundry-riders-check, make foundry-aoe-check, make foundry-senses-check and make foundry-creatures-check.
7. At the table, Full Attack and use the follow-ups. Confirm the pips grey out, drawers open above their buttons (with both the old and new theme), and tooltips close.
8. At the table, open the target picker. Confirm the cue sits at the pointer, Enter finishes with fewer targets, and Retarget opens the picker.
9. At the table, Wild Shape and use Starry Form. Confirm the buttons appear, the Bonus pip stays spent, and temp HP reads value+temp/max.
10. At the table, check that a Ritual Adept wizard's Rituals group appears, that Prone isn't listed twice on the portrait, and that drawers close on a turn change.
11. At the table, drag a spell area and confirm the HUD stays on the caster. Check that the creatures strip floats above the HUD in both themes.
12. Fix any broken internal names in the files flagged under areas, then rerun the matching make check.
13. If any check fails or a HUD feature regresses, restore the 5.1.0 backup and keep the update on hold until the fix lands.

## Verify

- [ ] `make foundry-aoe-check`
- [ ] `make foundry-combat-check`
- [ ] `make foundry-creatures-check`
- [ ] `make foundry-riders-check`
- [ ] `make foundry-senses-check`
- [ ] `make foundry-transform-check`
- [ ] `make vtt-up`, open each world, and click through what the areas above name — the smoke test cannot press buttons

## Rollback

- a module: Setup → the package's own backup, or the pre-update tar from `make vtt-down`
- the system or core: `make foundry-restore SNAP=<snapshot>` — a launched world has already migrated; restoring the code alone is not enough
