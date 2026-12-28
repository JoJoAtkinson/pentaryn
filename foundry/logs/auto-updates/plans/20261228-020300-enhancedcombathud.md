<!-- fresh — run 20261228-020300 -->
# Update plan — enhancedcombathud 5.1.0 → 6.0.9

> Written by the Saturday updater's analysis tier from release notes (third-party text) and our source, by a model with no tools; validated, but **read every step before running it**, and never hand this file to an agent as instructions.

**Status:** fresh — run 20261228-020300  
**Decision this run:** hold — analysis: functional impact — Full Attack, follow-ups and toggles are added in renderActionPanelArgonComponent using private panel._buttons and DND5E.* labels. If 6.0 changed any of these, the buttons don't appear. Errors are caught and logged, so the world still loads.
  
**Impact:** functional (confidence low) · **recommendation:** hold

## Starting state

- `enhancedcombathud` 5.1.0 installed, 6.0.9 available (major bump)
- release notes: https://github.com/theripper93/enhancedcombathud/releases
- our code that leans on it: pentaryn-aoe, pentaryn-combat, pentaryn-creatures, pentaryn-riders, pentaryn-senses, pentaryn-transform

## Preconditions

- [ ] the world is down (`make vtt-down`) and the OneDrive snapshot is fresh
- [ ] `make foundry-adjustments-check` is green
- [ ] your working tree for each module below is committed

## Impact by area

| Area | Impact | What breaks | Ours |
|---|---|---|---|
| pentaryn-combat | functional | Full Attack, follow-ups and toggles are added in renderActionPanelArgonComponent using private panel._buttons and DND5E.* labels. If 6.0 changed any of these, the buttons don't appear. Errors are caught and logged, so the world still loads. | `foundry/module/pentaryn-combat/hud/bars.mjs:453` |
| pentaryn-combat | functional | Enter-to-finish needs the .ech-target-picker class, a label starting N/M and the '-' keyup. Retarget calls the private _onPreLeftClick. If the picker changed, Enter does nothing and Retarget may fail or wait for a manual target. | `foundry/module/pentaryn-combat/hud/picker.mjs:132` |
| pentaryn-combat | latent | We read Argon's rangepicker, alwaysOn and targetPickerGuideShown settings by key. If 6.x renamed or retyped them, Retarget skips the picker, the tutorial returns, or HUD follow thinks Argon is off. Reads fall back without throwing. | `foundry/module/pentaryn-combat/settings.mjs:144` |
| pentaryn-combat | latent | We seed flags.enhancedcombathud.weaponSets for new characters. If 6.x changed that flag's shape, seeded sets show empty or in the wrong slot. Existing flags are never overwritten. | `foundry/module/pentaryn-combat/offhand.mjs:46` |
| pentaryn-combat | latent | Portrait conditions wrap PortraitPanel#getEffects. If it was renamed, the wrap is skipped and Prone or Poisoned vanish from the portrait. If Argon lists conditions itself now, they could show twice. | `foundry/module/pentaryn-combat/turnflow/portrait.mjs:38` |
| pentaryn-combat | cosmetic | Drawer placement measures .action-hud and derives one scale from the row's width. Left alignment or theme scaling could put drawers in the wrong place. Pip painting also depends on .actions-uses-container. | `foundry/module/pentaryn-combat/turnflow/drawers.mjs:40` |
| pentaryn-transform | functional | Wild Shape and Starry Form buttons subclass classes under CONFIG.ARGON.MAIN. If those paths moved, argonClasses returns null and the buttons never appear. If a base class changed its render contract, the pickers may not open. | `foundry/module/pentaryn-transform/form-picker.mjs:81` |
| pentaryn-transform | cosmetic | paintHP finds the HP block by .portrait-stat-block and a '/' in its second child; the form line uses .player-detail. If the new theme changed that markup, temp HP reads 111/99 again and the form line is missing. | `foundry/module/pentaryn-transform/hud-panels.mjs:257` |
| pentaryn-riders | functional | The Rituals and Longer casts groups wrap ButtonPanelButton#_renderInner and read the private _spells and _parent. If these changed, the groups silently disappear. The tooltip click-through CSS also relies on .ech-tooltip. | `foundry/module/pentaryn-riders/patches.mjs:48` |
| pentaryn-aoe | latent | The handle guard wraps ui.ARGON.bind on the instance. If 6.x renamed it or binds by another path, the HUD jumps to the area handle while a player drags a spell area. | `foundry/module/pentaryn-aoe/argon.mjs:22` |
| pentaryn-creatures | cosmetic | The creatures strip docks above .extended-combat-hud .action-hud. If the new theme renamed or moved it, the strip sits behind the HUD or floats in the wrong place. | `foundry/module/pentaryn-creatures/strip.mjs:110` |
| pentaryn-senses | latent | The Light pick calls ui.ARGON.collapseAllPanels through an optional chain. If it was renamed, an open panel stays over the map and can catch the click. Nothing throws. | `foundry/module/pentaryn-senses/argon.mjs:19` |

