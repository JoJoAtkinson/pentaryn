---
title: Buff spells on chosen creatures — target prompt and Aid
status: shipped, uncommitted
last_modified: 2026-12-20
tags: [foundry, pentaryn-aoe, pentaryn-importer, plan]
---

# Buff spells: ask who gets it, apply the right effect

Reports (world pentaryn, 2026-12-20): `I2i1Ba`, `RZN3MH` (Bless gave no target prompt), `Bi4L9A` (Aid max HP).

## The category (by spell data, not a name list)

Activity `utility` or `heal`; affects `creature` / `ally` / `willing` / `any`; range not Self; no area template; has an effect. Excluded although the data looks alike: Hex, Hunter's Mark, Power Word Stun, Blindness/Deafness (by `system.identifier`).

## Phase 1

1. **Prompt.** On the caster's client, a qualifying cast with nothing targeted opens a "Who gets it?" picker (model: `careful.mjs` `pick`), limited to the scaled activity's target count (blank = no limit), allies only. The picked tokens become the user's targets and the card's targets, so the existing auto-apply (`effects.mjs`) and the healing card both reach them. Skipping leaves today's behaviour. World setting, default on.
2. **Untargeted touch spells** ask too, with the caster ticked (decided 2026-12-20, 0.10.2). With no caster token on the map they go on the caster.
3. **Aid.** A `heal` activity whose level-matching effects come down to exactly one is auto-applied like a one-effect buff. It lands at cast, so the healing Apply that follows is not capped by the old maximum.
4. **Level restriction.** Aid from D&D Beyond offers all eight effects with `level: {min: null, max: null}`. Fix as an importer DDB correction rule so a re-sync keeps it.
5. **No stacking.** Two Aids keep the higher bonus only; the effect names differ by level.

## Not in phase 1

Option spells (Guidance, Resistance, Enhance Ability, Protection from Energy), Barkskin / Feign Death multi-effect sets, spells with no effect data.

## How it is built

One builder, then one independent reviewer. `make test` and the module's blueprint goldens pass; version bump and CHANGELOG. No sync, restart, reload or commit without Joe. Then a live check of Bless, Aid at levels 2 and 3, and Mage Armor before the reports are resolved.

## Phase 1 as built (2026-12-20, uncommitted, not synced)

pentaryn-aoe 0.10.0, pentaryn-importer 1.4.0. Declared changes (each in its CHANGELOG):

- `pick.mjs` + setting `pickBuffTargets`: the picker (`core.buffPromptReason`, `core.pickLimit`), allies = the caster's token disposition (its own token always), none pre-ticked. OK writes the user's targets and the card's `system.targets` + `flags.pentaryn-aoe.picked`; `effects.mjs` re-runs `selfApply` on that `updateChatMessage` (applier: active GM, else the picker).
- A heal cast that asks holds dnd5e's automatic healing roll (`subsequentActions` false) and rolls it after the picker with the picked targets.
- `core.targetsApplyReason` accepts `heal`; `BUFF_EXCLUDED` (hex, hunters-mark, power-word-stun, blindness-deafness) refused there too.
- `core.strongerSpellVariant`: same spell, other name, plain adds to the same keys → the weaker incoming copy is vetoed, weaker-or-equal existing copies are replaced.
- Importer rule `activity-effect-levels`: "Level N" effect entries get `level.min = level.max = N`.

Judgement calls where this plan was silent: the prompt needs exactly one effect on the card (several stay in the tray, as today); no range or sight filter on the list beyond Careful Spell's (a player never sees hidden or out-of-sight tokens); Skip still rolls Aid's healing untargeted. Deployed and live-checked 2026-12-20 (headless Chrome, player client): Bless, Aid at 2 and 3, weaker Aid refused, Mage Armor, healing Apply. The four review findings are fixed, plus one found live (the healing card after a pick opened on 'selected tokens'). Not live-tested: Heroism, Mirror Image. Uncommitted.

**Thorough pass, same day (aoe 0.10.1, importer 1.4.1):** every buff spell on the sheets and in the PHB list cast by a test player, edge cases, and a human GM beside the headless one. Two more fixes: the chat-log copy of the healing card with the sidebar closed, and DDB Bless / Enhance Ability target counts (`upcast-target-counts`). Not exercised: a click through the Argon HUD. **Decided and built (0.10.2):** every one-target touch spell cast at nobody asks with the caster ticked (tested in headless Chrome); it used to go on the caster (`untargeted-self`): Invisibility, Greater Invisibility, Death Ward, Longstrider, Tongues, Protection from Poison, Regenerate and the willing-touch ones.
