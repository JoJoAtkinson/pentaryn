---
title: Dead creatures — skip their turns, walk over them (design, test and implementation plan)
status: shipped
last_modified: 2026-12-13
tags: [foundry, plan, pentaryn-movement, pentaryn-dropbin, pentaryn-combat, combat, feedback]
---

# Dead creatures — skip their turns, walk over them (2026-12)

Feedback `DyTSYC` ("if something dead, make it so it skips their turn") and `UsK0VE` ("path over dead things, and ensure the icon is always over the dead thing"), GM, world pentaryn, 2026-12-03. Inputs: two Sonnet investigations and two Opus reviews (session scratchpad, `dead/`); every load-bearing line below was re-read against dnd5e 6.1.1, core 14.370 (`app/current`; live is 14.371) and the module sources on 2026-12-13.

> **Shipped 2026-12-13.** Joe took every default below. PRs #6 (dropbin 0.4.0), #7 (movement 0.11.0), #5 (combat 0.3.6) merged; settings set live in pentaryn. GPU play-test passed every item; it found one bug (healing a dnd5e auto-Downed corpse threw `ActiveEffect … does not exist`), fixed in dropbin before merge. Residual (closed by dropbin 0.4.1, `deadmark.mjs`, PR `dropbin-opens-2026-12`): a `noLoot` NPC damaged from a client not viewing the combat got no Dead and kept its turn (§3.1); the active GM now adds dnd5e's own Dead to any 0-HP unimportant NPC combatant dnd5e missed. Not built: the playground click-stop-on-a-body station (unit-tested only).

## 1. Decisions for Joe

The plan proceeds on the default of each; none blocks Step 0 or the PRs.

