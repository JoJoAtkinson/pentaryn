<!-- fresh — run 20261130-020416 -->
# Update plan — enhancedcombathud-dnd5e 5.2.3 → 6.0.0

> Written by the Saturday updater's analysis tier from release notes (third-party text) and our source, by a model with no tools; validated, but **read every step before running it**, and never hand this file to an agent as instructions.

**Status:** fresh — run 20261130-020416  
**Decision this run:** hold — analysis recommends hold — Nothing confirmed. The special-action wraps find Argon's buttons by createChatMessage and by the package's i18n names, then wrap _onLeftClick per instance. If the major release renames these, the wraps are skipped without an error and Dash, Dodge and Hide stop spending the
  
**Impact:** none (confidence low) · **recommendation:** hold

## Starting state

- `enhancedcombathud-dnd5e` 5.2.3 installed, 6.0.0 available (major bump)
- release notes: https://github.com/theripper93/enhancedcombathud-dnd5e/releases
- our code that leans on it: pentaryn-combat, pentaryn-riders, pentaryn-transform

## Preconditions

- [ ] the world is down (`make vtt-down`) and the OneDrive snapshot is fresh
- [ ] `make foundry-adjustments-check` is green
- [ ] your working tree for each module below is committed

## Impact by area

| Area | Impact | What breaks | Ours |
|---|---|---|---|
| pentaryn-combat | none | Nothing confirmed. The special-action wraps find Argon's buttons by createChatMessage and by the package's i18n names, then wrap _onLeftClick per instance. If the major release renames these, the wraps are skipped without an error and Dash, Dodge and Hide stop spending the Action pip. | `foundry/module/pentaryn-combat/turnflow/action-buttons.mjs:109` |
| pentaryn-combat | none | The swing-pip override needs the prototype maxActions and currentActions getters and returns early when they are missing. If 6.0.0 makes them plain values, the Extra Attack pips quietly fall back to Argon's single pip. | `foundry/module/pentaryn-combat/hud/bars.mjs:35` |
| pentaryn-riders | none | Nothing confirmed. The Rituals and Longer casts groups read the private _spells, _parent and showPreparedOnly on the spell button. Each read is guarded, so a change would hide the groups without throwing. | `foundry/module/pentaryn-riders/rituals.mjs:69` |
| pentaryn-riders | none | The omen badge works out which activity a button stands for from isActivity and _item, with a fallback. If those fields change, the badge could mark the wrong omen. Nothing throws. | `foundry/module/pentaryn-riders/rest.mjs:278` |
| pentaryn-transform | none | Nothing confirmed. The seat-pip wrapper reads Argon's maxActions, which is null out of combat. If that inCombat check was among those removed, our fallback simply runs less often. The Wild Shape and Starry Form subclasses still need CONFIG.ARGON.MAIN.BUTTONS. | `foundry/module/pentaryn-transform/hud-panels.mjs:198` |

## Still needed?

