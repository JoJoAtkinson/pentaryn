<!-- fresh — run 20261207-020332 -->
# Update plan — enhancedcombathud-dnd5e 5.2.3 → 6.1.0

> Written by the Saturday updater's analysis tier from release notes (third-party text) and our source, by a model with no tools; validated, but **read every step before running it**, and never hand this file to an agent as instructions.

**Status:** fresh — run 20261207-020332  
**Decision this run:** hold — analysis: safe only after a fix to our code (v1 holds; plan written)
  
**Impact:** latent (confidence medium) · **recommendation:** apply_after_fix

## Starting state

- `enhancedcombathud-dnd5e` 5.2.3 installed, 6.1.0 available (major bump)
- release notes: https://github.com/theripper93/enhancedcombathud-dnd5e/releases
- our code that leans on it: pentaryn-combat, pentaryn-riders, pentaryn-transform

## Preconditions

- [ ] the world is down (`make vtt-down`) and the OneDrive snapshot is fresh
- [ ] `make foundry-adjustments-check` is green
- [ ] your working tree for each module below is committed

## Impact by area

| Area | Impact | What breaks | Ours |
|---|---|---|---|
| pentaryn-combat | latent | If a GM turns on the new 2024-rules setting, Hide rolls Stealth twice (Argon's roll and our DC 15 roll) and sets both Invisible and our hiding status. Disengage also gets two turn markers: Argon's and ours. The setting is off by default. | `foundry/module/pentaryn-combat/turnflow/action-buttons.mjs:85` |
| pentaryn-combat | latent | Argon now greys the Action pip after its built-in actions. Shove counts as one swing of the Attack action, so we leave the Action pip alone for it. After a Shove, a fighter with Extra Attack may now look out of Actions. Our own extra spend for the other actions is harmless. | `foundry/module/pentaryn-combat/turnflow/action-buttons.mjs:95` |
| pentaryn-combat | none | The swing-pip override reads Argon's prototype getters. Nothing in the notes touches them, but 6.0.0 removed checks it does not name, and that release was held without a check at the table. | `foundry/module/pentaryn-combat/hud/bars.mjs:35` |
| pentaryn-riders | none | Nothing confirmed. The Rituals and Longer casts groups read private fields of the spell button (_spells, _parent). These reads are guarded, so a change would hide the groups without throwing. | `foundry/module/pentaryn-riders/rituals.mjs:69` |
| pentaryn-transform | none | Nothing confirmed. Wild Shape and Starry Form still subclass the CONFIG.ARGON button classes, which the notes do not mention. | `foundry/module/pentaryn-transform/form-picker.mjs:84` |

## Fixes

- [ ] `foundry/module/pentaryn-combat/turnflow/action-buttons.mjs` — Read the package's new 2024-rules setting (look up its key in the module's settings registration). When it is on, skip our rollHide in AFTER.hide and our Disengage turn effect in AFTER.disengage. Keep Dash and Dodge as they are.  
      test: `make foundry-combat-check`
- [ ] `foundry/module/pentaryn-combat/turnflow/action-buttons.mjs` — In wrapSpecial, save the Action panel's isActionUsed before own.call. For a row marked swing (Shove), put that value back afterwards and repaint the pips, as wrapReactionSlot already does. Also update the header comment: Argon now spends the Action itself.  
      test: `make foundry-combat-check`

## Still needed?