| # | Question | Default | If Joe picks otherwise |
|---|---|---|---|
| D1 | dnd5e Auto-Apply Downed: `npcs` or `deadOnly` | **`npcs`** — an Important NPC at 0 HP in a fight goes Unconscious and rolls death saves, Dead after three failures; with no NPC ticked Important (true today) it behaves exactly like `deadOnly` | `deadOnly`: an Important NPC at 0 HP gets nothing automatic; the GM marks Dead by hand. Nothing else in the plan changes |
| D2 | Which NPCs to tick Important | **None now.** Tick a named NPC only when he should make death saves, and only after the dropbin PR ships (today dropbin corpses any 0-HP NPC, Important or not, §3.1) | A list: tick them in Step 4, not before PR-1 |
| D3 | `skipDefeated` + Auto-Apply Downed in all four worlds or pentaryn only | **All four** (pentaryn, ardenford, ardenhaven, space-journey), each set the next time that world is live — the movement and dropbin behaviour is world-wide anyway | pentaryn only: Step 0 runs once; the use-doc says the two settings are per world |
| D4 | Corpse square: free or Difficult Terrain | **Free** (2024 PHB "Moving Around Other Creatures" names a *creature's* space; a body is not one). A movement world setting `deadTerrain` (`free` / `difficult`) holds the choice, so a change is a setting flip, not code | `difficult`: the setting's other value; dnd5e's own rule then stands |
| D5 | What "the icon" means | **The living token is drawn above the corpse, and the corpse's Dead overlay and loot eye fade to 20 % while a living token stands on its square** | "Hide": alpha 0 instead of 0.2. "The eye/skull must always show on top": drop the fade (§3.2 step 6) and keep only the art order |
| D6 | A PC carrying the Dead status counts as a corpse (walk over, drawn under) | **Yes** — the status is only ever there by an explicit act (GM skull, or three failed saves under `all`); core already skips its turn and dnd5e already lets tokens through it. A dying PC (0 HP, Unconscious) is not dead and is unchanged | No: the shared predicate gains `actor.type !== "character"` in both modules |
| D7 | A group dropped on a body: march onto it or swarm round it | **March** — a body is not a target; the leader takes the square like any empty one | Swarm: `targetOf` keeps the dead (one line), the rest stands |

## 2. Summary

**Problem.** A Gargoyle at 0/67 kept its turn, and dragged groups route round bodies, refuse a fight step or a click-stop on a body's square, and bodies sometimes draw over the living with their skull and loot eye on top.

**Root causes.** (A) Both switches are off in the live world: `dnd5e.autoApplyDowned = "none"` and `core.combatTrackerConfig.skipDefeated = false` (read live 2026-12-13). Core skips a combatant only when `skipDefeated` is on and `Combatant#isDefeated` (`combatant.mjs:125`: `defeated || actor.statuses.has(DEFEATED)`, DEFEATED = `dead`) is true; dnd5e writes Dead at 0 HP only under Auto-Apply Downed (`Actor5e#updateDowned`, `dnd5e.mjs:47120`). (B) dnd5e already lets a mover through a Dead token (`neverBlockStatuses` has `dead`, `dnd5e.mjs:84231`), but pentaryn-movement's own loops (`countsForRoutes`, `targetOf`, `takenAround`, `soloRiders`) have no notion of dead; dnd5e still charges a body as Difficult Terrain (`:84271`); a corpse ties a living token on `sort` and wins on insertion order or hover; and dropbin's Dead overlay and eye live in the corpse Token's own containers, which paint above any mesh order. (C, found here) dropbin's `isDead` (`corpses.mjs:67`) is `hp <= 0 || Dead` with no Important test, so under `npcs` an Important NPC dnd5e just made Unconscious is turned into a corpse with Dead 150 ms later — the two sources disagree today.

**Design in one paragraph.** One rule says who is dead: *an actor with the Dead status, or an NPC not ticked Important at 0 HP (max > 0)*. dnd5e (in combat, by Auto-Apply Downed `npcs`) and dropbin (any time, on eligible NPCs) write the Dead status for exactly that set; core's turn skipping and dnd5e's movement blocking read the status; pentaryn-movement and dropbin's drawing read the rule directly so they agree with the status in the milliseconds before it is written. Part A is two world settings and a docs line, no code. Part B is a pure predicate in two modules plus their loops, hooks, a mesh rank of −1 and a fade.

## 3. Design

### 3.1 The shared definition of "dead"

```js
// pure; one copy in movement-core.mjs, one in dropbin-core.mjs, the same case table in both test suites
export function isDeadActor(actor) {
  if (!actor) return false;
  if (actor.statuses?.has?.(CONFIG.specialStatusEffects.DEFEATED ?? "dead")) return true;   // the persisted form
  if (actor.type !== "npc" || actor.system?.traits?.important) return false;
  const hp = actor.system?.attributes?.hp;
  return !!hp && Number.isFinite(hp.value) && hp.max > 0 && hp.value <= 0;                  // the rule, before the write
}
```

Why this one. It is the rule dnd5e already applies under `npcs` (`updateDowned`: non-Important NPC → `dead`, Important → Unconscious then Dead after three failures, PCs never unless `all`) widened only by "out of combat too", which dropbin already covers. It reads actor data only — no dropbin corpse flag — so pentaryn-movement never reads another module's flags (blueprint §4.2, C23): every dropbin corpse carries Dead (`toCorpses` → `deadAsOverlay`; 96 of 96 live corpses checked by the review), so the flag adds nothing. Under `deadOnly` the rule is unchanged for unimportant NPCs and an Important NPC is simply never dead until marked, which the predicate already says.

How each piece agrees. Core `isDefeated` and dnd5e `neverBlockStatuses` read the Dead status. dnd5e writes it in combat on the HP-changing client (`onUpdateHP`, `dnd5e.mjs:10486`, `userId === game.userId`). dropbin writes it ~150 ms later on the active GM for eligible NPCs in or out of combat (after this plan: by the same rule, so never for an Important NPC without Dead). pentaryn-movement's loops, its dnd5e occupancy hooks and dropbin's fade read `isDeadActor`, so they treat a just-killed unimportant NPC as dead in the window before any write lands. A GM who removes Dead by hand from a 0-HP unimportant NPC still sees it treated as dead by movement until its HP changes; that is the price of the hp term and is documented.

Residual gap (Risks §6): an unimportant NPC that reaches 0 HP outside the *viewed* combat (`Actor#inCombat` reads `game.combat`, `actor.mjs:187`) or outside any combat, **and** that dropbin will not corpse (noLoot, a summon riders has not yet removed, Item Piles off, no active GM) carries no Dead status. Movement and the drawing call it dead; core does not, so if it is later added to a combat at 0 HP it gets a turn until the GM clicks the skull. Live today: zero 0-HP NPC tokens without Dead in pentaryn. **Closed by dropbin 0.4.1 (`deadmark.mjs`) [declared]:** 400 ms after an hp or Important change, a new combatant, or at `ready`, the active GM adds Dead built exactly as dnd5e builds it (`fromStatusEffect("dead")`, static id `dnd5edead0000000`, `flags.dnd5e.autoDowned` + `flags.core.overlay`, `keepId`) (0.4.2: after 1 s, and not for the GM tab's own hp write on a combat it views, which dnd5e marks itself; a lost race shows core's red error toast, it is not quiet) (0.4.3 [declared], PR 9 review: under `none` the GM tab's own heal is deadmark's to clear again; a world actor is in combat only through a linked or tokenless combatant, not its unlinked tokens'; the corpse sync waits up to 2 s for dnd5e's or deadmark's Dead in a fight instead of racing it) (0.4.4 [declared]: 0.4.3's Web Locks tab election is removed, every tab of the GM account runs deadmark and the corpse sync again; before creating Dead each tab waits its own random 0–600 ms and re-reads the actor, skipping or promoting a Dead that landed; the corpse sync's wait is a 2 s wall-clock deadline; a combatant with a `tokenId` whose token is gone no longer counts. Residual: two tabs of the same GM account whose draws land within one round trip can still both create, very rarely — one red toast, one Dead) (0.4.5 [declared]: after the wait and the draw, deadmark re-runs `needsDeadMark` and the corpse sync re-checks `isDeadActor` on the re-read actor, so a creature healed or revived meanwhile gets no Dead) to an NPC that `needsDeadMark` says is dead by the hp half of the rule and is a combatant in *any* combat (`inAnyCombat`, every `game.combats`, not `game.combat`), when Auto-Apply Downed is not `none`. dnd5e removes it on a heal (it deletes every autoDowned effect on the healing client, no in-combat test) and dropbin's revive already skips an autoDowned Dead, so nothing fights over it; `combatant.defeated` is never written. Still open by design: an NPC dead *outside* any combat stays unmarked until it joins one (as dnd5e), and with no active GM connected nothing is added.

### 3.2 Part A — skip dead turns (no module code)

1. **Settings, once per world** (D1, D3): `dnd5e.autoApplyDowned = "npcs"` (Game Settings → dnd5e → Combat → Conditions) and `core.combatTrackerConfig.skipDefeated = true` (Combat Tracker settings; the setting is an object — merge, keep `turnMarker`). Joe flips them in the UI, or approves one eval-js write per world that merges and reads back. No module writes them at `ready`: a world-agnostic module must not override a GM's choice after every nightly.
2. **Behaviour that follows**: an unimportant NPC hit to 0 in the viewed combat gets Dead as the overlay (flag `dnd5e.autoDowned`); its next turn is skipped by `Combat#nextTurn`, `nextRound`, the Argon pass button (`game.combat.nextTurn()`); a creature that dies on its own turn is skipped from the next advance, nothing auto-advances. Healing above 0 removes dnd5e's flagged effects and dropbin's `onActorHp` clears Dead on its corpses; a double removal is one caught warning at worst (`corpses.mjs:396-399`).
3. **dropbin follows the rule** (code, PR-1): `corpses.mjs` `isDead` becomes `isDeadActor` from `dropbin-core.mjs`, so an Important NPC at 0 HP stays a dying creature, not a loot pile. `corpses.isDead`'s describe row doc changes; signature does not.
4. **Docs**: `context/foundry/melee.md` (or the combat README) — "Dead creatures skip their turn: two world settings; tick Important on a named NPC who should roll death saves"; the setting values recorded in `context/pentaryn.md` (and the other worlds' state files as each is set).
5. **Optional read-only check** (PR-3, default yes, small): pentaryn-combat on `ready`, active GM only, one `console.warn` when `skipDefeated` is off or `autoApplyDowned` is `none`. Reads core and system settings only (not another module's), writes nothing, no API row, no golden change.

### 3.3 Part B — path over the dead (pentaryn-movement, client-only, no document writes)

1. **Predicate** `isDeadActor` in `movement-core.mjs`; adapter helper `isDeadToken(t) = isDeadActor(t?.document?.actor ?? t?.actor)` in `group-adapter.mjs`.
2. **dnd5e occupancy hooks** (`pathfind.mjs` install, via `reg.on`): `dnd5e.determineOccupiedGridSpaceBlocking` deletes from `found` every token whose actor `isDeadActor` (closes the 0-HP-before-Dead window and the noLoot case for plain core drags and the pathfinder's `shutPx`, `pathfind-adapter.mjs:378`); `dnd5e.determineOccupiedGridSpaceDifficult` does the same when `deadTerrain === "free"`. Both mutate only the Set dnd5e hands over.
3. **The loops**: `countsForRoutes(t)` returns false for a dead token *before* the GM shortcut (it feeds `othersOf`, `soloRiders` `drop.mjs:337`, `stepMeetsStanding` `drop.mjs:746`); `targetOf` (`file.mjs:427`) skips the dead (D7); `takenAround` (`stop.mjs:484`, a `scene.tokens` loop) skips `isDeadActor(o.actor)`; `soloRiders` returns no riders when the grabbed token is dead (a GM dragging a body never carries the living standing on it); `ignoredForCost` (`pathfind-adapter.mjs:222`) returns true for the dead when `deadTerrain === "free"`, mirroring the hook. `restOverlap` is judged among living tokens: two members may not both rest on one body's square.
4. **Cache and re-sort**: `DROP_HOOKS` (`pathfind.mjs:717`) gains `updateActor` (only when `system.attributes.hp`, `system.traits.important` or statuses change), `createActiveEffect`, `deleteActiveEffect`; an unlinked token's death arrives as `updateToken` with `delta` (already in the list). `ghost.mjs` adds the same events (filtered to actors with a token on `canvas.scene`): set `refreshState` on the actor's active tokens and `sortDirty` on the layer.
5. **Rank**: `DEAD_RANK = -1` in `movement-core.mjs`; `rankOf` (`ghost.mjs:153`) returns it first, before `leading` and `ownedRankOf`, so an owned dead summon is not lifted; `meshSort` becomes `k !== 0 ? s + RAISE * k : s` (today `k > 0`, `movement-core.mjs:363`); `compareTokens` already orders a negative rank. Elevation still wins; rank −1 beats core's hover/control zIndex (compared after sort). The living token takes the click on a shared square.
6. **The fade** (pentaryn-dropbin, D5, client-only): in `paintEye`'s refresh pass, a corpse whose footprint contains the drawn centre of a visible, living (`!isDeadActor`) token on the same level sets its `effects` overlay sprite and its eye to alpha 0.2 (else 1). Recheck cost: on `refreshToken` with `refreshPosition` of a living token, re-paint only the corpses on the scene whose rectangle it enters or leaves (a per-scene list of dead placeables, rebuilt on the same hooks as step 4). Uses the animated `token.x/y`, so the body fades as a token walks over it. Hot path rules (blueprint §5.5): no Item Piles query, no allocation per frame.

Settings: movement `deadTerrain` (world, `free` | `difficult`, default `free`, config: true, i18n strings). No other new settings; drag-help off still leaves the dnd5e hooks on (they are rules, not assist) — say so in the README.

### 3.4 Cross-module dependencies

No module imports or reads another's flags or settings: the predicate is duplicated (nine lines) with an identical case table in `pentaryn-movement/test/core.test.mjs` and `pentaryn-dropbin/test/corpses.test.mjs`, each naming its twin in a comment. No new `relationships` entries (both already declare dnd5e). Promoting the predicate to the kit is a later option (§4.4 process), not this plan. Order dependency: Important NPCs must not be ticked before PR-1 (D2).

### 3.5 Out of scope

Auto-advancing the tracker when the current combatant dies; marking `combatant.defeated` from HP (rejected: second source of truth, `combat-tracker.mjs:669`); a module writing core or system settings; Unconscious (dying) creatures in movement's loops (dnd5e already lets movers through Incapacitated; group spacing still treats them as standing); persistent `sort` writes on corpses; letting players loot a body someone stands on without moving off it; closing the residual gap by having dropbin write Dead on noLoot NPCs (collides with its revival bookkeeping, `corpses.mjs:181`, `:387-401`). (0.4.1 closes it another way: the Dead it writes is dnd5e's own autoDowned one, which the revival bookkeeping already leaves to dnd5e.)

## 4. Test plan

**Unit (`node test/run.mjs` per module).** Movement: `core.test.mjs` — `isDeadActor` table (Dead status any type; unimportant NPC 0/67; Important NPC 0 HP not dead, with Dead dead; max 0 not dead; PC at 0 not dead; null), `meshSort` with −1, `compareTokens` with rank −1 vs hovered/controlled zIndex; `adapter.test.mjs` — `countsForRoutes` dead before the GM shortcut, `ignoredForCost` under both `deadTerrain` values, the two dnd5e hooks remove dead and 0-HP unimportant, keep Important at 0 HP; `drop.test.mjs` — `soloRiders` with a dead leader and a dead would-be rider, `stepMeetsStanding` null across a body; `fight.test.mjs` — a fight step ending on a body allowed and charged as free, two members never resting on one body square; `pin-stop.test.mjs` — `takenAround` frees a body square for a click-stop; `lead.test.mjs` or `file-core.test.mjs` — `targetOf` ignores a body (march); `hooks.test.mjs` — new `DROP_HOOKS` and re-sort registrations; `ghost-context.test.mjs` — `rankOf` dead first; `settings.test.mjs`, `i18n.test.mjs`, describe golden for `deadTerrain`. Dropbin: `corpses.test.mjs` — the twin table, Important at 0 HP not corpsed, revive path unchanged; `eye.test.mjs` — fade on overlap, restore on leave, level and visibility filters; `perf.test.mjs` — a refresh pass makes no Item Piles call and touches only affected corpses.

**Simulator.** An opt-in `corpse` kind in `test/sim/scenario.mjs`, **not** in `KINDS` weights; `engine.mjs` drops dead tokens from obstacles and from `restOverlap` pairs but forbids two living rests on one body. Gates: `make foundry-movement-sim SEEDS=10000` identical to the 0.10.3 baseline (same summary, same failing-seed list), and `OPTS='{"kind":"corpse"}' SEEDS=2000` zero HARD (swarm with bodies round the target, march through a tunnel half full of bodies, a Large body, fight mode).

**ZZ Playground** (`pg/gen.py` → regenerate `stations.json`, `test/fixtures/stations.json`, reset): scenarios, not new stations (the 4×4 grid is full): `S04.dead` (march through the tunnel with ten of the twenty monsters dead, one Large), `S02.dead` (swarm target ringed by bodies; a drop on a body marches), `S16.dead` (fight step onto a body, click-stop on a body square, charge as free; a 0-HP body with no Dead status for the hp term). The reset sets ZZ actors only (HP 0, Dead on all but the hp-term one). New HARD checks in `suite/checks.md`; run `./run.sh <round> all both` and compare to r7final (118 pass, 0 fail; R9 is the known flake).

**Live scratch combat for Part A** (ZZ Playground S16, ZZ actors, a real GM tab — the headless GM has no canvas): 1 unimportant NPC to 0 → Dead overlay, skull in tracker, `nextTurn` and Argon pass skip it; 2 the current combatant dies on its turn → skipped on the next advance; 3 two unlinked copies, one killed → only it skipped; 4 heal a dead NPC → Dead gone, corpse reverts, no unhandled error; 5 noLoot NPC killed in combat → still skipped; 6 Important NPC at 0 → Unconscious, keeps its turn, not corpsed; three failed saves → Dead, skipped, corpsed; 7 PC at 0 → keeps its turn; 8 Wild Shape form at 0 → reverts, druid not dead; 9 everyone defeated → "none remaining", no throw; 10 GM removes Dead by hand → turn back.

**GPU browser** (`browser-testing.md`, BOSS GPU Chrome over CDP, two player pages): a living token walks over a body — its art stays on top all the way, the skull and eye fade under it and return when it leaves; hover/select a body under a living token — the living one stays on top and takes the click; 20 bodies on screen while a group of 8 walks over them — frame time within the 0.10.3 GPU round.

**Regressions to watch.** S02 swarm targeting; `stop.mjs` `stopOrder`, `makeRoom`, brush; fight-turn queue (`file.mjs:874`) and turn riders when a turn is skipped (a jump of more than one); dropbin revive racing dnd5e's own removal; owned-on-top on player screens.

## 5. Implementation plan

**Step 0 — Part A settings (today, no code).** Joe flips the two settings in pentaryn (or approves one write); record in `context/pentaryn.md`; run live checks 1, 2, 4, 5, 7, 9. Resolves the visible half of `DyTSYC`. Sonnet.

**PR-1 — pentaryn-dropbin 0.3.0 → 0.4.0** (parallel with PR-2). `dropbin-core.mjs` `isDeadActor`; `corpses.mjs` `isDead` uses it; the fade in `paintEye` (§3.3.6); tests; README, CHANGELOG, describe doc for `corpses.isDead`. Opus writes the fade and its perf path; Sonnet the predicate swap and test runs.

**PR-2 — pentaryn-movement 0.10.3 → 0.11.0** (parallel with PR-1). §3.3 steps 1–5, `deadTerrain`, unit tests, sim `corpse` kind, playground scenarios, suite round. Opus owns hooks, cache and rank and the loop changes; Sonnet the mechanical loop edits under its brief, the sim runs and the suite round. Opus review of the diff before merge (optionally a Fable read of a compact brief, per the tiering memory).

**PR-3 — pentaryn-combat 0.3.5 → 0.3.6** (optional, any time): the ready-time warning. Sonnet.

**Step 4 — close out** (after both PRs are live): live checks 3, 6, 8, 10 and the GPU checks; tick Important NPCs if D2 names any; set the other worlds as each is launched (D3); `make foundry-module-index`, `make check-context`, `make foundry-modules-check`; docs: `context/foundry/movement.md` (bodies, `deadTerrain`), module READMEs, `context/foundry/melee.md`, the routing row in `context/foundry/README.md` for "walk over the dead / skip dead turns", a row in `context/plans/README.md` for this plan; then resolve `DyTSYC` and `UsK0VE` (`feedback_next` / `game.pentaryn.feedback.resolve`) with a one-line note each. Commits carry the `[declared]` markers (blueprint §9).

**Rollback.** Part A: set both settings back. PR-1/PR-2: revert the PR and reinstall the previous bundle; neither writes documents, so nothing to clean. Corpse terrain alone: `deadTerrain = difficult`. Reverting PR-1 re-exposes Important NPCs to being corpsed — untick them first.

## 6. Risks and residual gaps

- **The residual gap** (§3.1) — **closed in dropbin 0.4.1** (`deadmark.mjs`): a noLoot or un-corpsed NPC killed outside the viewed combat had no Dead status and got a turn. The active GM now marks every such combatant (any combat, on hp/Important change, on `createCombatant`, at `ready`). Left: no active GM connected (on BOSS the headless GM normally is); an NPC dead outside any combat is unmarked until it joins one.
- **Who writes Dead**: dnd5e writes on the client that changed HP; a player applying damage to an NPC he does not own cannot, and Dead then waits for dropbin (GM, 150 ms) — same result, slower.
- **The hp term vs a GM's hand**: removing Dead from a 0-HP unimportant NPC restores its turn but movement still treats it as dead until its HP changes or it is ticked Important.
- **Looting under a body**: with the living drawn on top, a body someone stands on cannot be clicked; the looter steps off first.
- **Perf**: the fade adds work to `refreshToken` on every client; bounded by the per-scene corpse list and gated by `perf.test.mjs` and the GPU check.
- **Unlinked actors**: the re-sort and cache hooks assume v14 fires `createActiveEffect`/`updateActor` for synthetic actors or a `delta` `updateToken`; the unit and playground tests prove it before merge.
- **Crowd props** with `hp.max = 0` are never dead by the rule (matches dropbin); dnd5e alone may mark one Dead in combat on any HP update.
