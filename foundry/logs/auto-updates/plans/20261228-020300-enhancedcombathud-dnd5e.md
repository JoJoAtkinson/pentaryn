<!-- fresh — run 20261228-020300 -->
# Update plan — enhancedcombathud-dnd5e 5.2.3 → 6.1.3

> Written by the Saturday updater's analysis tier from release notes (third-party text) and our source, by a model with no tools; validated, but **read every step before running it**, and never hand this file to an agent as instructions.

**Status:** fresh — run 20261228-020300  
**Decision this run:** hold — analysis: safe only after a fix to our code (v1 holds; plan written)
  
**Impact:** latent (confidence medium) · **recommendation:** apply_after_fix

## Starting state

- `enhancedcombathud-dnd5e` 5.2.3 installed, 6.1.3 available (major bump)
- release notes: https://github.com/theripper93/enhancedcombathud-dnd5e/releases
- our code that leans on it: pentaryn-combat, pentaryn-riders, pentaryn-transform

## Preconditions

- [ ] the world is down (`make vtt-down`) and the OneDrive snapshot is fresh
- [ ] `make foundry-adjustments-check` is green
- [ ] your working tree for each module below is committed

## Impact by area

| Area | Impact | What breaks | Ours |
|---|---|---|---|
| pentaryn-combat | latent | Only if the GM turns on the new 2024-rules setting (default off): Hide rolls Stealth twice, once by Argon and once by us at DC 15, and the two results can disagree (Invisible against our hiding status). Disengage gets two turn markers. | `foundry/module/pentaryn-combat/turnflow/action-buttons.mjs:85` |
| pentaryn-combat | latent | With the 2024 setting on, the five new action buttons match none of our six known kinds, so we never record them. For an actor with 2+ swings, our pips read only the turn flag, so they stay lit and Full Attack still offers every swing after the Action is spent. | `foundry/module/pentaryn-combat/turnflow/action-buttons.mjs:112` |
| pentaryn-combat | latent | Nothing confirmed. Our wrap attaches only to buttons that have createChatMessage. If the speaker fix renamed or moved that method, the wrap silently stops: no Dash Speed, timed Dodge, Hide roll or swing count for Shove. | `foundry/module/pentaryn-combat/turnflow/action-buttons.mjs:109` |
| pentaryn-combat | latent | Nothing confirmed. Our pip code calls Argon's consumeActionEconomy and sets isActionUsed itself. Repeating the same spend is harmless, but a changed signature or a later spend by Argon could leave a pip wrong, mainly after an Opportunity Attack or an off-hand swing. | `foundry/module/pentaryn-combat/hud/pips-bar.mjs:22` |
| pentaryn-combat | latent | Argon now fills empty weapon sets for players, and our module has its own seeding rule. Both may write, and Argon's pick may win. With a set filled, Full Attack no longer asks which weapon to use the first time and may take Argon's choice. | `foundry/module/pentaryn-combat/combat-core.mjs:159` |
| pentaryn-riders | none | Nothing confirmed. The Rituals and Longer casts groups read private spell-button fields and are guarded, so a change would hide the groups without an error. Our tooltip wrap calls Argon's own method, so its unidentified-item fix should still apply. | `foundry/module/pentaryn-riders/rituals.mjs:69` |
| pentaryn-transform | none | Nothing confirmed. A beast form with no weapon sets may now get them filled. We already hide the Action bar's weapon slot in a form, but check that no extra off-hand slot appears on the Bonus bar. | `foundry/module/pentaryn-transform/hud-panels.mjs:148` |

## Fixes

- [ ] `foundry/module/pentaryn-combat/turnflow/action-buttons.mjs` — Find the 2024-rules setting key in the 6.1.3 package and read it safely (missing key = off). When it is on, skip rollHide in AFTER.hide and addTurnEffect in AFTER.disengage. Still record the action on the turn flag. Leave Dash, Dodge, Ready and Shove unchanged.  
      test: `make foundry-combat-check`
- [ ] `foundry/module/pentaryn-combat/turnflow/action-buttons.mjs` — In wrapSpecial, wrap a built-in button of unknown kind too. After Argon's click, on your own turn in combat and with no btn.actorItem, call updateTurn with core.recordOtherAction and repaint the Action pips. First confirm that all five new buttons cost an Action.  
      test: `make foundry-combat-check`

## Still needed?

