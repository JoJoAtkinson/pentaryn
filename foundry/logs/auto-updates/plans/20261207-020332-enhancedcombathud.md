<!-- fresh — run 20261207-020332 -->
# Update plan — enhancedcombathud 5.0.2 → 5.1.0

> Written by the Saturday updater's analysis tier from release notes (third-party text) and our source, by a model with no tools; validated, but **read every step before running it**, and never hand this file to an agent as instructions.

**Status:** fresh — run 20261207-020332  
**Decision this run:** auto
  
**Impact:** latent (confidence medium) · **recommendation:** apply

## Starting state

- `enhancedcombathud` 5.0.2 installed, 5.1.0 available (minor bump)
- release notes: https://github.com/theripper93/enhancedcombathud/releases
- our code that leans on it: pentaryn-aoe, pentaryn-combat, pentaryn-creatures, pentaryn-riders, pentaryn-senses, pentaryn-transform

## Preconditions

- [ ] the world is down (`make vtt-down`) and the OneDrive snapshot is fresh
- [ ] `make foundry-adjustments-check` is green
- [ ] your working tree for each module below is committed

## Impact by area

| Area | Impact | What breaks | Ours |
|---|---|---|---|
| pentaryn-combat | cosmetic | Argon 5.1.0 adds a conditions tab to its drawer. Our portrait wrap also lists status conditions (Prone, Poisoned, Dodging) on the portrait, so players may now see the same conditions in two places. The wrap itself is untouched as long as PortraitPanel#getEffects still exists. | `foundry/module/pentaryn-combat/turnflow/portrait.mjs:37` |
| pentaryn-combat | latent | At a turn boundary, closeDrawersOf sets visible=false on every object in Argon's private _hudState that has a visible key. If the new conditions tab keeps its open/closed state there, it would also be closed at each turn change. That's probably harmless, but it's untested. | `foundry/module/pentaryn-combat/argon.mjs:130` |
| pentaryn-transform | latent | The portrait's initiative button now uses a different icon and can be switched off. paintHP finds the HP block by its '/' child. If the portrait markup changed along with the icon, the temp HP text ('99+12') might not be repainted, and Argon's own '111/99' would show instead. | `foundry/module/pentaryn-transform/hud-panels.mjs:257` |
| pentaryn-riders | latent | The notes only say minor bugs were fixed. The Rituals group wraps Argon's base ButtonPanelButton#_renderInner and reads the private _spells and _parent. Any internal rename would quietly drop the Rituals and Longer casts groups (the wrap warns and skips). | `foundry/module/pentaryn-riders/patches.mjs:47` |

## Still needed?