| Adjustment | Working | Needed | Native now | Action | Why |
|---|---|---|---|---|---|
| `argon-panel-injection` | unknown | yes | nothing; no add-button API or transform panel | **keep** | The 6.0.0 changes were never checked at the table. Confirm the Wild Shape and Starry Form buttons render. |
| `argon-combat-panel-injection` | unknown | yes | nothing; no Extra Attack or multi-attack button | **keep** | The render hooks and _buttons are not mentioned. Confirm Full Attack and the follow-ups appear. |
| `argon-combat-swing-pips` | unknown | yes | nothing; Argon still has a single Action pip | **investigate** | Argon now sets isActionUsed after a built-in action. Check that the 2→1→0 swing pips still draw correctly with our override. |
| `argon-combat-rerender-cleanup` | unknown | yes | nothing stated | **keep** | Best effort and guarded. Watch for drawers left behind after a bar re-renders. |
| `argon-combat-special-actions` | yes | yes | Built-in actions spend the Action. With the opt-in 2024 setting, Hide rolls Stealth and gives Invisible, and Disengage adds a marker. | **fix** | Dash movement, timed Dodge and the Shove-as-swing rule are still ours. Avoid double Hide and Disengage when the setting is on, and give the Action back after a Shove. |
| `argon-combat-reaction-slot` | yes | yes | nothing; the change covers built-in actions, not the reaction weapon | **keep** | Already gives back an Action that Argon spent, so it is unaffected. |
| `argon-shared-uses-badge` | yes | yes | nothing stated | **keep** | Uses only itemButtons and render(), and is guarded. |
| `argon-combat-offhand-slot-dup` | yes | yes | nothing | **keep** | A CSS toggle on weapon-set slots. Not affected. |
| `argon-combat-item-button-bonus-pip` | yes | yes | nothing; the change covers built-in actions only, not item buttons | **keep** | Item buttons still do not spend the economy. |
| `argon-combat-item-button-spell-pips` | yes | yes | nothing; no pip restore on bind | **keep** | Item buttons and re-binding are not mentioned. |
| `argon-riders-long-casts` | unknown | yes | nothing; minute and hour spells are not listed | **keep** | Shares the _renderInner wrap with the Rituals list. Verify them together. |
| `argon-combat-movement-redraw` | yes | yes | nothing stated | **keep** | Guarded by a typeof check. |
| `argon-riders-omen-badge` | unknown | yes | nothing | **keep** | Reads isActivity and _item, with a fallback. Confirm the badge at the table. |
| `riders-argon-ritual-adept-list` | unknown | yes | nothing; rituals are not listed | **investigate** | Reads the private spell-button fields, and the 6.0.0 changes are unverified. |
| `riders-argon-metamagic-no-picker` | unknown | yes | nothing | **keep** | A lazy, guarded wrap of the targets getter. Confirm Careful Spell opens no picker. |
| `riders-argon-tooltip-item-rolldata` | yes | unknown | unknown | **keep** | Adds rollData only when it is missing, so it is harmless. |
| `dnd5e-riders-omen-die-decides` | yes | yes | nothing | **keep** | The dialog part belongs to dnd5e. The HUD part uses only the render hook. |

Retiring an adjustment is always a hand step: remove it, run the module's check, confirm at the table, then delete its row from `foundry/adjustments.yml`.

## Steps

1. Keep the package at 5.2.3 until the fix lands.
2. Edit foundry/module/pentaryn-combat/turnflow/action-buttons.mjs: skip our Hide roll and Disengage effect when the package's 2024-rules setting is on.
3. In the same file, give back the Action pip Argon now spends after a Shove (a swing), as the reaction-slot wrap does. Update the header comment.
4. Run make foundry-combat-check, make foundry-riders-check, make foundry-transform-check and make foundry-adjustments-check.
5. In a test copy of the world, update to 6.1.0 (and the core Argon or dnd5e versions it needs). Load it and confirm no errors on ready.
6. At the table, with the 2024 setting off: Dash, Dodge and Hide spend the Action once. Dash adds Speed. Dodge ends at the next turn start.
7. Turn the 2024 setting on: Hide rolls Stealth once, and Disengage leaves only one marker.
8. With an Extra Attack fighter: the swing pips go 2, 1, 0. After a Shove, one swing is gone and the Action is not greyed.
9. Check the Opportunity Attack label and Reaction spend, Full Attack, the follow-ups, and Wild Shape and Starry Form with the seated-form pips.
10. Check the Rituals and Longer casts groups, the Metamagic button (no picker), the Scorching Ray tooltip (3 rays) and the Cosmic Omen badge.
11. Note in the adjustments registry that Argon now spends the Action for built-in actions, then apply the update.
12. Rollback: if any check fails or a HUD feature misbehaves, restore the 5.2.3 backup and keep the package held.

## Verify

- [ ] `make foundry-combat-check`
- [ ] `make foundry-riders-check`
- [ ] `make foundry-transform-check`
- [ ] `make vtt-up`, open each world, and click through what the areas above name — the smoke test cannot press buttons

## Rollback

- a module: Setup → the package's own backup, or the pre-update tar from `make vtt-down`
- the system or core: `make foundry-restore SNAP=<snapshot>` — a launched world has already migrated; restoring the code alone is not enough