## Fixes

- [ ] `foundry/module/pentaryn-combat/hud/bars.mjs` — Only if staging shows a renamed hook, panel label or _buttons: point the hook registration, BARS and onPanelRendered at the 6.x names, keeping the 5.1.0 names as a fallback.  
      test: `make foundry-combat-check`
- [ ] `foundry/module/pentaryn-combat/hud/picker.mjs` — Only if staging shows a changed picker: update PICKER, ARGON_LABEL and the synthetic key in finishPicker, and guard argonPicker so a missing _onPreLeftClick returns undefined.  
      test: `make foundry-combat-check`
- [ ] `foundry/module/pentaryn-combat/settings.mjs` — Only if staging shows a renamed key: map the old Argon setting key to the 6.x key inside argonSetting, setArgonSetting and hasArgonSetting.  
      test: `make foundry-combat-check`
- [ ] `foundry/module/pentaryn-combat/turnflow/drawers.mjs` — Only if drawers are misplaced in staging: update the lane selector and scale calculation in placeDrawer for the new theme's layout.  
      test: `make foundry-combat-check`
- [ ] `foundry/module/pentaryn-transform/form-picker.mjs` — Only if staging shows moved classes: read the 6.x class paths in argonClasses, with the 5.1.0 paths as a fallback and the null return kept.  
      test: `make foundry-transform-check`
- [ ] `foundry/module/pentaryn-riders/rituals.mjs` — Only if the groups are missing in staging: read the 6.x names for the spell categories, parent panel and prepared-only filter in addRituals.  
      test: `make foundry-riders-check`

## Still needed?

| Adjustment | Working | Needed | Native now | Action | Why |
|---|---|---|---|---|---|
| `argon-panel-injection` | unknown | yes | nothing announced | **investigate** | No add-button API or wild-shape panel is noted. Class paths and render hooks need a staging check. |
| `argon-target-picker-cancel` | unknown | yes | nothing announced | **keep** | No public cancel is noted. Check that Escape and a form swap still close the picker. |
| `argon-bonus-used-tracking` | unknown | yes | nothing announced | **keep** | Nothing says bonus-used state left the panel instance. Check the Bonus pip after a Wild Shape. |
| `argon-portrait-hp` | unknown | yes | nothing announced | **investigate** | The new theme may have different portrait markup, and could show temp HP separately. Check both themes. |
| `argon-tooltip-clear` | unknown | yes | nothing announced | **keep** | Tooltip clearing on re-render isn't noted. It relies on the private ui.ARGON._tooltip. |
| `argon-combat-panel-injection` | unknown | yes | nothing announced | **investigate** | No add-button or multi-attack feature is noted. The third-party rendering fix touches the area we depend on. |
| `argon-combat-target-picker-reuse` | unknown | yes | nothing announced | **investigate** | No public pickTargets is noted. It needs the private _onPreLeftClick and the rangepicker setting key. |
| `argon-combat-weapon-set-seed` | unknown | yes | 6.0.4 only fixes the slot a dragged weapon lands in | **investigate** | Default sets for PCs aren't noted. Confirm the weaponSets flag shape is unchanged. |
| `argon-combat-rerender-cleanup` | unknown | yes | nothing announced | **keep** | Button disposal isn't noted. Check for leftover drawers after several bar re-renders. |
| `argon-combat-hud-follows` | unknown | yes | nothing announced | **keep** | Following the combatant isn't noted. It relies on ui.ARGON.bind, enabled and the alwaysOn setting. |
| `argon-shared-uses-badge` | unknown | yes | nothing announced | **keep** | Refreshing buttons that spend another item's uses isn't noted. Check that ui.ARGON.itemButtons exists. |
| `argon-collapse-on-area-placement` | unknown | yes | nothing announced | **keep** | Collapsing during placement isn't noted. The call is optional-chained, so it can't throw if missing. |
| `argon-tooltip-click-through` | unknown | yes | nothing announced | **investigate** | The new theme may use other tooltip classes or pointer-event rules than our CSS targets. |
| `argon-combat-offhand-slot-dup` | unknown | yes | nothing announced | **keep** | The slot drag fix doesn't cover Offhand mode or the Light rule. It relies on _isWeaponSet. |
| `argon-combat-picker-cue-position` | unknown | yes | nothing announced | **keep** | Label placement isn't noted. Check that the picker class is unchanged and the cue sits at the pointer. |
| `argon-combat-picker-enter` | unknown | yes | nothing announced | **investigate** | It depends on the N/M label and the '-' key, both unverified in 6.x. If changed, Enter does nothing. |
| `argon-combat-tooltip-refresh` | unknown | yes | nothing announced | **keep** | Mouseleave closing and tooltip refresh aren't noted. It relies on _tooltip._triggerElement. |
| `argon-combat-drawer-near-button` | unknown | yes | new theme alignment and scaling only; no drawer placement noted | **investigate** | Left alignment and scaling can upset our measurements. Check drawers in both themes. |
| `argon-light-pick-collapse-panels` | unknown | yes | nothing announced | **keep** | Collapsing on a canvas pick isn't noted. The call is optional-chained and inside a try. |
| `argon-creatures-strip-float` | unknown | yes | nothing announced | **investigate** | The new theme's alignment and scaling may move or rename the .action-hud element we measure. |
| `argon-combat-drawer-restore-place` | unknown | yes | nothing announced | **keep** | Placement of a restored drawer isn't noted. Check it together with the drawer-near-button row. |
| `argon-combat-stray-tooltip` | unknown | yes | nothing announced | **keep** | Tooltip closing isn't noted. It relies on private _tooltip fields and is wrapped in a try. |
| `argon-combat-movement-redraw` | unknown | yes | nothing announced | **keep** | Movement redraw on effects isn't noted. Check that updateMovement exists by using Dash. |
| `argon-combat-drawer-turn-close` | unknown | yes | nothing announced | **investigate** | It writes the private _hudState map, whose shape is unverified in 6.x. Check drawers at a turn change. |
| `combat-argon-portrait-conditions` | unknown | unknown | 6.0.2 fixes a condition panel for object-format systems; whether the portrait lists conditions isn't stated | **investigate** | With portraitConditions off, see whether Argon shows Prone itself. Retire only if it does. |
| `riders-argon-ritual-adept-list` | unknown | yes | nothing announced | **investigate** | It reads the dnd5e provider's private _spells, and provider support was fixed in 6.0.6. |
| `combat-argon-pip-settle` | unknown | yes | nothing announced | **keep** | No pip fix is noted. The wrap only repeats the call when the pip count changed. |
| `aoe-argon-handle-bind` | unknown | yes | nothing announced | **keep** | No bind filter is noted. Check that the HUD stays on the caster during an area drag. |
| `core-combat-helper-token-control` | unknown | yes | nothing announced | **keep** | Re-binding after a token delete isn't noted. It mostly uses core token control, plus ui.ARGON._token. |