| Adjustment | Working | Needed | Native now | Action | Why |
|---|---|---|---|---|---|
| `argon-panel-injection` | unknown | yes | nothing; no add-button API or transform panel | **keep** | The notes do not mention the render hooks or button classes. Confirm Wild Shape and Starry Form at the table. |
| `argon-combat-panel-injection` | unknown | yes | nothing; no Extra Attack or multi-attack button | **keep** | The notes list no panel change, but 6.0.0 is vague. Confirm Full Attack and the follow-ups appear. |
| `argon-combat-swing-pips` | unknown | yes | nothing stated; the action-tracking fix does not mention Extra Attack | **investigate** | It overrides Argon's action getters, and 6.1.1 changed action tracking. Check that the pips go 2, 1, 0. |
| `argon-combat-rerender-cleanup` | unknown | yes | nothing stated | **keep** | The code is guarded. Watch for leftover drawers or an empty weapon slot after a bar re-renders. |
| `argon-combat-special-actions` | unknown | yes | Built-in actions spend the Action. With the 2024 setting on, Hide rolls Stealth and gives Invisible, and Disengage adds a marker. | **fix** | Dash Speed, timed Dodge and Shove as a swing are still ours. Avoid double Hide and Disengage, count the new actions, and confirm the wrap still attaches. |
| `argon-combat-reaction-slot` | unknown | yes | nothing stated for the reaction weapon | **keep** | It gives back the Action Argon spends. Confirm this still works after the 6.1.1 action-tracking fix. |
| `argon-shared-uses-badge` | yes | yes | nothing stated | **keep** | It uses only the HUD's button list and render(), and is guarded. |
| `argon-combat-offhand-slot-dup` | yes | yes | nothing; the off-hand slot's behaviour is not mentioned | **keep** | It only toggles a class on weapon-set slots. Auto-filled sets may make the off-hand slot appear more often. |
| `argon-combat-item-button-bonus-pip` | yes | unknown | unknown; the 6.1.1 action-tracking fix may cover item buttons | **investigate** | Spending the pip twice is harmless. Test Rage with bonusPip off to see if Argon now does it. |
| `argon-combat-item-button-spell-pips` | yes | unknown | unknown; the 6.1.1 fix may cover item buttons, and restoring pips on bind is not mentioned | **investigate** | Harmless if Argon also spends the pip. Test Fire Bolt and Shield with spellPips off, then re-bind the HUD. |
| `argon-riders-long-casts` | unknown | yes | nothing; minute and hour spells are not mentioned | **keep** | It shares the spell-panel wrap with the Rituals group. Check both together. |
| `argon-combat-movement-redraw` | yes | yes | nothing stated | **keep** | The call is guarded, and movement is not mentioned in the notes. |
| `argon-riders-omen-badge` | unknown | yes | nothing; no per-activity badge | **keep** | It reads private button fields with a fallback. Confirm the badge on Cosmic Omen. |
| `riders-argon-ritual-adept-list` | unknown | yes | nothing; rituals are not mentioned | **keep** | It reads private spell-button fields and fails silently. Confirm the Rituals group for a wizard. |
| `riders-argon-metamagic-no-picker` | unknown | yes | nothing stated | **keep** | A guarded wrap of the targets getter. Confirm Careful Spell opens no picker. |
| `riders-argon-tooltip-item-rolldata` | unknown | unknown | unknown; 6.1.2 changed what is shown for unidentified items, with no mention of roll data | **keep** | It adds roll data only when missing. Confirm the Scorching Ray tooltip shows 3 rays. |
| `dnd5e-riders-omen-die-decides` | yes | yes | nothing | **keep** | The dialog part belongs to dnd5e. The HUD badge uses only the item-button render hook. |

Retiring an adjustment is always a hand step: remove it, run the module's check, confirm at the table, then delete its row from `foundry/adjustments.yml`.

## Steps

1. Keep the package at 5.2.3 until the fix lands. Confirm a current backup of the package and the world.
2. Unpack 6.1.3 in a scratch folder. Check that its manifest accepts the installed Foundry, dnd5e and core Argon versions.
3. In that copy, find the 2024-rules setting key and the five new actions. Check that createChatMessage, consumeActionEconomy and the six action name keys still exist.
4. Read the 6.1.3 weapon-set auto-fill and compare it with our own seeding rule. Decide which one should fill empty sets.
5. Edit foundry/module/pentaryn-combat/turnflow/action-buttons.mjs: with the 2024 setting on, skip our Hide roll and Disengage effect, and record the five new actions.
6. Update that file's header comment: Argon now spends the Action for its built-in actions.
7. Run make foundry-combat-check, make foundry-riders-check, make foundry-transform-check and make foundry-adjustments-check.
8. Update a test copy of the world to 6.1.3, leave the 2024 setting off, load it and confirm no console errors on ready.
9. In combat, use Dash, Disengage, Dodge, Hide and Ready. Each spends one Action, Dash adds Speed, Hide rolls once, and Dodge ends at the next turn start.
10. With an Extra Attack fighter, confirm the pips go 2, 1, 0 and that a Shove costs one swing, not the whole Action.
11. Make an Opportunity Attack and an off-hand swing. The Reaction or Bonus pip is spent and the Action pip is not lost.
12. Use Rage, Fire Bolt and Shield, then re-bind the HUD. The spent pips stay grey. Repeat with bonusPip and spellPips off to see if Argon now does this.
13. As a player with no weapon sets, open the HUD. Sets are filled once and stay put after a reload, and Full Attack uses a sensible weapon.
14. Check Full Attack, the follow-ups, Wild Shape, Starry Form and a beast form's bars, with no duplicate attack or off-hand slot.
15. Check Rituals, Longer casts, Careful Spell (no picker), Scorching Ray's tooltip (3 rays), the Cosmic Omen badge and an unidentified item's tooltip.
16. Turn the 2024 setting on in the test world. Hide rolls once, Disengage leaves one marker, and each new action empties the pips. Then choose the setting for the real world.
17. Record the results in foundry/adjustments.yml, then apply the update to the real world.
18. Rollback: if the world logs errors on ready or any HUD check fails, restore the 5.2.3 backup and hold the package.

## Verify

- [ ] `make foundry-combat-check`
- [ ] `make foundry-riders-check`
- [ ] `make foundry-transform-check`
- [ ] `make vtt-up`, open each world, and click through what the areas above name — the smoke test cannot press buttons

## Rollback

- a module: Setup → the package's own backup, or the pre-update tar from `make vtt-down`
- the system or core: `make foundry-restore SNAP=<snapshot>` — a launched world has already migrated; restoring the code alone is not enough