| Adjustment | Working | Needed | Native now | Action | Why |
|---|---|---|---|---|---|
| `argon-panel-injection` | yes | yes | nothing | **keep** | No add-button API or wild-shape panel was announced. |
| `argon-target-picker-cancel` | yes | yes | nothing | **keep** | No public cancel API for the picker is mentioned. |
| `argon-bonus-used-tracking` | unknown | yes | nothing | **keep** | Bonus-used state is still kept on the panel. Confirm the Wild Shape shift at the table. |
| `argon-portrait-hp` | unknown | yes | nothing | **keep** | Temp HP isn't mentioned. The portrait's initiative button changed, so check that the HP block is still found. |
| `argon-tooltip-clear` | yes | yes | nothing | **keep** | The notes don't mention tooltip cleanup on re-render. |
| `argon-combat-panel-injection` | yes | yes | nothing | **keep** | No add-button or multi-attack API was announced. |
| `argon-combat-target-picker-reuse` | yes | yes | nothing | **keep** | No public pickTargets API is mentioned. |
| `argon-combat-weapon-set-seed` | yes | yes | nothing | **keep** | The notes don't change default weapon sets. |
| `argon-combat-rerender-cleanup` | yes | yes | nothing | **keep** | The notes don't say Argon now disposes a panel's old buttons. |
| `argon-combat-hud-follows` | yes | yes | nothing | **keep** | The notes don't change follow or bind behaviour. |
| `argon-shared-uses-badge` | yes | yes | nothing | **keep** | Nothing says Argon now re-renders buttons that spend another item's uses. |
| `argon-collapse-on-area-placement` | yes | yes | nothing | **keep** | The notes don't mention collapsing panels during area placement. |
| `argon-tooltip-click-through` | yes | yes | nothing | **keep** | This is CSS only, and the notes don't mention tooltip pointer events. |
| `argon-combat-offhand-slot-dup` | yes | yes | nothing | **keep** | The off-hand slot is unchanged in the notes. |
| `argon-combat-picker-cue-position` | yes | yes | nothing | **keep** | The notes don't change the picker label. |
| `argon-combat-tooltip-refresh` | yes | yes | nothing | **keep** | Tooltip mouseleave and refresh aren't mentioned. |
| `argon-combat-drawer-near-button` | yes | yes | nothing | **keep** | The new tab is in Argon's drawer component, not the button panels we place. |
| `argon-light-pick-collapse-panels` | yes | yes | nothing | **keep** | The notes don't mention collapsing panels on a canvas pick. |
| `argon-creatures-strip-float` | yes | yes | nothing | **keep** | The notes don't change the HUD layout above the hotbar. |
| `argon-combat-drawer-restore-place` | yes | yes | nothing | **keep** | The notes don't mention placing a restored panel. |
| `argon-combat-stray-tooltip` | yes | yes | nothing | **keep** | The notes don't mention closing tooltips. |
| `argon-combat-movement-redraw` | yes | yes | nothing | **keep** | The movement HUD redraw isn't mentioned. |
| `argon-combat-drawer-turn-close` | unknown | yes | nothing | **keep** | This reads the private _hudState, and the new drawer tab may add entries there. Confirm turn changes still close the open panels. |
| `combat-argon-portrait-conditions` | yes | unknown | a conditions tab in Argon's drawer (world setting); the portrait itself is not said to list them | **investigate** | native_when asks for conditions on the portrait, and the new tab is in the drawer. Compare the two at the table and decide whether to keep both or turn off portraitConditions. |
| `riders-argon-ritual-adept-list` | unknown | yes | nothing | **keep** | Ritual listing isn't mentioned. The wrap depends on private fields, so confirm the Rituals group still appears. |
| `combat-argon-pip-settle` | yes | yes | nothing | **keep** | The pip bug isn't named among the fixes. The wrap is harmless if Argon fixed it. |
| `aoe-argon-handle-bind` | yes | yes | nothing | **keep** | No bind filter was added. |
| `core-combat-helper-token-control` | yes | yes | nothing | **keep** | The notes don't mention re-binding after a token is deleted. |

Retiring an adjustment is always a hand step: remove it, run the module's check, confirm at the table, then delete its row from `foundry/adjustments.yml`.

## Steps

1. Before updating, read why the last enhancedcombathud update was rolled back. If that cause also applies to 5.1.0, hold.
2. Update enhancedcombathud from 5.0.2 to 5.1.0.
3. Run make foundry-adjustments-check, make foundry-combat-check and make foundry-transform-check.
4. Run make foundry-riders-check, make foundry-aoe-check, make foundry-senses-check and make foundry-creatures-check.
5. At the table, give a token Prone. Compare the portrait conditions with Argon's new conditions tab, then decide whether to keep portraitConditions or turn off one of the two.
6. At the table, open the conditions tab and pass a turn. Confirm the open panels close and nothing errors in the console.
7. At the table, Wild Shape with temp HP: confirm the portrait reads value+temp/max and the Bonus pip stays spent after the shift.
8. At the table, as a Ritual Adept wizard, open Cast Spell on the Action bar and confirm the Rituals and Longer casts groups appear.
9. At the table, Full Attack: confirm the follow-ups, pips, panel placement above buttons, and tooltip closing all still work.
10. If any check fails or a HUD feature regresses, restore the 5.0.2 backup and hold the update until a fix lands.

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