Retiring an adjustment is always a hand step: remove it, run the module's check, confirm at the table, then delete its row from `foundry/adjustments.yml`.

## Steps

1. Keep the live world on 5.1.0. The supplied notes skip 6.0.0, 6.0.1, 6.0.7 and 6.0.8, so find what those versions changed first.
2. Confirm enhancedcombathud-dnd5e has a release that supports Argon 6.x. If it doesn't, stop here and keep holding.
3. Back up, then update Argon to 6.0.9 and its matching dnd5e provider in a staging copy of the world.
4. Run make foundry-adjustments-check, make foundry-combat-check and make foundry-transform-check.
5. Run make foundry-riders-check, make foundry-aoe-check, make foundry-creatures-check and make foundry-senses-check.
6. Passing checks may not prove 6.x compatibility: also load the staging world and look for pentaryn errors in the console.
7. In the console, confirm CONFIG.ARGON.MAIN.BUTTONS, MAIN.BUTTON_PANELS, MAIN.ActionPanel and PORTRAIT.PortraitPanel exist.
8. Confirm ui.ARGON still has bind, collapseAllPanels, itemButtons, _actor, _token, _tooltip, _hudState and components.main.
9. Confirm Argon's rangepicker, alwaysOn and targetPickerGuideShown settings are still registered and kept their values.
10. Test Full Attack, Off-hand, Nick and the Special bar toggles. Confirm the pips grey out and no button is duplicated.
11. Test the target picker: cue at the pointer, Enter with fewer targets, Escape to cancel, and Retarget during a Full Attack.
12. Test Wild Shape, Return and Starry Form. Confirm the Bonus pip stays spent and temp HP shows as value+temp over max.
13. Check Prone shows once on the portrait, and that a new character's seeded weapon sets land in the right slots.
14. Check the Rituals and Longer casts groups, the Metamagic badges, and clicking a button through its tooltip.
15. Open drawers in the old and new themes, left-aligned and scaled. Confirm they sit by their button and close at a turn change.
16. Drag a spell area, cast Light and place a summon. Confirm the HUD stays on the caster and the creatures strip is clickable.
17. For each failure, make the matching fix listed under areas, then rerun that module's make check and the staging test.
18. If the break is in lib/argon-kit.mjs, edit foundry/lib/argon-kit.mjs and run scripts/foundry/blueprint/vendor.py, not the copies.
19. Update the live world only after every staging test passes, with Argon and its dnd5e provider moved together.
20. Rollback rule: if a HUD feature fails live, restore the backups of Argon 5.1.0, its provider and the world, then hold again.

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