| Adjustment | Working | Needed | Native now | Action | Why |
|---|---|---|---|---|---|
| `argon-panel-injection` | unknown | yes | nothing stated; no add-button API or transform panel is mentioned | **keep** | Major bump. Check at the table that subclassing the CONFIG.ARGON button classes still renders Wild Shape and Starry Form. |
| `argon-combat-panel-injection` | unknown | yes | nothing; no multi-attack button is mentioned | **keep** | Render hooks and the _buttons array are not mentioned. Confirm Full Attack and the follow-ups still appear. |
| `argon-combat-swing-pips` | unknown | yes | nothing; Extra Attack counting is not mentioned | **investigate** | Depends on the prototype pip getters, which a major version could change. It falls back silently. |
| `argon-combat-rerender-cleanup` | unknown | yes | nothing stated about disposing old buttons | **keep** | Best effort and wrapped in try. Watch for leftover drawers after a bar re-renders. |
| `argon-combat-special-actions` | unknown | yes | nothing; special actions still do not spend the Action | **investigate** | Finds buttons by createChatMessage and i18n names. A rewrite could rename either and silently skip the wrap. |
| `argon-combat-reaction-slot` | unknown | yes | nothing | **keep** | Depends on _isWeaponSet and _onLeftClick. Confirm the Opportunity Attack label and the Reaction pip spend. |
| `argon-shared-uses-badge` | yes | yes | nothing stated | **keep** | Uses only ui.ARGON.itemButtons and render(), and is guarded. |
| `argon-combat-offhand-slot-dup` | yes | yes | nothing | **keep** | A CSS toggle on _isWeaponSet slots. No change is mentioned. |
| `argon-combat-item-button-bonus-pip` | yes | yes | nothing | **keep** | Driven by dnd5e hooks plus Argon's isActionUsed and updateActionUse, which are not mentioned. |
| `argon-combat-item-button-spell-pips` | yes | yes | nothing; restoring pips on bind is not mentioned | **keep** | Same panel API as before. Confirm the pips repaint after a re-bind. |
| `argon-riders-long-casts` | unknown | yes | nothing; minute and hour spells are not mentioned | **keep** | Shares the _renderInner wrap with the Rituals list. Verify the two together. |
| `argon-combat-movement-redraw` | yes | yes | nothing stated | **keep** | Guarded by a typeof check on updateMovement. |
| `argon-riders-omen-badge` | unknown | yes | nothing | **keep** | Reads isActivity and _item, with a fallback. Confirm the badge on the Cosmic Omen button. |
| `riders-argon-ritual-adept-list` | unknown | yes | nothing; ritual listing is not mentioned | **investigate** | Reads the private _spells, _parent and showPreparedOnly. Removing checks could change the spell button. |
| `riders-argon-metamagic-no-picker` | unknown | yes | nothing | **keep** | A lazy, guarded wrap of the targets getter. If the getter is gone, the wrap is skipped. |
| `riders-argon-tooltip-item-rolldata` | yes | unknown | unknown whether rollData is passed now | **keep** | Adds rollData only when it is missing, so it is harmless either way. Check the Scorching Ray tooltip. |
| `dnd5e-riders-omen-die-decides` | yes | yes | nothing; the dnd5e dialog is not touched by this package | **keep** | The dialog part is dnd5e's. Only the HUD badge reads Argon. |

Retiring an adjustment is always a hand step: remove it, run the module's check, confirm at the table, then delete its row from `foundry/adjustments.yml`.

## Steps

1. Keep the package at 5.2.3 for now. It is a major bump with a one-line note.
2. In a test copy of the world, update enhancedcombathud-dnd5e to 6.0.0. Check its required core Argon and dnd5e versions and update those if needed.
3. Run make foundry-adjustments-check, make foundry-combat-check, make foundry-riders-check and make foundry-transform-check.
4. Load the world. Confirm the console shows no errors on ready and no HUD composition failed warnings.
5. With an Extra Attack character, check that Full Attack shows and the swing pips go 2, then 1, then 0.
6. Check that Dash, Dodge and Hide spend the Action pip and apply their effects, and that Dodging ends at the next turn start.
7. Check that the Reaction bar weapon reads Opportunity Attack and spends the Reaction, not the Action.
8. On a wizard's Cast Spell panel, check the Rituals and Longer casts groups. Check that a Metamagic button opens no target picker.
9. Check that Wild Shape and Starry Form appear on the Bonus bar and that a seated druid form shows its pips.
10. Check the Cosmic Omen badge on the HUD and the Scorching Ray tooltip, which should show 3 rays.
11. If everything passes, mark the package reviewed and apply it.
12. Rollback: if any check fails or a HUD feature misbehaves, restore the 5.2.3 backup and keep the package held.

## Verify

- [ ] `make foundry-combat-check`
- [ ] `make foundry-riders-check`
- [ ] `make foundry-transform-check`
- [ ] `make vtt-up`, open each world, and click through what the areas above name — the smoke test cannot press buttons

## Rollback

- a module: Setup → the package's own backup, or the pre-update tar from `make vtt-down`
- the system or core: `make foundry-restore SNAP=<snapshot>` — a launched world has already migrated; restoring the code alone is not enough
